"""Stage release files outside the web root. Only download data. Never execute it."""
import hashlib, io, json, os, pathlib, posixpath, re, shutil, sys, tarfile, urllib.request
from pathlib import Path

if sys.flags.optimize:
    raise RuntimeError("Assertions required")
base = Path(__file__).resolve().parent
pins = json.loads((base/'pinned-sources.json').read_text())
assets = json.loads((base/'releases.json' if (base/'releases.json').exists() else base.parent/'src/releases.json').read_text())
target = Path(sys.argv[1]).resolve()
target.mkdir(exist_ok=True, parents=True)
assert shutil.disk_usage(target).free > 3*1024**3
version = '0.9.7'
repo = 'https://github.com/concord-net/FlClash/releases/download/v'+version+'/'
src = 'FlClash-0.9.7-source.tar.gz'
assert len(pins)==3 and len(assets)==7
def digest(file):
    with open(file, 'rb') as stream:
        return hashlib.file_digest(stream,'sha256').hexdigest()

def fetch(url, name, cap):
    with urllib.request.urlopen(url,timeout=70) as res, open(name,'wb') as out:
        assert res.status==200 and res.url.startswith('https://')
        while b:=res.read(262144):
            assert out.tell()+len(b)<=cap
            out.write(b)

def bundle():
    outer = 'FlClash-'+version
    seen=set()
    with tarfile.open(target/(src+'.partial'),'w:gz',compresslevel=3) as archive:
        for spec in pins:
            project,commit,folder = spec['repo'],spec['sha'],spec['path']
            assert (project,folder) in {('concord-net/FlClash',''),('concord-net/concord','concord'),('chen08209/prism_ui','plugins/prism_ui')}
            assert re.fullmatch('[a-f0-9]{40}',commit)
            raw = target/('repo-'+project.split('/')[1]+'.partial')
            fetch('https://codeload.github.com/'+project+'/tar.gz/'+commit,raw,90*1024*1024)
            index=[]
            with tarfile.open(raw,'r:gz') as items:
                for entry in items:
                    if entry.isdir(): continue
                    assert entry.isfile() or entry.issym()
                    name=entry.name.split('/',1)[1]
                    assert name and not name.startswith('/') and '..' not in name.split('/') and '\\' not in name
                    full=posixpath.join(outer,folder,name)
                    assert full not in seen
                    seen.add(full)
                    if entry.issym():
                        assert not entry.linkname.startswith('/') and posixpath.normpath(posixpath.join(posixpath.dirname(full),entry.linkname)).startswith(outer+'/')
                        content=entry.linkname.encode()
                        mode='120000'
                    else:
                        assert entry.size<64*1024**2
                        content=items.extractfile(entry).read()
                        mode='100755' if entry.mode&0o111 else '100644'
                    git_id=hashlib.sha1(('blob '+str(len(content))+'\0').encode()+content).hexdigest()
                    index.append(' '.join([mode,git_id,name]))
                    member=tarfile.TarInfo(full)
                    member.mtime=entry.mtime
                    if entry.issym():
                        member.type=tarfile.SYMTYPE
                        member.linkname=entry.linkname
                        archive.addfile(member)
                    else:
                        member.size=len(content)
                        member.mode=0o755 if mode=='100755' else 0o644
                        archive.addfile(member,io.BytesIO(content))
                    if name=='LICENSE' and not folder:
                        (target/'LICENSE.txt').write_bytes(content)
            print(project,len(index),'files',flush=True)
            assert len(index)==spec['files']
            assert hashlib.sha256('\n'.join(sorted(index)).encode()).hexdigest()==spec['contentIndex'],project
            raw.unlink()
    os.replace(target/(src+'.partial'),target/src)
    print('source verified',digest(target/src),flush=True)
bundle()
base_sums='FlClash-0.9.7-SHA256SUMS'
fetch(repo+base_sums,target/'upstream.txt',30000)
sums=(target/'upstream.txt').read_text().splitlines()
for f in assets:
    name=f['name']
    assert re.fullmatch('FlClash-0[.]9[.]7-(windows|android)-[a-z0-9-]+[.](exe|zip|apk)',name)
    assert f['url']==repo+name
    assert [f['sha'],name] in [s.split() for s in sums]
    dest=target/name
    if not dest.exists():
        tmp=target/(name+'.partial')
        fetch(f['url'],tmp,f['bytes'])
        assert tmp.stat().st_size==f['bytes'] and digest(tmp)==f['sha']
        os.replace(tmp,dest)
    assert dest.stat().st_size==f['bytes'] and digest(dest)==f['sha']
    print(name,'OK',flush=True)
files=[f['name'] for f in assets]+[src,'LICENSE.txt','upstream.txt']
assert {p.name for p in target.iterdir()}-{'SHA256SUMS.txt'}==set(files)
(target/'SHA256SUMS.txt').write_text(''.join(digest(target/f)+'  '+f+'\n' for f in files))
print('Complete. Staging only.')
