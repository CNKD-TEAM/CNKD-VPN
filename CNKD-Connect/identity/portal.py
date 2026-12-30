"""青阳会员与运营服务。仅接受已由账号网关验证过的身份。"""
import json, re, secrets, sqlite3, time
from pathlib import Path
from datetime import datetime, timezone, timedelta
from decimal import Decimal
from cryptography.fernet import Fernet
from contextlib import closing
import server as s
import fleet
import devices
import releases

TZ=timezone(timedelta(hours=8))
SCHEMA="""
CREATE TABLE IF NOT EXISTS ops (
 id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, member TEXT, operation TEXT NOT NULL,
 reference TEXT UNIQUE, cents INTEGER, days INTEGER, expiry INTEGER, slots INTEGER);
CREATE TABLE IF NOT EXISTS hosted (
 subject TEXT PRIMARY KEY,digest TEXT UNIQUE NOT NULL,payload TEXT NOT NULL,fingerprint TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS profiles (
 subject TEXT PRIMARY KEY, personal TEXT NOT NULL, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS controls (
 subject TEXT PRIMARY KEY, suspended INTEGER NOT NULL DEFAULT 0, plan TEXT, quota INTEGER,
 upload INTEGER, download INTEGER, sampled INTEGER, via TEXT, version INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS plans (
 id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, cents INTEGER NOT NULL,
 days INTEGER NOT NULL, quota INTEGER NOT NULL, published INTEGER NOT NULL, version INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS batches (
 id INTEGER PRIMARY KEY, plan TEXT NOT NULL, days INTEGER NOT NULL, quota INTEGER NOT NULL,
 created INTEGER NOT NULL, expires INTEGER NOT NULL, label TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cards (
 digest TEXT PRIMARY KEY, batch INTEGER NOT NULL, subject TEXT, used INTEGER, void INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS by_batch ON cards(batch);
CREATE TABLE IF NOT EXISTS registration (
 digest TEXT PRIMARY KEY, email TEXT, member TEXT, issued INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS applications (
 subject TEXT PRIMARY KEY, personal TEXT NOT NULL, submitted INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('review','declined')), reviewed INTEGER,
 version INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS ledger (
 id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, actor TEXT NOT NULL, verb TEXT NOT NULL,
 member TEXT, note TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS allocations (
 id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, subject TEXT NOT NULL, plan TEXT,
 days INTEGER NOT NULL, quota INTEGER NOT NULL, via TEXT NOT NULL, expiry INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS plan_display (
 plan INTEGER PRIMARY KEY, tagline TEXT NOT NULL, badge TEXT NOT NULL, priority INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS usage_samples (
 id INTEGER PRIMARY KEY, subject TEXT NOT NULL, ts INTEGER NOT NULL, upload INTEGER NOT NULL,
 download INTEGER NOT NULL, kind TEXT NOT NULL, delta_up INTEGER, delta_down INTEGER);
CREATE INDEX IF NOT EXISTS usage_owner ON usage_samples(subject,id);
CREATE TABLE IF NOT EXISTS nodes (
 id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, region TEXT NOT NULL, capacity INTEGER NOT NULL,
 status TEXT NOT NULL, visible INTEGER NOT NULL, version INTEGER NOT NULL, last_reading INTEGER);
CREATE TABLE IF NOT EXISTS node_readings (
 id INTEGER PRIMARY KEY, node INTEGER NOT NULL, ts INTEGER NOT NULL, capacity INTEGER NOT NULL,
 rate INTEGER NOT NULL, latency INTEGER);
CREATE INDEX IF NOT EXISTS node_history ON node_readings(node,id);
"""
def box():
    # Provisioned separately on the host. Missing key must never recreate an empty vault.
    path=s.ROOT/"storage.key"
    return Fernet(path.read_bytes().strip())

def seal(value):
    return "v1:"+box().encrypt(value.encode()).decode("ascii") if value else ""

