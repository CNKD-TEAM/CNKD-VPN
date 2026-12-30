"""Fixed-lifetime OnePass grants. The browser only receives a random HttpOnly handle."""
from contextlib import closing
from pathlib import Path
import json, threading
from cryptography.fernet import Fernet, InvalidToken
import server as s

MAX_AGE=15*86400
ADMIN_AGE=3600
METER_AGE=145
EARLY=90
# A claim is committed before calling the issuer. Never retry a possibly consumed refresh token.
GUARDS=[threading.RLock() for _ in range(64)]
SCHEMA="""
CREATE TABLE IF NOT EXISTS login_grants(
 sid TEXT PRIMARY KEY, subject TEXT NOT NULL, finger TEXT NOT NULL,
 expires INTEGER NOT NULL, sealed BLOB NOT NULL, version INTEGER NOT NULL DEFAULT 0,
 rotating INTEGER NOT NULL DEFAULT 0, checked INTEGER NOT NULL DEFAULT 0,
 meter_until INTEGER NOT NULL DEFAULT 0, entered INTEGER NOT NULL DEFAULT 0,
 challenge TEXT UNIQUE, node INTEGER, nonce_until INTEGER);
CREATE INDEX IF NOT EXISTS login_subject ON login_grants(subject,finger);
CREATE INDEX IF NOT EXISTS login_expiry ON login_grants(expires);
"""
def vault():
    path=Path('/etc/cnkd-connect/login.key') if s.ROOT==Path('/var/lib/cnkd-connect') else s.ROOT/'login.key'
    return Fernet(path.read_bytes().strip())

def guard(sid):
    return GUARDS[int(sid[:4],16)%len(GUARDS)]

def token_fields(reply,issued,previous=None):
    token=reply.get('access_token')
    renewal=reply.get('refresh_token')
    ttl=reply.get('expires_in')
    s.demand(isinstance(token,str) and 20<=len(token)<=300 and token.isascii() and token.isprintable()
             and str(reply.get('token_type','')).lower()=='bearer'
             and set(str(reply.get('scope','')).split())==s.SCOPES
             and str(ttl).isascii() and str(ttl).isdigit() and 0<int(ttl)<=86400,401,'scope')
    if renewal is not None:
        s.demand(isinstance(renewal,str) and renewal.isascii() and renewal.isprintable() and 20<=len(renewal)<=300 and renewal!=token,401,'scope')
    if previous is not None:
        s.demand(renewal and renewal!=previous,401,'authorization_required')
    return dict(token=token,renewal=renewal,access_until=issued+min(int(ttl),3600))

def envelope(sid,session):
    body=dict(sid=sid,app=s.APP,issuer=s.ISSUER,session=session)
    return vault().encrypt(json.dumps(body,separators=(',',':')).encode())

def fetch(c,sid,*,allow_busy=False):
    row=c.execute('SELECT * FROM login_grants WHERE sid=? AND expires>?',(sid,s.now())).fetchone()
    s.demand(row,401,'authorization_required')
    if row['rotating']:
        s.demand(row['rotating']+45>s.now(),401,'authorization_required')
        if not allow_busy:raise s.Reject(503,'unavailable')
    try:
        data=json.loads(vault().decrypt(row['sealed']))
        session=data['session']
        s.demand(data['sid']==sid and data['app']==s.APP and data['issuer']==s.ISSUER
            and row['subject']==session['subject'] and row['expires']==session['exp']
            and session['exp']<=session['issued']+MAX_AGE
            and row['finger']==session.get('device',{}).get('finger','')
            and bool(row['finger'])==session['desktop'],401,'authorization_required')
        return session,row
    except (InvalidToken,ValueError,TypeError,KeyError):
        raise s.Reject(401,'authorization_required') from None

def remove(c,sid):
    s.devices.retire(c,'session_id=?',(sid,))
    c.execute('DELETE FROM login_grants WHERE sid=?',(sid,))

def revoke_member(c,subject,finger=None):
    if finger is None:
        s.devices.retire(c,'subject=?',(subject,))
        return c.execute('DELETE FROM login_grants WHERE subject=?',(subject,)).rowcount
    s.devices.retire(c,'subject=? AND finger=?',(subject,finger))
    return c.execute('DELETE FROM login_grants WHERE subject=? AND finger=?',(subject,finger)).rowcount

