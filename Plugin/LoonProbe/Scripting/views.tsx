import { VStack,HStack,ZStack,Text,Image,Spacer,RoundedRectangle,Rectangle,Capsule,PathShape,Path,Script,Link } from "scripting"
import {Dashboard,Row,ms,pct,fmtBytes,displayed,ChartHours,DEFAULT_SAMPLE_INTERVAL} from "./model"
import {chartRange,clockLabel} from "./native"
import {curveAxis,axisLabels,mergePeakMarkers,segments,drawLine,styles} from "./chart"
export const T1={light:"#1C1C1E",dark:"#FFFFFF"},T2={light:"#6E6E73",dark:"#98989F"},CARD={light:"#F2F2F7",dark:"#2C2C2E"}
export const BLUE="#007AFF",GREEN="#34C759",PURPLE="#AF52DE",ORANGE="#FF9500",RED="#FF3B30";
// Semantic foregrounds are kept independent from the user's configured route hue.
export const ACTION_BLUE={light:"#0066CC",dark:"#64B5FF"}
export const STATUS_GREEN={light:"#197A36",dark:"#30D158"}
export const STATUS_RED={light:"#C52E27",dark:"#FF6961"}
export const WARNING_TEXT={light:"#906000",dark:"#FFD60A"}
const TEAL="#30B0C7",METRIC_GRAY=T2;
const textStyle={lineLimit:1,minScaleFactor:0.65}
const routeNameStyle={lineLimit:1,minScaleFactor:0.85}
const LINEGRID={light:"#E5E5EA",dark:"#343438"},MAJORGRID={light:"#D1D1D6",dark:"#48484A"},MARKER_BORDER={light:"#FFFFFF",dark:"#1C1C1E"}
// The same line pattern in the chart and route table.
const SWATCH_WIDTH=26
const CARD_INSET={horizontal:10,vertical:8},CARD_RADIUS=12
function Swatch({color,index}:{color:string,index:number}){
 return <PathShape frame={{width:SWATCH_WIDTH,height:6}} fill="clear" stroke={{shapeStyle:routeGraphicColor(color),strokeStyle:{lineWidth:1.35,lineCap:"round",dash:styles[index%4],lineJoin:"round"}}} draw={(p:any,s:any)=>{p.move({x:1,y:s.height/2});p.addLine({x:s.width-1,y:s.height/2})}}/>
}
// Keep connection state separate from empty chart and sampling states.
export function panelState(d:Dashboard){
 if(d.error==="请先设置 MCP Key")return {kind:"setup",badge:"未配置",icon:"key",title:"尚未连接 Loon",detail:"请在设置中填写 MCP Key 和端口。",shortDetail:"填写 MCP Key 和端口",action:"前往设置"} as const
 if(!d.overview){
  if(d.error&&/MCP Key 或权限不正确/.test(d.error))return {kind:"auth",badge:"授权失败",icon:"lock",title:"MCP 授权失败",detail:"请检查 MCP Key 和授权权限。",shortDetail:"检查 Key 和授权权限",action:"前往设置"} as const
  if(!d.error&&d.connectionVerified!==false)return {kind:"loading",badge:"连接中",icon:"arrow.clockwise",title:"正在连接 Loon",detail:"正在读取当前状态。",shortDetail:"正在读取状态",action:""} as const
  return {kind:"offline",badge:"未连接",icon:"wifi.slash",title:"无法连接 Loon",detail:"请确认 Loon VPN、MCP 服务及端口。",shortDetail:"检查 VPN 和 MCP 设置",action:"前往设置"} as const
 }
 if(d.connectionVerified===false)return {kind:"cached",badge:"离线缓存"} as const
 if(d.error||d.stale)return {kind:"warning",badge:"采样异常"} as const
 return {kind:"live",badge:d.overview.mode} as const
}
export function hasPanelData(d:Dashboard){return !!d.overview&&panelState(d).kind!=="setup"}
// Preserve the route hue, but ensure the small text is readable on both card backgrounds.
function adjustedRouteColor(color:string,minimum:number){
 if(!/^#[0-9a-f]{6}$/i.test(color))return T1
 const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16))
 const lum=(v:number[])=>v.map(n=>{const x=n/255;return x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4}).reduce((a,x,i)=>a+x*[0.2126,0.7152,0.0722][i],0)
 const contrast=(a:number[],b:number[])=>{const l=lum(a),r=lum(b);return (Math.max(l,r)+0.05)/(Math.min(l,r)+0.05)}
 const adjusted=(bg:number[],toward:number)=>{
  // Mix toward neutral black/white by the smallest increment that achieves the required ratio.
  let v=rgb
  for(let step=0;step<=100;step++){v=rgb.map(n=>Math.round(n+(toward-n)*step/100));if(contrast(v,bg)>=minimum)break}
  return "#"+v.map(n=>n.toString(16).padStart(2,"0")).join("").toUpperCase()
 }
 return {light:adjusted([242,242,247],0),dark:adjusted([44,44,46],255)}
}
export function routeHeaderColor(color:string){return adjustedRouteColor(color,4.5)}
export function routeGraphicColor(color:string){return adjustedRouteColor(color,3)}
const STATE_HINT={light:"#6E6E73",dark:"#98989F"}
const STATE_BLUE=ACTION_BLUE
export function EmptyPanel({d,compact=false,medium=false,action}:{d:Dashboard,compact?:boolean,medium?:boolean,action?:any}){
 const state=panelState(d)
 if(!("title" in state))return null
 const tight=compact||medium
 return <VStack alignment="center" spacing={tight?5:8} padding={{horizontal:compact?5:14,vertical:tight?4:14}} frame={{maxWidth:"infinity",maxHeight:"infinity",alignment:"center"}}>
  <Image systemName={state.icon} font={compact?20:medium?19:31} foregroundStyle={STATE_HINT}/>
  <Text font={compact?12:medium?14:17} fontWeight="semibold" foregroundStyle={T1} lineLimit={2} minScaleFactor={0.8} multilineTextAlignment="center">{state.title}</Text>
  <Text font={compact?10:11} foregroundStyle={T2} lineLimit={2} minScaleFactor={0.85} multilineTextAlignment="center">{compact?state.shortDetail:state.detail}</Text>
  {state.action&&action?action:null}
 </VStack>
}
export function PanelActionLabel({title,compact=false}:{title:string,compact?:boolean}){
 return <HStack spacing={4} padding={{horizontal:compact?8:12,vertical:compact?5:7}} background={<Capsule fill={CARD}/>}><Text font={compact?10:12} fontWeight="semibold" foregroundStyle={STATE_BLUE} lineLimit={1}>{title}</Text><Image systemName="chevron.right" font={compact?8:10} foregroundStyle={STATE_BLUE}/></HStack>
}
function ChartEmpty({title,detail,height}:{title:string,detail:string,height:number}){
 return <VStack alignment="center" spacing={5} frame={{maxWidth:"infinity",height:height+20,alignment:"center"}}>
   <Image systemName="chart.xyaxis.line" font={19} foregroundStyle={T2}/>
   <Text font={12} fontWeight="semibold" foregroundStyle={T1}>{title}</Text>
   <Text font={10} foregroundStyle={T2} lineLimit={2} multilineTextAlignment="center">{detail}</Text>
 </VStack>
}
export function Header(p:{d:Dashboard,action?:any,compact?:boolean,logoLink?:boolean,bodyURL?:string}){
 const {d}=p, state=panelState(d)
 const logo=<Image filePath={Path.join((Script as any).directoryPath??(Script as any).directory,"assets","Loon.png")} resizable frame={{width:21,height:21}}/>
 const title=<Text font={16} fontWeight="bold" foregroundStyle={T1} {...textStyle}>Loon Probe</Text>
 return <HStack spacing={5}>
   {p.logoLink?<Link url="loon://">{logo}</Link>:logo}
   {!p.compact?(p.bodyURL?<Link url={p.bodyURL}>{title}</Link>:title):null}
   <Image systemName="circle.fill" font={6} foregroundStyle={state.kind==="live"?GREEN:state.kind==="loading"?T2:STATUS_RED} accessibilityLabel={state.kind==="live"?"Loon 已连接":state.badge}/>
   {!p.compact&&state.kind==="live"&&d.cronInterval?<SamplingInterval d={d} header/>:null}
   <Spacer minLength={0}/>
   <Text font={10} fontWeight="semibold" foregroundStyle={state.kind==="live"?ACTION_BLUE:T2} lineLimit={1} minScaleFactor={0.85} padding={{vertical:3,horizontal:6}} background={<Capsule fill={CARD}/>}>{state.badge}</Text>
   {p.action??null}
 </HStack>
}
function Stat(p:{label:string,value:string,color?:string,icon?:string,dense?:boolean}){
 return <VStack alignment="center" spacing={p.dense?2:3} frame={{maxWidth:"infinity",alignment:"center"}}>
  <HStack spacing={3}>{p.icon?<Image systemName={p.icon} font={9} foregroundStyle={p.color??T2}/>:null}<Text {...textStyle} font={9} foregroundStyle={T2}>{p.label}</Text></HStack>
  <Text lineLimit={1} minScaleFactor={0.8} font={14} fontWeight="semibold" monospacedDigit foregroundStyle={T1} frame={{height:17}}>{p.value}</Text>
 </VStack>
}
export function latencyColor(n:number|null|undefined,failed=false,reused=false){
 if(reused||(!failed&&(n==null||!Number.isFinite(n)||n<0)))return METRIC_GRAY
 if(failed||n! >= 250)return STATUS_RED
 if(n! >= 150)return WARNING_TEXT
 return STATUS_GREEN
}
function exitValues(d:Dashboard){
 const o=d.overview,r=o?.exitReading??d.snap?.rows.find(x=>x.node===o?.exit&&x.enabled)
 const reused=o?.exitReading?.reused===true
 const failed=r?.lastMs==null&&!!r?.count&&!reused
 const tcp=reused?"复用":failed?"失败":ms(r?.lastMs)
 const webMeasured=o?.exitReading?.webMeasured===true,webMs=o?.exitReading?.webMs,webFailed=webMeasured&&webMs==null
 const web=webMeasured?(webFailed?"失败":ms(webMs)):"—"
 return {o,tcp,web,tcpColor:latencyColor(r?.lastMs,failed,reused),webColor:latencyColor(webMeasured?webMs:undefined,webFailed)}
}
function Metrics({tcp,web,tcpColor,webColor,compact=false,dense=false}:{tcp:string,web:string,tcpColor:any,webColor:any,compact?:boolean,dense?:boolean}){
 const rowHeight=compact?(dense?15:20):23
 const label=(t:string)=><Text font={10} foregroundStyle={T2} {...textStyle} frame={{height:rowHeight,alignment:"leading"}}>{t}</Text>
 const value=(t:string,color:any)=><Text font={compact?(dense?13:16):19} fontWeight="semibold" foregroundStyle={color} monospacedDigit {...textStyle} frame={{height:rowHeight,alignment:"trailing"}}>{t}</Text>
 return <HStack spacing={6} frame={{maxWidth:"infinity",alignment:"trailing"}}>
  <VStack alignment="leading" spacing={3}>{label("TCP")}{label("Web")}</VStack>
  <VStack alignment="trailing" spacing={3}>{value(tcp,tcpColor)}{value(web,webColor)}</VStack>
 </HStack>
}
export function SamplingInterval({d,compact=false,header=false}:{d:Dashboard,compact?:boolean,header?:boolean}){
 const interval=d.cronInterval;if(!interval||d.error||d.stale)return null;
 const size=header?9:compact?8:10;
 return <HStack spacing={3} fixedSize={header?{horizontal:true,vertical:false}:undefined} layoutPriority={header?1:undefined} accessibilityLabel={(interval.wifi?"Wi-Fi":"蜂窝网络或未知网络")+"采样周期 "+interval.minutes+" 分钟"}>
  <Image systemName={interval.wifi?"wifi":"cellularbars"} font={size} foregroundStyle={T2}/>
  <Text font={size} foregroundStyle={T2} monospacedDigit lineLimit={1} minScaleFactor={0.75}>{interval.minutes+" min"}</Text>
 </HStack>
}
// Keep the exit data visually on the widget surface and use one shared hairline.
function ExitSection({children}:{children:any}){
 return <VStack alignment="leading" spacing={3} frame={{maxWidth:"infinity",alignment:"leading"}}>
  {children}
  <Rectangle fill={LINEGRID} frame={{maxWidth:"infinity",height:0.55}} accessibilityHidden/>
 </VStack>
}
// Medium and large share an exit layout; only the available space and
// typography differ. Keep the policy and node text together, centered alongside
// the two metric stacks, instead of forcing the text into separate metric rows.
function ExitContent({d,medium=false,dense=false,compact=false,horizontalInset=1,detail=false}:{d:Dashboard,medium?:boolean,dense?:boolean,compact?:boolean,horizontalInset?:number,detail?:boolean}){
 const {o,tcp,web,tcpColor,webColor}=exitValues(d)
 return <HStack alignment="center" spacing={medium?8:10} padding={{horizontal:horizontalInset,vertical:medium?0:6}} frame={{maxWidth:"infinity",maxHeight:medium?"infinity":undefined,alignment:"leading"}}>
  <VStack alignment="leading" spacing={medium?(dense?2:3):4} frame={{maxWidth:"infinity",alignment:"leading"}} offset={medium?{x:0,y:dense?-1:-1.5}:undefined}>
   <Text font={medium?10:11} foregroundStyle={T2} lineLimit={detail?undefined:1} minScaleFactor={detail?1:0.85} fixedSize={{horizontal:false,vertical:true}}>{o?.policy??(medium?"当前出口":"当前策略出口")}</Text>
   <Text font={medium?(dense?14:16):17} fontWeight="semibold" foregroundStyle={T1} lineLimit={detail?undefined:1} minScaleFactor={detail?1:0.85} fixedSize={{horizontal:false,vertical:true}}>{o?.exit==="—"?o.exitNote??"—":o?.exit??"—"}</Text>
  </VStack>
  <VStack alignment="trailing" frame={{width:medium?(dense?93:105):compact?93:105}}><Metrics {...{tcp,web,tcpColor,webColor,dense}} compact={medium||compact}/></VStack>
 </HStack>
}
export function Summary({d,compact=false,horizontalInset=1,detail=false}:{d:Dashboard,compact?:boolean,horizontalInset?:number,detail?:boolean}){
 return <ExitSection><ExitContent d={d} compact={compact} horizontalInset={horizontalInset} detail={detail}/></ExitSection>
}
export function Trend({rows,height=86,interval=DEFAULT_SAMPLE_INTERVAL,hours=6,detail=false}:{rows:Row[],height?:number,interval?:number,hours?:ChartHours,detail?:boolean}){
 const visible=displayed(rows)
 const {start,end,span}=chartRange(visible,Date.now(),hours)
 if(!visible.length)return <ChartEmpty title="暂无展示线路" detail="在设置中启用线路并开启面板展示。" height={height}/>

 const source=(r:Row)=>r.rawPoints??r.points
 const series=visible.map(r=>source(r).filter(p=>p[0]>=start&&p[0]<=end).map(p=>p[1]))
 const data=series.flat().filter((n):n is number=>n!==null&&Number.isFinite(n)&&n>=0)
 if(!data.length)return <ChartEmpty title={visible.some(r=>r.count>0||(r.incomplete??0)>0)?"暂无有效延迟":"等待首次采样"} detail={visible.some(r=>r.count>0||(r.incomplete??0)>0)?"所选时段内没有成功的 TCP 测速记录。":"采样完成后将显示延迟走势。"} height={height}/>
 const scale=curveAxis(visible.map(r=>r.points.filter(p=>p[0]>=start&&p[0]<=end).map(p=>p[1]))),pad=5
 const domain=scale.high-scale.low
 const fmt=(v:number)=>String(Math.round(v*10)/10)
 const axisWidth=Math.max(28,Math.ceil(fmt(scale.high).length*5.5+6)),axisGap=2
 const plotStart=axisWidth+axisGap+pad
 const labels=axisLabels(scale.ticks,height,pad)
 function xAt(t:number,width:number){return pad+Math.max(0,Math.min(1,(t-start)/span))*(width-2*pad)}
 function peakMarkers(r:Row){
  const inside=new Map<number,number>(),overflow=new Map<number,number>(),plotted=new Map(r.points)
  for(const [t,v] of r.spikePoints??[]){if(t<start||t>end)continue;if(v>scale.high)overflow.set(t,v);else if(plotted.get(t)!==v)inside.set(t,v)}
  // Even a raw peak hidden by the median may exceed the displayed y range.
  for(const [t,v] of source(r)){if(t>=start&&t<=end&&v!==null&&Number.isFinite(v)&&v>scale.high)overflow.set(t,v)}
  return {inside:[...inside.entries()] as [number,number][],overflow:[...overflow.entries()] as [number,number][]}
 }
 function groups(r:Row,size:any){return segments(r.points.filter(p=>p[0]>=start&&p[0]<=end),(t,v)=>({x:xAt(t,size.width),y:pad+(1-Math.max(0,Math.min(1,(v-scale.low)/domain)))*(size.height-2*pad)}),Math.max(30,interval*2)*60000)}
 return <VStack alignment="leading" spacing={4}>
 <ZStack frame={{maxWidth:"infinity",height:height}}>
  {/* Transparent chart; every grid rule begins to the right of the labels. */}
  <PathShape fill="clear" stroke={{shapeStyle:LINEGRID,strokeStyle:{lineWidth:0.45,lineCap:"round"}}} draw={(path:any,size:any)=>{
   for(const tick of scale.ticks){if(labels.includes(tick))continue;const y=pad+(1-(tick-scale.low)/domain)*(size.height-2*pad);path.move({x:plotStart,y});path.addLine({x:size.width-pad,y})}
  }}/>
  <PathShape fill="clear" stroke={{shapeStyle:LINEGRID,strokeStyle:{lineWidth:0.5,lineCap:"round",dash:[2,2]}}} draw={(path:any,size:any)=>{
   for(const f of [.25,.5,.75]){const x=plotStart+f*(size.width-pad-plotStart);path.move({x,y:pad});path.addLine({x,y:size.height-pad})}
  }}/>
  <PathShape fill="clear" stroke={{shapeStyle:MAJORGRID,strokeStyle:{lineWidth:0.6,lineCap:"round"}}} draw={(path:any,size:any)=>{
   for(const tick of labels){const y=pad+(1-(tick-scale.low)/domain)*(size.height-2*pad);path.move({x:plotStart,y});path.addLine({x:size.width-pad,y})}
  }}/>
  <HStack alignment="top" spacing={axisGap} frame={{maxWidth:"infinity",height:height}}>
   <VStack alignment="trailing" spacing={0} frame={{width:axisWidth,height:height,alignment:"topTrailing"}}>
    {labels.flatMap((tick,i)=>{
     const item=<Text key={"label-"+i} font={9} monospacedDigit foregroundStyle={T2} frame={{width:axisWidth,height:10,alignment:"trailing"}}>{fmt(tick)}</Text>
     if(i===labels.length-1)return [item]
     const gap=Math.max(0,(tick-labels[i+1])/domain*(height-2*pad)-10)
     return gap>0.01?[item,<Spacer key={"gap-"+i} frame={{height:gap}}/>]:[item]
    })}
   </VStack>
   <ZStack frame={{maxWidth:"infinity",height:height}} clipped>
    {visible.map((r,i)=><PathShape key={"line-"+r.id} fill="clear" stroke={{shapeStyle:routeGraphicColor(r.color),strokeStyle:{lineWidth:1.35,lineCap:"round",lineJoin:"round",dash:styles[i]}}} draw={(path:any,s:any)=>{drawLine(path,groups(r,s))}}/>)}
    {visible.map(r=><PathShape key={"marker-"+r.id} fill={routeGraphicColor(r.color)} stroke={{shapeStyle:MARKER_BORDER,strokeStyle:{lineWidth:0.7}}} draw={(path:any,s:any)=>{
     const all=groups(r,s).flat(),latest=r.points.filter(p=>p[0]>=start&&p[0]<=end).slice(-1)[0],validLatest=latest&&latest[1]!==null&&Number.isFinite(latest[1]),dots=all.length<=12?all:validLatest?all.slice(-1):[]
     for(let i=0;i<dots.length;i++){const p=dots[i],isLatest=validLatest&&i===dots.length-1;if(isLatest&&Number(latest[1])>scale.high)continue;const radius=isLatest?2.05:1.2;path.addEllipse({x:p.x-radius,y:p.y-radius,width:radius*2,height:radius*2})}
    }}/>)}
    {visible.filter(r=>peakMarkers(r).inside.length>0).map(r=><PathShape key={"peak-"+r.id} fill={routeGraphicColor(r.color)} stroke={{shapeStyle:MARKER_BORDER,strokeStyle:{lineWidth:0.65}}} draw={(path:any,size:any)=>{
      for(const [t,v] of mergePeakMarkers(peakMarkers(r).inside,span,Math.max(1,size.width-2*pad))){const x=xAt(t,size.width),y=pad+(1-Math.max(0,Math.min(1,(v-scale.low)/domain)))*(size.height-2*pad),radius=1.65;path.addEllipse({x:x-radius,y:y-radius,width:radius*2,height:radius*2})}
    }}/>)}
    {visible.filter(r=>peakMarkers(r).overflow.length>0).map(r=><PathShape key={"overflow-"+r.id} fill={routeGraphicColor(r.color)} stroke={{shapeStyle:MARKER_BORDER,strokeStyle:{lineWidth:0.5}}} draw={(path:any,size:any)=>{
      const width=Math.max(1,size.width-2*pad),peaks=peakMarkers(r).overflow,latest=r.points.filter(p=>p[0]>=start&&p[0]<=end).slice(-1)[0]
      const clipped=latest&&latest[1]!==null&&Number.isFinite(latest[1])&&latest[1]>scale.high
      const selected=clipped?[...mergePeakMarkers(peaks.filter(([t])=>Math.abs(t-latest[0])>=span*9/width),span,width),latest as [number,number]]:mergePeakMarkers(peaks,span,width)
      for(const [t,v] of selected){const x=xAt(t,size.width),y=pad+(1-Math.max(0,Math.min(1,(v-scale.low)/domain)))*(size.height-2*pad),top=Math.max(1,y-3),bottom=Math.min(size.height-1,y+2.5);path.move({x,y:top});path.addLine({x:x-2.75,y:bottom});path.addLine({x:x+2.75,y:bottom});path.addLine({x,y:top})}
    }}/>)}
   </ZStack>
  </HStack>
 </ZStack>
 <HStack spacing={0} padding={{trailing:pad}}><Spacer frame={{width:plotStart}}/><Text font={9} foregroundStyle={T2}>{clockLabel(start,span)}</Text><Spacer minLength={0}/><Text font={9} foregroundStyle={T2}>{clockLabel((start+end)/2,span)}</Text><Spacer minLength={0}/><Text font={9} foregroundStyle={T2}>{clockLabel(end,span)}</Text></HStack>

 {detail?<Text font={10} foregroundStyle={T2}>▲ 超出纵轴的峰值 · ● 实测点</Text>:null}
 </VStack>
}
const routeIncomplete=(r:Row)=>typeof r.lastStatus==="string"&&r.lastStatus.startsWith("未完成")
const routeValue=(r:Row)=>routeIncomplete(r)?"采样失败":r.lastMs==null&&r.count?"失败":ms(r.lastMs)
const routeValueColor=(r:Row)=>routeIncomplete(r)?WARNING_TEXT:r.lastMs==null&&r.count?STATUS_RED:T1
export function Rows({rows,limit=4,fullBleed=false,detail=false}:{rows:Row[],limit?:number,fullBleed?:boolean,detail?:boolean}){
 const items=displayed(rows).slice(0,limit)
 if(!items.length)return null
 return <VStack spacing={items.length===4?4:6} padding={fullBleed?{horizontal:22,top:9,bottom:12}:CARD_INSET} frame={{maxWidth:"infinity",maxHeight:fullBleed?"infinity":undefined,alignment:"topLeading"}} background={<RoundedRectangle cornerRadius={fullBleed?0:CARD_RADIUS} fill={CARD}/>}>
   <HStack spacing={4}><Text font={10} foregroundStyle={T2} frame={{maxWidth:"infinity",alignment:"leading"}}>线路</Text><Text font={9} foregroundStyle={T2} frame={{width:48,alignment:"trailing"}}>TCP</Text><Text font={9} foregroundStyle={T2} frame={{width:43,alignment:"trailing"}}>抖动</Text><Text font={9} foregroundStyle={T2} frame={{width:44,alignment:"trailing"}}>失败率</Text></HStack>
   {items.map((r,i)=><HStack key={r.id} spacing={4}>
    <HStack spacing={4} frame={{maxWidth:"infinity",alignment:"leading"}}><Swatch color={r.color} index={i}/><Text font={12} fontWeight="semibold" foregroundStyle={T1} lineLimit={detail?undefined:1} minScaleFactor={detail?1:0.85} fixedSize={{horizontal:false,vertical:true}} accessibilityLabel={r.name}>{r.name}</Text></HStack>
    <Text font={11} monospacedDigit fontWeight="semibold" foregroundStyle={routeValueColor(r)} frame={{width:48,alignment:"trailing"}} {...textStyle}>{routeValue(r)}</Text>
    <Text font={11} monospacedDigit foregroundStyle={T2} frame={{width:43,alignment:"trailing"}} {...textStyle}>{ms(r.jitter)}</Text>
    <Text font={11} monospacedDigit foregroundStyle={(r.failureRate??0)>0?STATUS_RED:T1} frame={{width:44,alignment:"trailing"}} {...textStyle}>{pct(r.failureRate)}</Text>
   </HStack>)}
 </VStack>
}
export function Footer({d,dense=false}:{d:Dashboard,dense?:boolean}){
 const o=d.overview
 return <HStack spacing={5} padding={{horizontal:2,vertical:dense?1:2}}><Stat dense={dense} label="下载" icon="arrow.down.circle.fill" color={BLUE} value={fmtBytes(o?.down)}/><Stat dense={dense} label="上传" icon="arrow.up.circle.fill" color={TEAL} value={fmtBytes(o?.up)}/><Stat dense={dense} label="活跃请求" icon="link" color={ORANGE} value={o?.active==null?"—":String(o.active)}/><Stat dense={dense} label="内存" icon="memorychip" color={PURPLE} value={fmtBytes(o?.mem)}/></HStack>
}

