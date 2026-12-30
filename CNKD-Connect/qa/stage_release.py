"""Install an already signed artifact. Run as root on the Hong Kong application host."""
import hashlib,os,sys,tempfile,grp,re,shutil
from pathlib import Path
from contextlib import ExitStack
sys.path.insert(0,'/opt/cnkd-connect/current')
import server
from releases import PLATFORMS,PATTERN
import releases as rel

def stage(manifest,artifact,check_only=False):
    channel,version=manifest.stem.split('-',1)
    if channel not in PLATFORMS or not re.fullmatch(PATTERN,version) or manifest.suffix!='.json':
        raise ValueError('Expected platform-version.json')
    catalog=rel.ROOT
    private=Path('/var/www/cnkd-vpn/private-build')
    suffix='Android.apk' if channel=='android' else 'Windows-x64.zip'
    target=private/('CNKD-Qingyang-'+version+'-'+suffix)
    with ExitStack() as ctx:
        # Store a private copy of both inputs before validation to avoid a change mid-check.
        hold=Path(ctx.enter_context(tempfile.TemporaryDirectory(dir=catalog)))
        vault=Path(ctx.enter_context(tempfile.TemporaryDirectory(dir=private)))
        meta=hold/manifest.name
        if manifest.stat().st_size>8192 or artifact.stat().st_size>209715200:raise ValueError('Too large')
        shutil.copyfile(manifest,meta)
        rel.ROOT=hold
        try: row,_=rel.load(channel,version)
        finally:rel.ROOT=catalog
        tmp=vault/'package'
        shutil.copyfile(artifact,tmp)
        with tmp.open('rb') as f:
            if tmp.stat().st_size!=row['size'] or hashlib.file_digest(f,'sha256').hexdigest()!=row['sha256']:
                raise ValueError('Release hash mismatch')
        if not check_only:
            os.chown(tmp,0,grp.getgrnam('www-data').gr_gid)
            tmp.chmod(0o640);meta.chmod(0o644)
            os.link(tmp,target)
            try:os.link(meta,catalog/meta.name)
            except Exception:
                if target.samefile(tmp):target.unlink()
                raise
        print('Verified' if check_only else 'Staged for portal publication',channel,version,row['sha256'])
if __name__=='__main__':
    if len(sys.argv) not in (3,4) or (len(sys.argv)==4 and sys.argv[3]!='--check'):
        raise SystemExit("stage_release.py platform-version.json package [--check]")
    stage(Path(sys.argv[1]),Path(sys.argv[2]),len(sys.argv)==4)

