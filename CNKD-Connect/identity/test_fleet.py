import unittest, secrets, yaml, io, json
from contextlib import closing
from unittest.mock import patch
import server as s
import portal as p
import test_connect, fleet, delivery

class Gateways(unittest.TestCase):
    def setUp(self):
        client=test_connect.Flow(methodName="test_account")
        client.setUp()
        self.addCleanup(client.doCleanups)
        self.client=client
        client.login()
        self.sub=s.key(s.ISSUER+"\n"+client.user)
        self.tokens=[s.random(),s.random()]
        self.c=s.db()
        self.addCleanup(self.c.close)
        with self.c as c:
            fleet.enroll(c,'HK','192.0.2.11',self.tokens[0])
            fleet.enroll(c,'KR','192.0.2.12',self.tokens[1])
        client.approve()
        self.plan=dict(name='单元测试',days=2,quota=1)
        with self.c as c:p.award(c,self.sub,self.plan,"单元测试")
        self.profile=client.call("config")["profile"]
        with self.c as c:c.execute("UPDATE edge SET health='idle',seen=?",(s.now(),))
        self.windows=client.paired();self.android=client.paired()
    def start(self):
        return [self.client.proof(self.windows,1),self.client.proof(self.android,2)]
    def send(self,node,seq,usage=None,token=None):
        data=dict(seq=seq,id=node,usage=usage or {},health='ready',count=1)
        return fleet.exchange(data,token or self.tokens[node-1])
    def test_visible_lease_deadline(self):
        client=self.client
        grant=client.proof(self.windows,1)
        row=s.devices.get_devices(self.c,self.sub)[0]
        self.assertTrue(row['online'])
        self.assertGreater(row['leaseUntil'],s.now())
        self.assertLessEqual(row['leaseUntil'],s.now()+s.devices.TTL)
        with patch.object(s,'now',return_value=row['leaseUntil']):
            self.assertIsNone(s.devices.get_devices(self.c,self.sub)[0]['leaseUntil'])
        client.proof(self.windows,1,'close',grant['ticket'],1)
        row=s.devices.get_devices(self.c,self.sub)[0]
        self.assertFalse(row['online'])
        self.assertIsNone(row['leaseUntil'])
        self.assertIsNone(row['node'])

    def test_ready_signal(self):
        import threading,time,concurrent.futures
        from cryptography.hazmat.primitives.asymmetric import padding
        from cryptography.hazmat.primitives import hashes
        q=self.client
        self.send(1,1)
        def watch(seq,keys,wait=0,token=None):
            return fleet.watch(dict(id=1,seq=seq,installed=keys,wait=wait),token or self.tokens[0])['sync']
        self.assertFalse(watch(1,[]))
        with self.assertRaises(s.Reject):watch(1,[],0,self.tokens[1])
        with self.assertRaises(s.Reject):watch(5,[])
        def connect():
            ticket=q.call('open',dict(node=1),jar=self.windows)['nonce']
            sig=q.keys[id(self.windows)].sign(f"CNKD-CONNECT-6\nopen\n{ticket}\n1\n0".encode(),padding.PKCS1v15(),hashes.SHA256())
            return s.devices.call(dict(action='open',node=1,ticket=ticket,counter=0,ready=True,
                   signature=s.base64.b64encode(sig).decode()),'192.0.2.50')
        with concurrent.futures.ThreadPoolExecutor(2) as ex:
            poll=ex.submit(watch,1,[],2600)
            for _ in range(120):
                if 1 in fleet._watching:break
                time.sleep(.01)
            pending=ex.submit(connect)
            self.assertTrue(poll.result(timeout=3))
            fresh=self.send(1,2)
            key=fresh['users'][0]['id']
            self.assertTrue(watch(2,['d'*24]))
            self.assertFalse(pending.done())
            self.assertFalse(watch(2,[key]))
            result=pending.result(timeout=2)
            self.assertTrue(result['ready'])
            self.assertNotIn(key,json.dumps(result))
            q.proof(self.windows,1,'close',result['ticket'],1)
            self.assertFalse(fleet.wait_applied(1,result['ticket'],.01))
        with patch.object(fleet,'wait_applied',return_value=False):
            with self.assertRaises(s.Reject) as err:connect()
        self.assertEqual(err.exception.reason,'node_timeout')
        self.assertEqual(self.c.execute('select count(*) from device_leases').fetchone()[0],0)

    def test_counters(self):
        self.assertNotIn("subscription",self.profile)
        self.assertEqual(len(self.profile["routes"]),2)
        parsed=[v["route"] for v in self.start()]
        self.assertGreater(self.profile['sampled'],0)
        self.assertTrue(self.profile['auto'])
        first=self.send(1,1)
        second=self.send(2,1)
        for i,r in enumerate([first,second]):self.assertEqual(parsed[i]['password'],r['master']+':'+r['users'][0]['psk'])
        k=first['users'][0]['id']
        j=second['users'][0]['id']
        with self.assertRaises(s.Reject): self.send(1,2,token=self.tokens[1])
        with self.assertRaises(s.Reject): self.send(1,4)
        self.send(1,2,{k:[230,890],j:[100,200]})
        self.send(1,2,{k:[230,890]})
        self.send(2,2,{j:[1000,3000]})
        r=self.client.call('config')['profile']
        self.assertEqual((r['upBytes'],r['downBytes']),(1230,3890))
        self.assertEqual(len(r['samples']),1)
        self.assertEqual(r['breakdown'][1]['up'],1000)
        self.assertNotIn(k,json.dumps(r))
        self.assertEqual(self.send(2,3,{j:[10**9,0]})['users'],[])
        self.assertEqual(self.send(1,3)['users'],[])
        self.assertEqual(self.client.call('config')['profile']['status'],'exhausted')
        self.assertNotIn("subscription",self.client.call("config")["profile"])
        with self.c as c:p.award(c,self.sub,self.plan,'续期')
        self.assertEqual(self.send(1,4)['users'][0]['id'],k)
        self.assertEqual(self.client.call('config')['profile']['upBytes'],1000001230)
        with self.c as c:c.execute('UPDATE controls SET suspended=1')
        self.assertFalse(self.send(2,4)['users'])
        with self.c as c:
            c.execute('UPDATE controls SET suspended=0')
            c.execute('UPDATE membership SET expires=1')
        self.assertFalse(self.send(1,5)['users'])
        with self.c as c:p.award(c,self.sub,self.plan,'重新开通')
        self.start()
        self.assertNotEqual(self.send(1,6,{k:[300,100]})['users'][0]['id'],k)
        self.assertEqual(self.client.call('config')['profile']['upBytes'],0)
        self.assertNotIn("subscription",self.client.call("config")["profile"])
    def test_reissue_and_maintenance(self):
        self.start()
        before=self.send(1,1)['users'][0]['id']
        with self.c as c:
            fleet.issue(c,self.sub)
            c.execute("UPDATE nodes SET status='maintenance' WHERE id=2")
        self.client.proof(self.windows)
        self.assertNotEqual(self.send(1,2)['users'][0]['id'],before)
        self.assertEqual(self.send(2,1)['users'],[])
        with self.c as c:fleet.retire(c,self.sub)
        self.assertFalse(self.send(1,3)['users'])
    def test_identity_and_replay(self):
        q=self.client
        q.call("open",dict(node=1),403)
        q.call("pair",dict(platform="Windows",public="bad"),400)
        nonce=q.call("open",dict(node=1),jar=self.windows)["nonce"]
        q.proof(self.windows,ticket=nonce,signer=q.keys[id(self.android)],status=403)
        q.proof(self.windows,node=2,ticket=nonce,status=401)
        v=q.proof(self.windows,ticket=nonce)
        q.proof(self.windows,ticket=nonce,status=401)
        lease=v["ticket"]
        q.proof(self.windows,1,"keep",lease,1)
        q.proof(self.windows,1,"keep",lease,1,401)
        q.proof(self.android,1,"keep",lease,2,403)
        self.assertNotIn(v["route"]["password"],json.dumps(q.call("config")))
        self.assertEqual(self.send(1,1)["users"][0]["peer"],"192.0.2.50")
        q.call("logout",jar=self.windows)
        self.assertEqual(self.send(1,2)["users"],[])
    def test_new_challenge_after_lost_device_reply(self):
        q=self.client
        jar=self.android
        abandoned=q.call('open',dict(node=1),jar=jar)['nonce']
        fresh=q.call('open',dict(node=1),jar=jar)['nonce']
        self.assertNotEqual(abandoned,fresh)
        self.assertEqual(q.proof(jar,ticket=abandoned,status=401)['error'],'challenge_expired')
        previous=q.proof(jar,ticket=fresh)
        self.assertEqual(q.proof(jar,ticket=fresh,status=401)['error'],'challenge_expired')
        current=q.proof(jar)
        self.assertEqual(self.c.execute("SELECT count(*) FROM device_leases").fetchone()[0],1)
        self.assertEqual(q.proof(jar,1,'keep',previous['ticket'],1,401)['error'],'expired_lease')
        self.assertTrue(q.proof(jar,1,'keep',current['ticket'],2)['ok'])
        self.assertEqual(q.proof(jar,1,'keep',current['ticket'],1,401)['error'],'expired_lease')

    def test_temporary_issuer_error_does_not_extend_or_revoke_lease(self):
        q=self.client
        active=q.proof(self.android)
        with self.c as c:c.execute("UPDATE login_grants SET checked=?",(s.now()-55,))
        old=self.c.execute("SELECT deadline,counter FROM device_leases").fetchone()
        with patch.object(s,'userinfo',side_effect=s.Reject(503,'unavailable')):
            self.assertEqual(q.proof(self.android,1,'keep',active['ticket'],1,503)['error'],'unavailable')
        self.assertEqual(tuple(old),tuple(self.c.execute("SELECT deadline,counter FROM device_leases").fetchone()))
        self.assertTrue(q.proof(self.android,1,'keep',active['ticket'],2)['ok'])

    def test_two_connections(self):
        q=self.client
        third=q.paired()
        first,second=self.start()
        self.assertEqual(q.proof(third,status=409)["error"],"device_limit")
        self.assertEqual(len(q.call("config")["profile"]["devices"]),2)
        q.proof(self.android,2,"close",second["ticket"],1)
        q.proof(third)
        self.assertEqual(len(self.send(1,1)["users"]),2)
        previous=first["route"]["password"]
        self.assertNotEqual(q.proof(self.windows)["route"]["password"],previous)
        self.assertEqual(len(self.send(1,2)["users"]),2)
        with patch.object(s,"now",return_value=s.now()+105):
            self.assertEqual(self.send(1,3)["users"],[])
    def test_change_network(self):
        q=self.client
        first,second=self.start()
        q.peer="198.51.100.20"
        q.proof(self.windows,1,"keep",first["ticket"],1)
        self.assertEqual([r['peer'] for r in self.send(1,1)['users']], [q.peer])
        self.assertEqual([r['peer'] for r in self.send(2,1)['users']], ["192.0.2.50"])
        self.assertEqual(self.c.execute("SELECT count(*) FROM device_leases").fetchone()[0],2)
        q.peer=""
        q.proof(self.windows,1,"keep",first["ticket"],2,status=403)
        self.assertEqual([r['peer'] for r in self.send(1,2)['users']], ["198.51.100.20"])
    def test_race_last_slot(self):
        import concurrent.futures, threading
        from cryptography.hazmat.primitives import hashes
        from cryptography.hazmat.primitives.asymmetric import padding
        q=self.client
        q.proof(self.windows)
        others=[self.android,q.paired()]
        gate=threading.Barrier(2)
        def open_one(jar):
            ticket=q.call("open",dict(node=1),jar=jar)["nonce"]
            sig=q.keys[id(jar)].sign(f"CNKD-CONNECT-6\nopen\n{ticket}\n1\n0".encode(),padding.PKCS1v15(),hashes.SHA256())
            gate.wait(5)
            try:
                s.devices.call(dict(action="open",node=1,ticket=ticket,counter=0,
                    signature=s.base64.b64encode(sig).decode()),"192.0.2.50")
                return "ok"
            except s.Reject as exc:return exc.reason
        with concurrent.futures.ThreadPoolExecutor(2) as executor:
            self.assertEqual(sorted(executor.map(open_one,others)),["device_limit","ok"])
        self.assertEqual(len(self.send(1,1)['users']),2)
    def test_block(self):
        q=self.client;first,second=self.start()
        d=next(x for x in q.call("config")["profile"]["devices"] if x["node"]=="香港 01")
        owner=s.ROOT/"qa-owner"
        with patch.object(p,"ADMIN_EMAIL_FILE",owner):
            def change(cmd):
                ctrl=p.control(self.c,self.sub); self.c.commit()
                p.operate("a"*64,dict(cmd=cmd,ref=self.sub[:20],device=d["id"],version=ctrl["version"]),
                    profile=dict(emailVerified=True,email="admin@example.org"))
            change("blockDevice")
            self.assertEqual(self.send(1,1)["users"],[])
            self.assertFalse(q.call("status",jar=self.windows)["signedIn"])
            q.call("config",status=401,jar=self.windows)
            self.assertEqual(len(self.send(2,1)["users"]),1)
            change("restoreDevice")
            q.call("config",status=401,jar=self.windows)
            self.windows=q.paired()
            q.proof(self.windows)
            change("freeze")
            self.assertFalse(self.send(1,2)["users"])
            self.assertFalse(self.send(2,2)["users"])
    def test_meter_api(self):
        self.client.call('config')
        def read(status):
            data=dict(REQUEST_METHOD='POST',PATH_INFO='/api/connect/meter',HTTP_ORIGIN=s.HOST,
                      HTTP_X_CNKD_APP='connect',CONTENT_TYPE='application/json',CONTENT_LENGTH='2',
                      HTTP_COOKIE='; '.join(k+'='+v for k,v in self.client.cookies.items()))
            data['wsgi.input']=io.BytesIO(b'{}')
            return json.loads(b''.join(s.app(data,lambda code,h:self.assertEqual(status,int(code[:3])))))
        info=read(200)
        self.assertEqual(info['upBytes'],0)
        self.assertFalse(set(info)&{'subscription','email','subject','master','psk'})
        self.client.call('logout')
        read(401)
    def test_long_term_daily(self):
        with self.c as c:
            c.execute('UPDATE membership SET expires=1')
            pid=fleet.setup_plan(c)
            self.assertEqual(pid,fleet.setup_plan(c))
            plan=c.execute('SELECT * FROM plans WHERE id=?',(pid,)).fetchone()
            p.award(c,self.sub,plan,'免费开通')
        data=self.client.call('config')['profile']
        self.assertTrue(data['daily'] and data['auto'])
        self.assertEqual(data['quota'],50)
        self.assertEqual(data['expires'],fleet.FOREVER)
        self.assertNotIn(plan['name'],[x['name'] for x in data['plans']])
        self.start()
        a,b=[self.send(i,1)['users'][0] for i in [1,2]]
        self.assertTrue(a['daily'] and b['daily'])
        def get(i,x):return fleet.grant_bytes(dict(id=i,key=x['id'],need=2000),self.tokens[i-1])['bytes']
        with self.assertRaises(s.Reject):get(1,b)
        self.assertEqual(get(1,a),16000000)
        self.assertEqual(get(2,b),16000000)
        with self.c as c:c.execute("UPDATE day_budget SET reserved=?",(fleet.DAILY-4000,))
        self.assertEqual(get(2,b),4000)
        self.assertEqual(get(1,a),0)
        self.send(1,2,{a['id']:[5000000000,20000000000]})
        self.send(2,2,{b['id']:[8000000000,17000000000]})
        self.assertEqual(self.client.call("config")["profile"]["status"],'exhausted')
        self.assertEqual(self.send(1,3)['users'],[])
        with patch.object(s,'now',return_value=fleet.day_at(s.now())+86400):
            self.assertEqual(self.send(1,4)['users'],[])
            with self.assertRaises(s.Reject):get(2,b)
            self.assertEqual(self.c.execute("SELECT count(*) FROM device_leases").fetchone()[0],0)
            rec=s.membership(self.sub)
            self.assertEqual((rec['status'],rec['upBytes'],rec['downBytes']),('active',0,0))
            self.assertEqual(sum(r['up'] for r in rec['breakdown']),0)
            self.assertEqual(rec['samples'][0]['download'],37000)
            with self.assertRaises(s.Reject):p.award(self.c,self.sub,self.plan,'兑换码')
    def test_internal_build(self):
        def check(status):
            req=dict(REQUEST_METHOD="GET",PATH_INFO="/api/connect/build/android",HTTP_COOKIE='; '.join(k+'='+v for k,v in self.client.cookies.items()))
            def verify(code,headers):
                self.assertEqual(int(code[:3]),status)
                self.assertEqual("X-Accel-Redirect" in dict(headers),status==200)
            list(s.app(req,verify))
        with patch.object(s.releases,"load",return_value=({},{})):
            check(200)
            self.client.call('build/windows',status=409,jar=self.windows)
            self.client.call('build/windows',query='version=0.7.0',jar=self.windows)
            self.client.call('build/android',query='version=0.7.0',status=403,jar=self.windows)
        with self.c as c:c.execute('UPDATE controls SET suspended=1')
        check(403)
        self.client.call("logout")
        check(401)

