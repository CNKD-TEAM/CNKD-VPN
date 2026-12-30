using System;
using Microsoft.Win32;
using System.Runtime.InteropServices;


// Apply only after the owned listener is ready and the connection preference permits it.
sealed class ProxySession {
#if PROXY_FIXTURE
  internal static readonly string Fixture=@"Software\CNKD\ProxyTests\"+Guid.NewGuid().ToString("N");
  internal static readonly string Settings=Fixture+@"\Settings",Receipt=Fixture+@"\Receipt";
  static void Notify(){}
#else
  const string Settings=@"Software\Microsoft\Windows\CurrentVersion\Internet Settings";
  const string Receipt=@"Software\CNKD\Qingyang\TemporaryProxy";
  [DllImport("wininet.dll", SetLastError=true)]
  static extern bool InternetSetOption(IntPtr internet,int option,IntPtr value,int length);
  static void Notify(){
    InternetSetOption(IntPtr.Zero,39,IntPtr.Zero,0);
    InternetSetOption(IntPtr.Zero,37,IntPtr.Zero,0);
  }
#endif
  string assigned;
  public bool Active {get{return assigned!=null;}}
  public static bool Matches(string key,int enabled,string address){
    int port;
    return !String.IsNullOrEmpty(key)&&key.StartsWith("127.0.0.1:",StringComparison.Ordinal)&&
      int.TryParse(key.Substring(10),out port)&&port>=1024&&port<=65535&&key==address&&enabled==1;
  }
  public string Release(bool recover=false){
    if(!recover&&!Active)return "系统代理未启用。";
    try{
      using(var r=Registry.CurrentUser.OpenSubKey(Receipt)){
        if(r==null){assigned=null;return "系统代理未启用。";}
        string target=r.GetValue("Endpoint") as string;
        if(!recover&&assigned!=target){assigned=null;return "系统设置已由其他程序接管。";}
        using(var k=Registry.CurrentUser.OpenSubKey(Settings,true)){
          if(k==null)throw new InvalidOperationException();
          var current=k.GetValue("ProxyServer") as string;
          if(Matches(target,Convert.ToInt32(k.GetValue("ProxyEnable",0)),current)){
            if(Convert.ToInt32(r.GetValue("HadFlag",1))==0)k.DeleteValue("ProxyEnable",false);
            else k.SetValue("ProxyEnable",0,RegistryValueKind.DWord);
            if(r.GetValue("OldServer")==null)k.DeleteValue("ProxyServer",false);
            else k.SetValue("ProxyServer",(string)r.GetValue("OldServer"),RegistryValueKind.String);
            Notify();
          }else if(current==target&&Convert.ToInt32(k.GetValue("ProxyEnable",0))==0){
            if(r.GetValue("OldServer")==null)k.DeleteValue("ProxyServer",false);
            else k.SetValue("ProxyServer",(string)r.GetValue("OldServer"),RegistryValueKind.String);
          }
        }
      }
      Registry.CurrentUser.DeleteSubKey(Receipt,false);
      assigned=null;return "已结束临时代理。若有手动修改，将保留新的系统设置。";
    }catch(Exception){return "恢复失败，请在 Windows 设置中核对代理。";}
  }
  public string Enable(int port){
    if(Active)return "已为本次连接启用系统代理。";
    if(port<1024||port>65535)return "本机地址无效。";
    string target="127.0.0.1:"+port;
    try{
      using(var k=Registry.CurrentUser.OpenSubKey(Settings,true)){
        if(k==null||Convert.ToInt32(k.GetValue("ProxyEnable",0))!=0||!String.IsNullOrWhiteSpace(k.GetValue("AutoConfigURL") as string))
          return "检测到已启用的代理或脚本，请继续使用本机地址。";
        if((k.GetValue("ProxyServer")!=null&&k.GetValueKind("ProxyServer")!=RegistryValueKind.String)||
           (k.GetValue("ProxyEnable")!=null&&k.GetValueKind("ProxyEnable")!=RegistryValueKind.DWord))
          return "系统代理由其他组件管理，已保留原设置。";
        using(var old=Registry.CurrentUser.OpenSubKey(Receipt)){
          if(old!=null)return "请先关闭窗口再重启，核对上次系统配置。";
        }
        using(var r=Registry.CurrentUser.CreateSubKey(Receipt)){
          r.SetValue("Endpoint",target);
          r.SetValue("HadFlag",k.GetValue("ProxyEnable")==null?0:1,RegistryValueKind.DWord);
          if(k.GetValue("ProxyServer") is string)r.SetValue("OldServer",(string)k.GetValue("ProxyServer"));
          r.Flush();
        }
        assigned=target;
        k.SetValue("ProxyServer",target,RegistryValueKind.String);
        k.SetValue("ProxyEnable",1,RegistryValueKind.DWord);
        Notify();
      }
      return "系统代理已启用，断开连接或退出时会恢复原设置。";
    }catch(Exception){Release();return "无法修改系统代理，请在 Windows 设置中核对。";}
  }
}
