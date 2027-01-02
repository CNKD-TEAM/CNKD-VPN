"""Isolated service, account and meter exercise for three sites, using no production records."""
import sys,unittest
from contextlib import closing
from pathlib import Path
sys.path[:0]=[str(Path(__file__).resolve().parents[1]/p) for p in ('identity','edge')]
import server as s, portal, fleet, test_connect, enroll

class Regions(unittest.TestCase):
    def test_us(self):
        q=test_connect.Flow(methodName="test_account")
        q.setUp()
        self.addCleanup(q.doCleanups)
        q.login()
        sub=s.key(s.ISSUER+"\n"+q.user)
        tokens=[s.random() for _ in range(4)]
        with closing(s.db()) as db:
            with db:
                fleet.enroll(db,'HK','192.0.2.11',tokens[0])
                fleet.enroll(db,'KR','192.0.2.12',tokens[1])
            q.approve()
            with db:
                pid=fleet.setup_plan(db)
                plan=db.execute('SELECT * FROM plans WHERE id=?',(pid,)).fetchone()
                portal.award(db,sub,plan,'免费开通')
            win=q.paired();phone=q.paired()
            ip='1.1.1.1'  # Global address fixture only. No network I/O.
            site=enroll.enroll(db,'洛杉矶 01','US',200,ip,tokens[2])
            self.assertEqual(site,3)
            self.assertEqual(len(s.routes(db)),2)
            with self.assertRaises(ValueError):enroll.enable(db,site,ip)
            def report(idx,seq,usage=None):
                return fleet.exchange(dict(id=idx,seq=seq,usage=usage or {},health='idle' if seq==1 else 'ready',count=0),tokens[idx-1])['users']
            for idx in (1,2,3):self.assertEqual(report(idx,1),[])
            enroll.enable(db,site,ip)
            v=q.call("config")['profile']
            self.assertEqual([r['region'] for r in v['routes']],['HK','KR','US'])
            self.assertTrue(v['daily'] and v['quota']==50)
            self.assertEqual(v['nodes'][-1]['capacity'],200)
            self.assertEqual(v['routes'][-1]['name'],'洛杉矶 01')
            q.proof(win,1);q.proof(phone,3)
            self.assertEqual(q.proof(q.paired(),2,status=409)['error'],'device_limit')
            for idx in (1,3):
                k=report(idx,2)[0]
                self.assertTrue(k['daily'])
                grant=fleet.grant_bytes(dict(id=idx,key=k['id'],need=1000),tokens[idx-1])
                self.assertEqual(grant['bytes'],16000000)
                report(idx,3,{k['id']:[idx*1000,idx*2000]})
            v=q.call('config')['profile']
            self.assertEqual(v['reserved'],32000000)
            self.assertEqual((v['upBytes'],v['downBytes']),(4000,8000))
            self.assertEqual(v['breakdown'][-1]['down'],6000)
            with db:db.execute("UPDATE nodes SET status='maintenance' WHERE id=3")
            self.assertFalse(report(3,4))
            self.assertEqual(len(s.routes(db)),2)
            self.assertEqual(len(report(1,4)),1)
            # An additional managed site must work without reusing an old ID.
            fourth=enroll.enroll(db,'东京 01','JP',80,'1.0.0.1',tokens[3])
            self.assertEqual(fourth,4)
            self.assertNotIn(fourth,[r['id'] for r in s.routes(db)])
            self.assertEqual(report(fourth,1),[])
            enroll.enable(db,fourth,'1.0.0.1')
            self.assertEqual([r['id'] for r in s.routes(db)],[1,2,4])
            q.proof(phone,fourth)
            item=report(fourth,2)[0]
            for _ in range(2):
                report(fourth,3,{item['id']:[1000,2000]})
            v=q.call('config')['profile']
            self.assertEqual((v['upBytes'],v['downBytes']),(5000,10000))
            self.assertEqual(v['breakdown'][-1]['down'],2000)
if __name__=='__main__':unittest.main()
