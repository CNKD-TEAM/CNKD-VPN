const {chromium}=require('playwright')
const {pathToFileURL}=require('node:url')
const path=require('node:path'),assert=require('node:assert/strict')
const base=path.resolve(__dirname,'../..')
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
 try{
  const errors=[],requests=[]
  const p=await browser.newPage()
  p.on('pageerror',e=>errors.push(e.message))
  await p.route(/^https?:/,r=>{requests.push(new URL(r.request().url()).origin);return r.abort()})
  for(const [name,selector] of [['青阳网络代理-运营后台演示','#work'],['青阳网络代理-会员演示','#signed'],['首次实测清单','#tasks select']]){
   await p.goto(pathToFileURL(path.join(base,'CNKD-'+name+'.html')).href)
   await p.locator(selector).first().waitFor({timeout:5000})
   if(name==='首次实测清单'){
    for(const [file,version] of [['Windows-x64.zip','完整解压'],['Android.apk','安装 Android APK']]){
     await p.locator('#zipFile').setInputFiles(path.join(base,'CNKD-Connect/build/CNKD-青阳网络代理-'+file))
     await p.locator('#zipState[data-result=good]').waitFor({timeout:7000})
     const result=await p.innerText('#zipState')
     assert(result.includes(version),result)
    }
    await p.locator('#zipFile').setInputFiles({name:'other.apk',mimeType:'application/octet-stream',buffer:Buffer.from('demo')})
    await p.locator('#zipState[data-result=bad]').waitFor()
   }
   for(const width of [1280,390,320]){
    await p.setViewportSize({width,height:840})
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,name+' '+width)
   }
   console.log('Verified',name)
  }
  assert.deepEqual(errors,[])
  assert.deepEqual(requests,[])
  console.log('PASS offline views and local file validation')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})

