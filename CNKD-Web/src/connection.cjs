// Shared markup for the client control surface and the expanded network page.
module.exports=ic=>{
 const modes=[['local','Cable','本机端口'],['system','Monitor','系统代理'],['tun','Layers','虚拟网卡']]
 const options=()=>`<div class="captureChoices" role="group" aria-label="流量接管方式">${modes.map(([id,icon,name])=>`<button type="button" data-capture="${id}" aria-pressed="false">${ic(icon,18)}<span>${name}</span></button>`).join('')}</div>`
 const heading=(icon,title)=>`<h3>${ic(icon,18)}${title}</h3>`
 const quick=`<article class="insetAccount" id="captureQuick" hidden>
  <div class="lineHeading">${heading('Waypoints','网络接管')}<button id="goNetwork" class="text">网络设置 ${ic('ChevronRight',15)}</button></div>
  <div class="winOnly">${options()}</div>
  <button class="phoneOnly" id="vpnQuick">${ic('ShieldCheck',19)} Android VPN <span id="vpnSummary"></span>${ic('ChevronRight',15)}</button>
  <small id="captureNote"></small>
  <div id="configDiff" hidden aria-label="配置比较">
   <strong id="diffReason"></strong>
   <div><span>上次成功</span><b id="prevSetup"></b></div>
   <div><span>当前设置</span><b id="nextSetup"></b></div>
   <div class="diffActions"><button class="text" id="restoreSetup">恢复上次配置</button><button class="text" id="checkSetup">核对设置 ›</button></div>
  </div>
 </article>`
 const controls=`<div id="windowTools" hidden><button class="square" id="pinWindow" title="窗口置顶" aria-label="窗口置顶" aria-pressed="false">${ic('Pin')}</button><button id="toTray" class="square" title="最小化到托盘" aria-label="最小化到托盘">${ic('Minimize2')}</button></div>`
 const timer=`<button id="stopClock" hidden title="定时断开">${ic('Timer',16)}<span>定时断开</span></button>`
 const waves=`<svg class="signalArt" viewBox="0 0 600 320" preserveAspectRatio="none" aria-hidden="true">
  ${Array.from({length:23},(_,i)=>`<path d="M-30 ${109+i*5} C108 ${32+i*13},158 ${340-i*2},310 ${239+i*2} S524 ${49+i*11},665 ${157+i*3}" opacity="${(.14+i*.014).toFixed(2)}"/>`).join('')}
  </svg>`
 const ring=`<svg viewBox="0 0 200 200" class="pulseRing" aria-hidden="true"><circle cx="100" cy="100" r="95" stroke-dasharray="1 5.22"/><circle cx="100" cy="100" r="84" opacity=".23"/><circle class="orbit" cx="100" cy="100" r="84" stroke-width="2" stroke-dasharray="108 156" stroke-linecap="round"/><circle cx="100" cy="100" r="73" stroke-width="5" opacity=".19"/></svg>`
 const network=`<section data-section="7" id="networkPage" hidden>
 <article class="insetAccount" id="netIdentity">
  <div class="lineHeading">${heading('Activity','本机状态')}<button id="netRefresh" class="text">${ic('RefreshCw',15)} 刷新</button></div>
  <div class="networkReadings">
   <div><small>当前接管</small><b id="netCurrent">未连接</b></div>
   <div><small>虚拟网卡</small><b id="netAdapter">未启用</b></div>
   <div class="winOnly"><small>管理员权限</small><b id="netPermission"></b></div>
   <div class="winOnly"><small>内核内存</small><b id="netMemory">—</b></div>
   <div class="phoneOnly"><small>绕过应用</small><b id="netExcluded"></b></div>
  </div>
  <div class="lineHeading netSession"><span id="netDetail"></span><button id="netPower" class="btn blue">连接</button></div>
 </article>
 <div class="netColumns">
 <article class="insetAccount" id="netPreferences">
  <div class="lineHeading">${heading('SlidersHorizontal','接管设置')}<button id="netDefaults" class="text">恢复默认</button></div>
  <div class="winOnly">${options()}</div>
  <p id="netExplain"></p>
  <div class="winOnly"><label class="netRow">TUN 协议栈<select id="tunStack"><option value="mixed">Mixed</option><option value="system">System</option><option value="gvisor">gVisor</option></select></label></div>
  <label class="netRow">MTU<select id="tunMtu">${[1280,1350,1400,1420,1480,1500].map(n=>`<option value="${n}">${n} 字节</option>`).join('')}</select></label>
  <label class="netRow">DNS<select id="tunDns"><option value="auto">默认双源</option><option value="cloudflare">Cloudflare</option><option value="google">Google</option></select></label>
  <small id="dnsCaption"></small>
  <div id="scopePreview"><b>分流预览</b><p id="scopeText"></p></div>
  <div class="lineHeading"><button class="text" id="savePreset">保存为预设</button><select id="loadPreset" aria-label="应用网络预设"><option value="">选择预设</option></select></div>
  <button class="text" id="clearPreset" hidden>删除当前预设</button>
  <p class="netNotice" id="netNotice" role="status"></p>
 </article>
 <div class="netStack">
  <article class="insetAccount">
   ${heading('Split','应用分流')}
   <div class="winOnly"><p>虚拟网卡模式下，以下进程直接联网。每行输入一个可执行文件名，最多 16 个。</p>
    <textarea id="directApps" rows="3" maxlength="1024" placeholder="例如 game.exe" aria-label="直连进程"></textarea>
    <div class="lineHeading"><small id="appCount" role="status"></small><button id="saveApps" class="text">保存名单</button></div>
   </div>
   <div class="phoneOnly"><p>选择不经过 VPN 的应用。名单保存在本机，适用于所有账号，断开后可修改。</p>
    <button id="pickApps" class="btn outline">${ic('LayoutGrid',16)} 选择绕过应用</button>
   </div>
  </article>
  <article class="insetAccount" id="netCheck">
   <div class="lineHeading"><h3>连接自查</h3><button id="runCheck" class="text">检查本机</button></div>
   <p id="checkResult" role="status">核对套餐、设备名额、节点心跳和本机状态。不会更改系统设置。</p>
   <button class="text" id="nextCheck" hidden></button>
   <details id="checkReport" hidden><summary>查看脱敏报告</summary><textarea rows="5" id="reportText" readonly aria-label="本机自查报告"></textarea><small>仅在本页生成，可选择文字复制。</small></details>
  </article>
  <article class="insetAccount" id="netTimer">
   <div class="lineHeading">${heading('Timer','定时断开')}<b id="timeLeft"></b></div>
   <div class="timerChoices">${[1,15,30,60,120,0].map(n=>`<button data-stop-min="${n}">${n?n+' 分钟':'取消'}</button>`).join('')}</div>
   <small>仅本次连接有效，切换线路保留倒计时。</small>
  </article>
 </div></div>
 </section>`
 return {quick,network,controls,timer,waves,ring}
}
