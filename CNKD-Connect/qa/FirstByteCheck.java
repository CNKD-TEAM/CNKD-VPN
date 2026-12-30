package fun.cnkd.qingyang;

import java.io.*;
import java.net.*;
import java.security.KeyStore;
import java.security.cert.CertificateFactory;
import javax.net.ssl.*;
import java.util.concurrent.TimeUnit;

/** Test trust store holds exactly the ephemeral certificate of the loopback fixture. */
final class FirstByteCheck {
    public static void main(String[] a)throws Exception {
        KeyStore only=KeyStore.getInstance(KeyStore.getDefaultType());
        only.load(null,null);
        try(InputStream f=new FileInputStream(a[1])){
            only.setCertificateEntry("local",CertificateFactory.getInstance("X.509").generateCertificate(f));
        }
        TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        tm.init(only);
        SSLContext ssl=SSLContext.getInstance("TLS");
        ssl.init(null,tm.getTrustManagers(),null);
        for(int expected:new int[]{200,204,403,429,302,503,0}){
            try(Socket test=new Socket(InetAddress.getByName("127.0.0.1"),Integer.parseInt(a[0]))){
                test.setSoTimeout(3500);
                long start=System.nanoTime();
                String url=expected==0?"https://wrong.example.test/check":"https://example.test/check";
                int value=FirstByte.measure(url,test.getInputStream(),test.getOutputStream(),ssl,start);
                long total=TimeUnit.NANOSECONDS.toMillis(System.nanoTime()-start);
                if(expected==0)throw new AssertionError("wrong host accepted");
                if(expected==200||expected==204){
                    if(value<50||value+300>total)throw new AssertionError("timing "+value+" / "+total);
                }else if(value!=((expected==403||expected==429)?-2:-1))throw new AssertionError("status "+expected);
                System.out.println("PASS "+expected+" first="+value+" ms, status prefix at "+total+" ms");
            }catch(SSLHandshakeException e){
                if(expected!=0)throw e;
                System.out.println("PASS hostname mismatch rejected");
            }
        }
    }
}
