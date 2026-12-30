module.exports=ctx=>{
 const {ic,files,spark,skyline,osicon,osname,word,a,root,upstream,version}=ctx
 const {panel,phone}=require('./client.cjs')(ctx)
 const ext=(url,v)=>`<a class="text" href="${url}" rel="noreferrer noopener" target="_blank">${v} ${ic('ArrowUpRight',15)}</a>`
 const source=ext(`${upstream}/tree/v${version}`,'对应源码'),license=ext(`${upstream}/blob/v${version}/LICENSE`,'GPL-3.0 许可证'),release=ext(`${upstream}/releases/tag/v${version}`,'发布记录')
 const mirror=(ctx.offline?'https://vpn.cnkd.fun':'')+'/files/flclash/'+version+'/'
 const localSrc='<a class="text" href="'+mirror+'FlClash-'+version+'-source.tar.gz">完整源码包</a>'
 const checks='<a class="text" href="'+mirror+'SHA256SUMS.txt">SHA-256 清单</a>'
 const gpl='<a class="text" href="'+mirror+'LICENSE.txt">GPL-3.0</a>'
 const eyebrow=v=>`<div class="eyebrow">${v}</div>`
 const {banner:intro,helpRail,nextSteps,walkthrough,registration}=require('./public.cjs')(ctx)
 const oses=['windows','android']
 const cards=()=>`<div class="downloads">${oses.map((o,i)=>a('app',`<span class="mark">${osicon(o)}</span><span><strong>${osname(o)}</strong><small>${i?'Android 10+　·　通用 APK':'Windows 10+　·　x64 ZIP'}</small></span><span class="round">${ic('ArrowUpRight',21)}</span>`,'platform '+o,'#'+o)).join('')}</div>`
 const faq=[
 ['下载与安装','应当下载哪个客户端？','请在会员中心下载最新版青阳。旧版 0.6.0 需要先手动升级一次，之后每次启动会检查更新，也可在设置中主动检查。0.7.5 起可暂停并续传更新，安装前会请你确认。Android 手机不确定架构时请选择通用包。FlClash 是单独提供的开源软件，不能使用青阳线路。'],
 ['审批与订阅','未通过审批能下载客户端吗？','FlClash 原版可直接下载。青阳品牌客户端仅对通过审批的会员开放。使用青阳线路还需要已开通的套餐。'],
 ['下载与安装','iPhone 可以使用吗？','当前只提供 Windows 和 Android 版本。iPhone 和 iPad 无法安装这里的 EXE、ZIP 或 APK 文件。'],
 ['下载与安装','打开下载链接后没有响应怎么办？','请先检查网络、存储空间与浏览器的下载列表。品牌客户端请重新登录后下载。不要安装来源不明的转存包。'],
 ['下载与安装','SHA-256 校验不一致怎么办？','先确认系统、架构、版本与文件类型完全相同。若仍不一致，请删除文件并从对应官方渠道重新下载。不要运行校验失败或系统提示有风险的文件。'],
 ['连接与配置','网页显示已连接，设备也连接了吗？','网页预览只用于了解界面。它不会连接线路，也不会读取或修改本机网络设置。实际状态请在已安装的客户端中查看。'],
 ['连接与配置','为什么安装后看不到可选线路？','请确认已安装最新版青阳，且登录账号已通过审批并开通套餐。线路由客户端同步。'],
 ['审批与订阅','可以把配置分享给其他人吗？','青阳不提供订阅导出。每次连接会验证设备并签发临时凭据。请勿出借账号或转发配对码，发现陌生设备请立即联系管理员。'],
 ['连接与配置','更新青阳后需要重新配对吗？','请在原设备、原系统用户下直接更新。正常升级会保留有效登录，期限仍从一证通行授权时算起。暂时离线时，恢复网络后请重试。主动退出、到期、撤权、清除应用数据或更换设备后需要重新授权。'],
 ['连接与配置','断开后网络仍异常怎么办？','先在客户端停止连接并正常退出，检查系统代理或 VPN 设置是否恢复到原有状态。若设备由组织管理，请联系管理员确认网络策略。']]
 faq.push(
 ['账号与用量','一证通行登录成功后，为什么还不能使用？','一证通行授权后自动提交申请。管理员通过前，账号中心只显示申请进度和账号信息。待开通时可使用兑换码或联系管理员，等待配置时需由管理员开通线路授权。'],
 ['账号与用量','兑换码可以用来注册吗？','兑换码只用于已通过审批的会员开通套餐。登录后到「套餐」页兑换，请勿公开分享。'],
 ['连接与配置','提示在线设备已满怎么办？','最多同时连接两台设备，请先在其中一台断开。异常掉线后约 100 秒释放名额。可在「账号」查看设备和线路。'],
 ['账号与用量','用量和节点负载是实时的吗？','青阳自动线路约每 5 秒按会员汇总上传和下载，1000 MB 为 1 GB。用量可按日、按线路查看。长期套餐按节点分批预留额度，重连或节点重启可能有少量未用余额无法转移。普通套餐耗尽到停用可能存在采样延迟。节点心跳超过 20 秒显示中断，手动节点 15 分钟后标记过期。'],
 ['账号与用量','续费后如何计算剩余天数和额度？','长期全节点套餐每天北京时间 00:00 重置 50 GB，所有节点共用，不叠加兑换。普通套餐有效期内续费，剩余天数与套餐额度累加，已用流量保留。到期后重新开通，从新的有效期和额度开始。'],
 ['连接与配置','退出会员中心会断开连接吗？','退出网页不会断开其他设备。在青阳客户端点断开或退出账号会结束该设备授权。'])
 const topic=['install','registration','ios','download','hash','preview','routes','links','exit','login','code','import','usage','renew','logout']
 const rows=(items,names=false)=>items.map(([tag,q,answer],i)=>`<details ${names?'id="topic-'+topic[i]+'"':''} data-category="${tag}"><summary>${names?`<span>${tag}</span>`:''}<b>${q}</b>${ic('Plus',19)}</summary><p>${answer}</p></details>`).join('')
 const {hero,strip,featured}=require('./product.cjs')({...ctx,mirror})
 const home=()=>hero()+strip()+featured()+`<section class="soft" id="getApp"><div class="frame section"><div class="sectionheading"><div>${eyebrow('INSTALLATION')}<h2>下载安装</h2></div>${a('guide','查看安装指南 '+ic('ArrowRight',17),'text')}</div>
 ${cards()}<div class="note">${ic('ShieldCheck',17)}审批通过后登录会员中心下载青阳。连接时自动验证设备，不提供可转发的订阅链接。</div></div></section>
 <section class="frame section split" id="questions"><div>${eyebrow('SUPPORT')}<h2>常见问题</h2>${a('help','查看全部问题 '+ic('ArrowRight',16),'text')}</div><div class="faq">${rows([faq[0],faq[1],faq[9],faq[11]])}</div></section>`+registration()
 const osTabs=()=>`<nav class="osTabs" aria-label="设备类型">${oses.map(o=>`<a class="${o}" href="#${o}" data-os="${o}">${osicon(o)} ${osname(o)}</a>`).join('')}</nav>`
 const downloads=()=>`<div class="frame section narrow catalog">${intro('DOWNLOAD CENTER','下载客户端','请在会员中心「概览」下载青阳。下方 FlClash 原版只供其他网络服务使用，无法导入青阳线路。')}
 <div class="footguide"><span>${ic('MonitorSmartphone',19)} 青阳 · Windows x64 与 Android 10+</span>${a('app','登录下载青阳 '+ic('ArrowRight',16),'text')}</div>
 <p role="status" id="deviceHint"></p><div class="catalogGrid"><div><div class="chooserHead">${osTabs()}<span>FlClash 原版</span></div><div class="dlwrap">${oses.map((o,i)=>`<section class="dcard ${o}" data-device="${o}"><div class="dtitle"><span class="mark">${osicon(o)}</span><div><h2>FlClash <small>v${version}</small></h2><p>${i?'Android　·　大多数手机选 ARM64':'Windows 10 及以上　·　多数电脑选 x64'}</p></div></div>
 <div class="pickers"><div><b>处理器架构</b><div class="tabs">${(i?['arm64','armv7','amd64']:['amd64','arm64']).map((c,j)=>`<button aria-pressed="${!j}" data-cpu="${c}">${c==='amd64'?'x64':c==='armv7'?'ARMv7':'ARM64'}</button>`).join('')}</div></div>${i?'':`<div><b>文件类型</b><div class="tabs"><button data-type="setup" aria-pressed="true">安装版 EXE</button><button data-type="portable" aria-pressed="false">便携版 ZIP</button></div></div>`}</div>
 <div class="buildHint">${ic('Info',16)}<span role="status" data-build-hint></span></div>
 ${files.filter(f=>f.name.includes(o)).map(f=>{
  const [,cpu,kind]=f.name.match(/-(amd64|arm64|armv7)(?:-(portable|setup))?\./)
  return `<div class="package" data-arch="${cpu}" data-kind="${kind||'apk'}" data-bytes="${f.bytes}"><div class="pkg"><div><span class="artifactName">${ic(kind==='portable'?'FileArchive':i?'Smartphone':'MonitorDown',17)} ${kind==='portable'?'便携版':i?'Android 应用':'安装版'} · ${cpu==='amd64'?'x64':cpu==='arm64'?'ARM64':'ARMv7'}</span><strong>${f.name}</strong><p>${(f.bytes/1048576).toFixed(1)} MiB　·　官方仓库镜像</p></div>
  <div class="downloadAction"><a class="btn blue" download="${f.name}" rel="noreferrer" href="${mirror+f.name}">${ic('Download',18)}下载 ${f.name.split('.').pop().toUpperCase()}</a>${ext(f.url,'GitHub 备用')}</div></div>
  <details class="verify"><summary>${ic('ShieldCheck')} SHA-256 校验与文件检查 ${ic('ChevronDown',16)}</summary>
  <div class="hash"><code>${f.sha}</code><button class="square" title="复制 SHA-256" aria-label="复制 SHA-256" data-copy>${ic('Copy',17)}</button></div>
  <p>选择下载后的文件，在此设备上比对大小和 SHA-256。文件不会上传。</p>
  <div class="filecheck"><label class="btn outline">${ic('FileCheck2',17)}选择本地文件<input type="file" accept=".${f.name.split('.').pop()}"></label><output aria-live="polite"></output></div>
  </details></div>`
 }).join('')}
 <div class="dlfoot">${a('guide','查看 '+osname(o)+' 安装指南 '+ic('ArrowRight',16),'text','#'+o)}<div>${localSrc}${gpl}${checks}${release}</div></div></section>`).join('')}</div>
 <div class="note">${ic('Info',17)}本站提供 Windows 和 Android 版，暂不支持 iPhone 与 iPad。</div></div>${nextSteps()}</div></div>`
 const guide=()=>`<div class="frame section narrow catalog">${intro('GET STARTED','使用指南','下载青阳客户端，完成设备授权并连接。')}<p role="status" id="deviceHint"></p>${osTabs()}${oses.map(walkthrough).join('')}</div>`
 const help=()=>`<div class="frame section narrow catalog">${intro('HELP CENTER','帮助中心','查找安装、会员开通、设备授权和用量相关问题。')}<div class="helpLayout"><div><label class="search">${ic('Search',22)}<input type="search" id="query" aria-label="搜索问题" placeholder="输入关键词，例如「兑换码」或「导入」"><kbd>/</kbd></label>
 <div class="categories">${['全部','下载与安装','连接与配置','审批与订阅','账号与用量'].map((v,i)=>`<button aria-pressed="${!i}" data-cat="${v}">${v}</button>`).join('')}</div><div class="results"><small id="resultCount" role="status"></small><button type="button" class="text" id="allQuestions" aria-expanded="false">全部展开</button></div>
 <div class="faq list">${rows(faq,true)}<div class="empty" hidden>${ic('SearchX',28)}<h3>没有匹配的问题</h3><button class="text" data-clear>清除搜索并显示全部</button></div></div></div>${helpRail()}</div></div>`
 const preview=()=>`<div class="frame stage"><div class="pretitle"><div><h1>体验 CNKD 青阳网络代理</h1><p>交互预览使用模拟数据，不会更改设备网络。</p></div><div class="tabs"><button data-viewmode="pc" aria-pressed="true">${ic('Monitor')}桌面</button><button data-viewmode="phone" aria-pressed="false">${ic('Smartphone')}手机</button></div></div>
 <div class="sim">${panel(false)}</div><div class="footguide"><span>${ic('MousePointerClick')}打开「代理」选择线路，再回到概览查看变化。</span>${a('app','获取青阳客户端 '+ic('ArrowRight',15),'text')}</div></div>`
 const sheet=(en,title,p,items,cta)=>`<div class="frame section narrow sheet">${intro(en,title,p)}${items.map(([icon,h,desc])=>`<article><div>${ic(icon,23)}</div><div><h3>${h}</h3><p>${desc}</p></div></article>`).join('')}<div class="cta">${cta}</div></div>`
 const access=()=>sheet('REGISTRATION','申请加入青阳','仅支持 CNKD 一证通行。首次授权后自动提交注册申请，由管理员逐一审批。',[
 ['Download','先下载或体验','无需登录即可下载 FlClash，或在浏览器中预览 CNKD 青阳网络代理。下载的客户端不包含订阅。'],
 ['Fingerprint','授权并等待审批','进入会员中心，核对域名 vpn.cnkd.fun。使用本人 CNKD 账号授权用户名和已验证邮箱后，可在概览查看审批结果，不需要重复提交。'],
 ['UserRoundCheck','通过后下载与连接','在概览下载推荐的青阳客户端，用同一账号登录。若显示「待开通」，可兑换套餐或联系管理员。本站不接受在线支付。'],
 ['ShieldCheck','保护个人信息','请核对域名 vpn.cnkd.fun。请勿向陌生人提供配对码、验证码或转账信息。']],a('app','进入账号中心','btn blue')+a('guide','查看使用指南 '+ic('ArrowRight',16),'text'))
 const privacy=()=>sheet('PRIVACY & LICENSES','隐私与开源','适用于 vpn.cnkd.fun 官网、账号中心及 CNKD 青阳网络代理 Windows 和 Android 内测版。',[
 ['Globe','网站访问','访问时服务器需要处理网络地址和请求信息。本站关闭了公开站点的 Nginx 访问日志，发生错误时可能保留必要的诊断记录。网站不接入第三方统计。'],
 ['Fingerprint','一证通行与会员配置','账号功能使用 CNKD 托管授权，申请基础资料（含用户名和显示名）、账号状态、邮箱地址原文与邮箱验证状态，用于注册审批、会员识别及服务支持。授权后使用经过散列的身份标识匹配申请和会员配置，青阳在服务端加密保存本次授权的访问和刷新令牌，使用独立密钥保护。浏览器或客户端用安全 Cookie 保持登录，服务端只保存登录标识的摘要。从授权成功起最多 15 天，续期不会顺延。主站未授予刷新能力时，以本次访问令牌期限为准。退出、停用设备或撤权可提前结束登录，届时需要重新授权。后台管理权限须在一小时内重新核验。提交申请时加密保存用户名、显示名和邮箱原文，记录申请及审批时间。设备连接凭据加密保存，连接结束后撤销。为支持本人确认和管理员授权，登录后会保留散列身份与最近核验时间。'],
 ['KeyRound','资料使用与留存','未通过的申请保留在审批记录中，供管理员复审。后台列表隐藏部分邮箱地址，授权管理员查看原文会记录操作。服务端另存套餐、核款摘要、兑换、累计上传和下载读数、录入时间及操作记录，用于履约和对账。会员只能查看本人的用量明细。青阳自动线路按随机线路标识、时间段和上下行字节数计量，节点不记录访问内容和目标地址日志。服务器留存按日汇总约 93 天、节点速率约 7 天，另保存当前周期累计值。青阳线路在中国香港、韩国和美国处理流量。连接前请确认所选地区。区域图标来自 flag-icons（MIT）。可联系管理员申请取消资格或删除会员数据。'],
 ['Monitor','浏览器内的操作','本站在浏览器本地保存外观、动效、使用指南勾选进度和同步后连接偏好。搜索、预览操作、下载版本推荐和文件校验在本地完成。预览不访问设备的代理设置，不接收真实订阅。'],
 ['MonitorSmartphone','设备授权与配置','品牌内测版通过系统浏览器和 5 分钟内有效的配对码登录。Windows 使用 Mihomo，仅监听本机。Windows 0.7.2 起默认在连接成功后自动设置系统代理，断开或退出时尝试恢复。已有代理或 PAC 脚本时保留原设置。可以在连接时取消勾选，或在设置中关闭自动代理。Android 使用系统 VPN 授权和内置 Xray 核心，处理除青阳本身外的设备 IPv4 流量，DNS 通过线路向 1.1.1.1 和 8.8.8.8 查询。客户端在操作系统密钥库内生成设备密钥。服务保留设备公钥指纹、平台、首次和最近核验时间、停用状态。连接期间临时加密保存出口 IPv4 地址并下发给所选节点，用于限制凭据转用。授权结束后清理在线记录。管理员可查看设备标识、在线状态与所用线路。'],
 ['Split','分流与本机偏好','新设备默认绕过局域网和大陆，已保存的模式按设备和账号沿用。全局仅覆盖进入青阳的流量。两种绕过模式会让局域网 IPv4 地址直连，其中一种也会让大陆 IPv4 网段直连。Windows 在分流时可能使用本机 DNS，大陆分流也适用于 .cn 域名。直连时目标服务可见本机网络出口。应用图标来自各服务官方网站，仅用于标识检测目标，商标归各自权利人所有。图标随页面提供，不会触发检测。网段来自 APNIC 公布的分配记录，仅供近似判断，不能保证实际位置。'],
 ['Download','客户端下载与更新','0.7.5 起，Windows 默认自动下载，Android 默认仅在非计费 Wi-Fi 下自动下载。可在设置中关闭。下载完成后由你确认安装。加速下载使用加密分块，客户端核对文件后回报平台、版本、下载渠道、结果、耗时和传输字节数，用于汇总更新质量。一次性回报凭据有效期一小时。'],
 ['Gauge','应用延迟检测','在「配置」内测试节点延迟时，设备向青阳节点发送 ICMP 回显请求，结果只在本机显示。使用「测速」时，客户端按当前模式请求所选服务的固定 HTTPS 地址，全部检测会访问 Google、YouTube、GitHub、Discord、Telegram、Spotify、Netflix 和 Cloudflare。0.7.3 起还可检测 ChatGPT（chatgpt.com）和 WorkBuddy 国际版（www.workbuddy.ai）的公开 robots.txt 文件。支持首包检测的版本从开始连接计时，收到 HTTPS 响应首字节时记录耗时，无需下载完整正文。旧版仍显示原有响应时间。检测不发送聊天记录、提示词或应用账号信息。服务方会看到相应的网络出口。测试会产生少量流量，经过青阳线路的部分计入用量。结果仅在当前界面内存中保存，断开或换线后清空。'],
 ['ExternalLink','开放源代码','FlClash 是独立开源项目。本站镜像分发未经修改的上游安装包，源码包含版本锁定的 Concord 与 Prism UI 子模块。访问 GitHub 备用下载和项目链接时，适用第三方服务的隐私政策。<br>'+localSrc+'　'+checks+'　'+gpl+'<br>'+release+'　'+source+'　'+license],
 ['Camera','城市景观与摄影署名',`景观为地区示意，不代表服务器所在城市或实拍机房。日夜图层经过裁切、蒙版、调色与合成，叠加了插画及动态光影。照片来源为 Wikimedia Commons。<br>
 香港 · <a class="text" href="https://commons.wikimedia.org/wiki/File:Hong_Kong_at_night.jpg">Hong Kong at night</a>，Temppic（英语维基百科），公有领域。<br>
 首尔 · <a class="text" href="https://commons.wikimedia.org/wiki/File:Seoul_at_night_(cropped).jpg">Seoul at night (cropped)</a>，travel oriented，<a class="text" href="https://creativecommons.org/licenses/by-sa/2.0/">CC BY-SA 2.0</a>。<a class="text" href="https://commons.wikimedia.org/wiki/File:Lotte_World_day_view_2.jpg">Lotte World day view 2</a>，kallerna，<a class="text" href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>。<br>
 美国 · <a class="text" href="https://commons.wikimedia.org/wiki/File:Golden_Gate_Bridge_as_seen_from_Battery_East.jpg">Golden Gate Bridge as seen from Battery East</a>，© Frank Schulenburg / <a class="text" href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>。<br>
 首尔和美国的摄影改编图层以 <a class="text" href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> 许可发布。此许可仅适用于对应景观图层。`],
 ['Palette','图标与品牌',`部分图标来自 Lucide。<a class="text" href="${root}lucide.txt">查看图标许可证</a>。CNKD 青阳网络代理 界面为品牌交互预览。`]],a('home','返回首页 '+ic('ArrowRight',16),'text'))
 const app=()=>require('./account.cjs')(ctx)
 const terms=()=>sheet('USAGE','应用使用说明','适用于 CNKD 青阳网络代理 客户端与内测试用。',[
 ['UserRoundCheck','身份与服务资格','一证通行仅用于确认账号。仅在授权注册并经管理员审批后，可使用管理员分配的套餐或兑换码开通服务。首次开通后在青阳客户端选择线路，每次连接仅为当前设备签发所选线路的临时凭据。请只使用本人有权访问的网络与配置，遵守适用法律和所在网络的使用规则。'],
 ['ShieldCheck','配置与授权','首次授权后本机可保持登录 15 天，期间重新打开客户端无需再输入配对码。更换设备或清除应用数据后需要重新授权。请在「账号」查看实际截止时间。自动同步仅面向已开通的个人账号。连接前请确认设备和线路。选择记住偏好后，可在设置中恢复每次询问。请勿向他人提供配对码、设备凭据或共享代理。'],
 ['Download','客户端来源','FlClash 是独立开源项目，无法连接青阳服务。青阳仅允许本人使用品牌客户端，每个账号同时在线的设备最多两台，禁止转借和共享。'],
 ['CircleHelp','帮助与退出','试用服务可能调整或中止。需要停用会员、撤销配置或处理数据请求时，请联系管理员。可在一证通行中解除应用授权。']],a('privacy','查看隐私说明','text'))
 return {home,app,admin:()=>require('./ops.cjs')(ctx),terms,download:downloads,help,guide,preview,privacy,access,'404':()=>sheet('404','页面未找到','链接可能已经失效。你可以返回首页，或直接查看下载中心。',[],a('home','返回首页','btn blue')+a('download','下载中心','text'))}
}
