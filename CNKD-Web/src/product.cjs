module.exports=({ic,a,osicon,files,version,mirror,spark,skyline,word})=>{
 const steps=[
 ['Route','线路切换','先看看哪条线路合适','在预览中点选香港、韩国或洛杉矶，观察线路和延迟的变化。实际线路以你的个人配置为准。'],
 ['ChartSpline','流量明细','上传和下载，分开看','这里演示上下行速率。会员中心的「用量」页按账单显示流量、剩余额度和节点负载。'],
 ['Fingerprint','账号同步','登录一次，自动获取配置','通过 CNKD 一证通行授权，按会员状态获取个人配置。首次同步后由你决定是否连接。'],
 ['Palette','个性外观','把常用界面调成喜欢的样子','切换强调色、浅色和深色外观，或减少动画。偏好保存在当前设备。']]
 const quick=(title,os,detail)=>a('app',osicon(os)+'<span>'+title+'<small>'+detail+'</small></span>'+ic('ArrowRight',19),'direct '+os,'#'+os)
 const tabs=steps.map(([icon,name],i)=>`<button data-feature="${i}" aria-pressed="${!i}">${ic(icon,18)}${name}</button>`).join('')
 const lines=()=>`<div class="routeList">${['香港 01','韩国 01','洛杉矶 01'].map((name,i)=>`<button data-scenery="${i}" aria-pressed="${!i}"><span class="flag" data-region="${['HK','KR','US'][i]}" aria-hidden="true"></span>${name}<small>${[32,58,162][i]} ms</small>${ic('Check',15)}</button>`).join('')}</div>`
 const meter=()=>`<div class="meterDemo">${['下载','上传'].map((tag,i)=>`<div><small>${ic(i?'ArrowUpRight':'ArrowDownLeft',16)}${tag}</small><strong>${i?'1.28':'8.64'} <small>MB/s</small></strong>${spark(i+1,i?'#0fbb9c':'#3378fa',46,true,34)}</div>`).join('')}</div>`
 const palette=()=>`<div class="paletteDemo"><button data-example="blue" aria-pressed="true">海蓝</button><button data-example="jade" aria-pressed="false">青绿</button><button data-example="violet" aria-pressed="false">紫罗兰</button></div>`
 const identity=()=>`<div class="syncDemo">${ic('UserRoundCheck',27)}<span>一证通行已授权<small>会员配置同步完成</small></span>${ic('CircleCheck',22)}</div>`
 const featured=()=>`<section class="frame discover" id="features"><div class="heading2"><div><div class="eyebrow">INTERACTIVE TOUR</div><h2>先体验，再安装</h2></div><div class="featureChips">${tabs}</div></div>
 <div class="exhibit"><div class="explain">${steps.map(([,name,title,note],i)=>`<div data-explain="${i}" ${i?'hidden':''}><small>0${i+1}　/　${name}</small><h3>${title}</h3><p>${note}</p></div>`).join('')}
 ${a('preview',ic('CirclePlay',19)+'打开交互预览','text')}</div>
 <div class="exVisual"><div class="demoWindow"><div>${ic('PanelTop',18)} CNKD 青阳网络代理 <small>交互示意</small></div><section class="exbody">
 <div class="place" data-city="HK"><b data-display>香港 01</b><span>已连接</span>${skyline('HK')}${skyline('KR')}${skyline('US')}</div>
 ${[lines(),meter(),identity(),palette()].map((v,i)=>`<article data-sample="${i}" ${i?'hidden':''}>${v}</article>`).join('')}</section></div></div></div></section>`
 const series=ys=>ys.reduce((s,y,i)=>i?s+' C'+(20*i-10)+' '+ys[i-1]+' '+(20*i-10)+' '+y+' '+(20*i)+' '+y:'M0 '+y,'')
 const down=series([65,50,57,42,36,46,56,43,47,26,38,50,31,26,11,32,39,34,45,49,36,17,24,43,27,31])
 const up=series([77,75,64,68,79,68,66,71,59,63,71,68,58,71,57,66,61,68,74,61,52,56,71,64,73,61])
 const linegraph=`<svg class="trace" viewBox="0 0 500 94" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="wash" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#518ffc" stop-opacity=".35"/><stop offset="1" stop-color="#518ffc" stop-opacity=".01"/></linearGradient></defs>
 <path d="M0 80H500M0 50H500M0 20H500" stroke="currentColor" opacity=".12" stroke-dasharray="5 4"/>
 <path d="${down}V94H0Z" fill="url(#wash)"/>
 <path d="${down}" fill="none" stroke="#3079f5" stroke-width="2.6"/>
 <path d="${up}" fill="none" stroke="#0cc2a9" stroke-width="2.3"/></svg>`
 const product=`<div class="product" data-scene="0"><div class="pTitle">${word}<b>青阳网络代理</b><small>模拟预览</small><i></i>${ic('Minus')}${ic('Square')}${ic('X')}</div>
 <div class="pMain"><div class="pLeft">${[['LayoutDashboard','概览'],['Globe','代理'],['FolderOpen','配置'],['Activity','连接'],['Settings2','设置']].map(([v,n])=>`<span>${ic(v)}${n}</span>`).join('')}<div>${ic('CircleUserRound')} 一证通行</div></div>
 <div class="pContent"><div class="pHeading">连接概览 <span>${ic('RefreshCw')} <span data-demo-sync>配置已同步</span></span></div>
 <div class="pCity" data-city="HK">${skyline('HK')}${skyline('KR')}${skyline('US')}<button type="button" id="demoPower" aria-label="预览连接开关" aria-pressed="true">${ic('Power',30)}</button><section><small><i></i> <span data-demo-state>已连接</span></small><b data-display>香港 01</b><small>规则模式　·　<span data-measure>32 ms</span></small></section></div>
 <div class="pCharts"><div>${ic('ArrowDownLeft')} 下载 <b data-demo-down>8.64</b> MB/s　　${ic('ArrowUpRight')} 上传 <b data-demo-up>1.28</b> MB/s</div>${linegraph}</div>
 <div class="pChoose">${lines()}</div></div></div></div>`
 const hero=()=>`<section class="introHero"><div class="frame productGrid"><div class="productCopy">
 <div class="rel">${a('access',ic('TicketCheck',16)+' 申请内测 '+ic('ChevronRight',14),'accessTag')}<span>Windows · Android</span></div>
 <h1>CNKD <em>青阳网络代理</em></h1><h2>一键连接，手机电脑都能用。</h2>
 <p>登录 CNKD 一证通行，审批通过后即可下载。<br>自动同步线路，支持两台设备同时在线。</p>
 <div class="quickActions"><div class="quick">${a('app',osicon('windows')+' 获取青阳客户端','btn blue').replace('<a ','<a id="primaryDownload" ')} <button id="expandDownload" aria-label="选择其他版本" aria-expanded="false" aria-controls="downloadMenu">${ic('ChevronDown',20)}</button>
 <div id="downloadMenu" hidden>${quick('青阳 Windows','windows','Windows 10+ · x64 便携版')}${quick('青阳 Android','android','Android 10+ · 通用 APK')}${a('guide','查看安装与授权指南 '+ic('ArrowRight',15),'text')}</div></div>
 ${a('preview',ic('CirclePlay',20)+'在线体验','btn outline')}</div>
 <div class="quickInfo"><span id="buildCaption">会员登录后下载 · Windows 与 Android</span>${a('download','全部版本 '+ic('ChevronRight',14),'allBuilds')}</div><nav class="chapterLinks" aria-label="本页导航"><a href="#features">${ic('ArrowDown',15)} 功能演示</a><a href="#getApp">客户端下载</a><a href="#questions">常见问题</a></nav></div>
 <div class="exProduct">${product}<div class="floatRoute">${ic('MousePointerClick',15)} 点按电源或切换线路<span>仅演示</span></div></div></div>
 </section>`
 const strip=()=>`<div class="frame toolstrip">${[['app','Fingerprint','会员中心','登录与兑换'],['guide','BookOpen','首次使用','分步安装指南'],['download','ShieldCheck','文件校验','核对下载文件'],['help','MessagesSquare','帮助中心','搜索常见问题']].map(([route,icon,title,desc])=>a(route,`${ic(icon,23)}<span><b>${title}</b><small>${desc}</small></span>${ic('ChevronRight',17)}`,'',route==='download'?'#verify':'')).join('')}</div>`
 return {hero,strip,featured}
}
