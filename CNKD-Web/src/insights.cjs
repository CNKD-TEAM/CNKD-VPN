module.exports=(ic,iconFor)=>{
 const policies=['全局','绕过局域网','绕过局域网和大陆']
 const service=[
  ['Google','搜索'],['YouTube','视频'],['GitHub','开发'],['Discord','社交'],
  ['Telegram','社交'],['Spotify','音乐'],['Netflix','视频'],['Cloudflare','网络'],
  ['ChatGPT','AI 助手'],['WorkBuddy','国际版']
 ]
 const routing=`<div class="insetAccount" id="policyBox" hidden>
  <div class="lineHeading"><h3>${ic('Split',18)} 代理模式</h3><small id="modeState"></small></div>
  <div class="modeOptions" role="group" aria-label="选择代理模式">${policies.map((s,i)=>`<button type="button" data-policy-id="${i}" aria-pressed="false">${ic(['Globe','Network','MapPinned'][i],17)}${s}</button>`).join('')}</div>
  <p id="policyNote"></p></div>`
 const traffic=`<article class="insetAccount" id="speedCard" hidden>
  <div id="flowOwner" hidden><b>账号全部设备</b><span>含其他设备的用量</span></div>
  <div id="flowPlot" tabindex="0" role="group" aria-label="实时流量，左右方向键查看采样">
  ${['Down','Up'].map((n,i)=>`<div class="ratePanel flow${n}">
   <div class="rateLabel">${ic(i?'ArrowUpRight':'ArrowDownLeft',17)}${i?'上传速度':'下载速度'}<small id="peak${n}"></small></div>
   <b class="flowValue" id="rate${n}">—</b>
   <div class="sparkArea"><svg viewBox="0 0 640 100" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="flow${n}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="6" y2="100" class="flow${n}"><stop stop-color="currentColor" stop-opacity=".27"/><stop offset=".65" stop-color="currentColor" stop-opacity=".13"/><stop offset="1" stop-color="currentColor" stop-opacity=".012"/></linearGradient></defs>
    <g id="flowTraces${i?'Up':''}"><path id="area${n}" fill="url(#flow${n})"/><path class="flow${n}" id="curve${n}" fill="none" stroke="currentColor" vector-effect="non-scaling-stroke" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g>
   </svg><i id="flowMarker${i?'Up':''}" class="sparkMark" aria-hidden="true" hidden></i><i class="flowDot flow${n}" id="dot${n}" aria-hidden="true" hidden></i></div>
  </div>`).join('')}
  <small id="flowMax" hidden></small><span id="flowEmpty">等待下一次采样</span>
  <output id="flowCursor" hidden><time></time><b class="flowDown"></b><b class="flowUp"></b></output></div>
  <div class="flowFoot">
   <div class="opRadios" aria-label="采样窗口">${[60,300].map(n=>`<button data-range="${n}" aria-pressed="${n===60}">${n/60} 分钟</button>`).join('')}</div>
   <div class="flowTime" title="账号全部设备 · 约 6 秒更新"><span class="flowScope">全部设备</span><span id="flowStart"></span><span id="flowStatus"></span></div>
   <button class="text" id="openTests" hidden><span id="openTestLabel">应用延迟</span> ${ic('ChevronRight',16)}</button></div></article>`
 const tests=`<section data-section="6" hidden>
  <article class="insetAccount" id="testHead">
   <div class="lineHeading"><h3>${ic('Gauge',19)} <span id="testTitle">应用延迟</span></h3><button class="btn blue" id="runAll">${ic('Play',16)}<span>全部检测</span></button></div>
   <p id="testRoute" role="status"></p>
   <div class="testMetrics"><div>成功 / 已测<b id="testRatio">—</b></div><div>中位延迟<b id="testMedian">—</b></div><div>最低延迟<b id="testFast">—</b></div></div>
   <progress id="testProgress" max="${service.length}" value="0" aria-label="检测进度"></progress>
  </article>
  <div class="testGrid">${service.map(([name,kind],i)=>`<article class="insetAccount serviceTile"${i>=8?' data-ai="true"':''}>
  <div class="serviceTop"><img class="serviceMark ${name.toLowerCase()}" src="${iconFor(name)}" width="38" height="38" alt="" draggable="false"><div><b>${name}</b><small>${kind}</small></div><button data-probe="${i}" aria-label="检测 ${name}${kind==='国际版'?' 国际版':''}" title="单独检测" class="square">${ic('RefreshCw',16)}</button></div>
  <div class="serviceData"><strong id="probeValue${i}">未检测</strong><svg id="probeChart${i}" viewBox="0 0 130 32" role="img" aria-label="最近检测结果"></svg></div>
  <div class="serviceFoot"><time id="probeTime${i}">—</time><small id="probeCount${i}">暂无记录</small></div>
  </article>`).join('')}</div>
  <p class="hint testNote" id="testNote">点击后按当前模式向所选应用发送 HTTPS 测试请求，会产生少量流量。结果反映官网测试地址的响应耗时，无法判断登录、内容或模型服务是否可用。每项保留最近 10 次结果，切换线路或断开后清空。</p>
 </section>`
 return {routing,traffic,tests}
}
