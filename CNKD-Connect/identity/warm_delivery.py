"""Warm and verify immutable encrypted assets through the configured public CDN."""
import sys,json,time,concurrent.futures,requests,hashlib,collections,re
from pathlib import Path
def warm(folder):
    blocks=[]
    for f in folder.glob('*.plan'):
        blocks.extend(c['id'] for c in json.loads(f.read_bytes())['chunks'])
    assert blocks and all(re.fullmatch('[0-9a-f]{64}',i) for i in blocks)
    def visit(i):
        for attempt in range(3):
            try:
                r=requests.get('https://vpn.cnkd.fun/assets/qy.'+i+'.bin',timeout=(7,30),allow_redirects=False)
                if r.status_code==200 and hashlib.sha256(r.content).hexdigest()==i:
                    return r.headers.get('EO-Cache-Status','unknown')
            except requests.RequestException:pass
            time.sleep(attempt+1)
        return 'failed'
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        stats=collections.Counter(pool.map(visit,blocks))
        print('Warm-up response',dict(stats),flush=True)
        if stats['failed']:raise RuntimeError('incomplete warm-up')
        print('Verification sample',dict(collections.Counter(pool.map(visit,blocks[::10]))),flush=True)
if __name__=='__main__':warm(Path(sys.argv[1]))
