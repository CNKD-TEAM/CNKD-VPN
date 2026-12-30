"""Private, temporary QA fixtures. No HTTP listener, no shared database or account session."""
import os, sys, json, tempfile, time, contextlib, traceback
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"identity"))
import server as s,portal as p

with tempfile.TemporaryDirectory() as tmp:
    s.ROOT=Path(tmp)
    (s.ROOT/"storage.key").write_bytes(p.Fernet.generate_key())
    staff=s.key("operator-test")
    operator_profile=dict(email="staff@example.org",emailVerified=True)
    p.ADMIN_EMAIL_FILE=s.ROOT/'admin-email'
    p.ADMIN_EMAIL_FILE.write_text(operator_profile["email"],encoding="ascii")
    def ops(cmd,**kw):
        return p.operate(staff,dict(cmd=cmd,**kw),profile=operator_profile)
    def add(n,delay):
        sub=s.key("fixture"+str(n));u=["林溪","陈睿","江澜","苏木","叶知秋","顾清","季宁","沈川"][n]
        username=["linxi","chenrui","jianglan","sumu","yezq","guqing","jining","shenchuan"][n]
        info=dict(emailVerified=True,username=username,email=username+"@example.org",name=u)
        s.membership(sub,info=info)
        ops("approve",ref=sub[:20],version=1,plan=0)
        return sub,info
    external_time=s.now
    today=external_time()
    for i,(name,price,days,gb) in enumerate([("青阳月度","19.90",30,60),("青阳季度","49.90",90,200),("轻享体验","0",7,10)]):
        ops("plan",id=0,name=name,price=price,days=days,quota=gb,published=1,priority=10+i*10,badge=["灵活","季度","体验"][i],tagline=["适合日常使用，按月续订","适合多设备使用，按季续订","短期体验，审批开通"][i])
    for n,offset in enumerate([26,12,6,5,3,1,0,0]):
        s.now=lambda:today-86400*offset
        sub,info=add(n,offset)
        if n<6:
            plan=1+n%2
            ops("grant",ref=sub[:20],version=0,plan=plan,planVersion=1,price=["19.90","49.90"][n%2],reference='example-'+str(n))
            if n<5:
                with contextlib.closing(s.db()) as c,c:
                    c.execute("UPDATE membership SET source='fixture' WHERE subject=?",(sub,))
                    c.execute("UPDATE controls SET version=2 WHERE subject=?",(sub,))
                ops("usage",ref=sub[:20],version=2,upload=600+n*50,download=12000+n*1230)
        if n==3:
            cards=ops("batch",plan=3,planVersion=1,count=12,valid=30,label="内测体验")["codes"]
            s.membership(sub,"redeem",dict(code=cards[0]))
        if n==4:s.membership(sub,"redeem",dict(code=cards[1]))
        if n==6:viewer=sub;viewer_info=info
    s.now=external_time
    (s.ROOT/'login.key').write_bytes(p.Fernet.generate_key())
    s.logins.save(s.key('demo-visit'),s.key(''),dict(subject=viewer,desktop=False,issued=today,exp=today+15*86400,
          token='dummy',renewal='dummy',access_until=today+3600))
    with contextlib.closing(s.db()) as c,c:
        for platform in ("Windows","Android"):
            c.execute("INSERT INTO device_registry VALUES(?,?,?,?,?,0)",(viewer,s.key(platform),platform,s.now()-300,s.now()))
        c.execute("UPDATE membership SET source='fixture' WHERE subject=?",(viewer,))
    s.membership(s.key("applicant"),info=dict(username="qiyue",email="applicant@example.org",name="齐月",emailVerified=True))
    for i,(name,region,capacity,rate,delay) in enumerate([('香港 01','HK',500,163,32),('首尔 01','KR',300,231,59),('首尔 02','KR',200,70,68)]):
        ops("node",id=0,name=name,region=region,capacity=capacity,visible=int(i<2),status="normal")
        ops("reading",id=i+1,version=1,rate=rate-10,latency=delay+4,age=50)
        ops("reading",id=i+1,version=2,rate=rate,latency=delay,age=[3,5,32][i])
    if "--daily" in sys.argv:
        import fleet
        with contextlib.closing(s.db()) as c,c:
            c.execute('DELETE FROM nodes')
            c.execute('DELETE FROM plans')
            c.execute('DELETE FROM node_readings')
            c.execute('DELETE FROM plan_display')
            fleet.enroll(c,'HK','192.0.2.10',s.random())
            fleet.enroll(c,'KR','192.0.2.11',s.random())
            c.execute("UPDATE membership SET source='' WHERE subject=?",(viewer,))
            fleet.setup_plan(c)
            c.execute("UPDATE edge SET seen=?,health='idle',applied=0",(s.now(),))
    # Offline, temporary metadata for channel management and layout tests.
    import base64
    from cryptography.hazmat.primitives.asymmetric import rsa,padding
    from cryptography.hazmat.primitives import hashes
    signer=rsa.generate_private_key(public_exponent=65537,key_size=2048)
    b64=lambda val:base64.b64encode(val).decode()
    s.releases.ROOT=s.ROOT
    s.releases.MODULUS=b64(signer.public_key().public_numbers().n.to_bytes(256,'big'))
    for platform in s.releases.PLATFORMS:
        for v,note in [('0.7.0','支持应用内更新与节点同步'),('0.7.1','示例版本 · 优化下载进度提示')]:
            payload=json.dumps(dict(platform=platform,version=v,size=52454361 if platform=='android' else 26647891,sha256='0'*64,notes=note)).encode()
            sig=signer.sign(payload,padding.PKCS1v15(),hashes.SHA256())
            (s.ROOT/(platform+'-'+v+'.json')).write_text(json.dumps(dict(payload=b64(payload),signature=b64(sig))))
    for line in sys.stdin:
        try:
            arg=json.loads(line)
            route=arg.pop("route")
            if route=="admin":
                out=p.operate(staff,arg,profile=operator_profile)
                out["operator"]=dict(email="s***@example.org",remaining=2534)
            else:
                result=s.membership(viewer,route,arg,viewer_info)
                out=dict(account=viewer[:20],profile=result,name=viewer_info["name"],username=viewer_info["username"],email="j***@example.org",canAdmin=True)
            print(json.dumps([200,out]),flush=True)
        except s.Reject as e:print(json.dumps([e.status,{"error":e.reason}]),flush=True)
        except Exception:
            traceback.print_exc()
            print(json.dumps([500,{"error":"internal"}]),flush=True)

