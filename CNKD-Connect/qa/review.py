"""Build a standalone, non-networked preview using disposable fixtures."""
import base64, json, re, sys, subprocess
from pathlib import Path
root=Path(__file__).resolve().parents[2]
web=root/'CNKD-Web'/'dist'
def fixture():
    cmd=json.dumps(dict(route='admin',cmd='overview'))+'\n'
    result=subprocess.run([sys.executable,'-B',str(Path(__file__).with_name('local_fixture.py'))],input=cmd,text=True,check=True,capture_output=True)
    status,data=json.loads(result.stdout)
    assert status==200
    return data
def inline(m):
    f=web/m.group(0).lstrip('/')
    return "data:image/"+f.suffix[1:]+";base64,"+base64.b64encode(f.read_bytes()).decode()
html=(web/'admin/index.html').read_text(encoding='utf8')
html=re.sub(r'/assets/[-\w.]+\.(?:png|webp)',inline,html)
html=re.sub(r'<link rel="stylesheet"[^>]+>',lambda m:'<style>'+next((web/'assets').glob('*.css')).read_text(encoding='utf8')+'</style>',html)
html=re.sub(r'<script src=.*?</script>','',html)
html=html.replace('<head>',"""<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">""")
html=html.replace('授权管理员','本地演示 · 模拟数据').replace('运营后台 <svg','本地演示 <svg').replace('href="/" class="opsWord"','href="#" class="opsWord"')
html=html.replace('class="opsMain">','class="opsMain"><div style="background:#fff3d9;color:#744213;text-align:center;padding:7px 12px;font-size:13px">本地演示 · 所有数据均为虚构，刷新后重置。请勿填写真实个人资料或订阅。</div>')
src=root/'CNKD-Web'/'src'
js=(src/'site.js').read_text(encoding='utf8').split("if(page==='download'||page==='guide')")[0]
js+=(src/'network-ui.js').read_text(encoding='utf8')+'\n'
js+=(src/'ops.js').read_text(encoding='utf8')
start=js.index(' const api=')
end=js.index(' const fault=',start)
demo=r"""
 const sample=__FIXTURE__
 sample.plans.push({id:4,version:1,name:"青阳 · 长期全节点",quota:50,days:0,cents:0,published:1,priority:0,tagline:"每日 50 GB",badge:"全节点"})
 const api=async x=>{
   const {cmd,ref,id}=x,r=sample.users.find(u=>u.ref===ref)
   const time=Math.floor(Date.now()/1000)
   const p=sample.plans.find(p=>p.id===x.plan)
   const codes=[]
   if(cmd==='release'){
    const channel=sample.releases.find(c=>c.platform===x.platform)
    Object.assign(channel,{version:x.release,paused:x.pause,revision:channel.revision+1})
    sample.log.unshift({ts:time,verb:x.pause?'暂停客户端推送':'发布客户端',actor:'demo',note:x.platform+' · '+x.release})
   }
   if(cmd==='logoutMember')r.demoSignedOut=true
   if(cmd==='detail')return {logins:{count:r.demoSignedOut?0:1,latest:r.demoSignedOut?null:time+12*86400},devices:r.devices||[],samples:r.samples||[],history:r.plan?[{ts:r.joined,plan:r.plan,via:r.via,days:30}]:[]}
   if(cmd==='blockDevice'||cmd==='restoreDevice')r.devices.find(d=>d.id===x.device).blocked=cmd==='blockDevice'
   if(cmd==='reveal')return {email:r.username+'@example.org'}
   const a=sample.applications.find(o=>o.ref===ref)
   if(cmd==='applicationEmail')return {email:'applicant@example.org'}
   if(cmd==='reject')Object.assign(a,{status:'declined',version:a.version+1,reviewed:time})
   if(cmd==='approve'){
    sample.applications=sample.applications.filter(o=>o.ref!==ref)
    sample.users.unshift({...a,joined:time,seen:time,status:p?'active':'pending',assigned:!!p,daily:!!p,revision:1,
     plan:p?.name,quota:p?.quota,expires:p?253402214400:0,version:0})
    sample.trend.at(-1).joined++
   }
   if(cmd==='plan'){
    const target=sample.plans.find(i=>i.id===id)||{id:sample.plans.length+1,version:0}
    Object.assign(target,{tagline:x.tagline,badge:x.badge,priority:x.priority,name:x.name,days:x.days,published:x.published,quota:x.quota,cents:Math.round(Number(x.price)*100),version:target.version+1})
    if(!id)sample.plans.unshift(target)
    sample.plans.sort((a,b)=>b.published-a.published||a.priority-b.priority||b.id-a.id)
   }
   if(cmd==='node'){
    const target=sample.nodes.find(n=>n.id===id)||{id:sample.nodes.length+1,version:0,readings:[]}
    if(['name','capacity','region','status'].some(k=>target[k]!==x[k]))Object.assign(target,{sampled:null,rate:null,latency:null})
    Object.assign(target,{name:x.name,region:x.region,capacity:x.capacity,status:x.status,visible:x.visible,version:target.version+1})
    if(!id)sample.nodes.push(target)
   }
   if(cmd==='reading'){
    const node=sample.nodes.find(n=>n.id===id)
    if(node.sampled>time-x.age*60)throw Error('old_reading')
    Object.assign(node,{sampled:time-x.age*60,rate:x.rate,latency:x.latency,version:node.version+1})
    node.readings.unshift({ts:node.sampled,rate:x.rate,latency:x.latency,capacity:node.capacity})
   }
   if(cmd==='batch'){
    const bid=sample.batches.length+1
    sample.batches.unshift({id:bid,plan:p.name,label:x.label,total:x.count,days:p.days,quota:p.quota,used:0,available:x.count,expires:time+86400*x.valid})
    for(let i=0;i<x.count;i++)codes.push('DEMO-'+bid+'-'+(i+1))
    sample.totals.total+=x.count;sample.totals.available+=x.count
   }
   if(cmd==='void'){const b=sample.batches.find(b=>b.id===id);sample.totals.available-=b.available;b.available=0}
   if(cmd==='grant'){
    if(Math.round(Number(x.price)*100)!==p.cents)throw Error('bad_amount')
    if(sample.receipts.some(o=>o.reference===x.reference.toUpperCase()))throw Error('duplicate')
    r.expires=Math.max(time,r.expires)+p.days*86400;r.plan=p.name;r.quota=(r.quota||0)+p.quota;r.via='人工核款'
    sample.receipts.unshift({member:r.ref,ts:time,cents:p.cents,days:p.days,expiry:r.expires,receipt:'演示',reference:x.reference.toUpperCase()})
    sample.trend.at(-1).paid+=p.cents
   }
   if(cmd==='usage'){
    const kind=!r.sampled?'initial':x.reason?'correction':'increment'
    r.samples||=[]
    r.samples.unshift({ts:time,kind,upload:x.upload,download:x.download,delta_up:x.upload-r.upload,delta_down:x.download-r.download})
    Object.assign(r,{sampled:time,upload:x.upload,download:x.download})
   }
   if(cmd==='delivery'||cmd==='withdraw'){r.assigned=cmd==='delivery';r.revision++}
   if(cmd==='freeze')r.status='suspended'
   if(['grant','resume','delivery','withdraw'].includes(cmd))r.status=r.expires>time?r.assigned?'active':'awaiting_config':'pending'
   if(cmd!=='overview')sample.log.unshift({actor:'本地管理员',verb:$('#opTitle').textContent,member:r?.ref,note:'本地模拟',ts:time})
   sample.ts=time;expiresAt=Infinity;$('#authTime').textContent='本地演示'
   return {...structuredClone(sample),...(codes.length?{codes}:{})}
 }
""".replace('__FIXTURE__',json.dumps(fixture(),ensure_ascii=False).replace('<','\\u003c'))
js=js[:start]+demo+js[end:]
js=js[:js.index(" $('#opsExit').onclick=")]+"""
 $('#opsLogin').onclick=refresh
 $('#opsExit').onclick=()=>location.reload()
 $('#opsExit').title='重置演示'
 for(const a of all('a'))a.onclick=e=>{e.preventDefault();message('本地演示不连接线上服务')}
 refresh()
}
"""
assert 'fetch(' not in js
html=html.replace('</body>',"<script>\n"+js+"\n</script></body>")
(root/'CNKD-青阳网络代理-运营后台演示.html').write_text(html,encoding='utf8')

