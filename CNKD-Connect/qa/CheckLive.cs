using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
class CheckLive {
 static void Main(){
   try{ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;Check().GetAwaiter().GetResult();}
   catch(Exception e){Console.WriteLine("Test failed: "+e.GetType().Name);Environment.ExitCode=1;}
 }
 static void Read(Stream stream,int len){
   var bytes=new byte[len];int pos=0;
   while(pos<len){int n=stream.Read(bytes,pos,len-pos);if(n==0)throw new IOException();pos+=n;}
   if(bytes[0]!=5||bytes[1]!=0)throw new IOException();
 }
 static void Dns(int port){
   using(var tcp=new TcpClient("127.0.0.1",port))
   using(var u=new UdpClient(0)){
     var s=tcp.GetStream();s.ReadTimeout=3000;
     s.Write(new byte[]{5,1,0},0,3);Read(s,2);
     s.Write(new byte[]{5,3,0,1,0,0,0,0,0,0},0,10);Read(s,10);
     u.Client.ReceiveTimeout=5500;
     var d=new byte[]{0,0,0,1,1,1,1,1,0,53,0x52,0x62,1,0,0,1,0,0,0,0,0,0,3,118,112,110,4,99,110,107,100,3,102,117,110,0,0,1,0,1};
     u.Send(d,d.Length,new IPEndPoint(IPAddress.Loopback,port));
     IPEndPoint peer=null;byte[] b=u.Receive(ref peer);
     if(b.Length<d.Length||b[10]!=0x52||b[11]!=0x62||b[17]==0)throw new IOException();
   }
 }
 static async Task Check(){
   var token=CancellationToken.None;
   var url=Console.ReadLine();
   using(var n=new Network()){
     var yaml=await Network.Download(url,token);
     n.Parse(yaml);
     Console.WriteLine("Native profile validated. Routes: "+n.Names.Length);
     for(int i=0;i<n.Names.Length;i++){
       n.Select(i);
       await n.Start(token);
       using(var c=new HttpClient(new HttpClientHandler{Proxy=new WebProxy("http://127.0.0.1:"+n.Port),UseProxy=true,AllowAutoRedirect=false,UseCookies=false})){
         c.Timeout=TimeSpan.FromSeconds(11);
         try{
           var text=await c.GetStringAsync("https://www.cloudflare.com/cdn-cgi/trace");
           Console.WriteLine("Route "+i+" HTTPS "+(text.Contains("loc=HK")?"HK":text.Contains("loc=KR")?"KR":"Other location"));
         }catch(Exception e){Console.WriteLine("Trace: "+e.GetType().Name);}
         try{
           var data=await c.GetByteArrayAsync("https://speed.cloudflare.com/__down?bytes=65536");
           Console.WriteLine("Payload received: "+data.Length);
         }catch(Exception e){Console.WriteLine("Payload: "+e.GetType().Name);}
         try{Dns(n.Port);Console.WriteLine("UDP DNS response OK");}
         catch(Exception e){Console.WriteLine("DNS: "+e.GetType().Name);}
       }
     }
     n.Stop();
   }
 }
}
