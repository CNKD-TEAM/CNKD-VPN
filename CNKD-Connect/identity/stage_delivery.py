"""Run as root with the folder containing signed manifests, windows.zip and the APK set.
The existing stage_release.py installs full packages. This command never publishes a channel.
"""
from pathlib import Path
import os,sys,re,tempfile,shutil,subprocess,hashlib
import server,releases as r,prepare_delivery as delivery,warm_delivery
ROOT=Path('/opt/cnkd-connect')
WEB=Path('/var/www/cnkd-vpn')

def stage(folder,version,prepared=False):
    if not re.fullmatch(r.PATTERN,version) or os.geteuid()!=0:raise ValueError('version or user')
    dest=r.ROOT
    cache=WEB/'delivery'
    assets=WEB/'current/assets'
    files=[('windows',folder/'windows.zip'),('android',folder/'universal.apk')]
    with tempfile.TemporaryDirectory(dir=dest) as tmp:
        temp=Path(tmp)
        r.ROOT=temp
        helper=[sys.executable,'-B',str(ROOT/'stage_release.py')]
        plans=[]
        for platform,file in files:
            manifest=platform+'-'+version+'.json'
            shutil.copyfile(folder/manifest,temp/manifest)
            subprocess.run(helper+[str(temp/manifest),str(file),'--check'],check=True)
            row=r.load(platform,version)[0]
            for abi,meta in [('universal',row),*row.get('variants',{}).items()]:
                name=meta['sha256']+'.plan'
                plans.append(name)
                if prepared:
                    import grp
                    src=folder/name
                    shutil.copyfile(src,temp/name)
                    (temp/name).chmod(0o640)
                    os.chown(temp/name,0,grp.getgrnam('www-data').gr_gid)
            delivery.stage(platform,version,folder,cache)
        for name in plans:
            doc=delivery.json.loads((temp/name).read_bytes())
            digest=hashlib.sha256()
            for b in doc['chunks']:
                f=cache/('qy.'+b['id']+'.bin')
                if not re.fullmatch(r'qy\.[a-f0-9]{64}\.bin',f.name):raise ValueError('asset')
                encrypted=f.read_bytes()
                if delivery.sha(encrypted)!=b['id']:raise ValueError('block mismatch')
                raw=delivery.base64.b64decode
                ctx=delivery.Cipher(delivery.algorithms.AES(raw(doc['key'])),delivery.modes.CBC(raw(b['iv']))).decryptor()
                pad=delivery.padding.PKCS7(128).unpadder()
                data=pad.update(ctx.update(encrypted)+ctx.finalize())+pad.finalize()
                if delivery.sha(data)!=b['hash']:raise ValueError('piece mismatch')
                digest.update(data)
                if not (assets/f.name).exists():os.link(f,assets/f.name)
                elif not f.samefile(assets/f.name):raise ValueError('unexpected asset')
            if digest.hexdigest()+'.plan'!=name:raise ValueError('package mismatch')
        warm_delivery.warm(temp)
        for name in plans:
            if (dest/name).exists():raise FileExistsError(name)
        for platform,file in files:
            if (dest/(platform+'-'+version+'.json')).exists():raise FileExistsError(platform)
        for name in plans:os.link(temp/name,dest/name)
        r.ROOT=dest
        for platform,file in files:
            subprocess.run(helper+[str(temp/(platform+'-'+version+'.json')),str(file)],check=True)
if __name__=='__main__':
    stage(Path(sys.argv[1]).resolve(),sys.argv[2],sys.argv[3:]==['--prepared'])
