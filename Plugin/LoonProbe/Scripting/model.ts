export type Route={id:string,node:string,name:string,color:string,url:string,enabled:boolean,visible:boolean}
export type SampleInterval=1|3|5|10|15
export const SAMPLE_INTERVALS:SampleInterval[]=[1,3,5,10,15]
export const DEFAULT_SAMPLE_INTERVAL:SampleInterval=3
export const DEFAULT_CELLULAR_INTERVAL:SampleInterval=5
export const cellularIntervalOf=(cfg?:{cellularInterval?:number}):SampleInterval=>SAMPLE_INTERVALS.includes(cfg?.cellularInterval as SampleInterval)?cfg!.cellularInterval as SampleInterval:DEFAULT_CELLULAR_INTERVAL
export const effectiveInterval=(cfg:Config|undefined,wifi:boolean):SampleInterval=>wifi?sampleIntervalOf(cfg):cellularIntervalOf(cfg)
export const maxSampleInterval=(cfg?:Config):number=>Math.max(sampleIntervalOf(cfg),cellularIntervalOf(cfg))
export const sampleIntervalOf=(cfg?:{interval?:number}):SampleInterval=>SAMPLE_INTERVALS.includes(cfg?.interval as SampleInterval)?cfg!.interval as SampleInterval:DEFAULT_SAMPLE_INTERVAL
export type ChartHours=1|3|6|12|24
export const CHART_HOURS:ChartHours[]=[1,3,6,12,24]
export const chartHoursOf=(cfg?:{chartHours?:number}):ChartHours=>CHART_HOURS.includes(cfg?.chartHours as ChartHours)?cfg!.chartHours as ChartHours:6
export const chartBucket=(hours:ChartHours):number=>({1:0,3:3,6:5,12:10,24:15})[hours]
export const DEFAULT_MCP_PORT=9270
export function parseMcpPort(value:number|string):number{
 const raw=String(value).trim();if(!/^\d{1,5}$/.test(raw))throw Error("MCP 端口须为 1–65535")
 const n=Number(raw);if(!Number.isInteger(n)||n<1||n>65535)throw Error("MCP 端口须为 1–65535");return n
}
export type Config={interval:number,cellularInterval?:number,enabled:boolean,routes:Route[],chartHours?:ChartHours,exitPolicy?:string}
export type Row=Route & {lastAt:number|null,lastFailedAt:number|null,lastMs:number|null,lastStatus:number|string|null,count:number,failed:number,incomplete?:number,median:number|null,min:number|null,max:number|null,p95:number|null,jitter:number|null,failureRate:number|null,points:[number,number|null][],rawPoints?:[number,number|null][],spikePoints?:[number,number][]}
export type Snapshot={version:number,config:Config,lastRun:number|null,rows:Row[],generatedAt:number}
export type ExitReading=Pick<Row,"lastAt"|"lastMs"|"count"|"failureRate">&{reused?:boolean,reusedAt?:number,webMs?:number|null,webMeasured?:boolean,pairAt?:number}
export type Overview={mode:string,profile:string,exit:string,policy?:string,exitNote?:string,exitReading?:ExitReading,up?:number,down?:number,active?:number,mem?:number,updated:number}
export type Dashboard={snap:Snapshot|null,overview:Overview|null,connectionVerified?:boolean,sampleInterval?:number,cronInterval?:{wifi:boolean,minutes:number},error?:string,stale?:boolean}
export const MAX_VISIBLE=4
export function displayed<T extends {enabled:boolean,visible:boolean}>(rows:T[]):T[]{return rows.filter(r=>r.enabled&&r.visible).slice(0,MAX_VISIBLE)}
export const COLORS=["#34A853","#0A84FF","#8059DB","#FF9500","#FF3B30","#00A5A8","#AF52DE","#64748B"]
export const DIRECT_URL="http://connectivitycheck.platform.hicloud.com/generate_204"
export const PROXY_URL="https://www.gstatic.com/generate_204"
export const DEFAULT:Config={interval:DEFAULT_SAMPLE_INTERVAL,cellularInterval:DEFAULT_CELLULAR_INTERVAL,enabled:true,chartHours:6,routes:[{id:"direct",node:"DIRECT",name:"DIRECT",color:COLORS[0],url:DIRECT_URL,enabled:true,visible:true}]}
export const ms=(n:number|null|undefined)=>n==null?"—":Math.round(n)+" ms"
export const pct=(n:number|null|undefined)=>n==null?"—":(n*100).toFixed(1)+"%"
export const fmtBytes=(n?:number)=>{if(n===undefined||!Number.isFinite(n)||n<0)return "—";const i=n?Math.max(0,Math.min(4,Math.floor(Math.log(n)/Math.log(1024)))):0;return (n/1024**i).toFixed(i?1:0)+" "+["B","KB","MB","GB","TB"][i]}
export const time=(n?:number|null)=>n?new Date(n).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):"未采样"
export function newRoute(node:string,index:number):Route{return {id:"r"+Date.now().toString(36)+Math.random().toString(36).slice(2,7),node,name:node,color:COLORS[index%COLORS.length],url:node==="DIRECT"?DIRECT_URL:PROXY_URL,enabled:true,visible:index<MAX_VISIBLE}}
export function validate(cfg:Config){if(cfg.exitPolicy!==undefined&&(typeof cfg.exitPolicy!=="string"||cfg.exitPolicy.length>256||/[\r\n]/.test(cfg.exitPolicy)))throw Error("出口策略组无效");if(cfg.chartHours!==undefined&&!CHART_HOURS.includes(cfg.chartHours))throw Error("图表范围无效");if(cfg.routes.length>12)throw Error("最多 12 条线路");if(!Number.isInteger(cfg.interval)||cfg.interval<1||cfg.interval>60)throw Error("采样周期须为 1–60 分钟");if(cfg.cellularInterval!==undefined&&!SAMPLE_INTERVALS.includes(cfg.cellularInterval as SampleInterval))throw Error("蜂窝采样周期无效");for(const x of cfg.routes){if(!x.name.trim()||!x.node.trim())throw Error("线路名称不能为空");if(!/^https?:\/\/[^\s/@]+(?:[/?][^\s]*)?$/i.test(x.url)||/^[^:]+:\/\/[^/]*@/.test(x.url))throw Error("请输入有效的 HTTP/HTTPS 测试网址");if(!/^#[\da-f]{6}$/i.test(x.color))throw Error("颜色应为 #RRGGBB")}}
