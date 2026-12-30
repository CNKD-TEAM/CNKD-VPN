if(page==='home'){
 const popup=$('#downloadMenu'),drop=$('#expandDownload')
 const actions=drop.closest('.quickActions')
 function space(){actions.style.paddingBottom=popup.hidden?'':(popup.offsetHeight+20)+'px'}
 new ResizeObserver(space).observe(popup)
 function close(){drop.setAttribute('aria-expanded','false');popup.hidden=true;space()}
 drop.onclick=()=>{if(!popup.hidden)return close();drop.setAttribute('aria-expanded','true');popup.hidden=false;space()}
 document.addEventListener('click',e=>{if(!e.target.closest('.quick')||e.target.closest('#downloadMenu a'))close()})
 actions.addEventListener('focusout',e=>{if(e.relatedTarget&&!actions.contains(e.relatedTarget))close()})
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!popup.hidden){close();drop.focus()}})
 onDevice(t=>{
  const button=$('#primaryDownload')
  const pkg=t.brand&&$('.direct.'+t.brand,popup)
  button.href=(pkg||$('.allBuilds')).href
  button.replaceChildren($(pkg?'.osicon':'.direct .icon',pkg||popup).cloneNode(true),pkg?'获取 '+t.name+' 版':'查看支持平台')
  $('#buildCaption').textContent=pkg?'推荐 · '+(t.brand==='android'?'Android 10+':'Windows x64')+' · 登录后下载':'支持 Windows x64 与 Android 10+'
 })
 const power=$('#demoPower')
 let online=true,selectedRoute='0'
 function demo(){
  const [ms,up,down]=[[32,'1.28','8.64'],[58,'0.86','5.62'],[162,'1.04','6.48']][selectedRoute]
  setPressed(power,online)
  $('.product').classList.toggle('demoStopped',!online)
  $('[data-demo-state]').textContent=online?'已连接':'未连接'
  $('[data-demo-sync]').textContent=online?'配置已同步':'模拟已暂停'
  $('[data-measure]').textContent=online?ms+' ms':'—'
  $('[data-demo-up]').textContent=online?up:'0.00'
  $('[data-demo-down]').textContent=online?down:'0.00'
 }
 power.onclick=()=>{online=!online;demo()}
 const display=(id)=>{
  all('[data-scenery]').forEach(el=>setPressed(el,el.dataset.scenery===id))
  for(const node of all('[data-display]'))node.textContent=['香港 01','韩国 01','洛杉矶 01'][id]
  selectedRoute=id;demo()
  for(const art of all('.pCity,.place'))art.dataset.city=['HK','KR','US'][id]
 }
 all('[data-scenery]').forEach(el=>el.onclick=()=>display(el.dataset.scenery))
 all('[data-feature]').forEach(el=>el.onclick=()=>{
  choose('feature',el.dataset.feature)
  all('[data-explain],[data-sample]').forEach(elem=>elem.hidden=(elem.dataset.explain??elem.dataset.sample)!==el.dataset.feature)
  $('.exhibit').dataset.tab=el.dataset.feature
 })
 all('[data-example]').forEach(el=>el.onclick=()=>{choose('example',el.dataset.example);$('.demoWindow').dataset.accent=el.dataset.example})
}
if(page==='preview'){
 const panel=$('.desktop')
 function chooseColor(col){
  panel.dataset.accent=col;choose('accent-choice',col)
  try{localStorage.setItem('cnkd-accent',col)}catch{}
 }
 all('[data-accent-choice]').forEach(el=>el.onclick=()=>chooseColor(el.dataset.accentChoice))
 const quiet=$('[data-motion]')
 const apply=v=>{quiet.setAttribute('aria-checked',String(v));panel.classList.toggle('quiet',v);document.body.classList.toggle('quiet',v)}
 quiet.onclick=()=>{const v=quiet.getAttribute('aria-checked')!=='true';apply(v);try{localStorage.setItem('cnkd-motion',v?'off':'on')}catch{}}
 try{chooseColor(localStorage.getItem('cnkd-accent')||'blue');apply(localStorage.getItem('cnkd-motion')==='off')}catch{}
 document.addEventListener('keydown',e=>{
  if(e.altKey&&/^[1-5]$/.test(e.key)){e.preventDefault();$(`[data-screen="${+e.key-1}"]`).click()}
 })
}
if(!['admin','app','preview'].includes(page)){
  const head=$('.top'),progress=document.createElement('progress'),back=document.createElement('button')
  const smooth=()=>{
   let reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
   try{reduced||=localStorage.getItem('cnkd-motion')==='off'}catch{}
   return !reduced
  }
  if(!smooth())document.body.classList.add('quiet')
  progress.id='pageProgress';progress.max=1;progress.value=0;progress.setAttribute('aria-hidden','true')
  back.id='backTop';back.className='square';back.hidden=true;back.setAttribute('aria-label','返回顶部')
  back.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" width="18" height="18"><path d="M5 12 12 5 19 12M12 5V20"/></svg>'
  head.append(progress);document.body.append(back)
  let frame=0
  const update=()=>{
   if(frame)return
   frame=requestAnimationFrame(()=>{
    frame=0
    const h=document.documentElement.scrollHeight-innerHeight
    progress.value=h>0?Math.min(1,Math.max(0,scrollY/h)):0
    head.classList.toggle('elevated',scrollY>12)
    back.hidden=scrollY<Math.max(360,innerHeight*.8)
   })
  }
  addEventListener('scroll',update,{passive:true});addEventListener('resize',update);update()
  if('ResizeObserver' in window)new ResizeObserver(update).observe(document.body)
  back.onclick=()=>{
   if(page==='home'&&location.hash)history.replaceState(null,'',location.pathname+location.search)
   $('.brand').focus({preventScroll:true})
   window.scrollTo({top:0,behavior:smooth()?'smooth':'instant'})
  }
  all('.chapterLinks a').forEach(link=>link.onclick=e=>{
   if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
   const target=$(link.hash)
   if(!target)return
   e.preventDefault()
   if(location.hash!==link.hash)history.pushState(null,'',link.hash)
   target.tabIndex=-1;target.focus({preventScroll:true})
   target.scrollIntoView({behavior:smooth()?'smooth':'instant'})
  })
  if(smooth()&&'IntersectionObserver' in window){
   const observer=new IntersectionObserver(entries=>entries.forEach(e=>{
    if(e.isIntersecting){e.target.classList.add('qSeen');observer.unobserve(e.target)}
   }),{rootMargin:'0px 0px 40px 0px'})
   all('.toolstrip,.discover,.frame.section,.soft>.section,.sheet>article').filter(e=>e.getBoundingClientRect().top>innerHeight).forEach(el=>observer.observe(el))
  }
 }
