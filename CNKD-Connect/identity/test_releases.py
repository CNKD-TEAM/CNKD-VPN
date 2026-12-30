import unittest,base64,json,tempfile
from unittest.mock import patch
from pathlib import Path
from contextlib import closing
from cryptography.hazmat.primitives.asymmetric import rsa,padding
from cryptography.hazmat.primitives import hashes
import server as s
import releases as r

class Channels(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        path=Path(tmp.name)
        key=rsa.generate_private_key(public_exponent=65537,key_size=2048)
        b64=lambda b:base64.b64encode(b).decode()
        for obj,k,v in [(r,'MODULUS',b64(key.public_key().public_numbers().n.to_bytes(256,'big'))),
                        (r,'ROOT',path),(s,'ROOT',path),(s.p,'ADMIN_EMAIL_FILE',path/'owner')]:
            ctx=patch.object(obj,k,v);ctx.start();self.addCleanup(ctx.stop)
        (path/'owner').write_text('test@example.org')
        for v in ['0.7.0','0.8.0','0.10.0']:
            payload=json.dumps(dict(platform='windows',version=v,sha256='a'*64,size=4096,notes='测试')).encode()
            env=dict(payload=b64(payload),signature=b64(key.sign(payload,padding.PKCS1v15(),hashes.SHA256())))
            (path/('windows-'+v+'.json')).write_text(json.dumps(env))
    def test_publication(self):
        def change(version,revision,pause=0):
            s.p.operate("a"*64,dict(cmd='release',platform='windows',release=version,revision=revision,pause=pause),
                            profile=dict(emailVerified=True,email="test@example.org"))
        with closing(s.db()) as c:
            self.assertEqual(r.manifest(c,'windows')['version'],'0.7.0')
            self.assertEqual(r.details(c)[1]['packages'][0]['version'],'0.10.0')
            change('0.8.0',0)
            self.assertEqual(r.manifest(c,'windows')['version'],'0.8.0')
            with self.assertRaises(s.Reject):change('0.7.0',1)
            with self.assertRaises(s.Reject):change('0.10.0',0)
            with self.assertRaises(s.Reject):change('1.0.0',1)
            change('0.8.0',1,1)
            self.assertTrue(r.manifest(c,'windows')['paused'])
            with self.assertRaises(s.Reject):r.build(c,'windows',{},'')
            change('0.8.0',2)
            self.assertEqual(r.build(c,'windows',{},''),'CNKD-Qingyang-0.8.0-Windows-x64.zip')
    def test_signature(self):
        target=r.ROOT/'windows-0.7.0.json'
        raw=json.loads(target.read_text())
        raw['payload']=base64.b64encode(b'{}').decode()
        target.write_text(json.dumps(raw))
        with self.assertRaises(s.Reject):r.load('windows','0.7.0')
        with self.assertRaises(s.Reject):r.load('windows','../')

