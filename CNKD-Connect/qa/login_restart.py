"""Run two separate relying-party processes on a private fixture database. No network."""
from pathlib import Path
import json, subprocess, sys, tempfile, os
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'identity'))
import server as s, test_connect, portal

def worker():
    s.ROOT=Path(sys.argv[2])
    s.APP='cnkd_'+'t'*22
    q=test_connect.Flow(methodName='test_account')
    q.cookies={};q.headers=[];q.user='demo';q.email='demo@example.org'
    q.block=False;q.verified=True;q.keys={}
    def issuer(method,path,**kw):
        if path=='token':
            if kw['json']['grant_type']=='refresh_token':
                return dict(token_type='Bearer',scope=s.SCOPE_LIST,access_token='demo.'+'x'*40,
                            refresh_token='demo.'+'y'*40,expires_in=3600)
            return dict(**q.remote(method,path,**kw),refresh_token='demo.'+'r'*40)
        return q.remote(method,path,**kw)
    with patch.object(s,'upstream',side_effect=issuer):
        if sys.argv[1]=='create':
            for name in ('storage.key','login.key'):(s.ROOT/name).write_bytes(portal.Fernet.generate_key())
            jar=q.paired()
            print(json.dumps([jar,s.now()]))
        else:
            q.cookies,ts=json.load(sys.stdin)
            with patch.object(s,'now',return_value=ts+10*86400):
                assert q.call('status')['signedIn']
                data=q.call('config')['login']
                assert data['platform']=='Windows' and data['renewable']
                assert ts+15*86400-30 <= data['expires'] <= ts+15*86400
                q.call('logout')
                assert not q.call('status')['signedIn']

if __name__=='__main__':
    if len(sys.argv)>1:worker()
    else:
        with tempfile.TemporaryDirectory() as work:
            # Only the generated fixture crosses the anonymous pipe.
            cmd=[sys.executable,'-B',__file__]
            a=subprocess.run(cmd+['create',work],capture_output=True,check=True)
            subprocess.run(cmd+['resume',work],input=a.stdout,check=True)
        print('PASS restart in another process after ten simulated days, automatic renewal and logout')

