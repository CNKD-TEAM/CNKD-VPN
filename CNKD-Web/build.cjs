const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),icons=require('lucide')
const {spark,skyline,osicon,osname}=require('./src/illustrations.cjs')
const files=require('./src/releases.json')
const join=(...a)=>path.join(__dirname,...a),read=file=>fs.readFileSync(join('src',file),'utf8')
const write=(f,b)=>{fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,b)}
const upstream='https://github.com/concord-net/FlClash',version='0.9.7'
if(files.length!==7||new Set(files.map(f=>f.name)).size!==7||!files.every(f=>f.url===`${upstream}/releases/download/v${version}/${f.name}`&&/^FlClash-[a-z0-9.-]+$/.test(f.name)&&/^[0-9a-f]{64}$/.test(f.sha)&&Number.isInteger(f.bytes)))throw Error('Check release manifest')
const data = {ic,files,spark,skyline,osicon,osname,upstream,version}
function ic(key,s=18){
 if(!Array.isArray(icons[key]))throw Error('Missing icon '+key)
 return `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" width="${s}" height="${s}" stroke-width="1.85" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round">${icons[key].map(([el,attrs])=>`<${el} ${Object.entries(attrs).filter(([k])=>k!=='key').map(([k,v])=>`${k}="${v}"`).join(' ')}/>`).join('')}</svg>`
}
const docs={
  home:['首页','CNKD 青阳网络代理 提供 Windows 和 Android 品牌客户端下载、文件校验和安装帮助。可在线预览三地线路切换。'],
  download:['下载中心','选择 Windows 安装版、便携版或 Android APK，核对 FlClash 的来源和 SHA-256。'],
  preview:['体验客户端','在浏览器内预览 CNKD 青阳网络代理 客户端的线路选择、出站模式和连接面板。所有数据均为模拟。'],
  guide:['使用指南','按设备查看青阳安装、授权、连接与常见故障处理方法。'],
  help:['帮助中心','搜索有关客户端安装、平台支持、订阅与审批的常见问题。'],
  access:['注册审批','了解 CNKD 的注册审批流程和目前开放范围。'],
  admin:['运营后台','CNKD 青阳网络代理运营管理'],
  app:['账号中心','使用 CNKD 一证通行授权并同步个人配置。'],
  terms:['使用说明','CNKD 青阳网络代理 使用说明、内测试用与授权须知。'],
  privacy:['隐私与开源','本网站的数据处理说明、开源软件来源与许可证。'],
  '404':['找不到此页面','返回 CNKD 官网或访问下载中心。']
}
for(const offline of [false,true]){
 const out=join(offline?'offline':'dist'), published=new Set()
 const emit=(relative,body)=>{published.add(relative);write(path.join(out,relative),body)}
 const asset=(name,buf)=>{
   const hash=crypto.createHash('sha256').update(buf).digest('hex').slice(0,16)
   const file='assets/'+name.replace('.','.'+hash+'.')
   emit(file,buf);return file
 }
 const plates={}
 for(const region of ['hk','kr','us'])for(const phase of ['day','night']){
  const name=region+'-'+phase
  plates[name]=asset(name+'.webp',fs.readFileSync(join('src/media/'+name+'.webp')))
 }
 const wave=asset('coast.webp',fs.readFileSync(join('src/media/coast.webp')))
 const logo=asset('logo.png',fs.readFileSync(join('src/media/logo.png')))
 const favicon=asset('cnkd.png',fs.readFileSync(join('src/media/cnkd.png')))
 const css=asset('style.css',['app','site','responsive','connect','adaptive','ops','flags','polish','public','scenes','insights','refine','dashboard','console'].map(n=>read(n+'.css')).join('\n').replaceAll('coast.webp',path.basename(wave)))
 const shared="'use strict';\n"+['curve','site','network-ui','experience'].map(n=>read(n+'.js')).join('\n;')
 const script=asset('site.js',shared)
 const clientJS=asset('member.js',"'use strict';\n"+['insights','connection','profiles','account'].map(n=>read(n+'.js')).join('\n;'))
 const adminJS=asset('admin.js',"'use strict';\n"+read('ops.js'))
 emit('lucide.txt',read('LUCIDE-LICENSE.txt'))
 for(const [id,[title,summary]] of Object.entries(docs)){
  const extra=id==='app'?clientJS:id==='admin'?adminJS:null
  const root=!offline?'/':id==='home'||id==='404'?'./':'../'
  const url=k=>root+(k==='home'?'':k+'/')+(offline?'index.html':'')
  const a=(k,label,cls='',anchor='')=>`<a href="${url(k)+anchor}" class="${cls}" ${id===k?'aria-current="page"':''}>${label}</a>`
  const word=`<img width="380" height="104" class="logo" src="${root+logo}" alt="CNKD">`
  const brand=a('home',word,'brand')
  const scene=(city,poster=false)=>skyline(city,poster,key=>root+plates[key])
  const iconFor=name=>{
   const key=name.toLowerCase()
   const png=fs.readFileSync(join('src/media/services/'+key+'.png'))
   return root+asset('service-'+key+'.png',png)
  }
  const pages=require('./src/pages.cjs')({...data,word,a,root,offline,iconFor,skyline:scene})
  const nav=['home','download','preview','guide','help'].map(k=>a(k,docs[k][0])).join('')
  const full=id==='home'?'CNKD 青阳网络代理 · 客户端下载与使用指南':title+' · CNKD 青阳网络代理'
  const html=`<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${full}</title><meta name="description" content="${summary}"><meta name="theme-color" content="#f4f9ff">
<meta name="referrer" content="no-referrer"><meta property="og:title" content="${full}"><meta property="og:description" content="${summary}">
${id==='404'||id==='admin'?'<meta name="robots" content="noindex">':`<link rel="canonical" href="https://vpn.cnkd.fun/${id==='home'?'':id+'/'}">`}
${id==='app'&&!offline?'<link rel="manifest" href="/app/manifest.webmanifest"><meta name="robots" content="noindex">':''}
<link rel="icon" type="image/png" href="${root+favicon}"><link rel="stylesheet" href="${root+css}">
<script src="${root+script}" defer></script>${extra?'<script src="'+root+extra+'" defer></script>':''}</head><body data-page="${id}"${['admin','app'].includes(id)?'':' class="publicSite"'}>
<a class="skip" href="#main">跳至主要内容</a>
<header class="top"><div class="frame flex">${brand}<nav id="menu" aria-label="主导航">${nav}</nav>
<div class="tools flex"><button class="square" id="theme" title="切换外观" aria-label="切换深浅外观" aria-pressed="false">${ic('Moon',19)}${ic('Sun',19)}</button>
${a('app',ic('UserRound',16)+'一证通行','btn dark')}<button class="square" id="burger" aria-label="导航菜单" aria-expanded="false" aria-controls="menu">${ic('Menu',22)}${ic('X',22)}</button></div></div></header>
<main id="main">${pages[id]()}</main>
<footer><div class="frame"><div class="footmain"><div class="footerBrand">${brand}<strong>青阳网络代理</strong></div><nav aria-label="页脚导航">${a('download','客户端下载')}${a('guide','安装指南')}${a('help','常见问题')}${a('access','注册审批')}${a('terms','使用说明')}${a('privacy','隐私与开源')}</nav></div>
<div class="footlast"><span>© 2026 CNKD 青阳网络代理</span><span class="footerPlatforms">${osicon('windows')} Windows　${osicon('android')} Android</span></div></div></footer>
<div id="toast" hidden role="status"></div></body></html>`
  emit(id==='home'?'index.html':id==='404'?'404.html':id+'/index.html',html)
 }
 if(!offline){
   emit('app/manifest.webmanifest',JSON.stringify({name:'CNKD 青阳网络代理',short_name:'青阳网络代理',start_url:'/app/',scope:'/app/',display:'standalone',background_color:'#f5f8fe',theme_color:'#136df3',icons:[192,512].map(size=>({src:'/app/icon-'+size+'.png',sizes:size+'x'+size,type:'image/png'}))}))
   for(const size of [192,512])emit('app/icon-'+size+'.png',fs.readFileSync(join('src/media/icon-'+size+'.png')))
   emit('robots.txt','User-agent: *\nAllow: /\nSitemap: https://vpn.cnkd.fun/sitemap.xml\n')
   emit('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+Object.keys(docs).filter(k=>k!=='404'&&k!=='app'&&k!=='admin').map(k=>`<url><loc>https://vpn.cnkd.fun/${k==='home'?'':k+'/'}</loc></url>`).join('')+'</urlset>')
 }
 for(const f of fs.readdirSync(out,{recursive:true})){
   const disk=path.join(out,f),rel=f.replaceAll('\\','/')
   if(fs.statSync(disk).isFile()&&!published.has(rel)){
     if(/^assets\/(logo|cnkd|coast|style|site|admin|member|service-[a-z]+|(?:hk|kr|us)-(?:day|night))\.[a-f0-9]{16}\.(png|webp|css|js)$/.test(rel))fs.unlinkSync(disk)
     else throw Error('Unexpected file in output '+rel)
   }
 }
 console.log(path.basename(out),published.size,'files')
}
