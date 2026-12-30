"""Move signed packages between the build machines without re-uploading unchanged cores."""
from pathlib import Path
import hashlib,zipfile,sys,struct,json,base64
def spans(p):
    data=p.read_bytes()
    with zipfile.ZipFile(p) as z:
        for entry in z.infolist():
            if entry.filename.endswith(('/libgojni.so','/mihomo.exe')):
                i=entry.header_offset
                start=i+30+sum(struct.unpack_from('<HH',data,i+26))
                yield start,data[start:start+entry.compress_size]
sha=lambda x:hashlib.sha256(x).hexdigest()
def make(old,new,dest):
    pool={sha(b):b for i,b in spans(old)}
    data=new.read_bytes();segments=[];pos=0
    for i,b in spans(new):
        if sha(b) not in pool:raise ValueError('core changed')
        segments.extend([base64.b64encode(data[pos:i]).decode(),sha(b)])
        pos=i+len(b)
    segments.append(base64.b64encode(data[pos:]).decode())
    dest.write_text(json.dumps([sha(data),segments]))
    print(dest.name,dest.stat().st_size)
def restore(old,patch,dest):
    digest,segments=json.loads(patch.read_text())
    pool={sha(b):b for i,b in spans(old)}
    data=b''.join(pool[b] if i%2 else base64.b64decode(b) for i,b in enumerate(segments))
    if sha(data)!=digest:raise ValueError('hash mismatch')
    with dest.open('xb') as f:f.write(data)
    print(dest.name,digest)
if __name__=='__main__':(make if sys.argv[1]=='pack' else restore)(*map(Path,sys.argv[2:]))

