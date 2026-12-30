// Shape-preserving cubic Hermite interpolation, including uneven sample intervals.
// Zero tangents at extrema and bounded monotone handles keep each segment in its sample range.
function trafficCurve(points){
 const n=points.length,fmt=v=>Math.round(v*100)/100
 if(!n)return ''
 const slope=[],tangent=[]
 for(let i=1;i<n;i++){
  const dx=points[i][0]-points[i-1][0]
  if(!(dx>0))throw RangeError('Sample times must increase')
  slope.push((points[i][1]-points[i-1][1])/dx)
 }
 tangent[0]=slope[0];tangent[n-1]=slope[n-2]
 for(let i=1;i<n-1;i++){
  const a=slope[i-1],b=slope[i]
  if(a*b<=0){tangent[i]=0;continue}
  const left=points[i][0]-points[i-1][0],right=points[i+1][0]-points[i][0]
  tangent[i]=3*(left+right)/((left+2*right)/a+(right+2*left)/b)
 }
 let path='M'+fmt(points[0][0])+' '+fmt(points[0][1])
 for(let i=1;i<n;i++){
  const [x0,y0]=points[i-1],[x,y]=points[i],third=(x-x0)/3
  path+='C'+[x0+third,y0+third*tangent[i-1],x-third,y-third*tangent[i],x,y].map(fmt).join(' ')
 }
 return path
}
if(typeof module!=='undefined'&&module.exports)module.exports=trafficCurve
