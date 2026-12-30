#requires -Version 7.4
# Private key stays in the current Windows account's CNG store.
param([switch]$Initialize,[string]$Version,[string]$Notes,[string]$Platform,[string]$File,[string]$Output,[string]$Variants)
$ErrorActionPreference='Stop'
$aliasName='CNKD.Qingyang.Updates.1'
if (![System.Security.Cryptography.CngKey]::Exists($aliasName)) {
 if (!$Initialize) {throw 'Original signing key unavailable on this Windows account'}
 $settings=[System.Security.Cryptography.CngKeyCreationParameters]::new()
 $settings.KeyUsage=[System.Security.Cryptography.CngKeyUsages]::Signing
 $settings.ExportPolicy=[System.Security.Cryptography.CngExportPolicies]::None
 $settings.Parameters.Add([System.Security.Cryptography.CngProperty]::new("Length",[BitConverter]::GetBytes(3072),0))
 $created=[System.Security.Cryptography.CngKey]::Create([System.Security.Cryptography.CngAlgorithm]::Rsa,$aliasName,$settings)
 $created.Dispose()
}
$key=[System.Security.Cryptography.CngKey]::Open($aliasName)
$rsa=[System.Security.Cryptography.RSACng]::new($key)
try {
 $public=[Convert]::ToBase64String($rsa.ExportParameters($false).Modulus)
 if($Initialize){Write-Output $public;return}
 if($public -cne 'rGfrf6izRnlWl1x3OnvTOXNwqXPQRYvwvGrWOqIieKLHfvDwjhBGyDrmumwRiMj67PtlsH4qxeMuAhpdW1HxQ+UJQI0vLTeCXbEXMCwSEMJpnkONAEZ7oSFG5+E4bwsf0TExaZSiF0UHXFcZw1pASSBrfhXMZ8gFDv/j5uXnQwJdn5MMZ2Fvd4sEYWCxmeIdSDOs2NDso6iXn2PIo/w/xgswqeQpY0QGAMy5uWSm5x1WPtI6EHpCP38WsuGT5xvbIFiEY3hb+LBx6ZA4Pgb4B0LPTSa+xucK3WfmTEypQSTW7kqeMxT1jfWtbMHbkhFuezadrNFZvr+JNyrvAk4IOov1jZM2L/rk53stSj5tbisB0sb6N1Lq2hlY9qR0dCdt097EvzeH+JdkUjcqyG3Dp1zFIdz1nNmVS6BVRsSm9X59nHIy+JNR3UFoQ1bt8fU+s6ejaoEk+O7vLPJwj2VxhNa4Z3lsWvsPsckz6ElsWuVcKio41DiRIZS2PLh6+MKB'){throw 'Signing key mismatch'}
 if($Platform -cnotin 'windows','android' -or $Version -cnotmatch '^(0|[1-9][0-9]{0,2})\.(0|[1-9][0-9]{0,2})\.(0|[1-9][0-9]{0,2})$' -or !$Notes -or $Notes.Length -gt 360){throw 'Check metadata'}
 $item=Get-Item -LiteralPath $File
 if($item.Length -lt 1024 -or $item.Length -gt 209715200){throw 'Unexpected package size'}
 $info=[ordered]@{platform=$Platform;version=$Version;size=$item.Length;sha256=(Get-FileHash -LiteralPath $File).Hash.ToLowerInvariant();notes=$Notes}
 if($Variants){
  if($Platform -ne 'android'){throw 'Android only'}
  $info.variants=[ordered]@{}
  foreach($abi in @('arm64-v8a','armeabi-v7a','x86_64','x86')){
   $part=Get-Item -LiteralPath (Join-Path $Variants "$abi.apk")
   if($part.Length -lt 1024 -or $part.Length -gt $item.Length){throw 'Unexpected ABI size'}
   $info.variants[$abi]=@{size=$part.Length;sha256=(Get-FileHash -LiteralPath $part.FullName).Hash.ToLowerInvariant()}
  }
 }
 $bytes=[Text.Encoding]::UTF8.GetBytes(($info|ConvertTo-Json -Depth 5 -Compress))
 $signature=$rsa.SignData($bytes,[System.Security.Cryptography.HashAlgorithmName]::SHA256,[System.Security.Cryptography.RSASignaturePadding]::Pkcs1)
 $envelope=[ordered]@{payload=[Convert]::ToBase64String($bytes);signature=[Convert]::ToBase64String($signature)}
 $envelope | ConvertTo-Json -Compress | Set-Content -Encoding utf8NoBOM -LiteralPath $Output
} finally {$rsa.Dispose();$key.Dispose()}
