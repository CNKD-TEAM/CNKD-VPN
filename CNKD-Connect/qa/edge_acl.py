"""Offline loopback proof that an identical temporary connection is denied on an unapproved source.
Run with the installed Xray build and an explicitly selected release's agent.py. No live state or secrets."""
import sys,os,time,json,base64,subprocess,threading,socket,importlib.util
from contextlib import contextmanager
spec=importlib.util.spec_from_file_location("local_agent",sys.argv[1])
agent=importlib.util.module_from_spec(spec);spec.loader.exec_module(agent)
def port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        return sock.getsockname()[1]
def secret():return base64.b64encode(os.urandom(16)).decode()
@contextmanager
def process(config):
    p=subprocess.Popen([agent.CORE,"run","-c","stdin:","-format","json"],stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        p.stdin.write(json.dumps(config).encode());p.stdin.close()
        time.sleep(.45)
        assert p.poll() is None,"configuration rejected"
        yield
    finally:
        if p.poll() is None:p.terminate()
        p.wait(timeout=3)
def echo(s,udp):
    try:
        while True:
            if udp:
                data,addr=s.recvfrom(128);s.sendto(data,addr)
            else:
                c,addr=s.accept()
                with c:c.sendall(c.recv(128))
    except OSError:return
tcp=socket.socket();tcp.bind(("127.0.0.1",0));tcp.listen(4)
echo_port=tcp.getsockname()[1]
udp=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);udp.bind(("127.0.0.1",echo_port))
for sock,is_udp in ((tcp,False),(udp,True)):threading.Thread(target=echo,args=(sock,is_udp),daemon=True).start()
test_port=port();local=port()
master,psk=secret(),secret()
target=dict(address="127.0.0.1",port=test_port,method="2022-blake3-aes-128-gcm",password=master+":"+psk)
client=dict(log=dict(loglevel="none"),inbounds=[dict(protocol="dokodemo-door",listen="127.0.0.1",port=local,settings=dict(address="127.0.0.1",port=echo_port,network="tcp,udp"))],outbounds=[dict(protocol="shadowsocks",settings=target)])
def check(kind):
    try:
        with socket.socket(socket.AF_INET,kind) as sock:
            sock.settimeout(2);sock.connect(("127.0.0.1",local))
            b=os.urandom(24);sock.sendall(b)
            return sock.recv(48)==b
    except OSError:return False
for ip,expected in (("127.0.0.1",True),("127.0.0.2",False)):
    srv=agent.configuration(dict(master=master,port=28443,users=[dict(id="a"*24,psk=psk,peer=ip)]))
    srv["inbounds"][0].update(listen="127.0.0.1",port=test_port)
    srv.pop("metrics")
    # Replace only the destination policy on this isolated instance so our local echo service is reachable.
    srv["outbounds"][1]["settings"]=dict(firewall=[dict(action="allow",ip=["127.0.0.1/32"],port=str(echo_port)),dict(action="block",ip=["0.0.0.0/0","::/0"])])
    with process(srv),process(client):
        result=[check(kind) for kind in (socket.SOCK_STREAM,socket.SOCK_DGRAM)]
        assert result==[expected,expected],(result,expected)
        print("Loopback TCP + UDP", "permitted" if expected else "rejected with same credentials, wrong source")

