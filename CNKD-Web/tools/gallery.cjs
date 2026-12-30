// Build a self-contained, offline comparison from the same plates, SVGs and palette as /app/.
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const scene=require('../src/harbour.cjs')
const src=path.join(__dirname,'..','src')
const output=path.join(__dirname,'..','screens','三地日夜景观')
const image=name=>'data:image/'+path.extname(name).slice(1)+';base64,'+fs.readFileSync(path.join(src,'media',name)).toString('base64')
const scenes=fs.readFileSync(path.join(src,'scenes.css'),'utf8').split(':where(.pCity')[0]
const places=[['HK','香港','维多利亚港','Hong Kong'],['KR','首尔','汉江','Seoul'],['US','美国','金门大桥','United States']]
const rows=places.map(([id,region,place,en])=>`<article>
<h2>${region}<small>${en}</small><span>${place}</span></h2>
${['day','night'].map(phase=>`<div class="${phase}"><div class="loginArt" role="img" aria-label="${place}${phase==='day'?'日景':'夜景'}">${scene(id,true,name=>image(name+'.webp'))}</div></div>`).join('')}
</article>`).join('')
const html=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<title>青阳网络代理 · 三地日夜景观</title><style>
${scenes}
*{box-sizing:border-box}body{margin:0;background:#f2f6fc;color:#102740;font-family:"Segoe UI","Microsoft YaHei",sans-serif}
main{max-width:1510px;margin:auto;padding:32px 3.3vw 24px}header,section,h2{display:flex;align-items:center}
header{gap:18px;padding-bottom:20px;border-bottom:1px solid #d4dfeb}header img{width:121px}
h1{font-size:21px;letter-spacing:.02em;margin:0;font-weight:650}header span{margin-left:auto;color:#527295;font-size:16px}
section{gap:21px;align-items:stretch}article{flex:1;min-width:0}
h2{gap:10px;font-size:21px;margin:24px 0 16px}small, h2 span{font-size:14px;font-weight:400;color:#4d6481}h2 span{margin-left:auto}
article>div{overflow:hidden;border-radius:18px;box-shadow:0 6px 13px #1c4c7c0b,0 0 0 1px #133b500c}
.day{background:linear-gradient(137deg,#e3f1ff,#a9d9ff)}.night{margin-top:15px;background:linear-gradient(137deg,#142339,#204480)}
article:nth-child(2) .night{background:linear-gradient(137deg,#1b2445,#473a80)}
article:nth-child(2) .day{background:linear-gradient(137deg,#eef1ff,#c7d1ff)}
article:nth-child(3) .night{background:linear-gradient(137deg,#122745,#2e4574)}
.skyline{width:100%;aspect-ratio:400/287}
footer{font-size:12px;line-height:1.85;margin-top:24px;color:#536c86}a{color:inherit;text-underline-offset:3px}
@media(prefers-reduced-motion:reduce){.skyline *{animation:none!important}}
@media(max-width:860px){section{display:block}article{max-width:580px;margin:auto}header span,small{display:none}header img{width:94px}h1{font-size:18px}}
</style></head><body><main><header><img src="${image('logo.png')}" alt="CNKD"><h1>青阳网络代理</h1><span>三地景观　/　日与夜</span></header>
<section>${rows}</section>
<footer>地区示意图，经过裁切、调色与插画合成。香港摄影由 Temppic 提供，属公有领域。首尔摄影来自 travel oriented（CC BY-SA 2.0）及 kallerna（CC BY-SA 4.0）。<br>
金门大桥摄影 © Frank Schulenburg / CC BY-SA 4.0。首尔与美国的摄影改编图层采用 <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> 许可。<a href="https://vpn.cnkd.fun/privacy/">查看原图出处和许可</a></footer>
</main></body></html>`
;(async()=>{
 fs.mkdirSync(path.dirname(output),{recursive:true})
 fs.writeFileSync(output+'.html',html)
 const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
 try{
  const p=await b.newPage({viewport:{width:1440,height:800},reducedMotion:'reduce'})
  await p.route('https://**/*',r=>r.abort())
  await p.goto(pathToFileURL(output+'.html').href)
  if(await p.locator('svg.skyline').count()!==6)throw Error('Incomplete gallery')
  await p.screenshot({path:output+'.png',fullPage:true})
  console.log('Saved',output)
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
