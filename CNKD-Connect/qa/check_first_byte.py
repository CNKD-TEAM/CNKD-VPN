"""Loopback TLS only. Fragmented status, held-back headers, missing body, host validation."""
from pathlib import Path
from tempfile import TemporaryDirectory
import datetime as dt, socket, ssl, subprocess, sys, time
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization as enc
from cryptography.hazmat.primitives.asymmetric import rsa

qa=Path(__file__).resolve().parent
tools=Path(sys.argv[1])
java=tools/'jdk4py/java-runtime/bin/java.exe'
def header(sock):
    buf=bytearray()
    while not buf.endswith(b'\r\n\r\n'):
        b=sock.recv(1)
        assert b and len(buf)<8192
        buf+=b
    return bytes(buf)
with TemporaryDirectory() as directory,socket.socket() as listener:
    tmp=Path(directory)
    subprocess.run([java,'-jar',tools/'ecj.jar','-source','8','-target','8','-nowarn','-d',tmp,
                    qa/'FirstByteCheck.java',qa.parent/'android/FirstByte.java'],check=True)
    key=rsa.generate_private_key(public_exponent=65537,key_size=2048)
    name=x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME,'example.test')])
    now=dt.datetime.now(dt.timezone.utc)
    cert=(x509.CertificateBuilder().subject_name(name).issuer_name(name).serial_number(x509.random_serial_number())
        .public_key(key.public_key()).not_valid_before(now-dt.timedelta(minutes=5)).not_valid_after(now+dt.timedelta(hours=1))
        .add_extension(x509.SubjectAlternativeName([x509.DNSName('example.test')]),False).sign(key,hashes.SHA256()))
    (tmp/'host.pem').write_bytes(cert.public_bytes(enc.Encoding.PEM))
    (tmp/'test.pem').write_bytes(key.private_bytes(enc.Encoding.PEM,enc.PrivateFormat.PKCS8,enc.NoEncryption()))
    ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(tmp/'host.pem',tmp/'test.pem')
    listener.bind(('127.0.0.1',0));listener.listen(1);listener.settimeout(7)
    proc=subprocess.Popen([java,'-cp',str(tmp),'fun.cnkd.qingyang.FirstByteCheck',str(listener.getsockname()[1]),tmp/'host.pem'])
    try:
        for code in (200,204,403,429,302,503,0):
            if code==204:ctx.maximum_version=ssl.TLSVersion.TLSv1_2
            with listener.accept()[0] as client:
                client.settimeout(4)
                assert header(client).startswith(b'CONNECT '+(b'wrong.' if not code else b'')+b'example.test:443 HTTP/1.1\r\n')
                client.sendall(b'HTTP/1.1 200 Connection established\r\n\r\n')
                try:
                    with ctx.wrap_socket(client,server_side=True) as sealed:
                        req=header(sealed)
                        assert code and req.startswith(b'GET /check HTTP/1.1\r\nHost: example.test\r\n')
                        assert b'Cookie:' not in req
                        time.sleep(.08);sealed.sendall(b'H')
                        time.sleep(.50);sealed.sendall(('TTP/1.1 %d '%code).encode())
                        # Never send headers or body. The client must finish on the status prefix.
                        assert not sealed.recv(1)
                except (ssl.SSLError,ConnectionError,AssertionError):
                    if code:raise
        assert proc.wait(6)==0
    finally:
        if proc.poll() is None:proc.terminate()
        proc.wait()

