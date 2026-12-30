"""Enroll a metered site offline before enabling route selection. Run as cnkd-connect on the control host."""
from contextlib import closing
import ipaddress, re, sys, os
sys.path.insert(0, '/opt/cnkd-connect/current')
import server as s, fleet, portal

def enroll(db,name,region,capacity,host,token):
    ip=ipaddress.IPv4Address(host)
    if not ip.is_global or region not in ('HK','KR','US','TW','SG','DE','FR','AU','JP','NL','GB','CA'):
        raise ValueError('Invalid host or region')
    if not re.fullmatch(r'[\w -]{1,32}',name) or not 1<=capacity<=100000:
        raise ValueError('Invalid display settings')
    if not re.fullmatch(r'[A-Za-z0-9_-]{43}',token):raise ValueError('Invalid site token')
    with db:
        db.execute('BEGIN IMMEDIATE')
        if db.execute("SELECT 1 FROM edge WHERE host=? OR auth=?",(str(ip),s.key(token))).fetchone():
            raise ValueError('Site already registered')
        idx=db.execute("""INSERT INTO nodes(name,region,capacity,status,visible,version)
                      VALUES(?,?,?,'maintenance',0,1)""",(name,region,capacity)).lastrowid
        db.execute("INSERT INTO edge(id,host,port,master,auth) VALUES(?,?,28443,?,?)",
                   (idx,str(ip),portal.seal(fleet.secret()),s.key(token)))
        portal.audit(db,'system','接入自动计量节点',note=f'#{idx} · {name} · {capacity} Mbps · 待验收')
    return idx

def enable(db,idx,host):
    with db:
        db.execute('BEGIN IMMEDIATE')
        row=db.execute("""SELECT n.*,e.seen,e.health,e.applied FROM nodes n JOIN edge e USING(id)
         WHERE n.id=? AND e.host=? AND n.status='maintenance' AND n.visible=0 AND n.version=1""",(idx,host)).fetchone()
        if not row or not row['seen'] or row['seen']<s.now()-18 or row['health']!='idle' or row['applied']!=0 or not row['last_reading']:
            raise ValueError('Expected an unused healthy site with a current sample')
        db.execute("UPDATE nodes SET status='normal',visible=1,version=version+1 WHERE id=?",(idx,))
        portal.audit(db,'system','启用自动计量节点',note=f"#{idx} · {row['name']} · {row['capacity']} Mbps · 会员可见")
        if not any(x['id']==idx for x in s.routes(db)):raise ValueError('Missing route')

if __name__=='__main__':
    with closing(s.db()) as db:
        if len(sys.argv)==6 and sys.argv[1]=='create':
            if sys.stdin.isatty():raise ValueError('Pipe a freshly generated token from an authenticated deployment session')
            print(enroll(db,sys.argv[2],sys.argv[3],int(sys.argv[4]),sys.argv[5],sys.stdin.readline().strip()))
        elif len(sys.argv)==4 and sys.argv[1]=='enable':
            enable(db,int(sys.argv[2]),sys.argv[3]);print('Enabled')
        else:raise SystemExit('create name ISO2 Mbps IPv4 | enable id IPv4')
