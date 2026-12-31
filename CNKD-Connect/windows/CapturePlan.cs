using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Principal;
using System.Text.RegularExpressions;

// One immutable plan per connection. The web view supplies only bounded options,
// never native config fragments, routes, driver names or arbitrary DNS endpoints.
internal sealed class CapturePlan {
  internal readonly bool Tun;
  internal readonly string Stack, Dns;
  internal readonly int Mtu;
  internal readonly string[] DirectApps;
  internal readonly string Adapter;
  internal static bool Elevated {
    get {return new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator);}
  }
  internal CapturePlan(bool tun=false,string stack=null,int mtu=0,string dns=null,string[] directApps=null){
    Tun=tun;Stack=stack??"mixed";Mtu=mtu==0?1400:mtu;Dns=dns??"cloudflare";
    if(!new[]{"mixed","system","gvisor"}.Contains(Stack)||Mtu<1280||Mtu>1500||
       !new[]{"cloudflare","google","auto"}.Contains(Dns))throw new InvalidDataException();
    directApps=directApps??new string[0];
    if(directApps.Length>16||directApps.Any(x=>x==null||!Regex.IsMatch(x,@"\A[\p{L}\p{N}_.-][\p{L}\p{N}_. -]{0,58}\.exe\z",RegexOptions.IgnoreCase|RegexOptions.CultureInvariant)))
      throw new InvalidDataException();
    DirectApps=directApps.Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
    Adapter="CNKD-"+Guid.NewGuid().ToString("N").Substring(0,8);
  }
  internal NetworkInterface FindAdapter(){
    return NetworkInterface.GetAllNetworkInterfaces().FirstOrDefault(a=>a.Name==Adapter);
  }
  internal bool Ready {
    get {
      if(!Tun)return true;
      try{
        var a=FindAdapter();
        return a!=null&&a.OperationalStatus==OperationalStatus.Up&&a.GetIPProperties().UnicastAddresses.Any(x=>x.Address.AddressFamily==AddressFamily.InterNetwork);
      }catch(NetworkInformationException){return false;}
    }
  }
  internal void Apply(Dictionary<string,object> config,string server){
    if(!Tun)return;
    IPAddress ip;
    if(!IPAddress.TryParse(server,out ip)||ip.AddressFamily!=AddressFamily.InterNetwork)
      throw new InvalidDataException("TUN requires an IPv4 node");
    // Keep the lease heartbeat and the transport off the virtual route.
    var exclude=new[]{Device.Origin+"/32",ip.ToString()+"/32"}.Distinct().ToArray();
    config["tun"]=new Dictionary<string,object>{
      {"enable",true},{"device",Adapter},{"stack",Stack},{"mtu",Mtu},
      {"auto-route",true},{"auto-detect-interface",true},{"strict-route",false},
      {"route-exclude-address",exclude},{"dns-hijack",new[]{"any:53","tcp://any:53"}}
    };
    var resolvers=Dns=="google"?new[]{"8.8.8.8","8.8.4.4"}:
      Dns=="cloudflare"?new[]{"1.1.1.1","1.0.0.1"}:new[]{"1.1.1.1","8.8.8.8"};
    config["dns"]=new Dictionary<string,object>{
      {"enable",true},{"ipv6",false},{"enhanced-mode","fake-ip"},
      {"fake-ip-range","198.18.0.1/16"},{"nameserver",resolvers},
      {"fake-ip-filter",new[]{"localhost","+.lan","+.local","+.cnkd.fun"}}
    };
    if(DirectApps.Length>0){
      config["find-process-mode"]="always";
      config["rules"]=DirectApps.Select(x=>"PROCESS-NAME,"+x+",DIRECT").Concat((string[])config["rules"]).ToArray();
    }
  }
}
