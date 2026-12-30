"""Managed transfer accounting. Values on the wire and in SQLite are bytes."""
import base64, json, secrets, re
from contextlib import closing
import server as s
import portal as p
import devices

SCHEMA="""
CREATE TABLE IF NOT EXISTS day_budget (
 subject TEXT NOT NULL, day INTEGER NOT NULL, reserved INTEGER NOT NULL, PRIMARY KEY(subject,day));
CREATE TABLE IF NOT EXISTS unbounded (
 subject TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS edge (
 id INTEGER PRIMARY KEY,host TEXT NOT NULL,port INTEGER NOT NULL,master TEXT NOT NULL,
 auth TEXT NOT NULL, seen INTEGER, applied INTEGER, health TEXT, last_seq INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS circuit (
 key_id TEXT PRIMARY KEY, subject TEXT NOT NULL, node INTEGER NOT NULL, psk TEXT NOT NULL,
 created INTEGER NOT NULL, retired INTEGER, cycle TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS circuit_owner ON circuit(subject,node);
CREATE TABLE IF NOT EXISTS meters (
 subject TEXT PRIMARY KEY, cycle TEXT NOT NULL, up INTEGER NOT NULL, down INTEGER NOT NULL, sampled INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS per_edge (
 cycle TEXT NOT NULL,node INTEGER NOT NULL,up INTEGER NOT NULL,down INTEGER NOT NULL,
 PRIMARY KEY(cycle,node));
CREATE TABLE IF NOT EXISTS traffic_daily (
 subject TEXT NOT NULL, day INTEGER NOT NULL, cycle TEXT NOT NULL, up INTEGER NOT NULL, down INTEGER NOT NULL,
 PRIMARY KEY(subject,day,cycle));
CREATE TABLE IF NOT EXISTS edge_live (
 node INTEGER PRIMARY KEY, up INTEGER NOT NULL, down INTEGER NOT NULL, users INTEGER NOT NULL, interval INTEGER NOT NULL);
"""
CIPHER='2022-blake3-aes-128-gcm'
FOREVER=253402214400
DAILY=50*10**9
def day_at(ts):return (ts+28800)//86400*86400-28800
def perpetual(c,sub):
    return bool(c.execute("SELECT 1 FROM unbounded WHERE subject=?",(sub,)).fetchone())
def setup_plan(c):
    row=c.execute('SELECT id FROM plans WHERE days=0').fetchone()
    if row:return row['id']
    pid=c.execute("INSERT INTO plans(name,cents,days,quota,published,version) VALUES(?,0,0,50,1,1)",("青阳 · 长期全节点",)).lastrowid
    c.execute('INSERT INTO plan_display VALUES(?,?,?,?)',(pid,'不限时长和累计总量，每日双向合计 50 GB，北京时间零点恢复。','全节点',0))
    p.audit(c,'system','新增长期套餐',note='全节点 · 每日 50 GB · 管理员开通')
    return pid
def reset(c,ts):
    devices.retire(c,"deadline<=?",(ts,))
    day=day_at(ts)
    due=c.execute("""SELECT t.subject,t.cycle FROM meters t JOIN unbounded u ON t.subject=u.subject
                     WHERE t.sampled<?""",(day,)).fetchall()
    for row in due:
        sub=row['subject']
        c.execute("UPDATE meters SET up=0,down=0,sampled=? WHERE subject=?",(day,sub))
        c.execute("UPDATE controls SET upload=0,download=0,sampled=? WHERE subject=?",(day,sub))
        c.execute("DELETE FROM per_edge WHERE cycle=?",(row['cycle'],))
    if due:c.execute("DELETE FROM day_budget WHERE day<?",(day-86400,))
def grant_bytes(data,token):
    node=p.number(data,"id",1,100000)
    k=p.field(data,"key",24)
    need=p.number(data,"need",1,16000000)
    with closing(s.db()) as c,c:
        c.execute("BEGIN IMMEDIATE")
        ts=s.now();day=day_at(ts)
        e=c.execute("SELECT auth,status FROM edge JOIN nodes USING(id) WHERE id=?",(node,)).fetchone()
        s.demand(e and secrets.compare_digest(e["auth"],s.key(token)),403,"forbidden")
        row=c.execute("""SELECT k.subject FROM circuit k JOIN device_leases l ON l.key_id=k.key_id JOIN unbounded u ON u.subject=k.subject
            JOIN membership m ON m.subject=u.subject JOIN controls b ON b.subject=m.subject
            WHERE k.key_id=? AND k.node=? AND k.retired IS NULL AND b.suspended=0
            AND m.expires>? AND l.deadline>? AND m.source<>''""",(k,node,ts,ts)).fetchone()
        s.demand(row and e['status']=='normal',403,'inactive')
        sub=row['subject']
        c.execute("INSERT OR IGNORE INTO day_budget VALUES(?,?,0)",(sub,day))
        used=c.execute("SELECT reserved FROM day_budget WHERE subject=? AND day=?",(sub,day)).fetchone()[0]
        # Grants are charged before delivery. A lost response cannot duplicate an allocation.
        left=DAILY-used
        amount=min(left,16000000 if left>64000000 else max(need,256000)) if left>=need else 0
        if amount:
            c.execute("UPDATE day_budget SET reserved=reserved+? WHERE subject=? AND day=?",(amount,sub,day))
        return dict(bytes=amount,until=day+86400)
