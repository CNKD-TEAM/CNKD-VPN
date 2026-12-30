using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Web.Script.Serialization;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Collections.Generic;
using System.Windows.Forms;

internal sealed class Release {
  const string Modulus="rGfrf6izRnlWl1x3OnvTOXNwqXPQRYvwvGrWOqIieKLHfvDwjhBGyDrmumwRiMj67PtlsH4qxeMuAhpdW1HxQ+UJQI0vLTeCXbEXMCwSEMJpnkONAEZ7oSFG5+E4bwsf0TExaZSiF0UHXFcZw1pASSBrfhXMZ8gFDv/j5uXnQwJdn5MMZ2Fvd4sEYWCxmeIdSDOs2NDso6iXn2PIo/w/xgswqeQpY0QGAMy5uWSm5x1WPtI6EHpCP38WsuGT5xvbIFiEY3hb+LBx6ZA4Pgb4B0LPTSa+xucK3WfmTEypQSTW7kqeMxT1jfWtbMHbkhFuezadrNFZvr+JNyrvAk4IOov1jZM2L/rk53stSj5tbisB0sb6N1Lq2hlY9qR0dCdt097EvzeH+JdkUjcqyG3Dp1zFIdz1nNmVS6BVRsSm9X59nHIy+JNR3UFoQ1bt8fU+s6ejaoEk+O7vLPJwj2VxhNa4Z3lsWvsPsckz6ElsWuVcKio41DiRIZS2PLh6+MKB";
  public const string Product="CNKD 青阳网络代理";
  public string platform {get;set;}
  public string version {get;set;}
  public string notes {get;set;}
  public int size {get;set;}
  public string sha256 {get;set;}
  internal sealed class Envelope {
    public bool paused {get;set;}
    public string payload {get;set;}
    public string signature {get;set;}
  }
  internal static Release Verify(string raw){
    var json=new JavaScriptSerializer{MaxJsonLength=8192};
    var env=json.Deserialize<Envelope>(raw);
    if(env.paused)return null;
    var payload=Convert.FromBase64String(env.payload);
    using(var rsa=new RSACng()){
      rsa.ImportParameters(new RSAParameters { Modulus=Convert.FromBase64String(Modulus),Exponent=new byte[]{1,0,1} });
      if(!rsa.VerifyData(payload,Convert.FromBase64String(env.signature),HashAlgorithmName.SHA256,RSASignaturePadding.Pkcs1))
        throw new InvalidDataException();
    }
    var m=json.Deserialize<Release>(Encoding.UTF8.GetString(payload));
    if(m.platform!="windows"||!Regex.IsMatch(m.version,@"\A(0|[1-9]\d{0,2})(\.(0|[1-9]\d{0,2})){2}\z")||
       m.size<1024||m.size>209715200||!Regex.IsMatch(m.sha256,@"\A[a-f0-9]{64}\z"))throw new InvalidDataException();
    return m;
  }
  internal static string Hash(Stream file){
    using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(file)).Replace("-","").ToLowerInvariant();
  }
  internal void Validate(Stream file){
    if(file.Length!=size||Hash(file)!=sha256)throw new InvalidDataException();
    file.Position=0;
  }
  internal static void Plain(string path){
    if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)throw new InvalidDataException();
  }