def unseal(value):
    if not value:return ""
    if not value.startswith("v1:"):raise ValueError("Unmigrated private data")
    return box().decrypt(value[3:].encode("ascii")).decode()

def emailmask(v):
    a,_,b=v.partition("@")
    return a[:1]+"***@"+b if b else "—"

ADMIN_EMAIL_FILE=Path("/etc/cnkd-connect/admin-email")

def admin(profile):
    """Check the fresh OnePass response, never the request body or membership records."""
    if profile.get("emailVerified") is not True:return False
    email=profile.get("email")
    if not isinstance(email,str) or not email.isascii():return False
    try:
        expected=ADMIN_EMAIL_FILE.read_text(encoding="ascii").removesuffix("\n")
    except (OSError,UnicodeError):
        return False
    return bool(re.fullmatch(r"[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+",expected) and email==expected)

def field(data,k,limit=60,optional=False):
    value=data.get(k,"")
    s.demand(isinstance(value,str) and len(value.strip())<=limit and
        (optional or value.strip()) and not any(ord(c)<32 for c in value),400,"bad_field")
    return value.strip()

def number(data,k,lo=0,hi=100000):
    v=data.get(k)
    s.demand(type(v) is int and lo<=v<=hi,400,"bad_field")
    return v

def cents(data,name="price"):
    v=field(data,name,9)
    s.demand(re.fullmatch(r"[0-9]{1,6}(?:\.[0-9]{1,2})?",v),400,"bad_amount")
    return int(Decimal(v)*100)

def audit(c,actor,verb,who=None,note=""):
    row=c.execute("INSERT INTO ledger(ts,actor,verb,member,note) VALUES(?,?,?,?,?)",
              (s.now(),actor[:20],verb,who[:20] if who else None,note))
    return row.lastrowid

def user(c,ref):
    s.demand(re.fullmatch("[0-9a-f]{20}",ref),400,"bad_field")
    found=c.execute("SELECT * FROM membership WHERE substr(subject,1,20)=?",(ref,)).fetchall()
    s.demand(len(found)==1,404,"unknown_member")
    return found[0]

def control(c,sub):
    c.execute("INSERT OR IGNORE INTO controls(subject) VALUES(?)",(sub,))
    return c.execute("SELECT * FROM controls WHERE subject=?",(sub,)).fetchone()

def identity(c,subject,info):
    value=json.dumps({k:info[k] for k in ("username","email","name")},ensure_ascii=False)
    c.execute("""INSERT INTO profiles(subject,personal,seen) VALUES (?,?,?)
      ON CONFLICT(subject) DO UPDATE SET personal=excluded.personal,seen=excluded.seen""",
      (subject,seal(value),s.now()))

def private_info(c,subject):
    r=c.execute("SELECT * FROM profiles WHERE subject=?",(subject,)).fetchone()
    if r:return {**json.loads(unseal(r["personal"])),"seen":r["seen"]}
    return dict(username="—",email="",name="未同步",seen=None)

def bind(c,subject,url):
    s.demand(s.allowed_source(url) and not url.lower().startswith(s.HOST+"/api/"),400,"bad_source")
    for row in c.execute("SELECT source FROM membership WHERE source<>'' AND subject<>?",(subject,)):
        s.demand(unseal(row["source"])!=url,409,"in_use")
    c.execute("DELETE FROM hosted WHERE subject=?",(subject,))
    c.execute("UPDATE membership SET source=?,revision=revision+1 WHERE subject=?",(seal(url),subject))