def secret():return base64.b64encode(secrets.token_bytes(16)).decode()
def enroll(c,region,host,token,port=28443):
    assert region in ('HK','KR') and len(token)>=40
    name={'HK':'香港 01','KR':'首尔 01'}[region]
    num=c.execute("INSERT INTO nodes(name,region,capacity,status,visible,version) VALUES(?,?,20,'normal',1,1)",(name,region)).lastrowid
    c.execute("INSERT INTO edge(id,host,port,master,auth) VALUES(?,?,?,?,?)",(num,host,port,p.seal(secret()),s.key(token)))
    p.audit(c,'system','接入自动计量节点',note=name+' · 20 Mbps')
    return num
def managed(c,sub):
    return c.execute("SELECT 1 FROM managed_access WHERE subject=?",(sub,)).fetchone() is not None
def retire(c,sub):
    devices.retire(c,"subject=?",(sub,))
    c.execute("DELETE FROM managed_access WHERE subject=?",(sub,))
    c.execute("UPDATE circuit SET retired=?,psk='' WHERE subject=? AND retired IS NULL",(s.now(),sub))
def issue(c,sub,renew=False):
    edges=c.execute("SELECT n.name,n.region,e.* FROM edge e JOIN nodes n ON e.id=n.id ORDER BY e.id").fetchall()
    s.demand(edges,409,"no_edges")
    ctrl=p.control(c,sub)
    retire(c,sub)
    if renew:c.execute('DELETE FROM meters WHERE subject=?',(sub,))
    c.execute("INSERT OR IGNORE INTO meters VALUES(?,?,?,?,?)",(sub,secrets.token_hex(12),int((ctrl['upload'] or 0)*10**6),int((ctrl['download'] or 0)*10**6),s.now()))
    meter=balance(c,sub)
    cycle=meter['cycle']
    c.execute("UPDATE controls SET upload=?,download=?,sampled=? WHERE subject=?",(meter['up']/1e6,meter['down']/1e6,meter['sampled'],sub))
    c.execute("INSERT INTO managed_access VALUES(?)",(sub,))
    c.execute("DELETE FROM hosted WHERE subject=?",(sub,))
    c.execute("UPDATE membership SET source='device-v6',revision=revision+1 WHERE subject=?",(sub,))
    p.audit(c,'system','启用设备授权',sub,'按连接签发短期凭据 · '+str(len(edges))+' 个节点')
def on_award(c,sub,future,existing):
    if existing and not future:
        c.execute("DELETE FROM meters WHERE subject=?",(sub,))
    if c.execute("SELECT 1 FROM edge").fetchone() and (not existing or (not future and managed(c,sub))):
        issue(c,sub,not future)
def balance(c,sub):
    return c.execute("SELECT t.*,b.quota FROM meters t JOIN controls b ON b.subject=t.subject WHERE t.subject=?",(sub,)).fetchone()
def depleted(c,sub):
    m=balance(c,sub)
    return bool(m and m['quota'] and m['up']+m['down']>=m['quota']*10**9 and managed(c,sub))
def details(c,sub):
    if not managed(c,sub):return {}
    m=balance(c,sub)
    rows=c.execute("""SELECT n.name,n.region,ifnull(x.up,0) AS up,ifnull(x.down,0) AS down,
       e.seen,e.health FROM edge e JOIN nodes n ON e.id=n.id
       LEFT JOIN per_edge x ON x.node=e.id AND x.cycle=? ORDER BY e.id""",(m['cycle'],))
    day=day_at(s.now())
    reserve=c.execute("SELECT reserved FROM day_budget WHERE subject=? AND day=?",(sub,day)).fetchone()
    return dict(reserved=reserve[0] if reserve else 0,auto=True,upBytes=m['up'],downBytes=m['down'],breakdown=[dict(r) for r in rows])
