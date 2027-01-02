if(page==='admin'){
 const names=all('[data-tab]').map(e=>e.textContent.trim())
 const captions=['会员、核款和线路授权情况，按北京时间统计。','搜索用户名、显示名或会员标识，查看权益与使用情况。','每位会员最多两台设备同时在线。可在会员详情停用指定设备。','价格与权益修改仅对后续核款和新批次生效。','按批次生成一次性兑换码，创建时可保存明文。','申请人已通过一证通行验证。审批通过后才能下载青阳客户端和使用会员服务。','仅统计管理员已确认的实收款项。兑换码不重复计入收入。','查看最近 120 条网页操作，包含敏感资料查看记录。','登记节点容量，查看已公布的带宽占用与采样时间。','按平台发布已签名的版本，或暂停推送。节点增减由客户端独立同步。']
 const err={admin_required:'本次后台授权已满 1 小时。请重新验证管理员身份，会员登录不受影响。',renewal_failed:'一证通行续期失败，请重新验证身份。',bad_release:'更新包或签名无效，请核对已暂存的版本。',permanent:'长期套餐为专属权益，不能叠加兑换、重复开通。',managed:'自动节点仅能修改状态、公开范围和统计容量，读数由服务器上报。',inactive:'请检查权益状态。长期套餐仅适用于新开通或已到期的会员。',no_edges:'尚未配置自动线路。',old_reading:'新读数的采样时间早于上次记录，请核对。',node_name:'节点名称已存在，请换一个名称。',correction_required:'累计值低于上次读数，请填写更正原因。',bad_yaml:'配置不兼容。请只保留 proxies 列表，最多 64 项、64 KiB，不含别名与其他顶层字段。',forbidden:'当前账号没有运营权限。请使用已授权的管理员账号。',not_enabled:'一证通行应用尚未启用。',authorization_required:'通过 CNKD 一证通行验证管理员身份后继续。',blocked:'当前账号暂不可用。',identity_required:'主站尚未授权已验证的邮箱。',bad_email:'请输入完整邮箱地址。',plan_name:'已有同名套餐。',bad_source:'请填写 CNKD 自有域名的 HTTPS 专属地址。',in_use:'此订阅已经分配给其他会员。',stale:'数据已变化，请关闭并刷新后重试。',bad_amount:'请核对实收金额，必须与所选套餐一致。',bad_field:'请检查输入内容及范围。',reference:'请填写 4 至 64 位字母、数字、下划线或短横线。',duplicate:'该核款编号已使用，权益没有重复发放。',full:'本期会员已满。',suspended:'会员已暂停，请先恢复。'}
 const states={exhausted:'流量耗尽',pending:'待开通',active:'使用中',awaiting_config:'待下发',expired:'已到期',suspended:'已暂停'}
 const $work=$('#work'),dialog=$('#opDialog')
 const icon=k=>$('#opIcons').content.querySelector(`[data-i="${k}"]`).innerHTML
 const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
 const fmt=(t,short=false)=>{if(!t)return '—';if(t>=253402214400)return '长期有效';let s=new Date((t+28800)*1000).toISOString();return short?s.slice(5,10).replace('-','/'):s.slice(0,16).replace('T',' ')}
 const cash=n=>'¥'+(n/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
 const button=(cmd,title,ref='',cls='opLink',i)=>`<button type="button" data-action="${cmd}" data-ref="${esc(ref)}" class="${cls}">${i?icon(i):''}${title}</button>`
 const badge=(text,mode='')=>`<span class="opBadge ${mode}">${esc(text)}</span>`
 const tag=k=>badge(states[k],k==='active'?'positive':k==='suspended'||k==='expired'?'neutral':'warn')
 const empty=text=>`<div class="opEmpty">${icon('Inbox')}<span>${text}</span></div>`
 const block=(title,body,tools='',cls='')=>`<article class="opBlock ${cls}"><div class="opHead"><h3>${title}</h3>${tools}</div>${body}</article>`
 const table=(titles,rows,alt='暂无记录')=>rows.length?`<div class="opScroll"><table><thead><tr>${titles.map(t=>`<th>${t}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:empty(alt)
 const cell=(a,b)=>`<strong>${esc(a)}</strong><small>${esc(b)}</small>`
 const person=u=>`<div class="opUser"><span>${esc(Array.from(u.name)[0])}</span><div>${cell(u.name,'@'+u.username)}</div></div>`
 const int=(k,t,min,max,v='')=>input(k,t,v,`type="number" min="${min}" max="${max}" step="1" required`)
 const input=(k,t,v='',extra='required maxlength="64"')=>`<label>${esc(t)}<input name="${k}" value="${esc(v)}" ${extra}></label>`
 const select=(k,t,choices,chosen)=>`<label>${t}<select name="${k}" required>${choices.map(([key,label])=>`<option value="${key}" ${chosen===key?'selected':''}>${esc(label)}</option>`).join('')}</select></label>`
 let data,tab=0,span=7,metric='paid',query='',filter='',busy=false,submit,revision=0,expiresAt=0,loadedAt=0,authExpiry=0,operator=null,maskTimer=0
 const applications=()=>data.applications||[]
 const waitingCount=()=>applications().filter(r=>r.status==='review').length
 const applicant=ref=>applications().find(r=>r.ref===ref)
 const find=ref=>data.users.find(r=>r.ref===ref)
 const owner=ref=>esc(find(ref)?.username||applicant(ref)?.username||ref||'运营后台')
 const gated=(t,resume=false)=>{revision++;data=null;operator=null;$('#opIdentity').title='';query=filter='';$('#opsResume').hidden=!resume;$('#authTime').textContent='';$('#opsActions').replaceChildren();$('#opsError').textContent='';$('#console').hidden=true;$('#adminGate').hidden=false;$('#gateText').textContent=t;$work.replaceChildren();closeDialog()}
 const api=async (body,background=false)=>{
  const rev=revision
  const r=await fetch('/api/connect/admin',{method:'POST',cache:'no-store',redirect:'error',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CNKD-App':'connect'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)})
  const v=await r.json()
  if(rev!==revision)throw Error('authorization_required')
  if(!r.ok){
   if([401,403].includes(r.status)&&v.error!=='suspended'||v.error==='not_enabled')gated(err[v.error]||'请重新确认账号状态。')
   throw Error(v.error)
  }
  if(v.operator){
   operator=v.operator
   authExpiry=Date.now()+operator.remaining*1000
   $('#opIdentity').title='一证通行 · '+operator.email
  }
  if(!background)expiresAt=Math.min(Date.now()+300000,authExpiry||Infinity)
  tickAuth()
  return v
 }
 const fault=e=>err[e.message]||'暂时无法确认操作结果。请刷新后核对记录。'
 async function refresh(){
  if(busy)return
  busy=true;$('#refreshOps').classList.add('spinning')
  try{
   data=await api({cmd:'overview'})
   loadedAt=Date.now();pulseFail=false;$('#adminGate').hidden=true;$('#console').hidden=false;$('#opsError').textContent='';paint()
  }catch(e){if(!data)gated(fault(e));else if(tab===8){pulseFail=true;paint()}else $('#opsError').textContent=fault(e)}
  finally{busy=false;$('#refreshOps').classList.remove('spinning')}
 }
 function chart(){
  const a=data.trend.slice(-span)
  const values=a.map(v=>v[metric])
  const peak=Math.max(...values,1)
  const pts=values.map((v,i)=>[12+620*i/(a.length-1),157-130*v/peak])
  const label=v=>metric==='paid'?cash(v):String(v)
  const path=pts.map(([x,y],i)=>`${i?'L':'M'}${x},${y}`).join(' ')
  return `<div class="opChart"><div class="opRadios">${[['paid','实收'],['joined','注册'],['cards','兑换']].map(([v,t])=>button('metric',t,v,metric===v?'selected':'')).join('')}</div>
   <b>${label(values.reduce((a,b)=>a+b,0))}</b><small>近 ${span} 天合计</small>
   <svg viewBox="0 0 644 188" aria-label="数据趋势" role="img">
    <defs><linearGradient id="income" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3987ff" stop-opacity=".29"/><stop offset="1" stop-color="#3987ff" stop-opacity=".02"/></linearGradient></defs>
    ${[27,70,113,157].map(y=>`<path d="M12 ${y}H632" stroke="var(--line)" stroke-dasharray="5 5"/>`).join('')}
    <path d="${path} L632 157H12Z" fill="url(#income)"/>
    <path class="chartTrend" pathLength="1" d="${path}" fill="none" stroke="#3986ff" stroke-width="3.5" stroke-linejoin="round"/>
    ${pts.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${span===7?5:3}" fill="var(--surface)" stroke="#3986ff" stroke-width="3"><title>${fmt(a[i].ts,true)} · ${label(values[i])}</title></circle>${(span===7||i%5===0&&i<26||i===29)?`<text fill="var(--muted)" text-anchor="${i===0?'start':i===span-1?'end':'middle'}" x="${x}" y="182" font-size="12">${fmt(a[i].ts,true)}</text>`:''}`).join('')}
   </svg><input type="range" aria-label="查看逐日数据" min="0" max="${span-1}" value="${span-1}" id="opDay"><output id="opDatum">${fmt(a[span-1].ts,true)} · ${label(values[span-1])}</output></div>`
 }
 function cards(items){
  return `<div class="opsKpis">${items.map(([i,t,v,sub])=>`<article class="opBlock"><div><span>${t}</span><i>${icon(i)}</i></div><strong>${v}</strong><small>${sub}</small></article>`).join('')}</div>`
 }
 const dueSoon=u=>u.status==='active'&&!u.daily&&u.expires>data.ts&&u.expires<=data.ts+604800
 function dashboard(){
  const {users,totals,trend,limit}=data
  const active=users.filter(u=>u.status==='active').length
  const pending=users.filter(u=>u.status==='awaiting_config')
  const soon=users.filter(dueSoon)
  const month=trend.reduce((a,r)=>a+r.paid,0)
  const needs=users.filter(u=>u.status==='pending').length
  const items=[['ShieldCheck','待审批申请',waitingCount(),5,''],['Cable','等待线路授权',pending.length,2,'awaiting_config'],['UserRoundPlus','已注册待开通',needs,1,'pending'],['CalendarClock','七天内到期',soon.length,1,'soon'],['PackageOpen','可用兑换码',totals.available,4,'']]
  return cards([['UsersRound','注册会员',users.length+' <em>/ '+limit+'</em>',`今日新增 ${trend.at(-1).joined} 人`],['Cable','使用中',active+' <em>人</em>',`待下发授权 ${pending.length} 人`],['ReceiptText','近 30 天实收',cash(month),`今日 ${cash(trend.at(-1).paid)}`],['Ticket','累计兑换',totals.used+' <em>次</em>',`已生成 ${totals.total} 个兑换码`]])+
   `<div class="opGrid">${block('运营趋势',chart(),`<div class="opRadios">${[7,30].map(n=>button('span',n+' 天',n,n===span?'selected':'')).join('')}</div>`)}
    ${block('待办与库存',`<div class="opShort">${items.map(([i,n,v,to,f])=>button('goto',`${icon(i)}${n}<b>${v}</b>${icon('ChevronRight')}`,to+':'+f,'opQuick')).join('')}</div>`)}</div>`+
   block('最近注册',table(['会员','套餐','服务状态','到期时间','操作'],users.slice(0,5).map(u=>[person(u),esc(u.plan),tag(u.status),fmt(u.expires),button('detail','查看详情',u.ref)]),'暂时没有会员。请到「注册审批」查看新申请。'),button('goto','全部会员 →','1'))
 }
 function memberRows(){
  const view=data.users.filter(u=>(!filter||u.status===filter||filter==='soon'&&dueSoon(u))&&[u.ref,u.name,u.username,u.email].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const action=u=>button('detail','管理',u.ref)
  if(tab===2)return table(['会员','资格','当前配置','最近核验','操作'],view.map(u=>[person(u),tag(u.status),u.assigned?badge((u.auto?'自动 · v':'已分配 · v')+u.revision,'positive'):badge('未分配','neutral'),fmt(u.seen),`${button('delivery',u.assigned?'更新授权':'下发授权',u.ref)} ${u.assigned?button('withdraw','撤回',u.ref,'opDanger'):''}`]),'没有匹配的会员。')
  return table(['会员','邮箱','套餐 / 用量','状态','到期时间','操作'],view.map(u=>[person(u),esc(u.email),cell(u.plan,u.sampled?`${u.daily?'今日 ':''}${((u.upload+u.download)/1000).toFixed(2)} / ${u.quota??'—'} GB`:'暂无用量'),tag(u.status),fmt(u.expires),action(u)]),'没有符合条件的会员。')
 }
 const currentTs=()=>data.ts+Math.max(0,Math.floor((Date.now()-loadedAt)/1000))
 let pulseFail=false,refreshingNodes=false
 function pulseStale(){return pulseFail||Date.now()-loadedAt>=snapshotTTL*1000}
 function nodePage(){
  const nodes=data.nodes||[],stale=pulseStale()
  const sampleTs=r=>r.auto?data.ts:currentTs()
  const fresh=nodes.filter(r=>loadState(r,sampleTs(r),stale)[0]!=='neutral')
  const need=nodes.filter(r=>r.status==='normal'&&!fresh.includes(r))
  const auto=nodes.some(r=>r.auto)
  const offlineCount=nodes.filter(r=>loadState(r,data.ts,stale)[1]==='心跳中断').length
  const info=pulseFail?'监测请求失败，正在重试':stale?'正在重新核验节点':offlineCount?'有 '+offlineCount+' 个节点心跳中断':'最新采集'
  const text=auto?`<div class="pulseLine" data-stale="${stale}" data-outage="${offlineCount>0}" role="status"><span>${info}</span><small>上次同步 ${clockText(data.ts)} · 每 10 秒更新</small></div>`:''
  const tiles=nodes.map(r=>nodeTile(r,sampleTs(r),`<div class="nodeTools">${button('node','编辑',r.id)}${button('history','历史读数',r.id)}${r.status==='normal'&&!r.auto?button('reading','录入负载',r.id,'btn outline','Activity'):''}</div>`,stale)).join('')
  return cards([['Cable','已登记节点',nodes.length,`会员可见 ${nodes.filter(n=>n.visible).length} 个`],['Activity','有效读数',fresh.length,'自动心跳或手动采样'],['Clock3','需要核验',need.length,'异常、未采样或已过期'],['CircleAlert','高负载',fresh.filter(r=>r.rate>=.9*r.capacity).length,'占用达到 90%']])+
   text+'<p class="hint">手动登记只展示带宽。接入节点服务并完成设备授权后，客户端才能使用该线路。</p>'+(nodes.length?`<div class="loadGrid">${tiles}</div>`:block('节点登记',empty('先添加节点，再录入该节点代理业务的带宽读数。')))+`<p class="hint">${rateNote} 占用达到 70% 显示较忙，达到 90% 显示高负载。心跳反映节点上报状态，不能代替线路连通测试。</p>`
 }
 function plansPage(){
  return `<div class="opPlans">${data.plans.map(p=>`<article class="opBlock planItem">
   <div class="opHead"><small>排序 ${p.priority??50}　·　版本 ${p.version}</small>${p.days===0?badge('仅管理员开通','positive'):p.published?badge('上架中','positive'):badge('已下架','neutral')}</div>
   ${planFace(p)}
   <div class="nodeTools">${p.days===0?'<small>¥0 · 在会员详情中核款开通</small>':button('plan','编辑套餐',p.id,'btn outline')}${p.days===0?'':button('clone','复制',p.id)}${p.published&&p.days?button('batch','生成兑换码',p.id):''}</div></article>`).join('')||empty('暂无套餐，点击新建套餐开始。')}</div>`
 }
 function editPlan(pid,copy){
  const p=data.plans.find(p=>p.id===pid)
  const name=copy?p.name.slice(0,26)+' · 副本':p?.name||''
  modal(copy?'复制为新套餐':p?'编辑套餐':'新建套餐',
   `<div class="formPair wideFirst">${input('name','套餐名称',name,'required maxlength="32" placeholder="例如 青阳月度"')}${input('badge','展示标签',p?.badge,'maxlength="10" placeholder="可选"')}</div>`+
   input('tagline','套餐说明',p?.tagline,'maxlength="64" placeholder="选填，最多 64 个字"')+
   `<div class="formPair">${input('price','整期售价（元）',p?(p.cents/100).toFixed(2):'','required inputmode="decimal" maxlength="9" placeholder="保留两位小数"')}${int('quota','流量额度（GB）',1,100000,p?.quota)}</div>`+
   `<div class="formPair">${int('days','有效天数',1,365,p?.days||30)}${int('priority','排序（小数值优先）',0,999,p?.priority??50)}</div>
    <div class="opRadios presets">${[7,30,90,180,365].map(d=>button('days',d+' 天',d)).join('')}</div>`+
   select('published','销售状态',[[0,'下架 · 仅后台可见'],[1,'上架 · 会员可见']],copy?0:p?.published??0)+
   `<div id="planPreview"></div><p>续费会累加剩余时长和额度。已有权益和已发兑换码不受本次编辑影响。</p>`,
   '保存套餐',{cmd:'plan',id:copy?0:pid,version:copy?0:p?.version||0})
  const form=$('#opForm')
  const update=()=>{
   const values=Object.fromEntries(new FormData(form))
   const valid=/^[0-9]{1,6}(?:\.[0-9]{1,2})?$/.test(values.price)
   const amt=Math.round(+values.price*100)
   form.elements.price.setCustomValidity(valid?'':'请填写非负金额，最多六位整数和两位小数')
   for(const b of all('[data-action=days]'))b.classList.toggle('selected',b.dataset.ref===values.days)
   const before=p&&!copy&&amt!==p.cents?` · ${cash(p.cents)} → ${cash(amt)}`:''
   $('#planPreview').innerHTML=valid&&+values.days>0&&+values.quota>0?
    `<small>${+values.published?'上架预览':'下架预览'}${before}</small>`+planFace({...values,name:values.name||'未命名套餐',cents:amt,days:Number(values.days),quota:Number(values.quota)}):'<small>填写售价和额度，即可预览会员看到的套餐。</small>'
  }
  form.oninput=update;update()
 }
 function nodeDialog(cmd,id){
  const r=data.nodes.find(n=>n.id===id)
  const params={cmd,id,version:r?.version||0}
  if(cmd==='node'){
   modal(r?'编辑节点':'新增节点',
    input('name','节点显示名',r?.name,'required maxlength="32" placeholder="例如 香港 01，请勿填写 IP 或密钥"')+
    `<div class="formPair">${select('region','所在地区',Object.entries(regions),r?.region||'HK')}${int('capacity','业务容量（Mbps）',1,1e7,r?.capacity)}</div>`+
    select('status','运营状态',Object.entries(nodeStates),r?.status||'normal')+select('visible','可见范围',[[0,'仅后台'],[1,'已开通会员']],r?.visible??0)+
    (r?.auto?'<p>自动节点名称和地区固定。切换维护或离线会中断该节点的已有连接，恢复可用后自动重新授权。容量只用于统计。</p>':'<p>手动登记的节点用于展示，数据由管理员采样录入。</p>'),'保存节点',params)
   if(r?.auto){
    $('[name=name]').readOnly=true
    for(const option of $('[name=region]').options)option.disabled=!option.selected
   }
  }else if(cmd==='reading'){
   modal('录入负载',`<p>${regionFlag(r.region)} ${esc(r.name)}　·　容量 ${r.capacity} Mbps</p>`+
    int('rate','代理业务占用带宽（Mbps）',0,1e7)+
    input('latency','探测延迟（ms，可选）','','type="number" min="1" max="60000" step="1"')+
    int('age','多少分钟前采样（0 至 1440）',0,1440,0)+
    '<p>只填代理业务读数，不包含同机其他项目。15 分钟后标记为过期。</p>','保存读数',params)
  }else{
   modal('历史读数',`<p>${esc(r.name)} · 最近 12 笔 · 北京时间</p>`+table(['采样时间','占用 / 容量','负载','延迟'],r.readings.map(v=>[stamp(v.ts),`${v.rate} / ${v.capacity} Mbps`,(v.rate*100/v.capacity).toFixed(1)+'%',v.latency?v.latency+' ms':'—'])))
  }
 }
 function usageDialog(member,account,params){
  modal('录入累计用量',account+int('upload','本周期累计上传（MB）',0,1e9,member.upload??'')+int('download','本周期累计下载（MB）',0,1e9,member.download??'')+
   input('reason','更正原因（仅写入审计）','','disabled maxlength="60" placeholder="累计值降低时必填"')+
   `<p>请核对节点账单。保留历次读数，按 1000 MB = 1 GB 展示。${member.sampled?'上一笔为 '+member.upload+' / '+member.download+' MB。':''}</p>`,'保存用量',params)
  const form=$('#opForm'),f=form.elements
  form.oninput=()=>{
   const smaller=member.sampled&&(+f.upload.value<member.upload||+f.download.value<member.download)
   f.reason.disabled=f.reason.parentElement.hidden=!smaller
   f.reason.required=!!smaller
  }
  form.oninput()
 }
 function section(){
  switch(tab){
   case 0:return dashboard()
   case 1:case 2:return block(tab===1?'会员列表':'配置分配',`<div class="opFilter"><input id="opSearch" aria-label="搜索会员" placeholder="搜索用户名、显示名或标识" value="${esc(query)}"><select id="opFilter" aria-label="筛选会员状态">${[['','全部状态'],...Object.entries(states).slice(1),['soon','七天内到期']].map(([k,v])=>`<option value="${k}" ${filter===k?'selected':''}>${v}</option>`).join('')}</select></div><div id="opRows">${memberRows()}</div>`,badge(`${data.users.length} / ${data.limit} 人`))
   case 3:return plansPage()
   case 8:return nodePage()
   case 4:{
    const t=data.totals
    return cards([['Ticket','累计生成',t.total,'含已作废和已过期'],['KeyRound','可兑换',t.available,'有效期内未使用'],['CheckCheck','已兑换',t.used,'已发放权益'],['ChartNoAxesCombined','兑换率',t.total?(t.used*100/t.total).toFixed(1)+'%':'—','已兑换 / 累计生成']])+block('兑换码批次',table(['批次','套餐快照','已兑 / 总数','可用','有效期至','操作'],data.batches.map(b=>[cell(b.label,'#'+b.id),cell(b.plan,`${b.days} 天 · ${b.quota} GB`),`${b.used} / ${b.total}`,b.available,fmt(b.expires),b.available?button('void','作废剩余',b.id,'opDanger'):'已结束'])))+block('最近兑换',logTable(data.log.filter(r=>r.verb==='兑换成功')))
   }
   case 5:{
    const rows=applications()
    const group=waiting=>table(['申请人','已验证邮箱','申请时间','状态','操作'],rows.filter(r=>(r.status==='review')===waiting).map(r=>[
     person(r),esc(r.email),fmt(r.submitted),waiting?badge('待审批','warn'):cell('已驳回',fmt(r.reviewed,true)),
     button('approve',waiting?'审核申请':'重新审核',r.ref)+(waiting?button('reject','驳回',r.ref,'opDanger'):'')
    ]),waiting?'暂无待审批申请。用户首次授权后，申请会显示在这里。':'暂无被驳回的申请。')
    return block('待审批 · '+waitingCount(),group(true),badge('会员 '+data.users.length+' / '+data.limit),'approvalQueue')+
     block('已驳回',group(false),'','approvalQueue')+block('最近审批记录',logTable(data.log.filter(r=>/注册/.test(r.verb))))
   }
   case 9:return (data.releases||[]).map(ch=>{
    const name=ch.platform==='android'?'Android':'Windows x64',current=ch.packages.find(pkg=>pkg.version===ch.version)
    const control=current||!ch.paused?button(ch.paused?'publish':'pauseRelease',ch.paused?'恢复推送':'暂停推送',ch.platform+':'+ch.version,ch.paused?'opLink':'opDanger'):''
    const body=table(['版本','包大小','更新说明','状态'],ch.packages.map((pkg,i)=>[
     '<b>'+esc(pkg.version)+'</b>',(pkg.size/1048576).toFixed(1)+' MB',esc(pkg.notes),
     pkg.version===ch.version?badge(ch.paused?'暂停中':'已发布',ch.paused?'warn':'positive'):ch.packages.findIndex(v=>v.version===ch.version)>i?button('publish','发布新版',ch.platform+':'+pkg.version,'btn blue'):badge('历史版本','neutral')
    ]),'请先在发布环境验证安装包并暂存签名清单。')
    const count=ch.transfers||[]
    const stats=table(['下载渠道','成功 / 总数','成功率','平均下载速度','节省流量'],count.map(t=>[
     t.surface==='native'?'应用内更新':'会员中心',t.ok+' / '+(t.ok+t.failed),(t.ok*100/(t.ok+t.failed)).toFixed(1)+'%',
     t.millis?(t.network*1000/t.millis/1048576).toFixed(2)+' MB/s':'—',(t.saved/1048576).toFixed(1)+' MB'
    ]),'本版本暂无下载回报。')
    return block(name+' · '+esc(ch.version),stats+'<p class="hint">仅统计本版加速下载回报。节省流量以完整通用包为基准，成功表示通过文件校验。</p>'+body,control)
   }).join('')+block('发布记录',logTable(data.log.filter(l=>/客户端/.test(l.verb))))
   case 6:return block('核款明细',table(['时间','会员','实收金额','开通时长','到期时间','核款摘要'],data.receipts.map(r=>[fmt(r.ts),owner(r.member),cash(r.cents),r.days+' 天',fmt(r.expiry),esc(r.receipt)])))
   case 7:return block('操作记录',`<div class="opFilter"><input id="logSearch" type="search" placeholder="搜索会员、操作或备注" aria-label="搜索审计记录" value="${esc(query)}"><select id="logFilter" aria-label="筛选审计类型">${Object.keys(logCategories).map(k=>`<option ${filter===k?'selected':''}>${k}</option>`).join('')}</select></div><div id="logRows">${logRows()}</div>`,badge('最近 '+data.log.length+' 条'))
  }
 }
 const logCategories={'全部操作':/.*/,'授权与隐私':/进入运营|邮箱原文|设备|撤销会员登录/,'核款与套餐':/套餐/,'用量与节点':/用量|节点/,'注册审批':/注册/,'兑换记录':/兑换/,'会员与线路':/会员$|订阅|授权/}
 function logRows(){
  const term=query.trim().toLowerCase()
  const pattern=logCategories[filter]||logCategories['全部操作']
  return logTable(data.log.filter(l=>pattern.test(l.verb)&&
   [fmt(l.ts),l.verb,l.note,l.actor,l.member,find(l.member)?.username,find(l.actor)?.username,find(l.member)?.name].join(' ').toLowerCase().includes(term)))
 }
 function logTable(rows){return table(['时间','操作人','操作','关联会员','备注'],rows.map(l=>[fmt(l.ts),owner(l.actor),esc(l.verb),l.member?owner(l.member):'—',esc(l.note)||'—']))}
 function paint(){
  const action=[null,null,null,['plan','新建套餐'],['batch','新建批次'],null,null,null,['node','新增节点']][tab]
  choose('tab',tab)
  $('#opTitle').tabIndex=-1
  $('#opsTitle').textContent=$('#opsPath').textContent=names[tab]
  $('#opsAbout').textContent=captions[tab]
  $('#opsActions').innerHTML=tab<2?button('goto','注册审批 · '+waitingCount(),'5:','btn blue','ShieldCheck'):action?button(...action,'','btn blue','Plus'):''
  $('#opsTime').textContent='更新于 '+fmt(data.ts).slice(11)
  const entering=$work.dataset.sectionIndex!==String(tab)
  $work.dataset.sectionIndex=String(tab)
  $work.innerHTML=section()
  if(entering&&!document.body.classList.contains('quiet')&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
   // Keep tables, filters and their click targets stationary as the panel changes.
   const heading=$('#opsTitle')
   heading.getAnimations().forEach(a=>a.cancel())
   heading.animate([{opacity:.58,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:195,easing:'ease-out'})
  }
  if($('#opSearch')){
   $('#opSearch').oninput=e=>{query=e.target.value;$('#opRows').innerHTML=memberRows()}
   $('#opFilter').onchange=e=>{filter=e.target.value;$('#opRows').innerHTML=memberRows()}
  }
  if($('#logSearch')){
   $('#logSearch').oninput=e=>{query=e.target.value;$('#logRows').innerHTML=logRows()}
   $('#logFilter').onchange=e=>{filter=e.target.value;$('#logRows').innerHTML=logRows()}
  }
  if($('#opDay'))$('#opDay').oninput=e=>{
   all('.opChart circle').forEach((p,i)=>p.classList.toggle('picked',i===+e.target.value))
   const r=data.trend.slice(-span)[+e.target.value]
   $('#opDatum').textContent=fmt(r.ts,true)+' · '+(metric==='paid'?cash(r.paid):r[metric])
  }
 }
 function closeDialog(){clearTimeout(maskTimer);$('#opForm').oninput=null;dialog.close();$('#opFields').replaceChildren();$('#opButtons').replaceChildren();$('#opError').textContent='';submit=null}
 function modal(title,html,label,params){
  clearTimeout(maskTimer);$('#opForm').oninput=null;$('#opTitle').textContent=title;$('#opFields').innerHTML=html;$('#opError').textContent=''
  $('#opButtons').innerHTML=label?button('close','取消','','btn outline')+`<button class="btn blue" type="submit">${label}</button>`:''
  submit=params
  if(!dialog.open)dialog.showModal()
  else $('#opTitle').focus({preventScroll:true})
  dialog.scrollTop=0
 }
 function showCodes(list){
  modal('请立即保存',`<p>仅展示一次。请私下发送给收件人，关闭后无法再次查看。</p><textarea id="opCodes" readonly rows="${Math.min(10,list.length+1)}">${esc(list.join('\n'))}</textarea><div class="opFlex">${button('copy','复制全部','','btn blue','Copy')}${button('save','保存文本','','btn outline','Download')}</div>`)
 }
 function handleDialog(cmd,ref){
  const member=find(ref),params={cmd,ref,version:member?.version},pid=+ref||0
  const live=data.plans.filter(p=>p.published&&(p.days>0||cmd==='grant'&&member?.expires<=currentTs()))
  const plans=select('plan','选择套餐',live.map(p=>[p.id,p.days===0?`${p.name} · 50 GB / 日 · ¥0`:`${p.name} · ${p.days} 天 · ${p.quota} GB · ${cash(p.cents)}`]),pid)
  if(['grant','batch'].includes(cmd)&&!live.length){modal('请先上架套餐',`<p>至少需要一个已上架的套餐。</p>${button('plan','新建套餐','','btn blue')}`);return}
  const account=member?`<p>${esc(member.name)}　·　${esc(member.ref)}</p>`:''
  switch(cmd){
   case 'publish':case 'pauseRelease':{
    const [platform,release]=ref.split(':'),channel=data.releases.find(c=>c.platform===platform),pause=cmd==='pauseRelease'?1:0
    const title=pause?'暂停推送':'发布更新'
    modal(title,'<p>'+esc(platform)+' · '+esc(release)+'</p><p>'+(pause?'暂停此平台的新下载和更新提示，已安装的版本仍可使用。':'会员可下载此版本，旧版将在下次启动或定时检查时收到提示。请确认已通过设备验收。')+'</p>','确认'+title,{cmd:'release',platform,release,pause,revision:channel.revision})
    break
   }
   case 'approve':case 'reject':{
    const u=applicant(ref)
    if(!u)return
    const trial=data.plans.find(p=>p.days===0&&p.quota===50&&p.cents===0&&p.published)
    const head=`<div class="opFlex">${person(u)}${badge('一证通行已验证','positive')}</div>
     <div class="opKv"><span>邮箱</span><b><span id="privateEmail">${esc(u.email)}</span> ${button('applicationEmail','查看原文',ref)}</b></div>
     <div class="opKv"><span>申请标识</span><b>${esc(ref)}</b></div>
     <div class="opKv"><span>申请时间</span><b>${fmt(u.submitted)}</b></div>`
    const args={cmd,ref,version:u.version}
    if(cmd==='reject'){
     modal('驳回注册申请',head+'<p>该账号无法使用会员服务。重复登录不会重新排队，你可以在「已驳回」中复审。</p>','确认驳回',args)
     return
    }
    const choices=[[0,'仅批准注册，稍后分配套餐或兑换']]
    if(trial)choices.unshift([trial.id,trial.name+' · 每日 50 GB · ¥0'])
    modal(u.status==='review'?'审核注册申请':'重新审核申请',head+select('plan','通过后开通',choices,choices[0][0])+'<p id="approvalEffect" role="status"></p>','确认通过',args)
    const form=$('#opForm')
    form.oninput=()=>{
     const grant=+form.elements.plan.value>0
     $('#approvalEffect').textContent=grant?'立即开通所有节点，长期有效。每日上传与下载合计 50 GB，北京时间零点重置。':'只开通会员与客户端下载权限。分配套餐或兑换后才能使用线路。'
     $('#opButtons [type=submit]').textContent=grant?'通过并开通长期套餐':'仅通过注册'
    }
    form.oninput()
    return
   }
   case 'node':case 'reading':case 'history':return nodeDialog(cmd,pid)
   case 'clone':case 'plan':return editPlan(pid,cmd==='clone')
   case 'batch':modal('新建兑换码批次',input('label','批次名称','','required maxlength="32"')+plans+int('count','生成数量（1 至 50）',1,50,1)+int('valid','兑换有效天数',1,365,7)+`<p>注册后的会员可用每个码兑换一次，兑换后立即开始计时。</p>`,'生成并查看',{cmd});break
   case 'grant':{
    modal('核款并开通',account+plans+'<div class="receiptCheck" id="grantCheck" role="status"></div>'+input('price','实收金额（元）','','required inputmode="decimal" maxlength="9"')+input('reference','唯一核款编号','','required pattern="[a-zA-Z0-9_\\-]{4,64}" maxlength="64" placeholder="4 至 64 位字母、数字、短横线或下划线"')+'<p>请核对实际到账，免费套餐填 0。已发放的权益无法通过修改套餐撤销。</p>','确认开通',params)
    const form=$('#opForm')
    form.oninput=()=>{
     const f=form.elements,p=live.find(r=>r.id===+f.plan.value)
     const until=Math.max(currentTs(),member.expires)+p.days*86400
     const total=(member.expires>currentTs()?member.quota||0:0)+p.quota
     const ok=/^[0-9]{1,6}(?:\.[0-9]{1,2})?$/.test(f.price.value)&&Math.round(+f.price.value*100)===p.cents
     f.price.setCustomValidity(ok?'':'应收 '+cash(p.cents)+'，请核对实收金额。')
     $('#grantCheck').innerHTML=`<b>应收 ${cash(p.cents)}${ok?' · 金额一致':''}</b><small>${p.days===0?'长期有效 · 全部节点 · 每日 50 GB':`预计到期 ${fmt(until)} · 累计额度 ${total} GB`}</small><small>${member.assigned?'线路已授权，开通后即可同步':data.nodes?.some(n=>n.auto)?'自动下发个人线路和计量配置':'开通后还需下发授权'}</small>`
    }
    if(live[0]?.days===0){form.elements.price.value='0';form.elements.reference.value='QY-'+crypto.randomUUID().slice(0,12).toUpperCase()}
    form.oninput();break
   }
   case 'blockDevice':case 'restoreDevice':{
    const [id,device]=ref.split(':')
    const u=find(id),blocked=cmd==='blockDevice'
    if(!u)return
    const title=blocked?'停用设备':'恢复设备'
    modal(title,`<p>${esc(u.name)} · 设备 ${esc(device.slice(0,8))}</p><p>${blocked?'本机登录和连接将一并撤销。同一设备密钥将无法再次配对，其他设备不受影响。':'恢复后需要重新配对，旧登录不会恢复。'}</p>`,'确认'+title,{cmd,ref:id,device,version:u.version})
    return
   }
   case 'delivery':{
    modal('更新客户端授权',account+'<p>仅支持青阳 Windows 和 Android 客户端。更新会撤销当前连接，会员可使用已获准的设备重新连接。已用流量保持不变。</p>','确认更新',{...params,mode:'managed'})
    break
   }
   case 'usage':return usageDialog(member,account,params)
   default:{
    const pair={logoutMember:['撤销全部登录','所有浏览器和客户端都将退出，当前线路授权也会撤销。套餐和审批状态保持不变，会员可重新授权登录。'],freeze:['暂停会员','结束全部登录并停止下发授权。套餐时间继续计算。节点下一次同步时停用。'],resume:['恢复会员','会员重新登录并配对后可在有效期内连接。'],withdraw:['撤回授权','清除当前分配。当前设备的连接授权将失效。'],void:['作废剩余兑换码','此操作不可撤销。已兑换的权益将保留。']}[cmd]
    if(pair)modal(pair[0],account+`<p>${pair[1]}</p>`,'确认'+pair[0],member?params:{cmd,id:pid})
   }
  }
 }
 async function detail(ref){
  const u=find(ref),d=await api({cmd:'detail',ref})
  const row=(k,v)=>`<div class="opKv"><span>${k}</span><b>${v}</b></div>`
  const tools=(cmd,t)=>button(cmd,t,ref,'btn outline')
  modal('会员详情',`<div class="opFlex">${person(u)}${tag(u.status)}</div>
   ${row('会员标识',esc(ref))}${row('邮箱',`<span id="privateEmail">${esc(u.email)}</span> ${button('reveal','查看原文',ref)}`)}
   ${row('注册时间',fmt(u.joined))}${row('最近核验',fmt(u.seen))}${row('套餐',esc(u.plan))}${row('有效期至',fmt(u.expires))}
   ${row('线路授权',u.assigned?'已分配 · v'+u.revision:'未分配')}
   ${allocationText(u)?row('每日额度',allocationText(u)):''}
   ${row(u.daily?'今日上行 / 下行':'上行 / 下行',u.sampled?`${u.upload} / ${u.download} MB`:'尚未录入')}${row('用量更新时间',fmt(u.sampled))}${(u.breakdown||[]).map(b=>row(esc(b.name)+' · 自动统计','↑ '+b.up.toLocaleString()+' B　↓ '+b.down.toLocaleString()+' B')).join('')}
   <div class="opFlex">${u.status==='suspended'?tools('resume','恢复会员'):(u.daily?'':tools('grant','核款开通'))+tools('delivery','更新授权')+(u.quota&&!u.auto?tools('usage','录入用量'):'')+tools('freeze','暂停会员')}${u.assigned?tools('withdraw','撤回授权'):''}</div>
   ${d.logins?row('有效登录',d.logins.count+' 个')+row('最晚到期',fmt(d.logins.latest))+'<div class="opFlex">'+(d.logins.count?tools('logoutMember','撤销全部登录'):'')+'</div>':''}
   <h3>设备管理 · ${(d.devices||[]).filter(v=>v.online).length} / 2 在线</h3>${(d.devices||[]).map(v=>`<div class="deviceEntry"><div><b>${esc(v.platform)} · ${esc(v.id.slice(0,8))}</b><small>最近验证 ${fmt(v.seen)}${v.online&&v.leaseUntil?' · 如未续期，名额于 '+clockText(v.leaseUntil)+' 释放':''}</small></div>${v.blocked?badge('已停用','neutral'):v.online?badge(v.node+' · 在线','positive'):badge('离线','neutral')}${button(v.blocked?'restoreDevice':'blockDevice',v.blocked?'恢复设备':'停用设备',ref+':'+v.id,v.blocked?'opLink':'opDanger')}</div>`).join('')||'<p>暂无设备连接记录。</p>'}<p>停用针对本次安装生成的设备密钥。若怀疑账号外借，请同时暂停该会员。</p>
   <h3>用量明细</h3>${table(['统计时间','上传 / 下载（MB）','变动'],(d.samples||[]).map(r=>[stamp(r.ts),r.upload+' / '+r.download,delta(r)]))}
   <h3>权益记录</h3>${table(['时间','来源','套餐','天数'],d.history.map(h=>[fmt(h.ts),esc(h.via),esc(h.plan),h.days||'长期']))}`)
 }
 function go(n,f=''){tab=n;filter=f;query='';paint();window.scrollTo(0,0);if(location.protocol==='file:')return;if(tab===8)refreshNodes();else if(tab===5&&Date.now()-loadedAt>5000)refreshApplications()}
 dialog.addEventListener('cancel',e=>{e.preventDefault();if(!busy)closeDialog()})
 document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-action],[data-tab]')
  if(!b||!data||busy)return
  const {action:cmd,ref,tab:n}=b.dataset
  if(n!==undefined){b.scrollIntoView({block:'nearest',inline:'nearest'});return go(+n)}
  if(cmd==='days'){const f=$('#opForm');f.elements.days.value=ref;f.oninput();return}
  if(cmd==='close')return closeDialog()
  if(cmd==='goto'){const [n,f]=ref.split(':');return go(+n,f)}
  if(cmd==='span'||cmd==='metric'){
   if(cmd==='span')span=+ref;else metric=ref
   paint();all('[data-action]',$work).find(x=>x.dataset.action===cmd&&x.dataset.ref===ref)?.focus({preventScroll:true});return
  }

  if(cmd==='copy'){
   const field=$('#opCodes');field.select()
   try{await navigator.clipboard.writeText(field.value);b.textContent='已复制'}catch{b.textContent='请手动复制'}return
  }
  if(cmd==='save'){
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([$('#opCodes').value],{type:'text/plain'}));a.download='青阳-'+Date.now()+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);return
  }
  if(cmd==='detail'||cmd==='reveal'||cmd==='applicationEmail'){
   busy=true;b.disabled=true
   try{
    if(cmd==='detail')await detail(ref)
    else{
     const mask=(cmd==='applicationEmail'?applicant(ref):find(ref))?.email
     const v=await api({cmd,ref,version:applicant(ref)?.version})
     const email=$('#privateEmail')
     email.textContent=v.email||'未同步';b.hidden=true
     if(v.event)data.log=[v.event,...data.log].slice(0,120)
     b.title='原文将在 15 秒后自动隐藏'
     maskTimer=setTimeout(()=>{email.textContent=mask||'—';b.hidden=false},15000)
    }
   }catch(e){(dialog.open?$('#opError'):$('#opsError')).textContent=fault(e)}
   finally{busy=false;b.disabled=false}
   return
  }
  handleDialog(cmd,ref)
 })
 $('#opForm').onsubmit=async e=>{
  e.preventDefault()
  if(busy||!submit)return
  const values={...submit,...Object.fromEntries(new FormData(e.target))}
  for(const k of ['age','rate','capacity','visible','priority','days','quota','published','count','plan','valid','upload','download'])if(k in values)values[k]=Number(values[k])
  if(values.latency)values.latency=Number(values.latency)
  if(values.plan)values.planVersion=data.plans.find(p=>p.id===values.plan).version
  busy=true;$('#opError').textContent=''
  const b=$('[type=submit]',e.target);b.disabled=true
  try{
   const {codes,...v}=await api(values)
   data=v;loadedAt=Date.now();pulseFail=false;closeDialog();paint()
   if(codes)showCodes(codes)
   else if(values.cmd==='approve')message(values.plan?'注册已通过，长期套餐已开通':'注册已通过，可在会员管理中分配套餐')
   else if(values.cmd==='reject')message('已驳回，可在「已驳回」中复审')
   else if(values.cmd==='grant'&&!find(values.ref)?.assigned)modal('套餐已开通',`<p>会员尚未获得线路授权。现在可为 ${esc(find(values.ref).name)} 启用设备授权。</p><div class="opFlex">${button('close','稍后处理','','btn outline')}${button('delivery','下发授权',values.ref,'btn blue')}</div>`)
   else message('已保存，数据已更新')
  }catch(e){$('#opError').textContent=fault(e)}
  finally{busy=false;b.disabled=false}
 }
 $('#opsTheme').onclick=()=>toggle.click()
 $('#refreshOps').onclick=refresh
 function tickAuth(){
  if(!operator)return
  const seconds=Math.max(0,Math.ceil((authExpiry-Date.now())/1000))
  $('#authTime').textContent=seconds>=60?'授权余 '+Math.ceil(seconds/60)+' 分钟':seconds+' 秒'
 }
 $('#opIdentity').onclick=()=>modal('本次授权',`<p>CNKD 一证通行 · ${esc(operator?.email||'本地演示')} · 邮箱已验证</p><p>仅指定的唯一管理员可操作。每次请求都会重新核验账号状态和邮箱，桌面配对不授予管理权限。</p><p>会员免登录期最长 15 天，后台授权限 1 小时。5 分钟未主动操作会隐藏页面。离开共享设备时，请使用右上角退出账号。</p>`)
 $('#coverOps').onclick=()=>{if(!busy)gated('已隐藏后台数据。可使用当前会话重新核验。',true)}
 $('#opsResume').onclick=refresh
 $('#opsExit').onclick=async()=>{
   gated('正在退出…')
   try{const r=await fetch('/auth/cnkd/logout',{method:'POST',headers:{'Content-Type':'application/json','X-CNKD-App':'connect'},body:'{}'});if(!r.ok)throw Error();gated('已退出账号。')}
   catch{gated('网络异常，请前往账号中心确认退出。')}
 }
 $('#opsLogin').onclick=async e=>{
  const btn=e.currentTarget
  btn.disabled=true
  try{
   const r=await fetch('/auth/cnkd/start',{method:'POST',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-CNKD-App':'connect'},body:JSON.stringify({target:'admin'}),signal:AbortSignal.timeout(15000)})
   const v=await r.json()
   if(!r.ok)throw Error(v.error)
   const url=new URL(v.authorize)
   if(url.origin!=='https://cloud.cnkd.fun'||url.pathname!=='/account/oauth/authorize')throw Error()
   location.assign(url.href)
  }catch(e){gated(err[e.message]||'当前无法发起授权，请稍后重试。');btn.disabled=false}
 }
 addEventListener('pagehide',()=>gated('请重新验证权限。'))
 addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
 let checkingApplications=false
 async function refreshApplications(){
  if(location.protocol==='file:'||!data||![0,5].includes(tab)||busy||dialog.open||document.hidden||checkingApplications)return
  checkingApplications=true
  const before=data,where=tab
  try{
   const v=await api({cmd:'overview'},true)
   if(before===data&&tab===where&&!dialog.open&&!busy&&JSON.stringify(data.applications)!==JSON.stringify(v.applications)){
    data=v;loadedAt=Date.now();pulseFail=false;paint()
   }
  }catch{if(data&&tab===where)$('#opsError').textContent='注册申请暂未更新，请手动刷新。'}
  finally{checkingApplications=false}
 }
 setInterval(refreshApplications,30000)
 const checkTime=()=>{
  if(!data)return
  tickAuth()
  if(tab===8&&!document.hidden&&pulseStale()&&$('.pulseLine[data-stale=false]'))repaintNodes()
  if(Date.now()>=expiresAt)gated('页面数据已隐藏，请重新核验权限。',Date.now()<authExpiry)
 }
 setInterval(checkTime,1000)
 addEventListener('visibilitychange',checkTime)
 function repaintNodes(){
  if(!data||tab!==8||dialog.open||busy)return
  const focus=document.activeElement
  const restore=$work.contains(focus)?[focus.dataset.action,focus.dataset.ref]:null
  $work.innerHTML=nodePage()
  $('#opsTime').textContent='更新于 '+clockText(data.ts)
  if(restore)all('button[data-action]',$work).find(b=>b.dataset.action===restore[0]&&b.dataset.ref===restore[1])?.focus({preventScroll:true})
 }
 async function refreshNodes(){
  if(location.protocol==='file:'||!data||tab!==8||busy||refreshingNodes||dialog.open||document.hidden||!data.nodes?.some(n=>n.auto))return
  const before=data
  refreshingNodes=true
  try{
   const v=await api({cmd:'overview'},true)
   if(!Array.isArray(v.nodes)||!Number.isFinite(v.ts))throw Error('invalid')
   if(data===before&&tab===8&&!dialog.open&&!busy&&v.ts>=before.ts){
    data=v;loadedAt=Date.now();pulseFail=false;repaintNodes()
   }
  }catch{
   if(data===before&&tab===8&&!busy){pulseFail=true;repaintNodes()}
  }finally{
   refreshingNodes=false
  }
 }
 setInterval(refreshNodes,10000)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){checkTime();refreshNodes()}})
 dialog.addEventListener('close',()=>{if(data&&tab===8&&Date.now()-loadedAt>=5000){repaintNodes();refreshNodes()}})
 addEventListener('online',refreshNodes)
 if(location.protocol==='file:')gated('请在官网账号中心登录后进入运营后台。')
 else refresh()
}
