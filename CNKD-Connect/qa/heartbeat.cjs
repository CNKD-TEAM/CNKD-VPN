const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../../CNKD-Web/dist')
;(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
 try{
  const p=await browser.newPage({viewport:{width:1400,height:880},reducedMotion:'reduce'})
  p.setDefaultTimeout(8500)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  let age=2,fail=false,requests=0
  await p.addInitScript(()=>{
   const now=Date.now
   window.shift=0
   Date.now=()=>now()+window.shift
  })
  await p.route('**/*',r=>{
   const url=new URL(r.request().url())
   assert.equal(url.origin,'https://example.test')
   if(url.pathname==='/api/connect/admin'){
    requests++
    if(fail)return r.fulfill({status:503,json:{error:'unavailable'}})
    const ts=1800000000+requests*6
    const nodes=['HK','KR','US'].map((region,i)=>({
     region,name:['香港 01','首尔 01','洛杉矶 01'][i],id:i+1,visible:1,version:1,status:'normal',auto:true,capacity:[200,50,200][i],rate:0,
     heartbeat:ts-(i===2?age:3),sampled:ts-2,upMbps:0,downMbps:0,health:'idle',clients:0,transmitting:0,readings:[{ts,capacity:200,rate:0}]
    }))
    return r.fulfill({json:{ts,nodes,plans:[],limit:10,operator:{remaining:3600,email:'demo@example.org'},users:[],applications:[],totals:{available:0,total:0,used:0},trend:Array.from({length:30},()=>({ts,paid:0,joined:0,cards:0}))}})
   }
   const f=path.join(root,url.pathname,url.pathname.endsWith('/')?'index.html':'')
   return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404})
  })
  const signal=()=>p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
  const badge=state=>p.locator('.loadCard:last-child[data-health="'+state+'"]').waitFor()
  await p.goto('https://example.test/admin/')
  await p.locator('.opsKpis').waitFor()
  await p.evaluate(()=>window.shift=36000)
  fail=true
  await p.click('[data-tab="8"]')
  await badge('待核验')
  await p.getByText('监测请求失败，正在重试').waitFor()
  assert.equal(await p.getByText('心跳中断',{exact:true}).count(),0)
  fail=false;age=20;await signal();await badge('宽松')
  assert.equal(await p.locator('.loadCard[data-health="宽松"]').count(),3)
  age=21;await signal();await badge('心跳中断')
  assert.equal(await p.locator('.loadCard[data-health="心跳中断"]').count(),1)
  assert(!/就绪|服务运行中|0%/.test(await p.locator('.loadCard:last-child').innerText()))
  age=1;await signal();await badge('宽松')
  await p.screenshot({path:path.join(__dirname,'ops-pulse.png')})
  await p.locator('[data-action="history"]').first().click()
  await p.evaluate(()=>window.shift+=30000)
  await p.click('[data-action="close"]')
  await p.waitForFunction(()=>document.querySelectorAll('.loadCard[data-health="宽松"]').length===3)
  const checks=await p.evaluate(()=>{
   const test={status:'normal',capacity:100,rate:30,auto:true,sampled:2000,heartbeat:2000}
   return [{health:'error'},{heartbeat:0},{status:'maintenance'},{status:'offline'},{auto:false,sampled:1100},{rate:99}].map(o=>loadState({...test,...o},2000)[1])
  })
  assert.deepEqual(checks,['启动异常','等待首报','维护中','已离线','数据已过期','高负载'])
  await p.setViewportSize({width:320,height:752})
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  await p.evaluate(()=>window.shift=305000)
  await p.locator('#opsResume').waitFor()
  assert.deepEqual(errors,[])
  console.log('PASS node monitor, stale tab, API failure, resume, 20/21s boundary, outage, recovery, no false green, 320px, five-minute lock')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
