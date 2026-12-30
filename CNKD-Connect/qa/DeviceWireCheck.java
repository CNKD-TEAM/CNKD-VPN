package fun.cnkd.qingyang;
import java.io.*;
import java.nio.charset.StandardCharsets;
public final class DeviceWireCheck {
    static void check(boolean value){if(!value)throw new AssertionError();}
    static InputStream response(String code,String head,String value){
        byte[] all=("HTTP/1.1 "+code+" Status\r\nContent-Type: application/json; charset=utf-8\r\n"+head+"\r\n\r\n"+value).getBytes(StandardCharsets.UTF_8);
        return new ByteArrayInputStream(all){
            @Override public synchronized int read(byte[] b,int off,int n){
                if(available()==0)throw new AssertionError("read past frame while socket still open");
                return super.read(b,off,Math.min(2,n));
            }
        };
    }
    public static void main(String[] args)throws Exception{
        String json="{\"name\":\"香港 01\"}";
        int n=json.getBytes(StandardCharsets.UTF_8).length;
        DeviceWire ok=DeviceWire.read(response("200","content-length: "+n,json));
        check(ok.status==200&&ok.body.equals(json));
        check(DeviceWire.read(response("403","Content-Length: 2","{}")).status==403);
        for(String hdr:new String[]{"Content-Length: 0","Content-Length: -1","Content-Length: 16385","Location: /","Content-Length: 2\r\nContent-Length: 2","Transfer-Encoding: chunked\r\nContent-Length: 2"}){
            try{DeviceWire.read(response("200",hdr,"{}"));throw new AssertionError(hdr);}
            catch(DeviceWire.Failure e){check(e.reason.equals("device_response"));}
        }
        try{DeviceWire.read(new ByteArrayInputStream("HTTP/1.0 200 OK\r\nContent-Type: application/json\r\nContent-Length: 3\r\n\r\n{}".getBytes("US-ASCII")));throw new AssertionError();}
        catch(EOFException expected){}
        for(String status:new String[]{"502","504","429"}){
            try{DeviceWire.read(response(status,"Content-Length: 2","{}"));throw new AssertionError();}
            catch(DeviceWire.Failure e){check(e.reason.equals("device_busy"));}
        }
        for(String r:new String[]{"device_blocked","device_limit","device_proof","authorization_required","expired_lease","inactive","device_tls","device_key"})
            check(!DeviceWire.transientReason(r));
        for(String r:new String[]{"device_network","device_timeout","busy","unavailable","device_busy"})check(DeviceWire.transientReason(r));
        check(DeviceWire.renewAfter(100000)==25000&&DeviceWire.renewAfter(9000)==3000);
        System.out.println("PASS Android, no EOF wait, fragmented UTF-8, malformed framing, TTL, transient and permanent decisions");
    }
}
