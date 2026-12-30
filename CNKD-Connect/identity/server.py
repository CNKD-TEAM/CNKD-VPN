"""CNKD 青阳网络代理 relying party. One process, multiple threads. Encrypted OnePass grants and short-lived pairing."""
from __future__ import annotations
import base64, hashlib, json, os, re, secrets, sqlite3, threading, time
from urllib.parse import parse_qs, urlencode, urlsplit
from http.cookies import SimpleCookie
from pathlib import Path
from contextlib import closing
import requests
import portal as p
import fleet
import devices
import releases
import logins

HOST = "https://vpn.cnkd.fun"
ISSUER = "https://cloud.cnkd.fun"
CALLBACK = HOST + "/auth/cnkd/callback"
SCOPE_LIST = "profile.basic profile.status email.address email.verified"
SCOPES = set(SCOPE_LIST.split())
SECRET = os.getenv("CNKD_OAUTH_SECRET","").strip()
APP = os.getenv("CNKD_CONNECT_ID", "").strip()
ROOT = Path(os.getenv("CNKD_STATE", "/var/lib/cnkd-connect"))
SID = "__Host-cnkd-session"
FLOW = "__Host-cnkd-flow"
PAIR = "__Host-cnkd-desktop"
lock = threading.RLock()
pending, pairs = {}, {}
def now(): return int(time.time())
def random(): return secrets.token_urlsafe(32)
def key(s): return hashlib.sha256(s.encode()).hexdigest()
def enabled(): return bool(re.fullmatch(r'cnkd_[a-zA-Z0-9_-]{16,64}',APP))

class Reject(Exception):
    def __init__(self, code, reason):
        self.status, self.reason = code, reason

def demand(test, code=400, reason="invalid"):
    if not test: raise Reject(code, reason)

def purge():
    with lock:
        for table in (pending,pairs):
            for k,v in list(table.items()):
                if v["exp"] <= now(): del table[k]

def db():
    conn = sqlite3.connect(ROOT/"members.sqlite3", timeout=3)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA secure_delete=ON")
    conn.executescript("""
    CREATE TABLE IF NOT EXISTS membership (
      subject TEXT PRIMARY KEY, expires INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
      source TEXT NOT NULL DEFAULT '', slots INTEGER NOT NULL DEFAULT 0, joined INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS invite (
      code TEXT PRIMARY KEY, owner TEXT, expires INTEGER NOT NULL, used INTEGER);
    """)
    conn.executescript(p.SCHEMA+fleet.SCHEMA+devices.SCHEMA+releases.SCHEMA+logins.SCHEMA)
    return conn

def allowed_source(url):
    try:
        u = urlsplit(url)
        return bool(u.scheme=="https" and u.hostname and
                    re.fullmatch(r'(?:[a-z0-9-]+\.)*cnkd\.fun',u.hostname) and
                    u.username is None and not u.password and not u.fragment and u.port in (443,None)
                    and not any(c.isspace() or c=='\\' for c in url) and len(url)<1600)
    except ValueError: return False

def routes(con):
    return [dict(r) for r in con.execute("""SELECT n.id,n.name,n.region FROM nodes n JOIN edge e
                           USING(id) WHERE n.status='normal' ORDER BY n.id""")]

def membership(subject, action="config", data=None, info=None):
    with closing(db()) as con, con:
        con.execute("BEGIN IMMEDIATE")
        fleet.reset(con,now())
        person=con.execute("SELECT * FROM membership WHERE subject=?",(subject,)).fetchone()
        demand(action in ("config","redeem"),404,"not_found")
        if not person:
            demand(action=="config",403,"approval_required")
            return p.apply_registration(con,subject,info)
        if info:p.identity(con,subject,info)
        if action=="redeem":p.redeem(con,subject,data or {})
        person=con.execute("SELECT * FROM membership WHERE subject=?",(subject,)).fetchone()
        result=p.member_data(con,person)
        result["deviceOnly"]=True
        result["devices"]=devices.get_devices(con,subject)
        result["limit"]=devices.LIMIT
        if result["status"]=="active" and result.get("auto"):
            result["routes"]=routes(con)
        result["history"]=p.history(con,subject)
        result["samples"]=p.usage_list(con,subject)
        result["nodes"]=p.node_list(con) if result["status"] in ("active","awaiting_config","exhausted") else []
        result["ts"]=now()
        result["plans"]=p.plan_list(con) if result["status"]!="suspended" else []
        return result