def apply_registration(c,subject,info):
    s.demand(info and info.get("emailVerified") is True and re.fullmatch("[0-9a-f]{64}",subject),403,"identity_required")
    row=c.execute("SELECT * FROM applications WHERE subject=?",(subject,)).fetchone()
    personal={k:info[k] for k in ("username","email","name")}
    if row is None:
        c.execute("INSERT INTO applications(subject,personal,submitted,state) VALUES(?,?,?,'review')",
                  (subject,seal(json.dumps(personal,ensure_ascii=False)),s.now()))
        audit(c,subject,"提交注册申请",subject)
    elif json.loads(unseal(row["personal"]))!=personal:
        # A changed verified identity invalidates an already open review dialog.
        c.execute("UPDATE applications SET personal=?,version=version+1 WHERE subject=?",
                  (seal(json.dumps(personal,ensure_ascii=False)),subject))
    else:
        return dict(status=row["state"],submitted=row["submitted"],reviewed=row["reviewed"])
    return dict(c.execute("SELECT state AS status,submitted,reviewed FROM applications WHERE subject=?",(subject,)).fetchone())

def application_list(c):
    rows=[]
    for r in c.execute("SELECT * FROM applications ORDER BY state='review' DESC,submitted,subject"):
        info=json.loads(unseal(r["personal"]))
        rows.append(dict(ref=r["subject"][:20],username=info["username"],name=info["name"],
            email=emailmask(info["email"]),status=r["state"],submitted=r["submitted"],reviewed=r["reviewed"],version=r["version"]))
    return rows

def review(c,actor,data,ts):
    ref=field(data,"ref",20)
    rows=c.execute("SELECT * FROM applications WHERE substr(subject,1,20)=?",(ref,)).fetchall()
    s.demand(len(rows)==1 and rows[0]["version"]==number(data,"version",1,2**31),409,"stale")
    row=rows[0]
    sub=row["subject"]
    cmd=data["cmd"]
    if cmd=="applicationEmail":
        entry=audit(c,actor,"查看申请邮箱原文",sub)
        return dict(email=json.loads(unseal(row["personal"]))["email"],
            event=dict(c.execute("SELECT * FROM ledger WHERE id=?",(entry,)).fetchone()))
    if cmd=="reject":
        s.demand(row["state"]=="review",409,"stale")
        c.execute("UPDATE applications SET state='declined',reviewed=?,version=version+1 WHERE subject=?",(ts,sub))
        audit(c,actor,"驳回注册申请",sub)
        return
    s.demand(c.execute("SELECT count(*) FROM membership").fetchone()[0]<10,409,"full")
    s.demand(not c.execute("SELECT 1 FROM membership WHERE substr(subject,1,20)=?",(ref,)).fetchone(),409,"stale")
    c.execute("INSERT INTO membership(subject,expires,joined) VALUES(?,0,?)",(sub,ts))
    c.execute("INSERT INTO profiles(subject,personal,seen) VALUES(?,?,?)",(sub,row["personal"],row["submitted"]))
    control(c,sub)
    c.execute("DELETE FROM applications WHERE subject=?",(sub,))
    audit(c,actor,"复审通过注册" if row["state"]=="declined" else "通过注册申请",sub)
    if number(data,"plan",0,2**31):
        plan=c.execute("""SELECT * FROM plans WHERE id=? AND version=? AND published=1
            AND days=0 AND quota=50 AND cents=0""",(data["plan"],number(data,"planVersion",1,2**31))).fetchone()
        s.demand(plan,409,"stale")
        award(c,sub,plan,"免费开通")
        audit(c,actor,"分配套餐",sub,plan["name"]+" · 免费 · 每日 50 GB")

def state(row,ctrl):
    if ctrl["suspended"]:return "suspended"
    if not row["expires"]:return "pending"
    if row["expires"]<=s.now():return "expired"
    return "active" if row["source"] else "awaiting_config"

