using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
class TransferCheck {
 static void Main(string[] args){
  var r=Release.Verify(File.ReadAllText(args[0]));
  var plan=new JavaScriptSerializer().Deserialize<Transfer.Delivery>(File.ReadAllText("plan.json"));
  const string tmp="fixture.part";
  int calls=0;
  Func<string,Task<byte[]>> get=id=>{calls++;return Task.FromResult(File.ReadAllBytes("qy."+id+".bin"));};
  var c=new CancellationTokenSource();
  try{Transfer.Assemble(r,plan,args[1],tmp,get,p=>c.Cancel(),c.Token).GetAwaiter().GetResult();throw new Exception("cancel");}catch(OperationCanceledException){}
  if(calls!=1)throw new Exception("unexpected cold start");
  var none=CancellationToken.None;
  int received=Transfer.Assemble(r,plan,args[1],tmp,get,p=>{},none).GetAwaiter().GetResult();
  if(received>=2000000||calls!=2)throw new Exception("core reuse / resume failed "+received+" "+calls);
  if(Transfer.Assemble(r,plan,args[1],tmp,get,p=>{},none).GetAwaiter().GetResult()!=0)throw new Exception("cache");
  using(var f=File.OpenWrite(tmp)){f.WriteByte(1);}
  try{Transfer.Assemble(r,plan,args[1],tmp,id=>Task.FromResult(new byte[32]),p=>{},none).GetAwaiter().GetResult();throw new Exception("corrupt accepted");}catch(InvalidDataException){}
  int repaired=Transfer.Assemble(r,plan,args[1],tmp,get,p=>{},none).GetAwaiter().GetResult();
  if(repaired!=plan.chunks[0].n)throw new Exception("repair");
  Console.WriteLine("PASS pause, restart, verified core reuse, corrupt ciphertext rejection, single-block repair. Total "+(received+repaired)+" bytes");
 }
}
