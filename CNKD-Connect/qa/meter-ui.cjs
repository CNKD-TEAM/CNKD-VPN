const path=require("path"),fs=require("fs"),{chromium}=require("playwright"),assert=require("node:assert/strict")
const root=path.resolve(__dirname,'../../CNKD-Web/dist')
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true})
 const issues=[]
 try{
  const matrix=process.argv.includes('--matrix')
  const cases=matrix?[
   [true,393,844,1,false,false,true],[false,1030,655,1,false,false,true],
   [true,320,640,2,false],[true,360,720,2,false],[true,844,390,1,false],[true,385,824,1,false],[false,1030,655,1,false,true],[true,390,785,2,true],[true,390,785,2,false],
   [false,850,620,1.5,false],[false,1030,655,1.25,false],[false,1030,655,1,true],[false,1200,710,2,false]
  ]:[[true,393,844,1,false],[false,1030,655,1,false]]
  for(const [android,width,height,ratio,old,legacy,previous] of cases){
   const ua=(android?'Android CNKD-Android/1':'CNKD-Desktop/1 CNKD-SystemProxy/1')+' CNKD-Device/6 CNKD-Update/'+(old?'0.7.0':legacy?'0.7.1 CNKD-Routing/1':(previous?'0.7.2 CNKD-Routing/1':'0.7.7 CNKD-Routing/1 CNKD-Probes/10 CNKD-TTFB/1')+(android?'':' CNKD-AutoProxy/1'))
   const p=await browser.newPage({userAgent:ua,viewport:{width,height},deviceScaleFactor:ratio})
   p.on('pageerror',e=>issues.push(e.message))
   p.setDefaultTimeout(15000)
   p.on('dialog',d=>d.accept())
   await p.addInitScript(({android})=>{
    const bridge=new EventTarget()
    if(android)window.CNKDAndroid=bridge
    else window.chrome.webview=bridge
    let names=[]
    let epoch=0,index=0,run=false
    window.systemCalls=[];window.starts=[];window.latencyCount=0;window.sent=[]
    const emit=m=>setTimeout(()=>{
     const data={epoch,...m}
     if(android)window.dispatchEvent(new CustomEvent('qingyang',{detail:data}))
     else bridge.dispatchEvent(new MessageEvent('message',{data}))
    },35)
    bridge.postMessage=raw=>{
     const msg=JSON.parse(raw)
     if(msg.action==='latency'){window.latencyCount++;window.sent.push(msg.index);emit({type:'latency',metric:msg.metric,stamp:msg.stamp,index:msg.index,ms:window.refuse&&msg.index===8?-2:[78,104,156,232,180,410,-1,92,144,136][msg.index]+(msg.index===6?0:window.latencyCount%9*4)})}
     if(msg.action==='checkRelease')window.checkedVersion=true
     if(msg.action==='routes'){names=msg.names;index=msg.nodes.indexOf(2);emit({type:'routes',index,nodes:msg.names})}
     // The native clients adopt the current list on every sync, including
     // after restart when a new node has become the last successful route.
     if(msg.action==='sync'){epoch=msg.epoch;names=msg.names;index=0;run=false;emit({type:'ready',nodes:names})}
     if(msg.action==='route'){index=msg.index;emit({type:'route',index,changing:run})}
     if(msg.action==='start'||msg.action==='route'&&run){run=true;window.starts.push(msg);emit({type:'running',systemOn:!!msg.systemProxy&&!window.hasPAC,systemNote:window.hasPAC?'保留已有 PAC 脚本':msg.systemProxy?'系统代理已启用，断开连接或退出时会恢复原设置。':'已按偏好仅启用本机端口。',policy:msg.policy,name:names[index],port:android?-1:12501})}
     if(msg.action==='stop'||msg.action==='clear'){run=false;emit({type:'stopped'})}
     if(msg.action==='system')window.systemCalls.push(msg.index)
     if(msg.action==='system')emit({type:'system',on:!!msg.index,note:'模拟系统代理确认'})
    }
   },{android})
   let state='active',count=0,replaceRoute=matrix,totalDown=2e8,totalUp=1e8
   await p.route('**/*',r=>{
    const u=new URL(r.request().url());assert.equal(u.origin,'https://example.test')
    const route=u.pathname
    if(route==='/api/connect/status')return r.fulfill({json:{enabled:true,signedIn:true}})
    if(route==='/api/connect/open')return r.fulfill({json:{node:r.request().postDataJSON().node,nonce:'a'.repeat(43)}})
    if(route.startsWith('/api/connect/')){
      if(route.endsWith('/meter')){count++;totalDown+=[32,15,25,18,37,24,8,13,17,16][count%10]*1e6;totalUp+=[4,7,5,2,8][count%5]*1e6}
      const sec=1800000000+count*6,nodes=(replaceRoute?['HK','KR','US']:['HK','KR']).map((region,i)=>({id:i+1,name:['香港 01','首尔 01','洛杉矶 01'][i],region,capacity:[200,50,200][i],status:'normal',sampled:sec,auto:true,rate:i?4.2:3.5,upMbps:1.2,downMbps:i?3:2.3,heartbeat:sec,health:'ready'}))
      const profile={upBytes:totalUp,downBytes:totalDown,status:state,revision:1,auto:true,expires:1950000000,ts:sec,quota:50,upload:120+count,download:240,plan:'内测套餐',sampled:sec,nodes,samples:[{kind:'daily',ts:sec,upload:120+count,download:240}],breakdown:nodes.map((v,i)=>({...v,up:60000000+(i?0:count*1000000),down:120000000}))}
      if(state==='active')profile.routes=replaceRoute?[{id:1,name:'香港 01'},{id:2,name:'首尔 01'},{id:3,name:'洛杉矶 01'}]:[{id:1,name:'香港 01'},{id:2,name:'首尔 01'}]
      if(route.endsWith('/meter'))return r.fulfill({json:profile})
      return r.fulfill({json:{name:'演示会员',account:'user',login:{issued:sec-5*86400,expires:sec+10*86400,renewable:true,platform:android?'Android':'Windows'},profile}})
    }
    const f=path.join(root,route,route.endsWith('/')?'index.html':'')
    return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404})
   })
   const click=s=>p.locator(s).first().click()
   await p.goto('https://example.test/app/')
   await p.locator('#confirmConnect').waitFor()
   if(!old)assert.equal(await p.inputValue('#askMode'),'2')
   const tests=android?'#openTests':'[data-pane="6"]'
   if(android)assert.deepEqual(await p.locator('[data-pane]:visible').allTextContents(),['概览','配置','套餐用量','我的'])
   if(matrix){
    const check=async name=>{
     const over=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
     assert.equal(over,0,'overflow '+width+' '+name)
     assert.equal(await p.evaluate(()=>devicePixelRatio),ratio)
    }
    await check('ask')
    assert.equal(await p.locator('#askMode').isVisible(),!old)
    await click('#now')
    await p.getByText(android?'VPN 已连接':'本机代理运行中').waitFor()
    await check('home')
    assert.equal(await p.isVisible('#policyBox'),!old)
    assert.equal(await p.isVisible('[data-pane="6"]'),!old&&!android)
    assert.equal(await p.isVisible('#testHead'),!old&&android)
    if(!android){
     await p.locator('#toggleProxy[aria-checked=true]').waitFor()
     assert.deepEqual(await p.evaluate(()=>window.systemCalls),legacy||old?[1]:[])
    }
    assert.equal(await p.isVisible('#localAccess'),!android)
    assert.equal(await p.isVisible('#speedCard'),true)
    if(!old){
      assert.equal(await p.evaluate(()=>window.starts[0].policy),2)
      await p.getByText('当前 · 绕过局域网和大陆',{exact:true}).waitFor()
      await check('policy')
      await click(tests)
      await click('#runAll')
      await p.waitForFunction(()=>!document.querySelector('#runAll').disabled)
      await check('probes')
      const expected=legacy||previous?8:10
      assert.equal(await p.locator('img.serviceMark:visible').count(),expected)
      assert.equal(await p.getAttribute('#testProgress','max'),String(expected))
      assert.deepEqual(await p.evaluate(()=>window.sent),expected===8?[0,1,2,3,4,5,6,7]:[8,9,0,1,2,3,4,5,6,7])
      assert.equal(await p.locator('[data-ai]').count(),expected-8)
      if(expected===10)assert.deepEqual(await p.locator('.serviceTile[data-ai] b').allTextContents(),['ChatGPT','WorkBuddy'])
      assert(await p.locator('img.serviceMark').evaluateAll(imgs=>imgs.every(i=>i.complete&&i.naturalWidth&&i.src.startsWith(location.origin+'/assets/service-'))))
      assert(await p.locator('.serviceTop').evaluateAll(rows=>rows.every(i=>i.scrollWidth<=i.clientWidth+6&&i.offsetHeight<65)))
      if(android){
       await click('[data-pane="4"]')
       assert(await p.isVisible('#usageStats')&&await p.isVisible('#benefits')&&await p.isVisible('#memberHistory'))
       await check('plans')
       await click('[data-pane="2"]')
       assert(await p.isVisible('#accountRef')&&await p.isVisible('#releaseTools'))
       await check('settings')
      }
    }
    state='review';await click('#syncNow')
    await p.locator('#reviewCard').waitFor()
    assert.equal(await p.isVisible('#speedCard'),false)
    assert.equal(await p.isVisible('#routePanel'),false)
    console.log('OK',android?'android':'pc',width,ratio,old?'0.7.0':legacy?'0.7.1':previous?'0.7.2':'0.7.7')
    await p.close();continue
   }
   assert.equal(await p.locator('#proxyOption').isVisible(),!android)
   assert.equal(await p.locator('#askProxy').isChecked(),!android)
   assert.equal(await p.locator('#remember').isChecked(),false)
   assert.equal(await p.locator('#askLine option').count(),2)
   await p.locator('#confirmConnect').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)))
   await p.waitForTimeout(900)
   assert(await p.locator('#confirmConnect').evaluate(el=>getComputedStyle(el).opacity==='1'&&el.getBoundingClientRect().bottom<=innerHeight))
   await p.screenshot({path:path.join(__dirname,(android?'android':'pc')+'-connect-prompt.png')})
   assert.deepEqual(await p.evaluate(()=>window.systemCalls),[])
   if(!android)await p.selectOption('#askLine','1')
   await p.selectOption('#askMode','1')
   await click('#now')
   const label=android?'VPN 已连接':'本机代理运行中'
   await p.getByText(label).waitFor()
   if(!android){
    await p.locator('#toggleProxy[aria-checked=true]').waitFor()
    assert.equal(await p.locator('#quickRoutes [aria-pressed=true]').innerText(),'首尔 01')
    assert.deepEqual(await p.evaluate(()=>window.systemCalls),[])
    assert.equal(await p.evaluate(()=>window.starts.at(-1).systemProxy),true)
    await click('#toggleProxy');await p.locator('#toggleProxy[aria-checked=false]').waitFor()
   }else assert.deepEqual(await p.evaluate(()=>window.systemCalls),[])
   await click('#quickRoutes [data-line="1"]')
   await p.getByText('首尔 01',{exact:true}).first().waitFor()
   await p.waitForTimeout(850)
   assert.equal(await p.locator('#copyLine').isVisible(),!android)
   assert.equal(await p.locator('#systemMode').isVisible(),!android)
   const shot=async name=>p.screenshot({path:path.join(__dirname,(android?'android-vpn-':'pc-vpn-')+name+'.png'),fullPage:true})
   await shot('connected')
   if(!android){await click('#toggleProxy');await p.locator('#toggleProxy[aria-checked=true]').waitFor()}
   await click(android?'[data-pane="4"]':'[data-pane="5"]')
   await p.locator('#perRoute strong').first().waitFor()
   if(android)assert(await p.isVisible('#benefits'))
   await p.waitForTimeout(350)
   if(android)await p.screenshot({path:path.join(__dirname,'android-plans-074.png')})
   await shot('meter')
   await p.waitForFunction(()=>document.querySelector('#curveDown').getAttribute('d')?.length>3)
   assert.equal(await p.locator('.loadCard').count(),2)
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
   await click(android?'[data-pane="2"]':'[data-pane="3"]')
   if(android){
    assert(await p.isVisible('#accountRef'))
    await p.waitForTimeout(350)
    await p.screenshot({path:path.join(__dirname,'android-account-074.png')})
   }
   await click('#checkRelease')
   await p.waitForFunction(()=>window.checkedVersion)
   replaceRoute=true;await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
   await p.waitForFunction(()=>document.querySelector('#nativeRoutes').innerText.includes('洛杉矶 01')||document.querySelector('#nativeRoutes').textContent.includes('洛杉矶 01'))
   await click('[data-pane="0"]')
   await p.getByText(label).waitFor()
   assert.equal(await p.locator('#quickRoutes [aria-pressed=true]').innerText(),'首尔 01')
   await click('#quickRoutes [data-line="2"]')
   await p.waitForTimeout(350)
   assert.equal(await p.locator('#quickRoutes [aria-pressed=true]').innerText(),'洛杉矶 01')
   assert.equal(await p.locator('#quickRoutes [aria-pressed=true] [data-region=US]').count(),1)
   await p.waitForFunction(()=>document.querySelector('.routeArt').dataset.city==='US'&&getComputedStyle(document.querySelector('.routeArt .portUS')).opacity==='1')
   assert.equal(await p.locator('.routeArt .portHK').evaluate(el=>getComputedStyle(el).opacity),'0')
   await p.getByText('当前 · 绕过局域网',{exact:true}).waitFor({state:'attached'})
   await click('[data-policy-id="2"]')
   await p.getByText('当前 · 绕过局域网和大陆',{exact:true}).waitFor()
   for(let i=0;i<11;i++){
    const prior=count
    await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
    await p.waitForTimeout(155)
   }
   assert.match(await p.innerText('#rateDown'),/MB\/s/)
   await click('[data-range="300"]');await click('[data-range="60"]')
   await p.evaluate(()=>scrollTo(0,0));await p.waitForTimeout(400)
   await shot('us')
   if(android){
    await p.screenshot({path:path.join(__dirname,'android-overview-074.png')})
    assert(await p.locator('#testHead').evaluate(el=>el.getBoundingClientRect().top>=document.querySelector('#memberQuick').getBoundingClientRect().bottom))
   }else assert.equal(await p.evaluate(()=>window.starts.at(-1).systemProxy),true)
   assert.equal(await p.evaluate(()=>window.latencyCount),0)
   await click(tests)
   for(let i=0;i<4;i++){
    await click('#runAll')
    await p.waitForFunction(()=>!document.querySelector('#runAll').disabled)
   }
   assert.match(await p.innerText('#testRoute'),/TTFB/)
   assert.equal(await p.innerText('#testRatio'),'9 / 10')
   assert.equal(await p.innerText('#probeValue6'),'未响应')
   await click('[data-probe="1"]')
   await p.getByText('最近 5 次').waitFor()
   await p.waitForTimeout(380)
   if(android){
    await p.evaluate(()=>document.querySelector('#testHead').scrollIntoView({behavior:'instant'}))
    assert(await p.locator('.serviceTile').last().evaluate(el=>el.getBoundingClientRect().bottom<=document.querySelector('.accountLayout nav').getBoundingClientRect().top))
    await p.screenshot({path:path.join(__dirname,'android-latency-074.png')})
    await click('[data-pane="2"]')
    await click('#darkPref');await click('[data-pane="0"]')
    await p.evaluate(()=>document.querySelector('#testHead').scrollIntoView({behavior:'instant'}))
    await p.waitForTimeout(450)
    await p.screenshot({path:path.join(__dirname,'android-latency-dark-074.png')})
   }
   await shot('latency')
   await click('[data-probe="9"]')
   await p.getByText('最近 5 次').first().waitFor()
   await p.waitForFunction(()=>!document.querySelector('#runAll').disabled)
   assert.match(await p.innerText('#probeValue9'),/ms/)
   await p.evaluate(()=>window.refuse=true)
   await click('[data-probe="8"]')
   await p.locator('#probeValue8').filter({hasText:'访问受限'}).waitFor()
   assert.equal(await p.innerText('#testRatio'),'8 / 10')
   assert.deepEqual(await p.evaluate(()=>window.sent.slice(-2)),[9,8])
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
   await click('[data-pane="0"]');await click('[data-policy-id="0"]')
   await p.getByText('当前 · 全局',{exact:true}).waitFor()
   assert.equal(await p.innerText('#testRatio'),'—')
   await click(android?'[data-pane="4"]':'[data-pane="5"]')
   assert.equal(await p.locator('.loadCard').count(),3)
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
   if(!android){
    await p.reload();await p.locator('#confirmConnect').waitFor()
    assert.equal(await p.inputValue('#askLine'),'2')
    assert.equal(await p.inputValue('#askMode'),'0')
    await click('#later')
    await p.evaluate(()=>window.hasPAC=true)
    await click('#powerLive');await p.getByText('保留已有 PAC 脚本').waitFor()
    assert.equal(await p.evaluate(()=>window.starts.at(-1).systemProxy),true)
    assert.equal(await p.getAttribute('#toggleProxy','data-on'),'0')
    assert.deepEqual(await p.evaluate(()=>window.systemCalls),[])
    await p.reload();await p.locator('#confirmConnect').waitFor()
    await p.uncheck('#askProxy');await p.check('#remember');await click('#now')
    await p.getByText(label).waitFor()
    assert.deepEqual(await p.evaluate(()=>window.systemCalls),[])
    await p.reload();await p.getByText(label).waitFor()
    assert.deepEqual(await p.evaluate(()=>window.systemCalls),[])
    await click(android?'[data-pane="2"]':'[data-pane="3"]')
    assert.equal(await p.evaluate(()=>window.starts.at(-1).systemProxy),false)
    assert.equal(await p.getAttribute('#proxyPref','aria-checked'),'false')
    await click('#proxyPref')
    await p.reload();await p.locator('#toggleProxy[aria-checked=true]').waitFor()
    assert.deepEqual(await p.evaluate(()=>window.systemCalls),[])
    assert.equal(await p.evaluate(()=>window.starts.at(-1).systemProxy),true)
   }
   state='exhausted'
   await click('#syncNow');await click('[data-pane="0"]')
   await p.getByText('流量耗尽').first().waitFor()
   assert(await p.locator('#powerLive').isDisabled())
   await p.close()
  }
  assert.deepEqual(issues,[])
  console.log(matrix?'PASS legacy & 0.7.7 viewport, scale, capabilities and review transition':'PASS Android & PC bridge fixtures, native actions, route switching, metering refresh, exhausted state, widths.')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

