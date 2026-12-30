"""Install the byte budget writer into a clean checkout of Xray v26.12.22."""
from pathlib import Path
from shutil import copyfile
here=Path(__file__).resolve().parent
root=Path('app/dispatcher')
f=root/'default.go'
s=f.read_text()
needle='\treturn inboundLink, outboundLink'
hook='''\tif user != nil {
        inboundLink.Writer=guardWriter(user.Email,inboundLink.Writer)
        outboundLink.Writer=guardWriter(user.Email,outboundLink.Writer)
    }
'''
assert s.count(needle)==1
if 'guardWriter(' not in s:
    f.write_text(s.replace(needle,hook+needle))
for name in ('quota.go','quota_test.go'):
    copyfile(here/name,root/name)

