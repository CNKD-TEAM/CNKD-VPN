using System;
using System.IO;
using System.Diagnostics;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using YamlDotNet.Core;
using YamlDotNet.Core.Events;
using YamlDotNet.RepresentationModel;

internal sealed class Network : IDisposable {
  const string Expected="B52A72E207ADA0074425E75E7BDF8C0CFDF30D5DB507A6D9BC52ACD7EFA1A74B";
  readonly string binary=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"mihomo.exe");
  readonly string folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CNKD-Connect","runtime",Guid.NewGuid().ToString("N"));
  readonly JavaScriptSerializer json = new JavaScriptSerializer();
  List<Dictionary<string,object>> nodes;
  Process proc;
  int selected,port;
  IntPtr job;
  public bool Running { get {return proc!=null&&!proc.HasExited;} }
  public int Port {get{return port;}}
  public string Name {get{return (string)nodes[selected]["name"];}}
  public string[] Names { get{return nodes.Select(n=>(string)n["name"]).ToArray();} }
  public static bool ValidLink(string link) {
    Uri uri;
    if(!Uri.TryCreate(link,UriKind.Absolute,out uri)||uri.Scheme!="https"||uri.Port!=443||
       !String.IsNullOrEmpty(uri.UserInfo)||!String.IsNullOrEmpty(uri.Fragment))return false;
    return uri.Host.EndsWith(".cnkd.fun",StringComparison.OrdinalIgnoreCase)||uri.Host=="cnkd.fun";
  }
  public static async Task<string> Download(string link,CancellationToken cancel){
    if(!ValidLink(link))throw new InvalidDataException();
    using(var client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false,UseProxy=false})){
      client.Timeout=TimeSpan.FromSeconds(15);
      client.MaxResponseContentBufferSize=524288;
      client.DefaultRequestHeaders.UserAgent.ParseAdd("CNKD-Connect/1.0 (Clash compatible)");
      using(var response=await client.GetAsync(link,cancel)){
        if(response.StatusCode!=HttpStatusCode.OK)throw new InvalidDataException();
        return await response.Content.ReadAsStringAsync();
      }
    }
  }
  static readonly HashSet<string> AllowedFields=new HashSet<string>("name type server port username password cipher uuid network servername sni udp tls alpn alterId flow client-fingerprint fingerprint reality-opts public-key short-id ws-opts path headers Host grpc-opts grpc-service-name packet-encoding udp-relay-mode obfs obfs-password".Split(' '));
  static object ReadNode(YamlNode node,int level,string field){
    if(level>5)throw new InvalidDataException();
    var scalar=node as YamlScalarNode;
    if(scalar!=null){
      string val=scalar.Value??"";
      if(val.Length>1024||val.Any(c=>Char.IsControl(c)))throw new InvalidDataException();
      if(field=="port"||field=="alterId")return Int32.Parse(val);
      if(field=="udp"||field=="tls")return bool.Parse(val);
      return val;
    }
    var list=node as YamlSequenceNode;
    if(list!=null&&field=="alpn")return list.Children.Select(e=>ReadNode(e,level+1,"item")).ToArray();
    var map=node as YamlMappingNode;
    if(map==null)throw new InvalidDataException();
    var values=new Dictionary<string,object>();
    foreach(var pair in map.Children){
      string k=((YamlScalarNode)pair.Key).Value;
      if(!AllowedFields.Contains(k))throw new InvalidDataException();
      values.Add(k,ReadNode(pair.Value,level+1,k));
    }
    return values;
  }
  public void Parse(string yaml){
    if(yaml.Length>524288)throw new InvalidDataException();
    var scanner=new Parser(new StringReader(yaml));
    int level=0,events=0;
    while(scanner.MoveNext()){
      if(scanner.Current is AnchorAlias||++events>30000)throw new InvalidDataException();
      level+=scanner.Current.NestingIncrease;
      if(level>12)throw new InvalidDataException();
    }
    var stream=new YamlStream();
    stream.Load(new StringReader(yaml));
    if(stream.Documents.Count!=1)throw new InvalidDataException();
    var doc=(YamlMappingNode)stream.Documents[0].RootNode;
    var entries=(YamlSequenceNode)doc.Children[new YamlScalarNode("proxies")];
    if(entries.Children.Count==0||entries.Children.Count>64)throw new InvalidDataException();
    var result=new List<Dictionary<string,object>>();
    var labels=new HashSet<string>(StringComparer.OrdinalIgnoreCase){"DIRECT","REJECT","GLOBAL","PASS","COMPATIBLE","REJECT-DROP"};
    foreach(var item in entries.Children){
      var n=(Dictionary<string,object>)ReadNode(item,0,"");
      string label=(string)n["name"],type=(string)n["type"],host=(string)n["server"];
      int remote=(int)n["port"];
      if(!new[]{"ss","trojan","vless","vmess","hysteria2","socks5","http"}.Contains(type)||
         remote<1||remote>65535||label.Length>64||label.Trim().Length==0||label.Contains(",")||!labels.Add(label)||
         Uri.CheckHostName(host)==UriHostNameType.Unknown)throw new InvalidDataException();
      result.Add(n);
    }
    nodes=result;selected=0;
  }
  public void Select(int index){
    if(nodes==null||index<0||index>=nodes.Count)throw new InvalidDataException();
    selected=index;
  }
  static string[] ResourceLines(string name){
    using(var stream=typeof(Network).Assembly.GetManifestResourceStream(name))
    using(var input=new StreamReader(stream,Encoding.UTF8))
      return input.ReadToEnd().Split(new[]{'\r','\n'},StringSplitOptions.RemoveEmptyEntries);
  }
  internal CapturePlan Plan=new CapturePlan();
  public bool Ready {get{return Running&&OwnsSocket(proc,port)&&Plan.Ready;}}
  internal long WorkingSet {
    get {if(!Running)return 0;proc.Refresh();return proc.WorkingSet64;}
  }
  public int Policy {get;set;}
  static readonly string[] sites=ResourceLines("apps.txt");
  internal static int ProbeCount {get{return sites.Length;}}
  internal static string[] Rules(int mode,string label){
    if(mode<0||mode>2)throw new InvalidDataException();
    var rules=new List<string>{"DOMAIN,vpn.cnkd.fun,DIRECT","DOMAIN,cloud.cnkd.fun,DIRECT"};
    if(mode!=0){
      rules.Add("DOMAIN,localhost,DIRECT");
      rules.Add("DOMAIN-SUFFIX,local,DIRECT");
      rules.Add("DOMAIN-SUFFIX,lan,DIRECT");
      foreach(string net in new[]{"10.0.0.0/8","172.16.0.0/12","192.168.0.0/16","169.254.0.0/16","127.0.0.0/8"})
        rules.Add("IP-CIDR,"+net+",DIRECT,no-resolve");
    }
    if(mode==2){
      rules.Add("DOMAIN-SUFFIX,cn,DIRECT");
      foreach(string net in ResourceLines("cn-ipv4.txt"))rules.Add("IP-CIDR,"+net+",DIRECT");
    }
    rules.Add("MATCH,"+label);
    return rules.ToArray();
  }
  // Stop the clock as soon as the first decrypted HTTP byte arrives. Check the
  // status separately so errors do not appear as unusually fast successes.
  internal static async Task<int> FirstByte(Stream stream,Stopwatch clock,CancellationToken stop){
    byte[] prefix=new byte[13];
    if(await stream.ReadAsync(prefix,0,1,stop).ConfigureAwait(false)!=1)throw new EndOfStreamException();
    int elapsed=Math.Max(1,(int)clock.ElapsedMilliseconds);
    for(int n=1;n<prefix.Length;){
      int read=await stream.ReadAsync(prefix,n,prefix.Length-n,stop).ConfigureAwait(false);
      if(read==0)throw new EndOfStreamException();
      n+=read;
    }
    string response=Encoding.ASCII.GetString(prefix);
    if(!(response.StartsWith("HTTP/1.1 ",StringComparison.Ordinal)||response.StartsWith("HTTP/1.0 ",StringComparison.Ordinal))||
        (prefix[12]!=' '&&prefix[12]!='\r'))return -1;
    string code=response.Substring(9,3);
    if(code=="403"||code=="429")return -2;
    return code=="200"||code=="204"?elapsed:-1;
  }
  static async Task TunnelReady(NetworkStream stream,string host,CancellationToken stop){
    string authority=host+":443";
    byte[] command=Encoding.ASCII.GetBytes("CONNECT "+authority+" HTTP/1.1\r\nHost: "+authority+"\r\n\r\n");
    await stream.WriteAsync(command,0,command.Length,stop).ConfigureAwait(false);
    byte[] reply=new byte[8192];
    int pos=0;
    while(pos<reply.Length){
      int n=await stream.ReadAsync(reply,pos,reply.Length-pos,stop).ConfigureAwait(false);
      if(n==0)break;
      pos+=n;
      if(pos<4||reply[pos-4]!=13||reply[pos-3]!=10||reply[pos-2]!=13||reply[pos-1]!=10)continue;
      string header=Encoding.ASCII.GetString(reply,0,pos);
      if(header.StartsWith("HTTP/1.1 200 ",StringComparison.Ordinal)||header.StartsWith("HTTP/1.0 200 ",StringComparison.Ordinal))return;
      break;
    }
    throw new IOException("Local tunnel unavailable");
  }
  internal async Task<int> Latency(int index,CancellationToken stop){
    if(index<0||index>=sites.Length||!Running||!OwnsSocket(proc,port))return -1;
    var target=new Uri(sites[index],UriKind.Absolute);
    if(target.Scheme!="https"||target.Port!=443||target.UserInfo!=""||target.Fragment!="")return -1;
    var host=target.IdnHost;
    var request=Encoding.ASCII.GetBytes("GET "+target.PathAndQuery+" HTTP/1.1\r\nHost: "+host+
      "\r\nUser-Agent: CNKD-Connect/1.0\r\nAccept: */*\r\nAccept-Encoding: identity\r\nConnection: close\r\n\r\n");
    using(var deadline=CancellationTokenSource.CreateLinkedTokenSource(stop))
    using(var tcp=new TcpClient(AddressFamily.InterNetwork){NoDelay=true})
    using(deadline.Token.Register(tcp.Close)){
      deadline.CancelAfter(9000);
      var watch=Stopwatch.StartNew();
      await tcp.ConnectAsync(IPAddress.Loopback,port).ConfigureAwait(false);
      using(var stream=tcp.GetStream()){
        await TunnelReady(stream,host,deadline.Token).ConfigureAwait(false);
        using(var tls=new SslStream(stream,false)){
          await tls.AuthenticateAsClientAsync(host).ConfigureAwait(false);
          await tls.WriteAsync(request,0,request.Length,deadline.Token).ConfigureAwait(false);
          return await FirstByte(tls,watch,deadline.Token).ConfigureAwait(false);
        }
      }
    }
  }
  internal string Config(){
    var config=new Dictionary<string,object>{
      {"mixed-port",port},{"bind-address","127.0.0.1"},{"allow-lan",false},{"mode","rule"},
      {"log-level","silent"},{"ipv6",false},{"profile",new Dictionary<string,bool>{{"store-selected",false}}},
      {"proxies",new[]{nodes[selected]}},{"rules",Rules(Policy,Name)}
    };
    Plan.Apply(config,(string)nodes[selected]["server"]);
    return json.Serialize(config);
  }
  // Never report a listener as ours when another application occupies the port.
  [DllImport("iphlpapi.dll")]
  static extern uint GetExtendedTcpTable(IntPtr table,ref int size,bool ordered,int family,int kind,int reserved);
  static bool OwnsSocket(Process child,int p){
    int size=0;
    const int AF_INET=2,TCP_TABLE_OWNER_PID_LISTENER=3;
    if(GetExtendedTcpTable(IntPtr.Zero,ref size,false,AF_INET,TCP_TABLE_OWNER_PID_LISTENER,0)!=122||size<4)return false;
    var buf=Marshal.AllocHGlobal(size);
    try{
      if(GetExtendedTcpTable(buf,ref size,false,AF_INET,TCP_TABLE_OWNER_PID_LISTENER,0)!=0)return false;
      int count=Marshal.ReadInt32(buf);
      if(count<0||count>(size-4)/24)return false;
      for(int i=0;i<count;i++){
        int r=4+i*24;
        if(Marshal.ReadInt32(buf,r+4)==0x0100007f &&
          (Marshal.ReadByte(buf,r+8)*256+Marshal.ReadByte(buf,r+9))==p &&
          Marshal.ReadInt32(buf,r+20)==child.Id)return true;
      }
      return false;
    }finally{Marshal.FreeHGlobal(buf);}
  }
  static int GetPort(){
    var l=new TcpListener(IPAddress.Loopback,0);
    try{l.Start();return ((IPEndPoint)l.LocalEndpoint).Port;}finally{l.Stop();}
  }
  public void Stop(){
    if(job!=IntPtr.Zero){CloseHandle(job);job=IntPtr.Zero;}
    if(proc!=null){
      try{if(!proc.HasExited&&!proc.WaitForExit(700))proc.Kill();proc.WaitForExit(1800);}catch(InvalidOperationException){}
      proc.Dispose();proc=null;
    }
  }
  public void Clear(){Stop();nodes=null;port=0;Plan=new CapturePlan();}
  public void Dispose(){Clear();try{Directory.Delete(folder,false);}catch(IOException){}}
  public async Task Start(CancellationToken cancel){
    Stop();
    if(nodes==null)throw new InvalidOperationException();
    if(Plan.Tun&&!CapturePlan.Elevated)throw new UnauthorizedAccessException();
    await Task.Run(()=>{
      using(var sha=SHA256.Create())using(var f=File.OpenRead(binary))
        if(BitConverter.ToString(sha.ComputeHash(f)).Replace("-","")!=Expected)throw new InvalidDataException();
    },cancel);
    cancel.ThrowIfCancellationRequested();
    if(port==0)port=GetPort();
    else{
      var check=new TcpListener(IPAddress.Loopback,port);
      try{check.Start();}catch(SocketException){port=GetPort();}finally{check.Stop();}
    }
    int p=port;
    Directory.CreateDirectory(folder);
    var payload=Encoding.UTF8.GetBytes(Config());
    var core=new Process();
    try{
      core.StartInfo=new ProcessStartInfo(binary,"-d \""+folder+"\" -f -"){
        UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=folder,
        RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true
      };
      // Isolate this instance from the settings of unrelated clients installed on the same PC.
      foreach(string k in core.StartInfo.EnvironmentVariables.Keys.Cast<string>().ToArray())
        if(k.StartsWith("CLASH_",StringComparison.OrdinalIgnoreCase)||k.StartsWith("MIHOMO_",StringComparison.OrdinalIgnoreCase))
          core.StartInfo.EnvironmentVariables.Remove(k);
      cancel.ThrowIfCancellationRequested();
      job=NewJob();
      core.Start();proc=core;
      if(!AssignProcessToJobObject(job,core.Handle))throw new IOException();
      core.BeginOutputReadLine();core.BeginErrorReadLine();
      using(var input=core.StandardInput.BaseStream)
        await input.WriteAsync(payload,0,payload.Length,cancel);
      for(int i=0;i<(Plan.Tun?150:70);i++){
        await Task.Delay(100,cancel);
        if(core!=proc||core.HasExited)throw new IOException();
        if(!OwnsSocket(core,p)||!Plan.Ready)continue;
        try{
          using(var tcp=new TcpClient()){
            await tcp.ConnectAsync(IPAddress.Loopback,p);
            var data=tcp.GetStream();
            await data.WriteAsync(new byte[]{5,1,0},0,3,cancel);
            byte[] bytes=new byte[2];
            var read=data.ReadAsync(bytes,0,2,cancel);
            if(await Task.WhenAny(read,Task.Delay(800,cancel))==read&&await read==2&&bytes[0]==5&&bytes[1]==0)return;
          }
        }catch(SocketException){}
      }
      throw new TimeoutException();
    }catch{if(core==proc)Stop();throw;}
    finally{Array.Clear(payload,0,payload.Length);if(core!=proc)core.Dispose();}
  }
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr attr,string name);
  [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job,int info,IntPtr data,uint length);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  static IntPtr NewJob(){
    if(IntPtr.Size!=8)throw new PlatformNotSupportedException();
    var h=CreateJobObject(IntPtr.Zero,null);
    if(h==IntPtr.Zero)throw new IOException();
    var buf=Marshal.AllocHGlobal(144);
    try{
      Marshal.Copy(new byte[144],0,buf,144);
      Marshal.WriteInt32(buf,16,0x2000); // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE on win-x64.
      if(!SetInformationJobObject(h,9,buf,144)){CloseHandle(h);throw new IOException();}
      return h;
    }finally{Marshal.FreeHGlobal(buf);}
  }
}
