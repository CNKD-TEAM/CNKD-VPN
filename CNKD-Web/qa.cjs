const {chromium}=require('playwright')
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('fs')
const {pathToFileURL}=require('url')
const files=require('./src/releases.json')
const off=process.argv.includes('--offline')
const live=process.argv.includes('--live')
const dir=path.join(__dirname,'screens')
const mime={'.js':'application/javascript','.css':'text/css','.webp':'image/webp','.html':'text/html','.png':'image/png'}
const csp="default-src 'none'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"
const serve=route=>{
 const uri=new URL(route.request().url()).pathname
 const file=path.join(__dirname,'dist',uri,uri.endsWith('/')?'index.html':'')
 if(uri==='/api/connect/admin')return route.fulfill({status:403,json:{error:'forbidden'}})
 if(uri==='/api/connect/status')return route.fulfill({json:{enabled:false,signedIn:false}})
 if(!file.startsWith(path.join(__dirname,'dist')+path.sep)||!fs.existsSync(file))return route.fulfill({status:404})
 return route.fulfill({path:file,contentType:mime[path.extname(file)]||'text/plain',headers:{'Content-Security-Policy':csp}})
}
;(async()=>{
 fs.mkdirSync(dir,{recursive:true})

 const base=live?'https://vpn.cnkd.fun/':off?pathToFileURL(path.join(__dirname,'offline')).href+'/':'https://example.test/'
 const win='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
 const browser=await chromium.launch({headless:true,...(live?{args:["--no-proxy-server"]}:{}),executablePath:process.env.BROWSER_PATH||(fs.existsSync(win)?win:undefined)})
 const p=await browser.newPage({colorScheme:'light',viewport:{width:1440,height:945}})
 if(!live&&!off)await p.route('https://example.test/**',serve)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,250))})
 p.on('requestfailed',r=>errors.push(r.url()+' '+r.failure().errorText))
 p.setDefaultTimeout(live?65000:12000)
 const go=async(route='')=>{
   await p.goto(base+(route?route+'/':'')+(off?'index.html':''),{waitUntil:'load'})
   assert.equal(await p.locator('body').getAttribute('data-page'),route||'home')
 }
 const size=(width,height=900)=>p.setViewportSize({width,height})
 const snap=async(name)=>{await p.waitForTimeout(name.includes('官网')?1200:350);await p.screenshot({path:path.join(dir,name+'.png')})}
 const click=selector=>p.locator(selector+':visible').first().click()
 const overflow=async()=>{
   const out=await p.evaluate(()=>({width:document.documentElement.scrollWidth,inner:innerWidth,route:location.pathname,els:[...document.querySelectorAll('main *:not(svg *)')].filter(el=>el.getBoundingClientRect().width>0&&el.getBoundingClientRect().right>innerWidth+1).slice(0,3).map(e=>e.tagName+'.'+e.className)}))
   if(out.width>out.inner||out.els.length)errors.push(out)
 }
 try{
  await go()
  if(!off&&!live){
   await snap('01-官网')
   await click('#demoPower')
   assert.equal(await p.textContent('[data-demo-state]'),'未连接')
   await click('.product [data-scenery="1"]');await click('#demoPower')
   assert.equal(await p.textContent('[data-measure]'),'58 ms')
   await click('.chapterLinks a[href="#getApp"]')
   await p.waitForFunction(()=>Math.abs(document.querySelector('#getApp').getBoundingClientRect().top-78)<2)
   assert.ok(await p.locator('#pageProgress').evaluate(el=>el.value>0))
   await click('#backTop');await p.waitForFunction(()=>scrollY===0)
   await p.emulateMedia({reducedMotion:'reduce'})
   await click('.chapterLinks a[href="#features"]')
   assert.ok(await p.locator('#features').evaluate(el=>Math.abs(el.getBoundingClientRect().top-78)<2))
   await p.emulateMedia({reducedMotion:'no-preference'})
   await go('preview');await snap('02-桌面预览')
   await click('[data-screen="1"]')
   await click('[data-choice="2"]');await click('[data-dark]');await p.waitForTimeout(2750);await snap('03-代理')
   await size(390,844);await snap('04-手机代理');await go();await snap('05-移动官网')
   await go('download');await click('[data-os=android]');await snap('06-手机版下载')
   await size(1360,955);await go('download');await click('[data-os=windows]');await snap('07-下载中心')
   await go('app');await snap('12-登录')
   // Linux runners have no recommended client. Select the platform under
   // test explicitly, including after navigation clears the URL fragment.
   await go('guide');await click('[data-os=windows]');await snap('14-指南')
   await click('[data-step-index="0"]')
   await go('guide');await click('[data-os=windows]')
   assert.equal(await p.locator('[data-check-count]:visible').innerText(),'1 / 5')
   await click('[data-os=android]')
   assert.equal(await p.locator('[data-check-count]:visible').innerText(),'0 / 5')
   await click('[data-device=android] a[href*="download"][href$="#android"]')
   await p.locator('.dcard.android:visible').waitFor()
   await p.goto(base+'download/#android-verify')
   await p.locator('.dcard.android:visible .package:visible details[open]').waitFor()
   await go('guide');await click('[data-os=windows]')
   await click('[data-reset-steps]')
   await click('[data-device=windows] a[href$="#import"]')
   await p.locator('#topic-import[open]').waitFor()
   await p.keyboard.press('/')
   assert.ok(await p.locator('#query').evaluate(el=>el===document.activeElement))
   await p.fill('#query','用量');await click('#allQuestions')
   assert.equal(await p.locator('details[open]').count(),0)
   await go('access');await snap('15-申请加入')
   await go();await p.locator('#features').scrollIntoViewIfNeeded();await snap('13-功能')
   await go('help');await click('summary');await snap('08-帮助')
   await go();await click('#theme');await snap('09-深色官网');await click('#theme')
  }
  let count=0
  for(const w of live?[1440,390]:off?[1280,360]:[1440,1080,930,825,768,720,540,414,390,360,320]){
   await size(w)
   for(const name of ['','download','preview','guide','help','privacy','access','terms','app']){
    await go(name)
    if(['guide','download'].includes(name))await click('[data-os=windows]')
    await overflow();count++
    if(name===''){
     await click('#expandDownload')
     await p.waitForTimeout(310)
     assert.ok(await p.evaluate(()=>{
       const menu=document.querySelector('#downloadMenu'),a=menu.getBoundingClientRect()
       return a.width>0&&a.left>=0&&a.right<=innerWidth&&a.bottom<document.querySelector('.toolstrip').getBoundingClientRect().top&&a.bottom<=document.querySelector('.quickInfo').getBoundingClientRect().top
     }),'download menu overlaps other content '+w)
     await p.keyboard.press('Escape')
     assert.ok(await p.locator('#downloadMenu').isHidden())
    }
    if(name==='preview'){
     const geometry=()=>p.evaluate(()=>['.desktop','.titlebar','.body','.work','.rail','.connection','.mode'].map(q=>{
       const el=document.querySelector(q),r=el.getBoundingClientRect(),base=document.querySelector('.desktop').getBoundingClientRect()
       return [getComputedStyle(el).display,...[r.x-base.x,r.y-base.y,r.width,r.height].map(Math.round)]
     }))
     await p.evaluate(()=>Promise.all(document.querySelector('.view:not([hidden])').getAnimations().map(a=>a.finished)))
     const before=await geometry()
     await click('[data-mode="2"]');await overflow()
     assert.equal(await p.textContent('[data-state]'),'直连中')
     assert.equal(await p.textContent('[data-delay]'),'')
     assert.deepEqual(await geometry(),before,'直连布局 '+w)
     if(!off&&!live&&[1440,390].includes(w))await snap('直连-'+w)
     await click('[data-mode="0"]');assert.deepEqual(await geometry(),before)
    }
    if(name==='preview')for(const i of [1,2,3,4]){
      await click(`[data-screen="${i}"]`);await overflow();count++
    }
    if(['guide','download'].includes(name)){await click('[data-os=android]');await overflow();count++}
   }
  }
  console.log(base,'views',count)
  await size(1440)
  await go('preview')
  await click('[data-power]')
  assert.equal(await p.textContent('[data-state]'),'已停止')
  await click('[data-power]');await click('[data-screen="1"]')
  await click('[data-choice="2"]');await click('[data-screen="0"]')
  assert.equal(await p.locator('.control strong').innerText(),'韩国 01')
  await click('[data-mode="2"]');assert.equal(await p.textContent('[data-state]'),'直连中')
  await click('[data-mode="0"]');await click('[data-screen="1"]')
  await click('[data-choice="0"]');await click('[data-test]');await p.waitForTimeout(730)
  await click('[data-screen="0"]');assert.equal(await p.locator('.control strong').innerText(),'韩国 01')
  await click('[data-viewmode=phone]');await click('[data-screen="4"]');await click('[data-pref=dark]')
  assert.equal(await p.locator('.appdark').count(),1)
  await go('download')
  for(const file of files){
   const [,os,cpu,type]=file.name.match(/(windows|android)-(amd64|arm64|armv7)(?:-(setup|portable))?/)
   await click(`[data-os=${os}]`);await click(`[data-cpu=${cpu}]`);if(type)await click(`[data-type=${type}]`)
   const pack=p.locator('.package:visible')
   assert.equal(await pack.locator('a[download]').getAttribute('href'),(off?'https://vpn.cnkd.fun':'')+'/files/flclash/0.9.7/'+file.name)
   assert.equal(await pack.locator('.downloadAction .text').getAttribute('href'),file.url)
   assert.equal(await pack.locator('code').textContent(),file.sha)
  }
  await click('.package summary')
  const cur=p.locator('.package:visible')
  await cur.locator('input').setInputFiles({name:'example.exe',mimeType:'application/octet-stream',buffer:Buffer.from('check')})
  assert.match(await cur.locator('output').innerText(),/大小不符/)
  if(!live){
   await cur.evaluate(el=>{el.dataset.bytes='3'})
   await cur.locator('input').setInputFiles({name:'test.exe',mimeType:'application/octet-stream',buffer:Buffer.from('abc')})
   await cur.locator('output.fail').waitFor()
   if(!off){
     const example=files.find(f=>f.name.includes('windows-amd64-setup'))
     await p.route('**/download/',async r=>{
      let html=fs.readFileSync(path.join(__dirname,'dist/download/index.html'),'utf8')
      html=html.replace(example.sha,'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad').replace('data-bytes="'+example.bytes+'"','data-bytes="3"')
      await r.fulfill({contentType:'text/html',headers:{'Content-Security-Policy':csp},body:html})
     })
     await go('download')
     await click('[data-os=windows]');await click('[data-cpu=amd64]');await click('[data-type=setup]')
     await click('.package summary')
     await cur.locator('input').setInputFiles({name:'test.exe',mimeType:'application/octet-stream',buffer:Buffer.from('abc')})
     await cur.locator('output.pass').waitFor()
   }
  }
  await go('help')
  await p.fill('#query','不存在的问题');await click('[data-clear]')
  await click('[data-cat=审批与订阅]');assert.equal(await p.locator('details:visible').count(),2)
  await size(375);await click('#burger');await click('#menu a:first-child');await p.waitForLoadState()
  assert.equal(await p.locator('body').getAttribute('data-page'),'home')
  assert.deepEqual(errors,[])
  console.log('PASS interaction, navigation and release links')
 }finally{if(errors.length)console.log(errors.slice(0,8));await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
