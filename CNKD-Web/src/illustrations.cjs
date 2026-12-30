const trafficCurve=require('./curve.js')
const win=`<svg aria-hidden="true" viewBox="0 0 24 24" class="osicon" fill="currentColor"><path d="M1 1h10.4v10.4H1zm11.6 0H23v10.4H12.6zM1 12.6h10.4V23H1zm11.6 0H23V23H12.6z"/></svg>`
const andy=`<svg aria-hidden="true" viewBox="0 0 24 24" class="osicon" fill="currentColor"><path d="M5.75 7.75 3.9 4.62a.62.62 0 0 1 1.06-.63l1.87 3.18A12 12 0 0 1 12 6a12 12 0 0 1 5.17 1.17l1.87-3.18a.62.62 0 0 1 1.06.63l-1.85 3.13A11.88 11.88 0 0 1 24 17.5H0a11.88 11.88 0 0 1 5.75-9.75ZM6.45 12a1.08 1.08 0 1 0 0 2.16 1.08 1.08 0 0 0 0-2.16Zm11.1 0a1.08 1.08 0 1 0 0 2.16 1.08 1.08 0 0 0 0-2.16Z" fill-rule="evenodd"/></svg>`
const osicon=o=>o==='windows'?win:andy
const osname=o=>o==='windows'?'Windows':'Android'
function spark(seed=0,stroke='#2676fa',ht=52,visible=true,n=53){
 let points=Array.from({length:n},(_,i)=>{
    const z=(i+seed*39)
    let v=.17+.41*(Math.sin(.267*z-.9)+1)/2+.13*Math.sin(.51*z)+.12*Math.cos(1.18*z)+.21*Math.pow(Math.sin(.7*z),14)
    return [+(i*320/(n-1)).toFixed(1),visible?+(ht*(1-Math.min(.98,Math.max(.04,v)))).toFixed(2):ht-1]
 })
 const d=trafficCurve(points)
 let id='gradient'+(sequence++)
 return `<svg class="spark" viewBox="0 0 320 ${ht}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${stroke}" stop-opacity=".29"/><stop offset="1" stop-color="${stroke}" stop-opacity=".015"/></linearGradient></defs><path d="${d}V${ht}H0Z" fill="url(#${id})"/><path d="${d}" stroke="${stroke}" fill="none" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-width="1.9"/></svg>`
}
let sequence=0
const skyline=require('./harbour.cjs')
module.exports={spark,skyline,osicon,osname}
