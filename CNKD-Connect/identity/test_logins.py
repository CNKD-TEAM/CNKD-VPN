"""Time-controlled tests of the relying party using disposable accounts and a mock issuer."""
import unittest, threading, time
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from unittest.mock import patch
import server as s
import portal as p
import test_connect

class Lifetime(unittest.TestCase):
    def setUp(self):
        self.q=q=test_connect.Flow(methodName='test_account')
        q.setUp()
        self.addCleanup(q.doCleanups)
        self.ts=self.start=int(time.time())
        clock=patch.object(s,'now',side_effect=lambda:self.ts)
        clock.start()
        self.addCleanup(clock.stop)
        self.gen=0
        self.renewed=0
        self.error=None
        self.slow=False
        old=q.remote
        def onepass(method,path,**kw):
            if path=='userinfo' and self.error=='profile':
                raise s.Reject(503,'unavailable')
            if path!='token':return old(method,path,**kw)
            req=kw['json']
            if req['grant_type']=='refresh_token':
                self.assertEqual(req['client_id'],s.APP)
                self.assertEqual(req['refresh_token'],self.refresh)
                self.renewed+=1
                if self.slow:time.sleep(.15)
                if self.error=='uncertain':raise s.Reject(503,'unavailable')
                if self.error=='revoked':raise s.Reject(401,'authorization_required')
            else:old(method,path,**kw)
            self.gen+=1
            self.access='fake.access.'+str(self.gen).zfill(35)
            self.refresh='fake.renewal.'+str(self.gen).zfill(35)
            return dict(token_type='Bearer',scope='profile.basic' if self.error=='scope' else s.SCOPE_LIST,
                expires_in=3600,access_token=self.access,refresh_token=None if self.error=='short' else self.refresh)
        s.upstream.side_effect=onepass
        self.owner=s.ROOT/'owner'
        self.owner.write_text(q.email,encoding='ascii')
        admin=patch.object(p,'ADMIN_EMAIL_FILE',self.owner)
        admin.start()
        self.addCleanup(admin.stop)
    def test_fixed_deadline_and_rotation(self):
        q=self.q;q.login()
        first=q.call('config')['login']
        self.assertEqual(first,dict(issued=self.start,expires=self.start+1296000,renewable=True,platform='Web'))
        self.ts+=3601
        self.assertEqual(q.call('config')['login'],first)
        self.assertEqual(self.renewed,1)
        self.ts=first['expires']-1
        self.assertEqual(q.call('config')['login'],first)
        self.assertEqual(self.renewed,2)
        self.ts+=1
        self.assertFalse(q.call('status')['signedIn'])
        q.call('config',status=401)
        self.assertEqual(self.renewed,2)
    def test_in_place_update_preserves_login_deadline(self):
        q=self.q
        q.login()
        q.approve()
        jar=q.paired()
        login=q.call('config',jar=jar)['login']
        self.assertEqual(login['platform'],'Windows')
        with closing(s.db()) as db, patch.object(s.releases,'load',return_value=({},{})):
            for revision,version in enumerate(('0.7.3','0.7.4'),1):
                with db:
                    db.execute('INSERT OR REPLACE INTO release_channels VALUES(?,?,?,?)',('windows',version,0,revision))
                self.ts+=4*86400
                q.call('build/windows',query='version='+version,jar=jar)
                self.assertTrue(q.call('status',jar=jar)['signedIn'])
                self.assertEqual(q.call('config',jar=jar)['login'],login)
            self.ts=login['expires']
            self.assertFalse(q.call('status',jar=jar)['signedIn'])
            q.call('build/windows',query='version=0.7.4',jar=jar,status=401)
    def test_cookie_paired_and_restart(self):
        q=self.q
        pair=q.call('pair')
        q.login(pair,jar={})
        self.ts+=18
        q.call('finish',pair)
        hdr=next(v for k,v in q.headers if k=='Set-Cookie' and v.startswith(s.SID+'='))
        self.assertIn('Max-Age=1295982;',hdr)
        self.assertIn('HttpOnly; Secure; SameSite=Lax',hdr)
        # No relying party login state in memory is needed to resume.
        s.pending.clear();s.pairs.clear()
        self.ts+=7*86400
        self.assertTrue(q.call('status')['signedIn'])
        result=q.call('config')
        self.assertEqual(result['login']['platform'],'Windows')
        self.assertEqual(result['login']['expires'],self.start+15*86400)
        self.assertNotIn('token',str(result))
        for f in (s.ROOT/'members.sqlite3',):
            raw=f.read_bytes()
            for marker in ['fake.access.','fake.renewal.',q.cookies[s.SID]]:
                self.assertNotIn(marker.encode(),raw)
        self.assertEqual(q.call('admin',dict(cmd='overview'),403)['error'],'forbidden')
        self.assertTrue(q.call('status')['signedIn'])
        q.call('logout')
        self.assertFalse(q.call('status')['signedIn'])
    def test_pair_lifetime_stays_short(self):
        pair=self.q.call('pair')
        self.ts+=300
        self.assertEqual(self.q.call('finish',pair,400)['error'],'pair_expired')
    def test_cancel_pair_on_logout(self):
        p=self.q.call('pair')
        self.q.login(p,jar={})
        self.q.call('logout')
        self.assertEqual(self.q.call('finish',p,400)['error'],'pair_expired')
        self.assertFalse(self.q.call('status')['signedIn'])
    def test_same_grant_in_parallel(self):
        q=self.q;q.login()
        self.ts+=3600;self.slow=True
        with ThreadPoolExecutor(4) as pool:
            items=list(pool.map(lambda _:q.call('config')['login']['expires'],range(4)))
        self.assertEqual(len(set(items)),1)
        self.assertEqual(self.renewed,1)
    def test_rotation_lost_response(self):
        q=self.q;q.login();self.ts+=3530;self.error='uncertain'
        self.assertEqual(q.call('config',status=401)['error'],'renewal_failed')
        self.assertFalse(q.call('status')['signedIn'])
        self.assertEqual(self.renewed,1)
    def test_persist_before_profile_retry(self):
        q=self.q;q.login();self.ts+=3600;self.error='profile'
        q.call('config',status=503)
        self.assertTrue(q.call('status')['signedIn'])
        self.error=None
        q.call('config')
        self.assertEqual(self.renewed,1)
    def test_nonrenewable_issuer(self):
        self.error='short';q=self.q;q.login()
        data=q.call('config')['login']
        self.assertFalse(data['renewable'])
        self.assertEqual(data['expires'],self.start+3600)
        self.ts+=3600;q.call('config',status=401)
    def test_admin_boundary(self):
        q=self.q;q.login()
        info=q.call('admin',dict(cmd='overview'))
        self.assertEqual(info['operator']['remaining'],3600)
        self.ts+=3600
        self.assertEqual(q.call('admin',dict(cmd='overview'),401)['error'],'admin_required')
        self.assertEqual(self.renewed,0)
        self.assertTrue(q.call('status')['signedIn'])
        self.assertTrue(q.call('config')['login']['renewable'])
    def test_identity_changed(self):
        q=self.q;q.login();self.ts+=3600
        q.user='different'
        q.call('config',status=403)
        self.assertFalse(q.call('status')['signedIn'])
    def test_consent_withdrawn(self):
        q=self.q;q.login();self.ts+=3600;self.error='revoked'
        q.call('config',status=401)
        self.assertFalse(q.call('status')['signedIn'])
    def test_scope_changed(self):
        q=self.q;q.login();self.ts+=3600;self.error='scope'
        q.call('config',status=401)
        self.assertFalse(q.call('status')['signedIn'])
    def test_admin_logout_all(self):
        q=self.q;q.login();q.approve();other=q.paired()
        subject=s.key(s.ISSUER+'\n'+q.user)
        owner=s.ROOT/'qa-owner'
        def admin(cmd,**kwargs):
            return p.operate('a'*64,dict(cmd=cmd,ref=subject[:20],**kwargs),
                      profile=dict(emailVerified=True,email='admin@example.org'))
        with patch.object(p,'ADMIN_EMAIL_FILE',owner):
            self.assertEqual(admin('detail')['logins']['count'],2)
            with closing(s.db()) as c,c:ver=p.control(c,subject)['version']
            admin('logoutMember',version=ver)
            self.assertEqual(admin('detail')['logins']['count'],0)
            self.assertFalse(q.call('status')['signedIn'])
            self.assertFalse(q.call('status',jar=other)['signedIn'])
    def test_recheck_during_connection(self):
        q=self.q;q.login();q.approve()
        subject=s.key(s.ISSUER+'\n'+q.user)
        with closing(s.db()) as c,c:
            s.fleet.enroll(c,'HK','192.0.2.11',s.random())
            p.award(c,subject,dict(name='temporary',days=2,quota=1),'fixture')
            c.execute("UPDATE edge SET health='idle',seen=?",(self.ts,))
        jar=q.paired()
        t=q.proof(jar)['ticket']
        for n in range(1,44):
            self.ts+=84
            with closing(s.db()) as c,c:c.execute("UPDATE edge SET seen=?",(self.ts,))
            q.proof(jar,1,'keep',t,n)
        self.assertEqual(self.renewed,1)
        q.block=True
        self.ts+=91
        with closing(s.db()) as c,c:c.execute("UPDATE edge SET seen=?",(self.ts,))
        q.proof(jar,1,'keep',t,44,401)
        with closing(s.db()) as c:self.assertEqual(c.execute('SELECT count(*) FROM device_leases').fetchone()[0],0)
if __name__=='__main__':unittest.main()

