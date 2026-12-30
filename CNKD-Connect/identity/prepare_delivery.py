"""Prepare immutable ciphertext only. Store the authenticated plan outside the web root."""
import hashlib, os, json, base64, struct, zipfile, sys
from pathlib import Path
from cryptography.hazmat.primitives import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
import server, releases
sha=lambda data:hashlib.sha256(data).hexdigest()
b64=lambda data:base64.b64encode(data).decode()
LIMIT=2*1024*1024

def plan(file,meta,cache):
    raw=file.read_bytes()
    if len(raw)!=meta['size'] or sha(raw)!=meta['sha256']:raise ValueError('artifact mismatch')
    key=os.urandom(32)
    chunks=[]
    def push(start,end,source=''):
        for off in range(start,end,LIMIT):
            data=raw[off:min(off+LIMIT,end)]
            iv=os.urandom(16)
            pad=padding.PKCS7(128).padder()
            enc=Cipher(algorithms.AES(key),modes.CBC(iv)).encryptor()
            encrypted=enc.update(pad.update(data)+pad.finalize())+enc.finalize()
            name=sha(encrypted)
            target=cache/('qy.'+name+'.bin')
            with target.open('xb') as f:f.write(encrypted)
            target.chmod(0o644)
            chunks.append(dict(off=off,n=len(data),id=name,iv=b64(iv),hash=sha(data),source=source,at=off-start))
    pos=0
    with zipfile.ZipFile(file) as z:
        for item in sorted(z.infolist(),key=lambda i:i.header_offset):
            name=item.filename
            if name.endswith('/mihomo.exe'):source='core'
            elif name.endswith('/libgojni.so') and name.startswith('lib/'):source=name
            else:continue
            off=item.header_offset+30+sum(struct.unpack_from('<HH',raw,item.header_offset+26))
            push(pos,off)
            pos=off+item.compress_size
            push(off,pos,source)
    push(pos,len(raw))
    return dict(size=len(raw),sha256=sha(raw),key=b64(key),chunks=chunks)

def stage(platform,version,artifacts,cache):
    import grp
    row,_=releases.load(platform,version)
    cache.mkdir(mode=0o755,exist_ok=True)
    for abi,meta in [('universal',row),*row.get('variants',{}).items()]:
        dest=releases.ROOT/(meta['sha256']+'.plan')
        if dest.exists():
            doc=json.loads(dest.read_text())
            if all(sha((cache/('qy.'+c['id']+'.bin')).read_bytes())==c['id'] for c in doc['chunks']):continue
            raise ValueError('cache incomplete')
        file=artifacts/(abi+'.apk' if platform=='android' else 'windows.zip')
        doc=plan(file,meta,cache)
        tmp=dest.with_suffix('.tmp')
        with tmp.open('x') as f:json.dump(doc,f,separators=(',',':'))
        os.chown(tmp,0,grp.getgrnam('www-data').gr_gid)
        tmp.chmod(0o640)
        tmp.replace(dest)
        print(platform,abi,len(doc['chunks']),'blocks',sum(i['n'] for i in doc['chunks'] if not i['source']),'non-core bytes')
if __name__=='__main__':
    stage(sys.argv[1],sys.argv[2],Path(sys.argv[3]),Path(sys.argv[4]))

