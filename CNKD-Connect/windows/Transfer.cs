using System;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Security.Cryptography;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal sealed class Transfer {
  public sealed class Block {
    public int n{get;set;} public int off{get;set;} public int at{get;set;}
    public string id{get;set;} public string hash{get;set;} public string source{get;set;} public string iv{get;set;}
  }
  public sealed class Delivery {
    public Block[] chunks{get;set;} public string key{get;set;} public string sha256{get;set;}
    public int size{get;set;} public string ticket{get;set;}
  }
  const string Origin="https://vpn.cnkd.fun";
  const string Base=Origin+"/api/connect/";
  internal static HttpClient Http(int cap,int timeout){
    return new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseProxy=false,UseCookies=false}){
      Timeout=TimeSpan.FromSeconds(timeout),MaxResponseContentBufferSize=cap};
  }
  internal static async Task<string> Plan(HttpClient client,Release release,CancellationToken cancel){
    using(var r=await client.GetAsync(Base+"transfer/windows?version="+release.version,cancel)){
      if(r.StatusCode!=HttpStatusCode.OK)throw new InvalidDataException();
      return await r.Content.ReadAsStringAsync();
    }
  }
  static byte[] LocalCore(string path){
    try{
      Release.Plain(path);
      using(var src=File.OpenRead(path))
      using(var result=new MemoryStream()){
        if(src.Length>180000000)return null;
        using(var zip=new DeflateStream(result,CompressionMode.Compress,true))src.CopyTo(zip);
        return result.ToArray();
      }
    }catch(IOException){return null;}catch(UnauthorizedAccessException){return null;}
  }
  static string Hash(byte[] data){using(var ms=new MemoryStream(data))return Release.Hash(ms);}
  static byte[] Decrypt(string key,Block part,byte[] enc){
    if(enc.Length>part.n+16||Hash(enc)!=part.id)throw new InvalidDataException();
    using(var aes=Aes.Create()){
      aes.Mode=CipherMode.CBC;aes.Padding=PaddingMode.PKCS7;
      using(var dec=aes.CreateDecryptor(Convert.FromBase64String(key),Convert.FromBase64String(part.iv))){
        var plain=dec.TransformFinalBlock(enc,0,enc.Length);
        if(plain.Length!=part.n||Hash(plain)!=part.hash)throw new InvalidDataException();
        return plain;
      }
    }
  }
  internal static async Task<int> Assemble(Release release,Delivery plan,string core,string dest,
      Func<string,Task<byte[]>> fetch,Action<int> progress,CancellationToken cancel){
    if(plan.size!=release.size||plan.sha256!=release.sha256)throw new InvalidDataException();
    int pos=0,received=0;byte[] local=null;bool attempted=false;
    if(File.Exists(dest))Release.Plain(dest);
    using(var file=File.Open(dest,FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None)){
      if(file.Length>release.size)file.SetLength(0);
      foreach(var part in plan.chunks){
        cancel.ThrowIfCancellationRequested();
        if(part.off!=pos||part.n<=0||part.n>2097152||part.n>release.size-pos||!Regex.IsMatch(part.id,@"\A[a-f0-9]{64}\z"))throw new InvalidDataException();
        byte[] data=new byte[part.n];bool ready=false;
        if(file.Length>=pos+part.n){
          file.Position=pos;
          ready=file.Read(data,0,data.Length)==data.Length&&Hash(data)==part.hash;
        }
        if(!ready){
          bool reuse=false;
          if(part.source=="core"){
            if(!attempted){attempted=true;local=LocalCore(core);}
            if(local!=null&&part.at>=0&&part.at<=local.Length-part.n){
              Buffer.BlockCopy(local,part.at,data,0,part.n);reuse=Hash(data)==part.hash;
            }
          }
          if(!reuse){
            var enc=await fetch(part.id);
            data=Decrypt(plan.key,part,enc);received+=part.n;
          }
          file.Position=pos;file.Write(data,0,data.Length);
        }
        pos+=part.n;progress((int)(100L*pos/release.size));
      }
      if(pos!=release.size)throw new InvalidDataException();
      file.SetLength(pos);file.Flush(true);file.Position=0;release.Validate(file);
    }
    return received;
  }
  internal static async Task Prepare(Release release,string sid,string dest,IProgress<int> progress,CancellationToken cancel){
    var json=new JavaScriptSerializer{MaxJsonLength=131072};
    using(var member=Http(131072,25))
    using(var cdn=Http(2097168,35)){
      member.DefaultRequestHeaders.Add("Cookie","__Host-cnkd-session="+sid);
      var plan=json.Deserialize<Delivery>(await Plan(member,release,cancel));
      int bytes=0;bool ok=false;
      var sw=Stopwatch.StartNew();
      try{
        bytes=await Assemble(release,plan,Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"mihomo.exe"),dest,
          async id=>{
            using(var r=await cdn.GetAsync(Origin+"/assets/qy."+id+".bin",cancel)){
              if(r.StatusCode!=HttpStatusCode.OK)throw new IOException();
              return await r.Content.ReadAsByteArrayAsync();
            }
          },progress.Report,cancel);
        ok=true;
      }catch(Exception){cancel.ThrowIfCancellationRequested();}
      {
        if(!cancel.IsCancellationRequested)try{
          var body=json.Serialize(new {platform="windows",version=release.version,abi="universal",ticket=plan.ticket,ok,network=bytes,ms=Math.Max(1,sw.ElapsedMilliseconds)});
          member.DefaultRequestHeaders.Add("Origin",Origin);
          member.DefaultRequestHeaders.Add("X-CNKD-App","connect");
          using(var timeout=CancellationTokenSource.CreateLinkedTokenSource(cancel)){
            timeout.CancelAfter(3500);
            using(var response=await member.PostAsync(Base+"transfer-report",new StringContent(body,Encoding.UTF8,"application/json"),timeout.Token)){}
          }
        }catch(Exception){}
      }
      if(!ok)throw new IOException();
    }
  }
}