export function CompactRoutes({rows,fullBleed=false,status,dense=false}:{rows:Row[],fullBleed?:boolean,status?:string,dense?:boolean}){
 const items=displayed(rows)
 if(fullBleed)return <VStack spacing={2} padding={{horizontal:12,vertical:status?2:4}} frame={{maxWidth:"infinity",maxHeight:"infinity",alignment:"center"}} background={<RoundedRectangle cornerRadius={0} fill={CARD}/>}>
  {items.length?<HStack spacing={6}>{items.map(r=><VStack key={r.id} alignment="center" spacing={dense?1:2} frame={{minWidth:0,maxWidth:"infinity",alignment:"center"}}>
   <Text font={10} fontWeight="semibold" foregroundStyle={routeHeaderColor(r.color)} {...routeNameStyle} accessibilityLabel={r.name}>{r.name}</Text>
   <Text font={dense?13:14} fontWeight="semibold" monospacedDigit foregroundStyle={routeValueColor(r)} {...textStyle}>{routeValue(r)}</Text>
  </VStack>)}</HStack>:<HStack spacing={5} frame={{maxWidth:"infinity",alignment:"leading"}}><Image systemName="plus.circle" font={11} foregroundStyle={ACTION_BLUE}/><Text font={10} foregroundStyle={T2}>暂无展示线路</Text></HStack>}
  {status?<Text font={9} foregroundStyle={WARNING_TEXT} lineLimit={1} frame={{maxWidth:"infinity",alignment:"center"}}>{status}</Text>:null}
 </VStack>
 if(!items.length)return <HStack spacing={5} padding={6} frame={{maxWidth:"infinity",alignment:"leading"}} background={<RoundedRectangle cornerRadius={8} fill={CARD}/>}><Image systemName="plus.circle" font={11} foregroundStyle={ACTION_BLUE}/><Text font={10} foregroundStyle={T2}>暂无展示线路</Text></HStack>
 return <VStack spacing={4}>{items.map(r=><HStack key={r.id} spacing={4}><Text font={11} fontWeight="semibold" foregroundStyle={routeHeaderColor(r.color)} {...routeNameStyle} fixedSize={{horizontal:false,vertical:true}} accessibilityLabel={r.name}>{r.name}</Text><Spacer minLength={0}/><Text font={11} fontWeight="semibold" monospacedDigit foregroundStyle={routeValueColor(r)} lineLimit={1} fixedSize={{horizontal:true,vertical:true}} layoutPriority={1}>{routeValue(r)}</Text></HStack>)}</VStack>
}
export function BriefExit({d,height=46}:{d:Dashboard,height?:number}){
 const dense=height<44
 return <VStack alignment="leading" spacing={0} frame={{maxWidth:"infinity",height,alignment:"center"}}>
  <ExitContent d={d} medium dense={dense} horizontalInset={14}/>
  <Rectangle fill={LINEGRID} frame={{maxWidth:"infinity",height:0.55}} padding={{horizontal:14}} accessibilityHidden/>
 </VStack>
}
