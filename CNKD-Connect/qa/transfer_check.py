"""Exercise the exact package plans without a production account or CDN."""
import sys,os,json,struct,zipfile,hashlib,subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
qa=Path(__file__).resolve().parent
base=qa.parent
sys.path.insert(0,str(base/'identity'))
import server,releases,prepare_delivery as d
from cryptography.hazmat.primitives import padding
from cryptography.hazmat.primitives.ciphers import Cipher,algorithms,modes
from base64 import b64decode
root=releases.ROOT=base/'build/release077'
with TemporaryDirectory() as tmp:
    cache=Path(tmp)
    for platform in releases.PLATFORMS:
        row,_=releases.load(platform,'0.7.7')
        for abi,meta in [('universal',row),*row.get('variants',{}).items()]:
            file=root/('windows.zip' if platform=='windows' else abi+'.apk')
            plan=d.plan(file,meta,cache)
            restored=bytearray()
            for item in plan['chunks']:
                encrypted=(cache/('qy.'+item['id']+'.bin')).read_bytes()
                assert d.sha(encrypted)==item['id']
                dec=Cipher(algorithms.AES(b64decode(plan['key'])),modes.CBC(b64decode(item['iv']))).decryptor()
                unpad=padding.PKCS7(128).unpadder()
                data=unpad.update(dec.update(encrypted)+dec.finalize())+unpad.finalize()
                assert d.sha(data)==item['hash'] and len(restored)==item['off'] and len(data)==item['n']
                restored.extend(data)
            assert d.sha(restored)==meta['sha256']
            print('PASS',platform,abi,len(plan['chunks']),'blocks',sum(p['n'] for p in plan['chunks'] if not p['source']),'non-core bytes')
            if platform=='windows':(cache/'plan.json').write_text(json.dumps(plan))
            if platform=='android' and abi=='arm64-v8a':
                (cache/'web.json').write_text(json.dumps(dict(plan,abi=abi,version='0.7.7',platform='android',ticket='x'*43,filename='arm64-v8a.apk')))
    win=base/'windows'
    exe=cache/'TransferCheck.exe'
    subprocess.run([Path(os.environ['SystemRoot'])/'Microsoft.NET/Framework64/v4.0.30319/csc.exe','/nologo','/r:System.Web.Extensions.dll','/r:System.IO.Compression.dll','/r:System.Windows.Forms.dll','/r:System.Net.Http.dll','/out:'+str(exe),win/'Release.cs',win/'Transfer.cs',qa/'TransferCheck.cs'],check=True)
    subprocess.run([exe,root/'windows-0.7.7.json',base/'build/Windows-x64/mihomo.exe'],check=True,cwd=tmp)
    if len(sys.argv)>1:subprocess.run([sys.argv[1],qa/'check-delivery.cjs',tmp],check=True)
