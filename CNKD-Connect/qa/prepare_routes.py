"""Generate both clients' embedded IPv4 list from the same APNIC delegated report."""
from pathlib import Path
import ipaddress as ip
import sys
source = Path(sys.argv[1]).read_text(encoding='ascii')
networks = []
for line in source.splitlines():
    if not line.startswith('apnic|CN|ipv4|'):
        continue
    _,_,_,first,n,_,status,*rest = line.split('|')
    if status in ('allocated','assigned'):
        start = ip.IPv4Address(first)
        networks.extend(ip.summarize_address_range(start, start+int(n)-1))
networks = list(ip.collapse_addresses(networks))
if not 2000 < len(networks) < 20000 or any(n.prefixlen < 8 for n in networks):
    raise ValueError('Check APNIC feed')
for addr, result in [('114.114.114.114',True),('223.5.5.5',True),('1.1.1.1',False),('8.8.8.8',False),('127.0.0.1',False)]:
    assert any(ip.IPv4Address(addr) in n for n in networks)==result
out=Path(__file__).resolve().parents[1]/'android'/'cn-ipv4.txt'
out.write_text(''.join(str(n)+'\n' for n in networks),encoding='ascii',newline='\n')
print(next(l for l in source.splitlines() if l.startswith('2|apnic|')),len(networks),'networks',out.stat().st_size,'bytes')
