module.exports=({ic,word,skyline,spark,offline})=>{
 const accountUrl=offline?'../app/index.html':'/app/'
 const groups=[['LayoutDashboard','概览'],['Globe','代理'],['FolderOpen','配置'],['Activity','连接'],['Settings2','设置']]
 const regions=['香港','韩国','洛杉矶']
 const city=i=>`<span class="city c${i}"><span class="flag" data-region="${['HK','KR','US'][i]}" aria-hidden="true"></span></span><b>${regions[i]} 01</b>`
 const tabs=(set,names,active=0)=>`<div class="tabs">${names.map((k,i)=>`<button type="button" data-${set}="${i}" aria-pressed="${i===active}">${k}</button>`).join('')}</div>`
 const togg=(key,label,on)=>`<button class="toggle" role="switch" aria-checked="${on}" data-pref="${key}" aria-label="${label}"><i></i></button>`
 const stat=i=>`<section class="rate card"><span>${ic(i?'ArrowUpRight':'ArrowDownLeft',16)}${i?'上传':'下载'}速度</span><strong><span data-rate="${i}">${i?'1.28':'8.64'}</span> <small>MB/s</small></strong>${spark(2+i,i?'#04b4a5':'#307bff',55,true,34)}</section>`
 const scenery=`<div class="scene" data-city="HK">${skyline('HK')}${skyline('KR')}${skyline('US')}</div>`
 const line=i=>`<button data-choice="${i}" aria-pressed="${i===0}" class="line">${i===0?`<span class="city auto">${ic('Zap')}</span><b>自动选择</b>`:city(i-1)}<span class="ms" ${i?'data-ms="'+(i-1)+'"':''}>${i?[32,58,162][i-1]+' ms':''}</span>${ic('CircleCheck')}</button>`
 const mode=`<div class="mode card"><span>出站模式</span>${tabs('mode',['规则','全局','直连'])}</div>`
 const controls=`<div class="switches card"><label>系统代理 ${togg('system','系统代理',true)}</label><label>TUN 模式 ${togg('tun','TUN 模式',false)}</label></div>`
 const overview=`<div class="board">
 <section class="connection card">${scenery}<button class="power" data-power aria-label="模拟开关连接" aria-pressed="true">${ic('Power',34)}</button>
 <div class="control"><strong data-label>香港 01</strong><span class="fine"><span data-policy>自动选择</span><span data-delay>32 ms</span></span></div></section>
 <div class="stats">${stat(0)}${stat(1)}</div>${mode}${controls}<button class="card appLink" data-go="1">${ic('MapPin',17)}<b data-label>香港 01</b>更换线路 ${ic('ChevronRight',15)}</button><a class="card appLink" href="${accountUrl}">${ic('UserRoundCheck',17)}<b>一证通行</b>登录同步 ${ic('ChevronRight',15)}</a>
 <button class="wideRoute card" data-go="1"><span>${ic('Globe')}节点选择</span><span data-label>香港 01</span>${ic('ChevronRight')}</button></div>`
 const proxy=`${mode}<div class="group card"><div class="ghead"><b>节点选择</b><button class="action" data-test>${ic('Gauge',16)} 测试延迟</button></div><p data-strategy>自动选择延迟较低的线路</p>${line(0)}<div class="pair">${line(1)}${line(2)}${line(3)}</div></div>
 <p class="fine">延迟是模拟数值。切换到直连时会保留你的节点偏好。</p>`
 const profile=`<div class="group card"><div class="ghead"><b>${ic('FolderOpen')} CNKD 三地配置</b><span class="ms">使用中</span></div><p>更新于 <span data-update>今天 09:41</span>　·　3 个节点</p>
 <div class="fileline"><span>配置文件</span><b>CNKD-Demo.yaml</b></div><div class="fileline"><span>自动更新</span>${togg('automatic','自动更新',true)}</div>
 <button data-refresh class="action">${ic('RefreshCw',16)} 更新配置</button></div><p class="fine">体验版仅使用内置示例，无需输入个人订阅地址。</p>`
 const conn=`<div class="stats">${stat(0)}${stat(1)}</div><div class="group card"><div class="ghead"><b>活动连接</b><span class="ms" data-count>3 项</span></div><p data-empty hidden>暂无活动连接</p>
 ${['api','images','docs'].map((d,i)=>`<div class="fileline" data-row><span>${d}.example.org<small data-label>香港 01</small></span><b>↓ ${['1.2 MB','652 KB','411 KB'][i]}</b></div>`).join('')}</div>`
 const settings=`<div class="group card"><div class="ghead"><b>${ic('Palette',17)} 个性化</b></div><div class="paletteDemo">${['blue','jade','violet'].map((c,i)=>`<button data-accent-choice="${c}" aria-pressed="${!i}">${['海蓝','青绿','紫罗兰'][i]}</button>`).join('')}</div><div class="fileline">减少动画<button class="toggle" role="switch" aria-checked="false" aria-label="减少动画" data-motion><i></i></button></div></div><div class="group card"><div class="ghead"><b>网络与外观</b></div>${[['system','系统代理',true],['tun','TUN 模式',false],['autoRun','开机启动',false],['dark','深色外观',false]].map(([k,v,on])=>`<div class="fileline"><span>${v}</span>${togg(k,v,on)}</div>`).join('')}</div><p class="fine">强调色与动效偏好保存在本机。网络开关仅用于体验。</p>`
 function panel(mini=false){
  return `<div class="desktop ${mini?'mini':''}" data-app>
  <div class="titlebar">${word}<b>CNKD 青阳网络代理</b><span class="demotag">预览</span>${mini?`<div class="winicons">${ic('Minus')}${ic('Square')}${ic('X')}</div>`:`<button class="square" data-dark title="切换客户端外观" aria-label="切换客户端外观">${ic('Moon')}${ic('Sun')}</button>`}</div>
  <div class="body"><nav class="rail" aria-label="预览导航">${groups.map(([icon,title],i)=>`<button data-screen="${i}" aria-pressed="${i===0}">${ic(icon)}<span>${title}</span><kbd aria-hidden="true">Alt ${i+1}</kbd></button>`).join('')}</nav>
  <div class="work"><div class="worktop"><strong data-app-title>概览</strong><div class="led"><i></i><span data-state>已连接</span><span data-time>02:26:14</span></div></div>
  ${[overview,...mini?[]:[proxy,profile,conn,settings]].map((content,i)=>`<div class="view" data-view="${i}" ${i?'hidden':''}>${content}</div>`).join('')}</div></div></div>`
 }
 function phone(){
  return `<div class="phone"><div class="inside"><div class="systembar"><b>9:41</b><i></i><span>${ic('Signal')}${ic('Wifi')}${ic('BatteryFull')}</span></div><div class="phbody"><strong>代理 ${ic('Gauge')}</strong>
  <div class="phgroup"><span>节点选择</span><span>3 条线路</span></div>
  ${[0,1,2,3].map(line).join('')}<div class="phstate"><i></i> 已连接 <b>香港 01</b></div></div>
  <div class="bottomnav">${groups.map(([icon,title])=>`<span>${ic(icon)}${title}</span>`).join('')}</div><div class="gesture"></div></div></div>`
 }
 return {panel,phone}
}
