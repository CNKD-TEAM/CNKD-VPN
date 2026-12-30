const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright')
const web=path.resolve(__dirname,'../../CNKD-Web/dist')
const curve=require('../../CNKD-Web/src/curve.js')
const traffic=[[0,88],[6,42],[7,42],[12,36],[15,96],[22,6],[33,36],[36,34],[45,12],[57,96],[60,5]]
assert.equal(curve([]),'')
assert.equal(curve([[0,24]]),'M0 24')
assert.throws(()=>curve([[0,0],[0,30]]))
let tested=0
function verify(points){
 const result=curve(points).split('C')
 assert.equal(result.length,points.length)
 for(let i=1;i<result.length;i++){
  const [a,b]=points[i-1],[x,y]=points[i]
  const [x1,y1,x2,y2,xf,yf]=result[i].split(' ').map(Number)
  assert.equal(x,xf);assert.equal(y,yf);assert(x1>=a&&x2>=x1&&x>=x2)
  for(let j=0;j<=80;j++){
   const t=j/80,q=1-t,v=b*q**3+3*y1*q*q*t+3*y2*q*t*t+y*t**3
   assert(v>=Math.min(y,b)-.011&&v<=Math.max(y,b)+.011)
   tested++
  }
 }
}
verify(traffic)
for(let k=0;k<35;k++)verify(traffic.map(([x,y],i)=>[x,(y*i+k*37)%97]))
console.log('PASS interpolation, '+tested+' intermediate points in range')
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true})
 const errors=[]
 try{
  for(const [mobile,reduce,legacy] of [[false,false,false],[true,false,false],[true,true,false],[false,false,true]]){
   const ua=(mobile?'Android CNKD-Android/1':'CNKD-Desktop/1 CNKD-SystemProxy/1 CNKD-AutoProxy/1')+' CNKD-Device/6 CNKD-Routing/1 CNKD-Probes/10 '+(legacy?'CNKD-Update/0.7.3':'CNKD-Update/0.7.4 CNKD-TTFB/1')
   const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1150,height:888},deviceScaleFactor:1.5,reducedMotion:reduce?'reduce':'no-preference',userAgent:ua})
   p.setDefaultTimeout(6000)
   p.on('pageerror',e=>errors.push(e.message))
   await p.addInitScript(({mobile})=>{
    const bridge=new EventTarget()
    if(mobile)window.CNKDAndroid=bridge
    else window.chrome.webview=bridge
    const sec=1800000000
    const data={auto:true,status:'active',ts:sec,revision:1,quota:50,daily:true,sampled:sec,upBytes:0,downBytes:0,upload:0,download:0,routes:[{name:'香港 01',id:1}],nodes:[],breakdown:[]}
    const native=(m)=>setTimeout(()=>mobile?dispatchEvent(new CustomEvent('qingyang',{detail:m})):bridge.dispatchEvent(new MessageEvent('message',{data:m})),20)
    bridge.postMessage=raw=>{
     const m=JSON.parse(raw),epoch=m.epoch
     if(m.action==='sync')native({type:'ready',epoch,nodes:m.names})
     if(m.action==='start')native({type:'running',epoch,policy:m.policy,name:'香港 01',port:mobile?-1:12001})
     if(m.action==='latency'){
      if(m.metric)native({...m,type:'latency',metric:'total',ms:600})
      native({...m,type:'latency',ms:172})
     }
    }
    localStorage.setItem('cnkd-choice-flow','1')
    window.fetch=async route=>{
     const a=route.split('/').at(-1)
     if(window.drop&&a==='meter')throw Error('fixture')
     return {ok:true,json:async()=>a==='status'?{enabled:true,signedIn:true}:a==='meter'?{...data}:a==='open'?{node:1,nonce:'fixture'}:{name:'本地预览',account:'flow',profile:{...data}}}
    }
    window.addSample=async (d,u,dt=6)=>{
     data.ts+=dt;data.sampled=data.ts
     data.downBytes+=d*1e6*dt;data.upBytes+=u*1e6*dt
     data.upload=Math.floor(data.upBytes/1e6);data.download=Math.floor(data.downBytes/1e6)
     document.dispatchEvent(new Event('visibilitychange'))
     await Promise.resolve();await Promise.resolve();await Promise.resolve()
    }
   },{mobile})
   await p.route('**/*',r=>{
    const u=new URL(r.request().url())
    assert.equal(u.origin,'https://example.test')
    const f=path.join(web,u.pathname,u.pathname.endsWith('/')?'index.html':'')
    return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404})
   })
   await p.goto('https://example.test/app/')
   await p.waitForSelector('.liveStatus.online')
   assert(await p.isVisible('#flowEmpty'))
   assert(await p.evaluate(()=>[...document.querySelectorAll('.rateLabel svg')].length===2&&[...document.querySelectorAll('.rateLabel svg')].every(el=>el.clientWidth===17&&el.clientHeight===17)&&document.querySelector('#flowPlot').clientHeight<185))
   await p.evaluate(async()=>{for(const d of [2.3,5.4,4.3,2.1,3.6,5.1,5.5,2.8,2.6,4.4,6.6,5.7,3.2,4.5])await window.addSample(d,.43+d*.16)})
   assert.equal(await p.evaluate(()=>!!document.querySelector('#flowTraces').getAnimations().length),!reduce)
   await p.waitForSelector('#dotDown:visible')
   await p.locator('#dotDown').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)))
   assert.match(await p.getAttribute('#curveDown','d'),/^M0 .+C.*640 /)
   assert.equal(await p.innerText('#rateDown'),'4.5 MB/s')
   assert.equal(await p.innerText('#rateUp'),'1.15 MB/s')
   if(!legacy&&!reduce){
    const card=p.locator('#speedCard')
    await card.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    await card.screenshot({path:path.join(__dirname,mobile?'flow-mobile.png':'flow-desktop.png')})
   }
   await p.locator('#speedCard').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
   await p.focus('#flowPlot');await p.keyboard.press('Home')
   assert.equal(await p.innerText('#flowCursor time'),await p.innerText('#flowStart'))
   await p.keyboard.press('ArrowRight')
   if(mobile&&!reduce)await p.locator('#speedCard').screenshot({path:path.join(__dirname,'flow-readout.png')})
   await p.keyboard.press('Escape')
   assert(!await p.isVisible('#flowCursor'))
   await p.click('[data-range="300"]')
   assert.equal((await p.getAttribute('#curveDown','d')).split('C').length,14)
   await p.evaluate(async()=>{window.drop=true;await window.addSample(1,1)})
   assert.equal(await p.textContent('#rateDown'),'—')
   assert(!await p.isVisible('#dotUp'))
   await p.evaluate(async()=>{window.drop=false;await window.addSample(1,1,24)})
   assert(await p.isVisible('#flowEmpty'))
   assert.equal(await p.getAttribute('#curveDown','d'),'')
   await p.evaluate(async()=>{await window.addSample(0,0);await window.addSample(0,0)})
   assert.equal(await p.textContent('#rateDown'),'0 B/s')
   assert(!/NaN|undefined|Infinity/.test(await p.getAttribute('#curveDown','d')))
   await p.click(mobile?'#openTests':'[data-pane="6"]')
   assert.equal(await p.innerText('#testTitle'),legacy?'应用延迟':'应用首包延迟')
   await p.click('[data-probe="8"]')
   await p.waitForFunction(()=>document.querySelector('#probeValue8').textContent==='172 ms')
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
   console.log('PASS',mobile?'mobile':'desktop',reduce?'reduced motion':legacy?'legacy measurement':'TTFB','window, stale data, sampling gap, keyboard, metric isolation')
   await p.close()
  }
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

