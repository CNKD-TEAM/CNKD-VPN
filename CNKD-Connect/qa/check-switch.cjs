const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('path'),fs=require('fs')
const web=path.resolve(__dirname,'../../CNKD-Web/dist')
;(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH||(process.platform==='win32'?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':undefined)})
 try{
  for(const mobile of [false,true]){
   const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1160,height:860},deviceScaleFactor:1.25,
    userAgent:(mobile?'Android CNKD-Android/1':'CNKD-Desktop/1 CNKD-SystemProxy/1 CNKD-AutoProxy/1')+' CNKD-Device/6 CNKD-Update/0.7.7 CNKD-Switch/1 CNKD-Routing/1 CNKD-SessionUI/1 CNKD-Probes/10 CNKD-TTFB/1'})
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(8500)
   await p.addInitScript(({mobile})=>{
    localStorage.setItem('cnkd-choice-check','1')
    const bridge=new EventTarget()
    if(mobile)window.CNKDAndroid=bridge;else window.chrome.webview=bridge
    window.simulate=m=>mobile?dispatchEvent(new CustomEvent('qingyang',{detail:m})):bridge.dispatchEvent(new MessageEvent('message',{data:m}))
    window.attempts=0;window.proofs=[]
    bridge.postMessage=raw=>{
     const m=JSON.parse(raw),epoch=m.epoch
     if(m.action==='sync'){
      window.tag=epoch
      setTimeout(()=>simulate({type:'ready',epoch,nodes:m.names}),15)
     }
     if(['start','route'].includes(m.action)&&m.ticket)window.proofs.push(m)
     if(m.action==='start'&&window.proofs.length===1)setTimeout(()=>simulate({type:'failed',epoch,reason:'device_network'}),15)
     else if(m.action==='start'&&!window.deny)setTimeout(()=>simulate({type:'running',name:'香港 01',epoch,port:mobile?-1:13601,systemOn:!mobile,policy:2}),25)
     if(m.action==='route'){
      attempts++;window.target=m.index
      setTimeout(()=>simulate({epoch,type:'route',index:m.index,changing:true}),5)
      setTimeout(()=>simulate({epoch,type:'switchStage',index:m.index,stage:'node'}),25)
     }
    }
   },{mobile})
   const data={name:'验收账号',account:'check',profile:{auto:true,status:'active',ts:1800000000,sampled:1800000000,revision:1,quota:50,daily:true,upBytes:0,downBytes:0,upload:0,download:0,nodes:[],breakdown:[],routes:['香港 01','首尔 01','洛杉矶 01'].map((name,i)=>({id:i+1,name}))}}
   let issued=0,release
   const pause=new Promise(resolve=>release=resolve)
   await p.route('**/*',async r=>{
    const req=r.request(),u=new URL(req.url()),a=u.pathname
    assert.equal(u.origin,'https://example.test')
    if(a.endsWith('/status'))return r.fulfill({json:{enabled:true,signedIn:true}})
    if(a.endsWith('/config')){await pause;return r.fulfill({json:data})}
    if(a.endsWith('/meter'))return r.fulfill({json:data.profile})
    if(a.endsWith('/open'))return r.fulfill({json:{node:req.postDataJSON().node,nonce:'fixture-'+(++issued)}})
    const f=path.join(web,a,a.endsWith('/')?'index.html':'')
    return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404})
   })
   await p.goto('https://example.test/app/')
   await p.waitForSelector('.loginContent [data-step=loading]:visible')
   assert(await p.evaluate(()=>['restore','loading'].every(state=>{
    const el=document.querySelector('[data-step='+state+'] .passIcon')
    return getComputedStyle(el,'::after').content==='none'&&getComputedStyle(el,'::before').transform==='none'&&getComputedStyle(el).overflow==='hidden'
   })))
   const label=mobile?'android':'windows'
   await p.screenshot({path:path.join(__dirname,'sync-'+label+'-077.png')})
   release()
   await p.waitForSelector('.liveStatus.online')
   assert.equal(issued,2)
   const signed=await p.evaluate(()=>window.proofs)
   assert.deepEqual(signed.map(m=>m.ticket),['fixture-1','fixture-2'])
   assert(signed.every(m=>m.index===0&&m.policy===2))
   if(!mobile)assert(signed.every(m=>m.systemProxy))
   console.log('PASS',label,'initial network loss, fresh challenge, saved preferences')
   await p.waitForTimeout(350)
   await p.click('#seeRoutes')
   await p.waitForTimeout(320)
   const btn='#nativeRoutes [data-line="1"]'
   const y=(await p.locator(btn).boundingBox()).y
   await p.click(btn)
   await p.waitForSelector('#detailSwitch:visible')
   await p.waitForFunction(()=>window.attempts===1&&document.querySelector('#nativeRoutes [data-line="1"]').getAttribute('aria-pressed')==='true')
   assert(await p.isDisabled(btn))
   assert(await p.locator(btn).evaluate(el=>el.classList.contains('pendingLine')))
   await p.evaluate(()=>document.querySelector('#nativeRoutes [data-line="2"]').click())
   assert(Math.abs((await p.locator(btn).boundingBox()).y-y)<7)
   assert.equal(await p.evaluate(()=>attempts),1)
   await p.evaluate(()=>simulate({epoch:window.tag-1,type:'running',name:'stale',port:12000}))
   assert(await p.isVisible('#detailSwitch'))
   await p.screenshot({path:path.join(__dirname,'switch-'+label+'-077.png')})
   await p.evaluate(()=>simulate({epoch:window.tag,type:'switchStage',stage:'launch',index:window.target}))
   await p.waitForFunction(()=>document.querySelector('#detailSwitch').textContent.includes('正在启动'))
   await p.evaluate(()=>simulate({epoch:window.tag,type:'running',name:'首尔 01',port:13601,policy:2}))
   assert(await p.isHidden('#detailSwitch'));assert(await p.isEnabled(btn))
   await p.click('#nativeRoutes [data-line="2"]')
   await p.waitForFunction(()=>window.attempts===2);await p.waitForTimeout(80)
   await p.evaluate(()=>simulate({epoch:window.tag,type:'failed',reason:'node_timeout'}))
   assert(await p.isEnabled(btn));assert(await p.isHidden('#detailSwitch'))
   assert.match(await p.textContent('#liveDesc'),/未及时确认/)
   const start=async()=>{
    const prev=await p.evaluate(()=>window.proofs.length)
    await p.evaluate(()=>{window.deny=true;document.querySelector('#powerLive').click()})
    await p.waitForFunction(n=>window.proofs.length===n+1,prev)
   }
   const fail=reason=>p.evaluate(reason=>simulate({epoch:window.tag,type:'failed',reason}),reason)
   await start()
   const count=issued
   await fail('device_timeout')
   await fail('device_timeout')
   await p.waitForFunction(()=>window.proofs.length===6)
   assert.equal(issued,count+1)
   await fail('device_network')
   await p.waitForTimeout(1050)
   assert.equal(issued,count+1)
   assert.match(await p.textContent('#liveDesc'),/切换网络/)
   for(const reason of ['device_blocked','device_limit','device_proof','device_key','device_tls','inactive','permission','profile','expired_lease']){
    await start()
    const before=issued
    await fail(reason)
    assert(await p.isEnabled('#powerLive'))
    assert(!((await p.textContent('#liveDesc')).includes('重新加载线路')))
    assert.equal(issued,before)
   }
   await start()
   await fail('challenge_expired')
   await p.waitForTimeout(1000)
   const next=await p.evaluate(()=>window.proofs.slice(-2))
   assert.notEqual(next[0].ticket,next[1].ticket)
   assert.equal(next[0].index,next[1].index)
   await fail('challenge_expired')
   assert(await p.isEnabled('#powerLive'))
   await start()
   await p.evaluate(()=>simulate({epoch:window.tag,type:'running',name:'洛杉矶 01',port:13601,policy:2,systemOn:true}))
   await p.click('#nativeRoutes [data-line="1"]')
   await p.waitForFunction(()=>window.attempts===3)
   await p.waitForTimeout(85)
   await fail('device_network')
   const beforeRetry=issued
   await p.waitForTimeout(1100)
   assert.equal(issued,beforeRetry+1)
   const [route,retry]=await p.evaluate(()=>window.proofs.slice(-2))
   assert.equal(route.action,'route')
   assert.equal(retry.action,'start')
   assert.equal(retry.index,1);assert.equal(route.index,1)
   assert.equal(retry.policy,route.policy);assert.equal(retry.systemProxy,route.systemProxy)
   assert.notEqual(retry.ticket,route.ticket)
   await fail('device_network')
   await start()
   const last=issued
   await fail('download')
   await p.evaluate(()=>document.querySelector('#exit').click())
   await p.waitForTimeout(1100)
   assert.equal(issued,last)
   console.log('PASS',label,'bounded retry, stale challenge, permanent denials, logout cancellation')
   assert.deepEqual(errors,[])
   console.log('PASS',label,'sync shield, switching stages, button stability, duplicate click, stale epoch, failure recovery')
   await p.close()
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
