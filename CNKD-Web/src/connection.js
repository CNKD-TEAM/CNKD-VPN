// Preferences are distinct from the capture mode reported by the native host.
// Never advertise a virtual adapter based only on the requested settings.
function networkConsole({enabled,android,send,open,connect,useProxy,rememberProxy,edited,policy}){
 const noop=()=>{}
 if(!enabled)return {isTun:()=>false,canStart:()=>true,checkApps:()=>true,options:()=>({}),refresh:noop,configure:noop,
  state:noop,system:noop,report:noop,failure:noop}
 document.body.classList.add('nextClient',android?'phoneOS':'desktopOS')
 const preview=navigator.userAgent.includes('CNKD-Preview/1')
 $('#windowTools').hidden=android||preview
 $('#proxyPreferences').hidden=true
 const put=(id,text)=>$('#'+id).textContent=text
 const defaults=()=>({tun:false,stack:'mixed',mtu:1400,dns:'auto',directApps:[]})
 const validApps=names=>Array.isArray(names)&&names.length<=16&&names.every(x=>typeof x==='string'&&/^[\p{L}\p{N}_.-][\p{L}\p{N}_. -]{0,58}\.exe$/iu.test(x))
 const dns={auto:'1.1.1.1  /  8.8.8.8',google:'8.8.8.8  /  8.8.4.4',cloudflare:'1.1.1.1  /  1.0.0.1'}
 const titles={system:'系统代理',local:'本机端口',tun:'虚拟网卡',vpn:'Android VPN'}
 const explain={
  system:'跟随 Windows 代理设置的应用通过青阳连接。已有代理或 PAC 时保留原设置。',
  local:'仅监听 127.0.0.1，请在应用内填写本机代理地址。',
  tun:'接管 IPv4 路由及常规 DNS。请先退出其他 VPN，IPv6 不在接管范围。',
  vpn:'通过 Android 系统 VPN 建立隧道。首次连接时请允许系统授权。'
 }
 let key='',plan=defaults(),elevated=navigator.userAgent.includes('CNKD-Elevated/1')
 let online=false,locked=false,synced=false,actual='',deadline=0,count=0,notice='',pinned=false
 const isTun=()=>!android&&plan.tun
 const canStart=()=>!isTun()||elevated
 const requested=()=>android?'vpn':isTun()?'tun':useProxy()?'system':'local'
 const refresh=()=>{if(key)send({action:'network'})}
 const warn='请退出青阳，再以管理员身份启动，或改用系统代理。'
 function tick(){
  const left=Math.max(0,Math.ceil((deadline-Date.now())/1000))
  const clock=[Math.floor(left/3600),Math.floor(left/60)%60,left%60].map(v=>String(v).padStart(2,'0')).join(':')
  $('#stopClock').hidden=!online||!left
  $('#stopClock span').textContent=clock
  put('timeLeft',left?clock:online?'未设置':'连接后可用')
 }
 function paint(){
  const mode=online&&actual?actual:requested(),fixed=online||locked,advanced=android||isTun()
  $('#captureQuick').hidden=!key
  $('#proxyOption').hidden=android||isTun()
  $('#netPower').disabled=locked||!synced||(!online&&!canStart())
  put('netPower',locked?'请稍候':online?'断开连接':'立即连接')
  put('powerAction',locked?'请稍候':online?'点击断开':'点击连接')
  put('netPermission',elevated?'已获得':'普通用户')
  put('netCurrent',online&&actual?titles[actual]:locked?'连接处理中':online?'检查中':'未连接')
  put('netDetail',online&&!actual?'正在核对接管状态，仍可断开。':locked?'正在更新连接状态…':online?'请先断开再修改接管设置。':!canStart()?warn:'下次连接使用 '+titles[requested()])
  put('netExplain',explain[mode])
  put('captureNote',!canStart()?warn:android?'使用系统 VPN，支持按应用绕过。':online?'当前使用'+titles[mode]+'，断开后可切换。':isTun()?'IPv4 接管 · '+plan.stack+' · MTU '+plan.mtu:mode==='local'?'仅为手动配置的应用提供代理。':'连接时自动设置，断开时恢复。')
  put('vpnSummary','MTU '+plan.mtu+' · 绕过 '+count+' 个')
  put('netExcluded',count+' 个')
  put('dnsCaption',advanced?'DNS 服务器　'+dns[plan.dns]:'选择虚拟网卡后可调整协议栈、MTU 和 DNS。')
  const scope=mode==='vpn'?'系统 VPN · 绕过 '+count+' 个应用':mode==='tun'?'IPv4 · '+plan.directApps.length+' 个直连进程':mode==='local'?'仅手动配置的应用':'跟随系统代理的应用'
  put('scopeText',scope+' · '+['全局转发','局域网直连','局域网及大陆 IPv4 直连'][policy()]+(advanced?' · MTU '+plan.mtu+' · DNS '+dns[plan.dns]:''))
  put('netNotice',notice)
  $('#netNotice').hidden=!$('#netNotice').textContent
  choose('capture',mode)
  all('[data-capture],#netDefaults,#pickApps').forEach(b=>b.disabled=fixed)
  all('#netPreferences select,#directApps,#saveApps').forEach(b=>b.disabled=fixed||!advanced)
  all('#savePreset,#loadPreset,#clearPreset').forEach(b=>b.disabled=fixed)
  all('[data-stop-min]').forEach(b=>b.disabled=!online||locked)
  setPressed($('#pinWindow'),pinned)
  tick()
 }
 function populate(){
  $('#tunMtu').value=plan.mtu
  $('#tunStack').value=plan.stack
  $('#tunDns').value=plan.dns
  $('#directApps').value=plan.directApps.join('\n')
  put('appCount',plan.directApps.length+' / 16')
 }
 function configure(account){
  const next=account?'cnkd-tunnel-'+account:''
  if(next===key)return
  key=next;count=0;loadPresets();plan=defaults();notice='';actual='';deadline=0
  try{
   const saved=key&&JSON.parse(localStorage.getItem(key))
   if(saved){
    plan.tun=!android&&saved.tun===true
    if(['mixed','system','gvisor'].includes(saved.stack))plan.stack=saved.stack
    if(typeof saved.dns==='string'&&Object.prototype.hasOwnProperty.call(dns,saved.dns))plan.dns=saved.dns
    if([...$('#tunMtu').options].some(o=>Number(o.value)===saved.mtu))plan.mtu=saved.mtu
    if(!android&&validApps(saved.directApps))plan.directApps=saved.directApps
   }
  }catch{}
  populate();paint()
 }
 function save(){
  notice=''
  try{localStorage.setItem(key,JSON.stringify(plan))}catch{notice='无法保存偏好，仅本次打开有效。'}
  paint();edited()
 }
 function valid(p){
  if(!android&&['local','system'].includes(p.mode))return true
  return [...$('#tunMtu').options].some(o=>Number(o.value)===p.mtu)&&typeof p.dns==='string'&&
   Object.prototype.hasOwnProperty.call(dns,p.dns)&&(android?p.mode==='vpn':
    p.mode==='tun'&&['mixed','system','gvisor'].includes(p.stack)&&validApps(p.directApps))
 }
 function restore(p){
  if(!valid(p)||online||locked)return
  if(android){plan.mtu=p.mtu;plan.dns=p.dns}
  else if(p.mode==='tun')plan={tun:true,stack:p.stack,mtu:p.mtu,dns:p.dns,directApps:p.directApps.slice()}
  else{plan.tun=false;rememberProxy(p.mode==='system')}
  populate();save()
 }
 let presets=[]
 const presetList=$('#loadPreset')
 function loadPresets(){
  presets=[]
  try{
   const data=key&&JSON.parse(localStorage.getItem(key+'-presets'))
   if(Array.isArray(data))presets=data.filter(p=>p&&typeof p.name==='string'&&p.name.length<=20&&valid(p)).slice(0,8)
  }catch{}
  presetList.replaceChildren(new Option('选择预设',''),...presets.map((p,i)=>new Option(p.name,String(i))))
  $('#clearPreset').hidden=true
 }
 function storePresets(list){
  try{localStorage.setItem(key+'-presets',JSON.stringify(list));notice='预设已更新，仅保存在本机。'}
  catch{notice='无法保存预设，请检查本机存储。'}
  loadPresets();paint()
 }
 $('#savePreset').onclick=()=>{
  if(!key||locked||online||!checkApps())return
  const name=prompt('预设名称（最多 20 字），保存当前接管设置，不含线路和 Android 应用名单。')?.trim()
  if(!name)return
  const rest=presets.filter(p=>p.name!==name)
  if(name.length>20||rest.length>=8){notice='最多保存 8 个预设，每个名称最多 20 字。';paint();return}
  if(rest.length!==presets.length&&!confirm('覆盖同名预设？'))return
  storePresets([...rest,{name,mode:requested(),...plan}])
 }
 presetList.onchange=()=>{
  const p=presets[presetList.value]
  $('#clearPreset').hidden=!p
  if(!p||locked||online)return
  restore(p);notice='已载入预设，连接后生效。';paint()
 }
 $('#clearPreset').onclick=()=>{
  if(!online&&!locked&&presetList.value!==''&&confirm('删除所选预设？'))storePresets(presets.filter((_,i)=>i!==Number(presetList.value)))
 }
 function state(active,busy,ready){
  online=active;locked=busy;synced=ready
  if(locked)notice=''
  if(!active){
   deadline=0;actual=''
   put('netAdapter','未启用');put('netMemory','—')
  }
  paint()
 }
 function report(m){
  if(!key)return
  count=Number(m.bypassCount)||0
  pinned=!!m.pinned
  elevated=!!m.elevated
  if(online&&m.ready){
   actual=android?'vpn':m.adapter?'tun':m.systemOn?'system':'local'
   put('netAdapter',m.adapter||'未启用')
   put('netMemory',m.workingSet?(m.workingSet/1048576).toFixed(1)+' MB':'—')
   deadline=m.secondsLeft>0?Date.now()+m.secondsLeft*1000:0
  }else if(online){
   actual='';deadline=0
   put('netAdapter','待确认');put('netMemory','—')
  }
  paint()
 }
 all('[data-capture]').forEach(b=>b.onclick=()=>{
  plan.tun=b.dataset.capture==='tun'
  if(!plan.tun)rememberProxy(b.dataset.capture==='system')
  save()
 })
 for(const [id,field] of [['tunMtu','mtu'],['tunStack','stack'],['tunDns','dns']]){
  $('#'+id).onchange=e=>{plan[field]=field==='mtu'?Number(e.target.value):e.target.value;save()}
 }
 $('#netDefaults').onclick=()=>{
  plan=defaults();if(!android)rememberProxy(true)
  populate();save()
 }
 $('#directApps').oninput=()=>put('appCount','修改待保存')
 $('#saveApps').onclick=()=>{
  const lines=$('#directApps').value.split('\n').map(x=>x.trim()).filter(Boolean)
  if(!validApps(lines)){put('appCount','请检查 .exe 文件名和数量');return}
  plan.directApps=[...new Set(lines.map(x=>x.toLowerCase()))];populate();save()
  put('appCount','已保存 '+plan.directApps.length+' / 16')
 }
 $('#goNetwork').onclick=$('#vpnQuick').onclick=$('#stopClock').onclick=open
 $('#netRefresh').onclick=refresh
 $('#netPower').onclick=connect
 function checkApps(){
  if(online||!isTun()||$('#directApps').value===plan.directApps.join('\n'))return true
  notice='请先保存直连进程名单。';open();paint();$('#directApps').focus()
  return false
 }
 $('#pickApps').onclick=()=>{
  if(preview){notice='请在 Android 客户端选择本机应用。离线预览无法读取应用列表。';paint()}
  else send({action:'apps'})
 }
 $('#pinWindow').onclick=()=>send({action:'pin',enabled:!pinned})
 $('#toTray').onclick=()=>send({action:'tray'})
 all('[data-stop-min]').forEach(b=>b.onclick=()=>send({action:'timer',minutes:Number(b.dataset.stopMin)}))
 setInterval(()=>{if(!document.hidden&&!$('#networkPage').hidden)refresh()},4000)
 setInterval(()=>{if(deadline)tick()},1000)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
 return {isTun,canStart,checkApps,refresh,configure,state,report,valid,restore,repaint:paint,
  windowState:on=>{pinned=!!on;setPressed($('#pinWindow'),pinned)},
  system:on=>{actual=on?'system':'local';paint()},
  failure:text=>{notice=text;paint()},
  options:()=>android?{dns:plan.dns,mtu:plan.mtu}:isTun()?{...plan}:{tun:false}}
}
