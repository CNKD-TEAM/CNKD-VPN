const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{chromium}=require('playwright')
const root=path.resolve(__dirname,'../../CNKD-Web/dist')
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true})
 const issues=[]
 try{
  for(const native of [true,false]){
   let account='demo1',state='review',starts=0,logout=false,offlineExit=false
   const p=await browser.newPage({viewport:native?{width:1050,height:670}:{width:390,height:844},userAgent:native?'CNKD-Desktop/1 CNKD-Device/6 CNKD-Update/0.7.0':'Android'})
   p.on('pageerror',e=>issues.push(e.message))
   p.setDefaultTimeout(4000)
   if(native){
    await p.exposeFunction('opened',()=>{starts++})
    await p.addInitScript(()=>{
     const bridge=new EventTarget()
     window.chrome.webview=bridge
     let epoch,run=false,selected=0
     bridge.postMessage=m=>{
      const v=JSON.parse(m)
      if(v.action==='sync'){
       epoch=v.epoch;run=false;selected=0
       setTimeout(()=>bridge.dispatchEvent(new MessageEvent('message',{data:{type:'ready',nodes:['香港 01','韩国 01'],epoch}})),100)
      }
      if(v.action==='route'){
       selected=v.index
       bridge.dispatchEvent(new MessageEvent('message',{data:{type:'route',index:selected,changing:run,epoch}}))
       if(!run)return
      }
      if(v.action==='start'||v.action==='stop'||v.action==='route'){
       run=v.action!=='stop'
       if(v.action==='start')window.opened()
       setTimeout(()=>bridge.dispatchEvent(new MessageEvent('message',{data:{type:run?'running':'stopped',port:12345,name:['香港 01','韩国 01'][selected],epoch}})),50)
      }
     }
    })
   }
   await p.route('**/*',async r=>{
    const uri=new URL(r.request().url())
    const route=uri.pathname
    if(uri.hostname!=='example.test')throw Error('Non-local UI test')
    if(route==='/api/connect/status')return r.fulfill({json:{enabled:true,signedIn:!logout}})
    if(route==='/auth/cnkd/logout'){if(offlineExit)return r.abort();logout=true;return r.fulfill({json:{signedIn:false}})}
    if(route==='/api/connect/open')return r.fulfill({json:{node:r.request().postDataJSON().node,nonce:'a'.repeat(43)}})
    if(route.startsWith('/api/connect/')){
      const profile={status:state,expires:state==='active'?2000000000:0,revision:1,submitted:1762222222,reviewed:state==='declined'?1762266000:null}
      if(state==='active')profile.routes=[{id:1,name:'香港 01'},{id:2,name:'首尔 01'}]
      return r.fulfill({json:{name:'演示会员',account,profile,login:{renewable:account==='demo1',platform:native?'Windows':'Web',issued:1798531200,expires:1798531200+1296000}}})
    }
    const file=path.join(root,route.endsWith('/')?route+'index.html':route)
    return fs.existsSync(file)?r.fulfill({path:file}):r.fulfill({status:404})
   })
   const shot=async name=>{await p.waitForTimeout(410);await p.screenshot({path:path.join(__dirname,(native?'pc-':'mobile-')+name+'.png')})}
   const go=async()=>{await p.goto('https://example.test/app/');await p.locator('#signed').waitFor()}
   const click=s=>p.locator(s).click()
   await go();await p.locator('#reviewCard').waitFor()
   await shot('review')
   await click('[data-pane="2"]')
   await p.getByText(/从登录起固定 15 天/).waitFor()
   assert.match(await p.innerText('#loginDeadline'),/北京时间/)
   await shot('login-duration')
   await click('[data-pane="0"]')
   assert.equal(await p.locator('[data-pane]:visible').count(),2)
   assert.equal(await p.locator('#invitation,#createInvite').count(),0)
   assert(!await p.locator('#builds').isVisible())
   state='declined';await click('#reviewRefresh');await p.getByText('注册申请未通过').waitFor()
   assert(!await p.locator('#powerLive').isVisible())
   state='pending';await click('#reviewRefresh')
   await p.getByText('待开通').first().waitFor()
   assert(await p.locator('#powerLive').isDisabled())
   if(!native)assert.equal(await p.locator('#builds a').first().getAttribute('data-brand'),'android')
   state='active'
   await click('#syncNow')
   if(native){await p.locator('#confirmConnect').waitFor();await shot('prompt');await p.check('#remember');await click('#later')}
   else {await p.getByText('服务已开通').waitFor();assert(!await p.locator('#powerLive').isVisible());assert(!await p.locator('#confirmConnect').isVisible())}
   await go();await p.waitForTimeout(400);assert(!await p.locator('#confirmConnect').isVisible());assert.equal(starts,0)
   await click(native?'[data-pane="3"]':'[data-pane="2"]');if(native)await click('[data-startup="1"]');await shot('settings')
   if(native){
    await go();await p.getByText('本机代理运行中').waitFor();assert.equal(starts,1)
    assert.equal(await p.locator('#listenAddress').textContent(),'127.0.0.1:12345')
    await click('#quickRoutes [data-line="1"]');await p.getByText('本机代理运行中').waitFor()
    assert.equal(await p.locator('#liveDesc').textContent(),'韩国 01')
    assert.equal(await p.locator('.routeArt').getAttribute('data-city'),'KR')
    await p.waitForTimeout(500)
    await shot('running')
    await click('#seeRoutes');assert.equal(await p.locator('#nativeRoutes [aria-pressed=true]').textContent(),'韩国 01')
    await click('[data-pane="0"]');await click('#powerLive');await p.getByText('已停止').waitFor()
    assert(!await p.locator('#copyLine').isVisible())
    await click('[data-pane="1"]');await click('#reloadConfig')
    await p.getByText('本机代理运行中').waitFor();assert.equal(starts,2)
    assert.equal(await p.locator('#liveDesc').textContent(),'香港 01')
    assert.equal(await p.locator('.routeArt').getAttribute('data-city'),'HK')
   }else{
    await go();await p.getByText('服务已开通').waitFor()
    assert(!await p.locator('#confirmConnect').isVisible())
   }
   account='demo2';await go();if(native){await p.locator('#confirmConnect').waitFor();await click('#later')}
   state='expired';await click('#syncNow');await p.getByText('已到期').first().waitFor()
   assert(await p.locator('#powerLive').isDisabled())
   await click('[data-pane="2"]')
   await p.getByText(/本次一证通行没有签发刷新凭据/).waitFor()
   offlineExit=true;await click('#signOutHere');await p.locator('#visitor').waitFor()
   await p.getByText(/服务器还未确认退出/).waitFor()
   await p.reload();await p.getByText(/服务器还未确认退出/).waitFor();assert(!await p.isVisible('#signed'))
   offlineExit=false;await p.evaluate(()=>dispatchEvent(new Event('online')))
   await p.getByText('已退出本机登录。').waitFor()
   await p.reload();await p.waitForFunction(()=>!document.querySelector('#login').disabled)
   assert(!await p.isVisible('#signed'))
   await p.goto('https://example.test/');await click('#expandDownload');assert(await p.locator('#downloadMenu').isVisible())
   if(!native)assert((await p.locator('#primaryDownload').getAttribute('href')).includes('#android'))
   await p.keyboard.press('Escape')
   await click('.product [data-scenery="1"]');assert.equal(await p.locator('.product [data-display]').innerText(),'韩国 01')
   for(let i=0;i<4;i++){
    await click(`[data-feature="${i}"]`)
    await p.locator(`[data-sample="${i}"]`).waitFor()
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
   }
   await p.close()
  }
  assert.deepEqual(issues,[])
  console.log('Pass desktop and Android fixtures, preference isolation, consent, logout, responsive tabs and dropdown.')
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
