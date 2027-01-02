const asText=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
 const regions={HK:'中国香港',KR:'韩国',JP:'日本',SG:'新加坡',TW:'中国台湾',US:'美国',GB:'英国',DE:'德国',FR:'法国',AU:'澳大利亚',CA:'加拿大',NL:'荷兰',ZZ:'其他地区'}
 const regionFlag=k=>regions[k]&&k!=='ZZ'?`<span class="flag" data-region="${k}" role="img" aria-label="${regions[k]}"></span>`:''
 function regionFromName(name){
  if(/[\u{1f1e6}-\u{1f1ff}]/u.test(name))return ''
  const found=Object.entries(regions).find(([code,region])=>name.includes(region)||new RegExp(`\\b${code}\\b`,'i').test(name))
  return found?.[0]||(/香港|Hong\s*Kong|\bHKG?(?=\d|_)/i.test(name)?'HK':/韓國|首尔|首爾|Korea|Seoul|서울|한국|\bKR(?=\d|_)/i.test(name)?'KR':/洛杉矶|洛杉磯|Los Angeles/i.test(name)?'US':'')
 }
 const stamp=t=>t?new Date((t+28800)*1000).toISOString().slice(5,16).replace('T',' '):'—'
 const sampleType={daily:'当日用量',initial:'周期首笔',legacy:'历史快照',correction:'已更正',increment:'累计'}
 const delta=r=>r.kind==='increment'?'+'+(r.delta_up+r.delta_down).toLocaleString('zh-CN')+' MB':(sampleType[r.kind]||'—')
 const nodeStates={normal:'可用',maintenance:'维护中',offline:'已离线'}
 function allocationText(p){
  if(!p.daily||!p.auto||!Number.isSafeInteger(p.reserved)||p.reserved<0||!(p.quota>0))return ''
  const size=bytes=>bytes>0&&bytes<1e6?bytes.toLocaleString('zh-CN')+' B':Number((bytes/1e9).toFixed(3))+' GB'
  return '今日已预留 '+size(p.reserved)+'，仍可分配 '+size(Math.max(0,p.quota*1e9-p.reserved))+'。预留包含已使用的部分，不重复扣减。'
 }
 const snapshotTTL=20
 const clockText=ts=>ts?new Date((ts+28800)*1000).toISOString().slice(11,19):'—'
 // Evaluate the heartbeat only at the timestamp of a successful server response.
 // A locally aging copy of a valid report is not evidence that a node has stopped.
 function loadState(r,ts,stale=false){
  if(r.status!=='normal')return ['neutral',nodeStates[r.status]]
  if(r.auto){
   if(stale||!ts)return ['neutral','待核验']
   if(!r.heartbeat)return ['neutral','等待首报']
   if(ts-r.heartbeat>20)return ['neutral','心跳中断']
   if(r.health==='error')return ['neutral','启动异常']
  }
  if(!r.sampled)return ['neutral','待采样']
  if(ts-r.sampled>=900)return ['neutral','数据已过期']
  const p=r.rate*100/r.capacity
  return p>=90?['danger','高负载']:p>=70?['warn','较忙']:['positive','宽松']
 }
 function nodeTile(r,ts,controls='',stale=false){
  const [tone,state]=loadState(r,ts,stale)
  const sampled=tone!=='neutral'
  const pc=sampled?r.rate*100/r.capacity:0
  const percent=pc>0&&pc<0.1?'<0.1':Number(pc.toFixed(1))
  const last=r.auto?(r.heartbeat?'最近心跳 '+clockText(r.heartbeat):'尚未收到心跳'):r.sampled?'采样 '+stamp(r.sampled):'暂无读数'
  const age=r.auto&&r.heartbeat&&!stale&&ts?Math.max(0,ts-r.heartbeat):null
  const health=!sampled?'状态待确认':r.health==='idle'?'就绪 · 待命':r.health==='ready'?'服务运行中':'等待服务'
  return `<article class="loadCard ${tone}" data-health="${asText(state)}">
   <div class="loadHeading">${regionFlag(r.region)}<div><b>${asText(r.name)}</b><small>${asText(regions[r.region])}${controls?(r.visible?' · 会员可见':' · 仅后台'):''}</small></div><span class="opBadge ${tone}">${asText(state)}</span></div>
   <div class="loadRate"><strong>${sampled?asText(percent)+'%':'—'}</strong><span>${sampled?r.rate:'—'} / ${r.capacity} Mbps</span></div>
   <progress max="100" value="${Math.min(100,pc)}" aria-label="带宽占用"></progress>
   <div class="loadDate"><span>${last}</span><span>${r.auto?(age===null?'':('采集时距上报 '+age+' 秒')):r.latency&&sampled?'延迟 '+r.latency+' ms':'延迟 —'}</span></div>
   ${r.auto?`<div class="loadDate"><span>↑ ${sampled?r.upMbps:'—'} Mbps</span><span>↓ ${sampled?r.downMbps:'—'} Mbps</span></div>${controls?`<div class="loadDate"><span>${health}</span><span>${sampled?'授权 '+(r.clients||0)+' · 有流量 '+(r.transmitting||0):''}</span></div>`:''}`:''}
   ${controls}</article>`
 }
 const rateNote='节点约每 5 秒上报。服务器确认超过 20 秒无心跳时显示中断。页面数据过期时显示待核验，手动读数 15 分钟过期。时间为北京时间。'
 const money=n=>'¥'+(n/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
 function planFace(p){
  if(p.days===0)return `<div class="planFace"><div><b>${asText(p.name)}</b><span>全节点</span></div><strong>50 GB</strong><small> / 每日</small><div class="planQuota">长期有效　·　不限累计总量</div><p>所有节点上传与下载共用额度，每天北京时间 00:00 恢复。</p></div>`
  return `<div class="planFace"><div><b>${asText(p.name)}</b>${p.badge?`<span>${asText(p.badge)}</span>`:''}</div><strong>${money(p.cents)}</strong><small> / ${p.days} 天</small><div class="planQuota">${p.quota.toLocaleString('zh-CN')} GB · 折合 ${money(p.cents*30/p.days)} / 30 天</div>${p.tagline?`<p>${asText(p.tagline)}</p>`:''}</div>`
 }
