import io, tempfile, unittest
from unittest.mock import patch
from contextlib import redirect_stderr, redirect_stdout, closing
from pathlib import Path
import server, manage, portal

class Admin(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.original=server.ROOT
        server.ROOT=Path(tmp.name)
        self.addCleanup(setattr,server,"ROOT",self.original)
        (server.ROOT/"storage.key").write_bytes(portal.Fernet.generate_key())
        self.user='0'*64
        self.link="https://vpn.cnkd.fun/unit-test-only"
    def run_cli(self,cmd,fail=False):
        buf=io.StringIO()
        with redirect_stdout(buf),redirect_stderr(buf):
            if fail:
                with self.assertRaises(SystemExit): manage.main(cmd.split())
            else: manage.main(cmd.split())
        self.assertNotIn(self.link,buf.getvalue())
        return buf.getvalue().strip()
    def join(self,who):
        owner=server.ROOT/"owner"
        owner.write_text("admin@example.org",encoding="ascii")
        server.membership(who,info=dict(email="test@example.org",username="QA",name="QA",emailVerified=True))
        with patch.object(portal,"ADMIN_EMAIL_FILE",owner):
            portal.operate("c"*64,dict(cmd="approve",ref=who[:20],version=1,plan=0),
                profile=dict(email="admin@example.org",emailVerified=True))
        self.assertEqual(server.membership(who)["status"],"pending")
    def test_read_only(self):
        self.join(self.user)
        for action in ("activate","renew","suspend","replace"):
            self.run_cli(action,True)
        self.assertIn("1/10",self.run_cli("list"))
        self.assertIn("待开",self.run_cli("list"))
        self.assertIn("核款",self.run_cli("history"))
        self.assertEqual(server.membership(self.user)["status"],"pending")
    def test_invites(self):
        self.join(self.user)
        user=" --member "+self.user[:20]
        self.run_cli("slots"+user+" --slots 2",True)
        self.run_cli("invite",True)
        for cmd in ("invite","accept"):
            with self.assertRaises(server.Reject):server.membership(self.user,cmd)
        self.assertNotIn("slots",server.membership(self.user))
        for i in range(1,10):self.join(str(i)*64)
        with self.assertRaises(server.Reject) as error:self.join("b"*64)
        self.assertEqual(error.exception.reason,"full")
        with closing(server.db()) as con,con:
            self.assertEqual(con.execute("SELECT count(*) FROM membership").fetchone()[0],10)

if __name__=="__main__":unittest.main()
