"""Cold-start acceptance test using temporary state, dummy OnePass and no network."""
import unittest, sys, tempfile, os
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"identity"))
import test_connect, server as s, portal as p, delivery

class ColdStart(unittest.TestCase):
    def test_first_run(self):
        user=test_connect.Flow(methodName="test_account")
        user.setUp()
        self.addCleanup(user.doCleanups)
        self.assertFalse((s.ROOT/"members.sqlite3").exists())
        file=s.ROOT/"owner"
        file.write_text("owner@example.org",encoding="ascii")
        with patch.object(p,"ADMIN_EMAIL_FILE",file):
            self.flow(user)
    def flow(self,client):
        admin_jar={}
        holder="owner@example.org"
        guest="newcomer@example.org"
        def admin(cmd,**kwargs):
            client.user,client.email="staff",holder
            return client.call("admin",dict(cmd=cmd,**kwargs),jar=admin_jar)
        def member(cmd,body=None,status=200):
            client.user,client.email="member",guest
            return client.call(cmd,body,status)
        client.user,client.email="staff",holder
        client.login(jar=admin_jar)
        first=admin("overview")
        self.assertTrue(all(not first[k] for k in ("users","plans","nodes","receipts","batches")))
        admin("plan",id=0,price="0",name="Trial",published=1,quota=2,days=1)
        client.user,client.email="member",guest
        client.login()
        member("admin",dict(cmd="overview"),403)
        r=member("config")
        self.assertEqual(r["profile"]["status"],"review")
        member("redeem",dict(code="test"),403)
        admin("approve",ref=r["account"],version=1,plan=0)
        r=member("config")
        self.assertEqual(r["profile"]["status"],"pending")
        self.assertFalse(r["canAdmin"])
        card=admin("batch",plan=1,planVersion=1,count=1,label="test",valid=1)["codes"][0]
        self.assertEqual(member("redeem",dict(code=card))["profile"]["status"],"awaiting_config")
        member("redeem",dict(code=card),400)
        def update(cmd,**kw):
            u=admin("overview")["users"][0]
            return admin(cmd,ref=u["ref"],version=u["version"],**kw)
        update("usage",upload=50,download=150)
        import fleet
        with s.closing(s.db()) as c,c:
            fleet.enroll(c,"HK","192.0.2.20",s.random())
            fleet.enroll(c,"KR","192.0.2.21",s.random())
        update("delivery",mode="managed")
        profile=member("config")["profile"]
        self.assertEqual(profile["status"],"active")
        self.assertEqual(profile["upBytes"],50000000)
        self.assertNotIn("subscription",profile)
        self.assertEqual(len(profile["routes"]),2)
        member("invite",status=404)
        update("freeze")
        member("config",status=401)
        client.login()
        self.assertNotIn("subscription",member("config")["profile"])
        self.assertNotIn("routes",member("config")["profile"])
        update("resume")
        update("withdraw")
        self.assertEqual(member("config")["profile"]["status"],"awaiting_config")
        self.assertNotIn("routes",member("config")["profile"])
        member("logout")
        member("config",status=401)
        self.assertEqual(len(admin("overview")["users"]),1)
        self.assertEqual(admin("overview")["receipts"],[])
        client.call("logout",jar=admin_jar)
if __name__=="__main__":unittest.main()

