function networkInsights({native,capable,android,send,openTests,change,edited}){
 const policies=['全局','绕过局域网','绕过局域网和大陆']
 const modes=['进入青阳的流量通过所选线路转发。','本地网络 IPv4 地址直连，其他流量通过所选线路。','局域网与大陆 IPv4 网段直连，其他流量通过所选线路。'+(android?'':' .cn 域名也直连，分流时会在本机解析域名。')]
 const text=(id,value)=>$('#'+id).textContent=value
 let key='',policy=2,active=-1,route='',enabled=false,locked=false,previousPolicy=null
 const save=n=>{policy=n;try{localStorage.setItem(key,String(n))}catch{}}
 const updatePolicy=()=>{
  $('#askModeRow').hidden=$('#policyBox').hidden=!enabled
  $('#askMode').value=String(policy)
  choose('policy-id',policy)
  for(const b of all('[data-policy-id]'))b.disabled=locked
  text('modeState',active<0?'下次连接生效':'当前 · '+policies[active])
  text('policyNote',modes[policy]+(android?' 仅适用于进入 VPN 的流量。':navigator.userAgent.includes('CNKD-Network/1')?' 仅适用于青阳接管的流量。':' 仅适用于使用系统代理或本机端口的应用。'))
 }
 for(const b of all('[data-policy-id]'))b.onclick=()=>{
  const next=Number(b.dataset.policyId)
  if(!enabled||locked||next===policy)return
  if(active>=0&&!confirm('切换到「'+policies[next]+'」会重新连接当前线路，现有连接会中断。继续吗？'))return
  if(active>=0){
   previousPolicy=policy;policy=next;updatePolicy();change()
  }else{save(next);updatePolicy();edited()}
 }
 $('#openTests').onclick=openTests
 let range=60,previous=null,samples=[],lastAccount='',late=false,inspectTime=null
 function speed(v){
  if(!Number.isFinite(v))return '—'
  const [div,unit]=v>=1e6?[1e6,' MB/s']:v>=1000?[1e3,' KB/s']:[1,' B/s']
  return Number((v/div).toFixed(div===1?0:2))+unit
 }
 const plot=$('#flowPlot'),traces=$('#flowTraces'),other=$('#flowTracesUp'),reduced=matchMedia('(prefers-reduced-motion: reduce)')
 const channels=['Down','Up'].map(name=>({key:name.toLowerCase(),curve:$('#curve'+name),area:$('#area'+name),dot:$('#dot'+name)}))
 const canAnimate=()=>!document.hidden&&!reduced.matches&&!document.body.classList.contains('quiet')&&plot.getClientRects().length
 const visiblePoints=()=>previous?samples.filter(r=>previous.ts-r.t<=range):[]
 const xAt=t=>640*(1-(previous.ts-t)/range)
 let scale=1,slide=null,visible=[],lastFrame=0
 const yAt=v=>96-90*v/scale
 function axisLimit(v){
  if(!v)return 1000
  const unit=10**Math.floor(Math.log10(v))
  return [1,1.25,1.5,2,2.5,3,4,5,6,7.5,8,9,10,12.5].find(n=>n*unit>=1.045*v)*unit
 }
 function dots(r,arrive=false){
  for(const c of channels){
   c.dot.hidden=!r
   if(!r)continue
   c.dot.style.setProperty('--dot',xAt(r.t)/6.4+'%')
   c.dot.style.top=yAt(r[c.key])+'%'
   if(arrive&&canAnimate()){
    c.dot.getAnimations().forEach(a=>a.cancel())
    c.dot.animate([{opacity:.25,scale:.65},{opacity:1,scale:1.25,offset:.6},{opacity:1,scale:1}],{duration:250,easing:'ease-out'})
   }
  }
 }
 function stopSlide(){
  if(slide){slide.onfinish=null;slide.cancel();slide=null}
  for(const a of other.getAnimations())a.cancel()
 }
 function paths(rows){
  for(const c of channels){
   const pts=rows.map(r=>[xAt(r.t),yAt(r[c.key])])
   const d=trafficCurve(pts)
   c.curve.setAttribute('d',d)
   c.area.setAttribute('d',pts.length>1?d+'L640 100L'+pts[0][0]+' 100Z':'')
  }
 }
 function draw(advance=false){
  const now=previous?.ts||0,priorScale=scale,priorTime=lastFrame
  const before=visible
  visible=visiblePoints();lastFrame=now
  const last=visible.at(-1)
  const peak=Math.max(0,...visible.map(r=>Math.max(r.down,r.up)))
  scale=axisLimit(peak)
  stopSlide()
  for(const c of channels){
   const label=$('#rate'+(c.key==='up'?'Up':'Down'))
   const [value,unit]=(late?'—':speed(last?.[c.key])).split(' ')
   label.textContent=value
   const high=visible.reduce((max,row)=>Math.max(max,row[c.key]),0)
   text('peak'+(c.key==='up'?'Up':'Down'),last&&!late?'峰值 '+speed(high):'')
   if(unit){const u=document.createElement('small');u.textContent=' '+unit;label.append(u)}
  }
  text('flowStart',now?clockText(now-range):'—')
  text('flowStatus',late?'采样中断 · 正在重试':now?clockText(now)+' 更新':'等待数据')
  text('flowMax',last?speed(scale):'')
  text('flowEmpty',late?'等待重新采样':'等待下一次采样')
  $('#flowEmpty').hidden=!!last
  plot.classList.toggle('stale',late)
  plot.setAttribute('aria-label','实时流量图，'+(late?'采样中断':last?'下载 '+speed(last.down)+'，上传 '+speed(last.up):'等待采样')+'。左右方向键查看采样，Esc 关闭读数')
  const follow=advance&&!late&&inspectTime===null&&before.length&&visible.length>=2&&before.at(-1)===visible.at(-2)&&now>priorTime&&scale/priorScale<=6&&priorScale/scale<=6&&canAnimate()
  if(follow){
   // Move the existing samples together. Keep the exiting point until it clears the left edge.
   const rows=before.concat(last)
   paths(rows);dots(null)
   const dx=(now-priorTime)/range*100
   const frames=[{transform:'translateX('+dx+'%) scaleY('+scale/priorScale+')'},{transform:'none'}]
   const timing={duration:460,easing:'cubic-bezier(.22,.74,.31,1)'}
   other.animate(frames,timing)
   slide=traces.animate(frames,timing)
   slide.onfinish=()=>{slide=null;paths(visible);dots(last,true)}
  }else{
   paths(visible)
   inspectSample(visible.find(r=>r.t===inspectTime))
  }
 }
 function inspectSample(r){
  if(slide){stopSlide();paths(visible)}
  const out=$('#flowCursor'),mark=$('#flowMarker')
  inspectTime=r?.t??null
  out.hidden=$('#flowMarkerUp').hidden=mark.hidden=!r
  dots(r||(!late&&visible.at(-1)))
  if(!r)return
  const offset=xAt(r.t)/640
  $('#flowMarkerUp').style.left=mark.style.left=(offset*100)+'%'
  out.classList.toggle('end',offset>.5)
  const fields=[clockText(r.t),'↓ '+speed(r.down),'↑ '+speed(r.up)]
  fields.forEach((v,i)=>{if(out.children[i].textContent!==v)out.children[i].textContent=v})
 }
 function settle(){
  if(slide){stopSlide();paths(visible);dots(!late&&visible.at(-1))}
 }
 document.addEventListener('visibilitychange',settle)
 reduced.addEventListener('change',settle)
 $('#calm').addEventListener('click',settle)
 plot.onpointerdown=plot.onpointermove=e=>{
  const points=visiblePoints()
  if(!points.length)return
  const region=e.target.closest('.ratePanel')
  if(!region)return
  const box=$('.sparkArea',region).getBoundingClientRect(),offset=Math.min(1,Math.max(0,(e.clientX-box.left)/box.width))
  const ts=previous.ts-(1-offset)*range
  const nearest=points.reduce((a,b)=>Math.abs(b.t-ts)<Math.abs(a.t-ts)?b:a)
  inspectSample(Math.abs(nearest.t-ts)<=Math.max(8,range/15)?nearest:null)
 }
 plot.onpointerleave=e=>{if(e.pointerType!=='touch')inspectSample(null)}
 plot.onblur=plot.onpointercancel=()=>inspectSample(null)
 plot.onkeydown=e=>{
  if(e.key==='Escape')return inspectSample(null)
  const points=visiblePoints()
  if(!points.length||!['Home','End','ArrowRight','ArrowLeft'].includes(e.key))return
  e.preventDefault()
  const i=points.findIndex(v=>v.t===inspectTime),end=points.length-1
  const at=e.key==='Home'?0:e.key==='End'?end:e.key==='ArrowLeft'?(i<0?end:i-1):i+1
  inspectSample(points[Math.min(end,Math.max(at,0))])
 }
 for(const b of all('[data-range]'))b.onclick=()=>{range=+b.dataset.range;choose('range',range);draw()}
 function feed(account,p){
  const valid=p.auto&&Number.isFinite(p.ts)&&Number.isFinite(p.upBytes)&&Number.isFinite(p.downBytes)&&p.upBytes>=0&&p.downBytes>=0
  if(valid&&previous&&account===lastAccount&&p.revision===previous.revision&&p.ts<previous.ts)return
  $('#speedCard').hidden=!valid
  if(!valid||lastAccount!==account||previous&&(p.revision!==previous.revision||p.upBytes<previous.up||p.downBytes<previous.down)){
   previous=null;samples=[];lastAccount=account;inspectTime=null
  }
  if(!valid){late=false;inspectTime=null;draw();return}
  const dt=previous?p.ts-previous.ts:0
  if(dt>0&&dt<=18)samples.push({t:p.ts,up:(p.upBytes-previous.up)/dt,down:(p.downBytes-previous.down)/dt})
  if(dt>18)samples=[]
  if(!previous||dt>0)previous={ts:p.ts,up:p.upBytes,down:p.downBytes,revision:p.revision}
  samples=samples.filter(v=>p.ts-v.t<=300)
  late=false;draw(dt>0&&dt<=18)
 }
 // Keep the original eight indexes stable for 0.7.1 and 0.7.2.
 const availableTiles=all('.serviceTile')
 const firstByte=native&&navigator.userAgent.includes('CNKD-TTFB/1')
 if(firstByte){
  text('testTitle','应用首包延迟');text('openTestLabel','首包检测')
  text('testNote','从开始连接到收到 HTTPS 响应的首个字节（TTFB），含建立连接、TLS 握手和服务端等待时间。每项只请求一次，不跟随跳转，不等待正文下载完成。结果不代表带宽、登录或内容可用性。检测会消耗少量流量，最近 10 次记录在换线或断开后清空。')
 }
 const count=Number(navigator.userAgent.match(/\bCNKD-Probes\/(\d+)\b/)?.[1]??8)
 const tiles=availableTiles.slice(0,count)
 availableTiles.slice(count).forEach(tile=>tile.remove())
 const order=tiles.map((_,i)=>i)
 if(tiles.length>8){
  $('.testGrid').prepend(...tiles.slice(8))
  order.unshift(...order.splice(8))
 }
 const logs=tiles.map(()=>[])
 let stamp=0,queue=[],waiting=new Map(),done=0,total=0
 const canProbe=()=>enabled&&active>=0&&!locked
 function drawTests(){
  const pending=queue.length+waiting.size
  const records=logs.map(s=>s.at(-1)).filter(Boolean)
  const values=records.filter(r=>r.ms>=0).map(r=>r.ms).sort((a,b)=>a-b)
  const mid=Math.floor(values.length/2)
  text('testRatio',records.length?values.length+' / '+records.length:'—')
  text('testMedian',values.length?Math.round((values[mid]+values[Math.floor((values.length-1)/2)])/2)+' ms':'—')
  text('testFast',values.length?values[0]+' ms':'—')
  text('testRoute',active<0?'请先在概览连接线路，再开始检测。':route+' · '+policies[active]+' · '+(pending?'检测中 '+done+' / '+total:firstByte?'首字节时间 · TTFB':'HTTPS 响应时间'))
  $('#runAll').disabled=!canProbe()||!!pending
  $('#testProgress').max=total||tiles.length||1;$('#testProgress').value=done
  for(const [i,tile] of tiles.entries()){
   const arr=logs[i],latest=arr.at(-1)
   const button=$('[data-probe]',tile)
   button.disabled=!canProbe()||!!pending
   tile.classList.toggle('measuring',waiting.has(i))
   const state=waiting.has(i)?'检测中':queue.includes(i)?'排队中':!latest?'未检测':latest.ms===-2?'访问受限':latest.ms<0?'未响应':latest.ms+' ms'
   text('probeValue'+i,state)
   tile.dataset.quality=!latest?'':latest.ms<0?'fail':latest.ms<180?'good':latest.ms<450?'fair':'slow'
   text('probeTime'+i,latest?clockText(latest.time):'—')
   text('probeCount'+i,arr.length?'最近 '+arr.length+' 次':'暂无记录')
   const max=Math.max(250,...arr.map(v=>v.ms))
   const chart=$('#probeChart'+i)
   const series=arr.map(v=>v.ms).join(',')
   if(chart.dataset.series===series)continue
   chart.dataset.series=series
   chart.setAttribute('aria-label',arr.length?'最近 '+arr.length+' 次，'+arr.map(v=>v.ms===-2?'访问受限':v.ms<0?'未响应':v.ms+' 毫秒').join('，'):'暂无检测记录')
   chart.innerHTML=Array.from({length:10},(_,n)=>{
    const v=arr[n-(10-arr.length)],h=v?Math.max(4,Math.round(v.ms/max*30)):3
    return '<rect '+(n===9&&v?'class="latestBar" ':'')+'rx="2" x="'+(n*13+1)+'" y="'+(32-h)+'" width="8" height="'+h+'" fill="'+(!v?'var(--line)':v.ms<0?'#dc6263':v.ms<180?'#18ba98':v.ms<450?'#4288f1':'#ef9b39')+'"><title>'+(!v?'暂无记录':v.ms===-2?'访问受限':v.ms<0?'未响应':v.ms+' ms')+'</title></rect>'
   }).join('')
  }
 }
 function result(m){
  const idx=m.index
  if(m.stamp!==stamp||!waiting.has(idx)||firstByte&&m.metric!=='ttfb')return
  clearTimeout(waiting.get(idx));waiting.delete(idx)
  const history=logs[idx]
  history.push({ms:Number.isFinite(m.ms)?m.ms:-1,time:Math.floor(Date.now()/1000)})
  if(history.length>10)history.shift()
  done++;pump()
 }
 function pump(){
  while(canProbe()&&queue.length&&waiting.size<2){
   const index=queue.shift(),seq=stamp
   waiting.set(index,setTimeout(()=>result({index,ms:-1,stamp:seq,metric:firstByte?'ttfb':undefined}),15000))
   send({action:'latency',index,stamp:seq,...(firstByte?{metric:'ttfb'}:{})})
  }
  drawTests()
 }
 function begin(list){
  if(!canProbe()||waiting.size||queue.length||!list.length)return
  stamp++;done=0;total=list.length;queue=list;pump()
 }
 function resetTests(){
  stamp++;queue=[];waiting.forEach(clearTimeout);waiting.clear()
  done=total=0;logs.forEach(a=>a.length=0)
 }
 $('#runAll').onclick=()=>begin([...order])
 all('[data-probe]').forEach(b=>b.onclick=()=>begin([+b.dataset.probe]))
 function connected(m){
  resetTests()
  active=m&&enabled?m.policy:-1
  if(m&&enabled&&[0,1,2].includes(active)){
   save(active);previousPolicy=null
  }
  route=m?.name||''
  updatePolicy();drawTests()
 }
 function configure(account,profile){
  const next='cnkd-policy-'+account
  const available=capable&&profile.status==='active'
  if(next!==key||available!==enabled){
   enabled=available;key=next;policy=2;previousPolicy=null
   try{const raw=localStorage.getItem(key);if(enabled&&['0','1','2'].includes(raw))policy=Number(raw)}catch{}
   connected(null)
  }
  $('#openTests').hidden=!enabled
  return enabled
 }
 return {configure,connected,feed,result,
  late:()=>{if(!late){late=true;draw()}},
  policy:()=>policy,
  restore:n=>{previousPolicy=null;save(n);updatePolicy()},
  pick:()=>{if(enabled){previousPolicy=policy;policy=Number($('#askMode').value);updatePolicy()}},
  ask:()=>{$('#askMode').value=String(policy)},
  lock:v=>{locked=v;if(!v)pump();else drawTests();updatePolicy()},
  undo:()=>{if(previousPolicy!==null){policy=previousPolicy;previousPolicy=null;updatePolicy()}},
  clear:()=>{key='';enabled=false;connected(null);feed('',{})}
 }
}
