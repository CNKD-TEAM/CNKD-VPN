// Photo-derived layers are credited on /privacy/ and in LANDSCAPES.md.
// Each SVG has its own paint servers, including when two demos share a page.
let instance=0
module.exports=function skyline(region,poster,asset){
 const hk=region==='HK',kr=region==='KR'
 const key='port'+(++instance)+'-'
 const fill=id=>'url(#'+key+id+')'
 const [sunX,sunY,skylineY]=hk?[263,54,97]:kr?[310,40,74]:[361,68,130]
 const starPoints=Array.from({length:poster?58:30},(_,i)=>{
  const x=(i*79+i*i*21)%477,y=(i*137+19)%((poster?85:0)+skylineY)-(poster?85:0)
  return 'M'+x+' '+y+'h.2'
 }).join('')
 const sky=`<g class="firmament">
 <rect x="0" y="-89" width="480" height="294" fill="${fill('air')}"/>
 <path d="${starPoints}" stroke="white" stroke-width="1.3" stroke-linecap="round" class="stars"/>
 <g transform="translate(${sunX} ${poster?sunY-41:sunY})">
  <circle r="${poster?103:72}" fill="${fill('halo')}"/>
  <circle r="${poster?34:23}" fill="${fill('sun')}"/>
 </g>
 <g class="cirrus" transform="translate(0 ${poster?-39:-2})">
  <path d="M76 52q27 0 42-7t30-1q12-11 29-5t54 5l-58 2-30 5zM318 32q35 0 56-7t33 0q11-1 22 2l54 2-63 2-36-1z"/>
  <path opacity=".73" d="M138 56l43-3 17 1-34 2zM340 36l55-2-16 2zM210 23l39-3 16 1-32 2z"/>
 </g>
 <g transform="translate(${hk?151:kr?210:395} ${poster?-10:34})">
  <path class="birds" d="M-20 8q4-2 7 2 1-4 6-5M-4-3q6-2 9 2 2-5 9-6M5 13q3-1 5 2 1-3 5-4" stroke-width="1.4" fill="none" stroke-linecap="round"/>
 </g></g>`
 const ranges=`<g class="ranges" transform="translate(0 ${skylineY})">
  <path class="far" d="M0 20V-8l45-5 17-5 26 4 33-9 21 6 21-4 32 12 23-7 31 6 16-4 20 6 30-14 18-4 17 5 16-5 38 12 30-6 15 5 31-5v53H0Z"/>
  <path class="near" d="M0 23V-4l34-3 24 6 31-10 25 3 30-8 20 12 40 6 45-17 17 4 19-2 17 5 24-3 12 4 22-6 32 8 33-10 34 8 21 1v43H0Z"/>
 </g>`
 const ripple=(x,y)=>`<g transform="translate(${x} ${y})"><path class="ripples" d="M0 2h25m-14 4h37m-18 5h14m31-5h49m-30 4h9M147 0h24m-17 5h36m-14 4h6M210 4h42m-7 6h44" stroke-width="1" stroke-linecap="round"/></g>`
 const lamp=(x,y)=>`<g class="beacon" transform="translate(${x} ${y})"><circle r="4" fill="${fill('glow')}"/><circle r="1.2" fill="#ff775c"/></g>`
 const harbour=`<path d="M183 94V82m4 12V81" stroke="#4e80b3" stroke-width="1.15"/>
 ${lamp(187,81)}${lamp(316,59)}
 ${ripple(34,168)}${ripple(213,188)}
 <g transform="translate(265 182)"><g class="boat">
  <path d="M-37 1h31m-21 3h42m-12-1h21" stroke="#f0fdff" opacity=".7" stroke-width="1.25"/>
  <path d="M-13-1h26l-5 3h-17Z" fill="#142e55"/>
  <path d="M-6-1v-15M1-1v-23M9-1v-13" stroke="#592c2a" stroke-width=".85"/>
  <path fill="#f54c28" d="M-12-4q0-9 6-12v12zM-4-4q-3-12 5-18 6 10 5 18zM8-4v-10q6 6 5 10z"/>
  <path stroke="#ffab61" d="M-4-8H6m-10-4h9m-8-4h6m-5-3h4m-13 9h5m-6 3h6m14 0h5m-5-3h3" stroke-width=".85"/>
  <path fill="#ff7847" opacity=".4" d="M-9 5h19L0 13z"/>
 </g></g>`
 const river=`${lamp(362,25)}
 <g transform="translate(246 70)" class="needle"><path d="M-1 0v-28h2V0M-.6-32v-17H.6v17" fill="currentColor"/>
 <path d="M-2-25h4l3-6H-5zM-2-33h4v-4h-4z" fill="currentColor"/>
 <path d="M-5-30h10M-2-34h4M0-39v-6" stroke="#ffc898" stroke-width="1.3"/>
 ${lamp(0,-49)}</g>
 <g transform="translate(0 167) rotate(-3.4)">
 <path class="train" d="M135 0h12m2 0h6m6 0h3" fill="none" stroke="#fff8d8" stroke-width="2" stroke-linecap="round"/>
 </g>${ripple(276,191)}`
 const bay=`${lamp(258,27)}${lamp(284,26)}${lamp(410,113)}
 <path class="road" d="M0 115Q250 124 417 149" fill="none" stroke="#ffe8a5" stroke-width="1.5" stroke-dasharray="1 6"/>
 ${ripple(318,191)}
 <g transform="translate(375 183)"><g class="boat"><path d="M-11 1H9L6 3H-7Z" fill="#20365c"/><path d="M-7 0L0-16V0M2 0V-13L7 0" fill="#fff8e6"/><path d="M-18 4H7" stroke="#e3edff" opacity=".74"/></g></g>`
 const photo=phase=>`<image href="${asset(region.toLowerCase()+'-'+phase)}" class="plate ${phase==='day'?'day':'nocturne'}" width="480" height="204"/>`
 return `<svg class="skyline port${region}" viewBox="${poster?'52 -83 400 287':'0 0 480 204'}" preserveAspectRatio="xMaxYMax meet" aria-hidden="true" focusable="false">
 <defs>
  <linearGradient id="${key}edge" gradientUnits="userSpaceOnUse" x1="0" y1="${poster?-83:0}" x2="${poster?0:166}" y2="${poster?-20:0}">
   <stop stop-color="white" stop-opacity="0"/><stop offset=".44" stop-color="white" stop-opacity=".38"/><stop offset="1" stop-color="white"/>
  </linearGradient>
  <mask id="${key}fade" maskUnits="userSpaceOnUse" x="0" y="-84" width="480" height="288"><rect y="-84" width="480" height="288" fill="${fill('edge')}"/></mask>
  <linearGradient id="${key}air" gradientUnits="userSpaceOnUse" x1="0" y1="${poster?-83:0}" x2="0" y2="${skylineY+25}">
   <stop class="zenith" stop-opacity="0"/><stop offset=".46" class="zenith" stop-opacity=".68"/>
   <stop offset=".9" class="horizon"/><stop offset="1" class="horizon"/>
  </linearGradient>
  <linearGradient id="${key}sun" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#fff"/><stop offset="1" class="sunbase"/></linearGradient>
  <radialGradient id="${key}halo"><stop class="radiance" stop-opacity=".69"/><stop offset="1" class="radiance" stop-opacity="0"/></radialGradient>
  <radialGradient id="${key}glow"><stop stop-color="#ffbd5b"/><stop offset="1" stop-color="#ff7446" stop-opacity="0"/></radialGradient>
 </defs>
 <g mask="${fill('fade')}">${sky}${ranges}${photo('day')}${photo('night')}
 ${hk?harbour:kr?river:bay}
 </g></svg>`
}