def upstream(method, route, **kwargs):
    try:
        if SECRET and route in ("token","revoke"):kwargs["json"]["client_secret"]=SECRET
        with requests.Session() as client:
            client.trust_env=False
            r=client.request(method,ISSUER+"/api-control/account/oauth/"+route,timeout=(4,7),allow_redirects=False,**kwargs)
            if r.status_code in (400,401,403):raise Reject(401,"authorization_required")
            demand(r.status_code==200 and len(r.content)<65536,503,"unavailable")
            obj=r.json()
            demand(obj.get("ok") is True and isinstance(obj.get("data"),dict),503,"unavailable")
            return obj["data"]
    except (requests.RequestException, ValueError, AttributeError):
        raise Reject(503,"unavailable") from None

def userinfo(token):
    result=upstream("GET","userinfo",headers={"Authorization":"Bearer "+token})
    demand(result.get("accountStatus")=="active" and result.get("riskLevel")=="normal",403,"blocked")
    sub=result.get("sub")
    demand(isinstance(sub,str) and 0<len(sub)<200,403,"invalid_account")
    username,email=result.get("username"),result.get("email")
    demand(isinstance(username,str) and 0<len(username)<=150 and result.get("emailVerified") is True and
           isinstance(email,str) and len(email)<=254 and re.fullmatch(r"[^@\s]+@[^@\s]+",email),403,"identity_required")
    return key(ISSUER+"\n"+sub), dict(username=username,email=email,emailVerified=result["emailVerified"],name=str(result.get("displayName") or username)[:45])

def create_flow(pair=None,admin_view=False):
    state,verifier,flow=random(),random(),random()
    challenge=base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    with lock:
        demand(len(pending)<500,429,"busy")
        pending[key(flow)]=dict(state=state,verifier=verifier,pair=pair,admin_view=admin_view and not pair,exp=now()+300)
    return flow, ISSUER+"/account/oauth/authorize?"+urlencode(dict(
       client_id=APP,response_type="code",redirect_uri=CALLBACK,scope=SCOPE_LIST,
       state=state,code_challenge=challenge,code_challenge_method="S256"))

def exchange(flow, query):
    with lock:
        transaction=pending.pop(key(flow),None)
    demand(transaction and transaction["exp"]>now(),401,"invalid_state")
    params=parse_qs(query,keep_blank_values=True,max_num_fields=12)
    demand(len(params.get("state",[]))==1 and params["state"][0].isascii() and
           secrets.compare_digest(params["state"][0],transaction["state"]),401,"invalid_state")
    demand("error" not in params,401,"cancelled")
    demand(len(params.get("code",[]))==1 and 0<len(params["code"][0])<=300,401,"invalid_code")
    issued=now()
    reply=upstream("POST","token",json=dict(client_id=APP,grant_type="authorization_code",code=params["code"][0],
        redirect_uri=CALLBACK,code_verifier=transaction["verifier"]))
    credentials=logins.token_fields(reply,issued)
    subject,info=userinfo(credentials["token"])
    if not transaction["admin_view"] and not transaction["pair"]:
        with closing(db()) as c,c:
            c.execute("BEGIN IMMEDIATE")
            if not c.execute("SELECT 1 FROM membership WHERE subject=?",(subject,)).fetchone():
                # Only the issuer response may supply registration details.
                p.apply_registration(c,subject,info)
    # No renewal permission means the issuer's original deadline is authoritative.
    expiry=issued+logins.MAX_AGE if credentials["renewal"] else credentials["access_until"]
    session=dict(subject=subject,admin_view=transaction["admin_view"],desktop=bool(transaction["pair"]),
                 issued=issued,exp=expiry,**credentials)
    return session,transaction["pair"]

def cookie(name,value,seconds):
    return ("Set-Cookie",f"{name}={value}; Path=/; Max-Age={seconds}; HttpOnly; Secure; SameSite=Lax")

