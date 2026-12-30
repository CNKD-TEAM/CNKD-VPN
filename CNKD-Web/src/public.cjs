module.exports=({a,ic,osname,osicon,version})=>{
 const motif=icon=>`<div class="art" aria-hidden="true">
  <svg viewBox="0 0 360 190" fill="none"><defs>
    <linearGradient id="glaze" x1=".1" y1=".1" x2=".7" y2="1"><stop stop-color="#80e8ff"/><stop offset=".44" stop-color="#328bff"/><stop offset="1" stop-color="#1553e8"/></linearGradient>
    <linearGradient id="glint" x1=".25" y1="0" x2=".9" y2=".9"><stop stop-color="white" stop-opacity=".97"/><stop offset="1" stop-color="#94c9ff" stop-opacity=".5"/></linearGradient>
    <path id="tile" d="M100 83Q88 76 100 69L163 35Q180 25 197 35L260 69Q272 76 260 83L197 117Q180 127 163 117Z"/>
  </defs>
  <g stroke="#589ef5" stroke-opacity=".55" stroke-dasharray="3 5"><ellipse cx="180" cy="119" rx="148" ry="59"/><ellipse cx="180" cy="119" rx="121" ry="46"/></g>
  <circle cx="39" cy="101" r="4.5" fill="#26bfee"/><circle cx="311" cy="146" r="4" fill="#268dff"/>
  <g stroke="#fff" stroke-width="1.5"><use href="#tile" y="43" fill="url(#glint)"/><use href="#tile" y="31" fill="url(#glint)"/><use href="#tile" y="18" fill="#8cc9ff" fill-opacity=".52"/></g>
  <use href="#tile" y="6" fill="#1656cd"/><use href="#tile" fill="url(#glaze)" stroke="#bce7ff" stroke-width="1.8"/>
  <path d="M75 73V32M285 94V23M57 91V67" stroke="#52aaff" opacity=".42" stroke-dasharray="4 4"/>
  <path d="M70 31h10m-5-5v10m202 5h16m-8-8v16" stroke="#67b6ff" stroke-width="2.8" stroke-linecap="round"/>
  </svg>${ic(icon,52)}</div>`
 const icons={'DOWNLOAD CENTER':'Download','GET STARTED':'BookOpen','HELP CENTER':'MessagesSquare','REGISTRATION':'Ticket','PRIVACY & LICENSES':'ShieldCheck','USAGE':'NotebookText','404':'Compass'}
 const banner=(en,h,p)=>`<div class="intro pageBanner"><div><div class="eyebrow">${en}</div><h1>${h}</h1><p>${p}</p></div>${motif(icons[en])}</div>`
 const taskLink=(page,i,name,sub,hash='')=>a(page,`${ic(i,19)}<span><b>${name}</b><small>${sub}</small></span>${ic('ChevronRight',16)}`,'taskLink',hash)
 const helpRail=()=>`<aside class="taskAside"><h2>常用入口</h2>${taskLink('app','UserRound','会员中心','注册、兑换与配置')}${taskLink('download','Download','下载客户端','Windows 与 Android')}${taskLink('guide','BookOpen','使用指南','完成设备授权')}${taskLink('access','Ticket','注册审批','查看开通条件')}</aside>`
 const nextSteps=()=>`<aside class="taskAside"><h2>接下来</h2>${taskLink('guide','BookOpen','安装与首次使用','跟随设备指南完成配置')}${taskLink('app','Fingerprint','申请加入','登录后等待管理员审批')}${taskLink('help','CircleHelp','下载遇到问题','检查版本与文件校验','#install')}
 <div class="asideNote">${ic('ShieldCheck',20)}<p>FlClash v${version} 为上游原版。可在本页核对 SHA-256，文件只在本机读取。</p></div></aside>`
 const guideSteps=o=>[
  ['申请会员','使用本人 CNKD 一证通行登录，首次授权后自动提交申请。通过后请确认套餐已开通。',a('app',ic('Fingerprint',16)+'进入会员中心','text')],
  ['下载最新版青阳',o==='android'?'在网页概览下载 Android 通用 APK，支持 Android 10 及以上。':'在网页概览下载 Windows x64 ZIP，支持 Windows 10 和 11。请保留完整解压目录。',a('app',osicon(o)+'登录下载青阳','text','#'+o)],
  ['确认来源并安装',o==='android'?'仅安装会员中心提供的青阳内测包。如有异常风险提示，请暂停。':'当前为未签名便携版。完整解压后打开 CNKD 青阳网络代理.exe，需要 WebView2 与 .NET Framework 4.8。遇风险提示请停止操作。',a('download',ic('ShieldCheck',16)+'查看版本说明','text','#'+o)],
  ['配对并连接','打开青阳，使用系统浏览器输入本机显示的 8 位配对码并授权。在客户端核对所选线路，确认连接后等待约 5 至 10 秒。',a('help',ic('CircleHelp',16)+'处理设备在线限制','text','#import')],
  ['检查连接和退出',o==='android'?'默认绕过局域网和大陆。首次连接需确认系统 VPN 授权。可在客户端或通知栏断开。':'默认绕过局域网和大陆。Windows 0.7.2 起连接后自动设置系统代理，已有代理或 PAC 时保留原设置。可在设置中关闭。','']
 ]
 const walkthrough=o=>`<section class="guideLayout" data-device="${o}"><div class="instructions"><ol>${guideSteps(o).map(([h,p,link],j)=>`<li><button type="button" class="step" aria-pressed="false" data-step-index="${j}" aria-label="标记完成 ${h}"><span>${j+1}</span>${ic('Check',21)}</button><div><h3>${h}</h3><p>${p}</p>${link}</div></li>`).join('')}</ol></div>
 <aside class="taskAside"><div class="checklist"><div>${osicon(o)} ${osname(o)}<b data-check-count>0 / 5</b></div><progress value="0" max="5" aria-label="手动标记的步骤"></progress><p role="status" data-check-note>点按步骤序号标记完成。进度只保存在本浏览器。</p><button data-reset-steps class="text">${ic('RotateCcw',15)} 重置进度</button></div>${taskLink('access','Ticket','如何申请加入','注册与开通须知')}${taskLink('help','MessagesSquare','帮助中心','查找常见问题')}</aside></section>`
 const registration=()=>`<section class="homeJoin"><div class="frame joinPanel"><div><div class="eyebrow">CNKD ONEPASS</div><h2>申请加入青阳</h2><p>使用 CNKD 一证通行授权，管理员审批通过后即可在会员中心获取客户端。</p></div><div>${a('app',ic('Fingerprint',20)+'进入会员中心','btn blue')}${a('access','注册审批 '+ic('ArrowRight',16),'text')}</div></div></section>`
 return {banner,helpRail,nextSteps,walkthrough,registration}
}
