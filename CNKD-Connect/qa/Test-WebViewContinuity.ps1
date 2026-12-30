#requires -Version 7.4
# Isolated native persistence check. No production URL, profile, device key or proxy settings.
$ErrorActionPreference='Stop'
$root=Join-Path ([IO.Path]::GetTempPath()) ('qingyang-webview-qa-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
$compiled=(Resolve-Path -LiteralPath "$PSScriptRoot/../build/Windows-x64").Path
foreach($name in 'Microsoft.Web.WebView2.Core.dll','WebView2Loader.dll'){
 Copy-Item -LiteralPath (Join-Path $compiled $name) -Destination $root
}
@'
using System;
using System.IO;
using System.Text;
using System.Windows.Forms;
using System.Linq;
using System.Diagnostics;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
class Probe{
 const string url="https://example.test/app/";
 static string folder=AppDomain.CurrentDomain.BaseDirectory;
 static string stage;
 static int pid;
 static void Assert(bool ok,string what){if(!ok)throw new Exception(what);}
 static async Task Check(IntPtr handle){
   string browser=Path.Combine(folder,"IsolatedBrowser");
   var env=await CoreWebView2Environment.CreateAsync(null,browser,new CoreWebView2EnvironmentOptions("--no-proxy-server --disable-background-networking"));
   var control=await env.CreateCoreWebView2ControllerAsync(handle);
   try{
    var web=control.CoreWebView2;
    pid=(int)web.BrowserProcessId;
    web.Settings.UserAgent+=" CNKD-Desktop/1 CNKD-Device/6 CNKD-Update/"+(stage=="write"?"0.7.3":"0.7.4");
    web.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
    web.WebResourceRequested+=(o,e)=>{
      bool main=e.Request.Uri==url;
      string response="Content-Type: text/html\r\nCache-Control: no-store\r\nContent-Security-Policy: default-src 'none'\r\n";
      if(main&&stage=="write")response+="Set-Cookie: __Host-qa-marker=synthetic; Max-Age=1296000; Path=/; Secure; HttpOnly; SameSite=Lax\r\n";
      e.Response=env.CreateWebResourceResponse(new MemoryStream(Encoding.UTF8.GetBytes("<!doctype html><title>local test</title>")),main?200:404,main?"OK":"Not Found",response);
    };
    var done=new TaskCompletionSource<bool>();
    web.NavigationCompleted+=(o,e)=>done.TrySetResult(e.IsSuccess);
    web.Navigate(url);
    Assert(await done.Task,"local navigation");
    if(stage=="write")await web.ExecuteScriptAsync("localStorage.setItem('qa-choice','sync-only')");
    var choice=await web.ExecuteScriptAsync("localStorage.getItem('qa-choice')");
    Assert(choice=="\"sync-only\"","preferences missing");
    var all=await web.CookieManager.GetCookiesAsync(url);
    var qa=all.FirstOrDefault(c=>c.Name=="__Host-qa-marker");
    await Task.Delay(100);
    if(stage=="empty"){Assert(qa==null,"logout lost");return;}
    Assert(qa!=null&&qa.Value=="synthetic"&&qa.IsHttpOnly&&qa.IsSecure&&!qa.IsSession,"test marker missing");
    Assert(await web.ExecuteScriptAsync("document.cookie")=="\"\"","cookie visibility");
    if(stage=="logout")web.CookieManager.DeleteCookie(qa);
   }finally{control.Close();}
 }
 [STAThread] static int Main(string[] args){
   stage=args[0];
   if(!Path.GetFileName(folder.TrimEnd('\\')).StartsWith("qingyang-webview-qa-"))return 3;
   int code=1;
   using(var form=new Form()){
    var handle=form.Handle;
    form.BeginInvoke(new Action(async ()=>{
      try{await Check(handle);await Task.Delay(800);code=0;}
      catch(Exception ex){File.WriteAllText(Path.Combine(folder,"error.txt"),ex.ToString());}
      finally{Application.ExitThread();}
    }));
    Application.Run();
   }
   if(pid>0)try{using(var p=Process.GetProcessById(pid)){p.WaitForExit(6000);}}catch(ArgumentException){}
   return code;
 }
}
'@ | Set-Content -LiteralPath "$root\Probe.cs" -Encoding UTF8
try{
 $csc=Join-Path $env:SystemRoot 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
 & $csc /nologo /platform:x64 /target:winexe /codepage:65001 /r:System.Windows.Forms.dll /r:System.Drawing.dll "/r:$root\Microsoft.Web.WebView2.Core.dll" "/out:$root\Probe.exe" "$root\Probe.cs"
 if($LASTEXITCODE){throw 'Failed to build WebView2 test'}
 foreach($stage in 'write','read','logout','empty'){
   $proc=Start-Process -FilePath "$root\Probe.exe" -ArgumentList $stage -WorkingDirectory $root -WindowStyle Hidden -PassThru
   if(!$proc.WaitForExit(45000)){throw 'WebView2 QA timed out'}
   Write-Output "$stage process exit $($proc.ExitCode)"
   if($proc.ExitCode -ne 0){
     if(Test-Path -LiteralPath "$root\error.txt"){Get-Content -LiteralPath "$root\error.txt"}
     throw "WebView2 $stage returned $($proc.ExitCode)"
   }
   Write-Output "PASS WebView2 process $stage"
 }
}finally{
 $safe=(Resolve-Path -LiteralPath $root).Path
 if((Split-Path $safe -Parent) -eq [IO.Path]::GetTempPath().TrimEnd('\') -and (Split-Path $safe -Leaf) -match '^qingyang-webview-qa-[a-f0-9]{32}$' -and !(Get-Item -LiteralPath $safe).LinkType -and (!$proc -or $proc.HasExited)){
   for($i=0;$i -lt 10;$i++){
     try{Remove-Item -LiteralPath $safe -Recurse -Force;break}
     catch [System.IO.IOException]{if($i -eq 9){Write-Warning "QA directory still closing: $safe";break};Start-Sleep -Milliseconds 700}
   }
 }
}
