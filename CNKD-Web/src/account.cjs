module.exports=({a,ic,word,skyline,iconFor})=>{
 const {quick,network,controls,timer,waves,ring}=require('./connection.cjs')(ic)
 const {routing,traffic,tests}=require('./insights.cjs')(ic,iconFor)
 const btn=(id,icon,name,css='btn outline')=>`<button id="${id}" class="${css}">${ic(icon)}${name}</button>`
 const states=[
 ['ShieldCheck','正在恢复本机登录','正在核验账号与设备，请稍候。','restore'],
 ['CloudOff','暂时无法连接','','retry'],
 ['Fingerprint','登录 CNKD 青阳网络代理','授权后本机可保持登录 15 天。首次注册需要管理员审批，请只在自己的设备上登录。','login'],
 ['Laptop','确认设备登录','请核对设备并输入青阳客户端显示的 8 位配对码。首次授权后将提交注册申请，需管理员审批。','link'],
 ['CircleCheck','授权已完成','请回到发起请求的 青阳客户端，此页面可以关闭。','paired'],
 ['MonitorSmartphone','在浏览器完成授权','请在浏览器输入下方 8 位配对码并授权。本机最多 15 天免配对，请勿转发配对码。','pair'],
 ['ShieldCheck','正在同步配置','检查会员状态和此设备可用的配置。','loading']]
 const extra={
 loading:`<div class="syncbar" aria-hidden="true"></div>`,
 restore:`<div class="syncbar"></div>`,
 retry:`<div class="loginGroup"><p id="restoreNote" role="status"></p>${btn("retryStatus","RefreshCw","重新检测账号服务","btn blue")}</div>`,
 login:`<div class="loginGroup">${btn('login','LogIn','使用 CNKD 一证通行','btn blue')}<p id="availability" role="status">正在确认账号服务状态…</p><button id="retryLogout" class="text" hidden>重试退出</button>${a('preview',ic('CirclePlay',17)+'免登录体验','text')}</div>`,
 link:`<input aria-label="配对码" id="pin" type="text" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="00000000" pattern="[0-9]{8}">${btn('linkBrowser','Fingerprint','确认我的设备并授权','btn blue')}`,
 paired:a('home','返回官网','btn outline'),
 pair:`<strong id="pairNumber"></strong><div class="pairInfo"><span>${ic('Clock3',16)} 配对剩余 <time id="pairLeft">05:00</time></span><button class="text" type="button" id="reopenBrowser">${ic('ExternalLink',15)} 重新打开浏览器</button></div>${btn('cancelPair','X','取消登录')}`,
 loading:`<div class="syncbar"></div>`
 }
 return `<div class="accountFrame">
 <section class="welcome" id="visitor"><div class="entrance"><div class="loginArt">${word}<h2>青阳网络代理</h2><p>登录一次，自动同步线路。</p><div class="postcard" data-city="HK">${skyline('HK',true)}${skyline('KR',true)}${skyline('US',true)}</div><div class="cityPick" aria-label="登录页插画" role="group"><button type="button" data-postcard="HK" aria-label="欣赏香港景色" aria-pressed="true">香港</button><button type="button" data-postcard="KR" aria-label="欣赏首尔景色" aria-pressed="false">首尔</button><button type="button" data-postcard="US" aria-label="欣赏洛杉矶景色" aria-pressed="false">洛杉矶</button></div></div>
 <div class="loginContent"><button id="loginTheme" class="square" type="button" title="切换外观" aria-label="切换登录页外观">${ic('Moon')}${ic('Sun')}</button>${states.map(([icon,title,note,v])=>`<div data-step="${v}" ${v==='restore'?'':'hidden'}><div class="passIcon">${ic(icon,29)}</div><h1>${title}</h1>${note?`<p>${note}</p>`:''}${extra[v]}</div>`).join('')}
 <p id="feedback" role="alert"></p><div class="finePrint">继续前请阅读 ${a('terms','使用说明')} 与 ${a('privacy','隐私政策')}</div></div></div></section>
 <section class="accountDesk" id="signed" hidden>
 <div class="accountBar"><div>${word}<span>青阳网络代理</span><small id="localVersion" hidden></small></div><div><a href="/admin/" id="adminEntry" hidden>运营后台</a>${controls}<button id="deskTheme" class="square" aria-label="切换深浅外观" title="切换深浅外观">${ic('Moon')}${ic('Sun')}</button><button id="syncNow" class="square" aria-label="同步配置" title="同步配置">${ic('RefreshCw')}</button><button id="exit" class="square" aria-label="退出账号" title="退出账号">${ic('LogOut')}</button></div></div>
 <div class="accountLayout"><nav>${[['LayoutDashboard','概览'],['FolderSync','配置'],['CircleUserRound','账号'],['Settings2','设置'],['Ticket','套餐'],['ChartNoAxesCombined','用量'],['Gauge','测速'],['Waypoints','网络']].map(([icon,title],i)=>`<button data-pane="${i}" ${i>=6?'hidden':''} aria-pressed="${i===0}">${ic(icon,20)}<span>${title}</span></button>`).join('')}</nav>
 <div class="paneBody"><div class="greeting"><h1 id="paneTitle">概览</h1><div class="memberStamp"><span id="displayName"></span><small id="accessStatus"></small></div></div>
 <div id="resumeBanner" role="status" hidden>${ic('ShieldCheck',18)}<span></span><button aria-label="关闭提示" type="button">${ic('X',16)}</button></div>
 <section data-section="0"><div id="reviewCard" class="insetAccount" hidden><div class="passIcon">${ic("ShieldCheck",28)}</div><h2 id="reviewTitle" role="status"></h2><p id="reviewText"></p><ol><li>一证通行已验证</li><li id="reviewTime"></li><li id="reviewResult"></li></ol>${btn("reviewRefresh","RefreshCw","刷新审批进度","btn blue")}</div><article class="liveStatus">${waves}${timer}<div class="routeArt" data-city="">${skyline('HK')}${skyline('KR')}${skyline('US')}</div><div class="webShield" hidden>${ic("ShieldCheck",32)}</div><button id="powerLive" aria-label="连接或断开" disabled>${ring}${ic('Power',34)}<span id="powerAction">点击连接</span></button><div><div id="runningTimer" hidden><i></i>已连接 <time id="elapsed">00:00:00</time></div><h2 id="liveTitle" aria-live="polite">等待同步</h2><p id="liveDesc"></p></div></article>
 ${quick}
 <div class="insetAccount" id="routePanel" hidden><div class="lineHeading"><h3>${ic('Network',17)} 快捷线路</h3><button class="text" id="quickCheck" hidden>${ic('Gauge',16)}<span>测延迟</span></button><button class="text" id="seeRoutes">全部线路 ${ic('ChevronRight',15)}</button></div>
 <div class="accountChoices" id="quickRoutes"></div>
 <div class="bestRow" hidden><span id="bestNote" role="status"></span><button id="useBest" class="text" hidden>使用建议线路</button></div></div>
 ${traffic}
 ${routing}
 <div class="insetAccount" id="localAccess" hidden><div class="accountRow" id="copyLine" hidden><span>${ic('Cable')} HTTP / SOCKS</span><button id="copyAddress" title="复制本机地址"><span id="listenAddress"></span>${ic('Copy',15)}</button></div>
 <div id="systemMode" class="accountRow" hidden><span>${ic('MonitorSmartphone')} Windows 系统代理</span><button id="toggleProxy" class="toggle" aria-label="系统代理" role="switch" aria-checked="false"><i></i></button></div>
 <p id="systemHint" class="hint" role="status" hidden>仅影响读取系统代理的应用，断开时尝试恢复原设置。</p></div>
 <div class="insetAccount" id="builds" hidden><h3>青阳客户端</h3><p><span id="recommendBuild"></span>Windows x64 为未签名便携包，Android 10+ 需确认系统 VPN 授权。遇安全提示请停止安装并核对来源。</p><div class="flowWrap"><a class="text" data-brand="android" href="/api/connect/build/android" download>${ic('Download',16)} Android APK</a><a class="text" data-brand="windows" href="/api/connect/build/windows" download>${ic('Download',16)} Windows ZIP</a></div>
 <div id="buildSpeed" hidden><div class="transferBar"><label for="buildABI">Android 架构</label><select id="buildABI"><option value="universal">通用包</option><option value="arm64-v8a">ARM64</option><option value="armeabi-v7a">ARM 32 位</option><option value="x86_64">x86_64</option><option value="x86">x86</option></select></div>
 <div class="transferBar" hidden id="webBar"><progress id="webPercent" aria-label="客户端下载进度" max="100"></progress><button class="text" id="webPause">取消</button></div><p id="buildStatus" role="status"></p><a class="text" id="directBuild" hidden download>从源站下载完整包</a></div></div>
 <div class="insetAccount" id="memberQuick"><div id="quickQuota" hidden><div><b id="quickUsed"></b><small id="quickLeft"></small></div><progress value="0" max="100" aria-label="套餐用量占比"></progress></div><div class="accountRow" id="planRow"><span>${ic('Ticket')} 我的套餐</span><button id="planShortcut" class="text">查看与兑换</button></div><div class="accountRow"><span>${ic('Activity')} 用量与节点</span><button class="text" id="usageShortcut">查看明细</button></div><div class="accountRow"><span>${ic('CloudCheck')} 配置同步</span><b id="syncStatus">尚未同步</b></div><div class="accountRow"><span>${ic('CalendarDays')} 有效期至</span><b id="expires">—</b></div></div></section>
 <section data-section="1" hidden><div class="insetAccount"><div class="lineHeading"><h3>配置与线路</h3><button class="text" id="nodeCheck" hidden>${ic('Gauge',17)} 测试节点延迟</button></div><div class="lineState"><p id="profileInfo"></p><p class="switchStrip" id="detailSwitch" role="status" hidden></p></div><div id="lineTools" hidden>
  <label>${ic('Search',17)}<input type="search" id="lineQuery" placeholder="搜索线路或地区" aria-label="搜索线路或地区" maxlength="80"></label>
  <button id="starFilter" aria-pressed="false">${ic('Star',16)} 收藏</button>
  <button id="delaySort" aria-pressed="false" hidden>${ic('ArrowDownWideNarrow',17)} 延迟优先</button>
 </div>
 <template id="starTemplate"><button class="starLine" type="button">${ic('Star',18)}</button></template>
 <div class="flowWrap" id="nativeRoutes"></div>
 <p role="status" id="lineEmpty" hidden></p><p role="status" class="hint" id="nodeNote" hidden></p><button id="reloadConfig" class="text" hidden>${ic('RefreshCw',16)}重新加载线路</button>${btn('openClient','Download','前往概览下载青阳')}</div>
 <div class="insetAccount"><h3>设备信息</h3><p id="engineDetails"></p></div>
 <div class="insetAccount" id="activityCard" hidden><div class="lineHeading"><h3>${ic('History',18)} 连接记录</h3><button id="clearActivity" class="text">清空</button></div>
 <ol id="activityLog"></ol><p class="hint">仅在本次登录期间保留最近 20 条记录。</p></div></section>
 <section data-section="2" hidden><article id="loginDetails" class="insetAccount" hidden>
 <div class="lineHeading"><h3>${ic('ShieldCheck',18)} 本机登录</h3><strong id="loginPlatform"></strong></div>
 <div class="accountRow"><span>免登录至</span><b id="loginDeadline"></b></div>
 <div id="loginRail" hidden><progress id="loginRemaining" max="100" value="0" aria-label="本机登录剩余时间比例"></progress><span id="remainingDays"></span></div>
 <p class="hint" id="loginNote"></p><button id="signOutHere" class="text">${ic('LogOut',16)} 退出本机登录</button>
 </article><div class="insetAccount" id="devicesPanel" hidden><div class="lineHeading"><h3>${ic("MonitorSmartphone",18)} 连接设备</h3><strong id="onlineCount"></strong></div><div id="myDevices"></div><p>每个账号最多两台同时连接。切换设备前请先断开，租约自动续期，时间为北京时间。意外离线后名额约 100 秒释放。如发现陌生设备，请联系管理员停用。</p></div><div class="insetAccount"><h3>CNKD 一证通行</h3><p id="myProfile"></p><p id="accountRef"></p><p>用户名和已验证邮箱来自一证通行。请始终使用同一账号登录网页和客户端。</p></div></section>
 <section data-section="3" hidden><div class="insetAccount" id="devicePreferences"><h3>同步后的操作</h3><div class="flowWrap">${['每次询问','尝试连接','仅同步'].map((n,i)=>`<button data-startup="${i}" aria-pressed="${!i}">${n}</button>`).join('')}</div><p>本机会为当前账号记住上次成功连接的线路。选择「仅同步」会恢复选择并保持断开。</p>
 <div id="checkPreferences" hidden><div class="accountRow"><span>${ic('Gauge',17)} 自动测延迟</span><button id="checkPref" role="switch" class="toggle" aria-label="自动测延迟" aria-checked="false"><i></i></button></div><p>加载线路后检测一次节点延迟。只显示建议，切换前由你确认。</p></div>
 <div id="proxyPreferences" hidden><div class="accountRow"><span>${ic('Monitor',17)} <span id="prefLabel">连接后询问系统代理</span></span><button id="proxyPref" role="switch" class="toggle" aria-label="连接后询问系统代理" aria-checked="false"><i></i></button></div><p id="prefNote">开启后，连接成功时会弹出 Windows 确认框。关闭后仅提供本机地址。修改从下次连接起生效。</p></div></div>
 <div class="insetAccount"><div id="releaseTools" hidden><div class="accountRow"><span>${ic('Download',18)} 版本更新</span><button id="checkRelease" class="text">检查更新</button></div><p id="releaseHint" role="status"></p><div id="updateOptions" hidden>
 <div class="accountRow"><span id="updateLabel">自动下载更新</span><button aria-labelledby="updateLabel" id="updateAuto" class="toggle" role="switch" aria-checked="true"><i></i></button></div>
 <div class="transferBar" id="clientBar" hidden><progress aria-label="更新下载进度" id="clientPercent" max="100"></progress><button class="text" id="pauseUpdate">暂停</button></div>
 <p class="hint" role="status" id="updateStatus"></p></div></div><h3>偏好设置</h3><div class="accountRow"><span>深色外观</span><button aria-label="切换应用外观" id="darkPref" class="square">${ic('Moon')}</button></div><div class="accountRow"><span>减少动画</span><button aria-label="减少动画" class="toggle" id="calm" role="switch" aria-checked="false"><i></i></button></div></div></section>
 <section data-section="4" hidden>
 <div id="benefits" class="insetAccount"><div class="lineHeading"><h3 id="planName">我的套餐</h3><small id="planDeadline"></small></div><progress id="usageMeter" hidden max="100" value="0"></progress><p id="usageSummary"></p><p id="usageDate"></p><button id="viewUsage" class="text">查看用量与节点 ${ic("ChevronRight",16)}</button></div>
 <div id="cardArea" class="insetAccount"><h3>兑换套餐</h3><p>兑换成功后立即计时。已有剩余天数与额度会累加，可用线路会自动同步。</p>
 <div class="cardRow"><input id="cardCode" placeholder="输入一次性兑换码" aria-label="兑换码" autocomplete="off" maxlength="64">${btn('applyCard','Ticket','确认兑换','btn blue')}</div></div>
 <div id="planExtras"><div class="insetAccount"><h3>在售套餐</h3><div id="memberPlans"></div></div>
 <div class="insetAccount"><h3>权益记录</h3><div id="memberHistory"></div></div></div>
 </section>
 <section data-section="5" hidden>
 <div class="insetAccount"><div class="lineHeading"><h3>${ic('ChartNoAxesCombined',18)} 流量用量</h3><button id="refreshUsage" class="text">${ic('RefreshCw',15)} 更新</button></div><div id="usageStats"></div><div id="perRoute"></div><p id="meterNote" class="hint" role="status"></p></div>
 <div class="insetAccount"><div class="lineHeading"><h3>${ic('Network',18)} 节点承载</h3><small>带宽占用</small></div><div id="memberNodes" class="loadGrid"></div><p class="hint" id="loadNote"></p></div>
 <div class="insetAccount"><div class="lineHeading"><h3>用量明细</h3><div class="opRadios">${['7 天','30 天','最近 30 笔'].map((n,i)=>`<button data-period="${i}">${n}</button>`).join('')}</div></div><div id="readings"></div></div>
 </section>
 ${network}
 ${tests}
 <p id="memberNote" role="status"></p></div></div></section>
 <dialog id="upgradeHint" aria-labelledby="upgradeTitle"><div class="passIcon">${ic('Download',28)}</div><h2 id="upgradeTitle">青阳有新版本</h2><p>本版本需手动升级一次。请在系统浏览器登录 vpn.cnkd.fun/app/，进入「概览」下载新版。升级后可直接在客户端内更新。</p><div>${btn('skipUpgrade','Clock3','稍后')}${btn('copyUpgrade','Copy','复制会员中心地址','btn blue')}</div></dialog>
 <dialog id="confirmConnect" aria-labelledby="askTitle" aria-describedby="askDesc">
 <header class="connectHead"><span>${ic('ShieldCheck',26)}</span><div><h2 id="askTitle">配置已同步</h2><p id="askDesc">是否现在连接？</p></div></header>
 <div class="askRoute"><label for="askLine">连接线路</label><div><span id="askFlag"></span><select id="askLine"></select>${ic('ChevronDown',16)}</div></div>
 <div class="askRoute" id="askModeRow" hidden><label for="askMode">代理模式</label><div><select id="askMode"><option value="0">全局</option><option value="1">绕过局域网</option><option value="2" selected>绕过局域网和大陆</option></select>${ic('ChevronDown',16)}</div></div>
 <label id="proxyOption" hidden><input type="checkbox" id="askProxy"><span><strong>使用 Windows 系统代理 <small>推荐</small></strong><span id="askProxyNote">浏览器等跟随系统设置的应用会走青阳。连接后需再次确认，断开时尝试恢复原设置。</span></span></label>
 <label class="saveChoice"><input type="checkbox" id="remember"> 在本机记住选择</label><div>${btn('later','Clock3','稍后')}${btn('now','Power','立即连接','btn blue')}</div></dialog></div>`
}
