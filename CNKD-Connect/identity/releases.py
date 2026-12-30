"""Signed, platform-specific release channels. No URLs or executable uploads via the portal."""
import json,base64,re
from pathlib import Path
from cryptography.hazmat.primitives.asymmetric import rsa,padding
from cryptography.hazmat.primitives import hashes
from cryptography.exceptions import InvalidSignature
import server as s
import portal as p

ROOT=Path('/opt/cnkd-connect/updates')
DEFAULT='0.7.0'
PLATFORMS=('android','windows')
PATTERN=r'(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){2}'
MODULUS='rGfrf6izRnlWl1x3OnvTOXNwqXPQRYvwvGrWOqIieKLHfvDwjhBGyDrmumwRiMj67PtlsH4qxeMuAhpdW1HxQ+UJQI0vLTeCXbEXMCwSEMJpnkONAEZ7oSFG5+E4bwsf0TExaZSiF0UHXFcZw1pASSBrfhXMZ8gFDv/j5uXnQwJdn5MMZ2Fvd4sEYWCxmeIdSDOs2NDso6iXn2PIo/w/xgswqeQpY0QGAMy5uWSm5x1WPtI6EHpCP38WsuGT5xvbIFiEY3hb+LBx6ZA4Pgb4B0LPTSa+xucK3WfmTEypQSTW7kqeMxT1jfWtbMHbkhFuezadrNFZvr+JNyrvAk4IOov1jZM2L/rk53stSj5tbisB0sb6N1Lq2hlY9qR0dCdt097EvzeH+JdkUjcqyG3Dp1zFIdz1nNmVS6BVRsSm9X59nHIy+JNR3UFoQ1bt8fU+s6ejaoEk+O7vLPJwj2VxhNa4Z3lsWvsPsckz6ElsWuVcKio41DiRIZS2PLh6+MKB'
SCHEMA="""CREATE TABLE IF NOT EXISTS release_channels (
 platform TEXT PRIMARY KEY, version TEXT NOT NULL, paused INTEGER NOT NULL, revision INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS transfer_totals (
 platform TEXT, version TEXT, surface TEXT, ok INTEGER, failed INTEGER, network INTEGER, millis INTEGER, saved INTEGER,
 PRIMARY KEY(platform,version,surface));
CREATE TABLE IF NOT EXISTS transfer_receipts (
 ticket TEXT PRIMARY KEY, expires INTEGER NOT NULL);"""
ABIS=('arm64-v8a','armeabi-v7a','x86_64','x86')

def load(platform,version):
    s.demand(platform in PLATFORMS and isinstance(version,str) and re.fullmatch(PATTERN,version),400,'bad_release')
    try:
        raw=(ROOT/(platform+'-'+version+'.json')).read_bytes()
        s.demand(0<len(raw)<8192,503,'bad_release')
        env=json.loads(raw)
        payload=base64.b64decode(env['payload'],validate=True)
        pub=rsa.RSAPublicNumbers(65537,int.from_bytes(base64.b64decode(MODULUS),'big')).public_key()
        pub.verify(base64.b64decode(env['signature'],validate=True),payload,padding.PKCS1v15(),hashes.SHA256())
        row=json.loads(payload)
        s.demand(row['platform']==platform and row['version']==version and re.fullmatch('[0-9a-f]{64}',row['sha256'])
            and 1024<=row['size']<=209715200 and 0<len(row['notes'])<=360,503,'bad_release')
        if 'variants' in row:
            s.demand(platform=='android' and isinstance(row['variants'],dict) and set(row['variants'])==set(ABIS),503,'bad_release')
            for item in row['variants'].values():
                s.demand(1024<=item['size']<=row['size'] and re.fullmatch('[0-9a-f]{64}',item['sha256']),503,'bad_release')
        return row,dict(payload=env['payload'],signature=env['signature'],version=version)
    except (AssertionError,OSError,ValueError,KeyError,TypeError,InvalidSignature):raise s.Reject(503,'bad_release') from None

def channel(c,platform):
    s.demand(platform in PLATFORMS,404,'not_found')
    row=c.execute("SELECT version,paused,revision FROM release_channels WHERE platform=?",(platform,)).fetchone()
    return dict(row) if row else dict(version=DEFAULT,paused=0,revision=0)

def manifest(c,platform):
    ch=channel(c,platform)
    if ch['paused']:return dict(paused=True)
    return load(platform,ch['version'])[1]

