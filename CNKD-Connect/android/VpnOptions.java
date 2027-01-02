package fun.cnkd.qingyang;

import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import java.util.*;
import org.json.JSONObject;

// The native picker owns app visibility. Only a count crosses the web bridge.
final class VpnOptions {
    final int mtu;
    final long revision;
    static long revision(Context ctx){
        return ctx.getSharedPreferences(PREF,0).getLong("revision",0);
    }
    final String[] servers;
    final Set<String> bypass;
    private static final String PREF="vpn-routing",KEY="excluded";
    static Set<String> exclusions(Context c){
        return new HashSet<>(c.getSharedPreferences(PREF,0).getStringSet(KEY,Collections.emptySet()));
    }
    VpnOptions(Context c,JSONObject msg){
        mtu=msg.optInt("mtu",1400);
        if(mtu<1280||mtu>1500)throw new IllegalArgumentException();
        switch(msg.optString("dns","auto")){
            case "cloudflare":servers=new String[]{"1.1.1.1","1.0.0.1"};break;
            case "google":servers=new String[]{"8.8.8.8","8.8.4.4"};break;
            case "auto":servers=new String[]{"1.1.1.1","8.8.8.8"};break;
            default:throw new IllegalArgumentException();
        }
        bypass=exclusions(c);
        revision=revision(c);
    }
    static void choose(Main app){
        PackageManager pm=app.getPackageManager();
        Intent query=new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        Set<String> chosen=exclusions(app);
        Map<String,String> labels=new HashMap<>();
        for(ResolveInfo item:pm.queryIntentActivities(query,0)){
            String name=item.activityInfo.packageName;
            if(!name.equals(app.getPackageName()))
                labels.put(name,item.loadLabel(pm).toString().replaceAll("[\\r\\n]"," ")+"\n"+name);
        }
        // Keep previously selected packages visible even after uninstall.
        for(String name:chosen)if(!labels.containsKey(name))labels.put(name,name);
        List<String> ids=new ArrayList<>(labels.keySet());
        Collections.sort(ids,(a,b)->labels.get(a).compareToIgnoreCase(labels.get(b)));
        String[] names=new String[ids.size()];
        boolean[] checked=new boolean[ids.size()];
        for(int i=0;i<ids.size();i++){names[i]=labels.get(ids.get(i));checked[i]=chosen.contains(ids.get(i));}
        new AlertDialog.Builder(app)
            .setTitle("勾选不经过 VPN 的应用")
            .setMultiChoiceItems(names,checked,(dialog,i,on)->{
                if(on)chosen.add(ids.get(i));else chosen.remove(ids.get(i));
            }).setNegativeButton("取消",null)
            .setPositiveButton("保存",(dialog,w)->{
                if(!chosen.equals(exclusions(app))){
                    app.getSharedPreferences(PREF,0).edit().putStringSet(KEY,chosen)
                        .putLong("revision",revision(app)+1).apply();
                }
                app.reportNetwork();
            }).show();
    }
}