def save(sid,old,session):
    sub=session['subject']
    finger=session.get('device',{}).get('finger','')
    s.demand(session['exp']>s.now() and session['access_until']>s.now(),401,'authorization_required')
    with s.lock,closing(s.db()) as c,c:
        c.execute('BEGIN IMMEDIATE')
        if finger:
            deny=c.execute('SELECT blocked FROM device_registry WHERE subject=? AND finger=?',(sub,finger)).fetchone()
            s.demand(not deny or not deny[0],403,'device_blocked')
            frozen=c.execute('SELECT suspended FROM controls WHERE subject=?',(sub,)).fetchone()
            s.demand(not frozen or not frozen[0],403,'suspended')
            revoke_member(c,sub,finger)
        remove(c,old)
        c.execute('DELETE FROM login_grants WHERE expires<=?',(s.now(),))
        c.execute('''INSERT INTO login_grants(sid,subject,finger,expires,sealed,checked)
                     VALUES(?,?,?,?,?,?)''',(sid,sub,finger,session['exp'],envelope(sid,session),session['issued']))

def drop(sid):
    with s.lock,closing(s.db()) as c,c:
        c.execute('BEGIN IMMEDIATE')
        remove(c,sid)

def logout(sid):
    with guard(sid):
        with s.lock,closing(s.db()) as c,c:
            c.execute('BEGIN IMMEDIATE')
            try: session,_=fetch(c,sid,allow_busy=True)
            except s.Reject: session=None
            remove(c,sid)
        if session and s.enabled():
            try:s.upstream('POST','revoke',json={'client_id':s.APP,'token':session['renewal'] or session['token']})
            except s.Reject:pass

def rotate(sid,session,version):
    started=s.now()
    with closing(s.db()) as c,c:
        claimed=c.execute('''UPDATE login_grants SET rotating=?
              WHERE sid=? AND version=? AND rotating=0 AND expires>?''',(started,sid,version,started)).rowcount
        s.demand(claimed,503,'unavailable')
    try:
        reply=s.upstream('POST','token',json=dict(client_id=s.APP,grant_type='refresh_token',refresh_token=session['renewal']))
        session.update(token_fields(reply,started,session['renewal']))
        # Commit the new credentials before userinfo. A transient profile error never reuses the old pair.
        with closing(s.db()) as c,c:
            done=c.execute('''UPDATE login_grants SET sealed=?,version=version+1,rotating=0,checked=0,meter_until=0
                WHERE sid=? AND version=? AND rotating=? AND expires>?''',
                (envelope(sid,session),sid,version,started,s.now())).rowcount
            s.demand(done,401,'authorization_required')
    except Exception:
        drop(sid)
        raise s.Reject(401,'renewal_failed') from None

def authorize(sid,admin=False):
    with guard(sid):
        try:
            with closing(s.db()) as c:
                session,row=fetch(c,sid)
            if admin:
                if session['desktop']:raise s.Reject(403,'forbidden')
                s.demand(session['issued']+ADMIN_AGE>s.now(),401,'admin_required')
            if session['renewal'] and session['access_until']<=s.now()+EARLY:
                rotate(sid,session,row['version'])
            s.demand(session['access_until']>s.now(),401,'authorization_required')
            sub,info=s.userinfo(session['token'])
            s.demand(sub==session['subject'],403,'blocked')
            with closing(s.db()) as c,c:
                ts=s.now()
                s.demand(session['access_until']>ts and c.execute('''UPDATE login_grants SET checked=?
                    WHERE sid=? AND expires>? AND rotating=0''',(ts,sid,ts)).rowcount,401,'authorization_required')
            return info
        except s.Reject as ex:
            if ex.status in (401,403) and ex.reason not in ('admin_required','forbidden','renewal_failed'):
                drop(sid)
            raise

def summary(c,subject):
    return dict(c.execute("""SELECT count(*) AS count,max(expires) AS latest FROM login_grants
        WHERE subject=? AND expires>?""",(subject,s.now())).fetchone())

