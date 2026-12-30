package fun.cnkd.qingyang;
import java.net.*;
import java.io.*;
import java.security.*;
import java.math.BigInteger;
import java.util.*;
import javax.crypto.Cipher;
import javax.crypto.spec.*;
import javax.net.ssl.HttpsURLConnection;
import android.util.Base64;
import org.json.*;

// Only the private HTTPS response supplies hashes, offsets and decryption material.
final class Transfer {
    interface Progress {void update(int percent) throws IOException;}
    private final String auth;
    final JSONObject plan,meta;
    private final Progress progress;
    private long received;
    private final long start=android.os.SystemClock.elapsedRealtime();
    private final HashMap<String,Long> offsets=new HashMap<>();
    Transfer(String auth,JSONObject meta,Progress progress)throws Exception{
        this.meta=meta;this.auth=auth;this.progress=progress;
        String abi=meta.optString("abi","universal");
        HttpsURLConnection h=open(Updater.HOST+"transfer/android?version="+meta.getString("version")+"&abi="+abi,auth);
        try{plan=new JSONObject(new String(get(h,131072),"UTF-8"));}finally{h.disconnect();}
        if(!meta.getString("sha256").equals(plan.getString("sha256"))||!abi.equals(plan.getString("abi"))||
           plan.getInt("size")!=meta.getInt("size"))throw new IOException();
    }
    private static HttpsURLConnection open(String url,String auth)throws Exception{
        HttpsURLConnection h=(HttpsURLConnection)new URL(url).openConnection(Proxy.NO_PROXY);
        h.setUseCaches(false);h.setInstanceFollowRedirects(false);
        h.setConnectTimeout(12000);h.setReadTimeout(20000);h.setRequestProperty("Accept-Encoding","identity");
        if(auth!=null)h.setRequestProperty("Cookie",auth);
        return h;
    }
    private static byte[] get(HttpsURLConnection h,int max)throws Exception{
        int status=h.getResponseCode();
        if(status==401||status==403)throw new SecurityException(""+status);
        if(status!=200||h.getContentLengthLong()>max)throw new IOException();
        try(InputStream in=h.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buf=new byte[32768];
            for(int n;(n=in.read(buf))!=-1;){if(n+out.size()>max)throw new IOException();out.write(buf,0,n);}
            return out.toByteArray();
        }
    }
    static String hash(byte[] b)throws Exception{
        return String.format(Locale.ROOT,"%064x",new BigInteger(1,MessageDigest.getInstance("SHA-256").digest(b)));
    }
    static int u16(RandomAccessFile f)throws IOException{return Short.reverseBytes(f.readShort())&65535;}
    static void locate(RandomAccessFile f,Map<String,Long> map)throws IOException{
        f.seek(0);
        for(int i=0;i<4096&&Integer.reverseBytes(f.readInt())==0x04034b50;i++){
            f.skipBytes(2);int flags=u16(f);if((flags&8)!=0)return;
            f.skipBytes(10);long len=Integer.reverseBytes(f.readInt())&0xffffffffL;
            f.skipBytes(4);int n=u16(f),extra=u16(f);
            byte[] name=new byte[n];f.readFully(name);f.skipBytes(extra);
            map.put(new String(name,"UTF-8"),f.getFilePointer());f.seek(f.getFilePointer()+len);
        }
    }
    private byte[] piece(JSONObject c,int n)throws Exception{
        String id=c.getString("id");
        if(!id.matches("[a-f0-9]{64}"))throw new IOException();
        HttpsURLConnection h=open("https://vpn.cnkd.fun/assets/qy."+id+".bin",null);
        byte[] enc;
        try{enc=get(h,n+16);}finally{h.disconnect();}
        if(!hash(enc).equals(id))throw new IOException();
        Cipher aes=Cipher.getInstance("AES/CBC/PKCS5Padding");
        aes.init(Cipher.DECRYPT_MODE,new SecretKeySpec(Base64.decode(plan.getString("key"),2),"AES"),
            new IvParameterSpec(Base64.decode(c.getString("iv"),2)));
        return aes.doFinal(enc);
    }
    void assemble(File file,String installed)throws Exception{
        int size=meta.getInt("size"),pos=0;
        JSONArray list=plan.getJSONArray("chunks");
        try(RandomAccessFile old=new RandomAccessFile(installed,"r");RandomAccessFile out=new RandomAccessFile(file,"rw")){
            try{locate(old,offsets);}catch(IOException bad){offsets.clear();}
            if(out.length()>size)out.setLength(0);
            for(int i=0;i<list.length();i++){
                progress.update((int)(pos*100L/size));
                JSONObject c=list.getJSONObject(i);
                int n=c.getInt("n");
                if(n<=0||n>2097152||pos!=c.getInt("off")||n>size-pos)throw new IOException();
                byte[] data=new byte[n];
                String digest=c.getString("hash");
                boolean done=false;
                if(out.length()>=pos+n){out.seek(pos);out.readFully(data);done=hash(data).equals(digest);}
                if(!done){
                    Long base=offsets.get(c.getString("source"));
                    boolean reuse=false;
                    if(base!=null)try{
                        old.seek(base+c.getLong("at"));old.readFully(data);reuse=hash(data).equals(digest);
                    }catch(IOException ignored){}
                    if(!reuse){
                        data=piece(c,n);
                        if(data.length!=n||!hash(data).equals(digest))throw new IOException();
                        received+=n;
                    }
                    out.seek(pos);out.write(data);
                }
                pos+=n;
            }
            if(pos!=size)throw new IOException();
            out.getFD().sync();progress.update(100);
        }
    }
    void report(boolean ok){
        try{
            JSONObject body=new JSONObject();
            for(String k:new String[]{"version","platform","ticket","abi"})body.put(k,plan.getString(k));
            body.put("ok",ok).put("network",received).put("ms",Math.max(1,android.os.SystemClock.elapsedRealtime()-start));
            HttpsURLConnection h=open(Updater.HOST+"transfer-report",auth);
            try{
                h.setConnectTimeout(3500);h.setReadTimeout(3500);h.setRequestMethod("POST");h.setDoOutput(true);
                h.setRequestProperty("Content-Type","application/json");h.setRequestProperty("Origin","https://vpn.cnkd.fun");
                h.setRequestProperty("X-CNKD-App","connect");
                try(OutputStream out=h.getOutputStream()){out.write(body.toString().getBytes("UTF-8"));}
                h.getResponseCode();
            }finally{h.disconnect();}
        }catch(Exception ignored){}
    }
}
