const {chromium}=require('playwright'),path=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict')
const url=name=>pathToFileURL(path.join(__dirname,'../..',name)).href
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true})
 const errors=[]
 try{
  const p=await browser.newPage({viewport:{width:1340,height:970}})
  p.setDefaultTimeout(8000)
  const error=v=>{console.error(v.slice(0,300));errors.push(v.slice(0,300))}
  p.on('pageerror',e=>error(e.message));p.on('console',m=>{if(m.type()==='error')error(m.text())})
  await p.route(/^https?:/,r=>{error('outbound '+r.request().url().slice(0,140));return r.abort()})
  const shot=async name=>{await p.waitForTimeout(410);await p.screenshot({path:path.join(__dirname,'preview-'+name+'.png')})}
  await p.goto(url('青阳客户端交互预览.html'))
  const f=p.frameLocator('iframe'),visible=sel=>f.locator(sel).first().waitFor(),click=sel=>f.locator(sel).first().click()
  const ready=async()=>{await visible('.liveStatus.online[aria-busy="false"]');await p.waitForTimeout(650)}
  await ready()
  await shot('desktop')
  await f.locator('#flowPlot').focus()
  await p.keyboard.press('ArrowLeft')
  await visible('#flowCursor')
  await p.keyboard.press('Escape')
  assert(await f.locator('#flowCursor').isHidden())
  await click('#quickRoutes [data-line="1"]')
  await visible('.routeArt[data-city="KR"]')
  await click('[data-policy-id="1"]')
  await visible('[data-policy-id="1"][aria-pressed=true]')
  await click('[data-pane="6"]')
  assert.equal(await f.locator('#testTitle').textContent(),'应用首包延迟')
  for(let i=0;i<3;i++){await click('#runAll');await visible('#runAll:enabled')}
  assert.equal(await f.locator('#testRatio').textContent(),'10 / 10')
  await shot('tests')
  await p.click('#appearance');await visible('html.night')
  await p.click('#phone');await ready()
  assert.equal(await f.locator('[data-pane]:visible').count(),4)
  await shot('mobile')
  await f.locator('#speedCard').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
  await f.locator('#speedCard').screenshot({path:path.join(__dirname,'flow-night.png')})
  await click('[data-pane="2"]');await visible('#remainingDays')
  await click('[data-pane="4"]');await visible('#usageStats')
  await p.selectOption('#mode','first');await visible('#confirmConnect');await click('#later')
  await click('#powerLive');await ready()
  await p.selectOption('#mode','upgrade');await visible('[data-step="restore"]');await visible('#resumeBanner');await ready()
  await shot('recovered')
  await p.selectOption('#mode','retry');await visible('#retryStatus');await shot('retry')
  await click('#retryStatus');await ready()
  await p.setViewportSize({width:360,height:740})
  assert(await f.locator('body').evaluate(b=>b.scrollWidth<=innerWidth))
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  for(const [file,selector] of [['会员','#signed'],['运营后台','.opsKpis']]){
   await p.goto(url('CNKD-青阳网络代理-'+file+'演示.html'))
   await p.waitForSelector(selector)
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),file+' width')
   if(file==='运营后台'){
    await p.setViewportSize({width:1400,height:960});await shot('admin')
    await p.click('[data-tab="7"]');await p.fill('#logSearch','不存在的操作')
    assert((await p.locator('#logRows tbody tr').count())<=1)
   }else await p.click('[data-pane="2"]')
  }
  assert.deepEqual(errors,[])
  console.log('PASS local review HTML, desktop / mobile, routes, policy, test grid, theme, onboarding, retry, version notice, member & admin, no external calls')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

