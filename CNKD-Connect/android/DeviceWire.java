package fun.cnkd.qingyang;

import java.io.*;
import java.nio.charset.StandardCharsets;

/** The direct API sends an uncompressed, length-delimited JSON response.
 * Finishing a complete reply never depends on the peer closing its TLS socket.
 */
final class DeviceWire {
    static final class Failure extends IOException {
        final String reason;
        Failure(String code){super(code);reason=code;}
    }
    final int status;
    final String body;
    private DeviceWire(int code,String value){status=code;body=value;}
    static DeviceWire read(InputStream stream) throws IOException {
        BufferedInputStream in=new BufferedInputStream(stream);
        byte[] header=new byte[8192];
        int n=0;
        for(;;){
            if(n==header.length)throw new Failure("device_response");
            int b=in.read();
            if(b<0)throw new EOFException();
            header[n++]=(byte)b;
            if(n>=4&&b==10&&header[n-2]==13&&header[n-3]==10&&header[n-4]==13)break;
        }
        String[] lines=new String(header,0,n,StandardCharsets.US_ASCII).split("\r\n");
        if(lines.length<1||!lines[0].matches("HTTP/1\\.[01] [1-5][0-9]{2}( .*)?"))throw new Failure("device_response");
        int code=Integer.parseInt(lines[0].substring(9,12));
        if(code==429||code==408||code==502||code==504)throw new Failure("device_busy");
        int size=-1;
        boolean json=false;
        for(int i=1;i<lines.length;i++){
            int cut=lines[i].indexOf(':');
            if(cut<1)throw new Failure("device_response");
            String name=lines[i].substring(0,cut),value=lines[i].substring(cut+1).trim();
            if("Content-Length".equalsIgnoreCase(name)){
                if(size>=0||!value.matches("[0-9]{1,5}"))throw new Failure("device_response");
                size=Integer.parseInt(value);
            }else if("Transfer-Encoding".equalsIgnoreCase(name)||"Content-Encoding".equalsIgnoreCase(name))
                throw new Failure("device_response");
            else if("Content-Type".equalsIgnoreCase(name))
                json=value.split(";",2)[0].trim().equalsIgnoreCase("application/json");
        }
        if(!json||size<=0||size>16384)throw new Failure(code>=500?"device_busy":"device_response");
        byte[] body=new byte[size];
        new DataInputStream(in).readFully(body);
        return new DeviceWire(code,new String(body,StandardCharsets.UTF_8));
    }
    static boolean transientReason(String code) {
        return "device_timeout".equals(code)||"device_network".equals(code)||"device_busy".equals(code)||
               "busy".equals(code)||"unavailable".equals(code);
    }
    static long renewAfter(long remainingMs) {
        return Math.min(25000L,Math.max(1000L,remainingMs/3));
    }
}