#if INSTALLER
  static readonly string[] Files={"Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.WinForms.dll","WebView2Loader.dll",
    "YamlDotNet.dll","mihomo.exe","Mihomo-LICENSE.txt","WebView-LICENSE.txt","WebView-NOTICE.txt","YamlDotNet-LICENSE.txt",
    "使用说明.txt","CONTENTS.sha256",Product+".exe"};
  internal static void Extract(string dir,Release m){
    using(var input=File.OpenRead(Path.Combine(dir,"download.zip"))){
      m.Validate(input);
      using(var zip=new ZipArchive(input,ZipArchiveMode.Read)){
        long expanded=0;
        var expected=new HashSet<string>(Files);
        var source=false;
        foreach(var entry in zip.Entries){
          if(!entry.FullName.StartsWith(Product+"/",StringComparison.Ordinal))throw new InvalidDataException();
          var name=entry.FullName.Substring(Product.Length+1);
          if(!source&&Regex.IsMatch(name,@"\Asource/mihomo-v[0-9.]+\.tar\.gz\z")){source=true;Directory.CreateDirectory(Path.Combine(dir,"source"));}
          else if(!expected.Remove(name))throw new InvalidDataException();
          expanded+=entry.Length;
          if(expanded>420000000)throw new InvalidDataException();
          using(var output=File.Open(Path.Combine(dir,name),FileMode.CreateNew,FileAccess.Write,FileShare.None))
          using(var src=entry.Open())src.CopyTo(output);
        }
        if(!source||expected.Count!=0||FileVersionInfo.GetVersionInfo(Path.Combine(dir,Product+".exe")).FileVersion!=m.version+".0")throw new InvalidDataException();
      }
    }
  }
  internal static void ReplaceFiles(string root,string dir){
    string backup=Path.Combine(dir,"previous");
    Directory.CreateDirectory(backup);
    var moved=new List<string>();
    try{
      foreach(var name in Files){
        string from=Path.Combine(dir,name),to=Path.Combine(root,name),old=Path.Combine(backup,name);
        Plain(from);
        if(File.Exists(to)){Plain(to);File.Replace(from,to,old);}
        else File.Move(from,to);
        moved.Add(name);
      }
      string source=Path.Combine(root,"source");
      if(Directory.Exists(source))Plain(source);else Directory.CreateDirectory(source);
      foreach(string archive in Directory.GetFiles(Path.Combine(dir,"source"))){
        string destination=Path.Combine(source,Path.GetFileName(archive));
        if(!File.Exists(destination))File.Move(archive,destination);
      }
    }catch{
      moved.Reverse();
      foreach(string name in moved){
        string old=Path.Combine(backup,name),target=Path.Combine(root,name);
        if(File.Exists(old))File.Replace(old,target,null);else File.Delete(target);
      }
      throw;
    }
  }
  [STAThread] static void Main(string[] args){
    try{
      var stage=new DirectoryInfo(AppDomain.CurrentDomain.BaseDirectory);
      if((args.Length!=1&&args.Length!=2)||!Regex.IsMatch(stage.Name,@"\A\.qingyang-[a-f0-9]{32}\z"))return;
      string dir=stage.FullName,root=stage.Parent.FullName,exe=Path.Combine(root,Product+".exe");
      Plain(dir);Plain(root);Plain(exe);
      var m=Verify(File.ReadAllText(Path.Combine(dir,"release.json")));
      if(m==null||new Version(m.version+".0")<=new Version(FileVersionInfo.GetVersionInfo(exe).FileVersion))throw new InvalidDataException();
      try{
        using(var running=Process.GetProcessById(int.Parse(args[0]))){
          if(!running.WaitForExit(30000))throw new IOException();
        }
      }catch(ArgumentException){}
      // Give the old WebView a bounded window to finish writing its own persistent profile.
      // Never copy login data into the package or terminate a shared browser process.
      int pid;
      if(args.Length==2&&int.TryParse(args[1],out pid)&&pid>0){
        try{using(var old=Process.GetProcessById(pid)){
          if(String.Equals(old.ProcessName,"msedgewebview2",StringComparison.OrdinalIgnoreCase))old.WaitForExit(6000);
        }}catch(ArgumentException){}catch(InvalidOperationException){}catch(System.ComponentModel.Win32Exception){}
      }
      Extract(dir,m);
      ReplaceFiles(root,dir);
      File.Delete(Path.Combine(dir,"download.zip"));
      Process.Start(new ProcessStartInfo(exe){WorkingDirectory=root,UseShellExecute=false});
    }catch{
      MessageBox.Show("更新未能完成。请关闭其他青阳窗口，检查文件夹权限，必要时从会员中心重新下载。",Product,MessageBoxButtons.OK,MessageBoxIcon.Warning);
    }
  }
#endif
}
