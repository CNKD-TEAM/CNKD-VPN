using System;
using System.IO;
using System.Net.Sockets;
using System.Net.Security;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal sealed class Device {
  const string Host="vpn.cnkd.fun",Alias="CNKD.Qingyang.Device.6";
  internal const string Origin="192.0.2.101";
  internal class Error:Exception {
    public readonly string Reason;
    public Error(string reason){Reason=reason;}
  }
  internal class Response {
    public string error {get;set;}
    public string ticket {get;set;}
    public bool ok {get;set;}
    public bool ready {get;set;}
    public int ttl {get;set;}
    public object route {get;set;}
  }
  static RSACng Key(){
    using(var key=CngKey.Exists(Alias)?CngKey.Open(Alias):
      CngKey.Create(CngAlgorithm.Rsa,Alias,new CngKeyCreationParameters{
        Provider=CngProvider.MicrosoftSoftwareKeyStorageProvider,
        KeyUsage=CngKeyUsages.Signing,ExportPolicy=CngExportPolicies.None,
        Parameters={new CngProperty("Length",BitConverter.GetBytes(2048),CngPropertyOptions.None)}
      })){
      return new RSACng(key);
    }
  }
  internal static string Public(){
    using(var k=Key())return Convert.ToBase64String(k.ExportParameters(false).Modulus);
  }
  internal static bool Transient(string reason){
    return reason=="device_network"||reason=="device_timeout"||reason=="device_busy"||reason=="busy"||reason=="unavailable";
  }
  internal static string Reason(Exception e){
    var failure=e as Error;
    if(failure!=null)return failure.Reason;
    if(e is AggregateException)return Reason(((AggregateException)e).GetBaseException());
    if(e is System.Security.Authentication.AuthenticationException)return "device_tls";
    if(e is CryptographicException)return "device_key";
    if(e is TimeoutException||e is SocketException&&((SocketException)e).SocketErrorCode==SocketError.TimedOut)return "device_timeout";
    if(e is IOException&&e.InnerException is SocketException)return Reason(e.InnerException);
    return e is IOException||e is SocketException?"device_network":"device_response";
  }
  internal static Response ReadReply(Stream input){
    // A complete HTTP frame is authoritative even if the TLS close arrives late.
    var header=new byte[8192];int n=0;
    var stream=new BufferedStream(input,4096);
    {
      while(true){
        if(n>=header.Length)throw new Error("device_response");
        int b=stream.ReadByte();if(b<0)throw new EndOfStreamException();
        header[n++]=(byte)b;
        if(n>=4&&b==10&&header[n-2]==13&&header[n-3]==10&&header[n-4]==13)break;
      }
      string[] lines=Encoding.ASCII.GetString(header,0,n).Split(new[]{"\r\n"},StringSplitOptions.None);
      if(!System.Text.RegularExpressions.Regex.IsMatch(lines[0],@"\AHTTP/1\.[01] [1-5][0-9]{2}( .*)?\z"))throw new Error("device_response");
      int code=Int32.Parse(lines[0].Substring(9,3));
      if(code==408||code==429||code==502||code==504)throw new Error("device_busy");
      int length=-1;bool json=false;
      for(int i=1;i<lines.Length&&lines[i]!="";i++){
        int cut=lines[i].IndexOf(':');
        if(cut<1)throw new Error("device_response");
        string name=lines[i].Substring(0,cut).ToLowerInvariant(),val=lines[i].Substring(cut+1).Trim();
        if(name=="content-length"){
          if(length>=0||!System.Text.RegularExpressions.Regex.IsMatch(val,@"\A[0-9]{1,5}\z"))throw new Error("device_response");
          length=Int32.Parse(val);
        }else if(name=="transfer-encoding"||name=="content-encoding")throw new Error("device_response");
        else if(name=="content-type")json=String.Equals(val.Split(';')[0].Trim(),"application/json",StringComparison.OrdinalIgnoreCase);
      }
      if(!json||length<=0||length>16384)throw new Error(code>=500?"device_busy":"device_response");
      var bytes=new byte[length];
      for(int pos=0;pos<length;){
        int received=stream.Read(bytes,pos,length-pos);
        if(received==0)throw new EndOfStreamException();
        pos+=received;
      }
      var reply=new JavaScriptSerializer().Deserialize<Response>(new UTF8Encoding(false,true).GetString(bytes));
      if(reply==null)throw new Error("device_response");
      if(reply.error!=null)throw new Error(reply.error);
      if(code!=200)throw new Error("device_response");
      return reply;
    }
  }
  // Device traffic goes to the IPv4 origin, with normal hostname and chain verification.
  // No redirects, browser cookies or system proxy. The site sees the actual network egress.
  static Response Call(string action,string ticket,int node,int counter){
    string message=String.Join("\n","CNKD-CONNECT-6",action,ticket,node.ToString(System.Globalization.CultureInfo.InvariantCulture),counter.ToString(System.Globalization.CultureInfo.InvariantCulture));
    string signature;
    using(var key=Key())signature=Convert.ToBase64String(key.SignData(Encoding.ASCII.GetBytes(message),HashAlgorithmName.SHA256,RSASignaturePadding.Pkcs1));
    var json=new JavaScriptSerializer();
    byte[] data=Encoding.UTF8.GetBytes(json.Serialize(new{action,ticket,node,counter,signature,ready=action=="open"}));
    string header="POST /api/connect/device HTTP/1.0\r\nHost: "+Host+"\r\nContent-Type: application/json\r\nAccept-Encoding: identity\r\nContent-Length: "+data.Length+"\r\nConnection: close\r\n\r\n";
    using(var client=new TcpClient(AddressFamily.InterNetwork)){
      using(var deadline=new Timer(_=>client.Close(),null,action=="open"?22000:14000,Timeout.Infinite)){
      if(!client.ConnectAsync(Origin,443).Wait(6000))throw new TimeoutException();
      client.NoDelay=true;client.ReceiveTimeout=7000;client.SendTimeout=6000;
      using(var ssl=new SslStream(client.GetStream(),false)){
        // The framework compiler can choose TLS 1.0 for a target without app.config.
        ssl.AuthenticateAsClient(Host,null,System.Security.Authentication.SslProtocols.Tls12,false);
        ssl.ReadTimeout=action=="open"?14500:10000;
        byte[] head=Encoding.ASCII.GetBytes(header);
        var frame=new byte[head.Length+data.Length];
        Buffer.BlockCopy(head,0,frame,0,head.Length);Buffer.BlockCopy(data,0,frame,head.Length,data.Length);
        ssl.Write(frame);ssl.Flush();
        return ReadReply(ssl);
      }
      }
    }
  }
  internal static Task<Response> Open(string ticket,int node){
    if(ticket==null||!System.Text.RegularExpressions.Regex.IsMatch(ticket,@"\A[A-Za-z0-9_-]{43}\z")||node<1)throw new IOException();
    return Task.Run(()=>Call("open",ticket,node,0));
  }
  readonly string lease;
  readonly int nodeId;
  int counter;
  static long Now {get{return System.Diagnostics.Stopwatch.GetTimestamp()/ (System.Diagnostics.Stopwatch.Frequency/1000);}}
  long until;
  internal long Left {get{return Interlocked.Read(ref until)-Now;}}
  internal int RefreshIn {get{return (int)Math.Min(25000L,Math.Max(1000L,Left/3));}}
  internal void Accepted(Response r,long elapsed){
    if(r.ttl<1||r.ttl>100)throw new Error("device_response");
    Interlocked.Exchange(ref until,Now+r.ttl*1000L-elapsed);
    if(Left<=0)throw new Error("expired_lease");
  }
  internal Device(string ticket,int node){lease=ticket;nodeId=node;}
  internal void Release(){
    int i=Interlocked.Increment(ref counter);
    Task.Run(()=>{try{Call("close",lease,nodeId,i);}catch{}});
  }
  internal Task<bool> Keep(){
    int i=Interlocked.Increment(ref counter);
    return Task.Run(()=>{
      long start=Now;
      var response=Call("keep",lease,nodeId,i);
      if(!response.ok)throw new Error("device_response");
      Accepted(response,Now-start);return true;
    });
  }
}