def samples(c,sub):
    rows=c.execute("""SELECT day AS ts,sum(up) AS u,sum(down) AS d FROM traffic_daily WHERE subject=?
      GROUP BY day ORDER BY day DESC LIMIT 30""",(sub,))
    return [dict(ts=r['ts'],upload=round(r['u']/1e6,6),download=round(r['d']/1e6,6),kind='daily') for r in rows]
def node_extra(c,idx):
    v=c.execute("""SELECT e.seen,e.health,e.applied,l.up,l.down,l.users,l.interval
      FROM edge e LEFT JOIN edge_live l ON l.node=e.id WHERE e.id=?""",(idx,)).fetchone()
    if not v:return {}
    it=v['interval'] or 1
    return dict(auto=True,heartbeat=v['seen'],health=v['health'],clients=v['applied'],transmitting=v['users'] or 0,
                upMbps=round((v['up'] or 0)*8/it/1e6,4),downMbps=round((v['down'] or 0)*8/it/1e6,4))
def apply(c,node,key,up,down,ts):
    r=c.execute("""SELECT k.subject,k.cycle,t.up,t.down,b.quota FROM circuit k JOIN meters t
                    ON k.subject=t.subject AND k.cycle=t.cycle JOIN controls b ON b.subject=t.subject
                    WHERE k.key_id=? AND k.node=?""",(key,node)).fetchone()
    if not r or not (up or down):return
    sub,cycle=r['subject'],r['cycle']
    day=(ts+28800)//86400*86400-28800
    c.execute("INSERT INTO per_edge VALUES(?,?,?,?) ON CONFLICT(cycle,node) DO UPDATE SET up=up+excluded.up,down=down+excluded.down",(cycle,node,up,down))
    c.execute("INSERT INTO traffic_daily VALUES(?,?,?,?,?) ON CONFLICT(subject,day,cycle) DO UPDATE SET up=up+excluded.up,down=down+excluded.down",(sub,day,cycle,up,down))
    c.execute('UPDATE meters SET up=up+?,down=down+?,sampled=? WHERE subject=?',(up,down,ts,sub))
    c.execute("UPDATE controls SET upload=?,download=?,sampled=? WHERE subject=?",((r['up']+up)/1e6,(r['down']+down)/1e6,ts,sub))
    if r["quota"] and r["up"]+r["down"]<r["quota"]*10**9<=r["up"]+r["down"]+up+down:
        p.audit(c,"system","流量耗尽",sub,"停止分配线路")
def exchange(body,token):
    node=p.number(body,'id',1,100000)
    seq=p.number(body,'seq',1,2**61)
    health=p.field(body,'health',12)
    users=p.number(body,'count',0,128)
    usage=body.get('usage')
    s.demand(isinstance(usage,dict) and len(usage)<=64 and health in ('ready','idle','error'),400)
    with closing(s.db()) as c,c:
        c.execute("BEGIN IMMEDIATE")
        e=c.execute("SELECT * FROM edge JOIN nodes USING(id) WHERE id=?",(node,)).fetchone()
        s.demand(e and secrets.compare_digest(e['auth'],s.key(token)),403,"forbidden")
        ts=s.now()
        reset(c,ts)
        s.demand(seq in (e['last_seq'],e['last_seq']+1),409,'sequence')
        if seq>e['last_seq']:
            interval=max(1,ts-(e['seen'] or (ts-5)))
            up=down=active=0
            for key,values in usage.items():
                s.demand(re.fullmatch('[0-9a-f]{24}',key) and type(values)==list and len(values)==2 and
                         all(type(i) is int and 0<=i<10**14 for i in values),400)
                apply(c,node,key,*values,ts)
                up+=values[0];down+=values[1];active+=int(sum(values)>0)
            rate=round((up+down)*8/interval/1e6,5)
            c.execute("INSERT OR REPLACE INTO edge_live VALUES(?,?,?,?,?)",(node,up,down,active,interval))
            c.execute("UPDATE edge SET seen=?,last_seq=?,health=?,applied=? WHERE id=?",(ts,seq,health,users,node))
            # Keep one chart sample per minute and the latest live observation.
            last=c.execute("SELECT id,ts FROM node_readings WHERE id=?",(e['last_reading'],)).fetchone()
            if last and last["ts"]//60==ts//60:
                c.execute("UPDATE node_readings SET ts=?,rate=?,capacity=? WHERE id=?",(ts,rate,e['capacity'],last['id']))
            else:
                rid=c.execute("INSERT INTO node_readings(node,ts,capacity,rate) VALUES(?,?,?,?)",(node,ts,e['capacity'],rate)).lastrowid
                c.execute("UPDATE nodes SET last_reading=? WHERE id=?",(rid,node))
                c.execute("DELETE FROM node_readings WHERE node=? AND ts<?",(node,ts-7*86400))
                c.execute("DELETE FROM traffic_daily WHERE day<?",(ts-93*86400,))
                c.execute("DELETE FROM circuit WHERE retired<?",(ts-86400,))
                c.execute("DELETE FROM login_grants WHERE expires<=? OR (rotating>0 AND rotating<=?)",(ts,ts-45))
                c.execute("DELETE FROM per_edge WHERE cycle NOT IN (SELECT cycle FROM meters)")
        items=[]
        if e['status']=='normal':
            for r in c.execute("""SELECT k.key_id,k.psk,min(m.expires,l.deadline) AS expires,k.subject,l.peer FROM circuit k JOIN device_leases l ON l.key_id=k.key_id JOIN membership m ON k.subject=m.subject
              JOIN controls b ON b.subject=m.subject JOIN meters t ON t.subject=m.subject AND t.cycle=k.cycle
              WHERE k.node=? AND k.retired IS NULL AND b.suspended=0 AND m.expires>? AND m.source<>''
              AND b.quota>0 AND t.up+t.down<b.quota*1000000000 ORDER BY k.key_id""",(node,ts)):
                items.append(dict(id=r['key_id'],psk=p.unseal(r['psk']),peer=p.unseal(r['peer']),expires=r['expires'],daily=perpetual(c,r['subject'])))
        return dict(ack=seq,users=items,port=e['port'],master=p.unseal(e['master']) if items else '',ttl=35,ts=ts)