if(page==='guide'){
  for(const panel of all('[data-device]')){
   const items=all('[data-step-index]',panel)
   const key='cnkd-guide-1-'+panel.dataset.device
   let states=items.map(()=>false)
   try{
    const old=localStorage.getItem(key)
    if(/^[01]{5}$/.test(old))states=[...old].map(c=>c==='1')
   }catch{}
   const update=(save=false)=>{
    items.forEach((b,i)=>setPressed(b,states[i]))
    const count=states.filter(Boolean).length
    $('progress',panel).value=count
    $('[data-reset-steps]',panel).disabled=!count
    $('[data-check-count]',panel).textContent=count+' / '+items.length
    let note=count===items.length?'你已勾选全部步骤。连接状态请在青阳客户端中确认。':'点按步骤序号标记完成。进度只保存在本浏览器。'
    if(save)try{localStorage.setItem(key,states.map(Number).join(''))}catch{note='当前浏览器仅能在本页暂存进度。'}
    $('[data-check-note]',panel).textContent=note
   }
   items.forEach((b,i)=>b.onclick=()=>{states[i]=!states[i];update(true)})
   $('[data-reset-steps]',panel).onclick=()=>{states.fill(false);update(true)}
   update()
  }
 }
 if(page==='download'){
  const reveal=()=>{
   if(!/^#(?:(?:android|windows)-)?verify$/.test(location.hash))return
   const detail=$('.dcard:not([hidden]) .package:not([hidden]) details')
   if(!detail)return
   detail.open=true
   requestAnimationFrame(()=>detail.scrollIntoView({block:'center',behavior:'instant'}))
  }
  addEventListener('hashchange',reveal);reveal()
 }
 if(page==='help'){
  const topic=()=>{
   const id=location.hash.slice(1)
   const row=all('.faq details').find(d=>d.id==='topic-'+id)
   if(!row)return
   $('[data-clear]').click()
   row.open=true
   const summary=$('summary',row)
   summary.focus({preventScroll:true})
   row.scrollIntoView({block:'center'})
  }
  addEventListener('hashchange',topic);topic()
 }
 if(!['app','admin'].includes(page)){
  const nav=$('.top nav')
  document.addEventListener('focusin',e=>{
   if(!e.target.closest('.top')&&nav.classList.contains('shown'))menu(false)
  })
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
   try{if(localStorage.getItem('cnkd-motion')==='off')document.body.classList.add('quiet')}catch{}
  }
 }
if($('.skyline')&&'IntersectionObserver' in window){
  const view=new IntersectionObserver(entries=>{
   for(const e of entries)e.target.classList.toggle('portRest',!e.isIntersecting)
  })
  for(const area of all('.scene,.pCity,.place,.postcard,.routeArt'))view.observe(area)
  const paused=()=>document.body.classList.toggle('scenePause',document.hidden)
  document.addEventListener('visibilitychange',paused);paused()
 }