# Separate member preview. No login, paired browser, importer, or server endpoint.
snapshot=fixture()
demo_user=next(r for r in snapshot["users"] if r["username"]=="chenrui")
member=(web/'app/index.html').read_text(encoding='utf8')
member=re.sub(r'<link rel="(?:canonical|manifest)"[^>]*>','',member)
member=re.sub(r'/assets/[-\w.]+\.(?:png|webp)',inline,member)
member=re.sub(r'<link rel="stylesheet"[^>]+>',lambda m:'<style>'+next((web/'assets').glob('*.css')).read_text(encoding='utf8')+'</style>',member)
member=re.sub(r'<script src=.*?</script>','',member)
member=member.replace('<head>',html[html.index('<head>'):html.index('">',html.index('Content-Security-Policy'))+2])
member=member.replace('<title>账号中心','<title>本地会员演示')
member=member.replace('<main id="main">','''<main id="main"><style>
.top,footer,#adminEntry,#openClient,#login,#visitor,#cardArea{display:none!important}
.demoNote{background:#fff3d9;color:#744213;text-align:center;padding:9px 12px;font-size:13px}
.accountFrame{padding-top:18px}.accountDesk{min-height:84vh}
.demoNote button{text-decoration:underline;margin-left:14px;font-weight:600}
@media(max-width:820px){.accountLayout nav{bottom:0}}
</style><div class="demoNote">本地会员演示 · 数据为虚构示例，不连接真实服务<button type="button" id="demoDark">切换外观</button></div>''')
core=(src/'site.js').read_text(encoding='utf8').split("if(page==='download'||page==='guide')")[0]
core+=(src/'curve.js').read_text(encoding='utf8')+'\n'
core+=(src/'network-ui.js').read_text(encoding='utf8')+'\n'+(src/'insights.js').read_text(encoding='utf8')+'\n'
core+=(src/'connection.js').read_text(encoding='utf8')+'\n'
core+=(src/'profiles.js').read_text(encoding='utf8')+'\n'
app=(src/'account.js').read_text(encoding='utf8')
app=app[:app.index(' if(!native&&!offline&&window.crypto?.subtle)')]+app[app.index(' onDevice(t=>{'):]
app=app[:app.index(' async function request(')]+app[app.index(' const errorText='):]
app=app[:app.index(' function promptConnect(')]+"""
 let attempt=null
 function promptConnect(){}
 function connect(){message('本地演示只展示会员界面')}
"""+app[app.index(" $('#powerLive').onclick=connect"):]
app=app[:app.index(" const pendingExit=")]+app[app.index(" $('#planShortcut').onclick="):]
app=app[:app.index(' if(native&&!offline){\n  $(\'#releaseTools\')')]+r"""
 let recovered=false,retries=0
 const base=__SAMPLE__,server=Math.floor(Date.now()/1000)
 const samples=[[1,1440,26600],[2,1460,26600],[4,880,19230],[8,680,12500],[11,280,5320]].map(([days,upload,download],i)=>({
   ts:server-days*86400,upload,download,kind:i===0?'correction':i===4?'initial':'increment'
 }))
 samples.forEach((v,i)=>{if(v.kind==='increment'){v.delta_up=v.upload-samples[i+1].upload;v.delta_down=v.download-samples[i+1].download}})
 const me=base.user
 const profile={...me,plans:base.plans,nodes:base.nodes,ts:server,samples,expires:server+78*86400,
  sampled:samples[0].ts,upload:samples[0].upload,download:samples[0].download,
  history:[{ts:server-12*86400,via:'人工核款',plan:me.plan,days:90,quota:me.quota}]}
 for(const [i,node] of profile.nodes.entries())node.sampled=server-(i+2)*60
 const sync=()=>message('本地演示不会同步线上数据')
 $('#syncNow').onclick=sync
 $('#demoDark').onclick=()=>toggle.click()
 $('#signOutHere').onclick=$('#exit').onclick=()=>location.reload()
 $('#exit').title='重新载入演示'
 for(const a of all('a'))a.onclick=e=>{e.preventDefault();sync()}
 render({name:me.name,username:me.username,email:me.email,profile,account:'demo-user',canAdmin:false,login:{platform:'浏览器 · 演示',issued:server,expires:server+1296000,renewable:true}},true)
 display('liveTitle','演示账号')
 display('liveDesc','请切换到「用量」或「套餐」查看示例。')
 display('syncStatus','演示数据')
 display('profileInfo','演示不载入个人配置，不会建立网络连接。')
 section(5)
}
""".replace('__SAMPLE__',json.dumps(dict(user=demo_user,plans=snapshot["plans"],nodes=[r for r in snapshot['nodes'] if r['visible']]),ensure_ascii=False).replace('<','\\u003c'))
assert all(k not in core+app for k in ['fetch(','flclash://','/api/connect','/auth/cnkd'])
member=member.replace('</body>',"<script>\n"+core+app+"\n</script></body>")
(root/'CNKD-青阳网络代理-会员演示.html').write_text(member,encoding='utf8')

