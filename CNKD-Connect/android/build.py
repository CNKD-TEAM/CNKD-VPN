"""Build an internal Android package from pinned SDK 35 tools and the official library."""
from pathlib import Path
import hashlib, zipfile, os, subprocess, sys, tempfile
src=Path(__file__).resolve().parent
sdk=Path(sys.argv[1]).resolve()
os.environ['JAVA_TOOL_OPTIONS']='-Xmx300m -XX:ActiveProcessorCount=1'
tools=sdk/'android-15'
platform=sdk/'android-35/android.jar'
core=sdk/'libv2ray/classes.jar'
assert hashlib.sha256((sdk/'libv2ray.aar').read_bytes()).hexdigest()=='6dd2e2a0d7a07713790b96109020667594db920153c5a0e924a7dbfa166330e0'
def run(*args):
    subprocess.run([str(a) for a in args],check=True)
outdir=Path(sys.argv[2]).resolve()
outdir.mkdir(mode=0o700,exist_ok=False)
abis=('arm64-v8a','armeabi-v7a','x86_64','x86')
with tempfile.TemporaryDirectory(dir=sdk) as d:
    tmp=Path(d)
    classes=tmp/'classes'
    classes.mkdir()
    run('javac','-encoding','UTF-8','--release','8','-cp',str(platform)+os.pathsep+str(core),'-d',classes,*src.glob('*.java'))
    run(tools/'d8','--release','--min-api','29','--lib',platform,'--output',tmp,*classes.rglob('*.class'),core)
    for abi in ('universal',)+abis:
        out=outdir/(abi+'.apk')
        apk=tmp/'unsigned.apk'
        run(tools/'aapt','package','-f','-M',src/'AndroidManifest.xml','-I',platform,'-S',src/'res','-F',apk)
        with zipfile.ZipFile(apk,'a',compression=zipfile.ZIP_DEFLATED,strict_timestamps=False) as z:
            z.write(tmp/'classes.dex','classes.dex')
            for lib in sorted((sdk/'libv2ray/jni').glob('*/libgojni.so')):
                if abi!='universal' and lib.parent.name!=abi:continue
                z.write(lib,'lib/'+lib.parent.name+'/libgojni.so')
            for license in ('AndroidLibXrayLite-LICENSE.txt','Xray-core-LICENSE.txt'):
                z.write(sdk/license,'assets/'+license)
            for name in ('NOTICE.txt','cn-ipv4.txt','apps.txt'):
                z.write(src/name,'assets/'+name)
        aligned=tmp/'aligned.apk'
        run(tools/'zipalign','-P','16','-f','4',apk,aligned)
        run(tools/'apksigner','sign','--ks',sdk/'private/qy-internal.p12','--ks-pass','file:'+str(sdk/'private/password'),'--out',out,aligned)
        run(tools/'apksigner','verify','--verbose','--print-certs',out)
        run(tools/'zipalign','-c','-P','16','4',out)
        with zipfile.ZipFile(out) as z:
            assert len([n for n in z.namelist() if n.endswith('.so')])==(4 if abi=="universal" else 1)
            assert z.testzip() is None
        print(abi,hashlib.sha256(out.read_bytes()).hexdigest(),out.stat().st_size)

