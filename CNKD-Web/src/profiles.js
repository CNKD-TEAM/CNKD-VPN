// No ticket, server, timer or live driver state is part of a saved profile.
// Use native node IDs so a renamed or re-ordered line stays selected.
function connectionProfiles({android,control,insights,useProxy,routes,selected,open,selectLine}){
 const keyFor=id=>'cnkd-success-'+id
 const labels={local:'本机端口',system:'系统代理',tun:'虚拟网卡',vpn:'Android VPN'}
 const modes=['全局','绕过局域网','绕过局域网和大陆']
 let account='',last=null,revision=0
 function valid(p){
  return p?.version===1&&Number.isSafeInteger(p.node)&&p.node>0&&[0,1,2].includes(p.policy)&&
   (android?p.mode==='vpn'&&Number.isSafeInteger(p.revision)&&p.revision>=0:['system','local','tun'].includes(p.mode))&&
   control.valid(p)
 }
 function configure(id){
  if(account===id)return
  account=id;last=null;revision=0
  try{
   const p=JSON.parse(localStorage.getItem(keyFor(id)))
   if(id&&valid(p))last=p
  }catch{}
  $('#configDiff').hidden=true
 }
 function draft(node,policy,system){
  const options=control.options()
  const mode=android?'vpn':options.tun?'tun':system?'system':'local'
  const p={version:1,node,mode,policy}
  if(android||options.tun)Object.assign(p,{mtu:options.mtu,dns:options.dns})
  if(android)p.revision=revision
  if(options.tun)Object.assign(p,{stack:options.stack,directApps:options.directApps.slice()})
  return p
 }
 function confirmed(request,m){
  const p={...request,policy:m.policy,mode:android?'vpn':m.tun?'tun':m.systemOn?'system':'local'}
  if(android)p.revision=m.bypassRevision??p.revision
  if(!account||!valid(p)||p.policy!==request.policy||m.node!=null&&m.node!==p.node||
     (request.mode==='tun')!==(p.mode==='tun'))return false
  try{
   localStorage.setItem(keyFor(account),JSON.stringify(p))
   last=p
   if(android)revision=p.revision
   return true
  }catch{message('本次连接成功，但无法保存配置。');return false}
 }
 const current=()=>draft(routes()[selected()]?.id,insights.policy(),useProxy())
 const differs=()=>!last||JSON.stringify(current())!==JSON.stringify(last)
 const routeIndex=()=>routes().findIndex(r=>r.id===last?.node)
 function describe(p){
  const name=routes().find(r=>r.id===p.node)?.name||'原线路不可用'
  return [name,labels[p.mode],modes[p.policy],p.mtu&&'MTU '+p.mtu,
   p.dns&&({cloudflare:'Cloudflare',google:'Google',auto:'默认 DNS'})[p.dns],
   p.stack,p.directApps?.length&&p.directApps.length+' 个直连进程'].filter(Boolean).join(' · ')
 }
 function paint(){
  const box=$('#configDiff')
  box.hidden=!account||!last||!routes().length||$('#powerLive').disabled||$('#powerLive').getAttribute('aria-pressed')==='true'||!differs()
  if(box.hidden)return
  const p=current(),changed=android&&last.revision!==revision
  $('#prevSetup').textContent=describe(last)
  $('#nextSetup').textContent=describe(p)
  $('#restoreSetup').hidden=changed||routeIndex()<0
  $('#diffReason').textContent=changed?'绕过应用已更改，请核对名单':p.mode==='tun'&&last.mode==='tun'&&JSON.stringify(p.directApps)!==JSON.stringify(last.directApps)?'直连进程已更改':'有尚未验证的改动'
 }
 $('#checkSetup').onclick=open
 $('#restoreSetup').onclick=()=>{
  const i=routeIndex()
  if(i<0||!last||android&&last.revision!==revision||$('#powerLive').disabled||!valid(last))return
  insights.restore(last.policy);control.restore(last)
  if(i!==selected())selectLine(i)
  else paint()
  if($('#liveTitle').textContent==='请确认连接配置'){
   $('#liveTitle').textContent='配置就绪'
   $('#liveDesc').textContent='已恢复上次成功配置'
  }
  message('已恢复上次成功配置，点击连接后生效。')
 }
 return {configure,draft,confirmed,differs,paint,last:()=>last?.node,
  revision:value=>{if(Number.isSafeInteger(value)&&value>=0)revision=value}}
}
