import {Config,Route,Row,Snapshot,chartHoursOf,chartBucket,displayed,ChartHours,maxSampleInterval} from "./model"
export type Sample=[number,number|null,string]
export const isIncomplete=(s:Sample)=>typeof s[2]==="string"&&s[2].startsWith("未完成")
// Both samplers record time-budget skips, even though no benchmark was started.
// Keep those records in history, but do not include them in attempted-sample metrics.
export const isUnattempted=(s:Sample)=>s[2]==="未完成：采样时间不足"
const isSuccessful=(s:Sample):s is [number,number,string]=>!isIncomplete(s)&&typeof s[1]==="number"&&Number.isFinite(s[1])&&s[1]>=0
export const SNAPSHOT_VERSION=4
export type History={node:string,samples:Sample[]}
export type Histories=Record<string,History>
const DAY=86400000
export function isTCPReused(result:any,node:string):boolean{
 const value=result?.results?.[node];return typeof value==="string"&&/^reused(?:\s*,|\s*$)/i.test(value.trim());
}
export function parseTCP(result:any,node:string):number|null {
 const value=result?.results?.[node]
 if(typeof value!=="string")throw Error("原生测速未返回节点结果")
 // Loon returns TCP, HTTP as a pair. Never substitute HTTP for TCP.
 const parts=value.split(",").map(x=>x.trim())
 if(parts.length===2){const m=/^(\d+(?:\.\d+)?)\s*ms$/i.exec(parts[0]);if(m)return Math.round(Number(m[1]));if(/timeout|fail|error|unavailable|failed|^[-—]+$|^(-1)\s*ms$/i.test(parts[0]))return null}
 if(/^(timeout|fail(?:ed|ure)?|error|unavailable|[-—]+)$/i.test(value.trim()))return null
 throw Error("无法辨认原生 TCP 测速结果")
}
export type LatencyPair={tcp:number|null,web:number|null,webMeasured:boolean,reused:boolean}
export function parsePair(result:any,node:string):LatencyPair{
 const raw=result?.results?.[node];
 if(typeof raw!=="string")throw Error("原生测速未返回节点结果")
 const parts=raw.split(",").map(x=>x.trim()),reused=isTCPReused(result,node)
 const w=parts.length===2?/^(\d+(?:\.\d+)?)\s*ms$/i.exec(parts[1]):null
 const webMeasured=!!w||(parts.length===2&&/timeout|fail|error|unavailable|^[-—]+$|^(-1)\s*ms$/i.test(parts[1]))
 return {tcp:reused?null:parseTCP(result,node),web:w?Math.round(Number(w[1])):null,webMeasured,reused}
}
export function append(h:Histories,r:Route,s:Sample,t=Date.now()):Histories{
 const prior=h[r.id];const samples=(prior?.node===r.node?prior.samples:[]).filter(x=>x[0]>=t-DAY)
 return {...h,[r.id]:{node:r.node,samples:[...samples,s].slice(-1440)}}
}
function median(v:number[]){if(!v.length)return null;const a=[...v].sort((x,y)=>x-y),i=Math.floor(a.length/2);return Math.round(a.length%2?a[i]:(a[i-1]+a[i])/2)}
// Chart-only time buckets keep the original records and 24h metrics intact.
// One point per populated bucket at its last real timestamp, including null
// for all-failed buckets; pronounced peaks hidden by a median remain markers.
// The final observation is never averaged, including a final failed probe.
export function aggregateChart(raw:[number,number|null][],minutes:number){
 const points:[number,number|null][]=[],spikePoints:[number,number][]=[]
 if(!minutes||!raw.length)return {points:raw,spikePoints}
 const ordered=[...raw].sort((a,b)=>a[0]-b[0]),latest=ordered[ordered.length-1]
 const buckets=new Map<number,[number,number|null][]>()
 for(const sample of ordered.slice(0,-1)){const k=Math.floor(sample[0]/(minutes*60000));const b=buckets.get(k)??[];b.push(sample);buckets.set(k,b)}
 for(const [,chunk] of [...buckets.entries()].sort((a,b)=>a[0]-b[0])){
  const b=[...chunk].sort((a,b)=>a[0]-b[0]),good=b.filter((x):x is [number,number]=>x[1]!==null),typical=median(good.map(x=>x[1]))
  points.push([b[b.length-1][0],typical])
  if(typical!==null&&good.length>=2){const peak=good.reduce((m,x)=>x[1]>m[1]?x:m);if(peak[1]>=Math.max(typical+150,typical*1.8))spikePoints.push(peak)}
 }
 points.push(latest)
 return {points,spikePoints}
}
export function snapshot(cfg:Config,h:Histories,lastRun:number|null,t=Date.now()):Snapshot{
 const hours=chartHoursOf(cfg),bucket=chartBucket(hours),shown=new Set(displayed(cfg.routes).map(r=>r.id))
 const rows:Row[]=cfg.routes.map(r=>{
   const a=h[r.id]?.node===r.node?h[r.id].samples.filter(s=>s[0]>=t-DAY&&s[0]<=t&&!isUnattempted(s)):[]
   const measured=a.filter(s=>!isIncomplete(s)),incomplete=a.length-measured.length
   const values=measured.filter(isSuccessful).map(s=>s[1]).sort((x,y)=>x-y)
   const lastFailedAt=a.reduce<number|null>((latest,s)=>isSuccessful(s)?latest:Math.max(latest??s[0],s[0]),null)
   const diffs:number[]=[];for(let i=1;i<a.length;i++){const x=a[i-1][1],y=a[i][1];if(x!==null&&y!==null&&a[i][0]-a[i-1][0]<=Math.max(30,maxSampleInterval(cfg)*2)*60000)diffs.push(Math.abs(y-x))}
   const last=a[a.length-1]
   const rawPoints:[number,number|null][]=shown.has(r.id)?a.filter(s=>s[0]>=t-hours*3600000&&s[0]<=t).map(s=>[s[0],s[1]]):[]
   const {points,spikePoints}=aggregateChart(rawPoints,bucket)
   return {...r,lastAt:last?.[0]??null,lastFailedAt,lastMs:last?.[1]??null,lastStatus:last?.[2]??null,count:measured.length,failed:measured.length-values.length,incomplete,median:median(values),min:values[0]??null,max:values[values.length-1]??null,p95:values.length?values[Math.ceil(values.length*.95)-1]:null,jitter:diffs.length?Math.round(diffs.reduce((x,y)=>x+y,0)/diffs.length):null,failureRate:a.length?(a.length-values.length)/a.length:null,points,rawPoints,spikePoints}
 })
 return {version:SNAPSHOT_VERSION,config:{...cfg,chartHours:hours},lastRun,rows,generatedAt:t}
}
export function chartRange(rows:Row[],now=Date.now(),hours:ChartHours=24){
 const window=hours*3600000
 const stamps=rows.flatMap(r=>(r.rawPoints??r.points).map(p=>p[0])).filter(t=>Number.isFinite(t)&&t>=now-window&&t<=now)
 if(!stamps.length)return {start:now-60000,end:now,span:60000}
 const first=Math.min(...stamps),last=Math.max(...stamps),actual=last-first
 const span=Math.min(window,Math.max(60000,actual*1.12))
 const center=(first+last)/2
 const end=Math.min(now,Math.max(last,center+span/2))
 const start=end-span
 return {start,end,span}
}
export function clockLabel(t:number,span:number){
 const d=new Date(t),p=(n:number)=>String(n).padStart(2,"0")
 return span<5*60*1000?p(d.getHours())+":"+p(d.getMinutes())+":"+p(d.getSeconds()):p(d.getHours())+":"+p(d.getMinutes())
}
