#requires -Version 7.4
param([switch]$VerifyWindow)
$ErrorActionPreference = 'Stop'
$build = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../build')).Path
$name = 'CNKD 青阳网络代理'
$file = 'CNKD-青阳网络代理-Windows-x64.zip'
$zip = Join-Path $build $file
$digest = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
if ((Get-Content -LiteralPath (Join-Path $build 'SHA256SUMS.txt') -Encoding utf8) -cnotcontains "$digest  $file") { throw 'ZIP checksum mismatch' }
$manifest = 'CONTENTS.sha256'
$expected = @("$name.exe",'mihomo.exe','WebView2Loader.dll','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','YamlDotNet.dll','Mihomo-LICENSE.txt','WebView-LICENSE.txt','WebView-NOTICE.txt','YamlDotNet-LICENSE.txt','使用说明.txt','source/mihomo-v1.19.36.tar.gz')
$archive = [IO.Compression.ZipFile]::OpenRead($zip)
try {
    $allowed = ($expected + $manifest) | ForEach-Object { "$name/$_" }
    if (($archive.Entries.Count -ne $allowed.Count) -or (Compare-Object -ReferenceObject $allowed -DifferenceObject $archive.Entries.FullName -CaseSensitive)) { throw 'Unexpected archive content' }
} finally { $archive.Dispose() }
$leaf = '包验证-' + [guid]::NewGuid().ToString('N')
$test = (New-Item -ItemType Directory -Path (Join-Path $build $leaf)).FullName
$child = $null
$forced = $false
try {
    Expand-Archive -LiteralPath $zip -DestinationPath $test
    $folder = Join-Path $test $name
    $list = Get-Content -LiteralPath (Join-Path $folder $manifest) -Encoding utf8
    if ($list.Count -ne $expected.Count) { throw 'Invalid file count' }
    foreach ($f in $expected) {
        $h = (Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $folder $f)).Hash.ToLowerInvariant()
        if ($list -cnotcontains "$h  $f") { throw "File checksum mismatch: $f" }
    }
    $exe = Join-Path $folder "$name.exe"
    $version = (Get-Item -LiteralPath $exe).VersionInfo.FileVersion
    if ($version -ne '0.7.3.0') { throw "Wrong version: $version" }
    Write-Output "Full extraction and all 12 file checks passed. Client $version. SHA256 $digest"
    if ($VerifyWindow) {
        if (Get-Process -Name $name -ErrorAction SilentlyContinue) { throw 'Another client is running, skipped launch' }
        $profile = Join-Path $test 'IsolatedBrowser'
        $child = Start-Process -FilePath $exe -WorkingDirectory $folder -Environment @{ WEBVIEW2_USER_DATA_FOLDER = $profile } -PassThru -WindowStyle Hidden
        $ready = $false
        for ($i = 0; $i -lt 45; $i++) {
            Start-Sleep -Milliseconds 450
            $child.Refresh()
            if ($child.HasExited) { throw 'Client terminated unexpectedly' }
            if (-not (Test-Path -LiteralPath $profile)) { continue }
            $web = Get-CimInstance Win32_Process -Filter "ParentProcessId = $($child.Id) AND Name = 'msedgewebview2.exe'"
            if ($web -and ($child.Modules.ModuleName -contains 'WebView2Loader.dll')) { $ready = $true; break }
        }
        if (-not $ready) { throw 'WebView2 did not start with an isolated profile' }
        Start-Sleep -Seconds 5
        $child.Refresh()
        if ($child.HasExited -or -not $child.Responding) { throw 'Client unresponsive' }
        Write-Output 'Packaged app started with a fresh isolated WebView2 profile and remained responsive.'
    }
} finally {
    if ($child -and -not $child.HasExited) {
        # Hidden WinForms windows do not always have a Process.MainWindowHandle.
        $closed = $child.CloseMainWindow()
        if (-not $closed -and -not $child.HasExited) {
            if (-not ('CNKDTestWindow' -as [type])) {
                Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class CNKDTestWindow {
    delegate bool Callback(IntPtr hw, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(Callback cb, IntPtr data);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hw, out uint pid);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr hw, StringBuilder title, int max);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hw, uint msg, IntPtr w, IntPtr l);
    public static bool CloseTest(int pid, string app) {
        bool sent = false;
        EnumWindows((hw, unused) => {
            uint owner;
            GetWindowThreadProcessId(hw, out owner);
            if (owner != pid) return true;
            var title = new StringBuilder(160);
            GetWindowText(hw, title, title.Capacity);
            if (!title.ToString().StartsWith(app + "   ·   Windows", StringComparison.Ordinal)) return true;
            sent = PostMessage(hw, 0x0010, IntPtr.Zero, IntPtr.Zero);
            return !sent;
        }, IntPtr.Zero);
        return sent;
    }
}
'@
            }
            $closed = [CNKDTestWindow]::CloseTest($child.Id,$name)
            Write-Output "Hidden test client received close request: $closed"
        }
        if (-not $child.WaitForExit(10000)) {
            if (-not $child.HasExited) { $child.Kill(); $child.WaitForExit() }
            $forced = $true
        } else { Write-Output 'Packaged app closed normally.' }
        Start-Sleep -Milliseconds 3600
        $remaining = Get-CimInstance Win32_Process -Filter "Name = 'msedgewebview2.exe'" | Where-Object { $_.CommandLine -like "*$profile*" }
        if ($remaining) { Start-Sleep -Seconds 3 }
    }
    $resolved = (Resolve-Path -LiteralPath $test).Path
    if ((Split-Path -Parent $resolved) -ne $build -or (Split-Path -Leaf $resolved) -ne $leaf -or (Get-Item -LiteralPath $resolved).LinkType) { throw 'Unexpected test directory' }
    try { Remove-Item -LiteralPath $resolved -Recurse -Force } catch { Write-Warning 'Isolated test files still in use, kept in build directory.' }
    if ($forced) { throw 'Test window needed forced shutdown.' }
    if ($child -and $child.ExitCode -ne 0) { throw 'Client failed during shutdown.' }
}

