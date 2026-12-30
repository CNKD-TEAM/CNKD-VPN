"""Per-site gateway. Only pseudonymous counters leave this service."""
import socket,ipaddress,os,json,signal,subprocess,time,sys,ssl,http.client,re
from pathlib import Path
from contextlib import closing
BASE=Path('/var/lib/cnkd-edge')
CORE='/opt/cnkd-edge/xray'
STATE=BASE/'outbox.json'
METRICS=28718
# Reject private, metadata, management, mail and self-addressed connections after resolution.
DENY=['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16',
      '172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.168.0.0/16','198.18.0.0/15',
      '198.51.100.0/24','203.0.113.0/24','224.0.0.0/4','240.0.0.0/4','::/0',
      '192.0.2.102/32','192.0.2.101/32','192.0.2.103/32']
def configuration(desired):
    users=[dict(email=('daily-' if u.get('daily') else '')+u['id'],password=u['psk']) for u in desired['users']]
    assert users and desired['port']==28443
    rules=[dict(type='field',user=[cfg['email']],sourceIP=[str(ipaddress.IPv4Address(lease['peer']))+'/32'],outboundTag='eligible')
           for cfg,lease in zip(users,desired['users'])]
    rules.append(dict(type='field',inboundTag=['qingyang'],outboundTag='deny'))
    return dict(log=dict(loglevel='none',access='none',error='none'),stats={},
        metrics=dict(listen='127.0.0.1:'+str(METRICS)),
        policy=dict(levels={'0':dict(statsUserUplink=True,statsUserDownlink=True,handshake=5,connIdle=240)}),
        inbounds=[dict(listen='0.0.0.0',port=desired['port'],protocol='shadowsocks',tag='qingyang',
            settings=dict(method='2022-blake3-aes-128-gcm',password=desired['master'],clients=users,network='tcp,udp'))],
        routing=dict(domainStrategy='AsIs',rules=rules),
        outbounds=[dict(protocol='blackhole',tag='deny'),dict(protocol='freedom',tag='eligible',settings=dict(domainStrategy='ForceIPv4',
            firewall=[dict(action='block',ip=DENY),dict(action='block',port='22,23,25,135-139,445,465,587,2525,28443,28718')]))])
def persist():
    temp=STATE.with_suffix('.new')
    with temp.open('w') as f:
        json.dump(queue,f);f.flush();os.fsync(f.fileno())
    os.replace(temp,STATE)
    fd=os.open(BASE,os.O_RDONLY)
    try:os.fsync(fd)
    finally:os.close(fd)
def record():
    if not proc or proc.poll() is not None:return
    with closing(http.client.HTTPConnection('127.0.0.1',METRICS,timeout=1.5)) as h:
        h.request('GET','/debug/vars')
        stats=json.loads(h.getresponse().read(1024*1024))['stats']['user']
    for key,row in stats.items():
        key=key.removeprefix('daily-')
        if not re.fullmatch('[0-9a-f]{24}',key):continue
        for i,d in enumerate(('uplink','downlink')):
            total=int(row.get(d,0))
            old=offsets.get((key,i),0)
            if total>old:
                queue['next'].setdefault(key,[0,0])[i]+=total-old
                offsets[key,i]=total
def terminate():
    global proc,active
    if proc is None:return
    if proc.poll() is None:
        try:record();persist()
        except Exception:print('Final sample unavailable',flush=True)
        proc.terminate()
        try:proc.wait(timeout=2)
        except subprocess.TimeoutExpired:proc.kill();proc.wait()
    proc=None;active=None;offsets.clear()
