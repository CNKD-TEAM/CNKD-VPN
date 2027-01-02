package fun.cnkd.qingyang;
import android.app.Activity;
import android.content.*;
import android.net.*;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import android.content.pm.PackageManager;
import org.json.*;
import java.util.concurrent.*;
import java.io.*;

public final class Main extends Activity {
    static final String HOME="https://vpn.cnkd.fun/app/";
    WebView view;
    Updater updater;
    boolean firstCheck=true;
    final Runnable checkRelease=new Runnable(){public void run(){
        firstCheck=false;updater.check(false);main.postDelayed(this,4*3600000L);
    }};
    TextView hint;
    final ExecutorService io=Executors.newSingleThreadExecutor();
    int epoch=-1,selected,gen,permission=-1,policy=2,testing;
    final ExecutorService tests=Executors.newFixedThreadPool(2);
    private JSONArray targets=new JSONArray();
    private VpnOptions plan;
    private int attemptId;
    private boolean explicitStart;
    void externalStop(String cause){
        disconnect(()->send("stopped","cause",cause));
    }
    private long stopAt;
    private final Runnable timer=new Runnable(){
        public void run(){
            if(stopAt==0)return;
            long left=stopAt-SystemClock.elapsedRealtime();
            if(left>0){main.postDelayed(this,left);return;}
            disconnect(()->send("stopped","cause","timer"));
        }
    };
    void reportNetwork(){
        send("network","ready",online&&Tunnel.running,"adapter",online?Tunnel.adapterName():"",
            "bypassCount",VpnOptions.exclusions(this).size(),"bypassRevision",VpnOptions.revision(this),
            "secondsLeft",Math.max(0,(stopAt-SystemClock.elapsedRealtime()+999)/1000));
    }
    private static final String[] SITES={"","192.0.2.101","192.0.2.102","192.0.2.103"};
    private int nodeTests;
    void nodeTime(int i,int stamp){
        if(nodes==null||i<0||i>=nodes.length()||nodeTests>=3)return;
        int id=nodes.optInt(i),before=epoch;
        if(id<1||id>=SITES.length){send("nodeTime","index",i,"stamp",stamp,"ms",-2);return;}
        nodeTests++;
        tests.execute(()->{
            java.lang.Process p=null;
            int result=-1;
            try{
                ProcessBuilder builder=new ProcessBuilder("/system/bin/ping","-n","-c","3","-W","1","-w","4",SITES[id]);
                builder.environment().put("LC_ALL","C");p=builder.start();
                if(p.waitFor(5,TimeUnit.SECONDS)){
                    java.util.ArrayList<Integer> times=new java.util.ArrayList<>();
                    java.util.regex.Pattern re=java.util.regex.Pattern.compile("time[=<]([0-9.]+)\\s*ms");
                    try(BufferedReader reader=new BufferedReader(new InputStreamReader(p.getInputStream()))){
                        for(String line;(line=reader.readLine())!=null;){
                            java.util.regex.Matcher m=re.matcher(line);
                            if(m.find())times.add(Math.max(1,Math.round(Float.parseFloat(m.group(1)))));
                        }
                    }
                    java.util.Collections.sort(times);
                    if(!times.isEmpty())result=times.size()==2?(times.get(0)+times.get(1)+1)/2:times.get(times.size()/2);
                }
            }catch(Exception ignored){}finally{if(p!=null)p.destroy();}
            final int ms=result;
            main.post(()->{nodeTests--;if(epoch==before&&nodes!=null&&nodes.optInt(i)==id)send("nodeTime","index",i,"stamp",stamp,"ms",ms);});
        });
    }
    void measure(final int index,final int stamp){
        if(index<0||index>=targets.length()||!online||testing>=2)return;
        final int g=gen,seq=Tunnel.sequence;
        final String target=targets.optString(index);
        testing++;
        tests.execute(()->{
            long elapsed=-1;
            try{elapsed=Tunnel.delay(this,target,seq);}catch(Exception|LinkageError ignored){}
            final long ms=elapsed;
            main.post(()->{
                testing--;
                if(g==gen&&online&&seq==Tunnel.sequence)send("latency","metric","ttfb","stamp",stamp,"index",index,"ms",ms);
            });
        });
    }
    boolean waiting,online,loaded,switching;
    JSONArray names,nodes;
    String ticket;
    Device lease;
    final Runnable pulse=this::refreshLease;
    final Handler main=new Handler(Looper.getMainLooper());
    final Runnable callback=this::update;
    public void onCreate(Bundle saved){
        super.onCreate(saved);
        FrameLayout container=new FrameLayout(this);
        view=new WebView(this);
        hint=new TextView(this);
        hint.setBackgroundColor(0xfff4f8ff);hint.setTextColor(0xff145ac9);
        hint.setTextSize(16);hint.setGravity(Gravity.CENTER);
        hint.setText("正在打开 CNKD 青阳网络代理…");
        container.addView(view,-1,-1);container.addView(hint,-1,-1);setContentView(container);
        container.setOnApplyWindowInsetsListener((v,w)->{
            v.setPadding(w.getSystemWindowInsetLeft(),w.getSystemWindowInsetTop(),w.getSystemWindowInsetRight(),w.getSystemWindowInsetBottom());
            return w.consumeSystemWindowInsets();
        });
        hint.setOnClickListener(v->{hint.setText("重新加载中…");view.loadUrl(HOME);});
        WebSettings settings=view.getSettings();
        settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        targets=Tunnel.probeTargets(this);
        settings.setUserAgentString(settings.getUserAgentString()+" CNKD-Android/1 CNKD-Device/6 CNKD-Network/1 CNKD-Update/0.7.8 CNKD-SessionUI/1 CNKD-Routing/1 CNKD-Switch/1 CNKD-Transfer/1 CNKD-NodeRTT/1 CNKD-TTFB/1 CNKD-Probes/"+targets.length());
        CookieManager.getInstance().setAcceptThirdPartyCookies(view,false);
        view.setWebChromeClient(new WebChromeClient());
        view.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView web,WebResourceRequest request){
                String url=request.getUrl().toString();
                if(request.isForMainFrame()&&HOME.equals(url))return false;
                if(request.isForMainFrame()&&request.hasGesture()&&url.matches("https://vpn\\.cnkd\\.fun/(?:privacy/|guide/|preview/|terms/|help/|download/)?"))external(url);
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView web,WebResourceRequest r){
                if(!r.getUrl().toString().startsWith("https://vpn.cnkd.fun/")||(r.isForMainFrame()&&!HOME.equals(r.getUrl().toString())))
                    return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
                return null;
            }
            @Override public void onPageStarted(WebView w,String url,android.graphics.Bitmap b){
                updater.resetAccount();clear();loaded=true;hint.setVisibility(View.VISIBLE);
            }
            @Override public void onPageFinished(WebView w,String url){
                if(loaded&&HOME.equals(url))hint.setVisibility(View.GONE);
            }
            @Override public void onReceivedError(WebView w,WebResourceRequest r,WebResourceError e){if(r.isForMainFrame())problem();}
            @Override public void onReceivedHttpError(WebView w,WebResourceRequest r,WebResourceResponse e){if(r.isForMainFrame())problem();}
            @Override public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail detail){clear();finish();return true;}
        });
        view.addJavascriptInterface(new Bridge(),"CNKDAndroid");
        Tunnel.notifyPage=callback;
        Tunnel.stopRequest=this::externalStop;
        updater=new Updater(this);main.postDelayed(checkRelease,16000);
        view.loadUrl(HOME);
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        if(Intent.ACTION_MAIN.equals(intent.getAction()))updater.check(false);
    }
    void problem(){loaded=false;clear();hint.setText("账号页面暂时无法打开，点按重试");hint.setVisibility(View.VISIBLE);}
    void external(String url){
        try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE));}
        catch(Exception e){send("browserFailed");}
    }
    final class Bridge {
        @JavascriptInterface public void postMessage(String text) {
            if(text==null||text.length()>4096)return;
            main.post(()->{
                if(isDestroyed()||!loaded||!HOME.equals(view.getUrl()))return;
                try{handle(new JSONObject(text));}catch(Exception e){fail("profile");}
            });
        }
    }
    void handle(JSONObject msg) throws Exception{
        String action=msg.getString("action");
        if(action.equals("pauseUpdate")){updater.pause();return;}
        if(action.equals("autoUpdate")){updater.preference(msg.getBoolean("enabled"));return;}
        if(action.equals("updateState")){updater.state("",-1);return;}
        if(action.equals("checkRelease")){updater.check(true);return;}
        if(action.equals("restoring")){updater.resetAccount();return;}
        if(action.equals("approved")||action.equals("noApproval")){
            if(!io.isShutdown())io.execute(()->CookieManager.getInstance().flush());
            updater.account(action.equals("approved"));
            if(firstCheck){main.removeCallbacks(checkRelease);main.post(checkRelease);}
            return;
        }
        if(action.equals("routes")&&epoch==msg.optInt("epoch",-2)&&nodes!=null){
            JSONArray next=msg.getJSONArray("nodes"),titles=msg.getJSONArray("names");
            int id=nodes.getInt(selected);
            if(next.length()!=titles.length())return;
            for(int i=0;i<next.length();i++)if(next.getInt(i)==id){
                selected=i;nodes=next;names=titles;send("routes","index",i,"nodes",names);break;
            }
            return;
        }
        if(action.equals("identify")){
            io.execute(()->{
                try{
                    String key=Device.publicKey();
                    main.post(()->send("identity","platform","Android","key",key));
                }catch(Exception e){main.post(()->send("identityFailed"));}
            });return;
        }
        if(action.equals("browser")){
            String ticket=msg.getString("ticket");
            if(ticket.matches("[a-zA-Z0-9_-]{43}"))external(HOME+"#pair="+ticket);
            return;
        }
        if(action.equals("clear")){clear();return;}
        if(action.equals("sync")){
            clear();epoch=msg.getInt("epoch");
            names=msg.getJSONArray("names");nodes=msg.getJSONArray("nodes");
            if(names.length()<1||names.length()!=nodes.length())throw new JSONException("nodes");
            selected=0;send("ready","nodes",names,"manualOnly",Tunnel.paused(this),
                "bypassRevision",VpnOptions.revision(this));return;
        }
        if(names==null||epoch!=msg.optInt("epoch",-2))return;
        if(action.equals("network")){reportNetwork();return;}
        if(action.equals("apps")){
            if(!online&&!waiting&&!switching&&!isFinishing())VpnOptions.choose(this);
            return;
        }
        if(action.equals("timer")){
            int minutes=msg.optInt("minutes",-1);
            if(online&&minutes>=0&&minutes<=1440){
                main.removeCallbacks(timer);
                stopAt=minutes==0?0:SystemClock.elapsedRealtime()+minutes*60000L;
                if(stopAt>0)main.post(timer);
                reportNetwork();
            }
            return;
        }
        if(action.equals("nodeTime")){nodeTime(msg.getInt("index"),msg.getInt("stamp"));return;}
        if(action.equals("latency")){measure(msg.getInt("index"),msg.getInt("stamp"));return;}
        boolean opening=action.equals("start")||(action.equals("route")&&online);
        if(opening){
            if(switching||waiting||permission!=-1||ticket!=null)return;
            explicitStart=msg.optBoolean("manual",false);
            if(!explicitStart&&Tunnel.paused(this)){
                // Older membership pages do not distinguish a button press from
                // autostart. Require a local confirmation before resuming.
                if(msg.has("manual")||isFinishing()){send("stopped","cause","system");return;}
                final int current=gen;
                new android.app.AlertDialog.Builder(this)
                    .setTitle("恢复 VPN 连接？")
                    .setMessage("已从系统或通知栏断开。仅在你确认后重新连接。")
                    .setNegativeButton("保持断开",(d,w)->{if(current==gen)send("stopped","cause","system");})
                    .setOnCancelListener(d->{if(current==gen)send("stopped","cause","system");})
                    .setPositiveButton("连接",(d,w)->{
                        if(current!=gen||isDestroyed()||!loaded)return;
                        try{handle(msg.put("manual",true));}catch(Exception e){fail("profile");}
                    }).show();
                return;
            }
            attemptId=msg.optInt("attemptId",0);
            plan=new VpnOptions(this,msg);
            if(!explicitStart&&msg.has("bypassRevision")&&msg.optLong("bypassRevision",-1)!=plan.revision){
                send("failed","reason","apps_changed");return;
            }
            gen++;
            policy=msg.optInt("policy",2);
            if(policy<0||policy>2)throw new JSONException("policy");
        }
        switch(action){
            case "route":
                selected=msg.getInt("index");names.getString(selected);
                send("route","index",selected,"changing",online);
                if(online){switching=true;main.removeCallbacks(pulse);ticket=msg.getString("ticket");startVpn();}break;
            case "start":ticket=msg.getString("ticket");startVpn();break;
            case "stop":disconnect(()->send("stopped"));break;
        }
    }
    void scheduleProof(Device active,boolean retry){
        main.removeCallbacks(pulse);
        long left=active.until-SystemClock.elapsedRealtime();
        if(left<=0){fail("expired_lease");return;}
        main.postDelayed(pulse,Math.min(left,retry?3500:DeviceWire.renewAfter(left)));
    }
    void refreshLease(){
        Device active=lease;
        if(active==null||!online||io.isShutdown()||switching)return;
        if(active.until<=SystemClock.elapsedRealtime()){fail("expired_lease");return;}
        io.execute(()->{
            try{
                active.keep();
                main.post(()->{if(lease==active&&!switching)scheduleProof(active,false);});
            }catch(Exception e){main.post(()->{
                if(lease!=active||switching)return;
                String reason=e instanceof Device.Denied?((Device.Denied)e).reason:"device_response";
                if(DeviceWire.transientReason(reason))scheduleProof(active,true);
                else fail(reason);
            });}
        });
    }
    void fetch(final int g,final String challenge,final int node,final int mode,final VpnOptions options){
        Device grant=null;
        try{
            long started=SystemClock.elapsedRealtime();
            JSONObject data=Device.call("open",challenge,node,0);
            grant=new Device(data.getString("ticket"),node);
            if(!data.optBoolean("ready"))throw new Device.Denied("node_timeout");
            grant.accepted(data,started);
            String config=Tunnel.build(this,data.getJSONObject("route"),mode,options);
            final Device obtained=grant;
            main.post(()->{
                if(g!=gen||isDestroyed()){
                    if(!io.isShutdown())io.execute(obtained::close);
                    else new Thread(obtained::close,"release-late-lease").start();
                    return;
                }
                if(switching){Tunnel.revoke();switching=false;}
                send("switchStage","stage","launch","index",selected);
                lease=obtained;
                launch(config,options);
            });
        }catch(Exception e){
            if(grant!=null)grant.close();
            String reason=e instanceof Device.Denied?((Device.Denied)e).reason:grant!=null?"profile":"device_response";
            main.post(()->{if(g==gen)fail(reason);});
        }
    }
    void startVpn(){
        try{
            Intent request=VpnService.prepare(this);
            if(request!=null){permission=gen;startActivityForResult(request,11);return;}
            final int g=gen,node=nodes.getInt(selected),mode=policy;
            final String challenge=ticket;ticket=null;
            send("switchStage","stage","node","index",selected);
            final VpnOptions options=plan;
            io.execute(()->fetch(g,challenge,node,mode,options));
        }catch(Exception e){fail("launch");}
    }
    void launch(String config,VpnOptions options){
        try{
            int seq=Tunnel.stage(config,options);
            waiting=true;online=false;
            startForegroundService(new Intent(this,Tunnel.class).putExtra("seq",seq));
            main.postDelayed(()->{if(waiting&&Tunnel.sequence==seq)fail("launch");},15000);
            if(Build.VERSION.SDK_INT>=33 &&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=PackageManager.PERMISSION_GRANTED
               &&!getPreferences(MODE_PRIVATE).getBoolean("asked",false)){
                getPreferences(MODE_PRIVATE).edit().putBoolean("asked",true).apply();
                requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},12);
            }
        }catch(Exception e){fail("launch");}
    }
    @Override protected void onActivityResult(int req,int result,Intent data){
        super.onActivityResult(req,result,data);
        if(req==71){updater.permissionResult();return;}
        if(req==11&&permission==gen&&names!=null){
            permission=-1;
            if(result==RESULT_OK)startVpn();else fail("permission");
        }
    }
    void update(){
        if(names==null||isDestroyed())return;
        if(waiting&&Tunnel.running){
            waiting=false;online=true;scheduleProof(lease,false);if(!online)return;
            if(explicitStart)Tunnel.pause(this,false);
            send("running","name",names.optString(selected),"port",-1,"policy",policy,
                "attemptId",attemptId,"node",lease.node,"bypassRevision",plan.revision);
            reportNetwork();
        }else if(waiting){fail("launch");}
        else if(online&&!Tunnel.running){releaseLease();send("stopped");}
    }
    void fail(String reason){disconnect(()->send("failed","reason",reason));}
    void releaseLease(){
        main.removeCallbacks(timer);stopAt=0;plan=null;
        gen++;switching=waiting=online=false;permission=-1;ticket=null;
        main.removeCallbacks(pulse);
        Device old=lease;lease=null;
        if(old!=null&&!io.isShutdown())io.execute(old::close);
    }
    void disconnect(Runnable complete){
        releaseLease();
        Tunnel.stop(this,complete);
    }
    void clear(){epoch=-1;names=nodes=null;disconnect(()->{});}
    void send(String type,Object... values){
        if(!loaded||isDestroyed()||!HOME.equals(view.getUrl()))return;
        try{
            JSONObject msg=new JSONObject().put("type",type).put("epoch",epoch);
            for(int i=0;i<values.length;i+=2)msg.put((String)values[i],values[i+1]);
            view.evaluateJavascript("window.dispatchEvent(new CustomEvent('qingyang',{detail:"+msg+"}))",null);
        }catch(Exception ignored){}
    }
    @Override protected void onStop(){
        super.onStop();
        // Persist the app's HttpOnly login when the activity leaves the foreground.
        if(!io.isShutdown())io.execute(()->CookieManager.getInstance().flush());
    }
    @Override protected void onResume(){
        super.onResume();
        if(stopAt!=0){main.removeCallbacks(timer);timer.run();}
    }
    @Override protected void onDestroy(){
        tests.shutdownNow();
        if(Tunnel.notifyPage==callback){Tunnel.notifyPage=null;Tunnel.stopRequest=null;clear();}
        updater.destroy();io.shutdown();main.removeCallbacksAndMessages(null);
        view.removeJavascriptInterface("CNKDAndroid");view.destroy();super.onDestroy();
    }
}
