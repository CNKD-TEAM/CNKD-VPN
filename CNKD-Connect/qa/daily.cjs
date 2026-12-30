const {chromium}=require('playwright'),path=require('path'),fs=require('fs'),{spawn}=require('child_process'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../../CNKD-Web/dist')
const child=spawn(process.env.PYTHON_BIN||'python',['-B',path.join(__dirname,'local_fixture.py'),'--daily'],{stdio:['pipe','pipe','inherit'],windowsHide:true})
const replies=[]
require('node:readline').createInterface({input:child.stdout}).on('line',line=>replies.shift()(JSON.parse(line)))
async function call(route,params){
 return new Promise(resolve=>{replies.push(resolve);child.stdin.write(JSON.stringify({...params,route})+'\n')})
}
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true})
 const issues=[]
 try{
 const p=await browser.newPage({viewport:{width:1460,height:1000}})
 p.setDefaultTimeout(5300)
 p.on('pageerror',e=>{issues.push(e.message);console.error(e.message)})
 await p.route('**/*',async r=>{
  const u=new URL(r.request().url());assert.equal(u.hostname,'example.test')
  if(u.pathname==='/api/connect/status')return r.fulfill({json:{enabled:true,signedIn:true}})
  if(u.pathname.startsWith('/api/connect/')){
   const [status,body]=await call(u.pathname.split('/').at(-1),r.request().postDataJSON())
   return r.fulfill({status,json:body})
  }
  const f=path.join(root,u.pathname,u.pathname.endsWith('/')?'index.html':'')
  return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404})
 })
 const click=selector=>p.locator(selector).first().click()
 const wait=sel=>p.locator(sel).first().waitFor()
 const fill=(name,s)=>p.locator(`[name="${name}"]`).fill(s)
 const shot=async name=>{await p.waitForTimeout(280);await p.screenshot({path:path.join(__dirname,name+'.png')})}
 const save=async()=>{await click('#opForm [type=submit]');await p.locator('#opDialog').waitFor({state:'hidden'})}
 await p.goto('https://example.test/admin/')
 await wait('.opsKpis')
 await click('#opsActions [data-action=goto]');await click('[data-action=approve]')
 await p.getByText('通过并开通长期套餐',{exact:true}).waitFor()
 await shot('ops-approval-daily')
 await p.selectOption('[name=plan]','0');await p.getByText('仅通过注册',{exact:true}).waitFor()
 await p.selectOption('[name=plan]',{index:0});await save()
 await click('[data-tab="1"]');await p.fill('#opSearch','qiyue')
 await p.getByText('长期有效',{exact:true}).first().waitFor()
 await click('[data-tab="3"]');await p.getByText('仅管理员开通').waitFor()
 await shot('ops-daily')
 await click('[data-tab="1"]');await p.fill('#opSearch','jining');await click('[data-action=detail]')
 await click('[data-action=grant]')
 await p.getByText(/长期有效 · 全部节点/).waitFor()
 assert.equal(await p.inputValue('[name=price]'),'0')
 assert((await p.inputValue('[name=reference]')).startsWith('QY-'))
 await shot('ops-grant-daily')
 await save()
 await click('[data-tab="1"]');await p.fill('#opSearch','jining')
 await p.getByText('长期有效',{exact:true}).first().waitFor()
 await click('[data-action=detail]')
 assert.equal(await p.locator('[data-action=usage]').count(),0)
 await click('[data-action=close]')
 await click('[data-tab="8"]');assert.equal(await p.locator('[data-action=reading]').count(),0)
 await click('.loadCard [data-action=node]');await fill('capacity','23');await save()
 await p.goto('https://example.test/app/');await wait('#signed');assert(!await p.locator('#confirmConnect').isVisible())
 await click('[data-pane="4"]');await p.getByText('长期有效 · 每日 50 GB').waitFor()
 await click('[data-pane="5"]');await p.getByText('今日使用').waitFor()
 await p.getByText(/00:00 重置/).waitFor()
 assert.deepEqual(issues,[]);console.log('PASS daily operator grant, long-term entitlement, auto meter UI and node settings')
 }finally{child.stdin.end();await browser.close()}
})().catch(e=>{console.error(e);child.kill();process.exitCode=1})
