'use strict'
const $=(q,ctx=document)=>ctx.querySelector(q)
const all=(q,ctx=document)=>[...ctx.querySelectorAll(q)]
const setPressed=(el,value)=>el.setAttribute('aria-pressed',String(value))
const choose=(key,v,el)=>all(`[data-${key}]`,el).forEach(b=>setPressed(b,b.getAttribute(`data-${key}`)===String(v)))
const page=document.body.dataset.page
const toggle=$('#theme')
try{document.body.classList.toggle('quiet',localStorage.getItem('cnkd-motion')==='off')}catch{}
function tint(dark){
 document.documentElement.classList.toggle('night',dark)
 setPressed(toggle,dark)
 $('meta[name="theme-color"]').content=dark?'#0d192b':'#f4f9ff'
}
let dark=matchMedia('(prefers-color-scheme:dark)').matches
try{dark=(localStorage.getItem('cnkd-theme')||(dark?'dark':'light'))==='dark'}catch{}
tint(dark)
toggle.onclick=()=>{
 dark=!dark;tint(dark)
 if($('.sim'))applyDark(dark)
 try{localStorage.setItem('cnkd-theme',dark?'dark':'light')}catch{}
}
const burger=$('#burger')
const menu=open=>{burger.setAttribute('aria-expanded',String(open));$('#menu').classList.toggle('shown',open)}
burger.onclick=()=>menu(burger.getAttribute('aria-expanded')!=='true')
document.addEventListener('click',e=>{if(!e.target.closest('#burger'))menu(false)})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&burger.getAttribute('aria-expanded')==='true'){menu(false);burger.focus()}})
let timer
function message(t){
 const toast=$('#toast');toast.hidden=false;toast.textContent=t
 clearTimeout(timer);timer=setTimeout(()=>toast.hidden=true,2800)
}
// Only share the device hint within the current page. No UA data is stored or uploaded.
function deviceTarget(hints={}){
 const ua=navigator.userAgent, platform=navigator.userAgentData?.platform||navigator.platform||''
 const os=/iPhone|iPad|iPod|Macintosh|CrOS|Windows Phone/i.test(ua)?'':/android/i.test(ua)||/^android$/i.test(platform)?'android':
  /Linux/i.test(ua)?'':
  /Windows|Win32|Win64/i.test(ua+' '+platform)?'windows':''
 if(hints.platform&&hints.platform.toLowerCase()!==os)hints={}
 const arch=hints.architecture||'',bits=hints.bitness
 const arm=/arm/i.test(arch)||!arch&&/arm64|aarch64|armv7/i.test(ua)
 const x86=/x86|amd64/i.test(arch)||!arch&&/amd64|x86[_-]64|i[3-6]86/i.test(ua)
 const small=!hints.wow64&&(bits==='32'||!bits&&/armv7|i[3-6]86|Win32(?!.*64)/i.test(ua))
 const cpu=!os?'':os==='windows'?small?'':arm?'arm64':'amd64':
  x86?small?'':'amd64':small?'armv7':'arm64'
 const androidVersion=+(ua.match(/Android\s+(\d+)/i)?.[1]||0)
 const windowsVersion=+(ua.match(/Windows NT\s+([\d.]+)/i)?.[1]||0)
 const brand=os==='android'&&(!androidVersion||androidVersion>=10)?os:
  os==='windows'&&cpu==='amd64'&&(!windowsVersion||windowsVersion>=10)?os:''
 const name=os==='android'?'Android':os==='windows'?'Windows':''
 const archLabel=({amd64:'x64',arm64:'ARM64',armv7:'ARMv7'})[cpu]||''
 const label=cpu?name+' '+archLabel:''
 return {os,cpu,brand,name,label,archLabel}
}
let target=deviceTarget()
const deviceHooks=[]
function onDevice(fn){deviceHooks.push(fn);fn(target)}
if(target.os&&['download','guide','home','app'].includes(page)&&navigator.userAgentData?.getHighEntropyValues){
 navigator.userAgentData.getHighEntropyValues(['architecture','bitness','wow64']).then(hints=>{
  target=deviceTarget(hints)
  deviceHooks.forEach(fn=>fn(target))
 }).catch(()=>{})
}
if(page==='download'||page==='guide'){
 const device=()=>{
  const hash=location.hash.slice(1).replace(/-verify$/,'')
  const manual=['windows','android'].includes(hash)
  const os=manual?hash:target.cpu?target.os:''
  all('[data-device]').forEach(d=>d.hidden=d.dataset.device!==os)
  all('[data-os]').forEach(a=>a.setAttribute('aria-current',String(a.dataset.os===os)))
  const hint=$('#deviceHint')
  if(hint)hint.textContent=target.label?'本机推荐 · '+target.label+'，也可手动切换版本。':
   '暂无匹配的推荐版本，请为目标设备选择系统和架构。'
 }
 onDevice(device)
 for(const link of all('[data-os]'))link.onclick=e=>{
  if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return
  e.preventDefault()
  try{history.replaceState(null,'',link.hash)}catch{location.hash=link.hash}
  device()
 }
 addEventListener('hashchange',device)
}
if(page==='download'){
 for(const section of all('.dcard')){
  let cpu=$('[data-cpu]',section).dataset.cpu
  let type=$('[data-type]',section)?'setup':'apk'
  const render=()=>{
   choose('cpu',cpu,section);choose('type',type,section)
   $('[data-build-hint]',section).textContent=type==='apk'?({arm64:'大多数安卓手机适用。下载后在系统中核对安装来源。',armv7:'适用于 32 位 ARM 设备。请先确认手机处理器架构。',amd64:'仅适用于 x86-64 安卓设备，普通 ARM 手机请选择 ARM64。'})[cpu]:(cpu==='arm64'?'仅适用于 Windows ARM 设备。':'适用于 Intel 或 AMD 的 64 位电脑。')+(type==='portable'?'完整解压 ZIP 后启动。':'运行 EXE 按提示安装。')
   for(const item of all('.package',section))item.hidden=item.dataset.arch!==cpu||item.dataset.kind!==type
  }
  let manual=false
  onDevice(t=>{
   if(manual)return
   const visible=$('.package:not([hidden])',section)
   const verifying=visible?.querySelector('input')?.files.length
   if(verifying)return
   const open=visible?.querySelector('details[open]')
   if(t.os===section.dataset.device&&t.cpu)cpu=t.cpu
   render()
   if(open)$('.package:not([hidden]) details',section).open=true
  })
  for(const b of all('[data-cpu],[data-type]',section))b.onclick=()=>{
   manual=true
   const wasOpen=!!$('.package:not([hidden]) details[open]',section)
   cpu=b.dataset.cpu||cpu;type=b.dataset.type||type;render()
   $('.package:not([hidden]) details',section).open=wasOpen
  }
 }
 for(const box of all('.package')){
  const sha=$('code',box).textContent
  $('[data-copy]',box).onclick=async()=>{
   try{await navigator.clipboard.writeText(sha);message('已复制 SHA-256 校验值')}
   catch{const r=document.createRange();r.selectNodeContents($('code',box));getSelection().removeAllRanges();getSelection().addRange(r);message('已选中校验值，请手动复制')}
  }
  const input=$('input',box),out=$('output',box)
  input.onchange=async()=>{
   const file=input.files[0]
   out.className='';out.textContent=''
   if(!file)return
   if(file.size!==Number(box.dataset.bytes)){out.textContent='文件大小不符，请核对版本，暂勿安装。';out.className='fail';return}
   if(!crypto.subtle){out.textContent='当前环境不支持本地校验，请手动比对。';return}
   input.disabled=true;out.textContent='正在本地计算 SHA-256…'
   try{
    const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
    const ok=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')===sha
    out.className=ok?'pass':'fail';out.textContent=ok?'与所选文件的 SHA-256 一致。':'校验失败，请勿安装。'
   }catch{out.textContent='无法读取，请重新选择文件。'}
   finally{input.disabled=false}
  }
 }
}
if(page==='help'){
 const query=$('#query')
 let tag='全部'
 function filter(){
  choose('cat',tag)
  const q=query.value.trim().toLowerCase()
  let count=0
  for(const row of all('details')){
   row.hidden=(tag!=='全部'&&tag!==row.dataset.category)||!row.textContent.toLowerCase().includes(q)
   row.open=!row.hidden&&Boolean(q)
   if(!row.hidden)count++
  }
  $('.empty').hidden=count!==0
  $('#resultCount').textContent='共 '+count+' 个问题'
  updateToggle()
 }
 const toggleRows=$('#allQuestions')
 const visible=()=>all('.faq details:not([hidden])')
 const updateToggle=()=>{
  const rows=visible(),expanded=rows.every(d=>d.open)
  toggleRows.hidden=!rows.length
  toggleRows.setAttribute('aria-expanded',String(expanded))
  toggleRows.textContent=expanded?'全部收起':'全部展开'
 }
 toggleRows.onclick=()=>{
  const open=toggleRows.getAttribute('aria-expanded')!=='true'
  visible().forEach(d=>d.open=open)
  updateToggle()
 }
 all('.faq details').forEach(d=>d.ontoggle=updateToggle)
 document.addEventListener('keydown',e=>{
  if(e.key==='/'&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&e.target!==query){e.preventDefault();query.focus()}
  if(e.key==='Escape'&&e.target===query){query.value='';filter()}
 })
 query.oninput=filter
 filter()
 all('[data-cat]').forEach(b=>b.onclick=()=>{tag=b.dataset.cat;filter()})
 $('[data-clear]').onclick=()=>{tag='全部';query.value='';filter();query.focus()}
}
function applyDark(on){
 $('.sim .desktop').classList.toggle('appdark',on)
 for(const b of all('[data-pref="dark"]'))b.setAttribute('aria-checked',String(on))
}
if(page==='preview'){
 const desktop=$('.desktop')
 const screen=matchMedia('(max-width:760px)')
 const viewmode=v=>{choose('viewmode',v);$('.sim').classList.toggle('compact',v==='phone')}
 screen.onchange=()=>viewmode(screen.matches?'phone':'pc');screen.onchange()
 for(const b of all('[data-viewmode]'))b.onclick=()=>viewmode(b.dataset.viewmode)
 const buttons=all('[data-screen]')
 let mode=0,choice=0,on=true,elapsed=8774,ms=[32,58,162]
 const text=(q,t)=>all(q,desktop).forEach(el=>el.textContent=t)
 const show=i=>{
  choose('screen',i);text('[data-app-title]',$('span',buttons[i]).textContent)
  for(const p of all('[data-view]'))p.hidden=p.dataset.view!==String(i)
  $('.work').scrollTop=0
 }
 const tick=()=>text('[data-time]',[Math.floor(elapsed/3600),Math.floor(elapsed/60)%60,elapsed%60].map(t=>String(t).padStart(2,'0')).join(':'))
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 const rateAt=(i,t)=>Math.max(.02,(i?1.35:7.4)*(1+.39*Math.sin(t*.57+i*2)+.16*Math.cos(t*1.54-i)+.19*Math.sin(t*.16+2*i)+.14*Math.sin(4.71*t+i)))
 function rates(){
  for(const el of all('[data-rate]')){
   const i=Number(el.dataset.rate)
   el.textContent=on?rateAt(i,elapsed).toFixed(2):'0.00'
   if(!on||reduced.matches||desktop.classList.contains('quiet'))continue
   const graph=el.closest('.rate').querySelector('.spark')
   const ys=Array.from({length:41},(_,j)=>+(53-rateAt(i,elapsed-40+j)*(i?18:3.35)).toFixed(1))
   const d=trafficCurve(ys.map((y,j)=>[j*8,y]))
   const paths=graph.querySelectorAll('path')
   if(!document.body.classList.contains('quiet')&&graph.getClientRects().length){
    for(const path of paths){
     path.getAnimations().forEach(a=>a.cancel())
     path.animate([{transform:'translateX(2.5%)'},{transform:'translateX(0)'}],{duration:360,easing:'cubic-bezier(.22,.68,.32,1)'})
    }
   }
   paths[0].setAttribute('d',d+' V55 H0 Z');paths[1].setAttribute('d',d)
  }
 }
 function draw(){
  const index=choice?choice-1:ms.indexOf(Math.min(...ms)),direct=mode===2
  const selectedName=['香港','韩国','洛杉矶'][index]+' 01'
  choose('mode',mode);choose('choice',choice)
  $('.scene',desktop).dataset.city=['HK','KR','US'][index];desktop.classList.toggle('off',!on)
  desktop.classList.toggle('is-direct',direct)
  setPressed($('[data-power]'),on)
  text('[data-label]',direct?'本地直连':selectedName)
  text('[data-policy]',direct?'不经过代理节点':choice?'手动选择':'自动选择')
  text('[data-delay]',direct||!on?'':ms[index]+' ms')
  text('[data-state]',!on?'已停止':direct?'直连中':'已连接')
  text('[data-count]',on?'3 项':'0 项')
  text('[data-strategy]',direct?'直连期间保留线路偏好':choice?'已手动选择'+selectedName+'。':'自动选择延迟较低的线路')
  for(const item of all('[data-row]'))item.hidden=!on
  $('[data-empty]').hidden=on
  for(const el of all('[data-ms]'))el.textContent=ms[Number(el.dataset.ms)]+' ms'
  rates()
  tick()
 }
 applyDark(dark);draw()
 setInterval(()=>{if(on){elapsed++;tick();if(!document.hidden&&!desktop.classList.contains('quiet')&&!reduced.matches)rates()}},1000)
 desktop.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(!b)return
  const d=b.dataset
  if('screen'in d||'go'in d){show(Number(d.screen??d.go));return}
  if('power'in d){on=!on;elapsed=0}
  if('mode'in d)mode=Number(d.mode)
  if('choice'in d){choice=Number(d.choice);message(mode===2?'已保存线路偏好，当前为直连模式':choice?'已切换预览线路':'已开启自动选择')}
  if('pref'in d){
   const v=b.getAttribute('aria-checked')!=='true'
   all(`[data-pref="${d.pref}"]`).forEach(t=>t.setAttribute('aria-checked',String(v)))
   if(d.pref==='dark')applyDark(v)
  }
  if('dark'in d)applyDark(!desktop.classList.contains('appdark'))
  if('test'in d){
    b.disabled=true;text('[data-ms]','…')
    setTimeout(()=>{ms=ms[0]<ms[1]?[65,42,149]:[32,58,162];b.disabled=false;draw();message('模拟延迟已更新')},650)
    return
  }
  if('refresh'in d){
   text('[data-update]','今天 '+new Date().toTimeString().slice(0,5));message('已更新本地示例')
  }
  draw()
 })
}
