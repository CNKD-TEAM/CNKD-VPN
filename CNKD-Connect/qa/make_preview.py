"""Offline, sandboxed review of the actual candidate UI with local fixtures."""
from pathlib import Path
import re,base64,json
qa=Path(__file__).resolve().parent
root=qa.parents[1]
web=root/'CNKD-Web'
assets=web/'dist/assets'
read=lambda p:p.read_text(encoding='utf8')
html=read(web/'dist/app/index.html')
def data(m):
    f=assets/Path(m.group(0)).name
    return 'data:image/'+f.suffix[1:]+';base64,'+base64.b64encode(f.read_bytes()).decode('ascii')
html=re.sub(r'<link [^>]+>|<script src=.*?</script>','',html)
html=re.sub(r'/assets/[-\w.]+\.(?:webp|png)',data,html)
css=read(next(assets.glob('*.css')))
css=re.sub(r'coast\.\w+\.webp',data,css)
html=html.replace('</head>','<style>'+css+'</style></head>')
js='\n;'.join(read(web/'src'/p) for p in ['curve.js','site.js','network-ui.js','experience.js','insights.js','connection.js','profiles.js','account.js'])
js=re.sub(r'\blocalStorage\b','demoStorage',js)
js=re.sub(r'\bnavigator\b','demoNavigator',js)
js=re.sub(r'\bfetch\(','demoFetch(',js)
js=js.replace('const offline=location.protocol===\'file:\'','const offline=false')
js=js.replace("if(active>=0&&!confirm(","if(false&&!confirm(")
js=js.replace('insights.feed(session.account,profile)',"""if(!seeded){seeded=true;for(const historyPoint of samples)insights.feed(session.account,historyPoint)}
  insights.feed(session.account,profile)""")
script='const demo=__PARAMS__;let seeded=false;\n'+read(qa/'preview-bridge.js')+'\n;'+js
assert '</script' not in script and '__PARAMS__' in script
html=html.replace('</body>','<script>'+script+'</script></body>')
security="""<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">"""
html=html.replace('<head>','<head>'+security)
template=r'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src 'self' about:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>CNKD 青阳网络代理 · 本地交互预览</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#e4edf9;color:#162b4d;font:14px 'Segoe UI','Microsoft YaHei UI',sans-serif;height:100dvh;display:flex;flex-direction:column;overflow:hidden}body.dark{background:#080f1d}
header,section,nav,aside{display:flex;align-items:center;gap:10px}
header{padding:11px 2vw;background:#112643;color:#e4efff;flex-wrap:wrap;justify-content:space-between;box-shadow:0 1px 6px #082a4f18}
b{font-size:16px;letter-spacing:.03em}small{font-size:12px;color:#b6c9e3}aside{align-items:start;flex-direction:column;gap:1px}
section,nav{gap:5px}
button,select{font:inherit;border:none;color:inherit;background:#233d5c;padding:8px 13px;border-radius:8px;cursor:pointer;min-height:35px}
button:hover,select:hover{background:#2d4e76}button[aria-pressed=true]{background:#e3efff;color:#0956c3;font-weight:600}button:focus-visible,select:focus-visible,a:focus-visible{outline:3px solid #68cfff;outline-offset:2px}
a{color:#cde1ff;text-decoration:none;font-size:13px;padding:6px}a:hover{color:white;text-decoration:underline}
main{flex:1;min-height:0;display:grid;place-items:center;padding:16px;background:radial-gradient(ellipse at 50% 20%,#679ee533,transparent 70%)}
iframe{border:none;border-radius:17px;height:100%;width:min(100%,1440px);box-shadow:0 9px 40px #0e2a511e;background:white;min-height:0;min-width:0}
.mobile iframe{width:min(100%,393px);max-height:852px;outline:6px solid #0c192b;border-radius:24px}
@media(max-width:1050px){header{padding:9px 13px}nav{width:100%;justify-content:center}nav a{padding:1px 10px}}
@media(max-width:640px){header{gap:7px}aside{flex-direction:row;align-items:center;justify-content:space-between;width:100%}b{font-size:13px}small{font-size:10px}button,select{font-size:12px;padding:4px 7px;min-height:31px}section{flex-wrap:wrap;justify-content:center;width:100%}main{padding:0}.mobile iframe,iframe{border-radius:0;outline:none}nav a{font-size:12px}}
</style></head>
<body><header><aside><b>青阳 · 交互预览</b><small>模拟网卡与线路，断开后可切换接管方式</small></aside>
<section><button id="pc">Windows</button><button id="phone">Android</button>
<select id="mode" aria-label="体验场景"><option value="live">已连接</option><option value="first">首次连接</option><option value="upgrade">更新后启动</option><option value="retry">网络中断</option></select>
<button id="appearance">深色</button><button id="restart" title="保留本次偏好并重新启动模拟客户端">模拟重启</button><button id="reset" title="清空模拟偏好并重新开始">重播</button></section>
<nav><a href="CNKD-Web/offline/index.html" target="_blank" rel="noopener">官网</a><a href="CNKD-青阳网络代理-会员演示.html" target="_blank" rel="noopener">会员中心</a><a href="CNKD-青阳网络代理-运营后台演示.html" target="_blank" rel="noopener">运营后台 ↗</a></nav></header>
<main><iframe sandbox="allow-scripts" title="青阳客户端模拟界面"></iframe></main>
<script>
const page=__CONTENT__,get=s=>document.querySelector(s),fr=get('iframe')
let mobile=innerWidth<700,dark=false
function render(saved){
 document.body.classList.toggle('mobile',mobile)
 get('#pc').setAttribute('aria-pressed',!mobile)
 get('#phone').setAttribute('aria-pressed',mobile)
 const params=JSON.stringify({mobile,dark,mode:get('#mode').value,saved}).replaceAll('<','\\u003c')
 fr.srcdoc=page.replace('__PARAMS__',()=>params)
}
get('#pc').onclick=()=>{mobile=false;render()}
get('#phone').onclick=()=>{mobile=true;render()}
get('#mode').onchange=get('#reset').onclick=()=>render()
get('#restart').onclick=()=>fr.contentWindow.postMessage('restart','*')
get('#appearance').onclick=()=>fr.contentWindow.postMessage('theme','*')
addEventListener('message',e=>{
 if(e.source!==fr.contentWindow)return
 if(Array.isArray(e.data?.saved)){render(e.data.saved);return}
 if(typeof e.data?.dark!=='boolean')return
 dark=e.data.dark;document.body.classList.toggle('dark',dark);get('#appearance').textContent=dark?'浅色':'深色'
})
render()
</script></body></html>'''
html=html.replace('</script></body>',"""
const reportTheme=()=>parent.postMessage({dark:document.documentElement.classList.contains('night')},'*')
new MutationObserver(reportTheme).observe(document.documentElement,{attributes:true,attributeFilter:['class']})
addEventListener('message',e=>{if(e.source===parent&&e.data==='theme')toggle.click()})
reportTheme()
</script></body>""")
dest=root/'青阳客户端交互预览.html'
dest.write_text(template.replace('__CONTENT__',json.dumps(html,ensure_ascii=False).replace('<',r'\u003c')),encoding='utf8')
print('Standalone demo',dest.stat().st_size)

