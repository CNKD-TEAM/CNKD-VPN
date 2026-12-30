#requires -Version 7.4
param([Parameter(Mandatory=$true)][string]$Manifest,[string]$ArchivePath="$PSScriptRoot/../build/CNKD-青阳网络代理-Windows-x64.zip")
$ErrorActionPreference='Stop'
$dir=Join-Path ([IO.Path]::GetTempPath()) ('qingyang-verify-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $dir|Out-Null
$archive=(Resolve-Path -LiteralPath $ArchivePath).Path
$source=(Resolve-Path -LiteralPath "$PSScriptRoot/../windows/Release.cs").Path
@'
using System;
using System.IO;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
class ReleaseQA {
 static void Require(bool valid){if(!valid)throw new Exception("Check failed");}
 static void Main(string[] args){
  string raw=File.ReadAllText(args[0]);
  var release=Release.Verify(raw);
  string dir=AppDomain.CurrentDomain.BaseDirectory;
  var json=new JavaScriptSerializer();
  var e=json.Deserialize<Release.Envelope>(raw);
  var sig=Convert.FromBase64String(e.signature);sig[0]^=1;e.signature=Convert.ToBase64String(sig);
  try{Release.Verify(json.Serialize(e));throw new Exception("Invalid signature accepted");}catch(InvalidDataException){}
  byte[] zip=File.ReadAllBytes(args[1]);zip[17]^=1;
  try{release.Validate(new MemoryStream(zip));throw new Exception("Invalid zip accepted");}catch(InvalidDataException){}
  string root=Path.Combine(dir,"install");
  Directory.CreateDirectory(root);
  var sentinel=Path.Combine(Directory.CreateDirectory(Path.Combine(root,"Browser")).FullName,"keep.txt");
  File.WriteAllText(sentinel,"test-only");
  const string first="Microsoft.Web.WebView2.Core.dll";
  File.WriteAllText(Path.Combine(root,first),"original");
  for(int i=0;i<2;i++){
    string work=Path.Combine(dir,"stage"+i);
    Directory.CreateDirectory(work);File.Copy(args[1],Path.Combine(work,"download.zip"));
    Release.Extract(work,release);
    string obstacle=Path.Combine(root,"YamlDotNet.dll");
    if(i==0){
      Directory.CreateDirectory(obstacle);
      bool failed=false;
      try{Release.ReplaceFiles(root,work);}catch(IOException){failed=true;}catch(UnauthorizedAccessException){failed=true;}
      Require(failed&&File.ReadAllText(Path.Combine(root,first))=="original");
      Directory.Delete(obstacle);
    }else{
      Release.ReplaceFiles(root,work);
      Require(File.Exists(Path.Combine(root,Release.Product+".exe")));
      Require(File.Exists(Path.Combine(root,"mihomo.exe")));
      Require(File.ReadAllText(Path.Combine(work,"previous",first))=="original");
    }
    Require(File.ReadAllText(sentinel)=="test-only");
  }
  Console.WriteLine("PASS signed manifest, bad signature, changed ZIP, extraction, simulated busy file rollback, installation and untouched custom files");
 }
}
'@ | Set-Content -LiteralPath "$dir\Check.cs" -Encoding utf8
try {
 $csc=Join-Path $env:SystemRoot 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
 & $csc /nologo /platform:x64 /codepage:65001 /define:INSTALLER /main:ReleaseQA /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:System.IO.Compression.dll "/out:$dir\Check.exe" "$dir\Check.cs" $source
 if($LASTEXITCODE){throw 'Test compilation failed'}
 & "$dir\Check.exe" (Resolve-Path -LiteralPath $Manifest).Path $archive
 if($LASTEXITCODE){throw 'Test failed'}
} finally {
 $target=(Resolve-Path -LiteralPath $dir).Path
 if((Split-Path $target -Parent) -eq [IO.Path]::GetTempPath().TrimEnd('\') -and (Split-Path $target -Leaf) -match '^qingyang-verify-[0-9a-f]{32}$' -and !(Get-Item -LiteralPath $target).LinkType){
   Remove-Item -LiteralPath $target -Force -Recurse
 }
}
