export type Point={x:number,y:number}
export const styles:number[][]=[[],[8,4],[11,4,2,4],[2,5]]
export function axis(values:number[]){
 let min=Infinity,max=0;for(const n of values){if(Number.isFinite(n)&&n>=0){min=Math.min(min,n);max=Math.max(max,n)}}
 if(!Number.isFinite(min))return {low:0,high:100,mid:50,ticks:[100,50,0]}
 const pad=Math.min(25,Math.max(5,(max-min)*.04))
 const low=Math.max(0,Math.floor((min-pad)/50)*50)
 // Top is independently rounded to 50 ms, not tied to the display tick spacing.
 const high=Math.max(low+100,Math.ceil(max/50)*50)
 const step=50*Math.max(1,Math.ceil((high-low)/500))
 const ticks=[high];for(let n=low+Math.floor((high-low)/step)*step;n>low;n-=step){if(n<high)ticks.push(n)}ticks.push(low)
 return {low,high,mid:(low+high)/2,ticks}
}
// Scale to the plotted values, not the unplotted raw observations. Only
// pronounced isolated values are excluded; the rounded axis is determined by
// the largest remaining actual plotted value, never the exclusion threshold.
export function curveAxis(series:(number|null)[][]){
 const finite=(n:number|null):n is number=>n!==null&&Number.isFinite(n)&&n>=0
 const all=series.flatMap(r=>r.filter(finite))
 if(!all.length)return {...axis([]),overflowMax:null,overflowCount:0}
 let baseline=0
 for(const route of series){
  const history=route.slice(0,-1).filter(finite).sort((a,b)=>a-b),valid=route.filter(finite)
  if(!valid.length)continue
  // Without enough history, do not treat a newly added route as a spike.
  const typical=history.length<3?Math.max(...valid):history.length<20?history[history.length-1]:history[Math.ceil(history.length*.95)-1]
  const tail=route.slice(-3),sustained=tail.length===3&&tail.every(finite)?Math.min(...tail as number[]):0
  baseline=Math.max(baseline,typical,sustained)
 }
 const reference=Math.max(100,Math.ceil(baseline/50)*50)
 const threshold=Math.max(reference*1.8,reference+250)
 const shown=all.filter(n=>n<=threshold)
 const range=axis(shown.length?shown:all),overflow=all.filter(n=>n>range.high)
 return {...range,overflowMax:overflow.length?Math.max(...overflow):null,overflowCount:overflow.length}
}
// Keep peak and baseline labels. Real positions stay tied to the numeric axis,
// including an irregular final interval at the upper end on large spikes.
export function axisLabels(ticks:number[],height:number,pad=5){
 if(ticks.length<=3)return ticks
 const n=ticks.length-1,high=ticks[0],low=ticks[n],span=high-low
 // Four or five labels at most; retain the 50 ms minor grid and exact bounds.
 const divisions=n%3===0?3:n%4===0?4:n%2===0?2:3
 const candidates=Array.from({length:divisions+1},(_,i)=>ticks[Math.round(i*n/divisions)])
 const minGap=10,y=(v:number)=>(high-v)/span*(height-2*pad)
 const out=[high];for(const v of candidates.slice(1,-1)){if(y(v)-y(out[out.length-1])>=minGap-.01&&y(low)-y(v)>=minGap-.01)out.push(v)}out.push(low);return out
}
// Non-maximum suppression in screen space: each route keeps its true highest
// sample in a neighborhood; never shift the timestamp or alter the history.
export function mergePeakMarkers(peaks:[number,number][],spanMs:number,plotWidth:number,gapPt=9):[number,number][]{
 if(!Number.isFinite(spanMs)||spanMs<=0||!Number.isFinite(plotWidth)||plotWidth<=0)return []
 const gap=spanMs*Math.max(1,gapPt)/plotWidth,kept:[number,number][]=[]
 for(const point of [...peaks].filter(([t,v])=>Number.isFinite(t)&&Number.isFinite(v)).sort((a,b)=>b[1]-a[1]||b[0]-a[0])){
  if(kept.every(p=>Math.abs(point[0]-p[0])>=gap))kept.push(point)
 }
 return kept.sort((a,b)=>a[0]-b[0])
}
export function segments(samples:[number,number|null][],project:(t:number,v:number)=>Point,gap:number){
 const groups:Point[][]=[];let current:Point[]=[],last:number|null=null
 for(const [stamp,value] of samples){
  if(!Number.isFinite(stamp)||value===null||!Number.isFinite(value)){if(current.length)groups.push(current);current=[];last=null;continue}
  if(last!==null&&(stamp-last>gap||stamp<=last)){if(current.length)groups.push(current);current=[]}
  current.push(project(stamp,value));last=stamp
 }
 if(current.length)groups.push(current)
 return groups
}
// Bounded monotone cubic interpolation. Control points never exceed the two adjacent sample values.
export function controls(points:Point[]){
 const slopes=points.slice(0,-1).map((p,i)=>{const q=points[i+1];return (q.y-p.y)/Math.max(1e-6,q.x-p.x)})
 const tangent=points.map((_,i)=>{if(i===0)return slopes[0]??0;if(i===points.length-1)return slopes[i-1]??0;const a=slopes[i-1],b=slopes[i];return a*b<=0?0:2*a*b/(a+b)})
 return points.slice(0,-1).map((p,i)=>{
  const q=points[i+1],dx=q.x-p.x,min=Math.min(p.y,q.y),max=Math.max(p.y,q.y)
  let c1=Math.min(max,Math.max(min,p.y+tangent[i]*dx/3)),c2=Math.min(max,Math.max(min,q.y-tangent[i+1]*dx/3))
  // Preserve monotonicity of the control polygon (including sharply changing intervals).
  if((q.y>=p.y&&c1>c2)||(q.y<p.y&&c1<c2)){const mid=(c1+c2)/2;c1=mid;c2=mid}
  return {to:q,c1:{x:p.x+dx/3,y:c1},c2:{x:q.x-dx/3,y:c2}}
 })
}
export function drawLine(path:any,groups:Point[][]){
 for(const group of groups){
  if(!group.length)continue
  path.move(group[0])
  for(const {to,c1,c2} of controls(group)){if(typeof path.addCurve==="function")path.addCurve(to,c1,c2);else path.addLine(to)}
 }
}