def ensure(desired):
    global proc,active,deadline
    users=desired['users']
    if not users:terminate();return
    deadline=time.monotonic()+min(35,desired['ttl'],min(u['expires'] for u in users)-desired['ts'])
    cfg=configuration(desired)
    if proc and proc.poll() is None and active==cfg:return
    terminate()
    proc=subprocess.Popen([CORE,'run','-c','stdin:','-format','json'],stdin=subprocess.PIPE,
                            stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    proc.stdin.write(json.dumps(cfg).encode());proc.stdin.close()
    for i in range(26):
        time.sleep(0.1)
        if proc.poll() is not None:break
        try:record()
        except Exception:continue
        active=cfg
        return
    terminate();raise RuntimeError('Gateway start failed')
class Control(http.client.HTTPSConnection):
    def connect(self):
        # Retain normal hostname verification and SNI even for the local origin.
        if not direct:return super().connect()
        sock=socket.create_connection((direct,443),timeout=2)
        try:
            sock.settimeout(self.timeout)
            self.sock=self._context.wrap_socket(sock,server_hostname=self.host)
        except Exception:
            sock.close();raise

def request(path,body):
    global channel,direct
    if not channel:channel=Control('vpn.cnkd.fun',443,timeout=6,context=tls)
    try:
        channel.request('POST','/api/connect/'+path,json.dumps(body),{'Content-Type':'application/json','X-CNKD-Edge':site['token']})
        r=channel.getresponse()
        payload=r.read(32769)
        if r.status!=200 or len(payload)>32768:raise RuntimeError('Gateway '+path+' status '+str(r.status))
        return json.loads(payload)
    except Exception:
        channel.close();channel=None
        if site['id']!=1:direct=None if direct else '192.0.2.101'
        raise

def watch(remaining):
    if proc and proc.poll() is not None:return True
    applied=[u['email'].removeprefix('daily-') for u in active['inbounds'][0]['settings']['clients']] if active else []
    ms=int(1000*min(4.2,max(0,remaining-.12)))
    return request('watch',dict(id=site['id'],installed=applied,seq=queue['seq'],wait=ms))['sync']

def sync():
    global fault
    if proc and proc.poll() is not None:fault=True;terminate()
    if proc:
        try:record()
        except Exception:fault=True;terminate()
    if not queue.get('sending'):
        queue['sending']=dict(id=site['id'],seq=queue['seq']+1,usage=queue['next'],
            health='error' if fault else ('ready' if active else 'idle'),
            count=len(active['inbounds'][0]['settings']['clients']) if active else 0)
        queue['next']={}
    persist()
    desired=request('edge',queue['sending'])
    if desired['ack']!=queue['sending']['seq'] or abs(time.time()-desired['ts'])>15:raise ValueError('stale')
    queue['seq']=desired['ack'];queue['sending']=None;persist()
    try:ensure(desired);fault=False
    except Exception:fault=True;raise
def stop(*_):
    global running
    running=False
if __name__=='__main__':
    os.umask(0o077)
    site=json.loads(Path('/etc/cnkd-edge/site.json').read_text())
    tls=ssl.create_default_context()
    channel=None
    direct={1:'127.0.0.1',3:'192.0.2.101'}.get(site['id'])
    running=True;active=proc=None;deadline=0;offsets={};fault=False
    queue=json.loads(STATE.read_text()) if STATE.exists() else dict(seq=0,next={})
    signal.signal(signal.SIGTERM,stop);signal.signal(signal.SIGINT,stop)
    next_run=0;fails=0;listening=False
    try:
        while running:
            if active and time.monotonic()>=deadline:terminate()
            if time.monotonic()>=next_run:
                next_run=time.monotonic()+5
                try:
                    sync()
                    if fails:print('Control restored',flush=True)
                    fails=0
                except Exception as e:
                    fails+=1
                    if fails in (1,4) or fails%60==0:
                        print('Retrying',str(e) if isinstance(e,RuntimeError) else type(e).__name__,flush=True)
            left=next_run-time.monotonic()
            if active:left=min(left,deadline-time.monotonic()-6.4)
            if running and not fails and left>.45:
                try:
                    refresh=watch(left)
                    if not listening:print('Ready confirmations active',flush=True);listening=True
                    if refresh:
                        next_run=0
                        time.sleep(.055)
                    continue
                except Exception:
                    if listening:print('Ready confirmations reconnecting',flush=True);listening=False
                    # Continue the normal metering loop if notifications are unavailable.
                    time.sleep(min(.5,max(0,next_run-time.monotonic())))
            else:time.sleep(.1)
    finally:
        terminate();persist()

