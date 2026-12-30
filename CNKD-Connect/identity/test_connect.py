import io,os,json,unittest,tempfile
from urllib.parse import urlparse,parse_qs,urlencode
from unittest.mock import patch
import server as s
import portal
from cryptography.hazmat.primitives.asymmetric import rsa, padding
from cryptography.hazmat.primitives import hashes
class Flow(unittest.TestCase):
 def setUp(self):
    self.tmp=tempfile.TemporaryDirectory()
    self.addCleanup(self.tmp.cleanup)
    s.ROOT=s.Path(self.tmp.name)
    (s.ROOT/'storage.key').write_bytes(portal.Fernet.generate_key())
    (s.ROOT/'login.key').write_bytes(portal.Fernet.generate_key())
    s.APP='cnkd_'+'a'*22
    self.cookies={}
    self.headers=[]
    self.keys={}
    self.user='user-1'
    self.email='demo@example.org'
    self.verified=True
    self.block=False
    self.up=patch.object(s,'upstream',side_effect=self.remote)
    self.up.start();self.addCleanup(self.up.stop)
 def remote(self,method,path,**args):
    if path=='token':
        body=args['json']
        if not s.SECRET:self.assertNotIn('client_secret',body)
        self.assertEqual(body['redirect_uri'],s.CALLBACK)
        self.assertEqual(self.challenge,s.base64.urlsafe_b64encode(s.hashlib.sha256(body['code_verifier'].encode()).digest()).decode().rstrip('='))
        return dict(token_type="Bearer",scope=s.SCOPE_LIST,access_token='fake.'+'a'*48,expires_in=3600)
    if path=='userinfo':
        if self.block:raise s.Reject(401,'authorization_required')
        return dict(sub=self.user,displayName="Local test",username="local",emailVerified=self.verified,email=self.email,accountStatus="active",riskLevel="normal")
    self.assertEqual(path,'revoke')
    return {}
 def call(self,route,body=None,status=200,query='',origin=s.HOST,jar=None):
    if jar is None:jar=self.cookies
    if route=='pair' and body is None:
        signer=rsa.generate_private_key(public_exponent=65537,key_size=2048)
        self.keys[id(jar)]=signer
        body=dict(platform='Windows',public=s.base64.b64encode(signer.public_key().public_numbers().n.to_bytes(256,'big')).decode())
    raw=json.dumps(body or {}).encode()
    e=dict(REQUEST_METHOD='GET' if route in ['callback','status','build/android','build/windows','transfer/windows','transfer/android'] else 'POST',PATH_INFO='/auth/cnkd/callback' if route=='callback' else ('/api/connect/' if route in ['config','open','device','meter','transfer-report','transfer/windows','transfer/android','build/android','build/windows','accept','status','invite','admin','redeem'] else '/auth/cnkd/')+route,
      CONTENT_LENGTH=str(len(raw)),CONTENT_TYPE='application/json',HTTP_ORIGIN=origin,HTTP_X_CNKD_APP='connect',QUERY_STRING=query,
      HTTP_COOKIE='; '.join(k+'='+v for k,v in jar.items()))
    e["HTTP_X_CNKD_PEER"]=getattr(self,"peer","192.0.2.50")
    e['wsgi.input']=io.BytesIO(raw)
    def start(code,headers):
        self.assertEqual(int(code[:3]),status)
        self.assertIn('no-store',dict(headers)['Cache-Control'])
        self.headers=headers
        self.loc=dict(headers).get('Location','')
        for k,v in headers:
            if k=='Set-Cookie':
                self.assertIn('HttpOnly; Secure; SameSite=Lax',v)
                key,val=v.split(';')[0].split('=',1)
                jar[key]=val
    raw=b''.join(s.app(e,start))
    self.assertNotIn(b'fake.',raw)
    return json.loads(raw) if raw else {}
 def test_private_transfer(self):
    import releases as r
    from contextlib import closing
    self.call('transfer/windows',status=401)
    self.login()
    self.call('transfer/windows',status=403)
    self.approve()
    meta=dict(version=r.DEFAULT,platform='windows',size=12345,sha256='a'*64,notes='example')
    with patch.object(r,'ROOT',s.ROOT),patch.object(r,'load',return_value=(meta,{})):
        (s.ROOT/('a'*64+'.plan')).write_text(json.dumps(meta))
        self.call('transfer/windows',status=409,query='version=9.9.9')
        self.call('transfer/windows',status=400,query='abi=unknown')
        d=self.call('transfer/windows')
        body=dict(version=r.DEFAULT,platform='windows',abi='universal',ticket=d['ticket'],network=2000,ms=300,ok=True)
        self.call('transfer-report',body,status=403,origin='https://example.org')
        self.call('transfer-report',body)
        self.call('transfer-report',body,status=409)
        with closing(s.db()) as c,c:
            self.assertEqual(r.details(c)[1]['transfers'],[dict(surface='web',ok=1,failed=0,network=2000,millis=300,saved=10345)])
            c.execute('UPDATE controls SET suspended=1')
        self.call('transfer/windows',status=403)
        with closing(s.db()) as c,c:
            c.execute('UPDATE controls SET suspended=0')
            c.execute("INSERT INTO release_channels VALUES('windows','0.7.0',1,1)")
        self.call('transfer/windows',status=409)
 def login(self,body=None,jar=None):
    data=self.call('link' if body else 'start',body,jar=jar)
    params=parse_qs(urlparse(data['authorize']).query)
    self.assertEqual(params['code_challenge_method'],['S256'])
    self.challenge=params['code_challenge'][0]
    query=urlencode(dict(state=params['state'][0],code="sample"))
    self.call("callback",status=303,query=query,jar=jar)
    self.assertIn('result='+('paired' if body else 'ready'),self.loc)
    self.call("callback",status=303,query=query,jar=jar)
    self.assertIn("invalid_state",self.loc)
 def approve(self,plan=0):
    owner=s.ROOT/'qa-owner'
    owner.write_text('admin@example.org',encoding='ascii')
    with patch.object(portal,'ADMIN_EMAIL_FILE',owner):
        return portal.operate('a'*64,dict(cmd='approve',ref=s.key(s.ISSUER+'\n'+self.user)[:20],version=1,plan=plan,planVersion=1),
            profile=dict(emailVerified=True,email='admin@example.org'))
 def paired(self):
    jar={}
    pair=self.call('pair',jar=jar)
    self.login(pair,jar={})
    self.call("finish",pair,jar=jar)
    self.call("config",jar=jar)
    return jar
 def proof(self,jar,node=1,action="open",ticket=None,counter=0,status=200,signer=None):
    if not ticket:ticket=self.call("open",dict(node=node),jar=jar)["nonce"]
    key=signer or self.keys[id(jar)]
    raw=f"CNKD-CONNECT-6\n{action}\n{ticket}\n{node}\n{counter}".encode()
    sig=key.sign(raw,padding.PKCS1v15(),hashes.SHA256())
    return self.call("device",dict(action=action,node=node,ticket=ticket,counter=counter,
        signature=s.base64.b64encode(sig).decode()),status,jar={})
 def test_account(self):
    self.login()
    with s.closing(s.db()) as con:
        self.assertEqual(con.execute('SELECT count(*) FROM applications').fetchone()[0],1)
        self.assertEqual(con.execute('SELECT count(*) FROM membership').fetchone()[0],0)
    self.assertEqual(self.call('config')['profile']['status'],'review')
    self.call('accept',{'invite':'obsolete'},404)
    self.call('invite',status=404)
    self.call('meter',status=401)
    self.call('build/android',status=403)
    self.call('build/windows',status=403)
    self.call('redeem',dict(code='public'),403)
    self.call('admin',dict(cmd='approve',ref='a'*20,version=1,plan=0),403)
    self.approve()
    self.assertEqual(self.call('config')['profile']['status'],'pending')
    with patch.object(s.releases,"load",return_value=({},{})):self.call('build/windows')
    with s.closing(s.db()) as con,con: con.execute("UPDATE membership SET expires=?,source=?",(s.now()+100,portal.seal('https://vpn.cnkd.fun/sample')))
    self.assertEqual(self.call('config')['profile']['status'],'active')
    self.call('invite',status=404)
    self.call('logout')
    self.call('config',status=401)
    self.user='second';self.login()
    self.assertEqual(self.call('config')['profile']['status'],'review')
    self.approve()
    with s.closing(s.db()) as con,con: con.execute("UPDATE membership SET expires=1")
    self.assertEqual(self.call('config')['profile']['status'],'expired')
    self.block=True
    self.call('config',status=401)
    self.assertFalse(self.call('status')['signedIn'])
 def test_pair(self):
    pair=self.call('pair')
    second={}
    self.call('finish',pair,400,jar=second)
    self.call('link',dict(ticket=pair['ticket'],pin=""),400,jar=second)
    self.login(pair,jar=second)
    self.assertFalse(self.call('status',jar=second)['signedIn'])
    self.call('finish',pair)
    self.assertTrue(self.call('status')['signedIn'])
    self.call('finish',pair,400)
 def test_closed(self):
    self.call('start',status=403,origin="https://example.org")
    self.call('start')
    self.call('callback',status=303,query='state=wrong&code=x')
    self.assertIn("invalid_state",self.loc)
    s.APP=''
    self.assertFalse(self.call('status')['enabled'])
    self.call('start',status=503)
    self.assertFalse(s.allowed_source("http://vpn.cnkd.fun/"))
    self.assertFalse(s.allowed_source("https://cnkd.fun.example.org/"))
if __name__=='__main__':unittest.main()
