// Reload the real app page against a local bridge that starts on index 0 like both clients.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('path'),fs=require('fs')
const web=path.resolve(__dirname,'../../CNKD-Web/dist')
;(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH||(process.platform==='win32'?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':undefined)})
 try{
  for(const mobile of [false,true]){
   const platform=mobile?'Android':'Windows',errors=[]
   const p=await browser.newPage({viewport:mobile?{width:393,height:852}:{width:1240,height:895},
    userAgent:(mobile?'Android CNKD-Android/1':'CNKD-Desktop/1 CNKD-SystemProxy/1 CNKD-AutoProxy/1')+' CNKD-Device/6 CNKD-Update/0.7.7 CNKD-Routing/1 CNKD-SessionUI/1 CNKD-NodeRTT/1'})
   p.on('pageerror',e=>errors.push(e.message))
   p.on('dialog',d=>d.accept())
   p.setDefaultTimeout(5000)
   await p.addInitScript(mobile=>{
    const bridge=new EventTarget()
    if(mobile)window.CNKDAndroid=bridge
    else window.chrome.webview=bridge
    let epoch,names,ids,index=0,running=false
    window.starts=[]
    const emit=msg=>{
     const data={epoch,...msg}
     setTimeout(()=>mobile?dispatchEvent(new CustomEvent('qingyang',{detail:data})):bridge.dispatchEvent(new MessageEvent('message',{data})),20)
    }
    bridge.postMessage=raw=>{
     const m=JSON.parse(raw)
     if(m.action==='sync'){
      epoch=m.epoch;names=m.names;ids=m.nodes;running=false;index=0
      emit({type:'ready',nodes:names})
     }
     if(m.action==='route'){
      index=m.index;emit({type:'route',index,changing:running})
      if(!running)return
     }
     if(m.action==='start'||m.action==='route'){
      if(m.index!==index||m.ticket!=='local-'+ids[index])throw Error('Wrong native route or ticket')
      starts.push([ids[index],m.policy,m.systemProxy??false])
      running=!window.failNext
      window.failNext=false
      emit(running?{type:'running',name:names[index],port:mobile?-1:12345,policy:m.policy,systemOn:m.systemProxy}:{type:'failed',reason:'permission'})
     }
     if(m.action==='stop'){running=false;emit({type:'stopped'})}
    }
   },mobile)
   const [hk,kr,us]=['香港 01','首尔 01','洛杉矶 01'].map((name,i)=>({id:i+1,name}))
   const profile={status:'active',revision:1,routes:[hk,kr,us]}
   let account='A'
   await p.route('**/*',async r=>{
    const req=r.request(),u=new URL(req.url()),a=u.pathname
    assert.equal(u.origin,'https://example.test')
    if(a.endsWith('/status'))return r.fulfill({json:{enabled:true,signedIn:true}})
    if(a.endsWith('/config'))return r.fulfill({json:{name:'本地测试',account,profile}})
    if(a.endsWith('/open')){
     const {node}=req.postDataJSON()
     return r.fulfill({json:{node,nonce:'local-'+node}})
    }
    const f=path.join(web,a,a.endsWith('/')?'index.html':'')
    return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404})
   })
   const visible=s=>p.locator(s).waitFor(),click=s=>p.locator(s).click()
   const online=()=>visible('.online[aria-busy=false]')
   const offline=()=>visible('#powerLive[aria-pressed=false]:enabled')
   const chosen=()=>p.locator('#quickRoutes [aria-pressed=true] .lineName').textContent()
   const starts=()=>p.evaluate(()=>window.starts)
   const shot=async suffix=>{
    await p.waitForTimeout(450)
    await p.screenshot({path:path.join(__dirname,'restore-'+platform+'-'+suffix+'.png')})
   }
   await p.goto('https://example.test/app/')
   await click('#later')
   await click('#quickRoutes [data-line="1"]')
   await visible('#quickRoutes [data-line="1"][aria-pressed=true]')
   await click('[data-policy-id="1"]')
   await click('#powerLive');await online()
   await click('#powerLive');await offline()
   await shot('stopped')
   await p.reload();await visible('#confirmConnect')
   console.log(platform,'after reload:',await chosen(),'policy',await p.inputValue('#askMode'))
   await shot('prompt')
   assert.equal(await chosen(),kr.name)
   assert.equal(await p.inputValue('#askLine'),'1')
   assert.equal(await p.inputValue('#askMode'),'1')
   assert.deepEqual(await starts(),[])
   await click('#remember');await click('#now');await online()
   assert.deepEqual(await starts(),[[2,1,!mobile]])
   await click('#powerLive');await offline()
   profile.routes=[us,hk,{...kr,name:'首尔 02'}]
   await p.reload();await online()
   assert.equal(await chosen(),'首尔 02')
   assert.deepEqual(await starts(),[[2,1,!mobile]])
   await p.evaluate(()=>window.failNext=true)
   await click('[data-policy-id="0"]');await offline()
   await p.reload();await online()
   assert.deepEqual(await starts(),[[2,1,!mobile]])
   await p.evaluate(()=>window.failNext=true)
   await click('#quickRoutes [data-line="0"]');await offline()
   await p.reload();await online()
   assert.deepEqual(await starts(),[[2,1,!mobile]])
   account='B';await p.reload();await visible('#confirmConnect')
   assert.equal(await chosen(),us.name)
   assert.equal(await p.inputValue('#askMode'),'2')
   assert.deepEqual(await starts(),[])
   account='A';profile.routes=[hk,us];await p.reload();await visible('#confirmConnect')
   assert.equal(await chosen(),hk.name)
   assert.deepEqual(await starts(),[])
   await click('#later')
   await click('[data-pane="'+(mobile?'2':'3')+'"]')
   await click('[data-startup="2"]')
   profile.routes=[us,kr,hk]
   await p.reload();await visible('#quickRoutes [data-line="1"][aria-pressed=true]:enabled')
   assert.deepEqual(await starts(),[])
   assert(await p.isHidden('#confirmConnect'))
   await shot('sync')
   await click('#powerLive');await online()
   assert.deepEqual(await starts(),[[2,1,!mobile]])
   assert.deepEqual(errors,[])
   console.log('PASS',platform,'manual / auto / sync only, reorder, rename, missing node, failed mode and route changes, separate accounts')
   await p.close()
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
