param([Parameter(Mandatory=$true)][string]$Cache,[switch]$VerifyWindow)
$ErrorActionPreference='Stop'
$dest=Join-Path $PSScriptRoot '../build/Windows-x64'
New-Item -ItemType Directory -Path $dest -Force | Out-Null
$dest=(Resolve-Path -LiteralPath $dest).Path
$wv=Join-Path $Cache 'windows/lib/net462'
$csc=Join-Path $env:SystemRoot 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$libs=@("$wv/Microsoft.Web.WebView2.Core.dll","$wv/Microsoft.Web.WebView2.WinForms.dll","$Cache/yaml/lib/net47/YamlDotNet.dll")
foreach ($f in $libs) {Copy-Item -LiteralPath $f -Destination $dest -Force}
Copy-Item -LiteralPath "$Cache/windows/runtimes/win-x64/native/WebView2Loader.dll" -Destination $dest -Force
Copy-Item -LiteralPath "$Cache/windows/LICENSE.txt" -Destination "$dest/WebView-LICENSE.txt" -Force
Copy-Item -LiteralPath "$Cache/windows/NOTICE.txt" -Destination "$dest/WebView-NOTICE.txt" -Force
Copy-Item -LiteralPath "$Cache/yaml/LICENSE.txt" -Destination "$dest/YamlDotNet-LICENSE.txt" -Force
Copy-Item -LiteralPath "$Cache/core/LICENSE.txt" -Destination "$dest/Mihomo-LICENSE.txt" -Force
$bin="$Cache/core/mihomo-windows-amd64-compatible.exe"
if((Get-FileHash $bin).Hash -ne 'B52A72E207ADA0074425E75E7BDF8C0CFDF30D5DB507A6D9BC52ACD7EFA1A74B'){throw 'Unexpected network core'}
Copy-Item -LiteralPath $bin -Destination "$dest/mihomo.exe" -Force
$flags=@('/nologo','/optimize+','/platform:x64','/codepage:65001','/r:System.Net.Http.dll','/r:System.IO.Compression.dll','/r:System.Web.Extensions.dll','/r:System.Drawing.dll','/r:System.Windows.Forms.dll')
foreach($lib in $libs){$flags+="/r:$($lib.Replace('/','\'))"}
& $csc /nologo /platform:x64 /optimize+ /codepage:65001 "/win32manifest:$PSScriptRoot\desktop.xml" /define:INSTALLER /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /target:winexe "/out:$Cache\Apply.exe" "$PSScriptRoot\Release.cs"
if($LASTEXITCODE -ne 0){throw 'Updater compile failed'}
$flags+="/resource:$Cache\Apply.exe,Apply.exe"
$flags+="/resource:$PSScriptRoot\..\android\cn-ipv4.txt,cn-ipv4.txt"
$flags+="/resource:$PSScriptRoot\..\android\apps.txt,apps.txt"
& $csc @flags "/target:winexe" "/win32manifest:$PSScriptRoot\desktop.xml" "/win32icon:$PSScriptRoot\CNKD.ico" "/out:$dest/CNKD 青阳网络代理.exe" "$PSScriptRoot\Client.cs" "$PSScriptRoot\Release.cs" "$PSScriptRoot\Updater.cs" "$PSScriptRoot\Transfer.cs" "$PSScriptRoot\ProxySession.cs" "$PSScriptRoot\CapturePlan.cs" "$PSScriptRoot\Network.cs" "$PSScriptRoot\Device.cs"
if($LASTEXITCODE -ne 0){throw 'Desktop compile failed'}
& $csc @flags "/target:exe" /define:PROXY_FIXTURE "/out:$dest/LocalCheck.exe" "$PSScriptRoot\Test.cs" "$PSScriptRoot\ProxySession.cs" "$PSScriptRoot\CapturePlan.cs" "$PSScriptRoot\Network.cs" "$PSScriptRoot\Device.cs"
if($LASTEXITCODE -ne 0){throw 'Local check compile failed'}
& "$dest/LocalCheck.exe"
if($LASTEXITCODE -ne 0){throw 'Native check failed'}
Remove-Item -LiteralPath "$dest/LocalCheck.exe"
if($VerifyWindow){
 $testRoot=Join-Path $Cache "smoke"
 New-Item -ItemType Directory -Path $testRoot -Force | Out-Null
 Copy-Item -Path "$dest/*.dll" -Destination $testRoot -Force
 & $csc @flags /define:SMOKETEST "/target:winexe" "/win32manifest:$PSScriptRoot\desktop.xml" "/win32icon:$PSScriptRoot\CNKD.ico" "/out:$testRoot/CheckWindow.exe" "$PSScriptRoot\Client.cs" "$PSScriptRoot\Release.cs" "$PSScriptRoot\Updater.cs" "$PSScriptRoot\Transfer.cs" "$PSScriptRoot\ProxySession.cs" "$PSScriptRoot\CapturePlan.cs" "$PSScriptRoot\Network.cs" "$PSScriptRoot\Device.cs"
 if($LASTEXITCODE -ne 0){throw 'Smoke build failed'}
 $before=Get-Date
 $proc=Start-Process -FilePath "$testRoot/CheckWindow.exe" -PassThru -WindowStyle Hidden
 if(-not $proc.WaitForExit(40000)){$proc.Kill();throw 'Window timeout'}
 if(!(Test-Path "$testRoot/preview.png") -or (Get-Item "$testRoot/preview.png").LastWriteTime -lt $before){throw 'Native page was not displayed'}
 Copy-Item "$testRoot/preview.png" -Destination "$PSScriptRoot/../qa/windows-live.png" -Force
 $scale=Get-Content -Raw -LiteralPath "$testRoot/scale.json" | ConvertFrom-Json
 if($scale.dpi -lt 96 -or [Math]::Abs($scale.ratio-$scale.dpi/96) -gt 0.025 -or [Math]::Abs($scale.cssWidth*$scale.ratio-$scale.width) -gt 2 -or [Math]::Abs($scale.cssHeight*$scale.ratio-$scale.height) -gt 2){throw 'WebView raster size does not match native DPI'}
 "Window loaded at $($scale.dpi) DPI · $($scale.width)x$($scale.height) · DPR $($scale.ratio)"
}