# One gateway process. No database transaction or session lock is held while waiting.
# Events are hints only. The live lease and the exact key installed by the node must match.
import threading,time
_condition=threading.Condition()
_generation=0
_applied={}
_watching=set()
_slots=threading.BoundedSemaphore(6)

def changed():
    global _generation
    with _condition:
        _generation+=1
        _condition.notify_all()

def watch(body,token):
    node=p.number(body,'id',1,100000)
    seq=p.number(body,'seq',1,2**61)
    keys=body.get('installed')
    s.demand(isinstance(keys,list) and len(keys)<=128 and all(isinstance(k,str) and re.fullmatch('[0-9a-f]{24}',k) for k in keys))
    delay=p.number(body,'wait',0,4200)
    with _condition:stamp=_generation
    with closing(s.db()) as c:
        row=c.execute('SELECT auth,last_seq,status FROM edge JOIN nodes USING(id) WHERE id=?',(node,)).fetchone()
        s.demand(row and secrets.compare_digest(row['auth'],s.key(token)),403,'forbidden')
        s.demand(seq==row['last_seq'],409,'sequence')
        live={v[0] for v in c.execute("""SELECT k.key_id FROM device_leases l JOIN circuit k USING(key_id)
            JOIN controls b ON b.subject=k.subject JOIN membership m ON m.subject=k.subject
            JOIN meters t ON t.subject=k.subject AND t.cycle=k.cycle
            WHERE k.node=? AND k.retired IS NULL AND b.suspended=0 AND l.deadline>? AND m.expires>?
            AND m.source<>'' AND b.quota>0 AND t.up+t.down<b.quota*1000000000""",(node,s.now(),s.now()))} if row['status']=='normal' else set()
    with _condition:
        s.demand(node not in _watching,409,'watch_busy')
        _watching.add(node)
        try:
            _applied[node]=(frozenset(keys),time.monotonic())
            _condition.notify_all()
            if set(keys)!=live:return dict(sync=True)
            _condition.wait_for(lambda:_generation!=stamp,delay/1000)
            return dict(sync=_generation!=stamp)
        finally:_watching.discard(node)

def wait_applied(node,lease,timeout=6.8):
    digest=s.key(lease)
    def current():
        with closing(s.db()) as c:
            r=c.execute("""SELECT l.key_id FROM device_leases l JOIN circuit k USING(key_id)
                JOIN nodes n ON k.node=n.id JOIN membership m ON m.subject=l.subject
                JOIN controls b ON b.subject=l.subject JOIN login_grants g ON g.sid=l.session_id
                WHERE l.digest=? AND l.deadline>? AND k.node=? AND k.retired IS NULL AND
                g.expires>? AND m.expires>? AND b.suspended=0 AND n.status='normal'""",
                (digest,s.now(),node,s.now(),s.now())).fetchone()
            return r[0] if r else None
    key=current()
    if not key:return False
    with _condition:
        def matched():
            keys,when=_applied.get(node,((),0))
            return key in keys and time.monotonic()-when<8
        if not _condition.wait_for(matched,timeout):return False
    return current()==key

