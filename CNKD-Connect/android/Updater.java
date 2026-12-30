package fun.cnkd.qingyang;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.CookieManager;
import android.widget.*;
import java.io.*;
import java.math.BigInteger;
import java.net.*;
import javax.net.ssl.HttpsURLConnection;
import java.security.*;
import java.security.Signature;
import java.security.spec.RSAPublicKeySpec;
import java.util.concurrent.*;
import org.json.*;

final class Updater {
    private static final String PUBLIC="rGfrf6izRnlWl1x3OnvTOXNwqXPQRYvwvGrWOqIieKLHfvDwjhBGyDrmumwRiMj67PtlsH4qxeMuAhpdW1HxQ+UJQI0vLTeCXbEXMCwSEMJpnkONAEZ7oSFG5+E4bwsf0TExaZSiF0UHXFcZw1pASSBrfhXMZ8gFDv/j5uXnQwJdn5MMZ2Fvd4sEYWCxmeIdSDOs2NDso6iXn2PIo/w/xgswqeQpY0QGAMy5uWSm5x1WPtI6EHpCP38WsuGT5xvbIFiEY3hb+LBx6ZA4Pgb4B0LPTSa+xucK3WfmTEypQSTW7kqeMxT1jfWtbMHbkhFuezadrNFZvr+JNyrvAk4IOov1jZM2L/rk53stSj5tbisB0sb6N1Lq2hlY9qR0dCdt097EvzeH+JdkUjcqyG3Dp1zFIdz1nNmVS6BVRsSm9X59nHIy+JNR3UFoQ1bt8fU+s6ejaoEk+O7vLPJwj2VxhNa4Z3lsWvsPsckz6ElsWuVcKio41DiRIZS2PLh6+MKB";
    static final String HOST="https://vpn.cnkd.fun/api/connect/";
    private final Main app;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private volatile boolean dead,cancel;
    private boolean busy,waiting,settings;
    private Boolean eligible;
    private volatile int generation;
    private boolean autoWaiting;
    private volatile boolean automatic;
    private int readyGeneration=-1;
    private boolean enabled(){return app.getSharedPreferences("updates",0).getBoolean("wifi",true);}
    void preference(boolean enabled){
        app.getSharedPreferences("updates",0).edit().putBoolean("wifi",enabled).apply();
        if(!enabled&&automatic)pause();
        state(enabled?"已开启 Wi-Fi 自动下载":"已切换为手动下载",-1);
    }
    void pause(){cancel=true;waiting=autoWaiting=false;}
    void state(String text,int pct){app.send("transfer","text",text,"percent",pct,"auto",enabled());}
    private boolean wifi(){
        android.net.ConnectivityManager cm=app.getSystemService(android.net.ConnectivityManager.class);
        android.net.NetworkCapabilities n=cm.getNetworkCapabilities(cm.getActiveNetwork());
        return n!=null&&n.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI)
            &&n.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
            &&n.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }
    private JSONObject choose(JSONObject full)throws Exception{
        JSONObject variants=full.optJSONObject("variants");
        if(variants!=null)for(String abi:android.os.Build.SUPPORTED_ABIS){
            if(!abi.matches("arm64-v8a|armeabi-v7a|x86_64|x86")||!variants.has(abi))continue;
            JSONObject v=variants.getJSONObject(abi);
            if(v.getInt("size")<1024||v.getInt("size")>full.getInt("size")||!v.getString("sha256").matches("[a-f0-9]{64}"))throw new IOException();
            return new JSONObject(full.toString()).put("abi",abi).put("size",v.getInt("size")).put("sha256",v.getString("sha256"));
        }
        return full;
    }
    private JSONObject latest;
    private AlertDialog panel;
    private final File apk;
    Updater(Main a){app=a;apk=new File(a.getCacheDir(),"verified-update.apk");}
    void destroy(){dead=true;worker.shutdownNow();if(panel!=null)panel.dismiss();}
    private void ui(Runnable task){app.runOnUiThread(()->{if(!dead&&!app.isFinishing()&&!app.isDestroyed())task.run();});}
    private void note(String text){Toast.makeText(app,text,Toast.LENGTH_LONG).show();}
    private String installed() throws Exception{return app.getPackageManager().getPackageInfo(app.getPackageName(),0).versionName;}
    static int score(String v)throws IOException{
        if(!v.matches("(0|[1-9][0-9]{0,2})(\\.(0|[1-9][0-9]{0,2})){2}"))throw new IOException();
        int n=0;for(String part:v.split("\\."))n=n*1000+Integer.parseInt(part);return n;
    }
    private HttpsURLConnection get(String path,String auth)throws Exception{
        HttpsURLConnection h=(HttpsURLConnection)new URL(HOST+path).openConnection(Proxy.NO_PROXY);
        h.setInstanceFollowRedirects(false);h.setConnectTimeout(12000);h.setReadTimeout(25000);
        h.setUseCaches(false);h.setRequestProperty("Cache-Control","no-cache");
        h.setRequestProperty("Accept-Encoding","identity");
        if(auth!=null)h.setRequestProperty("Cookie",auth);
        int status=h.getResponseCode();
        if(status!=200){h.disconnect();if(status==401||status==403)throw new SecurityException(String.valueOf(status));throw new IOException();}
        return h;
    }
    private JSONObject manifest()throws Exception{
        HttpsURLConnection h=get("version/android",null);
        try(InputStream in=h.getInputStream()){
            ByteArrayOutputStream buf=new ByteArrayOutputStream();
            for(int b;(b=in.read())!=-1;){if(buf.size()>=8192)throw new IOException();buf.write(b);}
            JSONObject env=new JSONObject(buf.toString("UTF-8"));
            if(env.optBoolean("paused"))return null;
            byte[] payload=Base64.decode(env.getString("payload"),Base64.NO_WRAP);
            Signature verify=Signature.getInstance("SHA256withRSA");
            verify.initVerify(KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(new BigInteger(1,Base64.decode(PUBLIC,Base64.NO_WRAP)),BigInteger.valueOf(65537))));
            verify.update(payload);
            if(!verify.verify(Base64.decode(env.getString("signature"),Base64.NO_WRAP)))throw new IOException();
            JSONObject meta=new JSONObject(new String(payload,"UTF-8"));
            if(!"android".equals(meta.getString("platform"))||meta.getLong("size")<1024||meta.getLong("size")>209715200||
                !meta.getString("sha256").matches("[a-f0-9]{64}"))throw new IOException();
            return meta;
        }finally{h.disconnect();}
    }
    void check(boolean manual){
        if(dead||busy||settings||waiting&&!manual)return;
        state("正在检查更新…",-1);
        waiting=false;busy=true;
        if(manual)note("正在检查更新…");
        if(panel!=null&&panel.isShowing())panel.dismiss();
        worker.execute(()->{
            try{
                JSONObject row=manifest();String current=installed();
                boolean newer=row!=null&&score(row.getString("version"))>score(current);
                ui(()->{
                    busy=false;latest=newer?row:null;
                    if(newer){if(!manual&&enabled()&&wifi()){autoWaiting=true;begin();}else prompt(row,current);}
                    else{state(row==null?"更新推送已暂停":"已是最新版本 "+current,-1);if(manual)note(row==null?"更新推送已暂停":"已是最新版本 "+current);}
                });
            }catch(Exception ex){ui(()->{busy=false;state("稍后重试",-1);if(manual)note("无法验证新版本，请稍后重试。");});}
        });
    }
    private void prompt(JSONObject row,String current){
        if(panel!=null&&panel.isShowing())return;
        autoWaiting=false;state("可更新至 "+row.optString("version"),-1);
        panel=new AlertDialog.Builder(app).setTitle("发现青阳新版本 "+row.optString("version"))
            .setMessage("当前版本 "+current+"   ·   "+(row.optInt("size")/1048576)+" MB\n\n"+row.optString("notes")+
               "\n\n请直接覆盖安装，保留有效的本机登录和设备配对。安装时连接将中断。")
            .setNegativeButton("稍后",null).setPositiveButton("下载更新",(d,i)->begin()).show();
    }
    void resetAccount(){generation++;eligible=null;pause();readyGeneration=-1;if(panel!=null)panel.dismiss();}
    void account(boolean ok){eligible=ok;if(!ok){cancel=true;readyGeneration=-1;}if(ok&&waiting&&!busy){waiting=false;begin();}}
    private void begin(){
        if(busy||dead||latest==null)return;
        if(!Boolean.TRUE.equals(eligible)){
            waiting=true;if(!autoWaiting)note(eligible==null?"正在恢复账号，核验通过后继续下载。":"更新仅供已审批且未暂停的会员，核验通过后继续下载。");return;
        }
        final int started=generation;
        automatic=autoWaiting;autoWaiting=false;
        final String header=cookie();
        if(header==null){state("请同步账号后重试",-1);return;}
        busy=true;cancel=false;
        final JSONObject full=latest;
        state("正在准备下载",0);
        worker.execute(()->{
            File temp=new File(app.getCacheDir(),"release.part");
            Transfer transfer=null;
            boolean success=false;
            try{
                JSONObject row=choose(full);
                Transfer.Progress progress=p->{
                    if(dead||cancel||started!=generation||automatic&&!wifi())throw new InterruptedIOException();
                    ui(()->{if(started==generation&&!cancel)state(p==100?"正在校验更新包":"正在下载 "+p+"%",p);});
                };
                progress.update(0);
                if(apk.exists()&&!temp.exists())apk.renameTo(temp);
                try{
                    transfer=new Transfer(header,row,progress);
                    transfer.assemble(temp,app.getApplicationInfo().sourceDir);
                }catch(SecurityException ex){throw ex;}
                catch(Exception ex){
                    if(automatic||cancel||dead||started!=generation)throw ex;
                    progress.update(0);
                    if(transfer!=null){transfer.report(false);transfer=null;}
                    row=full;
                    HttpsURLConnection h=get("build/android?version="+full.getString("version"),header);
                    try(InputStream in=h.getInputStream();FileOutputStream out=new FileOutputStream(temp)){
                        byte[] buf=new byte[65536];int pos=0,last=-1;
                        for(int n;(n=in.read(buf))!=-1;){
                            if((pos+=n)>full.getInt("size"))throw new IOException();
                            int pct=(int)(pos*100L/full.getInt("size"));if(last!=pct){progress.update(pct);last=pct;}
                            out.write(buf,0,n);
                        }
                    }finally{h.disconnect();}
                }
                progress.update(100);
                verifyFile(temp,row);
                if(!temp.renameTo(apk))throw new IOException();
                validate(row);success=true;
                JSONObject ready=row;
                ui(()->{
                    busy=false;
                    if(cancel||started!=generation||!Boolean.TRUE.equals(eligible))return;
                    state("新版本已就绪，等待确认安装",-1);
                    readyGeneration=started;latest=ready;
                    panel=new AlertDialog.Builder(app).setTitle("青阳 "+ready.optString("version")+" 已就绪")
                        .setMessage("安装时将中断连接。覆盖安装会保留有效登录和设备配对。")
                        .setNegativeButton("稍后",null).setPositiveButton("确认安装",(d,i)->install()).show();
                });
            }catch(Exception e){
                ui(()->{busy=false;if(started!=generation)return;
                    String reason=cancel||e instanceof InterruptedIOException?"已暂停，可在检查更新时继续":e instanceof SecurityException?"请检查会员资格与登录状态":"下载未完成，检查更新可重试";
                    state(reason,-1);if(!automatic&&!cancel)note(reason);});
            }finally{if(transfer!=null&&!cancel&&!dead)transfer.report(success);}
        });
    }
    private String cookie(){
        String cookie=CookieManager.getInstance().getCookie(Main.HOME);
        if(cookie!=null)for(String c:cookie.split(";"))if(c.trim().matches("__Host-cnkd-session=[A-Za-z0-9_-]{43}"))return c.trim();
        return null;
    }
    private static void verifyFile(File file,JSONObject row)throws Exception{
        if(file.length()!=row.getInt("size"))throw new IOException();
        MessageDigest digest=MessageDigest.getInstance("SHA-256");
        try(FileInputStream in=new FileInputStream(file)){
            byte[] buf=new byte[65536];for(int n;(n=in.read(buf))!=-1;)digest.update(buf,0,n);
        }
        if(!String.format(java.util.Locale.ROOT,"%064x",new BigInteger(1,digest.digest())).equals(row.getString("sha256")))throw new IOException();
    }
    private void validate(JSONObject row)throws Exception{
        PackageManager pm=app.getPackageManager();
        PackageInfo local=pm.getPackageInfo(app.getPackageName(),PackageManager.GET_SIGNING_CERTIFICATES);
        PackageInfo next=pm.getPackageArchiveInfo(apk.getAbsolutePath(),PackageManager.GET_SIGNING_CERTIFICATES);
        if(next==null||!local.packageName.equals(next.packageName)||!row.getString("version").equals(next.versionName)||
           next.getLongVersionCode()<=local.getLongVersionCode()||
           !java.util.Arrays.equals(local.signingInfo.getApkContentsSigners(),next.signingInfo.getApkContentsSigners()))throw new IOException();
    }
    void permissionResult(){settings=false;if(app.getPackageManager().canRequestPackageInstalls())install();else note("未允许安装，当前版本可继续使用。");}
    private void install(){
        if(!Boolean.TRUE.equals(eligible)||readyGeneration!=generation||busy||latest==null)return;
        try{
            if(!app.getPackageManager().canRequestPackageInstalls()){
                settings=true;
                app.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+app.getPackageName())),71);return;
            }
            final String auth=cookie();
            if(auth==null)throw new IOException();
            final int started=generation;
            final JSONObject row=latest;
            busy=true;
            worker.execute(()->{
                try{
                    verifyFile(apk,row);validate(row);
                    HttpsURLConnection h=get("transfer/android?version="+row.getString("version")+"&abi="+row.optString("abi","universal"),auth);
                    h.disconnect();
                    CookieManager.getInstance().flush();
                    ui(()->{
                        busy=false;
                        if(started!=generation||!Boolean.TRUE.equals(eligible))return;
                        try{
                            Intent i=new Intent(Intent.ACTION_VIEW).setDataAndType(UpdateProvider.URI,"application/vnd.android.package-archive")
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            app.startActivity(i);
                        }catch(Exception ex){note("请从会员中心下载更新。");}
                    });
                }catch(Exception e){ui(()->{busy=false;note("请重新检查版本和会员资格。");});}
            });
        }catch(Exception e){settings=false;note("系统未能打开安装程序，请从会员中心下载更新。");}
    }
}
