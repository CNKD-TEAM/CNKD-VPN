const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict')
const tmp=process.argv[2],web=path.resolve(__dirname,'../../CNKD-Web/dist'),plan=JSON.parse(fs.readFileSync(path.join(tmp,'web.json')))
;(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true})
 try{
  for(const mode of ['web','desktop','mobile']){
   const mobile=mode==='mobile',native=mode!=='web'
   const ua=native?(mobile?'Android CNKD-Android/1':'CNKD-Desktop/1')+' CNKD-SessionUI/1 CNKD-NodeRTT/1 CNKD-Transfer/1 CNKD-Device/6 CNKD-Update/0.7.7 CNKD-TTFB/1':'Mozilla/5.0'
   const p=await browser.newPage({viewport:mobile?{width:360,height:810}:{width:1180,height:845},userAgent:ua})
   const errors=[],reports=[]
   let corrupt=false
   p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(12000)
   await p.addInitScript(({native,mobile})=>{
    localStorage.setItem('cnkd-choice-flow','1')
    if(!native)return
    const bridge=new EventTarget()
    if(mobile)window.CNKDAndroid=bridge;else window.chrome.webview=bridge
    const emit=m=>setTimeout(()=>mobile?dispatchEvent(new CustomEvent('qingyang',{detail:m})):bridge.dispatchEvent(new MessageEvent('message',{data:m})),20)
    bridge.postMessage=raw=>{
     const m=JSON.parse(raw),epoch=m.epoch
     if(m.action==='sync')emit({type:'ready',epoch,nodes:m.names})
     if(m.action==='start')emit({type:'running',epoch,policy:m.policy,name:'香港 01',port:mobile?-1:12300})
     if(m.action==='nodeTime'){
      emit({...m,stamp:m.stamp-1,type:'nodeTime',ms:1})
      emit({...m,type:'nodeTime',ms:[62,123,-1][m.index]})
     }
     if(['autoUpdate','updateState'].includes(m.action))emit({type:'transfer',auto:m.enabled??true,percent:-1,text:'测试'})
    }
   },{native,mobile})
   await p.route('**/*',async r=>{
    const req=r.request(),u=new URL(req.url()),a=u.pathname
    if(u.origin!=='https://example.test')return r.abort()
    if(a.startsWith('/assets/qy.')){
     assert(!req.headers().cookie)
     const data=fs.readFileSync(path.join(tmp,path.basename(a)));if(corrupt)data[0]^=1
     return r.fulfill({body:data,contentType:'application/octet-stream'})
    }
    if(a.startsWith('/api/connect/')){
     if(a.endsWith('transfer-report')){reports.push(req.postDataJSON());return r.fulfill({json:{}})}
     if(a.includes('/transfer/')){assert.equal(u.search,'?abi=arm64-v8a');return r.fulfill({json:plan})}
     const profile={auto:true,status:'active',ts:1800000000,revision:1,quota:50,daily:true,sampled:1800000000,upBytes:0,downBytes:0,upload:0,download:0,routes:['香港 01','韩国 01','洛杉矶 01'].map((name,i)=>({id:i+1,name})),nodes:[],breakdown:[]}
     return r.fulfill({json:a.endsWith('status')?{enabled:true,signedIn:true}:a.endsWith('open')?{node:1,nonce:'fixture'}:a.endsWith('meter')?profile:{name:'本地验收',account:'flow',profile}})
    }
    const file=path.join(web,a,a.endsWith('/')?'index.html':'')
    return fs.existsSync(file)?r.fulfill({path:file}):r.fulfill({status:404})
   })
   await p.goto('https://example.test/app/')
   if(native){
    await p.waitForSelector('.liveStatus.online');await p.click('#seeRoutes');await p.click('#nodeCheck')
    await p.waitForFunction(()=>document.querySelector('#nodeNote').textContent.includes('往返'))
    assert.deepEqual(await p.locator('.nodeTime').allTextContents(),['62 ms','123 ms','无响应'])
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await p.screenshot({path:path.join(__dirname,'rtt-'+mode+'.png')})
    await p.click(mobile?'[data-pane="2"]':'[data-pane="3"]');await p.click('#updateAuto')
    await p.waitForSelector('#updateAuto[aria-checked=false]')
   }else{
    await p.selectOption('#buildABI','arm64-v8a')
    const [d]=await Promise.all([p.waitForEvent('download'),p.click('[data-brand=android]')])
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(await d.path())).digest('hex'),plan.sha256)
    corrupt=true;await p.click('[data-brand=android]');await p.waitForSelector('#directBuild:visible')
    await p.waitForTimeout(200)
    assert.deepEqual(reports.map(r=>r.ok),[true,false])
   }
   assert.deepEqual(errors,[]);await p.close();console.log('PASS',mode,'delivery / RTT')
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
