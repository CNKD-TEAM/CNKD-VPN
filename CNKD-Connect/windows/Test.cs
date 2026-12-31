using System;
using System.Threading;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Threading.Tasks;
class Test {
 static void Check(bool ok){if(!ok)throw new Exception("Check failed");}
 static async Task VerifyFirstByte(){
   var listener=new TcpListener(IPAddress.Loopback,0);
   listener.Start();
   try{
    using(var a=new TcpClient()){
     await a.ConnectAsync(IPAddress.Loopback,((IPEndPoint)listener.LocalEndpoint).Port);
     using(var b=await listener.AcceptTcpClientAsync()){
      var clock=System.Diagnostics.Stopwatch.StartNew();
      var reading=Network.FirstByte(a.GetStream(),clock,CancellationToken.None);
      await Task.Delay(85);b.GetStream().WriteByte((byte)'H');
      await Task.Delay(450);
      Check(!reading.IsCompleted);
      var tail=System.Text.Encoding.ASCII.GetBytes("TTP/1.1 200 OK\r\nContent-Length: 9000000\r\n");
      await b.GetStream().WriteAsync(tail,0,tail.Length);
      Check(await Task.WhenAny(reading,Task.Delay(1200))==reading);
      int ms=await reading;
      Check(ms>=60&&ms+250<clock.ElapsedMilliseconds);
      Console.WriteLine("PASS first byte {0} ms, status prefix delayed to {1} ms, no response body",ms,clock.ElapsedMilliseconds);
     }
    }
   }finally{listener.Stop();}
   foreach(string code in new[]{"204","403","429","302","503"}){
    using(var stream=new MemoryStream(System.Text.Encoding.ASCII.GetBytes("HTTP/1.1 "+code+" Test\r\n"))){
     var value=await Network.FirstByte(stream,System.Diagnostics.Stopwatch.StartNew(),CancellationToken.None);
     Check(code=="204"?value>0:value==(code=="403"||code=="429"?-2:-1));
     Check(stream.Position==13);
    }
   }
 }
 sealed class PendingClose:MemoryStream{
   public PendingClose(byte[] bytes):base(bytes){}
   public override int Read(byte[] bytes,int offset,int count){
     if(Position==Length)throw new Exception("Must not wait for TLS EOF");
     return base.Read(bytes,offset,Math.Min(2,count));
   }
 }
 static void VerifyDevice(){
   string prefix="HTTP/1.1 200 OK\r\nContent-Type: application/json; charset=utf-8\r\n";
   string body="{\"ok\":true,\"ttl\":100,\"name\":\"香港\"}";
   var enc=System.Text.Encoding.UTF8;
   var reply=Device.ReadReply(new PendingClose(enc.GetBytes(prefix+"Content-Length: "+enc.GetByteCount(body)+"\r\n\r\n"+body)));
   Check(reply.ok&&reply.ttl==100);
   var d=new Device("test",1);
   d.Accepted(reply,3000);Check(d.Left<=97000&&d.Left>90000&&d.RefreshIn==25000);
   foreach(string head in new[]{"Content-Length: 0","Content-Length: 30000","Content-Length: 1\r\nContent-Length: 2","Transfer-Encoding: chunked","Content-Length: 8"}){
     try{Device.ReadReply(new MemoryStream(enc.GetBytes(prefix+head+"\r\n\r\n{}")));throw new Exception("invalid frame accepted");}
     catch(Device.Error e){Check(e.Reason=="device_response");}
     catch(EndOfStreamException ex){Check(Device.Reason(ex)=="device_network");}
   }
   foreach(var code in new[]{"device_proof","device_limit","device_blocked","device_key","device_tls","expired_lease","inactive","authorization_required"})Check(!Device.Transient(code));
   foreach(var code in new[]{"busy","unavailable","device_busy","device_network","device_timeout"})Check(Device.Transient(code));
   Console.WriteLine("PASS desktop fragmented device reply without EOF, framing, retry scope and TTL");
 }
 static void Main(){VerifyDevice();Run().GetAwaiter().GetResult();}
 static async Task<byte[]> Read(NetworkStream stream,int size){
   var buf=new byte[size];
   for(int pos=0;pos<size;){
     int n=await stream.ReadAsync(buf,pos,size-pos);
     if(n==0)throw new IOException();
     pos+=n;
   }
   return buf;
 }
 // An in-process fixture acknowledges a SOCKS connection and returns a marker.
 // It never makes an outbound connection or inspects any personal network activity.
 static async Task Echo(TcpListener fixture){
   using(var c=await fixture.AcceptTcpClientAsync()){
     var s=c.GetStream();
     var h=await Read(s,2);Check(h[0]==5);
     await Read(s,h[1]);s.Write(new byte[]{5,0},0,2);
     var request=await Read(s,4);
     Check(request[0]==5&&request[1]==1&&request[3]==1);
     var target=await Read(s,6);
     Check(target[0]==127&&target[3]==1&&target[4]==0&&target[5]==9);
     s.Write(new byte[]{5,0,0,1,127,0,0,1,0,9},0,10);
     Check((await Read(s,1))[0]==65);
     s.WriteByte(66);
   }
 }
 static async Task CheckRelay(Network n){
   var f=new TcpListener(IPAddress.Loopback,0);f.Start();
   try{
     int p=((IPEndPoint)f.LocalEndpoint).Port;
     n.Parse("proxies:\n  - {name: Loopback, type: socks5, server: 127.0.0.1, port: "+p+"}\n");
     await n.Start(CancellationToken.None);
     var downstream=Echo(f);
     using(var c=new TcpClient()){
       await c.ConnectAsync(IPAddress.Loopback,n.Port);
       var s=c.GetStream();s.Write(new byte[]{5,1,0},0,3);
       Check((await Read(s,2))[1]==0);
       s.Write(new byte[]{5,1,0,1,127,0,0,1,0,9},0,10);
       Check((await Read(s,10))[1]==0);
       s.WriteByte(65);Check((await Read(s,1))[0]==66);
     }
     await downstream;
   }finally{f.Stop();n.Stop();}
 }
#if PROXY_FIXTURE
 static void VerifyTemporaryProxy(){
   var root=Microsoft.Win32.Registry.CurrentUser;
   try{
     using(var k=root.CreateSubKey(ProxySession.Settings)){
       var p=new ProxySession();
       p.Enable(23456);Check(p.Active);Check((int)k.GetValue("ProxyEnable")==1);
       Check((string)k.GetValue("ProxyServer")=="127.0.0.1:23456");
       p.Release();Check(!p.Active);Check(k.GetValue("ProxyEnable")==null&&k.GetValue("ProxyServer")==null);
       k.SetValue("ProxyServer","previous:8888");
       k.SetValue("ProxyEnable",1);
       p.Enable(23456);Check(!p.Active);
       k.SetValue("ProxyEnable",0);
       k.SetValue("AutoConfigURL","https://proxy.example.test/auto.pac");
       p.Enable(23456);Check(!p.Active);
       k.DeleteValue("AutoConfigURL");
       p.Enable(23456);Check(p.Active);
       new ProxySession().Release(true);
       Check((string)k.GetValue("ProxyServer")=="previous:8888"&&(int)k.GetValue("ProxyEnable")==0);
       p=new ProxySession();p.Enable(23456);Check(p.Active);
       k.SetValue("ProxyServer","other:9000");p.Release();
       Check((string)k.GetValue("ProxyServer")=="other:9000"&&(int)k.GetValue("ProxyEnable")==1);
     }
     Console.WriteLine("PASS isolated proxy lifecycle, existing proxy, PAC, startup recovery and third-party changes");
   }finally{root.DeleteSubKey(ProxySession.Receipt,false);root.DeleteSubKey(ProxySession.Settings,false);root.DeleteSubKey(ProxySession.Fixture,false);}
 }
#endif
 static async Task VerifyCapture(Network n){
   foreach(var stack in new[]{"mixed","system","gvisor"}){
     n.Plan=new CapturePlan(true,stack,1400,"google",new[]{"sample.exe"});
     var payload=n.Config();
     Check(payload.Contains("PROCESS-NAME,sample.exe,DIRECT")&&payload.Contains("8.8.4.4")&&
       payload.Contains(n.Plan.Adapter)&&payload.Contains(Device.Origin+"/32")&&!payload.Contains("external-controller"));
     var dir=Directory.CreateDirectory(Path.Combine(Path.GetTempPath(),"CNKD-check-"+Guid.NewGuid().ToString("N")));
     try{
       using(var p=System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(
         Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"mihomo.exe"),"-t -d \""+dir.FullName+"\" -f -"){
           CreateNoWindow=true,UseShellExecute=false,RedirectStandardInput=true,WorkingDirectory=dir.FullName})){
         var bytes=System.Text.Encoding.UTF8.GetBytes(payload);
         using(var input=p.StandardInput.BaseStream)input.Write(bytes,0,bytes.Length);
         if(!p.WaitForExit(12000)){p.Kill();throw new TimeoutException();}
         Check(p.ExitCode==0);
       }
     }finally{dir.Delete(true);}
   }
   if(!CapturePlan.Elevated){
     bool refused=false;
     try{await n.Start(CancellationToken.None);}catch(UnauthorizedAccessException){refused=true;}
     Check(refused&&!n.Running);
   }
   foreach(Action invalid in new Action[]{()=>new CapturePlan(true,"other"),()=>new CapturePlan(true,"system",1600),
     ()=>new CapturePlan(true,null,1300,"unknown"),()=>new CapturePlan(true,null,1300,null,new[]{"one,DIRECT.exe"})}){
     bool refused=false;
     try{invalid();}catch(InvalidDataException){refused=true;}
     Check(refused);
   }
   n.Plan=new CapturePlan();
   Check(!n.Config().Contains("\"tun\""));
   Console.WriteLine("PASS Mihomo -t on 3 TUN stacks, invalid options, loopback-only default, privilege guard (no adapter created)");
 }
 static async Task Run(){
#if PROXY_FIXTURE
   VerifyTemporaryProxy();
#endif
   Check(ProxySession.Matches("127.0.0.1:23456",1,"127.0.0.1:23456"));
   Check(!ProxySession.Matches("127.0.0.1:23456",1,"127.0.0.1:22222"));
   Check(!ProxySession.Matches("127.0.0.1:23456",0,"127.0.0.1:23456"));
   Check(!ProxySession.Matches("10.0.0.1:8080",1,"10.0.0.1:8080"));
   using(var n=new Network()){
     await VerifyFirstByte();
     Check(Network.ProbeCount==10);
     Check(await n.Latency(Network.ProbeCount,CancellationToken.None)==-1);
     Console.WriteLine("Verified ten embedded application targets");
     Check(Network.ValidLink("https://vpn.cnkd.fun/profile"));
     Check(!Network.ValidLink("https://cnkd.fun.other.example/profile"));
     var doc="proxies:\n  - {name: Test, type: socks5, server: 127.0.0.1, port: 9}\n  - {name: Sample, type: socks5, server: 127.0.0.1, port: 9}\n";
     bool invalid=false;
     try{n.Parse(doc.Replace("type: socks5","type: invalid"));}catch(InvalidDataException){invalid=true;}
     Check(invalid);
     var serializer=new System.Web.Script.Serialization.JavaScriptSerializer();
     var sample=new {name="测试 01",type="ss",server="192.0.2.1",port=28443,cipher="2022-blake3-aes-128-gcm",
                     password="AAAAAAAAAAAAAAAAAAAAAA==:AAAAAAAAAAAAAAAAAAAAAA==",udp=true};
     var reply=serializer.Deserialize<Device.Response>(serializer.Serialize(new {route=sample}));
     n.Parse(serializer.Serialize(new {proxies=new[]{reply.route}}));
     Check(n.Name==sample.name);
     await VerifyCapture(n);
     n.Parse(doc);
     Check(n.Names.Length==2);
     n.Select(1);
     Check(n.Name=="Sample");
     await n.Start(CancellationToken.None);
     Check(n.Running);
     int port=n.Port;
     n.Select(0);
     await n.Start(CancellationToken.None);
     Check(n.Running&&n.Name=="Test"&&n.Port==port);
     Console.WriteLine("Validated stdin configuration, local SOCKS handshake and switching routes on the same port");
     n.Stop();Check(!n.Running);
     for(int policy=0;policy<=2;policy++){
       var rules=Network.Rules(policy,"Sample");
       Check(rules[rules.Length-1]=="MATCH,Sample");
       Check(Array.Exists(rules,x=>x.Contains("192.168.0.0/16"))==(policy>0));
       Check((rules.Length>5000)==(policy==2));
       n.Policy=policy;
       await n.Start(CancellationToken.None);
       Check(n.Running&&n.Ready);
       n.Stop();
     }
     Console.WriteLine("Three routing policies loaded in the packaged core");
     n.Policy=0;
     var relay=CheckRelay(n);
     Check(await Task.WhenAny(relay,Task.Delay(15000))==relay);
     await relay;Check(!n.Running);
     Console.WriteLine("Loopback payload verified and worker stopped");
   }
 }
}
