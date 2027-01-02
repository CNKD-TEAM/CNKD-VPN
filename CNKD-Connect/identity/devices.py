"""Device possession, short lived connection leases and administrator revocation."""
import base64, binascii, ipaddress, re, secrets
from contextlib import closing
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import rsa, padding
import server as s
import portal as p
import fleet

LIMIT=2
TTL=100
SCHEMA="""
CREATE TABLE IF NOT EXISTS managed_access(subject TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS device_registry(
 subject TEXT NOT NULL, finger TEXT NOT NULL, platform TEXT NOT NULL, first_seen INTEGER NOT NULL,
 last_seen INTEGER NOT NULL, blocked INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(subject,finger));
CREATE TABLE IF NOT EXISTS device_leases(
 digest TEXT PRIMARY KEY,subject TEXT NOT NULL, finger TEXT NOT NULL, session_id TEXT NOT NULL,
 peer TEXT NOT NULL, counter INTEGER NOT NULL, deadline INTEGER NOT NULL,
 started INTEGER NOT NULL, key_id TEXT UNIQUE NOT NULL, UNIQUE(subject,finger));
CREATE INDEX IF NOT EXISTS leases_deadline ON device_leases(deadline);
"""

def decode(value):
    try:
        b=base64.b64decode(value,validate=True)
        s.demand(len(b)==256,400,"bad_device")
        return b
    except (binascii.Error,ValueError,TypeError):raise s.Reject(400,"bad_device") from None

def identify(data):
    platform=p.field(data,"platform",12)
    s.demand(platform in ("Android","Windows"),400,"bad_device")
    n=int.from_bytes(decode(p.field(data,"public",344)),"big")
    s.demand(n.bit_length()==2048 and n%2==1,400,"bad_device")
    return dict(platform=platform,public=n,finger=s.key(str(n)))

def retire(c,where,params):
    rows=c.execute("SELECT key_id FROM device_leases WHERE "+where,params).fetchall()
    if rows:
        c.executemany("UPDATE circuit SET retired=?,psk='' WHERE key_id=?",[(s.now(),r[0]) for r in rows])
        c.execute("DELETE FROM device_leases WHERE "+where,params)

def end_session(sid):
    with closing(s.db()) as c,c:
        c.execute("BEGIN IMMEDIATE")
        retire(c,"session_id=?",(sid,))

def get_devices(c,sub):
    now=s.now()
    return [dict(id=r["finger"][:20],platform=r["platform"],seen=r["last_seen"],blocked=bool(r["blocked"]),
                 online=(r["deadline"] or 0)>now,node=r["name"] if (r["deadline"] or 0)>now else None,
                 leaseUntil=r["deadline"] if (r["deadline"] or 0)>now else None)
      for r in c.execute("""SELECT d.*,l.deadline,n.name FROM device_registry d
        LEFT JOIN device_leases l ON l.subject=d.subject AND l.finger=d.finger
        LEFT JOIN circuit k ON l.key_id=k.key_id LEFT JOIN nodes n ON k.node=n.id
        WHERE d.subject=? ORDER BY l.deadline DESC,d.last_seen DESC""",(sub,))]

def manage(c,actor,sub,data):
    ref=p.field(data,"device",20)
    rows=c.execute("SELECT * FROM device_registry WHERE subject=? AND substr(finger,1,20)=?",(sub,ref)).fetchall()
    s.demand(len(rows)==1,409,"stale")
    row=rows[0];finger=row["finger"]
    block=data["cmd"]=="blockDevice"
    s.demand(bool(row["blocked"])!=block,409,"stale")
    c.execute("UPDATE device_registry SET blocked=? WHERE subject=? AND finger=?",(int(block),sub,finger))
    if block:s.logins.revoke_member(c,sub,finger)
    p.audit(c,actor,"停用设备" if block else "恢复设备",sub,row["platform"]+" · "+ref[:8])

def challenge(c,session,sid,data,meter_until):
    s.demand(session.get("desktop") and session.get("device"),403,"brand_only")
    node=p.number(data,"node",1,100000)
    s.demand(meter_until>s.now(),401,"authorization_required")
    nonce=s.random()
    s.demand(c.execute("UPDATE login_grants SET challenge=?,node=?,nonce_until=? WHERE sid=? AND expires>?",
        (s.key(nonce),node,min(session['exp'],s.now()+45),sid,s.now())).rowcount,401,'authorization_required')
    return dict(nonce=nonce,node=node)

def check_access(c,sub,finger,ts):
    m=c.execute("""SELECT m.* FROM membership m JOIN controls b USING(subject)
        JOIN managed_access a USING(subject) WHERE m.subject=? AND m.expires>? AND b.suspended=0
        AND m.source<>'' AND b.quota>0""",(sub,ts)).fetchone()
    s.demand(m and not fleet.depleted(c,sub),403,"inactive")
    d=c.execute("SELECT blocked FROM device_registry WHERE subject=? AND finger=?",(sub,finger)).fetchone()
    s.demand(not d or not d["blocked"],403,"device_blocked")
    return m

class Revalidate(Exception):
    pass

def call(data,peer):
    wait=data.get('ready') is True and data.get('action')=='open'
    if wait:s.demand(fleet._slots.acquire(blocking=False),503,'busy')
    try:
        result=verified_call(data,peer)
        if data['action'] in ('open','close'):fleet.changed()
        if wait:
            if not fleet.wait_applied(data['node'],result['ticket']):
                with closing(s.db()) as c,c:
                    c.execute('BEGIN IMMEDIATE')
                    retire(c,'digest=?',(s.key(result['ticket']),))
                fleet.changed()
                raise s.Reject(503,'node_timeout')
            result['ready']=True
        return result
    finally:
        if wait:fleet._slots.release()

