// Only an isolated Edge profile, synthetic cookies, two local builds and a mock native bridge.
const {chromium}=require('playwright'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict')
const old=process.env.CNKD_PREVIOUS_WEB?path.resolve(process.env.CNKD_PREVIOUS_WEB):path.resolve(__dirname,'../../CNKD-Web/dist')
const current=path.resolve(__dirname,'../../CNKD-Web/dist')
const origin='https://example.test'
async function run(mobile){
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'qingyang-session-qa-'))
 const platform=mobile?'Android':'Windows',sec=Math.floor(Date.now()/1000)
 const fixture='__Host-qa-only=isolated_test'
 const cookie=age=>({'Set-Cookie':fixture+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Lax'})
 const routes=[{name:'香港 01',id:1}]
 const profile={status:'active',auto:true,ts:sec,revision:1,daily:true,quota:50,upBytes:0,downBytes:0,upload:0,download:0,sampled:sec,nodes:[],breakdown:[],plan:'仅本地测试',routes}
 const login={platform,issued:sec-5*86400,expires:sec+10*86400,renewable:true}
 let ctx,phase='normal',pairs=0,finished=0,logouts=0,errors=[],calls=[]
 const launch=async(version,root=current)=>{
  if(ctx)await ctx.close()
  const ua=(mobile?'Android CNKD-Android/1':'CNKD-Desktop/1 CNKD-SystemProxy/1 CNKD-AutoProxy/1')+' CNKD-Device/6 CNKD-Update/'+version+' CNKD-Routing/1 CNKD-Probes/10'+(version==='0.7.3'?'':' CNKD-SessionUI/1')
  ctx=await chromium.launchPersistentContext(folder,{executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,serviceWorkers:'block',userAgent:ua,viewport:mobile?{width:390,height:844}:{width:1140,height:824},reducedMotion:mobile?'reduce':'no-preference'})
  await ctx.route('**/*',async r=>{
   const req=r.request(),u=new URL(req.url())
   if(u.origin!==origin){errors.push(u.origin);return r.abort()}
   const route=u.pathname
   if(!route.startsWith('/api/')&&!route.startsWith('/auth/')){
    const f=path.join(root,route,route.endsWith('/')?'index.html':'')
    return fs.existsSync(f)&&f.startsWith(root+path.sep)?r.fulfill({path:f}):r.fulfill({status:404})
   }
   const ok=((await req.allHeaders()).cookie||'').split('; ').includes(fixture)
   const error=(status,error='unavailable')=>r.fulfill({status,json:{error}})
   const action=route.split('/').at(-1)
   calls.push(action)
   if(action==='status'){
    if(phase==='slow')await new Promise(resolve=>setTimeout(resolve,1500))
    if(phase==='status-fail')return error(503)
    return r.fulfill({json:{enabled:true,signedIn:ok}})
   }
   if(action==='pair'){pairs++;return r.fulfill({json:{ticket:'fixture'.padEnd(43,'_'),pin:'00000000'}})}
   if(action==='finish'){finished++;return r.fulfill({headers:cookie(1296000),json:{pending:false}})}
   if(action==='logout'){if(phase==='offline-exit')return error(503);logouts++;return r.fulfill({headers:cookie(0),json:{}})}
   if(action==='config'){
    if(!ok||phase==='revoked')return error(401,'authorization_required')
    if(phase==='config-fail')return error(503)
    return r.fulfill({json:{account:'qa-local',name:'本地测试',profile,login}})
   }
   if(action==='meter')return r.fulfill({json:profile})
   errors.push(action);return error(404)
  })
  await ctx.addInitScript(({mobile,platform})=>{
    const bridge=new EventTarget()
    if(mobile)window.CNKDAndroid=bridge
    else window.chrome.webview=bridge
    window.actions=[]
    bridge.postMessage=raw=>{
     const m=JSON.parse(raw)
     window.actions.push(m.action)
     const dispatch=data=>setTimeout(()=>mobile?window.dispatchEvent(new CustomEvent('qingyang',{detail:data})):bridge.dispatchEvent(new MessageEvent('message',{data})),15)
     if(m.action==='identify')dispatch({type:'identity',platform,key:'qa-public'})
     if(m.action==='sync')dispatch({type:'ready',epoch:m.epoch,nodes:['香港 01']})
    }
    window.leakedLogin=false
    new MutationObserver(()=>{
      if(document.querySelector('#login')?.getClientRects().length)window.leakedLogin=true
    }).observe(document,{subtree:true,childList:true,attributeFilter:['hidden']})
  },{mobile,platform})
  const p=ctx.pages()[0]
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(8500)
  await p.goto(origin+'/app/')
  return p
 }
 async function restored(p){
  await p.waitForSelector('#powerLive:enabled')
  assert(!await p.isVisible('#confirmConnect'))
  assert.equal(await p.evaluate(()=>window.leakedLogin),false)
  assert.deepEqual(await p.evaluate(()=>window.actions.slice(0,2)),['approved','sync'])
  assert.equal(await p.getAttribute('[data-startup="2"]','aria-pressed'),'true')
  assert.equal(await p.getAttribute('[data-policy-id="1"]','aria-pressed'),'true')
  if(!mobile)assert.equal(await p.getAttribute('#proxyPref','aria-checked'),'false')
  if(mobile)assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('[data-section="0"]')).animationName),'none')
  assert.equal(pairs,1);assert.equal(finished,1)
 }
 const shot=async(p,name)=>{await p.waitForTimeout(325);await p.screenshot({path:path.join(__dirname,platform+'-'+name+'.png')})}
 try{
  let p=await launch('0.7.3',old)
  await p.click('#login');await p.waitForSelector('#confirmConnect')
  await p.check('#remember');if(!mobile)await p.uncheck('#askProxy')
  await p.click('#later');await p.click('[data-policy-id="1"]')
  const deadline=await p.textContent('#loginDeadline')
  assert(deadline);assert.equal(pairs,1);assert.equal(finished,1)
  phase='slow';p=await launch('0.7.4')
  assert(await p.isVisible('[data-step=restore]'));await shot(p,'restore-074')
  await restored(p);assert.equal(await p.textContent('#loginDeadline'),deadline)
  assert.equal(await p.isVisible('#resumeBanner'),!process.env.CNKD_PREVIOUS_WEB) // the current page stores a version marker
  phase='status-fail';p=await launch('0.7.5')
  await p.waitForSelector('#retryStatus');await shot(p,'retry-074')
  assert.deepEqual(await p.evaluate(()=>window.actions),[])
  phase='config-fail';await p.click('#retryStatus')
  await p.waitForSelector('#retryStatus')
  assert.equal(calls.at(-1),'config')
  assert.deepEqual(await p.evaluate(()=>window.actions),[])
  phase='normal'
  if(mobile)await p.evaluate(()=>dispatchEvent(new Event('online')))
  await restored(p);assert.equal(await p.textContent('#loginDeadline'),deadline)
  await p.waitForSelector('#resumeBanner');await p.waitForTimeout(300);await shot(p,'resume-075')
  await p.reload();await restored(p);assert(!await p.isVisible('#resumeBanner'))
  phase='revoked';await p.click('#syncNow');await p.waitForSelector('#login:enabled')
  assert(!await p.isVisible('#signed'));assert.equal((await p.evaluate(()=>window.actions)).at(-1),'noApproval')
  // Freshly reset mock authorization to exercise offline sign-out independently.
  phase='normal';await p.reload();await restored(p)
  phase='offline-exit';await p.click('#exit');await p.waitForSelector('#retryLogout')
  assert(await p.isDisabled('#login'))
  p=await launch('0.7.5');await p.waitForSelector('#retryLogout')
  assert(!await p.isVisible('#signed'));assert(await p.isDisabled('#login'))
  phase='normal';await p.evaluate(()=>dispatchEvent(new Event('online')))
  await p.waitForSelector('#login:enabled');assert.equal(logouts,1)
  await p.reload();await p.waitForSelector('#login:enabled')
  assert(!await p.isVisible('#signed'));assert.equal(pairs,1);assert.equal(finished,1)
  assert.deepEqual(errors,[])
  console.log('PASS',platform,'isolated Edge process restart 073 > 074 > simulated next, prefs, deadline, no login flash, status/config retry, revoke & offline logout')
 }finally{
  if(ctx)await ctx.close()
  if(path.dirname(folder)===os.tmpdir()&&path.basename(folder).startsWith('qingyang-session-qa-'))fs.rmSync(folder,{recursive:true,force:true,maxRetries:4})
 }
}
;(async()=>{await run(false);await run(true)})().catch(e=>{console.error(e);process.exitCode=1})

