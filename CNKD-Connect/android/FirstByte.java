package fun.cnkd.qingyang;

import java.io.*;
import java.net.URI;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.concurrent.TimeUnit;
import javax.net.ssl.*;

/** One bounded HTTP/1.1 GET on an already selected, app-private core transport.
 * Use the platform TLS engine and certificate checks over a Unix domain socket.
 * There is no DNS lookup or direct Internet socket in this client.
 */
final class FirstByte {
    static final int TIMEOUT_MS=9000;
    private static final int BUFFER=65536;
    private static final byte[] END={13,10,13,10};
    private static byte[] ascii(String value){return value.getBytes(StandardCharsets.US_ASCII);}
    static int status(byte[] first,int elapsed){
        String s=new String(first,StandardCharsets.US_ASCII);
        if(s.length()<13||(!s.startsWith("HTTP/1.0 ")&&!s.startsWith("HTTP/1.1 "))||
                (s.charAt(12)!=' '&&s.charAt(12)!='\r'))return -1;
        String code=s.substring(9,12);
        if(code.equals("403")||code.equals("429"))return -2;
        return code.equals("200")||code.equals("204")?Math.max(1,elapsed):-1;
    }
    private static void connect(InputStream input,OutputStream output,String host)throws IOException{
        String authority=host+":443";
        output.write(ascii("CONNECT "+authority+" HTTP/1.1\r\nHost: "+authority+"\r\n\r\n"));
        output.flush();
        byte[] header=new byte[8192];
        int match=0;
        for(int i=0;i<header.length;i++){
            int value=input.read();
            if(value<0)break;
            header[i]=(byte)value;
            match=value==END[match]?match+1:value==13?1:0;
            if(match==4){
                String h=new String(header,0,i+1,StandardCharsets.US_ASCII);
                if(h.startsWith("HTTP/1.1 200 ")||h.startsWith("HTTP/1.0 200 "))return;
                break;
            }
        }
        throw new IOException("Core transport unavailable");
    }
    static int measure(String url,InputStream input,OutputStream output,SSLContext context,long started)throws Exception{
        URI target=new URI(url);
        String host=target.getHost();
        if(!"https".equals(target.getScheme())||host==null||target.getPort()!=-1||target.getUserInfo()!=null||
                target.getFragment()!=null||target.getQuery()!=null||!target.getRawPath().startsWith("/"))throw new IOException();
        SSLEngine tls=context.createSSLEngine(host,443);
        tls.setUseClientMode(true);
        SSLParameters settings=tls.getSSLParameters();
        settings.setEndpointIdentificationAlgorithm("HTTPS");
        settings.setServerNames(Collections.singletonList(new SNIHostName(host)));
        tls.setSSLParameters(settings);
        ByteBuffer get=ByteBuffer.wrap(ascii("GET "+target.getRawPath()+" HTTP/1.1\r\nHost: "+host+
            "\r\nUser-Agent: CNKD-Connect/1.0\r\nAccept: */*\r\nAccept-Encoding: identity\r\nConnection: close\r\n\r\n"));
        ByteBuffer empty=ByteBuffer.allocate(0),incoming=ByteBuffer.allocate(BUFFER),
                plain=ByteBuffer.allocate(BUFFER),outgoing=ByteBuffer.allocate(BUFFER);
        byte[] prefix=new byte[13];
        int length=0,elapsed=-1;
        connect(input,output,host);
        tls.beginHandshake();
        // A fixed work limit also bounds malformed or endlessly fragmented responses.
        for(int step=0;step<2048;step++){
            if(Thread.currentThread().isInterrupted()||TimeUnit.NANOSECONDS.toMillis(System.nanoTime()-started)>=TIMEOUT_MS)
                throw new InterruptedIOException();
            SSLEngineResult.HandshakeStatus hs=tls.getHandshakeStatus();
            if(hs==SSLEngineResult.HandshakeStatus.NEED_TASK){
                Runnable task;
                while((task=tls.getDelegatedTask())!=null)task.run();
                continue;
            }
            if(hs==SSLEngineResult.HandshakeStatus.NEED_WRAP||
                    (hs==SSLEngineResult.HandshakeStatus.NOT_HANDSHAKING&&get.hasRemaining())){
                outgoing.clear();
                SSLEngineResult sent=tls.wrap(hs==SSLEngineResult.HandshakeStatus.NEED_WRAP?empty:get,outgoing);
                if(sent.getStatus()!=SSLEngineResult.Status.OK)throw new SSLException("TLS send failed");
                if(outgoing.position()>0){
                    output.write(outgoing.array(),0,outgoing.position());
                    output.flush();
                }
                continue;
            }
            // Some Android providers return OK without progress for an empty unwrap.
            if(incoming.position()==0&&(hs==SSLEngineResult.HandshakeStatus.NEED_UNWRAP||
                    hs==SSLEngineResult.HandshakeStatus.NOT_HANDSHAKING)){
                int n=input.read(incoming.array(),0,incoming.capacity());
                if(n<=0)throw new EOFException();
                incoming.position(n);
            }
            incoming.flip();plain.clear();
            SSLEngineResult result=tls.unwrap(incoming,plain);
            if(plain.position()>0){
                if(get.hasRemaining())throw new SSLException("Premature response");
                if(elapsed<0)elapsed=(int)TimeUnit.NANOSECONDS.toMillis(System.nanoTime()-started);
                plain.flip();
                int take=Math.min(plain.remaining(),prefix.length-length);
                plain.get(prefix,length,take);length+=take;
                if(length==prefix.length)return status(prefix,elapsed);
            }
            incoming.compact();
            if(result.getStatus()==SSLEngineResult.Status.BUFFER_UNDERFLOW){
                if(!incoming.hasRemaining())throw new SSLException("TLS record too large");
                int n=input.read(incoming.array(),incoming.position(),incoming.remaining());
                if(n<=0)throw new EOFException();
                incoming.position(incoming.position()+n);
            }else if(result.getStatus()!=SSLEngineResult.Status.OK)throw new SSLException("Incomplete response");
        }
        throw new IOException("Response limit");
    }
}