def award(c,subject,plan,via):
    row=c.execute("SELECT * FROM membership WHERE subject=?",(subject,)).fetchone()
    ctrl=control(c,subject)
    s.demand(not ctrl["suspended"],403,"suspended")
    days=plan["days"]
    ts=s.now()
    future=row["expires"]>ts
    s.demand(not fleet.perpetual(c,subject),409,"permanent")
    if days==0:
        s.demand(not future and via=="免费开通" and plan["quota"]==50 and c.execute("SELECT 1 FROM edge").fetchone(),409,"inactive")
        c.execute("INSERT INTO unbounded VALUES(?)",(subject,))
    # Renewals within an active billing period retain its counters.
    until=max(ts,row["expires"])+days*86400 if days else fleet.FOREVER
    quota=(ctrl["quota"] or 0)+plan["quota"] if future else plan["quota"]
    c.execute("UPDATE membership SET expires=? WHERE subject=?",(until,subject))
    if not future:
        preserve_sample(c,subject,ctrl)
        c.execute("UPDATE controls SET upload=NULL,download=NULL,sampled=NULL WHERE subject=?",(subject,))
    c.execute("UPDATE controls SET plan=?,quota=?,via=?,version=version+1 WHERE subject=?",
              (plan["name"],quota,via,subject))
    c.execute("INSERT INTO allocations(ts,subject,plan,days,quota,via,expiry) VALUES(?,?,?,?,?,?,?)",
              (ts,subject,plan["name"],days,plan["quota"],via,until))
    if days:fleet.on_award(c,subject,future,bool(row["source"]))
    else:fleet.issue(c,subject,True)
    return until

def redeem(c,subject,body):
    token=field(body,"code",64).upper()
    r=c.execute("""SELECT b.*,c.digest FROM cards c JOIN batches b ON c.batch=b.id
                  WHERE digest=? AND used IS NULL AND void=0 AND expires>?""",(s.key(token),s.now())).fetchone()
    s.demand(r,400,"invalid_card")
    updated=c.execute("UPDATE cards SET used=?,subject=? WHERE digest=? AND used IS NULL AND void=0",
                      (s.now(),subject,r["digest"]))
    s.demand(updated.rowcount==1,409,"invalid_card")
    award(c,subject,dict(name=r["plan"],days=r["days"],quota=r["quota"]),"兑换码")
    audit(c,subject,"兑换成功",subject,f"批次 #{r['id']} · {r['plan']} · {r['days']} 天")

def member_data(c,row):
    sub=row["subject"]
    ctrl=control(c,sub)
    active=state(row,ctrl)
    if active=="active" and fleet.depleted(c,sub):active="exhausted"
    return dict(daily=fleet.perpetual(c,sub),status=active,expires=row["expires"],revision=row["revision"],
        plan=ctrl["plan"],quota=ctrl["quota"],upload=ctrl["upload"],download=ctrl["download"],sampled=ctrl["sampled"],via=ctrl["via"],**fleet.details(c,sub))

def history(c,sub):
    return [dict(r) for r in c.execute("SELECT ts,plan,via,days,quota,expiry FROM allocations WHERE subject=? ORDER BY id DESC LIMIT 30",(sub,))]

def plan_list(c,all_plans=False):

    return [dict(r) for r in c.execute("""SELECT p.*,coalesce(d.tagline,'') AS tagline,
        coalesce(d.badge,'') AS badge,coalesce(d.priority,50) AS priority
        FROM plans p LEFT JOIN plan_display d ON d.plan=p.id
        WHERE (p.published=1 AND p.days>0) OR ? ORDER BY p.published DESC,priority,p.id DESC""",(all_plans,))]

def preserve_sample(c,sub,ctrl):
    if not ctrl["sampled"] or fleet.managed(c,sub):return
    last=c.execute("SELECT ts,upload,download FROM usage_samples WHERE subject=? ORDER BY id DESC LIMIT 1",(sub,)).fetchone()
    values=(ctrl["sampled"],ctrl["upload"],ctrl["download"])
    if not last or tuple(last)!=values:
        c.execute("INSERT INTO usage_samples(subject,ts,upload,download,kind) VALUES(?,?,?,?,'legacy')",(sub,*values))

