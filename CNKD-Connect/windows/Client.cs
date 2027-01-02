using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Text.RegularExpressions;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
[assembly: System.Reflection.AssemblyTitle("CNKD 青阳网络代理")]
[assembly: System.Reflection.AssemblyProduct("CNKD 青阳网络代理")]
[assembly: System.Reflection.AssemblyCompany("CNKD")]
[assembly: System.Reflection.AssemblyVersion("0.7.8.0")]
sealed class Client : Form {
  const string Home="https://vpn.cnkd.fun/app/";
  readonly WebView2 view=new WebView2();
  readonly ProxySession proxy=new ProxySession();
  readonly Network net=new Network();
  readonly JavaScriptSerializer json=new JavaScriptSerializer();
  CancellationTokenSource lifetime=new CancellationTokenSource();
  bool busy=false,expected=false;
  readonly NotifyIcon tray=new NotifyIcon();
  readonly Stopwatch sessionClock=new Stopwatch();
  long endAt;
  void RestoreWindow(){
    Show();WindowState=FormWindowState.Normal;Activate();tray.Visible=false;
  }
  void StopSession(string cause){
    var previous=net.Plan;
    string proxyNote=End();
    bool cleanupPending=proxy.Active;
    if(previous.Tun){
      try{cleanupPending|=previous.FindAdapter()!=null;}
      catch(System.Net.NetworkInformation.NetworkInformationException){cleanupPending=true;}
      proxyNote=cleanupPending?"请核对虚拟网卡和系统代理。":"本次虚拟网卡已释放。";
    }
    Send(new{epoch,type="stopped",cause,proxyNote,cleanupPending});
  }
  void ReportNetwork(){
    string adapter=net.Plan.Tun?net.Plan.Adapter:"";
    Send(new{epoch,type="network",elevated=CapturePlan.Elevated,pinned=TopMost,
      adapter,ready=expected&&net.Ready,systemOn=proxy.Active,workingSet=net.WorkingSet,
      secondsLeft=endAt>0?Math.Max(0,(endAt-sessionClock.ElapsedMilliseconds+999)/1000):0});
  }
  int epoch;
  DateTime lastSync;
  Device lease;
  Updater updater;
  async Task<string> UpdateCookie(){
    if(view.CoreWebView2==null)return null;
    var all=await view.CoreWebView2.CookieManager.GetCookiesAsync(Home);
    var sid=all.FirstOrDefault(item=>item.Name=="__Host-cnkd-session");
    return sid==null?null:sid.Value;
  }
  DateTime nextProof;
  bool refreshing;
  int selected;
  string[] names;
  int[] nodes;
  string End(bool replaced=false){
    if(!replaced){endAt=0;sessionClock.Reset();}
    probes.Cancel();probes.Dispose();probes=new CancellationTokenSource();
    var old=lease;lease=null;expected=false;string note=proxy.Release();net.Clear();
    if(old!=null&&!replaced)old.Release();
    return note;
  }
  async void Heartbeat(){
    var current=lease;
    if(current==null||refreshing||busy)return;
    if(current.Left<=0){End();Send(new{epoch,type="failed",reason="expired_lease"});return;}
    if(DateTime.UtcNow<nextProof)return;
    refreshing=true;
    try{
      if(!await current.Keep())throw new IOException();
      if(lease==current&&!busy)nextProof=DateTime.UtcNow.AddMilliseconds(current.RefreshIn);
    }catch(Exception ex){
      if(current==lease&&!busy){
        string reason=Device.Reason(ex);
        if(!Device.Transient(reason)||current.Left<=0){
          End();Send(new{epoch,type="failed",reason=current.Left<=0?"expired_lease":reason});
        }else nextProof=DateTime.UtcNow.AddSeconds(3);
      }
    }finally{refreshing=false;}
  }
  readonly System.Windows.Forms.Timer guard=new System.Windows.Forms.Timer { Interval=3000 };
  readonly Label hint=new Label { Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleCenter,Text="正在打开 CNKD 青阳网络代理…",ForeColor=Color.FromArgb(32,92,182) };
  static bool internalPage(string s){return s==Home;}
  [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hwnd);
  [StructLayout(LayoutKind.Sequential)]
  struct DpiRect { public int Left,Top,Right,Bottom; }
  int WindowDpi(){
    try{int dpi=(int)GetDpiForWindow(Handle);if(dpi>0)return dpi;}
    catch(EntryPointNotFoundException){}
    using(var g=CreateGraphics())return (int)Math.Round(g.DpiX);
  }
  static int Px(int logical,int dpi){return (logical*dpi+48)/96;}
  void Fit(int dpi,Rectangle area,Rectangle suggested){
    // Only the native frame is sized here. Chromium handles its own physical pixels.
    int maxW=Math.Max(1,area.Width),maxH=Math.Max(1,area.Height);
    MinimumSize=new Size(Math.Min(Px(860,dpi),maxW),Math.Min(Px(570,dpi),maxH));
    if(WindowState!=FormWindowState.Normal)return;
    if(suggested.IsEmpty){
      var f=SizeFromClientSize(new Size(Px(1170,dpi),Px(790,dpi)));
      suggested=new Rectangle(area.Left+(maxW-f.Width)/2,area.Top+(maxH-f.Height)/2,f.Width,f.Height);
    }
    int w=Math.Max(MinimumSize.Width,Math.Min(suggested.Width,maxW));
    int h=Math.Max(MinimumSize.Height,Math.Min(suggested.Height,maxH));
    Bounds=new Rectangle(Math.Max(area.Left,Math.Min(area.Right-w,suggested.X)),
                         Math.Max(area.Top,Math.Min(area.Bottom-h,suggested.Y)),w,h);
  }
  protected override void OnLoad(EventArgs e){
    Fit(WindowDpi(),Screen.FromHandle(Handle).WorkingArea,Rectangle.Empty);
    base.OnLoad(e);
  }
  protected override void WndProc(ref Message m){
    const int WM_DPICHANGED=0x02E0;
    if(m.Msg==WM_DPICHANGED && m.LParam!=IntPtr.Zero){
      var r=(DpiRect)Marshal.PtrToStructure(m.LParam,typeof(DpiRect));
      var rect=Rectangle.FromLTRB(r.Left,r.Top,r.Right,r.Bottom);
      int dpi=(int)(m.WParam.ToInt64()&0xffff);
      Fit(dpi,Screen.FromRectangle(rect).WorkingArea,rect);
      m.Result=IntPtr.Zero;return;
    }
    base.WndProc(ref m);
  }
  public Client(){
#if SMOKETEST
    ShowInTaskbar=false;Opacity=0;
#else
    proxy.Release(true);
#endif
    Text="CNKD 青阳网络代理   ·   Windows 0.7.8";
    StartPosition=FormStartPosition.CenterScreen;AutoScaleMode=AutoScaleMode.None;
    Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
    tray.Icon=Icon;tray.Text="CNKD 青阳网络代理";
    tray.DoubleClick+=(s,e)=>RestoreWindow();
    var menu=new ContextMenuStrip();
    menu.Items.Add("打开青阳",null,(s,e)=>RestoreWindow());
    var disconnect=menu.Items.Add("断开连接",null,(s,e)=>{if(expected&&!busy)StopSession("tray");});
    menu.Opening+=(s,e)=>disconnect.Enabled=expected&&!busy;
    menu.Items.Add("退出青阳",null,(s,e)=>Close());
    tray.ContextMenuStrip=menu;
    BackColor=Color.FromArgb(245,249,255);
    ClientSize=new Size(1030,655);
    view.Dock=DockStyle.Fill;Controls.Add(view);Controls.Add(hint);hint.BringToFront();
    System.Net.ServicePointManager.SecurityProtocol=System.Net.SecurityProtocolType.Tls12;
    updater=new Updater(this,UpdateCookie,()=>view.CoreWebView2==null?0:(int)view.CoreWebView2.BrowserProcessId,Send);
    Shown+=async (s,e)=>{
#if !SMOKETEST
      updater.Schedule();
#endif
      await Setup();
    };
    FormClosing+=(s,e)=>{guard.Stop();tray.Visible=false;tray.Dispose();menu.Dispose();updater.Cancel();Clear();net.Dispose();};
    guard.Tick+=(s,e)=>{
      updater.Tick();Heartbeat();
      if(expected&&!busy&&endAt>0&&sessionClock.ElapsedMilliseconds>=endAt)StopSession("timer");
      if(expected&&!busy&&(!net.Running||!net.Plan.Ready)){
        string reason=net.Plan.Tun?"tun":"launch";
        End();Send(new{epoch,type="failed",reason});
      }
      if(lastSync!=default(DateTime)&&DateTime.UtcNow-lastSync>TimeSpan.FromMinutes(4)){
        Clear();view.Reload();
      }
    };
  }
  async Task Setup(){
    try{
      var dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CNKD-Connect","Browser");
#if SMOKETEST
      dir=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"TestBrowser");
#endif
      // Keep the account window independent of this session's optional system proxy.
      var opts=new CoreWebView2EnvironmentOptions("--no-proxy-server");
      var env=await CoreWebView2Environment.CreateAsync(null,dir,opts);
      await view.EnsureCoreWebView2Async(env);
      var web=view.CoreWebView2;
      web.Settings.IsPasswordAutosaveEnabled=false;
      web.Settings.IsGeneralAutofillEnabled=false;
      web.Settings.AreHostObjectsAllowed=false;
      web.Settings.UserAgent+=" CNKD-Desktop/1 CNKD-SystemProxy/1 CNKD-AutoProxy/1 CNKD-Device/6 CNKD-Update/0.7.8 CNKD-SessionUI/1 CNKD-Routing/1 CNKD-Switch/1 CNKD-Transfer/1 CNKD-NodeRTT/1 CNKD-TTFB/1 CNKD-Probes/"+Network.ProbeCount;
      web.Settings.AreDefaultContextMenusEnabled=false;
      web.Settings.AreDevToolsEnabled=false;
      web.Settings.IsZoomControlEnabled=true;
      web.Settings.UserAgent+=" CNKD-Network/1"+(CapturePlan.Elevated?" CNKD-Elevated/1":"");
      web.PermissionRequested+=(s,e)=>{e.State=CoreWebView2PermissionState.Deny;};
      web.NewWindowRequested+=(s,e)=>{e.Handled=true;OpenPublic(e.Uri);};
      web.NavigationStarting+=(s,e)=>{
        if(!internalPage(e.Uri)){e.Cancel=true;if(e.IsUserInitiated)OpenPublic(e.Uri);return;}
        updater.ResetAccount();Clear();
      };
      web.NavigationCompleted+=(s,e)=>{
        if(e.IsSuccess && e.HttpStatusCode>=200 && e.HttpStatusCode<300){hint.Visible=false;VerifyWindow();}
        else if(e.WebErrorStatus!=CoreWebView2WebErrorStatus.OperationCanceled){
          Clear();hint.Text="无法加载账号页面，请确认网络后点击重试。";hint.Visible=true;
        }
      };
      hint.Click+=(s,e)=>web.Navigate(Home);
      web.ProcessFailed+=(s,e)=>{Clear();hint.Visible=true;hint.Text="页面已停止，请重新启动 CNKD 青阳网络代理。";};
      web.WebMessageReceived+=Receive;
      web.Navigate(Home);guard.Start();
    }catch(Exception){hint.Text="请安装 Microsoft Edge WebView2 运行时，再重新打开应用。";}
  }
  [Conditional("SMOKETEST")]
  async void VerifyWindow(){
    await Task.Delay(2400);
    string result=await view.CoreWebView2.ExecuteScriptAsync("document.body.classList.contains('native') && !!document.querySelector('#login') && document.title.includes('CNKD')");
    if(result=="true"){
      var dimensions=await view.CoreWebView2.ExecuteScriptAsync("({ratio:devicePixelRatio,cssWidth:innerWidth,cssHeight:innerHeight})");
      var d=json.Deserialize<System.Collections.Generic.Dictionary<string,object>>(dimensions);
      d["dpi"]=WindowDpi();d["width"]=view.ClientSize.Width;d["height"]=view.ClientSize.Height;
      File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"scale.json"),json.Serialize(d));
      using(var shot=File.Create(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"preview.png")))
        await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
    }
    Close();
  }
  static void OpenPublic(string url){
    if(Regex.IsMatch(url,@"\Ahttps://vpn\.cnkd\.fun/(?:terms/|preview/|privacy/|guide/|download/|help/)?\z"))
      try{Process.Start(new ProcessStartInfo(url){ UseShellExecute=true });}catch(System.ComponentModel.Win32Exception){}
  }
  void Send(object value){
    if(!IsDisposed&&view.CoreWebView2!=null&&internalPage(view.CoreWebView2.Source))
      view.CoreWebView2.PostWebMessageAsJson(json.Serialize(value));
  }
  void Clear(){
    lifetime.Cancel();lifetime.Dispose();lifetime=new CancellationTokenSource();
    End();names=null;nodes=null;busy=false;lastSync=default(DateTime);
  }
  CancellationTokenSource probes=new CancellationTokenSource();
  int testing;
  async Task Measure(int index,int stamp){
    if(index<0||index>=Network.ProbeCount||testing>=2||!net.Running||busy)return;
    var cancel=probes.Token;
    testing++;
    int ms=-1;
    try{ms=await net.Latency(index,cancel);}catch(Exception){}
    finally{testing--;}
    if(!cancel.IsCancellationRequested&&net.Running)Send(new{type="latency",metric="ttfb",epoch,index,stamp,ms});
  }
  static readonly string[] Sites={"","192.0.2.101","192.0.2.102","192.0.2.103"};
  int measuring;
  async Task NodeTime(int index,int stamp){
    if(nodes==null||index<0||index>=nodes.Length||measuring>=3)return;
    int id=nodes[index];var token=lifetime.Token;
    var times=new System.Collections.Generic.List<int>();
    measuring++;
    try{
      if(id>0&&id<Sites.Length)using(var ping=new System.Net.NetworkInformation.Ping()){
        for(int k=0;k<3&&!token.IsCancellationRequested;k++){
          var reply=await ping.SendPingAsync(System.Net.IPAddress.Parse(Sites[id]),1300);
          if(reply.Status==System.Net.NetworkInformation.IPStatus.Success)times.Add(Math.Max(1,(int)reply.RoundtripTime));
          if(k!=2)await Task.Delay(170,token);
        }
      }
    }catch(Exception){}finally{measuring--;}
    times.Sort();
    if(!token.IsCancellationRequested&&nodes!=null&&index<nodes.Length&&nodes[index]==id)
      Send(new{type="nodeTime",epoch,index,stamp,ms=(id<=0||id>=Sites.Length)?-2:times.Count==2?(times[0]+times[1]+1)/2:times.Count>0?times[times.Count/2]:-1});
  }
  public class Request {
    public bool enabled {get;set;}
    public int stamp {get;set;}
    public int attemptId {get;set;}
    public Request(){policy=2;}
    public int policy {get;set;}
    public bool systemProxy {get;set;}
    public bool tun {get;set;}
    public int mtu {get;set;}
    public string stack {get;set;}
    public string dns {get;set;}
    public string[] directApps {get;set;}
    public int minutes {get;set;}
    public string action {get;set;}
    public string ticket {get;set;}
    public int index {get;set;}
    public int epoch {get;set;}
    public string[] names {get;set;}
    public int[] nodes {get;set;}
  }
  async void Receive(object sender,CoreWebView2WebMessageReceivedEventArgs e){
    if(!internalPage(e.Source)||!internalPage(view.CoreWebView2.Source))return;
    CancellationToken token=lifetime.Token;
    string stage="launch";
    try{
      var raw=e.TryGetWebMessageAsString();
      if(raw==null||raw.Length>4096)return;
      var req=json.Deserialize<Request>(raw);
      // Window actions are independent of membership and route sync.
      if(req.action=="window"||req.action=="pin"){
        if(req.action=="pin")TopMost=req.enabled;
        Send(new{type="window",pinned=TopMost});return;
      }
      if(req.action=="tray"){tray.Visible=true;Hide();return;}
      if(req.action=="pauseUpdate"){updater.Pause();return;}
      if(req.action=="autoUpdate"){updater.Preference(req.enabled);return;}
      if(req.action=="updateState"){updater.State("",-1);return;}
      if(req.action=="checkRelease"){updater.Check(true);return;}
      if(req.action=="approved"){updater.Account(true);return;}
      if(req.action=="noApproval"){updater.Account(false);return;}
      if(req.action=="restoring"){updater.ResetAccount();return;}
      if(req.action=="routes"&&req.epoch==epoch&&nodes!=null){
        if(req.nodes==null||req.names==null||req.names.Length!=req.nodes.Length)return;
        int index=Array.IndexOf(req.nodes,nodes[selected]);if(index<0)return;
        nodes=req.nodes;names=req.names;selected=index;
        Send(new{epoch,type="routes",index=selected,nodes=names});return;
      }
      if(req.action=="identify"){Send(new{type="identity",platform="Windows",key=Device.Public()});return;}
      if(req.action=="browser"){
        stage="browser";
        if(req.ticket!=null&&Regex.IsMatch(req.ticket,@"\A[A-Za-z0-9_-]{43}\z"))
          Process.Start(new ProcessStartInfo(Home+"#pair="+req.ticket){UseShellExecute=true});
        return;
      }
      if(req.action=="clear"){Clear();return;}
      if(req.action=="checked"&&req.epoch==epoch&&lastSync!=default(DateTime)){lastSync=DateTime.UtcNow;return;}
      if(req.action=="sync"){
        Clear();token=lifetime.Token;epoch=req.epoch;
        stage="download";
        if(req.names==null||req.nodes==null||req.names.Length<1||req.names.Length!=req.nodes.Length)throw new InvalidDataException();
        names=req.names;nodes=req.nodes;selected=0;
        lastSync=DateTime.UtcNow;
        Send(new{epoch,type="ready",nodes=names});
        return;
      }
      if(busy||lastSync==default(DateTime)||req.epoch!=epoch)return;
      if(req.action=="network"){try{ReportNetwork();}catch(InvalidOperationException){}return;}
      if(req.action=="timer"){
        if(expected&&req.minutes>=0&&req.minutes<=1440){
          endAt=req.minutes==0?0:sessionClock.ElapsedMilliseconds+req.minutes*60000L;
          ReportNetwork();
        }
        return;
      }
      if(req.action=="nodeTime"){await NodeTime(req.index,req.stamp);return;}
      if(req.action=="latency"){await Measure(req.index,req.stamp);return;}
      busy=true;
      try{
        if(req.action=="system"){
          if(net.Plan.Tun){Send(new{epoch,type="system",on=false,note="虚拟网卡运行中，无需系统代理。"});return;}
          string note=req.index==1?(net.Ready?proxy.Enable(net.Port):"本机代理尚未就绪。"):proxy.Release();
          if(!net.Running)note=proxy.Release();
          Send(new{epoch,type="system",on=proxy.Active,note});return;
        }
        if(req.action=="stop"){
          StopSession("button");return;
        }
        if(req.action!="start"&&req.action!="route")return;
        bool opening=req.action=="start"||net.Running;
        var plan=new CapturePlan(req.tun,req.stack,req.mtu,req.dns,req.directApps);
        if(opening&&plan.Tun){
          stage="tun_admin";
          if(!CapturePlan.Elevated||req.systemProxy)throw new UnauthorizedAccessException();
          stage="tun_cancelled";
          if(!net.Plan.Tun&&MessageBox.Show(this,"青阳将创建临时虚拟网卡并接管 IPv4 路由。请先关闭其它 VPN。继续吗？",
            "启用虚拟网卡",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)
            throw new OperationCanceledException();
          token.ThrowIfCancellationRequested();
        }
        if(req.action=="route"){
          bool changing=net.Running;
          if(req.index<0||req.index>=names.Length)throw new InvalidDataException();
          selected=req.index;
          Send(new{epoch,type="route",index=selected,changing});
          if(!changing)return;
        } else if(req.action!="start")return;
        int node=nodes[selected];
        Send(new{epoch,type="switchStage",stage="node",index=selected});
        stage="download";
        var elapsed=Stopwatch.StartNew();
        var response=await Device.Open(req.ticket,node);
        if(response.ticket==null||!Regex.IsMatch(response.ticket,@"\A[A-Za-z0-9_-]{43}\z")||response.route==null)throw new Device.Error("device_response");
        var grant=new Device(response.ticket,node);
        if(token.IsCancellationRequested){grant.Release();return;}
        if(!response.ready){grant.Release();throw new Device.Error("node_timeout");}
        Send(new{epoch,type="switchStage",stage="launch",index=selected});
        End(true);net.Policy=req.policy;net.Plan=plan;
        lease=grant;grant.Accepted(response,elapsed.ElapsedMilliseconds);
        nextProof=DateTime.UtcNow.AddMilliseconds(grant.RefreshIn);
        stage="profile";
        net.Parse(json.Serialize(new{proxies=new[]{response.route}}));
        stage=plan.Tun?"tun":"launch";
        await net.Start(token);token.ThrowIfCancellationRequested();
        expected=true;sessionClock.Start();
        string proxyNote=req.systemProxy?(net.Ready?proxy.Enable(net.Port):"本机代理尚未就绪，未改变系统设置。"):"已按偏好仅启用本机端口。";
        Send(new{epoch,type="running",attemptId=req.attemptId,node,port=net.Port,name=net.Name,policy=net.Policy,systemOn=proxy.Active,systemNote=proxyNote,tun=plan.Tun});
        ReportNetwork();
      }finally{if(!token.IsCancellationRequested)busy=false;}
    }catch(Exception error){
      if(!token.IsCancellationRequested){
        if(stage=="browser"){Send(new{type="browserFailed"});return;}
        if(stage=="launch"&&(error is FileNotFoundException||error is InvalidDataException))stage="core";
        End();Send(new{epoch,type="failed",reason=stage=="download"?Device.Reason(error):stage});
      }
    }
  }
  [STAThread] public static void Main(){
    Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
    using(var mutex=new Mutex(true,
#if SMOKETEST
      "Local\\CNKDConnect_Desktop_Smoke_42",
#else
      "Local\\CNKDConnect_Desktop_1",
#endif
      out created)){
      if(!created){MessageBox.Show("应用已经打开。请在任务栏切换到原窗口。","CNKD 青阳网络代理",MessageBoxButtons.OK,MessageBoxIcon.Information);return;}
      Application.Run(new Client());
    }
  }
  static bool created;
}
