# Verify CNKD public release over normal DNS or the IPv4 address of an assigned EdgeOne node.
param([System.Net.IPAddress]$EdgeAddress)
$ErrorActionPreference = 'Stop'
$domain = 'vpn.cnkd.fun'
$origin = 'https://' + $domain
$curlArgs = @('--silent','--show-error','--connect-timeout','12','--max-time','40','--retry','1','--compressed')
if ($EdgeAddress) {
  if ($EdgeAddress.AddressFamily -ne [Net.Sockets.AddressFamily]::InterNetwork) { throw "Use the assigned IPv4 address" }
  $curlArgs += @('--resolve', "$($domain):443:$($EdgeAddress.IPAddressToString)")
}
function Test-CnkdPublicObject {
  param([string]$Resource,[string]$File,[string]$Range)
  $part = [IO.Path]::GetTempFileName()
  try {
    $opts = $curlArgs + @('--output',$part,'--write-out','%{http_code} %{size_download} %{time_total}')
    if ($Range) { $opts += @('--range',$Range) }
    $metrics = & curl.exe @opts ($origin + $Resource)
    if ($LASTEXITCODE -ne 0) { throw "Request failed for $Resource" }
    $code,$bytes,$seconds = $metrics -split ' '
    if ($Range) {
      if ($code -ne '206' -or $bytes -ne '1024') { throw "$Resource failed the range check ($metrics)" }
    } else {
      if ($code -ne '200') { throw "$Resource HTTP $code" }
      if ((Get-FileHash -LiteralPath $File).Hash -ne (Get-FileHash -LiteralPath $part).Hash) { throw "Content mismatch at $Resource" }
    }
    Write-Output "$Resource $metrics"
  } finally {
    Remove-Item -LiteralPath $part -ErrorAction SilentlyContinue
  }
}
foreach ($route in @('/','/preview/','/download/','/guide/','/help/','/privacy/','/access/','/app/','/admin/','/terms/')) {
  Test-CnkdPublicObject -Resource $route -File ($PSScriptRoot + '/../dist' + $route + 'index.html')
}
$path = '/files/flclash/0.9.7/'
Test-CnkdPublicObject -Resource ($path+'SHA256SUMS.txt') -File (Join-Path $PSScriptRoot 'SHA256SUMS.txt')
$assets = Get-Content -LiteralPath (Join-Path $PSScriptRoot '../src/releases.json') -Raw | ConvertFrom-Json
foreach ($package in $assets) {
  Test-CnkdPublicObject -Resource ($path+$package.name) -Range '1024-2047'
}
Test-CnkdPublicObject -Resource ($path+'FlClash-0.9.7-source.tar.gz') -Range '1024-2047'
Write-Output 'Verified public documents, published checksums and byte-range support.'