def details(c):
    rows=[]
    for platform in PLATFORMS:
        ch=channel(c,platform)
        versions=[]
        for path in ROOT.glob(platform+'-*.json'):
            try:versions.append(load(platform,path.stem.split('-',1)[1])[0])
            except s.Reject:continue
        versions.sort(key=lambda v:tuple(map(int,v['version'].split('.'))),reverse=True)
        stats=[dict(v) for v in c.execute('SELECT surface,ok,failed,network,millis,saved FROM transfer_totals WHERE platform=? AND version=?',(platform,ch['version']))]
        rows.append(dict(platform=platform,**ch,packages=versions,transfers=stats))
    return rows

def change(c,actor,data):
    platform=p.field(data,'platform',12)
    current=channel(c,platform)
    s.demand(p.number(data,'revision',0,2**31)==current['revision'],409,'stale')
    version=p.field(data,'release',16)
    pause=p.number(data,'pause',0,1)
    s.demand(tuple(map(int,version.split('.')))>=tuple(map(int,current['version'].split('.'))) if re.fullmatch(PATTERN,version) else False,400,'bad_release')
    if pause:s.demand(current['version']==version,409,'stale')
    else:load(platform,version)
    c.execute("INSERT OR REPLACE INTO release_channels VALUES(?,?,?,?)",(platform,version,pause,current['revision']+1))
    p.audit(c,actor,'暂停客户端推送' if pause else '发布客户端',note=platform+' · '+version)

def build(c,platform,session,query):
    ch=channel(c,platform)
    s.demand(not ch['paused'],409,'release_paused')
    if session.get('desktop'):
        s.demand(session.get('device',{}).get('platform','').lower()==platform,403,'brand_only')
        s.demand(query=='version='+ch['version'],409,'stale')
    elif query:s.demand(query=='version='+ch['version'],409,'stale')
    load(platform,ch['version'])
    return 'CNKD-Qingyang-'+ch['version']+('-Android.apk' if platform=='android' else '-Windows-x64.zip')

def variant(row,abi):
    if abi=='universal':return row
    s.demand(abi in ABIS and abi in row.get('variants',{}),400,'bad_abi')
    return row['variants'][abi]

def transfer(c,platform,session,query,sid):
    from urllib.parse import parse_qs
    parts=parse_qs(query,keep_blank_values=True)
    s.demand(set(parts)<=set(('version','abi')) and all(len(x)==1 for x in parts.values()))
    version=parts.get('version',[''])[0]
    abi=parts.get('abi',['universal'])[0]
    filename=build(c,platform,session,'version='+version if version else '')
    row=load(platform,channel(c,platform)['version'])[0]
    meta=variant(row,abi)
    try:
        plan=json.loads((ROOT/(meta['sha256']+'.plan')).read_bytes())
        s.demand(plan['sha256']==meta['sha256'] and plan['size']==meta['size'],503,'bad_release')
    except (ValueError,KeyError,OSError):raise s.Reject(503,'no_plan') from None
    ticket=s.random()
    c.execute('DELETE FROM transfer_receipts WHERE expires<=?',(s.now(),))
    c.execute('INSERT INTO transfer_receipts VALUES(?,?)',(s.key(sid+ticket+meta['sha256']),s.now()+3600))
    return dict(plan,version=row['version'],platform=platform,abi=abi,filename=filename if abi=='universal' else filename[:-4]+'-'+abi+'.apk',ticket=ticket)

def report(c,session,sid,data):
    plat=data.get('platform')
    s.demand(plat in PLATFORMS)
    version=channel(c,plat)['version']
    s.demand(version==data.get('version'),409,'stale')
    row=load(plat,version)[0]
    meta=variant(row,data.get('abi'))
    ok=data.get('ok')
    received,ms=data.get('network'),data.get('ms')
    s.demand(type(ok)==bool and type(received)==int and 0<=received<=meta['size']*3 and type(ms)==int and 1<=ms<=3600000)
    ticket=data.get('ticket')
    s.demand(isinstance(ticket,str) and len(ticket)==43)
    s.demand(c.execute('DELETE FROM transfer_receipts WHERE ticket=? AND expires>?',(s.key(sid+ticket+meta['sha256']),s.now())).rowcount==1,409,'stale')
    surface='native' if session.get('desktop') else 'web'
    c.execute("""INSERT INTO transfer_totals VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(platform,version,surface) DO UPDATE SET ok=ok+excluded.ok,failed=failed+excluded.failed,
      network=network+excluded.network,millis=millis+excluded.millis,saved=saved+excluded.saved""",
      (plat,version,surface,int(ok),int(not ok),received if ok else 0,ms if ok and received else 0,max(0,row['size']-received) if ok else 0))

