const {chromium}=require('playwright')
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict')
const base='https://example.test/', root=path.join(__dirname,'dist')
const cases=[
 ['Windows NT 10.0; Win64; x64','Windows','x86','64','windows-amd64','windows'],
 ['Windows NT 10.0; Win64; x64','Windows','arm','64','windows-arm64',''],
 ['Windows NT 10.0; Win32','Windows','x86','32','',''],
 ['Linux; Android 14; K','Android','arm','64','android-arm64','android'],
 ['Linux; Android 10; ARMv7','Android','arm','32','android-armv7','android'],
 ['Linux; Android 12; x86_64','Android','x86','64','android-amd64','android'],
 ['Linux; Android 9; ARM64','Android','','','android-arm64',''],
 ['iPhone; CPU iPhone OS 17_1','iOS','','','',''],
 ['Macintosh; Intel Mac OS X 10_15_7','macOS','','','',''],
 ['X11; Linux x86_64','Linux','','','',''],
 ['Unknown','Unknown','','','','']
]
;(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
 const errors=[]
 try {
  for(const [ua,platform,architecture,bitness,pkg,brand] of cases){
   const p=await b.newPage({userAgent:'Mozilla/5.0 ('+ua+')',viewport:{width:390,height:860}})
   p.setDefaultTimeout(5000)
   p.on('pageerror',e=>errors.push(e.message))
   await p.route('**/*',r=>{
    const u=new URL(r.request().url())
    assert.equal(u.origin+'/',base)
    if(u.pathname==='/api/connect/status')return r.fulfill({json:{enabled:true,signedIn:true}})
    if(u.pathname==='/api/connect/config')return r.fulfill({json:{name:'本机测试',account:'A1',profile:{status:'pending',revision:1}}})
    const file=path.join(root,u.pathname,u.pathname.endsWith('/')?'index.html':'')
    return fs.existsSync(file)?r.fulfill({path:file}):r.fulfill({status:404})
   })
   await p.addInitScript(({platform,architecture,bitness})=>{
    Object.defineProperty(navigator,'platform',{value:platform})
    Object.defineProperty(navigator,'userAgentData',{value:{platform,getHighEntropyValues:()=>new Promise(resolve=>{
     const done=()=>resolve({platform,architecture,bitness})
     if(location.search==='?defer')window.done=done
     else done()
    })}})
   },{platform,architecture,bitness})
   await p.goto(base)
   const link=await p.getAttribute('#primaryDownload','download')
   assert.equal(link,null)
   const main=await p.getAttribute('#primaryDownload','href')
   if(brand)assert.ok(main.endsWith('/app/#'+brand))
   else assert.ok(main.endsWith('/download/'))
   await p.goto(base+'download/')
   const selected=p.locator('.package:visible a[download]')
   if(pkg)assert.ok((await selected.getAttribute('download')).includes(pkg))
   else assert.equal(await selected.count(),0)
   const other=pkg.startsWith('windows')?'android':'windows'
   await p.click('[data-os='+other+']')
   assert.ok((await selected.getAttribute('download')).includes(other))
   await p.goto(base+'download/#android')
   assert.ok((await selected.getAttribute('download')).includes('android'))
   if(pkg==='windows-arm64'){
    await p.goto(base+'download/?defer')
    await p.click('.windows [data-cpu=amd64]')
    await p.click('[data-type=portable]')
    await p.evaluate(()=>window.done())
    assert.match(await selected.getAttribute('download'),/amd64-portable/)
   }
   await p.goto(base+'app/')
   await p.locator('#builds').waitFor()
   const first=p.locator('#builds a').first()
   if(brand){
    assert.equal(await first.getAttribute('data-brand'),brand)
    assert.equal(await p.locator('#builds a.recommended').count(),1)
   }else assert.equal(await p.locator('#builds a.recommended').count(),0)
   assert.ok(!await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth))
   await p.close()
  }
  assert.deepEqual(errors,[])
  console.log('PASS device choice, manual override, architecture, protected builds',cases.length,'profiles')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

