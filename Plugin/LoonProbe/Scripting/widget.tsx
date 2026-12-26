import {VStack,HStack,Text,Image,Spacer,Button,Link,Script,Widget} from "scripting"
import {loadDashboard} from "./client"
import {Header,Summary,Trend,Rows,Footer,CompactRoutes,BriefExit,SamplingInterval,EmptyPanel,PanelActionLabel,panelState,hasPanelData,T1,T2,ACTION_BLUE,WARNING_TEXT} from "./views"
import {displayed,time,chartHoursOf,cellularIntervalOf,maxSampleInterval} from "./model"
import {RefreshIntent} from "./app_intents"
async function main(){
 const d=await loadDashboard()
 const fam=String(Widget.family),small=fam==="systemSmall",large=fam.includes("Large"),smallDense=small&&Number(Widget.displaySize?.height)<155
 const url=Script.createRunURLScheme("Loon Probe")
 const settingsURL=Script.createRunURLScheme("Loon Probe",{page:"settings"})
 const stamp=d.overview?.updated??d.snap?.lastRun
 const refresh=<Button intent={RefreshIntent(undefined)} buttonStyle="plain"><HStack spacing={4}>{stamp?<Text font={9} foregroundStyle={T2} lineLimit={1} monospacedDigit>{time(stamp)}</Text>:null}<Image systemName="arrow.clockwise" font={12} foregroundStyle={ACTION_BLUE}/></HStack></Button>
 const state=panelState(d)
 const action=state.kind==="setup"?undefined:refresh
 const rows=d.snap?.rows??[], count=displayed(rows).length
 let content
 if(!hasPanelData(d)){
  const label="action" in state&&state.action?<PanelActionLabel title={state.action} compact={small||!large}/>:null
  const emptyAction=small?label:label?<Link url={settingsURL}>{label}</Link>:null
  content=<VStack alignment="leading" spacing={small?4:6} padding={large?12:0} frame={{maxWidth:"infinity",maxHeight:"infinity",alignment:"topLeading"}}>
   <Header d={d} compact={small} action={action} logoLink={!small} bodyURL={!small?settingsURL:undefined}/>
   <EmptyPanel d={d} compact={small} medium={!large&&!small} action={emptyAction}/>
  </VStack>
 }else if(small) content=<VStack alignment="leading" spacing={3}>
  <Header d={d} compact/>
  <VStack alignment="leading" spacing={smallDense?2:3} padding={{top:smallDense?0:2}}><Text font={smallDense?9:10} foregroundStyle={T2} lineLimit={1} minScaleFactor={0.85}>{d.overview?.policy??"当前出口"}</Text><Text font={smallDense?15:16} fontWeight="semibold" foregroundStyle={T1} lineLimit={1} minScaleFactor={0.85} fixedSize={{horizontal:false,vertical:true}}>{d.overview?.exit==="—"?d.overview.exitNote??"—":d.overview?.exit??"—"}</Text></VStack>
  <Spacer minLength={0}/>
  <CompactRoutes rows={rows}/>
  <Spacer minLength={0}/><HStack>{d.cronInterval&&!d.error&&!d.stale?<SamplingInterval d={d} compact/>:<Text font={9} foregroundStyle={d.error?WARNING_TEXT:T2} lineLimit={1}>{d.error?(state.kind==="cached"?"离线缓存":"采样异常"):"更新"}</Text>}<Spacer minLength={0}/>{refresh}</HStack>
 </VStack>
 else if(large) content=<VStack alignment="leading" spacing={0} frame={{maxWidth:"infinity",maxHeight:"infinity",alignment:"topLeading"}}>
   <VStack alignment="leading" spacing={4} padding={{top:12,horizontal:12,bottom:7}}>
    <Header d={d} action={action} logoLink bodyURL={url}/>
    <Link url={url}><VStack alignment="leading" spacing={6}><Summary d={d} horizontalInset={2}/><Footer d={d}/>
     <Trend rows={rows} height={(count===4?97:count===3?112:count===2?132:count===1?146:95)+(count>0?2:0)+(count>0&&!d.error?15:0)} hours={chartHoursOf(d.snap?.config)} interval={maxSampleInterval(d.snap?.config)}/>
     {d.error?<Text font={9} foregroundStyle={WARNING_TEXT} lineLimit={1}>{state.kind==="cached"?"显示上次缓存":"采样暂未更新"}</Text>:null}
    </VStack></Link>
   </VStack>
   {count?<Link url={url}><Rows rows={rows} limit={4} fullBleed/></Link>:<Spacer minLength={0}/>}
 </VStack>
 else {
  // The header has a stable size; divide the actual widget height into three
  // equal bands. Give the route band extra space only for a cache warning.
  const measured=Number(Widget.displaySize?.height),height=Number.isFinite(measured)&&measured>=120?measured:168
  const headerHeight=Math.min(36,Math.max(30,Math.round(height*36/168))),section=(height-headerHeight)/3,warningExtra=d.error?Math.min(8,section/5):0
  const bodyHeight=section-warningExtra/2,routeHeight=section+warningExtra
  content=<VStack alignment="leading" spacing={0} frame={{maxWidth:"infinity",maxHeight:"infinity",alignment:"topLeading"}}>
   <VStack padding={{horizontal:10}} frame={{height:headerHeight,maxWidth:"infinity",alignment:"center"}}><Header d={d} action={action} logoLink bodyURL={url}/></VStack>
   <Link url={url}><BriefExit d={d} height={bodyHeight}/></Link>
   <Link url={url}><VStack frame={{height:bodyHeight,maxWidth:"infinity",alignment:"center"}} padding={{horizontal:8}}><Footer d={d} dense={bodyHeight<36}/></VStack></Link>
   <Link url={url}><VStack spacing={0} frame={{height:routeHeight,maxWidth:"infinity",alignment:"center"}}><CompactRoutes rows={rows} fullBleed dense={!!d.error&&routeHeight<46} status={d.error?(state.kind==="cached"?"显示上次缓存":"采样暂未更新"):undefined}/></VStack></Link>
  </VStack>
 }
 Widget.present(<VStack alignment="leading" padding={small?{horizontal:12,vertical:10}:hasPanelData(d)||large?0:9} frame={{maxWidth:"infinity",maxHeight:"infinity",alignment:"topLeading"}} widgetURL={hasPanelData(d)?url:settingsURL}>{content}</VStack>,{policy:"after",date:new Date(Date.now()+Math.max(1,d.sampleInterval??cellularIntervalOf(d.snap?.config))*60000)})
}
void main().catch(()=>{
 const d={snap:null,overview:null,error:"连接失败",connectionVerified:false};
 const url=Script.createRunURLScheme("Loon Probe",{page:"settings"}),small=String(Widget.family)==="systemSmall",large=String(Widget.family).includes("Large");
 Widget.present(<VStack alignment="leading" spacing={6} padding={12} frame={{maxWidth:"infinity",maxHeight:"infinity"}} widgetURL={url}><Header d={d} compact={small}/><EmptyPanel d={d} compact={small} medium={!large&&!small} action={<Link url={url}><PanelActionLabel title="前往设置" compact={small||!large}/></Link>}/></VStack>)
})
