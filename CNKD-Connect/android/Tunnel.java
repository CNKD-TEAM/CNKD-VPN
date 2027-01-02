package fun.cnkd.qingyang;

import android.app.*;
import android.content.*;
import android.net.VpnService;
import android.net.LocalSocket;
import android.net.LocalSocketAddress;
import javax.net.ssl.SSLContext;
import android.os.*;
import libv2ray.*;
import org.json.*;
import java.util.concurrent.*;
import java.io.*;

public final class Tunnel extends VpnService {
    static final String STOP="fun.cnkd.qingyang.STOP";
    static volatile int sequence;
    static volatile String config;
    private static volatile VpnOptions options;
    static volatile boolean running;
    private static final String ADDRESS="10.216.83.1";
    static String adapterName(){
        if(!running)return "";
        try{
            java.net.NetworkInterface vpn=java.net.NetworkInterface.getByInetAddress(java.net.InetAddress.getByName(ADDRESS));
            if(vpn!=null)return vpn.getName();
        }catch(IOException|SecurityException ignored){}
        return "系统 VPN";
    }
    static volatile Runnable notifyPage;
    // Bound to the same Activity as notifyPage. Invalidate outstanding grants
    // on the main thread *before* queuing native teardown on the worker.
    interface StopRequest { void stop(String cause); }
    static StopRequest stopRequest;
    static boolean paused(Context ctx){
        return ctx.getSharedPreferences("vpn-routing",0).getBoolean("paused",false);
    }
    static void pause(Context ctx,boolean value){
        ctx.getSharedPreferences("vpn-routing",0).edit().putBoolean("paused",value).apply();
    }
    private void externalStop(String cause){
        if(instance!=this||config==null)return;
        pause(this,true);
        if(stopRequest!=null)stopRequest.stop(cause);
        else stop(this,null);
    }
    private static final ExecutorService worker=Executors.newSingleThreadExecutor();
    private static final Handler main=new Handler(Looper.getMainLooper());
    // Only accessed on the main thread. Android keeps the service bound while
    // its TUN is open, so stopService alone need not trigger onDestroy.
    private static Tunnel instance;
    @Override public void onCreate(){
        super.onCreate();
        instance=this;
    }
    private ParcelFileDescriptor fd;
    private CoreController core;
    private static volatile CoreController activeCore;
    private static final ScheduledExecutorService deadlines=Executors.newSingleThreadScheduledExecutor();
    private static final java.util.Set<LocalSocket> measuring=ConcurrentHashMap.newKeySet();
    private static String probePath(Context ctx){
        return new File(ctx.getNoBackupFilesDir(),"first-byte.sock").getAbsolutePath();
    }
    private static void cancelProbe(LocalSocket socket){
        try{socket.shutdownInput();}catch(IOException ignored){}
        try{socket.close();}catch(IOException ignored){}
    }
    static synchronized int stage(String value,VpnOptions plan) {config=value;options=plan;return ++sequence;}
    static synchronized void revoke(){sequence++;config=null;options=null;for(LocalSocket socket:measuring)cancelProbe(socket);}
    static void signal(int id){
        main.post(()->{Runnable r=notifyPage;if(sequence==id&&r!=null)r.run();});
    }
    static void stop(Context context,Runnable complete){
        revoke();
        final int id=sequence;
        final Tunnel service=instance;
        if(service==null)context.stopService(new Intent(context,Tunnel.class));
        // Serialize teardown with startup and route replacement. Never wait for
        // the native core on the UI thread or stop a newer foreground session.
        worker.execute(()->{
            if(service!=null)service.end();
            main.post(()->{
                if(id!=sequence)return;
                if(service!=null&&instance==service){
                    service.stopForeground(STOP_FOREGROUND_REMOVE);
                    service.stopSelf();
                }
                if(complete!=null)complete.run();
                else signal(id);
            });
        });
    }
    private void end(){
        if(activeCore==core)activeCore=null;
        if(core!=null)try{core.stopLoop();}catch(Exception|LinkageError ignored){}
        core=null;
        if(fd!=null)try{fd.close();}catch(Exception ignored){}
        fd=null;
        running=false;
    }
    private void foreground(){
        NotificationManager n=getSystemService(NotificationManager.class);
        n.createNotificationChannel(new NotificationChannel("connection","连接状态",NotificationManager.IMPORTANCE_LOW));
        int flags=PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent back=PendingIntent.getActivity(this,0,new Intent(this,Main.class),flags);
        PendingIntent stop=PendingIntent.getService(this,sequence,
            new Intent(this,Tunnel.class).setAction(STOP).putExtra("seq",sequence),flags);
        Notification notification=new Notification.Builder(this,"connection")
            .setSmallIcon(android.R.drawable.ic_lock_lock).setContentTitle("CNKD 青阳网络代理")
            .setContentText("设备 VPN 服务运行中").setContentIntent(back).setOngoing(true)
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_delete,"断开",stop).build()).build();
        startForeground(35,notification);
    }
    public int onStartCommand(Intent intent,int flags,int startId){
        if(intent==null){stop(this,null);return START_NOT_STICKY;}
        final int id=intent.getIntExtra("seq",-1);
        if(STOP.equals(intent.getAction())){
            if(id==sequence&&config!=null)externalStop("notification");
            else if(config==null)stopSelf(startId);
            return START_NOT_STICKY;
        }
        foreground();
        if(id!=sequence||config==null){
            if(config==null){
                stopForeground(STOP_FOREGROUND_REMOVE);
                stopSelf(startId);
            }
            return START_NOT_STICKY;
        }
        worker.execute(()->{
            if(id!=sequence)return;
            end();
            try{
                String text=config;
                VpnOptions plan=options;
                if(plan==null||id!=sequence)throw new IllegalStateException();
                if(text==null||VpnService.prepare(this)!=null)throw new IllegalStateException();
                // A killed process can leave the pathname of its Unix socket behind.
                // The previous controller has already stopped on this worker.
                File socket=new File(probePath(this));
                if(socket.exists()&&!socket.delete())throw new IOException("Stale probe socket");
                go.Seq.setContext(getApplicationContext());
                Libv2ray.initCoreEnv(getFilesDir().getAbsolutePath(),"");
                Builder builder=new Builder().setSession("CNKD 青阳网络代理").setMtu(plan.mtu)
                    .addAddress(ADDRESS,30).addRoute("0.0.0.0",0)
                    .addDisallowedApplication(getPackageName()).setMetered(true);
                for(String server:plan.servers)builder.addDnsServer(server);
                for(String pkg:plan.bypass){
                    try{builder.addDisallowedApplication(pkg);}
                    catch(android.content.pm.PackageManager.NameNotFoundException ignored){}
                }
                fd=builder.establish();
                if(fd==null)throw new IllegalStateException();
                core=Libv2ray.newCoreController(new CoreCallbackHandler(){
                    public long shutdown(){return 0;}
                    public long startup(){return 0;}
                    public long onEmitStatus(long code,String message){return 0;}
                });
                core.startLoop(text,fd.getFd());
                if(!core.getIsRunning()||id!=sequence)throw new IllegalStateException();
                activeCore=core;running=true;signal(id);
            }catch(Exception|LinkageError e){
                end();
                main.post(()->{
                    if(id!=sequence||instance!=this)return;
                    stopForeground(STOP_FOREGROUND_REMOVE);
                    stopSelf(startId);signal(id);
                });
            }
        });
        return START_NOT_STICKY;
    }
    @Override public void onRevoke(){
        final int id=sequence;
        // Android can invoke this callback on a Binder thread.
        main.post(()->{if(instance==this&&sequence==id)externalStop("system");});
    }
    @Override public void onDestroy(){
        if(instance==this)instance=null;
        final int id=sequence;
        worker.execute(()->{
            boolean interrupted=core!=null||fd!=null;
            end();
            if(interrupted)signal(id);
        });
        stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();
    }
    private static JSONArray lines(Context ctx,String file) throws IOException{
        JSONArray result=new JSONArray();
        try(BufferedReader input=new BufferedReader(new InputStreamReader(ctx.getAssets().open(file),"UTF-8"))){
            String line;
            while((line=input.readLine())!=null)if(!line.isEmpty())result.put(line);
        }
        return result;
    }
    static JSONArray probeTargets(Context ctx){
        try{return lines(ctx,"apps.txt");}catch(IOException e){return new JSONArray();}
    }
    static long delay(Context ctx,String url,int expected) throws Exception {
        // This app is excluded from its own TUN. A direct Java URL connection would
        // test the phone's ISP. Enter the active core through its private Unix socket.
        SSLContext ssl=SSLContext.getDefault();
        try(LocalSocket socket=new LocalSocket()){
            measuring.add(socket);
            ScheduledFuture<?> deadline=null;
            try{
                if(activeCore==null||!running||sequence!=expected)return -1;
                deadline=deadlines.schedule(()->cancelProbe(socket),FirstByte.TIMEOUT_MS,TimeUnit.MILLISECONDS);
                LocalSocketAddress address=new LocalSocketAddress(probePath(ctx),LocalSocketAddress.Namespace.FILESYSTEM);
                long start=System.nanoTime();
                socket.connect(address);
                socket.setSoTimeout(FirstByte.TIMEOUT_MS);
                if(sequence!=expected)return -1;
                return FirstByte.measure(url,socket.getInputStream(),socket.getOutputStream(),ssl,start);
            }finally{
                if(deadline!=null)deadline.cancel(false);
                measuring.remove(socket);
            }
        }
    }
    static String build(Context ctx,JSONObject r,int policy,VpnOptions plan) throws Exception {
        if(!"ss".equals(r.getString("type"))||!"2022-blake3-aes-128-gcm".equals(r.getString("cipher"))||
           !r.getString("password").matches("[a-zA-Z0-9+/]{22}==:[a-zA-Z0-9+/]{22}==")||
           r.getInt("port")!=28443||!r.getString("server").matches("[0-9.]{7,15}"))throw new IllegalArgumentException();
        JSONObject target=new JSONObject().put("address",r.getString("server")).put("method",r.getString("cipher"))
             .put("port",r.getInt("port")).put("password",r.getString("password"));
        JSONObject inbound=new JSONObject().put("protocol","tun").put("settings",new JSONObject().put("name","qingyang").put("MTU",plan.mtu));
        // No TCP port. The OS confines this transport to the application's data directory.
        JSONObject measurement=new JSONObject().put("tag","measurement").put("protocol","http")
            .put("listen",probePath(ctx)).put("settings",new JSONObject());
        JSONObject outbound=new JSONObject().put("tag","proxy").put("protocol","shadowsocks").put("settings",target);
        JSONArray outputs=new JSONArray().put(outbound);
        JSONArray rules=new JSONArray(),allowed=new JSONArray();
        JSONArray urls=probeTargets(ctx);
        for(int i=0;i<urls.length();i++)allowed.put("full:"+new java.net.URI(urls.getString(i)).getHost());
        if(allowed.length()==0)throw new IOException("No measurement addresses");
        outputs.put(new JSONObject().put("protocol","blackhole").put("tag","reject").put("settings",new JSONObject()));
        JSONArray fromProbe=new JSONArray().put("measurement");
        rules.put(new JSONObject().put("type","field").put("inboundTag",fromProbe).put("domain",allowed)
            .put("network","tcp").put("port","443").put("outboundTag","proxy"));
        rules.put(new JSONObject().put("type","field").put("inboundTag",fromProbe).put("outboundTag","reject"));
        if(policy!=0){
            outputs.put(new JSONObject().put("tag","bypass").put("protocol","freedom").put("settings",new JSONObject()));
            JSONArray subnets=new JSONArray();
            for(String cidr:new String[]{"10.0.0.0/8","172.16.0.0/12","192.168.0.0/16","169.254.0.0/16","127.0.0.0/8"})subnets.put(cidr);
            if(policy==2){
                JSONArray cn=lines(ctx,"cn-ipv4.txt");
                if(cn.length()<2000)throw new IOException("Missing IPv4 list");
                for(int i=0;i<cn.length();i++)subnets.put(cn.getString(i));
            }
            rules.put(new JSONObject().put("type","field").put("ip",subnets).put("outboundTag","bypass"));
        }
        return new JSONObject().put("log",new JSONObject().put("loglevel","none").put("access","none").put("error","none"))
             .put("inbounds",new JSONArray().put(inbound).put(measurement)).put("outbounds",outputs)
             .put("routing",new JSONObject().put("domainStrategy","AsIs").put("rules",rules)).toString();
    }
}
