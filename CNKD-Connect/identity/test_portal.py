import unittest, os, json, io, tempfile, threading
from pathlib import Path
from unittest.mock import patch
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import server as s, portal as p, test_connect

class Portal(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        old=s.ROOT;self.addCleanup(setattr,s,"ROOT",old)
        s.ROOT=Path(self.tmp.name)
        (s.ROOT/"storage.key").write_bytes(p.Fernet.generate_key())
        self.admin="1"*64
        self.user="2"*64
        self.info=dict(emailVerified=True,username="myuser",name="测试用户",email="account-personal@example.org")
        self.owner=dict(email="owner@example.org",emailVerified=True)
        self.file=s.ROOT/"admin-email"
        self.file.write_text(self.owner["email"]+"\n",encoding="ascii")
        cfg=patch.object(p,"ADMIN_EMAIL_FILE",self.file);cfg.start();self.addCleanup(cfg.stop)
    def admin_call(self,cmd,**body):
        return p.operate(self.admin,dict(cmd=cmd,**body),profile=self.owner)
    def enroll(self,sub=None):
        sub=sub or self.user
        s.membership(sub,info=self.info)
        self.admin_call("approve",ref=sub[:20],version=1,plan=0)
    def test_registration(self):
        with self.assertRaises(s.Reject):s.membership(self.user,info=dict(self.info,emailVerified=False))
        for _ in range(3):self.assertEqual(s.membership(self.user,info=self.info)["status"],"review")
        view=self.admin_call("overview")
        self.assertEqual((len(view["applications"]),len(view["users"]),len(view["log"])),(1,0,1))
        self.assertNotIn(self.info["email"],json.dumps(view))
        args=dict(ref=self.user[:20],version=1)
        self.assertEqual(self.admin_call("applicationEmail",**args)["email"],self.info["email"])
        for cmd in ("invite","slots","cancelInvite"):
            with self.assertRaises(s.Reject):self.admin_call(cmd,**args)
        self.admin_call("reject",**args)
        self.assertEqual(s.membership(self.user,info=self.info)["status"],"declined")
        with self.assertRaises(s.Reject):self.admin_call("approve",**args,plan=0)
        args["version"]=2
        self.add_cards()
        with self.assertRaises(s.Reject):self.admin_call("approve",**args,plan=1,planVersion=1)
        self.assertEqual(self.admin_call("overview")["users"],[])
        with closing(s.db()) as c,c:
            p.fleet.enroll(c,'HK','192.0.2.11',s.random())
            p.fleet.enroll(c,'KR','192.0.2.12',s.random())
            pid=p.fleet.setup_plan(c)
        def decide(_):
            try:self.admin_call("approve",**args,plan=pid,planVersion=1);return True
            except s.Reject as e:self.assertEqual(e.reason,"stale");return False
        with ThreadPoolExecutor(2) as pool:self.assertEqual(sum(pool.map(decide,range(2))),1)
        profile=s.membership(self.user)
        self.assertTrue(profile["daily"])
        self.assertEqual((profile["status"],len(profile["nodes"]),len(profile["history"])),("active",2,1))
        self.assertEqual(self.admin_call("overview")["applications"],[])
    def test_changed_profile(self):
        s.membership(self.user,info=self.info)
        s.membership(self.user,info=dict(self.info,email="new@example.org"))
        with self.assertRaises(s.Reject):self.admin_call("approve",ref=self.user[:20],version=1,plan=0)
        self.assertEqual(self.admin_call("overview")["applications"][0]["version"],2)
    def add_cards(self):
        self.admin_call("plan",name="测试套餐",price="12.30",quota=55,days=30,published=1,id=0)
        return self.admin_call("batch",label="第一批",count=2,plan=1,planVersion=1,valid=2)["codes"]
    def member_action(self,cmd,**body):
        r=self.admin_call("overview")["users"][0]
        return self.admin_call(cmd,ref=r["ref"],version=r["version"],**body)
    def test_usage(self):
        self.enroll()
        card,_=self.add_cards()
        s.membership(self.user,"redeem",dict(code=card))
        with closing(s.db()) as c,c:
            c.execute("UPDATE controls SET sampled=?,upload=0,download=500",(s.now()-120,))
        self.member_action("usage",upload=10,download=650)
        self.assertEqual([v["kind"] for v in s.membership(self.user)["samples"]],["increment","legacy"])
        self.assertEqual(s.membership(self.user)["samples"][0]["delta_down"],150)
        with self.assertRaises(s.Reject):self.member_action("usage",upload=9,download=660)
        self.member_action("usage",upload=9,download=660,reason="internal-only")
        m=s.membership(self.user)
        self.assertIsNone(m["samples"][0]["delta_up"])
        self.assertNotIn("internal-only",json.dumps(m))
        self.assertIn("internal-only",self.admin_call("overview")["log"][0]["note"])
        self.enroll("4"*64)
        self.assertEqual(s.membership("4"*64)["samples"],[])
        with patch.object(s,"now",return_value=s.now()+31*86400):
            self.admin_call("grant",ref=self.user[:20],version=3,plan=1,planVersion=1,price="12.30",reference="TEST123")
            self.admin_call("usage",ref=self.user[:20],version=4,upload=0,download=3)
            m=s.membership(self.user)
            self.assertEqual(m["samples"][0]["kind"],"initial")
            self.assertEqual(len(m["samples"]),4)
    def test_nodes(self):
        self.enroll()
        card,_=self.add_cards()
        n=dict(name="Test",region="HK",capacity=100,visible=1,status="normal")
        self.admin_call("node",id=0,**n)
        self.admin_call("node",id=0,**dict(n,visible=0,name="internal-only"))
        self.assertEqual(s.membership(self.user)["nodes"],[])
        s.membership(self.user,"redeem",dict(code=card))
        self.assertIsNone(s.membership(self.user)["nodes"][0]["sampled"])
        self.admin_call("reading",id=1,version=1,rate=104,age=0)
        with self.assertRaises(s.Reject):self.admin_call("reading",id=1,version=2,rate=2,age=20)
        with self.assertRaises(s.Reject):self.admin_call("node",id=1,version=1,**n)
        rows=s.membership(self.user)["nodes"]
        self.assertEqual(len(rows),1)
        self.assertNotIn("readings",rows[0])
        self.assertEqual(rows[0]["rate"],104)
        result=self.admin_call("node",id=1,version=2,**dict(n,capacity=200))
        self.assertEqual(result["nodes"][0]["readings"][0]["capacity"],100)
        self.assertIsNone(s.membership(self.user)["nodes"][0]["rate"])
        self.member_action("freeze")
        self.assertEqual(s.membership(self.user)["nodes"],[])
    def test_price(self):
        self.enroll()
        self.add_cards()
        details=dict(name="新定价",quota=60,days=30,published=1,priority=2,badge="月度",tagline="按需选择")
        with self.assertRaises(s.Reject):self.admin_call("plan",id=0,price="1.234",**details)
        self.admin_call("plan",id=0,price="1.23",**details)
        self.assertEqual(s.membership(self.user)["plans"][0]["cents"],123)
        self.admin_call("plan",id=2,price="0",version=1,**dict(details,name="新名称"))
        with self.assertRaises(s.Reject):self.admin_call("batch",plan=2,planVersion=1,count=2,label="a",valid=2)
        self.assertIn("¥1.23",self.admin_call("overview")["log"][0]["note"])
        with self.assertRaises(s.Reject):self.admin_call("plan",id=2,price="1.23",version=1,**details)
    def test_admin_start(self):
        from urllib.parse import urlparse,parse_qs,urlencode
        case=test_connect.Flow(methodName="test_account");case.setUp()
        self.addCleanup(case.doCleanups)
        case.email=self.owner["email"]
        for target,back in (("admin","/admin/"),("https://example.org","/app/?result=ready")):
            params=parse_qs(urlparse(case.call("start",dict(target=target))["authorize"]).query)
            case.challenge=params["code_challenge"][0]
            case.call("callback",status=303,query=urlencode(dict(state=params["state"][0],code="sample")))
            self.assertEqual(case.loc,s.HOST+back)
            if target=="admin":self.assertEqual(self.admin_call("overview")["applications"],[])
        self.assertGreater(case.call("admin",dict(cmd="overview"))["operator"]["remaining"],0)
        log=case.call("admin",dict(cmd="overview"))["log"]
        self.assertEqual([v["verb"] for v in log],["进入运营后台","提交注册申请"])
    def test_data_boundaries(self):
        self.enroll()
        with self.assertRaises(s.Reject):p.operate(self.user,dict(cmd="overview"),profile=dict(self.info,emailVerified=True))
        self.assertNotIn(self.info["email"],json.dumps(self.admin_call("overview")))
        self.assertEqual(self.member_action("reveal")["email"],self.info["email"])
        self.assertEqual(self.admin_call("overview")["log"][0]["verb"],"查看邮箱原文")
        link='https://vpn.cnkd.fun/demo-subscription-test'
        with self.assertRaises(s.Reject):self.member_action("delivery",url=link)
        self.assertNotIn(link,json.dumps(self.admin_call("overview")))
        raw=(s.ROOT/"members.sqlite3").read_bytes()
        self.assertNotIn(self.info["email"].encode(),raw)
        self.assertNotIn(link.encode(),raw)
        self.assertNotIn("subscription",s.membership(self.user))
    def test_cards(self):
        self.enroll()
        card1,card2=self.add_cards()
        self.admin_call("plan",name="新价格",price="15",quota=75,days=33,published=1,id=1,version=1)
        def submit(_):
            try:return s.membership(self.user,"redeem",dict(code=card1))
            except s.Reject as e:return e.reason
        with ThreadPoolExecutor(2) as pool:results=list(pool.map(submit,range(2)))
        self.assertEqual(results.count("invalid_card"),1)
        self.assertEqual(s.membership(self.user)["quota"],55)
        self.assertEqual(s.membership(self.user)["plan"],"测试套餐")
        self.admin_call("void",id=1)
        with self.assertRaises(s.Reject):s.membership(self.user,"redeem",dict(code=card2))
        self.assertNotIn(card1.encode(),(s.ROOT/"members.sqlite3").read_bytes())
        self.assertEqual(self.admin_call("overview")["totals"]["used"],1)
    def test_delivery(self):
        self.enroll();self.add_cards()
        grant=dict(plan=1,planVersion=1,reference='unit-test01',price="12.30")
        self.member_action("grant",**grant)
        self.assertEqual(s.membership(self.user)["status"],"awaiting_config")
        with self.assertRaises(s.Reject):self.member_action("grant",**grant)
        self.assertEqual(len(s.membership(self.user)["history"]),1)
        self.assertEqual(self.admin_call("overview")["trend"][-1]["paid"],1230)
        with self.assertRaises(s.Reject):self.member_action("delivery",url='https://vpn.cnkd.fun/fixture')
        self.member_action("usage",upload=100,download=200)
        self.assertEqual(s.membership(self.user)["download"],200)
        with closing(s.db()) as c,c:p.fleet.enroll(c,"HK","192.0.2.22",s.random())
        self.member_action("delivery",mode="managed")
        self.assertEqual(s.membership(self.user)["status"],"active")
        self.assertNotIn("subscription",s.membership(self.user))
        self.member_action("freeze")
        self.assertEqual(s.membership(self.user)["status"],"suspended")
        self.member_action("resume")
        self.assertEqual(s.membership(self.user)["status"],"active")
        self.member_action("withdraw")
        self.assertNotIn("routes",s.membership(self.user))
    def test_hosted(self):
        import delivery
        self.enroll();code,_=self.add_cards()
        sample='proxies:\n  - {name: "Demo", type: socks5, server: 127.0.0.1, port: 9}\n'
        with self.assertRaises(s.Reject):self.member_action("delivery",mode="hosted",yaml=sample)
        self.assertNotIn("subscription",s.membership(self.user,"redeem",dict(code=code)))
        with closing(s.db()) as c,c:delivery.install(c,self.user,sample)
        self.assertNotIn("subscription",s.membership(self.user))
        with closing(s.db()) as c:
            path=p.unseal(c.execute("SELECT source FROM membership WHERE subject=?",(self.user,)).fetchone()[0])[len(s.HOST):]
        for fmt in ("","android-v1"):
            req=dict(REQUEST_METHOD="GET",PATH_INFO=path,HTTP_X_CNKD_FORMAT=fmt)
            list(s.app(req,lambda status,h:self.assertEqual(int(status[:3]),404)))
    def test_gateway(self):
        case=test_connect.Flow(methodName="test_account");case.setUp()
        self.addCleanup(case.doCleanups)
        case.login()
        self.assertEqual(case.call("admin",{"cmd":"overview"},403)["error"],"forbidden")
        case.email=self.owner["email"]
        first_config=case.call("config")
        self.assertTrue(first_config["canAdmin"])
        self.assertEqual(first_config["profile"]["status"],"review")
        application=case.call("admin",{"cmd":"overview"})["applications"][0]
        case.call("admin",dict(cmd="approve",ref=application["ref"],version=application["version"],plan=0))
        self.assertEqual(case.call("config")["profile"]["status"],"pending")
        case.call("admin",{"cmd":"overview"},403,origin="https://example.org")
        pair=case.call("pair")
        case.login(pair,jar={});case.call("finish",pair)
        self.assertFalse(case.call("config")["canAdmin"])
        case.call("admin",{"cmd":"overview"},403)
    def test_exclusive_email(self):
        case=test_connect.Flow(methodName="test_account");case.setUp()
        self.addCleanup(case.doCleanups)
        case.email=self.owner["email"]
        case.login()
        self.assertTrue(case.call("config")["canAdmin"])
        self.assertIn("users",case.call("admin",{"cmd":"overview"}))
        with patch.dict(os.environ,CNKD_OPERATORS=s.key(s.ISSUER+"\n"+case.user)):
            for different in ["other@example.org","owner+alt@example.org","owner@example.org.example","OWNER@example.org"]:
                case.email=different
                self.assertFalse(case.call("config")["canAdmin"])
                case.call("admin",dict(cmd="invite",email=self.owner["email"],emailVerified=True),403)
        case.email=self.owner["email"]
        case.verified=False
        self.assertEqual(case.call("admin",dict(cmd="overview"),403)["error"],"identity_required")
        self.assertFalse(case.call("status")["signedIn"])
    def test_no_admin_fallback(self):
        self.assertFalse(p.admin(dict(email=self.owner["email"])))
        self.assertFalse(p.admin(dict(email=self.owner["email"],emailVerified="true")))
        self.assertFalse(p.admin(dict(emailVerified=True)))
        for config in ["","owner@example.org\nadmin@example.org","owner@example.org,admin@example.org"]:
            self.file.write_text(config,encoding="ascii")
            self.assertFalse(p.admin(self.owner))
        self.file.unlink()
        self.assertFalse(p.admin(self.owner))
    def test_email_required(self):
        with patch.object(s,'upstream',return_value=dict(sub="u",username="user",accountStatus="active",riskLevel="normal",emailVerified=True)):
            with self.assertRaises(s.Reject):s.userinfo("unit-only")
if __name__=="__main__":unittest.main()