def usage_list(c,sub):
    if fleet.managed(c,sub):return fleet.samples(c,sub)
    preserve_sample(c,sub,control(c,sub))
    return [dict(r) for r in c.execute("""SELECT ts,upload,download,kind,delta_up,delta_down
        FROM usage_samples WHERE subject=? ORDER BY id DESC LIMIT 30""",(sub,))]

def update_usage(c,actor,sub,ctrl,data,ts):
    s.demand(ctrl["quota"],409,"stale")
    up=number(data,"upload",0,10**9)
    down=number(data,"download",0,10**9)
    preserve_sample(c,sub,ctrl)
    kind,du,dd="initial",None,None
    reason=""
    if ctrl["sampled"]:
        du,dd=up-ctrl["upload"],down-ctrl["download"]
        kind="increment"
        if min(du,dd)<0:
            reason=field(data,"reason",60,True)
            s.demand(reason,400,"correction_required")
            kind,du,dd="correction",None,None
    c.execute("""INSERT INTO usage_samples(subject,ts,upload,download,kind,delta_up,delta_down)
                 VALUES(?,?,?,?,?,?,?)""",(sub,ts,up,down,kind,du,dd))
    c.execute("UPDATE controls SET upload=?,download=?,sampled=? WHERE subject=?",(up,down,ts,sub))
    audit(c,actor,"更正用量" if reason else "更新用量",sub,
        f"上传 {up} MB · 下载 {down} MB"+(" · "+reason if reason else ""))

def node_list(c,internal=False):
    rows=[]
    for r in c.execute("""SELECT n.id,n.name,n.region,n.status,n.capacity,n.version,n.visible,
        m.ts AS sampled,m.rate,m.latency FROM nodes n LEFT JOIN node_readings m ON n.last_reading=m.id
        WHERE n.visible=1 OR ? ORDER BY n.region,n.id""",(internal,)):
        item=dict(r)
        item.update(fleet.node_extra(c,r["id"]))
        if not internal:
            for k in ("clients","transmitting"):item.pop(k,None)
        if internal:
            item["readings"]=[dict(v) for v in c.execute("""SELECT ts,capacity,rate,latency
                FROM node_readings WHERE node=? ORDER BY id DESC LIMIT 12""",(r["id"],))]
        else:
            for key in ("id","version","visible"):del item[key]
        rows.append(item)
    return rows

def edit_node(c,actor,data,ts):
    idx=number(data,"id",0,2**31)
    old=c.execute("SELECT * FROM nodes WHERE id=?",(idx,)).fetchone()
    if idx:s.demand(old and old["version"]==number(data,"version",1,2**31),409,"stale")
    auto=bool(fleet.node_extra(c,idx))
    if data["cmd"]=="reading":
        s.demand(not auto,409,"managed")
        s.demand(old and old["status"]=="normal",409,"stale")
        rate=number(data,"rate",0,10**7)
        latency=number(data,"latency",1,60000) if data.get("latency") not in (None,"") else None
        when=ts-number(data,"age",0,1440)*60
        if old["last_reading"]:
            last=c.execute("SELECT ts FROM node_readings WHERE id=?",(old["last_reading"],)).fetchone()
            s.demand(when>=last["ts"],409,"old_reading")
        reading=c.execute("INSERT INTO node_readings(node,ts,capacity,rate,latency) VALUES(?,?,?,?,?)",
            (idx,when,old["capacity"],rate,latency)).lastrowid
        c.execute("UPDATE nodes SET last_reading=?,version=version+1 WHERE id=?",(reading,idx))
        audit(c,actor,"录入节点负载",note=f"#{idx} · {old['name']} · {rate} / {old['capacity']} Mbps")
        return
    region=field(data,"region",2).upper()
    status=field(data,"status",12)
    s.demand(region in ("HK","KR","JP","SG","US","TW","DE","GB","CA","AU","NL","FR","ZZ")
             and status in ("normal","maintenance","offline"),400,"bad_field")
    name=field(data,"name",32)
    if auto:s.demand(old["region"]==region and old["name"]==name,409,"managed")
    cap=number(data,"capacity",1,10**7)
    visible=number(data,"visible",0,1)
    values=(name,region,cap,status,visible)
    try:
        if old:
            keep=(name,region,cap,status)==tuple(old[k] for k in ("name","region","capacity","status"))
            c.execute("UPDATE nodes SET name=?,region=?,capacity=?,status=?,visible=?,last_reading=?,version=version+1 WHERE id=?",
                (*values,old["last_reading"] if keep else None,idx))
        else:
            idx=c.execute("INSERT INTO nodes(name,region,capacity,status,visible,version) VALUES(?,?,?,?,?,1)",values).lastrowid
    except sqlite3.IntegrityError:raise s.Reject(409,"node_name")
    label={"normal":"可用","maintenance":"维护","offline":"离线"}[status]
    before=f"{old['name']} · {old['region']} · {old['capacity']} Mbps → " if old else ""
    audit(c,actor,"编辑节点" if old else "新增节点",note=f"#{idx} · {before}{name} · {region} · {cap} Mbps · {label} · "+("会员可见" if visible else "隐藏"))


