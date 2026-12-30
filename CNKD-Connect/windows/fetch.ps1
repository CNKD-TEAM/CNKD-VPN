# Rebuild dependencies from the pinned releases. Use a private, dedicated cache folder.
param([Parameter(Mandatory=$true)][string]$Cache)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Path $Cache -Force | Out-Null
$Cache=(Resolve-Path -LiteralPath $Cache).Path
function Get-CnkdDependency {
 param([string]$Url,[string]$Name,[string]$Digest,[string]$Folder)
 $p=Join-Path $Cache $Name
 if(!(Test-Path -LiteralPath $p)){
   $tmp=$p+'.partial-'+[guid]::NewGuid().ToString('N')
   try{
     & curl.exe --fail --silent --show-error --location --proto '=https' --retry 2 --max-time 240 --output $tmp $Url
     if($LASTEXITCODE -ne 0 -or (Get-FileHash -LiteralPath $tmp).Hash -ne $Digest){throw "Download failed or hash mismatch for $Name"}
     Move-Item -LiteralPath $tmp -Destination $p
   }finally{if(Test-Path -LiteralPath $tmp){Remove-Item -LiteralPath $tmp}}
 }
 if((Get-FileHash -LiteralPath $p).Hash -ne $Digest){throw "Hash mismatch for cached $Name"}
 if($Folder){
   $out=Join-Path $Cache $Folder
   New-Item -ItemType Directory -Path $out -Force | Out-Null
   & tar.exe -xf $p -C $out
   if($LASTEXITCODE -ne 0){throw "Extraction failed for $Name"}
 }
 Write-Output "Verified $Name"
}
Get-CnkdDependency 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4443.33/microsoft.web.webview2.1.0.4443.33.nupkg' 'webview.nupkg' 'A570CB0767DB31C525040C4F889AA32CEDBD71FF92D5FC2E0E98B85F9530D44B' 'windows'
Get-CnkdDependency 'https://api.nuget.org/v3-flatcontainer/yamldotnet/16.3.0/yamldotnet.16.3.0.nupkg' 'yaml.nupkg' 'E068BCC1243C46C8BFDFE2F27A026BFFF03CDE7C67D9F37C2CDD70BD24A9DFD4' 'yaml'
Get-CnkdDependency 'https://raw.githubusercontent.com/aaubry/YamlDotNet/v16.3.0/LICENSE.txt' 'yaml/LICENSE.txt' 'DAEA8B7F1B2BAB48EA12AD50B0CE91634669D99D7DD0CB64AED8DFFEEEF69ED3'
Get-CnkdDependency 'https://github.com/MetaCubeX/mihomo/releases/download/v1.19.36/mihomo-windows-amd64-compatible-v1.19.36.zip' 'core.zip' 'DB4F54DE11EBC2E8DCFEB1FE5BEE722A4CDCAFE66C5F79FC652A55AD98911609' 'core'
Get-CnkdDependency 'https://codeload.github.com/MetaCubeX/mihomo/tar.gz/refs/tags/v1.19.36' 'mihomo-v1.19.36.tar.gz' '5AA7833CB1AA17B39131F6423DA2C87180D7A7E18A556634B3339B809B00122A'
Get-CnkdDependency 'https://raw.githubusercontent.com/MetaCubeX/mihomo/v1.19.36/LICENSE' 'core/LICENSE.txt' '3972DC9744F6499F0F9B2DBF76696F2AE7AD8AF9B23DDE66D6AF86C9DFB36986'

