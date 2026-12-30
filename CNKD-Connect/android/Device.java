package fun.cnkd.qingyang;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.*;
import java.net.*;
import java.security.*;
import java.security.interfaces.RSAPublicKey;
import java.util.Arrays;
import java.util.concurrent.*;
import android.os.SystemClock;
import javax.net.ssl.*;
import org.json.JSONObject;

final class Device {
    private static final String ALIAS="cnkd.qingyang.device.6", HOST="vpn.cnkd.fun";
    static final class Denied extends IOException {
        final String reason;
        Denied(String value){super("Authorization declined");reason=value;}
    }
    static synchronized KeyStore keys() throws Exception {
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if(!store.containsAlias(ALIAS)){
            KeyPairGenerator generator=KeyPairGenerator.getInstance("RSA","AndroidKeyStore");
            generator.initialize(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_SIGN)
                .setKeySize(2048).setDigests(KeyProperties.DIGEST_SHA256)
                .setSignaturePaddings(KeyProperties.SIGNATURE_PADDING_RSA_PKCS1).build());
            generator.generateKeyPair();
        }
        return store;
    }
    static String publicKey() throws Exception {
        RSAPublicKey key=(RSAPublicKey)keys().getCertificate(ALIAS).getPublicKey();
        byte[] bytes=key.getModulus().toByteArray();
        return Base64.encodeToString(Arrays.copyOfRange(bytes,bytes.length-256,bytes.length),Base64.NO_WRAP);
    }
    private static final ScheduledExecutorService deadlines=Executors.newSingleThreadScheduledExecutor();
    private static byte[] sign(String action,String ticket,int node,int counter)throws Denied{
        try{
            Signature signer=Signature.getInstance("SHA256withRSA");
            signer.initSign((PrivateKey)keys().getKey(ALIAS,null));
            signer.update(("CNKD-CONNECT-6\n"+action+"\n"+ticket+"\n"+node+"\n"+counter).getBytes("US-ASCII"));
            return signer.sign();
        }catch(Exception e){throw new Denied("device_key");}
    }
    static JSONObject call(String action,String ticket,int node,int counter)throws Denied{
        if(ticket==null||!ticket.matches("[A-Za-z0-9_-]{43}")||node<1)throw new Denied("challenge_expired");
        byte[] signature=sign(action,ticket,node,counter);
        boolean opening="open".equals(action);
        int timeout=opening?22000:14000;
        long start=SystemClock.elapsedRealtime();
        final Socket socket=new Socket(Proxy.NO_PROXY);
        ScheduledFuture<?> limit=deadlines.schedule(()->{try{socket.close();}catch(IOException ignored){}},timeout,TimeUnit.MILLISECONDS);
        try{
            byte[] data=new JSONObject().put("action",action).put("ready",opening).put("ticket",ticket).put("node",node)
                .put("counter",counter).put("signature",Base64.encodeToString(signature,Base64.NO_WRAP)).toString().getBytes("UTF-8");
            // The origin uses the actual sender for its source ACL. Never use the CDN or a proxy here.
            socket.connect(new InetSocketAddress("192.0.2.101",443),6000);
            socket.setTcpNoDelay(true);socket.setSoTimeout(7000);
            SSLSocketFactory factory=(SSLSocketFactory)SSLSocketFactory.getDefault();
            SSLSocket tls=(SSLSocket)factory.createSocket(socket,HOST,443,true);
            try{
                SSLParameters params=tls.getSSLParameters();
                params.setEndpointIdentificationAlgorithm("HTTPS");
                params.setServerNames(java.util.Collections.singletonList(new SNIHostName(HOST)));
                tls.setSSLParameters(params);tls.setSoTimeout(7000);tls.startHandshake();
                tls.setSoTimeout(opening?14500:10000);
                String header="POST /api/connect/device HTTP/1.0\r\nHost: "+HOST+"\r\nContent-Type: application/json\r\nAccept-Encoding: identity\r\nContent-Length: "+data.length+"\r\nConnection: close\r\n\r\n";
                OutputStream out=new BufferedOutputStream(tls.getOutputStream());
                out.write(header.getBytes("US-ASCII"));out.write(data);out.flush();
                DeviceWire reply=DeviceWire.read(tls.getInputStream());
                JSONObject r=new JSONObject(reply.body);
                if(r.has("error"))throw new Denied(r.getString("error"));
                if(reply.status!=200)throw new Denied("device_response");
                if(opening&&(!r.optString("ticket").matches("[A-Za-z0-9_-]{43}")||!r.has("route")))throw new Denied("device_response");
                return r;
            }finally{try{tls.close();}catch(IOException ignored){}}
        }catch(Denied e){throw e;}
        catch(DeviceWire.Failure e){throw new Denied(e.reason);}
        catch(SSLPeerUnverifiedException|SSLHandshakeException e){
            for(Throwable t=e;t!=null;t=t.getCause())
                if(t instanceof java.security.cert.CertificateException)throw new Denied("device_tls");
            throw new Denied(e instanceof SSLPeerUnverifiedException?"device_tls":"device_network");
        }catch(SocketTimeoutException e){throw new Denied("device_timeout");}
        catch(IOException e){throw new Denied(SystemClock.elapsedRealtime()-start>=timeout-100?"device_timeout":"device_network");}
        catch(Exception e){throw new Denied("device_response");}
        finally{limit.cancel(false);try{socket.close();}catch(IOException ignored){}}
    }
    final String ticket;
    final int node;
    volatile long until;
    private int counter;
    Device(String value,int id){ticket=value;node=id;}
    void accepted(JSONObject r,long started)throws Denied{
        int ttl=r.optInt("ttl",0);
        if(ttl<1||ttl>100)throw new Denied("device_response");
        until=started+ttl*1000L;
        if(until<=SystemClock.elapsedRealtime())throw new Denied("expired_lease");
    }
    void keep() throws Denied {
        long start=SystemClock.elapsedRealtime();
        JSONObject r=call("keep",ticket,node,++counter);
        if(!r.optBoolean("ok"))throw new Denied("device_response");
        accepted(r,start);
    }
    void close(){try{call("close",ticket,node,++counter);}catch(Exception ignored){}}
}
