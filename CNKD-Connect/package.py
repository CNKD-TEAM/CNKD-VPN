"""Create the private Windows build and the maintainer's separate offline review kit."""
from pathlib import Path
import hashlib,sys,tarfile,zipfile,re
from shutil import copyfile

if not __debug__:raise RuntimeError('Run with assertions enabled')
base=Path(__file__).resolve().parent
root=base.parent
cache=Path(sys.argv[1]).resolve()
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
allowed={'.java','.go','.png','.ico','.md','.txt','.json','.cjs','.css','.html','.webp','.cs','.ps1','.js','.py','.service','.xml','.webmanifest'}
sources=[]
for folder in ['CNKD-Web','CNKD-Studio','CNKD-Connect/android','CNKD-Connect/edge','CNKD-Connect/windows','CNKD-Connect/qa','CNKD-Connect/identity']:
    for f in sorted((root/folder).rglob('*')):
        path=f.relative_to(root)
        if not f.is_file() or 'node_modules' in path.parts or '__pycache__' in path.parts:continue
        if path.as_posix() in ['CNKD-Web/screens/12-上线总览.png','CNKD-Web/screens/11-发布快照.png','CNKD-Connect/qa/CNKD-Connect-概览.png','CNKD-Web/screens/10-管理概览.png']:continue
        assert not f.is_symlink() and f.resolve().is_relative_to(root)
        assert f.suffix in allowed or f.name in ('vpn.conf','70-cnkd-vpn'),path
        sources.append(path.as_posix())
sources+=['CNKD-首次实测清单.html','CNKD-Connect/运营版5-双节点与客户端.md','CNKD-Connect/运营版4.1-可用性评估.md','CNKD-青阳网络代理-会员演示.html','CNKD-Connect/运营版4-审计与验收.md','CNKD-青阳网络代理-运营后台演示.html','CNKD-Connect/README.md','CNKD-Connect/package.py','CNKD-全栈设计与实施蓝图.md','CNKD-上线记录与EdgeOne接入.md',
          'CNKD-运营工作台预览.html','CNKD-交互原型.html','CNKD-一证通行登记.html','预览图/17-一证通行登记.png',
          'brand/cnkd-header.png','brand/cnkd-wordmark.png','brand/cnkd-original.png']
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
a=pack(out/'CNKD-青阳网络代理-Windows-x64.zip','CNKD 青阳网络代理',win,binary)
checklist=root/'CNKD-首次实测清单.html'
updated,n=re.subn(r'<code id="digest">[0-9a-f]{64}</code>',f'<code id="digest">{a[:64]}</code>',checklist.read_text(encoding='utf8'))
assert n==1
checklist.write_text(updated,encoding='utf8',newline='\n')
apk=out/'CNKD-青阳网络代理-Android.apk'
mobile=sha(apk.read_bytes())
assert mobile=='1080b884c8ab5576a275957159ecccd4fd3c9cb0b471d5bf23f695c22fb67bbf'
assert mobile in updated
with zipfile.ZipFile(apk) as z:
    assert z.testzip() is None
    for item in ['cn-ipv4.txt','apps.txt']:
        assert z.read('assets/'+item)==(base/'android'/item).read_bytes()
a+=mobile+'  '+apk.name+'\n'
b=pack(out/'CNKD-青阳网络代理-工程.zip','CNKD',root,sources)
(out/'SHA256SUMS.txt').write_text(a+b,encoding='utf8')
print(a+b)
