// Synthetic, in-memory bridge only, included in the standalone review file.
const mode=demo.mode,phone=demo.mobile
const agent=(phone?'Android CNKD-Android/1':'Windows CNKD-Desktop/1 CNKD-Elevated/1 CNKD-AutoProxy/1 CNKD-SystemProxy/1')+' CNKD-Preview/1 CNKD-Network/1 CNKD-Device/6 CNKD-Update/0.7.8 CNKD-SessionUI/1 CNKD-Routing/1 CNKD-Probes/10 CNKD-TTFB/1 CNKD-NodeRTT/1 CNKD-Transfer/1'
const demoNavigator={userAgent:agent,onLine:true,clipboard:{writeText:async()=>{throw Error('offline')}}}
const prefs=new Map([['cnkd-theme',demo.dark?'dark':'light'],['cnkd-choice-preview',mode==='first'?'0':'1']])
// The live scene represents a previously validated connection.
if(mode!=='first')prefs.set('cnkd-success-preview',JSON.stringify(phone?
 {version:1,node:1,mode:'vpn',policy:2,mtu:1400,dns:'auto',revision:0}:
 {version:1,node:1,mode:'system',policy:2}))
if(mode==='upgrade')prefs.set('cnkd-client-version','0.7.3')
// The sandbox cannot use persistent storage. Restart only this simulated client.
for(const [key,value] of demo.saved||[])prefs.set(key,value)
addEventListener('message',e=>{
 if(e.source===parent&&e.data==='restart')parent.postMessage({saved:[...prefs]},'*')
})
const demoStorage={getItem:k=>prefs.get(k)??null,setItem:(k,v)=>prefs.set(k,v),removeItem:k=>prefs.delete(k)}
const sleep=n=>new Promise(resolve=>setTimeout(resolve,n))
let id=0,run=false,epoch=0,blocked=mode==='retry',out=false,seq=0
const platform=phone?'Android':'Windows'
const start=Math.floor(Date.now()/1000)
const routes=['香港 01','首尔 01','洛杉矶 01'].map((name,i)=>({id:i+1,name}))
const rates=[4.5,6.6,3.7,2.9,5.1,7.2,3.6,5.2,4.8,2.1,4.2,5.3]
const samples=[]
let upBytes=1072000000,downBytes=6578000000
function point(t,n){
 upBytes+=Math.floor((n%4+2)*0.31*1e6*6)
 downBytes+=Math.floor(rates[n%rates.length]*1e6*6)
 return {ts:t,upBytes,downBytes,auto:true,revision:1}
}
for(let n=0;n<51;n++)samples.push(point(start-(50-n)*6,n))
const profile=()=>{
 const now=Math.floor(Date.now()/1000)
 const n=Math.floor((now-start)/6)
 while(seq<n)samples.push(point(start+6*++seq,seq+50))
 const latest=samples.at(-1),upload=Math.floor(upBytes/1e6),download=Math.floor(downBytes/1e6)
 const nodes=routes.map((v,i)=>({...v,region:['HK','KR','US'][i],capacity:[20,20,200][i],status:'normal',health:'ready',auto:true,upMbps:1,downMbps:[4,6,19][i],rate:[5,7,20][i],heartbeat:now,sampled:now}))
 return {...latest,upload,download,routes,status:'active',nodes,quota:50,reserved:Math.ceil((upBytes+downBytes)/16000000)*16000000,plan:'青阳 · 长期全节点',daily:true,sampled:latest.ts,
  samples:[0,1,2,3,4,5,6,8].map((d,i)=>({kind:'daily',ts:latest.ts-d*86400,upload:i?350+i*180:upload,download:i?Math.floor(rates[i]*1582):download})),
  breakdown:nodes.map((r,i)=>({...r,up:[upBytes-300000000,200000000,100000000][i],down:[downBytes-3100000000,1800000000,1300000000][i]})),
  devices:[{id:'local-01',platform,online:run,node:routes[id].name}],history:[{ts:start-5*86400,via:'后台开通',plan:'青阳 · 长期全节点',quota:50}]}
}
const demoFetch=async (url,options)=>{
 const action=url.split('/').at(-1)
 if(action==='status'){
  await sleep(mode==='upgrade'?1600:250)
  if(blocked){blocked=false;return {ok:false,json:async()=>({error:'unavailable'})}}
  return {ok:true,json:async()=>({enabled:true,signedIn:!out})}
 }
 if(action==='open'){await sleep(450);return {ok:true,json:async()=>({node:JSON.parse(options.body).node,nonce:'demo'})}}
 if(action==='logout'){out=true;return {ok:true,json:async()=>({})}}
 if(action==='meter')return {ok:true,json:async()=>profile()}
 if(action==='config')return {ok:true,json:async()=>({account:'preview',name:'体验会员',username:'demo',email:'demo@example.org',login:{issued:start-5*86400,expires:start+10*86400,renewable:true,platform},profile:profile()})}
 throw Error('offline')
}
const bridge=new EventTarget()
if(phone)window.CNKDAndroid=bridge
else{if(!window.chrome)window.chrome={};window.chrome.webview=bridge}
function emit(msg,delay=50){
 const data={epoch,...msg}
 setTimeout(()=>phone?dispatchEvent(new CustomEvent('qingyang',{detail:data})):bridge.dispatchEvent(new MessageEvent('message',{data})),delay)
}
let probe=0,deadline=0,alarm,tun=false,systemOn=false
function report(){
 emit({type:'network',ready:run,adapter:run?(phone?'tun0':tun?'CNKD-Preview':''):'',
  systemOn,elevated:agent.includes('CNKD-Elevated/1'),workingSet:run?41943040:0,
  bypassCount:0,secondsLeft:Math.max(0,Math.ceil((deadline-Date.now())/1000))})
}
bridge.postMessage=raw=>{
 const m=JSON.parse(raw)
 if(['stop','clear','sync'].includes(m.action)){clearTimeout(alarm);deadline=0}
 if(m.action==='network')report()
 if(m.action==='timer'&&run){
  clearTimeout(alarm);deadline=m.minutes?Date.now()+m.minutes*60000:0
  if(deadline)alarm=setTimeout(()=>{run=false;emit({type:'stopped',cause:'timer'})},m.minutes*60000)
  report()
 }
 if(m.action==='system')systemOn=!!m.index
 if(m.action==='sync'){epoch=m.epoch;run=false;id=0;emit({type:'ready',nodes:m.names})}
 if(m.action==='route'){id=m.index;emit({type:'route',index:id,changing:run})}
 if(m.action==='start'||m.action==='route'&&run){
  id=m.index;run=true;tun=!!m.tun;systemOn=!!m.systemProxy
  emit({type:'switchStage',index:id,stage:'launch'},550)
  emit({type:'running',attemptId:m.attemptId,node:routes[id].id,tun,name:routes[id].name,port:phone?-1:12501,policy:m.policy,systemOn:!!m.systemProxy,systemNote:'演示环境，不会更改电脑设置。'},820);setTimeout(report,830)
 }
 if(m.action==='clear'||m.action==='stop'){run=false;emit({type:'stopped'},150)}
 if(m.action==='system')emit({type:'system',on:!!m.index,note:'演示环境，不会更改电脑设置。'})
 if(m.action==='nodeTime')emit({type:'nodeTime',index:m.index,stamp:m.stamp,ms:[49,74,172][m.index]},250+m.index*160)
 if(m.action==='autoUpdate')emit({type:'transfer',auto:m.enabled,percent:-1,text:'仅在本地演示中生效'})
 if(m.action==='latency')emit({type:'latency',metric:'ttfb',index:m.index,stamp:m.stamp,ms:[63,85,127,182,153,241,302,92,151,99][m.index]+id*42+(++probe%7)*3},240+m.index*19)
 if(m.action==='checkRelease')document.querySelector('#releaseHint').textContent='当前为本地预览，不会下载或安装更新。'
}
document.addEventListener('click',e=>{
 if(e.target.closest('a,#copyAddress,#login,#linkBrowser,#copyUpgrade')){
  e.preventDefault();e.stopImmediatePropagation()
  if(e.target.closest('#login'))document.querySelector('#feedback').textContent='仅供离线预览，选择顶部场景重新体验。'
  else message('本地预览已关闭外部跳转、下载和复制。')
 }
},true)

