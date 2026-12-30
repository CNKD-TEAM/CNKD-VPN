"""Create the private Windows build for the 0.7 series release."""
from pathlib import Path
import hashlib,sys,tarfile,zipfile,re
from shutil import copyfile

if not __debug__:raise RuntimeError('Run with assertions enabled')
base=Path(__file__).resolve().parent
root=base.parent
cache=Path(sys.argv[1]).resolve()
assert re.fullmatch('release[0-9]{3,6}',sys.argv[2])
out=base/'build'
win=out/'Windows-x64'
upstream=cache/'mihomo-v1.19.36.tar.gz'
def sha(b): return hashlib.sha256(b).hexdigest()
assert sha(upstream.read_bytes())=='5aa7833cb1aa17b39131f6423da2c87180d7a7e18a556634b3339b809b00122a'
assert sha((win/'mihomo.exe').read_bytes())=='b52a72e207ada0074425e75e7bdf8c0cfdf30d5db507a6d9bc52acd7efa1a74b'
with tarfile.open(upstream) as t:
    assert t.pax_headers['comment']=='d3dadabf36a8bc9b957f3b023e2b41d47cc17cd0'
    assert t.extractfile('mihomo-1.19.36/LICENSE').read()==(win/'Mihomo-LICENSE.txt').read_bytes()

(win/'source').mkdir(exist_ok=True)
copyfile(upstream,win/'source'/upstream.name)
copyfile(base/'windows'/'使用说明.txt',win/'使用说明.txt')
binary=['CNKD 青阳网络代理.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll',
        'YamlDotNet.dll','mihomo.exe','Mihomo-LICENSE.txt','WebView-LICENSE.txt','WebView-NOTICE.txt',
        'YamlDotNet-LICENSE.txt','使用说明.txt','source/'+upstream.name]
def pack(file,prefix,parent,items):
    hashes={}
    assert len(items)==len(set(items))
    def put(z,name,b):
        info=zipfile.ZipInfo(name,date_time=(2026,12,29,0,0,0))
        info.compress_type=zipfile.ZIP_DEFLATED
        z.writestr(info,b)
    with zipfile.ZipFile(file,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
        for name in sorted(items):
            f=parent/name
            assert not f.is_symlink() and f.resolve().is_relative_to(parent)
            b=f.read_bytes()
            if f.suffix not in ('.ico','.png','.webp','.exe','.dll','.gz'):
                if name!='CNKD-Connect/package.py': assert all(s not in b for s in (b'-----BEGIN PRIVATE KEY-----',b'-----BEGIN OPENSSH',b'CNKD_CONNECT_ID=cnkd_',b'AppData\\Local\\Temp',b'-----BEGIN RSA PRIVATE KEY-----'))
            hashes[name]=sha(b)
            put(z,prefix+'/'+name,b)
        put(z,prefix+'/CONTENTS.sha256',''.join(v+'  '+n+'\n' for n,v in hashes.items()))
    with zipfile.ZipFile(file) as z:
        assert z.testzip() is None and len(z.namelist())==len(items)+1
        for name,digest in hashes.items():
            assert sha(z.read(prefix+'/'+name))==digest
    print(file.name,len(items),'files verified',file.stat().st_size,'bytes')
    return sha(file.read_bytes())+'  '+file.name+'\n'
a=pack(out/sys.argv[2]/'windows.zip','CNKD 青阳网络代理',win,binary)

