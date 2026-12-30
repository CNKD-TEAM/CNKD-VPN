"""One individually revocable URL per member. Only the proxies section is accepted."""
import json, re, yaml
from contextlib import closing
import server as s
import portal as p
PREFIX="/api/connect/sub/"
FIELDS=set("name type server port username password cipher uuid network servername sni udp tls alpn alterId flow client-fingerprint fingerprint reality-opts public-key short-id ws-opts path headers Host grpc-opts grpc-service-name packet-encoding udp-relay-mode obfs obfs-password".split())
def check(ok):
    s.demand(ok,400,"bad_yaml")
class UniqueLoader(yaml.SafeLoader):
    def construct_mapping(self,node,deep=False):
        values=super().construct_mapping(node,deep=deep)
        check(len(node.value)==len(values))
        return values
def clean(obj,level=0,key=""):
    check(level<=5)
    if isinstance(obj,dict):
        check(all(isinstance(k,str) and k in FIELDS for k in obj))
        return {k:clean(v,level+1,k) for k,v in obj.items()}
    if isinstance(obj,list):
        check(key=="alpn" and len(obj)<=10)
        return [clean(i,level+1) for i in obj]
    if key in ("port","alterId"):check(type(obj) is int and 0<=obj<=65535)
    elif key in ("tls","udp"):check(type(obj) is bool)
    else:check(isinstance(obj,str) and len(obj)<=1024 and all(ord(c)>=32 and ord(c)!=127 for c in obj))
    return obj
def parse(text):
    try:
        check(isinstance(text,str) and 0<len(text.encode())<=65536)
        level=0
        for i,e in enumerate(yaml.parse(text,Loader=yaml.SafeLoader)):
            check(i<=10000 and not isinstance(e,yaml.events.AliasEvent) and not getattr(e,"tag",None))
            if isinstance(e,yaml.events.CollectionStartEvent):level+=1
            elif isinstance(e,yaml.events.CollectionEndEvent):level-=1
            check(level<=10)
        data=yaml.load(text,Loader=UniqueLoader)
        check(isinstance(data,dict) and set(data)=={"proxies"})
        nodes=data["proxies"]
        check(isinstance(nodes,list) and 1<=len(nodes)<=64)
        labels=set("direct reject global pass compatible reject-drop 青阳线路".split())
        for node in nodes:
            check(isinstance(node,dict))
            clean(node)
            name=node["name"]
            check(name==name.strip() and 0<len(name)<=64 and "," not in name and name.casefold() not in labels)
            labels.add(name.casefold())
            check(node["type"] in ["ss","trojan","vless","vmess","hysteria2","socks5","http"])
            check(re.fullmatch(r"[a-zA-Z0-9.:\-]{1,253}",node["server"]) and node["port"]>0)
        profile={"proxies":nodes,"proxy-groups":[{"name":"青阳线路","type":"select","proxies":[n["name"] for n in nodes]}],
                 "rules":["MATCH,青阳线路"],"allow-lan":False}
        serialized=yaml.safe_dump(profile,allow_unicode=True,sort_keys=False,width=4096)
        check(len(serialized.encode())<=131072)
        return serialized
    except (yaml.YAMLError,KeyError,TypeError,ValueError,AttributeError,OverflowError,RecursionError):
        raise s.Reject(400,"bad_yaml") from None
def install(c,sub,profile):
    encoded=parse(profile)
    token=s.random()
    source=s.HOST+PREFIX+token
    fingerprint=s.key(encoded)
    s.demand(not c.execute("SELECT 1 FROM hosted WHERE fingerprint=? AND subject<>?",(fingerprint,sub)).fetchone(),409,"in_use")
    c.execute("INSERT OR REPLACE INTO hosted(subject,digest,payload,fingerprint) VALUES(?,?,?,?)",
              (sub,s.key(token),p.seal(encoded),fingerprint))
    c.execute("UPDATE membership SET source=?,revision=revision+1 WHERE subject=?",(p.seal(source),sub))
def download(route,headers=None):
    import fleet
    t=route[len(PREFIX):]
    s.demand(re.fullmatch(r"[A-Za-z0-9_-]{43}",t),404,"not_found")
    with closing(s.db()) as c,c:
        c.execute("BEGIN IMMEDIATE")
        fleet.reset(c,s.now())
        r=c.execute("""SELECT h.payload,m.source,m.expires,m.subject FROM hosted h JOIN membership m ON h.subject=m.subject
            JOIN controls b ON b.subject=m.subject WHERE h.digest=? AND b.suspended=0 AND m.expires>?""",(s.key(t),s.now())).fetchone()
        s.demand(r and p.unseal(r["source"])==s.HOST+route,404,"not_found")
        sub=r["subject"]
        s.demand(not fleet.depleted(c,sub),404,"not_found")
        if headers is not None and fleet.managed(c,sub):
            m=fleet.balance(c,sub)
            headers.extend([("subscription-userinfo",f"upload={m['up']}; download={m['down']}; total={m['quota']*10**9}"+("" if fleet.perpetual(c,sub) else f"; expire={r['expires']}")),
                            ("profile-update-interval","1")])
        return p.unseal(r["payload"]).encode()