def snapshot(c):
    users=[]
    for r in c.execute("SELECT * FROM membership ORDER BY joined DESC").fetchall():
        sub=r["subject"]
        info=private_info(c,sub)
        users.append(dict(**member_data(c,r),ref=sub[:20],joined=r["joined"],username=info["username"],
            name=info["name"],email=emailmask(info["email"]),seen=info["seen"],
            devices=devices.get_devices(c,sub),assigned=bool(r["source"]),version=control(c,sub)["version"]))
    ts=s.now()
    batches=[dict(r) for r in c.execute("""SELECT b.*,count(*) AS total,
       sum(c.used IS NOT NULL) AS used,sum(c.void=1) AS void,
       sum(c.void=0 AND c.used IS NULL AND b.expires>?) AS available
       FROM batches b JOIN cards c ON b.id=c.batch GROUP BY b.id ORDER BY b.id DESC LIMIT 100""",(ts,))]
    log=[dict(r) for r in c.execute("SELECT * FROM ledger ORDER BY id DESC LIMIT 120")]
    receipts=[dict(r) for r in c.execute("""SELECT id,ts,member,operation,cents,days,expiry,substr(reference,1,10) AS receipt
       FROM ops WHERE cents IS NOT NULL ORDER BY id DESC LIMIT 100""")]
    start=int(datetime.fromtimestamp(ts,TZ).replace(hour=0,minute=0,second=0,microsecond=0).timestamp())-29*86400
    trend=[]
    for day in range(30):
        lo=start+day*86400
        trend.append(dict(ts=lo,paid=0,joined=0,cards=0))
    for table,attr,when,amt in (("ops","paid","ts","sum(cents)"),("membership","joined","joined","count(*)"),("cards","cards","used","count(*)")):
        for r in c.execute(f"SELECT ({when}-?)/86400 AS day,{amt} AS value FROM {table} WHERE {when}>=? AND {when}<=? GROUP BY day",(start,start,ts)):
            if 0<=r["day"]<30:trend[r["day"]][attr]=r["value"] or 0
    totals=dict(c.execute("""SELECT count(*) AS total,count(used) AS used,coalesce(sum(used IS NULL AND void=0 AND b.expires>?),0) AS available
      FROM cards JOIN batches b ON cards.batch=b.id""",(ts,)).fetchone())
    return dict(releases=releases.details(c),users=users,plans=plan_list(c,True),batches=batches,applications=application_list(c),log=log,receipts=receipts,
                trend=trend,ts=ts,totals=totals,limit=10,nodes=node_list(c,True))

