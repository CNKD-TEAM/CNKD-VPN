using System;
using System.Windows.Forms;
using System.Threading;
using System.Threading.Tasks;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Diagnostics;
using System.Reflection;
using System.Text.RegularExpressions;

internal sealed class Updater {
  const string Base="https://vpn.cnkd.fun/api/connect/";
  readonly Form form;
  readonly Func<Task<string>> cookie;
  readonly Func<int> browserPid;
  bool? approved;
  int generation;
  readonly CancellationTokenSource stop=new CancellationTokenSource();
  readonly string current=Assembly.GetExecutingAssembly().GetName().Version.ToString(3);
  DateTime next=DateTime.UtcNow;
  bool busy,waiting,initial=true;
  Release latest;
  string raw;
  readonly Action<object> send;
  CancellationTokenSource transfer;
  bool auto=true,foreground;
  const string Pref=@"HKEY_CURRENT_USER\Software\CNKD\Qingyang";
  internal Updater(Form f,Func<Task<string>> get,Func<int> pid,Action<object> notify){
    form=f;cookie=get;browserPid=pid;send=notify;
    try{auto=(int)Microsoft.Win32.Registry.GetValue(Pref,"AutoUpdate",1)!=0;}catch{}
  }
  internal void State(string text,int percent){
    if(stop.IsCancellationRequested)return;
    try{send(new{type="transfer",text,percent,auto});}
    catch(InvalidOperationException){}catch(System.Runtime.InteropServices.COMException){}
  }
  internal void Preference(bool value){
    try{Microsoft.Win32.Registry.SetValue(Pref,"AutoUpdate",value?1:0);auto=value;}
    catch{Info("未能保存自动下载设置。");}
    if(!auto&&!foreground)Pause();
    State(auto?"已开启自动下载":"已切换为手动下载",-1);
  }
  internal void Pause(){waiting=false;if(transfer!=null)transfer.Cancel();}
  internal void Schedule(){next=DateTime.UtcNow.AddSeconds(16);}
  internal void ResetAccount(){generation++;approved=null;Pause();}
  internal void Cancel(){stop.Cancel();}
  internal void Tick(){if(DateTime.UtcNow>=next&&!waiting)Check(false);}
  void Info(string message){if(!stop.IsCancellationRequested)MessageBox.Show(form,message,Release.Product,MessageBoxButtons.OK,MessageBoxIcon.Information);}
  static HttpClient Client(int seconds){
    return new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseProxy=false,UseCookies=false}){Timeout=TimeSpan.FromSeconds(seconds),MaxResponseContentBufferSize=8192};
  }
  internal async void Check(bool manual){
    if(busy||stop.IsCancellationRequested)return;
    initial=false;busy=true;waiting=false;foreground=manual;
    State("正在检查更新…",-1);
    next=DateTime.UtcNow.AddHours(4);
    try{
      using(var http=Client(25)){
        http.DefaultRequestHeaders.CacheControl=new System.Net.Http.Headers.CacheControlHeaderValue{NoCache=true};
        var response=await http.GetAsync(Base+"version/windows",stop.Token);
        using(response){
          if(response.StatusCode!=HttpStatusCode.OK)throw new IOException();
          raw=await response.Content.ReadAsStringAsync();
        }
      }
      if(stop.IsCancellationRequested)return;
      latest=Release.Verify(raw);
      if(latest==null||new Version(latest.version)<=new Version(current)){
        State(latest==null?"更新推送已暂停":"已是最新版本 "+current,-1);
        if(manual)Info(latest==null?"更新推送已暂停":"已是最新版本 "+current);
        return;
      }
      if(manual||!auto){
        foreground=true;
        State("可更新至 "+latest.version,-1);
        if(MessageBox.Show(form,"青阳 "+latest.version+"\r\n\r\n"+latest.notes+"\r\n\r\n是否在后台下载？安装前会再次确认。",
          "青阳客户端更新",MessageBoxButtons.YesNo,MessageBoxIcon.Information)!=DialogResult.Yes)return;
      }
      await Download();
    }catch{next=DateTime.UtcNow.AddMinutes(15);State("暂时无法检查更新",-1);if(manual)Info("未能检查更新，请稍后重试。");}
    finally{busy=false;if(waiting&&approved==true)Account(true);}
  }
  internal async void Account(bool ok){
    approved=ok;if(!ok&&transfer!=null)transfer.Cancel();
    if(stop.IsCancellationRequested)return;
    if(initial){Check(false);return;}
    if(!ok||!waiting||busy)return;
    busy=true;waiting=false;
    try{await Download();}catch{Info("请在设置中重新检查更新。");}finally{busy=false;}
  }
  async Task Download(){
    int currentGeneration=generation;
    if(approved!=true){
      waiting=true;if(foreground)Info(approved==null?"正在恢复账号，核验通过后继续下载。":"更新仅供已审批且未暂停的会员。核验通过后继续下载。");return;
    }
    var sid=await cookie();
    if(stop.IsCancellationRequested||generation!=currentGeneration||approved!=true)return;
    if(sid==null||!Regex.IsMatch(sid,@"\A[a-zA-Z0-9_-]{43}\z")){
      Info("暂时无法读取本机登录状态，请先同步账号，再检查更新。");return;
    }
    string root=AppDomain.CurrentDomain.BaseDirectory;
    string folder=Path.Combine(root,".qingyang-"+Guid.NewGuid().ToString("N"));
    string cache=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CNKD","Qingyang","Updates");
    using(var cancel=CancellationTokenSource.CreateLinkedTokenSource(stop.Token)){
      transfer=cancel;cancel.CancelAfter(TimeSpan.FromMinutes(12));
      bool handed=false;
      try{
        State("正在准备下载",0);
        Directory.CreateDirectory(cache);Release.Plain(cache);
        string part=Path.Combine(cache,latest.sha256+".part");
        foreach(string f in Directory.GetFiles(cache,"*.part"))
          if(f!=part&&Regex.IsMatch(Path.GetFileName(f),@"\A[a-f0-9]{64}\.part\z")){Release.Plain(f);File.Delete(f);}
        var progress=new Progress<int>(p=>{if(transfer==cancel&&!cancel.IsCancellationRequested&&busy)State(p==100?"正在校验更新包":"正在下载 "+p+"%",p);});
        bool fallback=false;
        try{await Task.Run(()=>Transfer.Prepare(latest,sid,part,progress,cancel.Token),cancel.Token);}
        catch(Exception){
          cancel.Token.ThrowIfCancellationRequested();
          if(!foreground)throw;
          fallback=true;
        }
        if(fallback){
          using(var http=Client(90)){
            http.DefaultRequestHeaders.Add("Cookie","__Host-cnkd-session="+sid);
            using(var response=await http.GetAsync(Base+"build/windows?version="+latest.version,HttpCompletionOption.ResponseHeadersRead,cancel.Token)){
              if(response.StatusCode!=HttpStatusCode.OK)throw new IOException();
              if(File.Exists(part))Release.Plain(part);
              using(var src=await response.Content.ReadAsStreamAsync())
              using(var dst=File.Open(part,FileMode.Create,FileAccess.ReadWrite,FileShare.None)){
                var buf=new byte[65536];int count=0,n,last=-1;
                while((n=await src.ReadAsync(buf,0,buf.Length,cancel.Token))>0){
                  if((count+=n)>latest.size)throw new InvalidDataException();
                  await dst.WriteAsync(buf,0,n,cancel.Token);
                  int pct=(int)(count*100L/latest.size);
                  if(last!=pct){last=pct;State("备用下载 "+pct+"%",pct);}
                }
                dst.Position=0;await Task.Run(()=>latest.Validate(dst));
              }
            }
          }
        }
        cancel.Token.ThrowIfCancellationRequested();
        if(currentGeneration!=generation||approved!=true)return;
        State("新版本已就绪，等待确认安装",-1);
        if(MessageBox.Show(form,"青阳 "+latest.version+" 已下载并通过校验。\r\n\r\n"+latest.notes+
          "\r\n\r\n安装时将断开并重启，保留有效登录和设备配对。现在安装吗？","青阳客户端更新",
          MessageBoxButtons.YesNo,MessageBoxIcon.Information)!=DialogResult.Yes)return;
        using(var http=Client(25)){
          http.DefaultRequestHeaders.Add("Cookie","__Host-cnkd-session="+sid);
          using(var r=await http.GetAsync(Base+"transfer/windows?version="+latest.version,HttpCompletionOption.ResponseHeadersRead,cancel.Token))
            if(r.StatusCode!=HttpStatusCode.OK)throw new IOException();
        }
        cancel.Token.ThrowIfCancellationRequested();
        if(currentGeneration!=generation||approved!=true)return;
        Directory.CreateDirectory(folder);Release.Plain(folder);
        Release.Plain(part);
        File.Copy(part,Path.Combine(folder,"download.zip"),false);
        File.Delete(part);
        string helper=Path.Combine(folder,"Apply.exe");
        File.WriteAllText(Path.Combine(folder,"release.json"),raw);
        using(var input=Assembly.GetExecutingAssembly().GetManifestResourceStream("Apply.exe"))
        using(var file=File.Open(helper,FileMode.CreateNew,FileAccess.Write,FileShare.None))input.CopyTo(file);
        Process.Start(new ProcessStartInfo(helper,Process.GetCurrentProcess().Id.ToString()+" "+browserPid().ToString()){WorkingDirectory=folder,UseShellExecute=false});
        handed=true;form.Close();
      }catch(OperationCanceledException){State("已暂停，可在检查更新时继续",-1);}
      catch{State("未完成，检查更新可重试",-1);if(foreground)Info("下载或校验失败，请核对会员资格和解压目录写入权限。");}
      finally{
        transfer=null;
        if(!handed&&Directory.Exists(folder)){
          try{
            Release.Plain(folder);
            foreach(string name in new[]{"release.json","Apply.exe","download.zip"})File.Delete(Path.Combine(folder,name));
            Directory.Delete(folder);
          }catch{}
        }
      }
    }
  }
}