def app(env,start_response):
    headers=[("Content-Type","application/json; charset=utf-8"),("Cache-Control","private, no-store, max-age=0"),
             ("Referrer-Policy","no-referrer"),("X-Content-Type-Options","nosniff"),("X-Frame-Options","DENY"),
             ("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'")]
    route=env.get("PATH_INFO","")
    method=env["REQUEST_METHOD"]
    cookies=SimpleCookie()
    def get(name): return cookies[name].value if name in cookies else ""
    def send(code=200,obj=None):
        payload=json.dumps(obj if obj is not None else {},ensure_ascii=False).encode()
        headers.append(("Content-Length",str(len(payload))))
        start_response(str(code)+" "+{200:"OK",303:"See Other",400:"Bad Request",401:"Unauthorized",403:"Forbidden",404:"Not Found",409:"Conflict",429:"Too Many Requests",503:"Unavailable"}.get(code,"Error"),headers)
        return [payload]
    def redirect(path,admin_view=False):
        headers.append(("Location",HOST+("/admin/" if admin_view else "/app/")+path))
        return send(303)
    def attach(sess):
        sid=random()
        logins.save(key(sid),key(get(SID)),sess)
        headers.append(cookie(SID,sid,max(1,sess["exp"]-now())))
    try:
        cookies.load(env.get("HTTP_COOKIE",""))
        sid=key(get(SID))
        purge()
        if route=="/api/connect/status" and method=="GET":
            signed=False
            if get(SID) and enabled():
                with closing(db()) as c:
                    try: logins.fetch(c,sid,allow_busy=True);signed=True
                    except Reject:headers.append(cookie(SID,"",0))
            return send(obj=dict(enabled=enabled(),signedIn=signed))
        if route in ("/api/connect/edge","/api/connect/watch","/api/connect/allow") and method=="POST":
            token=env.get("HTTP_X_CNKD_EDGE","")
            demand(re.fullmatch(r"[A-Za-z0-9_-]{43}",token),403,"forbidden")
            length=int(env.get("CONTENT_LENGTH") or 0)
            demand(0<length<16384,400)
            data=json.loads(env["wsgi.input"].read(length))
            demand(isinstance(data,dict))
            if route.endswith('/watch'):return send(obj=fleet.watch(data,token))
            if route.endswith('/allow'):return send(obj=fleet.grant_bytes(data,token))
            return send(obj=fleet.exchange(data,token))
        if route!="/auth/cnkd/logout":demand(enabled(),503,"not_enabled")
        if route.startswith('/api/connect/version/') and method=='GET':
            with closing(db()) as c:return send(obj=releases.manifest(c,route.removeprefix('/api/connect/version/')))
        if re.fullmatch(r'/api/connect/(?:build|transfer)/(?:android|windows)',route) and method=="GET":
            logins.authorize(sid)
            with lock,closing(db()) as c:
                session,_=logins.fetch(c,sid)
                sub=session['subject']
                demand(c.execute("SELECT 1 FROM membership m JOIN controls b ON m.subject=b.subject WHERE m.subject=? AND b.suspended=0",(sub,)).fetchone(),403,"approval_required")
                if '/transfer/' in route:
                    with c:return send(obj=releases.transfer(c,route.rsplit('/',1)[1],session,env.get("QUERY_STRING",""),sid))
                file=releases.build(c,route.rsplit('/',1)[1],session,env.get("QUERY_STRING",""))
            start_response("200 OK",[("X-Accel-Redirect","/_cnkdbuild/"+file),("Cache-Control","private, no-store"),("Content-Disposition","attachment; filename="+file)])
            return []
        if route.startswith("/api/connect/sub/"):raise Reject(404,"not_found")
        if route=="/api/connect/device" and method=="POST":
            length=int(env.get("CONTENT_LENGTH") or 0)
            demand(0<length<=2048 and env.get("CONTENT_TYPE","").split(";")[0]=="application/json")
            body=json.loads(env["wsgi.input"].read(length))
            demand(isinstance(body,dict))
            return send(obj=devices.call(body,env.get("HTTP_X_CNKD_PEER","")))
        if route=="/auth/cnkd/callback" and method=="GET":
            headers.append(cookie(FLOW,"",0))
            try:
                session,pair=exchange(get(FLOW),env.get("QUERY_STRING",""))
                if pair:
                    with lock:
                        slot=pairs.get(pair)
                        demand(slot and slot.get("linked") and slot["exp"]>now(),401,"invalid_state")
                        session["device"]=slot["identity"]
                        slot["session"]=session
                    return redirect("?result=paired")
                admin_view=session.pop("admin_view",False)
                attach(session)
                return redirect("",True) if admin_view else redirect("?result=ready")
            except Reject as ex:
                return redirect("?result="+ex.reason)
            except Exception:
                return redirect("?result=unavailable")
        demand(method=="POST" and env.get("HTTP_ORIGIN")==HOST and
           env.get("HTTP_X_CNKD_APP")=="connect" and env.get("CONTENT_TYPE","").split(";")[0]=="application/json",403,"origin")
        n=int(env.get("CONTENT_LENGTH") or "0")
        demand(0<n<=(81920 if route=="/api/connect/admin" else 2048))
        data=json.loads(env["wsgi.input"].read(n))
        demand(isinstance(data,dict))
        if route=="/api/connect/transfer-report":
            with lock,closing(db()) as c,c:
                session,_=logins.fetch(c,sid)
                releases.report(c,session,sid,data)
                return send()
        if route=="/auth/cnkd/pair":
            identity=devices.identify(data)
            ticket,device=random(),random()
            pin=f"{secrets.randbelow(100000000):08d}"
            with lock:
                demand(len(pairs)<100,429,"busy")
                pairs[ticket]=dict(identity=identity,device=key(device),pin=key(pin),tries=0,exp=now()+300)
            headers.append(cookie(PAIR,device,300))
            return send(obj=dict(ticket=ticket,pin=pin))
        if route in ("/auth/cnkd/start","/auth/cnkd/link"):
            ticket=None
            if route.endswith("link"):
                ticket=data.get("ticket")
                with lock:
                    slot=pairs.get(ticket)
                    demand(slot and slot["exp"]>now() and not slot.get("linked") and slot["tries"]<5,400,"pair_expired")
                    slot["tries"]+=1
                    demand(secrets.compare_digest(key(str(data.get("pin",""))),slot["pin"]),400,"pin")
                    slot["linked"]=True
            flow,url=create_flow(ticket,data.get("target")=="admin")
            headers.append(cookie(FLOW,flow,300))
            return send(obj={"authorize":url})
        if route in ("/auth/cnkd/finish","/auth/cnkd/cancel"):
            ticket=data.get("ticket")
            with lock:
                slot=pairs.get(ticket)
                demand(slot and slot["exp"]>now() and secrets.compare_digest(key(get(PAIR)),slot["device"]),400,"pair_expired")
                stop=route.endswith("cancel")
                if not stop and "session" not in slot:return send(obj={"pending":True})
                pairs.pop(ticket)
                if not stop: attach(slot["session"])
            headers.append(cookie(PAIR,"",0))
            return send(obj={"pending":False})
        if route=="/auth/cnkd/logout":
            with lock:
                pending.pop(key(get(FLOW)),None)
                for ticket,slot in list(pairs.items()):
                    if secrets.compare_digest(slot["device"],key(get(PAIR))):pairs.pop(ticket)
            logins.logout(sid)
            headers.extend([cookie(SID,"",0),cookie(FLOW,"",0),cookie(PAIR,"",0)])
            return send(obj={"signedIn":False})
        if route=="/api/connect/meter":
            with closing(db()) as c,c:
                c.execute('BEGIN IMMEDIATE')
                row=c.execute("SELECT subject FROM login_grants WHERE sid=? AND expires>? AND meter_until>? AND rotating=0",
                              (sid,now(),now())).fetchone()
                demand(row,401,"authorization_required")
                subject=row["subject"]
                fleet.reset(c,now())
                r=c.execute("SELECT * FROM membership WHERE subject=?",(subject,)).fetchone()
                demand(r,403,"approval_required")
                v=p.member_data(c,r)
                v["devices"]=devices.get_devices(c,subject)
                if v["status"]=="active" and v.get("auto"):v["routes"]=routes(c)
                return send(obj=dict(**v,ts=now(),samples=p.usage_list(c,subject),nodes=p.node_list(c) if v["status"] in ("active","exhausted","awaiting_config") else []))
        demand(route in ("/api/connect/config","/api/connect/redeem","/api/connect/open","/api/connect/admin"),404,"not_found")
        admin=route=="/api/connect/admin"
        info=logins.authorize(sid,admin)
        with lock,closing(db()) as c:
            session,row=logins.fetch(c,sid)
            subject=session["subject"]
            admin_until=min(session["exp"],session["issued"]+logins.ADMIN_AGE)
            if route=="/api/connect/open":
                with c:return send(obj=devices.challenge(c,session,sid,data,row["meter_until"]))
            if admin:
                demand(now()<admin_until,401,"admin_required")
                result=p.operate(subject,data,profile=info,entering=not row['entered'])
                with c:c.execute("UPDATE login_grants SET entered=1 WHERE sid=?",(sid,))
                result["operator"]=dict(email=p.emailmask(info["email"]),remaining=max(0,admin_until-now()))
                return send(obj=result)
            result=membership(subject,route.split("/")[-1],data,info)
            deadline=0 if result["status"] in ("review","declined") else min(now()+logins.METER_AGE,session['access_until'],session['exp'])
            with c:c.execute("UPDATE login_grants SET meter_until=? WHERE sid=?",(deadline,sid))
            login=dict(issued=session["issued"],expires=session["exp"],renewable=bool(session["renewal"]),
                       platform=session.get("device",{}).get("platform","Web"))
        return send(obj={"name":info["name"],"username":info["username"],"email":p.emailmask(info["email"]),
            "account":subject[:20],"canAdmin":not session.get("desktop") and p.admin(info),"profile":result,"login":login})
    except Reject as ex:
        if ex.reason in ("renewal_failed","identity_required","blocked","scope") or (
            ex.reason=="authorization_required" and route not in ("/api/connect/meter","/api/connect/open","/api/connect/device")):
            headers.append(cookie(SID,"",0))
        return send(ex.status,{"error":ex.reason})
    except (TypeError,ValueError,KeyError):return send(400,{"error":"invalid"})
    except Exception:return send(503,{"error":"unavailable"})