def operate(actor,data,*,profile,entering=False):
    s.demand(admin(profile),403,"forbidden")
    cmd=field(data,"cmd")
    with closing(s.db()) as c,c:
        c.execute("BEGIN IMMEDIATE")
        ts=s.now()
        outcome={}
        fleet.reset(c,ts)
        if entering:audit(c,actor,"进入运营后台",note="一证通行 · 已验证邮箱")
        if cmd=="overview":pass
        elif cmd=="release":releases.change(c,actor,data)
        elif cmd in ("node","reading"):edit_node(c,actor,data,ts)
        elif cmd in ("approve","reject","applicationEmail"):
            reply=review(c,actor,data,ts)
            if reply:return reply
        elif cmd=="plan":
            pid=number(data,"id",0,2**31)
            p=(field(data,"name",32),cents(data),number(data,"days",1,365),number(data,"quota",1,100000),number(data,"published",0,1))
            before=c.execute("SELECT * FROM plans WHERE id=?",(pid,)).fetchone()
            s.demand(not before or before["days"]!=0,409,"permanent")
            meta=c.execute("SELECT * FROM plan_display WHERE plan=?",(pid,)).fetchone()
            display={k:meta[k] for k in ("tagline","badge","priority")} if meta else dict(tagline="",badge="",priority=50)
            display.update(data)
            tagline=field(display,"tagline",64,True)
            badge=field(display,"badge",10,True)
            priority=number(display,"priority",0,999)
            try:
                if pid:
                    version=number(data,"version",1,2**31)
                    changed=c.execute("UPDATE plans SET name=?,cents=?,days=?,quota=?,published=?,version=version+1 WHERE id=? AND version=?",(*p,pid,version))
                    s.demand(changed.rowcount,409,"stale")
                else:
                    pid=c.execute("INSERT INTO plans(name,cents,days,quota,published,version) VALUES(?,?,?,?,?,1)",p).lastrowid
            except sqlite3.IntegrityError:raise s.Reject(409,"plan_name")
            c.execute("INSERT OR REPLACE INTO plan_display VALUES(?,?,?,?)",(pid,tagline,badge,priority))
            def summary(name,amount,days,quota,live):
                return f"{name} · ¥{amount/100:.2f} · {days} 天 · {quota} GB · "+("上架" if live else "下架")
            previous=summary(*(before[k] for k in ("name","cents","days","quota","published")))+" → " if before else ""
            audit(c,actor,"编辑套餐" if before else "新建套餐",note=f"#{pid} · "+previous+summary(*p)+f" · 排序 {priority} · {badge} {tagline}".rstrip())
        elif cmd=="batch":
            pid=number(data,"plan",1,2**31)
            r=c.execute("SELECT * FROM plans WHERE id=? AND version=? AND published=1",(pid,number(data,"planVersion",1,2**31))).fetchone()
            s.demand(r,409,"stale")
            s.demand(r["days"]>0,409,"permanent")
            count=number(data,"count",1,50)
            end=ts+number(data,"valid",1,365)*86400
            batch=c.execute("INSERT INTO batches(plan,days,quota,created,expires,label) VALUES(?,?,?,?,?,?)",
                (r["name"],r["days"],r["quota"],ts,end,field(data,"label",32))).lastrowid
            tokens=["QY-"+secrets.token_hex(12).upper() for i in range(count)]
            c.executemany("INSERT INTO cards(digest,batch) VALUES(?,?)",[(s.key(t),batch) for t in tokens])
            audit(c,actor,"生成兑换码",note=f"批次 #{batch} · {count} 个 · {r['name']}")
            outcome["codes"]=tokens
        elif cmd=="void":
            bid=number(data,"id",1,2**31)
            count=c.execute("UPDATE cards SET void=1 WHERE batch=? AND used IS NULL AND void=0",(bid,)).rowcount
            s.demand(count,409,"stale")
            audit(c,actor,"作废未用兑换码",note=f"批次 #{bid} · {count} 个")
        elif cmd in ("blockDevice","restoreDevice","logoutMember","detail","reveal","delivery","grant","usage","freeze","resume","withdraw"):
            r=user(c,field(data,"ref",20))
            sub=r["subject"]
            ctrl=control(c,sub)
            if cmd=="detail":
                return dict(history=history(c,sub),samples=usage_list(c,sub),devices=devices.get_devices(c,sub),logins=s.logins.summary(c,sub))
            if cmd=="reveal":
                entry=audit(c,actor,"查看邮箱原文",sub)
                return dict(email=private_info(c,sub)["email"],event=dict(c.execute("SELECT * FROM ledger WHERE id=?",(entry,)).fetchone()))
            s.demand(number(data,"version",0,2**31)==ctrl["version"],409,"stale")
            s.demand(not ctrl["suspended"] or cmd in ("resume","withdraw","blockDevice","restoreDevice","logoutMember"),409,"suspended")
            if cmd=="logoutMember":
                count=s.logins.revoke_member(c,sub)
                audit(c,actor,"撤销会员登录",sub,f"已清除 {count} 个登录，终止全部设备连接")
            elif cmd in ("blockDevice","restoreDevice"):
                devices.manage(c,actor,sub,data)
            elif cmd=="delivery":
                s.demand(data.get("mode")=="managed",400,"brand_only")
                s.demand(ctrl["quota"] and r["expires"]>ts,409,"inactive")
                fleet.issue(c,sub)
                audit(c,actor,"更新设备授权",sub,f"版本 {r['revision']} → {r['revision']+1} · 现有连接失效")
            elif cmd=="withdraw":
                fleet.retire(c,sub)
                c.execute("DELETE FROM hosted WHERE subject=?",(sub,))
                c.execute("UPDATE membership SET source='',revision=revision+1 WHERE subject=?",(sub,))
                audit(c,actor,"撤回订阅",sub)
            elif cmd in ("freeze","resume"):
                freezing=cmd=="freeze"
                if freezing:s.logins.revoke_member(c,sub)
                s.demand(freezing!=bool(ctrl["suspended"]),409,"stale")
                c.execute("UPDATE controls SET suspended=? WHERE subject=?",(freezing,sub))
                c.execute("UPDATE membership SET revision=revision+1 WHERE subject=?",(sub,))
                audit(c,actor,"暂停会员" if freezing else "恢复会员",sub)
            elif cmd=="usage":
                s.demand(not fleet.perpetual(c,sub) and not fleet.managed(c,sub),409,"managed")
                c.execute("DELETE FROM meters WHERE subject=?",(sub,))
                update_usage(c,actor,sub,ctrl,data,ts)
            elif cmd=="grant":
                plan=c.execute("SELECT * FROM plans WHERE id=? AND version=? AND published=1",
                    (number(data,"plan",1,2**31),number(data,"planVersion",1,2**31))).fetchone()
                s.demand(plan,409,"stale")
                money=cents(data)
                s.demand(money==plan["cents"],400,"bad_amount")
                ref=field(data,"reference",64).upper()
                s.demand(re.fullmatch(r"[A-Z0-9_-]{4,64}",ref),400,"reference")
                until=award(c,sub,plan,"人工核款" if money else "免费开通")
                try:
                    c.execute("INSERT INTO ops(ts,member,operation,reference,cents,days,expiry) VALUES(?,?,?,?,?,?,?)",
                        (ts,sub[:20],"grant",s.key(ref),money,plan["days"],until))
                except sqlite3.IntegrityError:raise s.Reject(409,"duplicate")
                audit(c,actor,"分配套餐",sub,f"{plan['name']} · ¥{money/100:.2f} · {plan['days']} 天")
            if cmd!="grant":c.execute("UPDATE controls SET version=version+1 WHERE subject=?",(sub,))
        else:raise s.Reject(400,"bad_field")
        return dict(**snapshot(c),**outcome)