def verified_call(data,peer):
    try:return signed_call(data,peer)
    except Revalidate as pending:
        # Do not hold the gateway lock or a database transaction while consulting OnePass.
        s.logins.authorize(pending.args[0])
    return signed_call(data,peer,True)

def signed_call(data,peer,checked=False):
    try: ip=str(ipaddress.IPv4Address(peer))
    except ValueError:raise s.Reject(403,"network") from None
    action=p.field(data,"action",8)
    s.demand(action in ("open","keep","close"),400,"bad_device")
    ticket=p.field(data,"ticket",43)
    s.demand(re.fullmatch(r"[a-zA-Z0-9_-]{43}",ticket),400,"bad_device")
    digest=s.key(ticket)
    node=p.number(data,"node",1,100000)
    counter=p.number(data,"counter",0,2**31)
    signature=decode(p.field(data,"signature",344))
    # Always acquire locks in gateway order. Never trust a subject, IP or public key in a lease request.
    with s.lock,closing(s.db()) as c,c:
        c.execute("BEGIN IMMEDIATE")
        ts=s.now()
        fleet.reset(c,ts)
        if action=="open":
            match=c.execute("SELECT sid FROM login_grants WHERE challenge=? AND node=? AND nonce_until>?",(digest,node,ts)).fetchone()
            s.demand(match and counter==0,401,"challenge_expired")
            sid=match["sid"]
        else:
            row=c.execute("""SELECT l.*,k.node FROM device_leases l JOIN circuit k USING(key_id)
                WHERE l.digest=? AND k.retired IS NULL AND l.deadline>?""",(digest,ts)).fetchone()
            s.demand(row and row["node"]==node and row["counter"]<counter,401,"expired_lease")
            sid=row["session_id"]
        session,grant=s.logins.fetch(c,sid,allow_busy=True)
        s.demand(session and session["exp"]>ts and session.get("desktop") and session.get("device"),401,"authorization_required")
        dev=session["device"];finger=dev["finger"];sub=session["subject"]
        message=f"CNKD-CONNECT-6\n{action}\n{ticket}\n{node}\n{counter}".encode("ascii")
        try:
            rsa.RSAPublicNumbers(65537,dev["public"]).public_key().verify(signature,message,padding.PKCS1v15(),hashes.SHA256())
        except (InvalidSignature,ValueError):raise s.Reject(403,"device_proof") from None
        if action=="close":
            retire(c,"digest=?",(digest,))
            return {"closed":True}
        if action=="open":
            c.execute("UPDATE login_grants SET challenge=NULL,node=NULL,nonce_until=NULL WHERE sid=?",(sid,))
        if not checked and (grant['checked']+s.logins.METER_AGE-TTL<=ts or session['access_until']<=ts+s.logins.EARLY):
            raise Revalidate(sid)
        s.demand(grant['checked']+s.logins.METER_AGE>ts and session['access_until']>ts,401,'authorization_required')
        m=check_access(c,sub,finger,ts)
        e=c.execute("SELECT e.*,n.name FROM edge e JOIN nodes n USING(id) WHERE e.id=? AND n.status='normal'",(node,)).fetchone()
        s.demand(e and e["seen"] and e["seen"]>ts-25 and e["health"] in ("ready","idle"),409,"node_offline")
        deadline=min(ts+TTL,session["exp"],m["expires"],session["access_until"],grant["checked"]+s.logins.METER_AGE)
        if action=="keep":
            # A verified network switch moves the source ACL, never adds a second address.
            moved=p.unseal(row["peer"])!=ip
            c.execute("UPDATE device_leases SET deadline=?,counter=?,peer=? WHERE digest=?",
                      (deadline,counter,p.seal(ip) if moved else row["peer"],digest))
            c.execute("UPDATE device_registry SET last_seen=? WHERE subject=? AND finger=?",(ts,sub,finger))
            return dict(ok=True,ttl=deadline-ts)
        retire(c,"deadline<=?",(ts,))
        count=c.execute("SELECT count(*) FROM device_leases WHERE subject=? AND finger<>?",(sub,finger)).fetchone()[0]
        s.demand(count<LIMIT,409,"device_limit")
        retire(c,"subject=? AND finger=?",(sub,finger))
        fresh=c.execute("""INSERT OR IGNORE INTO device_registry(subject,finger,platform,first_seen,last_seen)
              VALUES(?,?,?,?,?)""",(sub,finger,dev["platform"],ts,ts)).rowcount
        if fresh:p.audit(c,"system","登记设备",sub,dev["platform"]+" · "+finger[:8])
        c.execute("UPDATE device_registry SET last_seen=? WHERE subject=? AND finger=?",(ts,sub,finger))
        cycle=fleet.balance(c,sub)["cycle"]
        key_id=secrets.token_hex(12);psk=fleet.secret()
        c.execute("INSERT INTO circuit VALUES(?,?,?,?,?,NULL,?)",(key_id,sub,node,p.seal(psk),ts,cycle))
        lease=s.random()
        c.execute("INSERT INTO device_leases VALUES(?,?,?,?,?,?,?,?,?)",
                  (s.key(lease),sub,finger,sid,p.seal(ip),0,deadline,ts,key_id))
        route=dict(name=e["name"],type="ss",server=e["host"],port=e["port"],cipher=fleet.CIPHER,
                   password=p.unseal(e["master"])+":"+psk,udp=True)
        return dict(ticket=lease,ttl=deadline-ts,route=route)

