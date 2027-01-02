if(page==='app'){
 const android=!!window.CNKDAndroid&&navigator.userAgent.includes('CNKD-Android/1')
 const native=android||!!window.chrome?.webview&&navigator.userAgent.includes('CNKD-Desktop/1')
 const updateVersion=native&&navigator.userAgent.match(/CNKD-Update\/(\d+\.\d+\.\d+)/)?.[1]
 const sessionUI=native&&navigator.userAgent.includes('CNKD-SessionUI/1')
 const modern=native&&navigator.userAgent.includes('CNKD-Device/6')
 const systemCapable=modern&&!android&&navigator.userAgent.includes('CNKD-SystemProxy/1')
 const autoProxy=systemCapable&&navigator.userAgent.includes('CNKD-AutoProxy/1')
 if(autoProxy){
  $('#prefLabel').textContent='连接时自动设置系统代理'
  $('#proxyPref').setAttribute('aria-label',$('#prefLabel').textContent)
  $('#prefNote').textContent='连接成功后自动设置，断开时恢复。已有代理或 PAC 脚本时保留原设置。关闭后仅提供本机端口，下次连接生效。'
  $('#askProxyNote').textContent='连接后自动设置，断开时恢复。仅影响跟随系统代理的应用，保留已有代理或 PAC 脚本。'
 }
 if(systemCapable)document.body.classList.add('windows')
 $('#proxyPreferences').hidden=$('#proxyOption').hidden=!systemCapable
 $('#powerLive').hidden=!modern
 $('.webShield').hidden=modern
 $('#devicePreferences').hidden=!modern
 let identify
 function getIdentity(){
  return new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>{identify=null;reject(Error('device_key'))},15000)
   identify=m=>{clearTimeout(timeout);identify=null;if(!m.key)reject(Error('device_key'));else resolve({platform:m.platform,public:m.key})}
   post({action:'identify'})
  })
 }
 if(native)document.body.classList.add('native')
 const post=msg=>{if(android)window.CNKDAndroid.postMessage(JSON.stringify(msg));else if(native)window.chrome.webview.postMessage(JSON.stringify(msg))}
 const offline=location.protocol==='file:'
 const url=new URL(location.href),res=url.searchParams.get('result')
 let ticket=url.hash.startsWith('#pair=')?url.hash.slice(6):''
 if(!offline&&(res||ticket))history.replaceState({},'',url.pathname)
 const feedback=$('#feedback'),note=$('#memberNote'),ask=$('#confirmConnect')
 const reasons={renewal_failed:'一证通行未能安全续期，请重新授权登录。',device_key:'设备密钥不可用，请重试或联系管理员。',brand_only:'请更新到最新版青阳后重新登录。',device_limit:'已有两台设备在线，请先断开其中一台。',device_blocked:'这台设备已被管理员停用。',node_offline:'当前线路暂不可用，请切换其他线路。',expired_lease:'连接授权已失效，请重新连接。',challenge_expired:'连接确认已过期，请重试。',device_proof:'本机签名与已配对设备不符，请重新授权登录。',device_network:'未能连接设备验证服务，请切换网络后重试。',device_timeout:'设备验证服务响应超时，请稍后重试。',device_tls:'无法确认验证服务证书，请检查系统时间和网络。',device_response:'验证服务返回异常，请稍后重试。',device_busy:'设备验证服务繁忙，请稍后重试。',busy:'服务繁忙，请稍后重试。',network:'当前网络地址不可用，请切换网络后重试。',bad_device:'本机验证信息不完整，请更新客户端。',inactive:'当前套餐不可用，请检查用量和有效期。',identity_required:'请在主站确认已授权用户名与已验证的邮箱地址。',scope:'主站未授予完整资料范围，请重新授权。',suspended:'会员已暂停，请联系管理员。',invalid_card:'兑换码无效、已使用或已过期。',approval_required:'请等待管理员审批通过。',bad_field:'请检查输入内容。',invalid_state:'授权已过期，请重新发起登录。',pin:'配对码有误，请核对后重试。',pair_expired:'配对已结束，请在客户端重新登录。',full:'本期试用名额已满。',not_enabled:'一证通行尚未启用。',blocked:'账号当前无法使用此服务。',cancelled:'你已取消授权。',authorization_required:'登录已到期或已撤销，请重新授权。',unavailable:'服务暂不可用，稍后再试。'}
 const nativeInfo=android?'通过 Android VPN 连接青阳自动线路。系统会请求 VPN 授权，可在通知栏断开。':'可在连接时选择 Windows 系统代理，也可复制本机 HTTP / SOCKS 地址供指定应用使用。'
 let pairClock=null,pairDeadline=0
 let session=null,poll=null,refresh=null,paired='',busy=false,serial=0,running=false,synced=false
 const states={exhausted:'流量耗尽',suspended:'已暂停',review:'待审批',declined:'未通过',pending:'待开通',awaiting_config:'等待配置',expired:'已到期',active:'使用中'}
 const desc={exhausted:'本周期额度已用完，续费或兑换后可恢复。',suspended:'服务已暂停，请联系管理员。',review:'申请已提交。审批通过后，系统会自动同步会员状态。',declined:'本次申请未获通过。如需复审，请联系管理员，无需重新授权。',pending:'注册审批已通过，请兑换套餐或联系管理员开通。',expired:'请联系管理员核对续期状态。',awaiting_config:'服务已开通，等待分配个人配置。',active:android?'配置就绪，连接时请确认 VPN 授权。':native?'配置就绪，启动后仅监听本机。':'使用青阳客户端登录并连接，网页不提供订阅链接。'}
 const show=id=>{all('[data-step]').forEach(k=>k.hidden=k.dataset.step!==id);feedback.textContent=''}
 const prefKey=()=>`cnkd-choice-${session?.account||'none'}`
 // Route names and list positions can change between syncs. Only retain the
 // node ID confirmed by a successful connection, never a lease or credentials.
 const lastRouteKey=()=>'cnkd-last-route-'+session.account
 function lastRoute(){
  if(profiles?.last())return profiles.last()
  try{
   const id=Number(localStorage.getItem(lastRouteKey()))
   return Number.isSafeInteger(id)&&id>0?id:null
  }catch{return null}
 }
 function rememberRoute(id){
  if(!Number.isSafeInteger(id)||id<=0)return
  try{localStorage.setItem(lastRouteKey(),String(id))}
  catch{message('本机无法保存上次连接的线路。')}
 }
 const remember=i=>{try{localStorage.setItem(prefKey(),String(i))}catch{}choose('startup',i)}
 const choice=()=>{try{return Number(localStorage.getItem(prefKey())||0)}catch{return 0}}
 const proxyKey=()=>prefKey()+'-system'
 const proxyChoice=()=>{try{return localStorage.getItem(proxyKey())}catch{return null}}
 const useProxy=()=>systemCapable&&(autoProxy?proxyChoice()!=='no':proxyChoice()==='yes')
 const showProxyChoice=()=>$('#proxyPref').setAttribute('aria-checked',String(useProxy()))
 function rememberProxy(enabled){
  if(!systemCapable)return
  try{localStorage.setItem(proxyKey(),enabled?'yes':'no')}catch{}
  showProxyChoice()
 }
 $('#proxyPref').onclick=()=>rememberProxy(!useProxy())
 const insights=networkInsights({native,edited:()=>{control.repaint?.();profiles?.paint()},capable:modern&&navigator.userAgent.includes('CNKD-Routing/1'),android,
  send:m=>post({...m,epoch:serial}),openTests:()=>section(6),change:()=>startLease(selected,true,$('#toggleProxy').dataset.on==='1')})
 let promptSystem=false,afterSelection=-1,restoreTo=-1,systemTimer=0
 const narrow=matchMedia('(max-width:820px)')
 const layout=$('.accountLayout'),pane=i=>$('[data-pane="'+i+'"]'),panel=i=>$('[data-section="'+i+'"]')
 let currentPane=0,hasTests=false,compact=null
 const enhanced=modern&&navigator.userAgent.includes('CNKD-Network/1')
 const control=networkConsole({enabled:enhanced,android,send:m=>post({...m,epoch:serial}),open:()=>section(7),connect,useProxy,rememberProxy,
  edited:()=>profiles?.paint(),policy:insights.policy})
 const profiles=enhanced?connectionProfiles({android,control,insights,useProxy,routes:()=>session?.profile.routes||[],
  selected:()=>selected,open:()=>section(7),selectLine}):null
 let manualOnly=false,attemptCounter=0,checkingTitle=''
 $('#flowOwner').hidden=!enhanced
 if(enhanced){
  $('span',pane(0)).textContent='连接'
  $('span',pane(1)).textContent='线路'
  pane(2).before(pane(7))
 }
 function arrange(){
  const small=android||narrow.matches
  const waiting=['review','declined'].includes(session?.profile.status)
  const group=n=>small?({3:2,5:4,6:0}[n]??n):n
  if(small!==compact){
   compact=small
   layout.classList.toggle('compact',small)
   $('span',pane(2)).textContent=small?'我的':'账号'
   $('span',pane(4)).textContent=small?'套餐用量':'套餐'
   pane(small?2:5).before(pane(4))
   panel(small?5:4).append($('#planExtras'))
  }
  const visible=n=>(!waiting||n===0||n===2)&&(n!==6||hasTests)&&(n!==7||enhanced&&session?.profile.status==='active')
  if(!visible(currentPane))currentPane=0
  const active=group(currentPane)
  const last=layout.dataset.currentPanel
  if(last!==undefined&&last!==String(active)){
   const forward=pane(Number(last)).compareDocumentPosition(pane(active))&Node.DOCUMENT_POSITION_FOLLOWING
   layout.dataset.direction=forward?'forward':'back'
  }
  for(const b of all('[data-pane]')){
   const n=+b.dataset.pane
   b.hidden=!visible(n)||group(n)!==n
   panel(n).hidden=!visible(n)||group(n)!==active
  }
  choose('pane',active)
  $('#paneTitle').textContent=$('span',pane(active)).textContent
  layout.dataset.currentPanel=String(active)
  $('#viewUsage').hidden=compact
 }
 narrow.addEventListener('change',arrange)
 function section(i){
  currentPane=Number(i);arrange();if(currentPane===7)control.refresh()
  if(!panel(5).hidden&&session){showNodes();if(!offline&&Date.now()-receivedAt>5000)meter()}
  if($('#signed').hidden)return
  const anchor=compact&&(currentPane===6?$('#testHead'):currentPane===5?panel(5):null)
  if(anchor)anchor.scrollIntoView({block:'start',behavior:document.body.classList.contains('quiet')||matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'})
  else if(layout.getBoundingClientRect().top<0)$('#signed').scrollIntoView({block:'start',behavior:'instant'})
 }
 const display=(id,v)=>{$('#'+id).textContent=v}
 $('#deskTheme').onclick=$('#loginTheme').onclick=()=>toggle.click()
 all('[data-postcard]').forEach(b=>b.onclick=()=>{
  $('.postcard').dataset.city=b.dataset.postcard
  choose('postcard',b.dataset.postcard)
 })
 function cityFor(line=''){
  const region=line.includes('🇭🇰')?'HK':line.includes('🇰🇷')?'KR':line.includes('🇺🇸')?'US':regionFromName(line)
  $('.routeArt').dataset.city=['HK','KR','US'].includes(region)?region:''
 }
 async function request(path,body){
  const r=await fetch(path,{cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(20000),
   ...(body?{method:'POST',body:JSON.stringify(body),headers:{'Content-Type':'application/json','X-CNKD-App':'connect'}}:{})})
  const reply=await r.json()
  if(!r.ok)throw Error(reply.error||'unavailable')
  return reply
 }
 const auth=(action,arg={})=>request('/auth/cnkd/'+action,arg)
 const authorized=async(action,arg)=>{
  const {authorize}=await auth(action,arg)
  const target=new URL(authorize)
  if(target.origin!=='https://cloud.cnkd.fun'||target.pathname!=='/account/oauth/authorize')throw Error('unavailable')
  location.assign(target.href)
 }
 const errorText=e=>reasons[e.message]||reasons.unavailable
 async function lockButton(button,fn){
  button.disabled=true;feedback.textContent=note.textContent=''
  try{await fn()}catch(e){(session?note:feedback).textContent=errorText(e)}finally{button.disabled=button.id==='login'&&(exitRequested()||exiting)}
 }
 let clockId=null,startedAt=0,lines=[],selected=0,address=''
 function showRunning(port){
  clearInterval(clockId)
  $('#localAccess').inert=false
  address=port&&!android?'127.0.0.1:'+port:''
  display('listenAddress',address)
  $('#localAccess').hidden=$('#copyLine').hidden=android||!port
  $('#runningTimer').hidden=!port
  $('#systemMode').hidden=$('#systemHint').hidden=!port||!systemCapable||control.isTun()
  $('#powerLive').setAttribute('aria-pressed',String(!!port))
  if(!port){clearTimeout(systemTimer);$('#toggleProxy').disabled=false;display('systemHint','已提供本机地址。启用系统代理后，跟随系统设置的应用也会走青阳。');$('#toggleProxy').setAttribute('aria-checked','false');$('#toggleProxy').title='为本次连接启用';$('#toggleProxy').dataset.on='0'}
  $('.liveStatus').classList.toggle('online',!!port)
  if(enhanced)$('#flowOwner span').textContent=port?'多设备合计':'本机未连接 · 其他设备仍可能产生流量'
  if(!port)return
  startedAt=Date.now()
  const tick=()=>{
   const n=Math.max(0,Math.floor((Date.now()-startedAt)/1000))
   display('elapsed',[Math.floor(n/3600),Math.floor(n%3600/60),n%60].map(t=>String(t).padStart(2,'0')).join(':'))
  }
  tick();clockId=setInterval(tick,1000)
 }
 const rttEnabled=modern&&navigator.userAgent.includes('CNKD-NodeRTT/1')
 $('#checkPreferences').hidden=!rttEnabled
 const checkKey=()=>prefKey()+'-check'
 function autoCheck(){
  try{return rttEnabled&&localStorage.getItem(checkKey())==='yes'}catch{return false}
 }
 $('#checkPref').onclick=()=>{
  try{localStorage.setItem(checkKey(),autoCheck()?'no':'yes')}catch{message('无法保存测速设置')}
  $('#checkPref').setAttribute('aria-checked',String(autoCheck()))
 }
 let rttSeq=0,rttTimer,expiryTimer,best=-1,starredOnly=false,byDelay=false
 const measurements=new Map(),recentRTT=new Map()
 let bestReason=''
 const eligible=i=>!['维护或离线','心跳异常'].includes(lineHealth(i))
 function rankLines(){
  const now=Date.now(),scores=[]
  for(const [i,ms] of measurements){
   const samples=(recentRTT.get(i)||[]).filter(x=>now-x.time<120000).slice(-4)
   samples.push({ms,time:now});recentRTT.set(i,samples)
   if(ms<=0||!eligible(i))continue
   const valid=samples.map(v=>v.ms).filter(v=>v>0).sort((a,b)=>a-b)
   const mid=Math.floor(valid.length/2)
   const median=valid.length%2?valid[mid]:Math.round((valid[mid-1]+valid[mid])/2)
   scores.push({i,median,valid:valid.length,n:samples.length})
  }
  scores.sort((a,b)=>b.valid/b.n-a.valid/a.n||a.median-b.median||Number(b.i===selected)-Number(a.i===selected)||a.i-b.i)
  const first=scores[0]
  best=first?.i??-1
  bestReason=first?.n>1?' · 中位 '+first.median+' ms · '+first.valid+'/'+first.n+' 成功':''
 }
 function clearNetworkSamples(){recentRTT.clear();resetRTT();drawDelays()}
 navigator.connection?.addEventListener('change',clearNetworkSamples)
 window.addEventListener('offline',clearNetworkSamples)
 let stars=new Set()
 const lineId=i=>session?.profile.routes?.[i]?.id
 const starsKey=()=>prefKey()+'-stars'
 function recordActivity(label,detail){
  if(!modern||!session)return
  const row=document.createElement('li'),time=document.createElement('time'),title=document.createElement('b'),extra=document.createElement('span')
  time.textContent=new Date().toLocaleTimeString('zh-CN',{hour12:false})
  title.textContent=label;extra.textContent=detail
  row.append(time,title,extra)
  const list=$('#activityLog')
  list.prepend(row)
  if(list.children.length>20)list.lastChild.remove()
  $('#activityCard').hidden=false
 }
 $('#clearActivity').onclick=()=>{$('#activityLog').replaceChildren();$('#activityCard').hidden=true}
 function updateLineList(){
  const query=$('#lineQuery').value.trim().toLowerCase()
  const rows=all('#nativeRoutes .lineEntry')
  let count=0
  for(const row of rows){
   const i=+row.dataset.index,star=stars.has(lineId(i)),button=$('.starLine',row)
   setPressed(button,star)
   button.title=(star?'取消收藏 ':'收藏 ')+lines[i]
   button.setAttribute('aria-label',button.title)
   row.hidden=starredOnly&&!star||!(lines[i]+' '+(regions[regionFromName(lines[i])]||'')).toLowerCase().includes(query)
   if(!row.hidden)count++
   const ms=measurements.get(i)
   row.style.order=byDelay?(ms>0?ms:999999):star?0:1
  }
  $('#lineEmpty').hidden=count>0||!rows.length
  display('lineEmpty',query?'没有匹配的线路，请更换关键词。':'还没有收藏，点击线路旁的星标添加。')
 }
 $('#lineQuery').oninput=updateLineList
 $('#starFilter').onclick=e=>{starredOnly=!starredOnly;setPressed(e.currentTarget,starredOnly);updateLineList()}
 $('#delaySort').onclick=e=>{
  byDelay=!byDelay;setPressed(e.currentTarget,byDelay);updateLineList()
  if(byDelay&&!measurements.size&&!rttPending.size)$('#nodeCheck').click()
 }
 function refreshChecks(){
  const locked=$('.liveStatus').getAttribute('aria-busy')==='true',pending=rttPending.size>0
  for(const el of [$('#nodeCheck'),$('#quickCheck')]){
   el.disabled=locked||pending
   el.hidden=!rttEnabled||!lines.length
  }
  $('#delaySort').hidden=!rttEnabled
  $('#delaySort').disabled=locked
  $('#quickCheck span').textContent=pending?'检测中':'测延迟'
  $('.bestRow').hidden=!rttEnabled||!lines.length
  $('#useBest').hidden=best<0||best===selected||pending
  $('#useBest').disabled=locked
  display('bestNote',pending?'正在检测，剩余 '+rttPending.size+' 条':best>=0?
   (best===selected?'当前线路优先':'建议 · '+lines[best])+' · '+measurements.get(best)+' ms'+bestReason:
   measurements.size?'暂无响应，请稍后重测':'测延迟后可选择最快线路')
 }
 function showDelay(el,i){
  const ms=measurements.get(i),pending=rttPending.has(i)
  el.dataset.state=pending?'waiting':ms===undefined?'idle':ms>0?ms<100?'fast':ms<220?'normal':'slow':'miss'
  el.textContent=pending?'检测中':ms===undefined?'未检测':ms===-2?'暂不支持':ms>0?ms+' ms':'无响应'
 }
 function drawDelays(){
  for(const el of all('[data-line] .nodeTime'))showDelay(el,+el.parentElement.dataset.line)
  updateLineList();refreshChecks()
 }
 function invalidateDelays(){
  clearTimeout(expiryTimer);measurements.clear();best=-1
  $('#nodeNote').hidden=true
 }
 $('#useBest').onclick=()=>{if(best>=0&&!rttPending.size&&eligible(best))selectLine(best)}
 const rttPending=new Set()
 function resetRTT(){
  ++rttSeq;clearTimeout(rttTimer);rttPending.clear();recentRTT.clear()
  invalidateDelays()
  $('#lineTools').hidden=!lines.length
  try{stars=new Set(JSON.parse(localStorage.getItem(starsKey())||'[]'))}catch{stars=new Set()}
  refreshChecks()
 }
 function finishRTT(i,ms){
  if(!rttPending.delete(i))return
  measurements.set(i,ms)
  if(!rttPending.size){
   clearTimeout(rttTimer)
   // Score only the current network's recent samples. Never switch automatically.
   rankLines()
   display('nodeNote','节点往返延迟 · '+new Date().toLocaleTimeString('zh-CN')+' · 2 分钟后过期')
   expiryTimer=setTimeout(()=>{invalidateDelays();drawDelays()},120000)
  }
  drawDelays()
 }
 $('#quickCheck').onclick=$('#nodeCheck').onclick=()=>{
  if(!rttEnabled||!synced||!lines.length||rttPending.size||$('#powerLive').disabled)return
  const stamp=++rttSeq
  invalidateDelays()
  $('#nodeNote').hidden=false
  display('nodeNote','正在检测 '+lines.length+' 条线路…')
  lines.forEach((_,i)=>rttPending.add(i))
  drawDelays()
  rttTimer=setTimeout(()=>{if(stamp===rttSeq)for(const i of [...rttPending])finishRTT(i,-1)},12500)
  lines.forEach((_,index)=>post({action:'nodeTime',epoch:serial,stamp,index}))
 }
 function detailedLine(i){
  const row=document.createElement('div'),star=$('#starTemplate').content.firstElementChild.cloneNode(true)
  row.className='lineEntry';row.dataset.index=i
  star.onclick=()=>{
   const key=lineId(i)
   if(key==null)return
   if(stars.has(key))stars.delete(key);else stars.add(key)
   try{localStorage.setItem(starsKey(),JSON.stringify([...stars]))}catch{message('收藏仅在当前页面生效')}
   if(!$('#powerLive').disabled)paintRoutes(selected)
   else updateLineList()
  }
  row.append(lineButton(i),star)
  return row
 }
 function selectLine(i){
  if(i===selected||!synced||$('#powerLive').disabled||!lines[i])return
  if(running)startLease(i,true,$('#toggleProxy').dataset.on==='1')
  else{lockRoutes(true);post({action:'route',index:i,epoch:serial})}
 }
 function lineButton(i){
  const btn=document.createElement('button'),name=document.createElement('span')
  btn.innerHTML=regionFlag(regionFromName(lines[i]))
  name.className='lineName';name.textContent=lines[i];btn.append(name)
  btn.title=lines[i];setPressed(btn,selected===i);btn.dataset.line=i
  if(rttEnabled){
   const el=document.createElement('small');el.className='nodeTime'
   showDelay(el,i);btn.append(el)
  }
  btn.onclick=()=>selectLine(i)
  return btn
 }
 let switchingTo=-1,stageTimer,startingLocal=false
 function switchStep(index,stage){
  if(stage==='node'&&startingLocal)return
  if(stage==='launch')startingLocal=true
  switchingTo=index
  $('#profileInfo').removeAttribute('data-error')
  $('#profileInfo').hidden=true
  const target=lines[index]||'所选线路'
  const message=({verify:'正在验证设备',node:'等待节点就绪',retry:'正在重新验证',launch:android?'正在启动 VPN':'正在启动代理',slow:'仍在等待响应'})[stage]
  for(const el of all('.switchStrip')){
   el.hidden=false;el.textContent=message+' · '+target
  }
  all('[data-line]').forEach(el=>el.classList.toggle('pendingLine',+el.dataset.line===index))
  display('liveDesc',message+' · '+target)
  clearTimeout(stageTimer)
  if(stage!=='slow')stageTimer=setTimeout(()=>{if(switchingTo===index)switchStep(index,'slow')},4500)
 }
 function endStep(){
  switchingTo=-1;startingLocal=false;clearTimeout(stageTimer);$('#profileInfo').hidden=false
  all('.switchStrip').forEach(el=>{el.hidden=true;el.textContent=''})
  all('.pendingLine').forEach(el=>el.classList.remove('pendingLine'))
 }
 function lockRoutes(value){
  if(!value)endStep()
  $('#toggleProxy').disabled=!!value
  $('.liveStatus').setAttribute('aria-busy',String(!!value))
  refreshChecks();insights.lock(value)
  all('[data-line]').forEach(b=>b.disabled=value)
  $('#powerLive').disabled=value||!synced
  $('#reloadConfig').disabled=value
  if(value)clearCheck()
  $('#runCheck').disabled=value||!synced
  control.state(running,value,synced)
  profiles?.paint()
 }
 function paintRoutes(i){
  selected=i;cityFor(lines[i])
  const list=lines.map((v,k)=>k).sort((a,b)=>Number(stars.has(lineId(b)))-Number(stars.has(lineId(a)))).slice(0,3)
  if(!list.includes(i))list[2]=i
  $('#quickRoutes').replaceChildren(...list.map(lineButton))
  drawDelays()
  $('#routePanel').hidden=!lines.length
  choose('line',i)
 }
 function resetRoutes(){
  attempt=null;restoreTo=-1;checkingTitle='';clearCheck()
  insights.undo()
  insights.connected(null)
  lines=[];resetRTT();selected=0;afterSelection=-1;promptSystem=false;cityFor();showRunning(0)
  $('#routePanel').hidden=true
  $('#nativeRoutes').replaceChildren()
  $('#quickRoutes').replaceChildren()
  lockRoutes(false)
 }
 $('#copyAddress').onclick=async()=>{
  if(!address)return
  try{await navigator.clipboard.writeText(address);display('memberNote','本机地址已复制。')}
  catch{display('memberNote','请手动复制本机地址 '+address)}
 }
 function systemStatus(on,note){
  control.system(on)
  clearTimeout(systemTimer);$('#toggleProxy').disabled=false
  display('liveDesc',lines[selected]+(on?' · 系统代理已开启':' · 仅本机端口'))
  $('#toggleProxy').dataset.on=on?'1':'0'
  $('#toggleProxy').setAttribute('aria-checked',String(!!on))
  $('#toggleProxy').title=on?'关闭系统代理':'为本次连接启用'
  display('systemHint',note||'请核对 Windows 系统代理状态。')
 }
 function requestSystem(enable){
  if(!systemCapable||!running||$('#toggleProxy').disabled)return
  $('#toggleProxy').disabled=true
  display('systemHint',enable?(autoProxy?'正在设置系统代理…':'请在 Windows 确认框中选择是否启用。'):'正在恢复原设置…')
  clearTimeout(systemTimer)
  systemTimer=setTimeout(()=>{$('#toggleProxy').disabled=false;display('systemHint','请核对 Windows 系统代理状态。')},60000)
  post({action:'system',index:enable?1:0,epoch:serial})
 }
 $('#toggleProxy').onclick=()=>requestSystem($('#toggleProxy').dataset.on!=='1')
 function updateAskLine(){
  const list=$('#askLine')
  list.replaceChildren(...lines.map((name,i)=>new Option(name,String(i))))
  list.value=String(selected)
  list.onchange=()=>$('#askFlag').innerHTML=regionFlag(regionFromName(lines[list.selectedIndex]||''))
  list.onchange()
 }
 $('#seeRoutes').onclick=()=>section(1)
 $('#reloadConfig').onclick=()=>{
  if(running&&!confirm('重新加载会停止当前本机代理，并按你的偏好重新连接。要继续吗？'))return
  section(0);sync('config',{},true)
 }
 function clearRoutePreferences(){
  $('#clearActivity').click()
  $('#lineQuery').value=''
  starredOnly=byDelay=false
  for(const el of [$('#starFilter'),$('#delaySort')])setPressed(el,false)
 }
 function clearSession(){
  if(webTransfer)webTransfer.abort()
  pauseRestore()
  if(sessionUI)post({action:'restoring'})
  $('#resumeBanner').hidden=true;$('#loginRail').hidden=true;$('#login').disabled=exitRequested()||exiting;$('#retryLogout').hidden=true
  recovered=false;retries=0
  insights.clear()
  clearRoutePreferences()
  serial++;clearInterval(poll);clearInterval(pairClock);display('pairNumber','');$('#pin').value='';clearInterval(refresh);post({action:'clear'})
  paired='';running=synced=hasTests=false;session=null;refresh=poll=null;control.configure(null);profiles?.configure(null);resetRoutes()
  for(const id of ['displayName','accountRef','syncStatus','reviewTime','reviewResult','memberNote','profileInfo'])display(id,'')
  $('#nativeRoutes').replaceChildren();$('#myDevices').replaceChildren();$('#devicesPanel').hidden=true
  $('#cardCode').value=''
  $('#loginDetails').hidden=true
  for(const id of ['loginPlatform','loginDeadline','loginNote'])display(id,'')
  $('#usageMeter').value=0;$('#usageMeter').hidden=true
  $('#adminEntry').hidden=true;for(const id of ['accessStatus','expires','planDeadline','reviewText','myProfile','memberPlans','memberHistory','planName','usageSummary','usageDate','usageStats','readings','memberNodes','loadNote','usageShortcut','liveDesc','planShortcut'])display(id,'')
  $('#quickQuota').hidden=true
  for(const id of ['quickUsed','quickLeft','perRoute','meterNote'])display(id,'')
  ask.close();$('#signed').hidden=true;$('#visitor').hidden=false;show('login');section(0)
 }
 function finishRestore(missing=false){
  restoreTo=-1
  lockRoutes(false)
  control.refresh()
  const restored=lineId(selected)===lastRoute()
  display('liveDesc',missing?'上次线路已不可用，请重新选择':(restored?'上次连接 · ':'已选择 ')+lines[selected])
  if(autoCheck())$('#quickCheck').click()
  promptConnect(missing)
 }
 function promptConnect(missing){
  if(!modern||!session||session.profile.status!=='active'||!synced||running)return
  if(manualOnly){
   display('liveTitle','已暂停自动连接')
   display('liveDesc','上次从系统或通知栏断开，请手动连接。')
   return
  }
  if(choice()===1&&!missing){
   if(profiles?.differs()){
    display('liveTitle','请确认连接配置')
    display('liveDesc',profiles.last()?'设置已更改，自动连接已暂停。':'首次使用新版，请手动确认配置。')
    return
   }
   startLease(selected,false,useProxy(),false);return
  }
  if(choice()===2)return
  updateAskLine();insights.ask()
  $('#askProxy').checked=systemCapable&&!control.isTun()&&proxyChoice()!=='no'
  display('askDesc',missing?'上次连接的线路已不可用，请确认新线路后再连接。':android?'首次连接需要 Android VPN 授权。':control.isTun()?'将使用虚拟网卡接管 IPv4 流量，请先关闭其他 VPN。':systemCapable?'选择线路和连接方式，随后验证本机。':'请选择本次连接的线路。')
  $('#remember').checked=false
  if(!ask.open)ask.showModal()
 }
 let attempt=null
 const retryableOpen=new Set(['download','device_network','device_timeout','device_busy','busy','unavailable','challenge_expired'])
 function stillCurrent(a){
  return a===attempt&&a.epoch===serial&&synced&&session?.profile.status==='active'&&session.profile.routes?.[a.index]?.id===a.node
 }
 function startLease(index,changing=false,system=false,manual=true){
  const node=session?.profile.routes?.[index]?.id
  if(!node||!modern||attempt||switchingTo>=0)return
  if(!control.checkApps()){insights.undo();return}
  if(!control.canStart()){
   insights.undo()
   display('liveTitle','虚拟网卡需要管理员权限')
   display('liveDesc','请以管理员身份重新启动，或切换到系统代理。')
   return
  }
  promptSystem=systemCapable&&system
  lockRoutes(true)
  display('liveTitle',changing?'正在切换线路':'正在验证设备')
  attempt={epoch:serial,node,index,system,manual,policy:insights.policy(),retried:false,waiting:false,
   config:profiles?.draft(node,insights.policy(),system),options:control.options()}
  return requestLease(attempt,changing)
 }
 async function requestLease(a,changing){
  if(!stillCurrent(a))return
  const {epoch,node,index,policy,system}=a
  switchStep(index,a.retried?'retry':'verify')
  try{
   // Every attempt obtains a new one-time challenge, including after a lost reply.
   const grant=await request('/api/connect/open',{node})
   if(!stillCurrent(a))return
   if(grant.node!==node||!grant.nonce)throw Error('device_response')
   a.waiting=true
   switchStep(index,'node')
   a.id=++attemptCounter
   post({action:changing?'route':'start',epoch,index,ticket:grant.nonce,policy,
    ...(enhanced?{manual:a.manual,attemptId:a.id,bypassRevision:a.config.revision}:{}),
    ...(autoProxy?{systemProxy:!!system&&!a.options.tun}:{}),...a.options})
  }catch(e){
   if(!stillCurrent(a))return
   if(!a.retried&&(e.message==='authorization_required'||e.message==='unavailable'||e.message==='busy'||['TypeError','TimeoutError','AbortError'].includes(e.name))){
    a.retried=true
    switchStep(index,'retry')
    if(e.message==='authorization_required')await sync()
    else await new Promise(resolve=>setTimeout(resolve,750))
    if(stillCurrent(a))return requestLease(a,changing)
    return
   }
   attempt=null;promptSystem=false;insights.undo();lockRoutes(false)
   control.failure(reasons[e.message]||'暂时无法连接，请重试。')
   display('liveTitle',running?'原线路仍在运行':'暂时无法连接')
   display('liveDesc',errorText(e));recordActivity('验证失败',errorText(e))
   $('#profileInfo').dataset.error='true';display('profileInfo',errorText(e))
   if(e.message==='authorization_required')await sync()
  }
 }
 function connect(){
  if(!modern||!session||session.profile.status!=='active'||!synced)return
  if(!running){startLease(selected,false,useProxy());return}
  lockRoutes(true);display('liveTitle','正在断开');display('liveDesc',android?'正在关闭 VPN 服务…':control.isTun()?'正在关闭虚拟网卡…':'正在关闭本机代理…')
  post({action:'stop',epoch:serial})
 }
 $('#powerLive').onclick=connect
 $('#openClient').onclick=()=>{section(0);$('#builds').scrollIntoView({block:'center'})}
 function finishPrompt(now){
  if(now)insights.pick()
  const enable=systemCapable&&!control.isTun()&&$('#askProxy').checked
  const index=$('#askLine').selectedIndex
  if($('#remember').checked){remember(now?1:2);if(!control.isTun())rememberProxy(enable)}
  ask.close()
  if(!now||running||!synced||index<0||!session)return
  if(index===selected){startLease(index,false,enable);return}
  afterSelection=index;promptSystem=enable
  lockRoutes(true);post({action:'route',index,epoch:serial})
 }
 $('#later').onclick=()=>finishPrompt(false)
 $('#now').onclick=()=>finishPrompt(true)
 all('[data-pane]').forEach(b=>b.onclick=()=>section(b.dataset.pane))
 all('[data-startup]').forEach(b=>b.onclick=()=>remember(+b.dataset.startup))
 $('#darkPref').onclick=()=>toggle.click()
 const calm=v=>{document.body.classList.toggle('quiet',v);$('#calm').setAttribute('aria-checked',String(v))}
 try{calm(localStorage.getItem('cnkd-motion')==='off')}catch{}
 $('#calm').onclick=()=>{const v=!document.body.classList.contains('quiet');calm(v);try{localStorage.setItem('cnkd-motion',v?'off':'on')}catch{}}
 const pendingExit='cnkd-logout-pending'
 const exitRequested=()=>{try{return localStorage.getItem(pendingExit)==='1'}catch{return false}}
 let exiting=false
 async function signOut(){
  if(exiting)return
  exiting=true
  try{localStorage.setItem(pendingExit,'1')}catch{}
  clearSession();$('#login').disabled=true;$('#retryLogout').hidden=true
  display('availability','正在结束本机登录…')
  try{
   await auth('logout')
   try{localStorage.removeItem(pendingExit)}catch{}
   display('availability','已退出本机登录。');$('#login').disabled=false
  }catch{
   display('availability','设备连接已停止，服务器还未确认退出。恢复网络后会重试，请勿将设备交给他人。')
   $('#retryLogout').hidden=false
  }finally{exiting=false}
 }
 $('#signOutHere').onclick=$('#exit').onclick=signOut
 addEventListener('online',()=>{if(exitRequested())signOut()})
 addEventListener('storage',e=>{
  if(e.key!==pendingExit||exiting)return
  if(e.newValue==='1'){
   clearSession();display('availability','其他窗口已请求退出。正在等待账号服务确认。')
   $('#login').disabled=true;$('#retryLogout').hidden=false
  }else if(e.newValue===null&&!exitRequested()){
   $('#retryLogout').hidden=true;$('#login').disabled=false;display('availability','已退出本机登录。')
  }
 })
 if(native)(android?window:window.chrome.webview).addEventListener(android?'qingyang':'message',event=>{
  const m=android?event.detail:event.data
  if(m.type==='window'&&enhanced&&!android){control.windowState(m.pinned);return}
  if(m.type==='transfer'){
   const busy=m.percent>=0
   $('#clientBar').hidden=!busy;$('#checkRelease').disabled=busy
   $('#clientPercent').value=Math.max(0,m.percent)
   $('#updateAuto').setAttribute('aria-checked',String(!!m.auto))
   display('updateStatus',m.text);return
  }
  if(m.type==='identity'||m.type==='identityFailed'){if(identify)identify(m);return}
  if(m.type==='browserFailed'&&paired){display('feedback','未能打开默认浏览器。请检查默认应用后重新打开。');return}
  if(!session||m.epoch!==serial||session.profile.status!=='active')return
  if(m.type==='switchStage'){if(m.index===switchingTo&&['launch','node'].includes(m.stage))switchStep(m.index,m.stage);return}
  if(m.type==='nodeTime'){if(m.stamp===rttSeq&&Number.isInteger(m.ms))finishRTT(m.index,m.ms);return}
  if(m.type==='latency'){insights.result(m);return}
  if(m.type==='network'){
   profiles?.revision(m.bypassRevision)
   control.report(m);profiles?.paint()
   if(checkPending)finishCheck(m)
   if(enhanced&&running&&!attempt&&!$('#powerLive').disabled){
    if(m.ready===false&&!checkingTitle){
     checkingTitle=$('#liveTitle').textContent
     display('liveTitle','正在核对连接')
    }else if(m.ready&&checkingTitle){
     display('liveTitle',checkingTitle);checkingTitle=''
    }
   }
   return
  }
  if(m.type==='system'){if(running)systemStatus(m.on,m.note);return}
  if(m.type==='routes'){
   lines=m.nodes; if(running)display('liveDesc',lines[m.index]+(control.isTun()?' · TUN / IPv4':$('#toggleProxy').dataset.on==='1'?' · 系统代理已开启':''))
   resetRTT();$('#nativeRoutes').classList.toggle('withRTT',rttEnabled);$('#nativeRoutes').replaceChildren(...lines.map((v,i)=>detailedLine(i)))
   paintRoutes(m.index);lockRoutes(false);if(ask.open)updateAskLine()
   if(autoCheck())$('#quickCheck').click()
   display('profileInfo','已同步 '+lines.length+' 条线路')
   display('syncStatus',new Date().toLocaleTimeString('zh-CN'))
   if(!running)display('liveDesc','已选择 '+lines[m.index])
   return
  }
  if(m.type==='ready'){
   if(synced)return
   manualOnly=android&&!!m.manualOnly;profiles?.revision(m.bypassRevision)
   synced=true;$('#powerLive').disabled=false
   display('liveTitle','配置就绪');display('syncStatus',new Date().toLocaleTimeString('zh-CN'))
   display('profileInfo',`配置版本 ${session.profile.revision}　·　${m.nodes.length} 条线路`)
   lines=m.nodes;selected=0
   resetRTT();$('#nativeRoutes').classList.toggle('withRTT',rttEnabled);$('#nativeRoutes').replaceChildren(...lines.map((v,i)=>detailedLine(i)))
   const saved=lastRoute()
   const index=saved===null?0:session.profile.routes.findIndex(r=>r.id===saved)
   if(index>0){
    // Both clients start at index 0. Wait for native selection before
    // requesting a ticket, including when automatic startup is enabled.
    restoreTo=index
    lockRoutes(true)
    display('liveDesc','正在恢复上次线路…')
    post({action:'route',index,epoch:serial})
    return
   }
   paintRoutes(0)
   finishRestore(index<0)
  }
  if(m.type==='route'){
   if(restoreTo>=0){
    if(m.index!==restoreTo||m.changing)return
    paintRoutes(m.index);finishRestore();return
   }
   paintRoutes(m.index);lockRoutes(!!m.changing)
   if(m.changing){insights.connected(null);display('liveTitle','正在切换线路');$('#localAccess').inert=true;$('#runningTimer').hidden=true;clearInterval(clockId)}
   if(m.changing)switchStep(m.index,'node')
   else display('liveDesc','已选择 '+lines[m.index])
   if(afterSelection===m.index&&!m.changing){afterSelection=-1;startLease(m.index,false,promptSystem)}
  }
  if(m.type==='running'||m.type==='stopped'||m.type==='failed'){
   const a=attempt
   if(m.type==='running'&&enhanced&&(!a?.waiting||!stillCurrent(a)||a.index!==selected||
      m.attemptId!=null&&m.attemptId!==a.id||m.node!=null&&m.node!==a.node))return
   checkingTitle=''
   if(m.type==='failed'&&a&&!a.waiting&&a.retried&&retryableOpen.has(m.reason))return
   if(m.type==='failed'&&a&&stillCurrent(a)&&a.waiting&&!a.retried&&!startingLocal&&selected===a.index&&retryableOpen.has(m.reason)){
    a.waiting=false;a.retried=true;running=false
    insights.connected(null);showRunning(0);lockRoutes(true)
    display('liveTitle','正在重新验证')
    switchStep(a.index,'retry')
    setTimeout(()=>{if(stillCurrent(a))requestLease(a,false)},750)
    return
   }
   attempt=null;restoreTo=-1
   running=m.type==='running'
   if(running&&a?.waiting&&a.index===selected&&lineId(selected)===a.node){
    if(!profiles||profiles.confirmed(a.config,m))rememberRoute(a.node)
    manualOnly=false
   }
   if(m.type==='stopped'&&['system','notification'].includes(m.cause))manualOnly=true
   if(!running)insights.undo()
   insights.connected(running?m:null)
   showRunning(running?m.port:0);lockRoutes(false)
   display('liveTitle',running?(android?'VPN 已连接':m.tun?'虚拟网卡已连接':'本机代理运行中'):m.type==='failed'?(m.reason==='device_limit'?'在线设备已满':synced?'连接已中止':'无法载入线路'):'已停止')
   const issue={...reasons,node_timeout:'节点未及时确认，请重试或选择其他线路。',permission:'未获得 VPN 授权，请确认后再试。',download:'连接未完成，请切换网络或更新客户端后重试。',profile:'配置格式暂不兼容，请联系管理员核对。',core:'请确认完整解压内测包，保留所有组件后重试。',launch:android?'VPN 未能启动，请检查系统 VPN 设置并重试。':'本机代理未就绪，请确认程序文件完整并重试。'}
   Object.assign(issue,{apps_changed:'应用名单已更新，请先核对网络设置。',tun_admin:'请以管理员身份重新启动青阳。',tun_cancelled:'已取消虚拟网卡授权。',tun:'虚拟网卡未就绪，请检查驱动和其他 VPN。'})
   display('liveDesc',running?m.name:m.type==='failed'?issue[m.reason]||'请在「配置」中重新加载线路。':'已选择 '+lines[selected])
   if(m.type==='stopped'){
    if(m.cause==='system'||m.cause==='notification'){
     display('liveTitle',m.cause==='system'?'系统已断开 VPN':'已从通知栏断开')
     display('liveDesc','自动连接已暂停，点按连接可恢复。')
    }else if(m.proxyNote){
     display('liveTitle',m.cleanupPending?'请检查系统网络':'本机已断开')
     display('liveDesc',m.proxyNote)
    }
    display('profileInfo','已选择 '+lines[selected])
   }
   recordActivity(running?'连接成功':m.type==='stopped'?'已断开':'连接失败',running?m.name:m.type==='stopped'?$('#liveTitle').textContent+' · '+lines[selected]:$('#liveDesc').textContent)
   if(m.type==='failed'&&synced){$('#profileInfo').dataset.error='true';display('profileInfo',$('#liveDesc').textContent)}
   if(running){$('#profileInfo').removeAttribute('data-error');display('profileInfo','当前线路 · '+m.name)}
   const enable=promptSystem
   promptSystem=false;afterSelection=-1
   if(!running&&m.type==='failed')control.failure($('#liveDesc').textContent)
   if(m.cause==='timer')display('liveTitle','已定时断开')
   if(running&&m.tun)display('liveDesc',m.name+' · TUN / IPv4')
   else if(running&&autoProxy)systemStatus(m.systemOn,m.systemNote)
   else if(running&&enable)requestSystem(true)
   if(!synced)display('syncStatus','未应用')
  }
 })
 if(enhanced&&!android)post({action:'window'})
 $('#planShortcut').onclick=()=>section(4)
 $('#applyCard').onclick=()=>sync('redeem',{code:$('#cardCode').value.trim()})
 let period=2,receivedAt=0,meterFailed=false
 const gb=n=>n>0&&n<1?Math.round(n*1e6).toLocaleString('zh-CN')+' B':n>0&&n<100?Number(n.toFixed(3))+' MB':Number((n/1000).toFixed(3)).toLocaleString('zh-CN',{maximumFractionDigits:3})+' GB'
 const serverTime=()=>session.profile.ts+Math.max(0,Math.floor((Date.now()-receivedAt)/1000))
 let checkPending=false,checkTimeout
 function clearCheck(){
  checkPending=false;clearTimeout(checkTimeout)
  $('#reportText').value=''
  $('#checkReport').hidden=$('#nextCheck').hidden=true
  $('#nextCheck').onclick=null
  display('checkResult','核对套餐、设备名额、节点心跳和本机状态。不会更改系统设置。')
 }
 function lineHealth(i){
  const p=session?.profile,n=p?.nodes?.find(v=>v.name===lines[i])
  if(!n)return '未知'
  if(n.status!=='normal')return '维护或离线'
  if(!n.auto||!p.ts||meterFailed||Date.now()-receivedAt>=snapshotTTL*1000)return '待核验'
  if(!n.heartbeat||p.ts-n.heartbeat>20||n.health==='error')return '心跳异常'
  return '正常'
 }
 $('#runCheck').onclick=()=>{
  if(!enhanced||!session||!synced||checkPending)return
  clearCheck();checkPending=true
  display('checkResult','正在读取本机状态…')
  checkTimeout=setTimeout(()=>finishCheck(null),3000)
  control.refresh()
 }
 function finishCheck(m){
  clearTimeout(checkTimeout);checkPending=false
  if(!session||!synced)return
  const p=session.profile,count=(p.devices||[]).filter(v=>v.online).length
  const health=lineHealth(selected),limit=p.limit||2
  let text,action,pane
  if(!m)text='客户端暂未响应，请稍后重新检查。'
  else if(!navigator.onLine)text='系统报告离线，请检查网络。'
  else if(p.daily&&p.reserved>=p.quota*1e9){text='今日额度已分配完，请核对各节点用量。';action='查看用量';pane=5}
  else if(!running&&count>=limit){text='上次同步时设备名额已满。可断开旧设备或等租约到期。';action='查看连接设备';pane=2}
  else if(!control.canStart())text='虚拟网卡需要管理员权限，可改选系统代理。'
  else if(['维护或离线','心跳异常'].includes(health)){text='当前节点'+health+'，请核对线路。';action='查看线路';pane=1}
  else if(!!m.ready!==running)text='本机与页面状态不一致，请先断开再连接。'
  else if(running){text='本机已就绪。应用访问情况需要单独测速。';action='检测应用首包';pane=6}
  else{text='本机未连接。'+(profiles?.differs()?'请核对当前配置后连接。':'可返回首页连接。');action='返回连接页';pane=0}
  display('checkResult',text)
  if(action){display('nextCheck',action);$('#nextCheck').hidden=false;$('#nextCheck').onclick=()=>section(pane)}
  $('#reportText').value=[new Date().toISOString(),(android?'Android':'Windows')+' '+(updateVersion||''),
   '在线设备 '+count+' / '+limit,'节点状态 '+health,'本机 '+(!m?'未响应':m.ready?'就绪':'未就绪'),text].join('\n')
  $('#checkReport').hidden=false
 }
 function showNodes(){
  if(!session)return
  const profile=session.profile,nodes=profile.nodes||[]
  if(best>=0&&!eligible(best)){best=-1;refreshChecks()}
  const entitled=['active','awaiting_config','exhausted'].includes(profile.status)
  const stale=meterFailed||Date.now()-receivedAt>=snapshotTTL*1000
  $('#memberNodes').innerHTML=nodes.map(r=>nodeTile(r,r.auto?profile.ts:serverTime(),'',stale)).join('')
  const note=nodes.some(r=>r.auto)?(stale?'数据暂未同步，正在重新核验。':'最近同步 '+clockText(profile.ts)+'。'):''
  display('loadNote',nodes.length?note+rateNote:entitled?'暂无已公布的节点数据。':'套餐开通后可查看已公布的节点。')
 }
 function usageDetails(){
  if(!session)return
  const profile=session.profile
  const today=Math.floor((serverTime()+28800)/86400)*86400-28800
  const rows=(profile.samples||[]).filter(r=>period===2||r.ts>=(profile.auto?today-[6,29][period]*86400:serverTime()-[7,30][period]*86400))
  choose('period',period)
  const out=$('#readings')
  if(!rows.length){out.innerHTML='<p class="hint">所选范围暂无记录。'+(profile.auto?'使用线路后自动更新。':'管理员核对账单后，读数会显示在这里。')+'</p>';return}
  const peak=Math.max(1,...rows.map(r=>r.upload+r.download))
  out.innerHTML=`<div class="readKey"><span>上传</span><span>下载</span><small>${profile.auto?'每日使用量':'各次累计读数'} · MB</small></div>
   <ol>${rows.map(r=>`<li><div><time>${stamp(r.ts)}</time><small>${delta(r)}</small></div>
    <span><svg viewBox="0 0 100 5" preserveAspectRatio="none" aria-hidden="true"><rect width="${r.upload*100/peak}" height="5" fill="#11b69e"/><rect x="${r.upload*100/peak}" width="${r.download*100/peak}" height="5" fill="#337ffa"/></svg><small>↑ ${r.upload.toLocaleString('zh-CN')}　↓ ${r.download.toLocaleString('zh-CN')}</small></span></li>`).join('')}</ol>
    <p class="hint">${profile.auto?'按北京时间分日汇总，显示最近 30 个有流量的日期。':'从最近 30 笔中筛选，按北京时间倒序。增量按相邻两次累计值计算。'}</p>`
 }
 function usageStats(p){
  const used=(p.upload??0)+(p.download??0),limit=p.quota*1000
  const remaining=limit-used
  const stat=(label,value)=>`<div><small>${label}</small><b>${value}</b></div>`
  display('usageShortcut',p.sampled?gb(used)+' · 查看明细':'查看明细')
  const usedPct=limit?used*100/limit:0
  $('#usageStats').innerHTML=`<div class="usageTotals">${stat(p.daily?'今日使用':'累计使用',p.sampled?gb(used):'—')}${stat(remaining<0?'超出额度':'剩余额度',limit&&p.sampled?gb(Math.abs(remaining)):'—')}${stat(p.daily?'每日额度':'套餐额度',limit?gb(limit):'—')}</div>
    ${limit&&p.sampled?`<progress value="${Math.min(100,usedPct)}" max="100" aria-label="已使用比例"></progress>`:''}
    <div class="shareLine"><span>↑ 上传 ${p.sampled?gb(p.upload):'—'}</span><span>↓ 下载 ${p.sampled?gb(p.download):'—'}</span><b>${limit&&p.sampled?Number(usedPct.toFixed(2))+'%':''}</b></div>
    <p class="hint">${p.sampled?`${p.auto?'最近流量变化':'管理员录入于'} ${new Date((p.sampled+28800)*1000).getUTCFullYear()}-${stamp(p.sampled)}（北京时间） · 1 GB = 1000 MB`:'尚未录入用量，余额待核对。'}</p>`
  $('#perRoute').innerHTML=(p.breakdown||[]).map(b=>`<div class="accountRow"><span>${regionFlag(b.region)}${asText(b.name)}</span><strong>↑ ${gb(b.up/1e6)}　↓ ${gb(b.down/1e6)}</strong></div>`).join('')
  display('meterNote',p.daily?'所有节点共用每日 50 GB，上传与下载合计。北京时间 00:00 重置。'+allocationText(p)+(p.reserved>=50000000000?'今日额度已分配完，部分余量可能仍在其他节点。':''):p.auto?'自动计量 · 上传和下载合计，约每 5 秒采样。额度耗尽后所有节点停止服务，可能存在同步延迟。':'')
  showNodes();usageDetails()
 }
 $('#refreshUsage').onclick=()=>lockButton($('#refreshUsage'),()=>sync())
 $('#viewUsage').onclick=$('#usageShortcut').onclick=()=>section(5)
 all('[data-period]').forEach(b=>b.onclick=()=>{period=+b.dataset.period;usageDetails()})
 setInterval(()=>{if(session&&!document.hidden&&Date.now()-receivedAt>=snapshotTTL*1000){insights.late();if(!$('[data-section="5"]').hidden)showNodes()}},5000)
 function deviceList(profile){
  const entries=profile.devices||[]
  $('#devicesPanel').hidden=false
  display('onlineCount',entries.filter(v=>v.online).length+' / 2 在线')
  const list=$('#myDevices')
  list.replaceChildren()
  if(!entries.length)list.textContent='尚无已连接的设备。'
  for(const item of entries){
   const row=document.createElement('div'),name=document.createElement('span'),state=document.createElement('b')
   row.className='accountRow'
   name.textContent=item.platform+' · '+item.id.slice(0,8)
   state.textContent=item.blocked?'已停用':item.online?item.node+' · 在线'+(item.leaseUntil?' · 租约至 '+clockText(item.leaseUntil):''):'离线'
   state.classList.toggle('connectedDevice',item.online)
   row.append(name,state);list.append(row)
  }
 }
 function refreshOverview(profile){
  const bytes=(Number(profile.upload)||0)+(Number(profile.download)||0)
  const max=Number(profile.quota)*1000
  const known=!!profile.sampled&&max>0
  $('#quickQuota').hidden=!known
  if(!known)return
  display('quickUsed',(profile.daily?'今日已用 ':'已用 ')+gb(bytes)+' / '+profile.quota+' GB')
  display('quickLeft','剩余 '+gb(Math.max(0,max-bytes)))
  $('#quickQuota progress').value=Math.min(100,bytes/max*100)
 }
 function benefits(profile){
  refreshOverview(profile)
  deviceList(profile)
  const allowed=!['review','declined','suspended'].includes(profile.status)
  $('#cardArea').hidden=!allowed||profile.daily
  const fill=(id,entries,fallback)=>{
   $('#'+id).replaceChildren(...(entries.length?entries:[fallback]).map(v=>{const p=document.createElement('p');p.textContent=v;return p}))
  }
  const date=v=>new Date(v*1000).toLocaleDateString('zh-CN')
  display('planName',profile.plan||'我的套餐')
  display('planDeadline',profile.daily?'长期有效 · 每日 '+profile.quota+' GB':profile.expires?date(profile.expires)+' 到期':'')
  display('planShortcut',profile.plan?profile.plan+' · 查看权益':'查看与兑换')
  const total=(profile.upload+profile.download)/1000
  $('#usageMeter').hidden=!profile.sampled||!profile.quota
  $('#usageMeter').value=profile.sampled&&profile.quota?Math.min(100,total*100/profile.quota):0
  display('usageSummary',profile.sampled?(profile.daily?'今日已用 ':'已用 ')+total.toFixed(3)+' GB / '+(profile.quota||'—')+' GB　·　上传 '+profile.upload+' MB　下载 '+profile.download+' MB':profile.quota?'额度 '+profile.quota+' GB · 暂无用量数据':desc[profile.status])
  display('usageDate',profile.sampled?(profile.auto?'节点自动计量 · ':'管理员录入 · ')+new Date(profile.sampled*1000).toLocaleString('zh-CN'):'')
  if(profile.plans?.length)$('#memberPlans').innerHTML=profile.plans.map(planFace).join('')
  else fill('memberPlans',[],allowed?'暂未上架套餐。':'请先通过审批或恢复会员。')
  receivedAt=Date.now();meterFailed=false;insights.feed(session.account,profile)
  usageStats(profile)
  fill('memberHistory',(profile.history||[]).map(h=>date(h.ts)+'　'+h.via+' · '+h.plan+(h.days?' · +'+h.days+' 天 / '+h.quota+' GB':' · 长期有效 / 每日 '+(h.quota||profile.quota)+' GB')),'暂无权益记录。')
 }
 let webTransfer=null
 if(!native&&!offline&&window.crypto?.subtle){
  $('#buildSpeed').hidden=false
  const hash=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('')
  const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
  const abi=$('#buildABI')
  if(/Android/.test(navigator.userAgent))navigator.userAgentData?.getHighEntropyValues(['architecture','bitness']).then(v=>{
   if(v.architecture==='arm'&&v.bitness==='64'&&!webTransfer)abi.value='arm64-v8a'
  }).catch(()=>{})
  $('#webPause').onclick=()=>webTransfer?.abort()
  for(const link of all('[data-brand]'))link.onclick=async e=>{
   e.preventDefault()
   if(webTransfer||!session)return
   const account=session.account,platform=link.dataset.brand,controller=new AbortController()
   const valid=()=>!controller.signal.aborted&&session?.account===account&&!$('#builds').hidden
   let plan,ok=false,done=0,start=performance.now()
   const direct=$('#directBuild')
   webTransfer=controller;abi.disabled=true;direct.hidden=true;$('#webBar').hidden=false
   $('#webPercent').value=0;display('buildStatus','正在准备下载…')
   try{
    plan=await request('/api/connect/transfer/'+platform+(platform==='android'?'?abi='+abi.value:''))
    if(!valid()||plan.platform!==platform||plan.size<1024||plan.size>209715200||!Array.isArray(plan.chunks))throw Error()
    const key=await crypto.subtle.importKey('raw',bytes(plan.key),'AES-CBC',false,['decrypt'])
    const data=new Uint8Array(plan.size)
    let cursor=0
    const pull=async()=>{
     while(cursor<plan.chunks.length&&valid()){
      const c=plan.chunks[cursor++]
      if(!/^[a-f0-9]{64}$/.test(c.id)||c.n>2097152)throw Error()
      const timeout=setTimeout(()=>controller.abort('timeout'),35000)
      let enc
      try{
       const r=await fetch('/assets/qy.'+c.id+'.bin',{credentials:'omit',redirect:'error',signal:controller.signal})
       if(!r.ok||Number(r.headers.get('content-length'))>c.n+16)throw Error()
       enc=await r.arrayBuffer()
      }finally{clearTimeout(timeout)}
      if(enc.byteLength>c.n+16||await hash(enc)!==c.id)throw Error()
      const plain=await crypto.subtle.decrypt({name:'AES-CBC',iv:bytes(c.iv)},key,enc)
      if(plain.byteLength!==c.n||await hash(plain)!==c.hash)throw Error()
      if(!valid())throw Error()
      data.set(new Uint8Array(plain),c.off);done+=c.n
      const pct=Math.floor(done*100/plan.size)
      $('#webPercent').value=pct;display('buildStatus','正在下载 '+pct+'% · '+(done*1000/Math.max(1,performance.now()-start)/1048576).toFixed(1)+' MB/s')
     }
    }
    await Promise.all([pull(),pull()])
    if(done!==plan.size||await hash(data)!==plan.sha256||!valid())throw Error()
    const url=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'}))
    const a=document.createElement('a');a.href=url;a.download=plan.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),90000)
    ok=true;display('buildStatus','已校验 '+plan.version+' · '+(plan.size/1048576).toFixed(1)+' MB，已交给浏览器保存。')
   }catch{
    const cancelled=controller.signal.aborted&&controller.signal.reason!=='timeout'
    controller.abort()
    display('buildStatus',cancelled?'已取消下载':'加速下载暂不可用，可以重试或从源站下载。')
    direct.href=link.href;direct.hidden=cancelled
   }finally{
    if(plan&&session?.account===account)request('/api/connect/transfer-report',{platform,version:plan.version,abi:plan.abi,ticket:plan.ticket,ok,network:done,ms:Math.max(1,Math.ceil(performance.now()-start))}).catch(()=>{})
    webTransfer=null;abi.disabled=false;$('#webBar').hidden=true
   }
  }
 }
 onDevice(t=>{
  const links=all('[data-brand]')
  const preferred=['android','windows'].includes(location.hash.slice(1))?location.hash.slice(1):t.brand
  const best=links.find(a=>a.dataset.brand===preferred)
  for(const a of links){
   a.classList.toggle('recommended',a===best)
   a.classList.toggle('text',a!==best)
  }
  if(best)best.parentElement.prepend(best)
  display('recommendBuild',best?(preferred===t.brand?'本机推荐 ':'已选版本 ')+(preferred==='android'?'Android APK':'Windows x64 ZIP')+'。':'暂无匹配的推荐版本，可为其他设备下载。')
 })
 $('#resumeBanner button').onclick=()=>$('#resumeBanner').hidden=true
 function updateContinuity(login){
  const now=session.profile.ts||Math.floor(Date.now()/1000),left=login.expires-now
  const period=login.expires-login.issued
  $('#loginRail').hidden=!(period>0&&left>0)
  if(period>0&&left>0){
   $('#loginRemaining').value=Math.min(100,left*100/period)
   display('remainingDays',left>86400?'还剩约 '+Math.ceil(left/86400)+' 天':left>3600?'还剩约 '+Math.ceil(left/3600)+' 小时':'即将到期')
  }
  if(!updateVersion)return
  display('localVersion','v'+updateVersion);$('#localVersion').hidden=false
  // A version marker only controls a notice. It never authenticates a device.
  try{
   const prior=localStorage.getItem('cnkd-client-version')
   localStorage.setItem('cnkd-client-version',updateVersion)
   if(recovered&&prior&&prior!==updateVersion&&left>0&&login.renewable&&login.platform===(android?'Android':'Windows')&&session.profile.status==='active'){
    $('#resumeBanner span').textContent='已更新至 '+updateVersion+'，本机登录和配对已保留。'
    $('#resumeBanner').hidden=false
   }
  }catch{}
 }
 function render(next,first){
  const old=session
  if(old?.account!==next.account){period=2;clearRoutePreferences()}
  session=next
  $('#checkPref').setAttribute('aria-checked',String(autoCheck()))
  const profile=session.profile,state=profile.status,active=state==='active'
  $('#signed').hidden=false;$('#visitor').hidden=true
  display('displayName',session.name)
  $('#adminEntry').hidden=native||!session.canAdmin
  const waiting=state==='review'||state==='declined'
  $('#builds').hidden=native||offline||waiting||state==='suspended'
  $('#reviewCard').hidden=!waiting
  $('.liveStatus').hidden=$('#memberQuick').hidden=waiting
  if(waiting&&old?.profile.status!==state||!waiting&&['review','declined'].includes(old?.profile.status))section(0)
  if(waiting){
   insights.clear()
   clearRoutePreferences()
   const local=ts=>ts?new Date(ts*1000).toLocaleString('zh-CN'):''
   display('reviewTitle',state==='review'?'等待管理员审批':'注册申请未通过')
   display('reviewText',desc[state])
   display('reviewTime','已提交申请　'+local(profile.submitted))
   display('reviewResult',state==='review'?'等待审批 · 本页将自动刷新':'未通过　'+local(profile.reviewed))
  }
  display('myProfile',session.username?'@'+session.username+'　·　'+session.email:'')
  const login=next.login
  $('#loginDetails').hidden=!login
  if(login){
   display('loginPlatform',login.platform==='Web'?'浏览器':login.platform)
   display('loginDeadline',new Date(login.expires*1000).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+' 北京时间')
   display('loginNote',login.renewable?
    (native?'从登录起固定 15 天。直接覆盖更新可保留本机配对，更新不会延长有效期。':'从登录起固定 15 天，关闭浏览器后仍可继续使用。')+'退出、撤权或清除本机数据后需要重新授权。':
    '本次一证通行没有签发刷新凭据，只能保持到上述时间。请联系管理员核对应用的刷新令牌设置。')
  }
  hasTests=insights.configure(session.account,profile)
  arrange()
  if(!waiting)benefits(profile)
  else receivedAt=Date.now()
  if(login)updateContinuity(login)
  recovered=false;retries=0
  display('accountRef',(waiting?'申请标识　':'会员标识　')+session.account)
  display('accessStatus',states[state]);display('expires',profile.daily?'长期有效':profile.expires?new Date(profile.expires*1000).toLocaleDateString('zh-CN'):'—')
  $('#openClient').hidden=native||offline||waiting||state==='suspended'
  $('#reloadConfig').hidden=!modern||!active
  display('engineDetails',modern?nativeInfo:'仅支持青阳 Windows 和 Android 客户端。每个账号最多两台设备同时在线。')
  choose('startup',choice());showProxyChoice();control.configure(active?session.account:null);profiles?.configure(active?session.account:null);note.textContent=''
  if(updateVersion&&(sessionUI||!waiting&&state!=='suspended')&&(!old||old.profile.status!==state||old.account!==session.account))post({action:waiting||state==='suspended'?'noApproval':'approved'})
  if(updateVersion&&!first&&synced&&active&&old?.account===session.account&&old.profile.revision===profile.revision&&old.profile.status===state&&JSON.stringify(old.profile.routes)!==JSON.stringify(profile.routes)
    &&profile.routes?.some(v=>v.id===old.profile.routes?.[selected]?.id)&&!$('#powerLive').disabled){
   lockRoutes(true);post({action:'routes',names:profile.routes.map(r=>r.name),nodes:profile.routes.map(r=>r.id),epoch:serial});return
  }
  const changed=first||!synced||JSON.stringify(old?.profile.routes)!==JSON.stringify(profile.routes)||old?.account!==session.account||old?.profile.revision!==profile.revision||old?.profile.status!==state
  if(!changed&&active){post({action:'checked',epoch:serial});display('syncStatus',new Date().toLocaleTimeString('zh-CN'));return}
  serial++;synced=false;running=false;ask.close();resetRoutes()
  $('#powerLive').disabled=!synced
  $('#nativeRoutes').replaceChildren()
  display('liveTitle',active?modern?'正在同步线路':native?'请升级客户端':'服务已开通':states[state])
  display('syncStatus',active&&modern?'正在校验':new Date().toLocaleTimeString('zh-CN'))
  display('liveDesc',profile.daily&&state==='exhausted'?'今日额度已用完，北京时间 00:00 恢复。':desc[state]);display('profileInfo',active?`会员专属配置　·　版本 ${profile.revision}`:desc[state])
  if(!active)post({action:'clear'})
  else if(modern&&profile.routes?.length)post({action:'sync',names:profile.routes.map(r=>r.name),nodes:profile.routes.map(r=>r.id),epoch:serial})
  else if(modern){post({action:'clear'});display('liveTitle','暂无可用线路');display('liveDesc','请联系管理员检查节点状态。')}
  else if(native)display('liveDesc',reasons.brand_only)
  else display('profileInfo','配置仅在青阳客户端登录后自动同步，无法从网页导出。')
 }
 if(native&&!offline){
  $('#releaseTools').hidden=false
  if(navigator.userAgent.includes('CNKD-Transfer/1')){
   $('#updateOptions').hidden=false
   display('updateLabel',android?'仅在非计费 Wi-Fi 下自动下载':'自动下载更新')
   $('#updateAuto').onclick=()=>post({action:'autoUpdate',enabled:$('#updateAuto').getAttribute('aria-checked')!=='true'})
   $('#pauseUpdate').onclick=()=>{post({action:'pauseUpdate'});display('updateStatus','正在暂停…')}
   post({action:'updateState'})
  }
  const legacy=$('#upgradeHint')
  const checkOld=async()=>{
   try{
    const v=await request('/api/connect/version/'+(android?'android':'windows'))
    if(v.paused||!v.version)return
    display('upgradeTitle','发现青阳 '+v.version)
    if(!legacy.open)legacy.showModal()
   }catch{display('releaseHint','更新检查失败，请稍后重试。')}
  }
  $('#skipUpgrade').onclick=()=>legacy.close()
  $('#copyUpgrade').onclick=async()=>{
   try{await navigator.clipboard.writeText('https://vpn.cnkd.fun/app/');$('#copyUpgrade').textContent='已复制'}catch{$('#copyUpgrade').textContent='vpn.cnkd.fun/app/'}
  }
  $('#checkRelease').onclick=()=>updateVersion?post({action:'checkRelease'}):checkOld()
  display('releaseHint',updateVersion?'当前版本 '+updateVersion+' · 启动时自动检查，线路独立同步。':'请从会员中心下载新版，启用应用内更新。')
  if(!updateVersion)checkOld()
 }
 let metering=false
 async function meter(){
  if(document.hidden||!session||busy||metering||(!session.profile.auto&&(!session.profile.nodes?.some(n=>n.auto)||$('[data-section="5"]').hidden)))return
  if(!modern&&!['0','2','4','5'].some(i=>!$('[data-section="'+i+'"]').hidden))return
  const old=session
  metering=true
  try{
   const v=await request('/api/connect/meter',{})
   if(old!==session||busy)return
   if(v.revision!==old.profile.revision||v.status!==old.profile.status||(modern&&v.routes&&JSON.stringify(v.routes)!==JSON.stringify(old.profile.routes))){
    if(v.status!=='active'){post({action:'clear'});showRunning(0)}
    await sync();return
   }
   Object.assign(old.profile,v);benefits(old.profile)
  }catch(e){
   if(old===session&&!busy){
    if(e.message==='authorization_required')await sync()
    else{meterFailed=true;insights.late();showNodes();display('meterNote','数据暂未刷新，已保留上次读数。')}
   }
  }finally{metering=false}
 }
 setInterval(meter,6000)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)meter()})
 async function sync(action='config',body={},first=false){
  if(busy)return
  busy=true
  const current=serial
  $('#syncNow').classList.add('spinning')
  try{
   const next=await request('/api/connect/'+action,body)
   if(!next?.profile||!next.account)throw Error('unavailable')
   if(current!==serial)return
   render(next,first)
   if(action==='redeem'){$('#cardCode').value='';display('memberNote','兑换成功，套餐权益已更新。')}
   clearInterval(refresh)
   refresh=setInterval(()=>{if(session?.profile.status!=='review'||!document.hidden)sync()},next.profile.status==='review'?30000:120000)
  }catch(e){
   if(current!==serial)return
   const denied=['authorization_required','blocked','identity_required','renewal_failed','scope','device_blocked'].includes(e.message)
   if(!session&&!denied){
    deferRestore()
   }else if(denied){
    clearSession();display('feedback',errorText(e));display('availability',native?'请在系统浏览器中完成授权。':'请使用 CNKD 一证通行登录。')
    if(sessionUI)post({action:'noApproval'})
   }else{
    if(action==='config'&&synced&&modern&&session?.profile.status==='active'&&(e.message==='unavailable'||e.message==='busy'||['TypeError','TimeoutError','AbortError'].includes(e.name))){
     // The native device lease still enforces expiry, suspension and revocation.
     display('syncStatus','待重试')
     clearInterval(refresh);refresh=setInterval(()=>sync(),15000)
    }else if(action==='config'){
     serial++;post({action:'clear'});synced=running=false;resetRoutes();$('#powerLive').disabled=true;ask.close();display('syncStatus','待重试');display('liveTitle','等待重新同步');display('liveDesc','暂时无法确认服务状态。')
    }
    display('memberNote',errorText(e))
   }
  }finally{busy=false;$('#syncNow').classList.remove('spinning')}
 }
 $('#syncNow').onclick=()=>sync()
 $('#reviewRefresh').onclick=e=>lockButton(e.currentTarget,()=>sync())
 $('#linkBrowser').onclick=e=>lockButton(e.currentTarget,()=>{
  const pin=$('#pin').value.trim()
  if(!/^[0-9]{8}$/.test(pin)){$('#pin').focus();display('feedback','请输入客户端显示的 8 位数字。');return}
  return authorized('link',{ticket,pin})
 })
 $('#pin').onkeydown=e=>{if(e.key==='Enter')$('#linkBrowser').click()}
 $('#reopenBrowser').onclick=()=>{
  if(!paired||Date.now()>=pairDeadline)return
  display('feedback','')
  post({action:'browser',ticket:paired})
 }
 function endPair(t,reason){
  if(!t||paired!==t)return
  clearSession()
  auth('cancel',{ticket:t}).catch(()=>{})
  if(reason)display('feedback',reason)
 }
 $('#cancelPair').onclick=()=>endPair(paired,'')
 $('#login').onclick=e=>lockButton(e.currentTarget,async()=>{
  if(exitRequested()||exiting)return
  if(!native)return authorized('start')
  pauseRestore()
  const started=Date.now()
  const current=serial,identity=await getIdentity()
  if(current!==serial||exitRequested())return
  const data=await auth('pair',identity)
  if(current!==serial||exitRequested())return
  paired=data.ticket;display('pairNumber',data.pin);show('pair')
  post({action:'browser',ticket:paired})
  pairDeadline=started+300000
  const tickPair=()=>{
   const left=Math.max(0,Math.ceil((pairDeadline-Date.now())/1000))
   if(!left)return endPair(data.ticket,'配对码已过期，请重新发起登录。')
   display('pairLeft',String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0'))
  }
  pairClock=setInterval(tickPair,1000)
  tickPair()
  let polling=false
  poll=setInterval(async()=>{
   if(polling)return
   polling=true
   const t=paired
   try{
    const reply=await auth('finish',{ticket:t})
    if(paired!==t)return
    if(reply.pending){if(feedback.textContent.includes('自动重试'))feedback.textContent='';return}
    clearInterval(poll);clearInterval(pairClock);paired='';display('pairNumber','');show('loading');await sync('config',{},true)
   }catch(e){
    if(paired!==t)return
    if(['pair_expired','not_enabled','authorization_required','blocked','suspended','device_blocked'].includes(e.message))endPair(t,errorText(e))
    else display('feedback','网络暂时不可用，正在自动重试配对。')
   }
   finally{polling=false}
  },2600)
 })
 addEventListener('hashchange',()=>{
  if(offline||native||!/^#pair=[\w-]{43}$/.test(location.hash))return
  ticket=location.hash.slice(6)
  history.replaceState({},'',url.pathname)
  clearSession();show('link')
 })
 let restoreTimer=0,restoring=false,retries=0,restoreId=0,recovered=false
 function pauseRestore(){
  clearTimeout(restoreTimer);restoreTimer=0;restoreId++;restoring=false
 }
 function deferRestore(){
  pauseRestore()
  if(session||paired||exitRequested())return
  show('retry')
  $('#restoreNote').textContent=navigator.onLine?'暂时无法核验账号。保留本机登录，稍后自动重试。':'当前离线。恢复网络后将自动核验本机登录。'
  if(navigator.onLine&&retries<3){
   const delay=[3000,7000,15000][retries++]
   restoreTimer=setTimeout(()=>{if(!document.hidden)init()},delay)
  }else if(navigator.onLine)$('#restoreNote').textContent='暂时无法核验账号。请检查网络后重试，无需重复配对。'
 }
 async function init(){
  if(restoring||session||paired||busy)return
  pauseRestore()
  const attempt=restoreId
  $('#login').disabled=true
  if(native&&!modern){show('login');display('availability','此版本已停止连接。请在系统浏览器登录 vpn.cnkd.fun/app/，下载最新版本。');return}
  if(offline){show('login');display('availability','请在官网或桌面客户端中登录。');return}
  if(exitRequested())return signOut()
  if(res==='paired'){show('paired');return}
  if(ticket&&/^[\w-]{43}$/.test(ticket)){show('link');return}
  restoring=true
  show('restore')
  try{
   const status=await request('/api/connect/status')
   if(attempt!==restoreId||exitRequested())return
   if(typeof status.signedIn!=='boolean'||typeof status.enabled!=='boolean')throw Error('unavailable')
   if(!status.enabled){show('login');display('availability','一证通行暂未开放，可先体验客户端。');return}
   recovered=status.signedIn
   if(status.signedIn){
    show('loading');await sync('config',{},true)
   }else{
    show('login')
    $('#login').disabled=false
    display('availability',native?'请在系统浏览器完成授权，密码只在一证通行页面输入。':'密码只在一证通行页面输入。')
    if(sessionUI)post({action:'noApproval'})
    if(res)display('feedback',reasons[res]||'请重新发起登录。')
   }
  }catch{if(attempt===restoreId)deferRestore()}
  finally{if(attempt===restoreId)restoring=false}
 }
 $('#retryStatus').onclick=()=>{retries=0;init()}
 $('#retryLogout').onclick=signOut
 const resumeWhenReady=()=>{if(!document.hidden&&navigator.onLine&&!$('[data-step="retry"]').hidden) init()}
 addEventListener('online',resumeWhenReady)
 document.addEventListener('visibilitychange',resumeWhenReady)
 addEventListener('pageshow',e=>{if(e.persisted){clearSession();init()}})
 init()
}
