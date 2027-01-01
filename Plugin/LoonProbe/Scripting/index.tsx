import {Navigation,NavigationStack,Script,ScrollView,VStack,HStack,Text,Image,Spacer,Button,SecureField,TextField,Toggle,Picker,RoundedRectangle,useState,useEffect,Widget} from "scripting"
import {hasKey,saveKey,localPort,localConfig,cached,loadDashboard,discover,listExitGroups,saveConfig,probeNow,clearHistory,cronMode,cronStatus,cronPhase,cronLabel,cronUpdateRecommended,enableCron,disableCron,checkCron,renewCronKey,installCronPlugin,updateCronPlugin,openCronPlugin} from "./client"
import {Config,Dashboard,Route,Row,COLORS,newRoute,pct,time,MAX_VISIBLE,displayed,CHART_HOURS,ChartHours,chartHoursOf,chartBucket,parseMcpPort,DEFAULT_MCP_PORT,SAMPLE_INTERVALS,DEFAULT_SAMPLE_INTERVAL,sampleIntervalOf,DEFAULT_CELLULAR_INTERVAL,cellularIntervalOf,maxSampleInterval} from "./model"
import {Header,Summary,Trend,Rows,Footer,EmptyPanel,panelState,hasPanelData,PanelActionLabel,routeHeaderColor,T1,T2,CARD,BLUE,ACTION_BLUE,STATUS_GREEN,STATUS_RED,WARNING_TEXT} from "./views"
import {MonitorAutosave,SaveState,DraftRecord,recoverDraft,sameConfig} from "./autosave"
const DRAFT_KEY="loon-probe-monitor-draft-v1"
let activeAutosave:MonitorAutosave|null=null
let activeWork:Promise<void>|null=null
const err=(e:unknown)=>e instanceof Error?e.message:"操作失败";
function Card({children,title,accessory}:{children:any,title:string,accessory?:any}){
 const heading=<Text font={17} fontWeight="semibold" foregroundStyle={T1}>{title}</Text>
 return <VStack alignment="leading" spacing={10} padding={13} frame={{maxWidth:"infinity",alignment:"leading"}} background={<RoundedRectangle cornerRadius={14} fill={CARD}/>} >{accessory?<HStack spacing={6}>{heading}<Spacer minLength={0}/>{accessory}</HStack>:heading}{children}</VStack>
}
type ConnectionState="missing"|"unverified"|"testing"|"verified"|"failed"
function ConnectionIndicator({state}:{state:ConnectionState}){
 const states={missing:{symbol:"key.fill",color:WARNING_TEXT,label:"尚未设置 Key"},unverified:{symbol:"clock",color:T2,label:"连接待验证"},testing:{symbol:"ellipsis.circle",color:T2,label:"正在验证连接"},verified:{symbol:"checkmark.circle.fill",color:STATUS_GREEN,label:"连接已验证"},failed:{symbol:"exclamationmark.circle.fill",color:STATUS_RED,label:"最近连接验证或保存失败"}} as const
 const s=states[state];
 return <Image systemName={s.symbol} font={15} foregroundStyle={s.color} accessibilityLabel={s.label}/>
}
const fieldLabel=(label:string)=><Text font={14} foregroundStyle={T1} frame={{width:44,alignment:"leading"}} accessibilityHidden>{label}</Text>
const note=(t:string)=> <Text font={12} foregroundStyle={T2}>{t}</Text>
// Only ordinary stacks, with explicit row heights and identical flexible
// cells. Avoid GeometryReader inside a vertical ScrollView: its reported
// height can collapse even while its drawn children overflow the card.
function HistoryTable({rows}:{rows:Row[]}){
 const active=rows.filter(r=>r.enabled);
 if(!active.length)return note("暂无监测线路")
 const latency=(n:number|null)=>n==null?"—":String(Math.round(n));
 const metrics=[
  {label:"最高 ms",value:(r:Row)=>latency(r.max)},{label:"最低 ms",value:(r:Row)=>latency(r.min)},
  {label:"P50 ms",value:(r:Row)=>latency(r.median)},{label:"P95 ms",value:(r:Row)=>latency(r.p95)},
  {label:"抖动 ms",value:(r:Row)=>latency(r.jitter)},{label:"失败率",value:(r:Row)=>pct(r.failureRate)},
  {label:"采样成功次数",value:(r:Row)=>String(r.count-r.failed)},{label:"采样失败次数",value:(r:Row)=>String(r.failed+(r.incomplete??0))}
 ]
 const groups=Array.from({length:Math.ceil(active.length/4)},(_,i)=>active.slice(i*4,i*4+4));
 const headHeight=26,rowHeight=21,gap=5
 const label=(text:string)=><Text font={11} foregroundStyle={T2} lineLimit={1} minScaleFactor={0.8} frame={{width:68,alignment:"leading"}}>{text}</Text>
 const cellFrame={minWidth:0,maxWidth:"infinity",alignment:"center"} as const
 const value=(id:string,text:string,color:any=T1)=><Text key={id} font={12} foregroundStyle={text==="—"?T2:color} monospacedDigit lineLimit={1} minScaleFactor={0.7} frame={cellFrame}>{text}</Text>
 // The outer HStack owns its fixed height; the child Text frames only
 // establish width. Each row therefore contributes height to the parent.
 const row=(name:string,cells:any[],height=rowHeight)=><HStack key={name} spacing={gap} frame={{height}}>{label(name)}{cells}</HStack>
 return <VStack alignment="leading" spacing={12}>
  {groups.map((group,i)=>{
   const longNames=group.some(r=>Array.from(r.name).length>10);
   const hasStatus=group.some(r=>!!r.lastStatus&&r.lastStatus!=="TCP");
   return <VStack key={"history-"+i} alignment="leading" spacing={0}>
    {row("线路",group.map(r=><Text key={r.id} font={11} fontWeight="semibold" foregroundStyle={routeHeaderColor(r.color)} lineLimit={longNames?2:1} minScaleFactor={0.85} accessibilityLabel={r.name} frame={cellFrame}>{r.name}</Text>),longNames?34:headHeight)}
    {metrics.map(m=>row(m.label,group.map(r=>value(r.id,m.value(r)))))}
    {row("最新时间",group.map(r=>value(r.id,r.lastAt?time(r.lastAt):"未采样",T2)))}
    {row("最后失败时间",group.map(r=>value(r.id,r.lastFailedAt!=null?time(r.lastFailedAt):"—",T2)))}
    {hasStatus?row("最新状态",group.map(r=>value(r.id,r.lastStatus&&r.lastStatus!=="TCP"?String(r.lastStatus).startsWith("未完成")?"采样失败":String(r.lastStatus):"—",r.lastStatus==="TCP 失败"?STATUS_RED:WARNING_TEXT))):null}
   </VStack>
  })}
 </VStack>
}
function Main(){
 const [key,setKey]=useState("")
 const [portText,setPortText]=useState(String(localPort()))
 const [ready,setReady]=useState(hasKey())
 const [d,setD]=useState<Dashboard>(hasKey()?cached():{snap:null,overview:null,connectionVerified:false,error:"请先设置 MCP Key"})
 const savedConfig=localConfig(),restoredConfig=recoverDraft(savedConfig,Storage.get<DraftRecord>(DRAFT_KEY))
 const [cfg,setCfg]=useState<Config>(restoredConfig)
 const [nodes,setNodes]=useState<string[]>(["DIRECT"])
 const [exitGroups,setExitGroups]=useState<string[]>([])
 const [candidate,setCandidate]=useState("DIRECT")
 const [notice,setNotice]=useState("")
 const [busy,setBusy]=useState(false)
 const [actionLock]=useState({busy:false})
 const [showSettings,setShowSettings]=useState(Script.queryParameters?.page==="settings"||!ready||!sameConfig(savedConfig,restoredConfig))
 const [expanded,setExpanded]=useState<string|null>(null)
 const [confirmReset,setConfirmReset]=useState(false)
 const [background,setBackground]=useState(cronMode())
 const [backgroundStatus,setBackgroundStatus]=useState(cronStatus())
 const [statusRead,setStatusRead]=useState<{pending:boolean,error?:boolean}>({pending:false})
 const [statusCheck]=useState({generation:0})
 const [saveState,setSaveState]=useState<SaveState>({phase:sameConfig(savedConfig,restoredConfig)?"idle":"pending"})
 const [autosave]=useState(new MonitorAutosave(savedConfig,restoredConfig,saveConfig,setCfg,snap=>{setD(v=>({...v,snap}));try{Widget.reloadAll()}catch{}},setSaveState,record=>{try{Storage.set(DRAFT_KEY,record)}catch{}}))
 const [connection,setConnection]=useState<ConnectionState>(ready?"unverified":"missing")
 activeAutosave=autosave
 const edit=(change:(cfg:Config)=>Config,delay=0)=>{if(!actionLock.busy)autosave.edit(change,delay)}
 const rows=d.snap?.rows??[]
 const phase=cronPhase(), confirmed=phase==="running", pending=phase==="pending"||phase==="awaiting"
 useEffect(()=>{if(ready)void work(reload);else autosave.resume();if(showSettings)void refreshSettingsStatus()},[])
 function update(id:string,patch:Partial<Route>,delay=0){
 const current=autosave.current,next=current.routes.map(r=>r.id===id?{...r,...patch}:r)
 const previousCount=current.routes.filter(r=>r.enabled&&r.visible).length, nextCount=next.filter(r=>r.enabled&&r.visible).length
 if(nextCount>MAX_VISIBLE&&nextCount>previousCount){setNotice("最多同时展示 4 条线路，请先关闭其他线路的展示");return}
 edit(v=>({...v,routes:next}),delay)
}
 function add(n:string){const current=autosave.current;if(!n.trim()||current.routes.length>=12){setNotice("请选择节点，最多 12 条线路");return};const route={...newRoute(n.trim(),current.routes.length),visible:displayed(current.routes).length<MAX_VISIBLE};edit(v=>({...v,routes:[...v.routes,route]}));setExpanded(route.id)}
 async function refreshSettingsStatus(){
  if(!cronMode()||!hasKey())return;
  const generation=++statusCheck.generation;setStatusRead({pending:true})
  try{const status=await checkCron();if(generation===statusCheck.generation&&cronMode()){setBackgroundStatus(status);setStatusRead({pending:false})}}
  catch{if(generation===statusCheck.generation&&cronMode())setStatusRead({pending:false,error:true})}
 }
 function openSettings(){setShowSettings(true);void refreshSettingsStatus()}
 function work(fn:()=>Promise<unknown>){if(actionLock.busy)return;actionLock.busy=true;statusCheck.generation++;setStatusRead(v=>({...v,pending:false}));setBusy(true);setNotice("");const task=(async()=>{try{await autosave.pause();await fn()}catch(e){setNotice(err(e))}finally{autosave.resume();actionLock.busy=false;setBusy(false);activeWork=null}})();activeWork=task;return task}
 async function reload(syncWidget=true){const next=await loadDashboard();const previous=d.overview,o=next.overview;setD(next);setConnection(next.connectionVerified===true?"verified":hasKey()?"failed":"missing");setBackgroundStatus(cronStatus());if(next.error)setNotice(next.error);if(next.snap){autosave.adopt(next.snap.config)}if(syncWidget&&o&&(o.profile!==previous?.profile||o.policy!==previous?.policy||o.exit!==previous?.exit||o.mode!==previous?.mode)){try{Widget.reloadAll()}catch{}}return next}
 async function refresh(){try{const result=await probeNow();const next=await reload(false);const status=result?.result;setNotice(status?.warning??next.error??(status?.skipped==="busy"?"采样器正在运行，请稍后刷新":status?.skipped==="no_routes"?"没有启用的线路":status?.skipped==="history_reset"?"历史数据已清除，请重新刷新":status?.skipped?"未执行采样":status?.incomplete?"有 "+status.incomplete+" 条线路采样失败":"采样完成"))}catch(e){await reload(false);throw e}finally{Widget.reloadAll()}}
 function editKey(value:string){setKey(value);setConnection(value.trim()||ready?"unverified":"missing")}
 function editPort(value:string){setPortText(value);setConnection(ready||key.trim()?"unverified":"missing")}
 async function testAndSave(){
  setConnection("testing")
  try{
   const result=await saveKey(key,parseMcpPort(portText));setPortText(String(localPort()));setKey("");setReady(true);setConnection("verified");
   await autosave.flush();await reload();try{await lookup()}catch{};setBackgroundStatus(cronStatus());setNotice(result.cronWarning??"MCP 连接成功，设置已保存");Widget.reloadAll()
  }catch(e){setConnection("failed");throw e}
 }
 async function lookup(){const r=await discover();setNodes(r.nodes);setExitGroups(r.groups.map((x:any)=>x.name).filter((n:any)=>typeof n==="string"));setCandidate(r.nodes[0]??"DIRECT");setNotice("已读取 "+r.nodes.length+" 条可选线路")}
 async function resetHistory(){const r=await clearHistory();setD(r.dashboard);setConfirmReset(false);setBackgroundStatus(cronStatus());setNotice(r.warning??"历史数据已清除，将从下一次采样重新积累");Widget.reloadAll()}
 async function returnToPanel(){if(!await autosave.flush())return;if(hasKey())await reload();setShowSettings(false)}
 return <NavigationStack><ScrollView navigationTitle={showSettings?"探针设置":"Loon Probe"} navigationBarTitleDisplayMode="inline">
  <VStack alignment="leading" spacing={14} padding={showSettings?16:{top:10,horizontal:16,bottom:16}}>
    {showSettings?<HStack><Button title="返回面板" action={()=>void work(returnToPanel)} disabled={busy}/><Spacer/><Text font={12} foregroundStyle={saveState.phase==="error"?WARNING_TEXT:T2}>{({idle:"修改自动保存",pending:"等待保存",saving:"正在保存…",saved:"已保存",error:"未保存"} as const)[saveState.phase]}</Text></HStack>:<>
    <Header d={d} action={<HStack spacing={9}><Button action={openSettings} buttonStyle="plain"><Image systemName="gearshape" font={15} foregroundStyle={ACTION_BLUE}/></Button><Button action={()=>void work(refresh)} buttonStyle="plain" disabled={busy||!ready}><HStack spacing={4}><Text font={10} foregroundStyle={T2} monospacedDigit>{d.overview?.updated?time(d.overview.updated):"—"}</Text><Image systemName="arrow.clockwise" font={15} foregroundStyle={ACTION_BLUE}/></HStack></Button></HStack>}/>
    {!hasPanelData(d)?<EmptyPanel d={d} action={panelState(d).kind==="loading"?undefined:<Button action={openSettings} buttonStyle="plain"><PanelActionLabel title="前往设置"/></Button>}/>:<>
    <Summary d={d} detail/><Footer d={d}/>
    <Trend rows={rows} height={125} detail interval={maxSampleInterval(cfg)} hours={chartHoursOf(d.snap?.config??cfg)}/>
    <Rows rows={rows} limit={4} detail/>
    {d.stale?note(d.connectionVerified===false?"离线缓存 · "+time(d.overview?.updated):"采样暂未更新 · "+time(d.overview?.updated)):null}
    </>}

    </>}
    {notice?<Text font={12} foregroundStyle={notice.includes("失败")||notice.includes("无法")?WARNING_TEXT:ACTION_BLUE}>{notice}</Text>:null}
    {showSettings?<>
      {saveState.phase==="error"?<HStack spacing={8}><Text font={12} foregroundStyle={WARNING_TEXT}>{saveState.error}</Text><Spacer/><Button title="重试" action={()=>void work(async()=>{await autosave.flush()})} disabled={busy}/></HStack>:null}
      <Card title="MCP 设置" accessory={<ConnectionIndicator state={connection}/>}>
        <HStack spacing={6} frame={{maxWidth:"infinity"}}>{fieldLabel("Key")}<SecureField title="" accessibilityLabel="Key" prompt={ready?"已保存，可替换":"粘贴授权 Key"} value={key} onChanged={editKey} disabled={busy} frame={{minWidth:0,maxWidth:"infinity"}}/><Button title="保存" action={()=>void work(testAndSave)} disabled={busy||(!ready&&!key.trim())||!portText.trim()}/></HStack>
        <HStack spacing={6} frame={{maxWidth:"infinity"}}>{fieldLabel("端口")}<TextField title="" accessibilityLabel="端口" prompt="9270" value={portText} onChanged={editPort} disabled={busy} frame={{minWidth:0,maxWidth:"infinity"}}/><Button title="默认" action={()=>editPort(String(DEFAULT_MCP_PORT))} disabled={busy}/></HStack>
        {note("在 Loon → AI → MCP 接入中获取授权 Key 和端口，并填入上方。")}
      </Card>
      <Card title="探针周期">
        <Toggle title="开启自动采样" value={cfg.enabled} onChanged={v=>edit(x=>({...x,enabled:v}))} disabled={busy}/>
        <HStack spacing={6} frame={{maxWidth:"infinity"}}><Image systemName="wifi" font={14} foregroundStyle={T2} frame={{width:19,alignment:"center"}} accessibilityHidden/><Text font={14} foregroundStyle={T1} accessibilityHidden>{"Wi-Fi"}</Text><Spacer minLength={8}/><Picker title="" accessibilityLabel="Wi-Fi 采样间隔" value={String(sampleIntervalOf(cfg))} onChanged={v=>edit(x=>({...x,interval:sampleIntervalOf({interval:Number(v)})}))} pickerStyle="menu" disabled={busy}>{SAMPLE_INTERVALS.map(m=><Text key={m} tag={String(m)}>{m} 分钟{m===DEFAULT_SAMPLE_INTERVAL?"（默认）":""}</Text>)}</Picker></HStack>
        <HStack spacing={6} frame={{maxWidth:"infinity"}}><Image systemName="cellularbars" font={14} foregroundStyle={T2} frame={{width:19,alignment:"center"}} accessibilityHidden/><Text font={14} foregroundStyle={T1} accessibilityHidden>{"蜂窝网络"}</Text><Spacer minLength={8}/><Picker title="" accessibilityLabel="蜂窝网络采样间隔" value={String(cellularIntervalOf(cfg))} onChanged={v=>edit(x=>({...x,cellularInterval:cellularIntervalOf({cellularInterval:Number(v)})}))} pickerStyle="menu" disabled={busy}>{SAMPLE_INTERVALS.map(m=><Text key={m} tag={String(m)}>{m} 分钟{m===DEFAULT_CELLULAR_INTERVAL?"（默认）":""}</Text>)}</Picker></HStack>
        {note("由 Loon 判断当前网络，无法识别时按蜂窝网络周期采样。")}
        {cfg.interval!==sampleIntervalOf(cfg)?note(`旧采样间隔 ${cfg.interval} 分钟不在选单范围内，Wi-Fi 按 ${sampleIntervalOf(cfg)} 分钟采样。`):null}
        {note(confirmed?"Cron 后台运行中，按设定周期进行原生 TCP 采样。":background?"后台运行尚未确认，暂时继续在小组件刷新时采样，建议开启 Cron 采样。":"默认随小组件刷新采样，系统不保证按分钟后台唤醒。建议开启 Cron 采样。")}
      </Card>
      <Card title="后台定时采样 · Cron">
        <HStack spacing={6}><Image systemName="clock.arrow.circlepath" foregroundStyle={confirmed?STATUS_GREEN:background?WARNING_TEXT:T2}/><Text font={14} fontWeight="semibold" foregroundStyle={confirmed?STATUS_GREEN:background?WARNING_TEXT:T1} lineLimit={1} minScaleFactor={0.7}>{cronLabel(phase)}{statusRead.error?"（已缓存）":""}</Text><Spacer minLength={0}/>{backgroundStatus.lastTick?<Text font={11} foregroundStyle={T2} lineLimit={1}>{time(backgroundStatus.lastTick)}</Text>:null}</HStack>
        {background&&statusRead.pending?note("正在读取后台状态…"):background&&statusRead.error?note("后台状态读取失败，当前显示上次已确认状态。"):null}
        {!background?<>
        <Button title="启动 Cron" disabled={!ready||busy} action={()=>void work(async()=>{if(!await autosave.flush())return;const c={...autosave.current,interval:sampleIntervalOf(autosave.current),cellularInterval:cellularIntervalOf(autosave.current)};const result=await enableCron(c);autosave.adopt(c);setBackground(cronMode());setBackgroundStatus(cronStatus());setNotice(result.message);Widget.reloadAll();if(!result.installed&&!await openCronPlugin())setNotice("未能打开 Loon，请使用一键唤起安装入口重试")})}/></>:<>
        {phase!=="cleanup"?<>
        <Button title="更新 Cron 插件" disabled={busy||!ready} action={()=>void work(async()=>{setNotice(await updateCronPlugin());setBackgroundStatus(cronStatus())})}/>
        {!statusRead.pending&&!statusRead.error&&cronUpdateRecommended()?note("建议更新 Cron 插件"):null}
        <Button title="重新授权 Cron Key" disabled={busy||!ready} action={()=>void work(async()=>{setBackgroundStatus(await renewCronKey());await autosave.flush();setNotice("Cron Key 已重新授权")})}/>
        </>:null}
        {phase==="pending"?<>
          <Button title="通过 MCP 自动安装 Cron 插件" action={()=>void work(async()=>{const r=await installCronPlugin();setBackgroundStatus(cronStatus());setNotice(r.message);if(!r.installed&&!await openCronPlugin())setNotice("未能打开 Loon，请使用一键唤起安装入口重试")})} disabled={busy}/>
          <Button title="一键唤起 Loon 安装 Cron 插件" action={()=>void work(async()=>{if(await openCronPlugin())setNotice("请在 Loon 安装页确认；等待首次后台唤醒");else setNotice("未能打开 Loon，请确认 Loon 已安装后重试")})} disabled={busy}/>
        </>:null}
        {phase==="awaiting"||statusRead.error?<Button title="立即采样" disabled={busy||!ready} action={()=>void work(async()=>{await refresh();void refreshSettingsStatus()})}/>:null}
        <Button title="卸载 Cron 插件" disabled={busy} action={()=>void work(async()=>{try{setNotice(await disableCron());await autosave.flush();Widget.reloadAll()}finally{setBackground(cronMode());setBackgroundStatus(cronStatus())}})}/>
        </>}
        {!background?note("安全：开启 Cron 需额外保存 MCP Key 至 Loon 本地脚本存储，同设备其他脚本可能读取它。"):null}
        {pending?note(phase==="pending"?"Key 授权后，可使用 MCP 自动安装，也可通过一键唤起 Loon 安装。":"配置已提交，等待当前端口的后台唤醒。也可以尝试更新 Cron 插件后手动刷新。"):null}
        {note("优点：Loon 运行时定时积累原生 TCP 采样数据，捕捉短时变化，不受 iOS 小组件刷新频率限制。")}
        {note("代价：增加网络请求与耗电量，VPN 停止后暂停采样，小组件在刷新后展示最新采样数据。")}
        {background?note("安全：MCP Key 额外保存在 Loon 本地脚本存储，同设备其他脚本可能读取它。"):null}
        {note("卸载：卸载插件并清除额外保存的 Key，保留历史采样数据。")}
        {background&&backgroundStatus.error?note(backgroundStatus.error):null}

      </Card>
      <Card title="顶部出口策略">
        <Button title="读取 Loon 策略组" action={()=>void work(async()=>{const items=await listExitGroups();setExitGroups(items);setNotice("已读取 "+items.length+" 个策略组")})} disabled={busy||!ready}/>
        <Picker title="自动分流时跟踪" value={cfg.exitPolicy?"group:"+cfg.exitPolicy:"auto"} onChanged={v=>edit(x=>({...x,exitPolicy:v==="auto"?"":String(v).slice(6)}))} pickerStyle="menu" disabled={busy}>
          <Text tag="auto">自动（FINAL 默认策略）</Text>
          {[...new Set([...(cfg.exitPolicy?[cfg.exitPolicy]:[]),...exitGroups])].map(g=><Text key={g} tag={"group:"+g}>{g}</Text>)}
        </Picker>
        {note("自动模式跟踪 Loon 配置中的 FINAL 策略，也可手动指定任一策略组。\n全局代理或直连时按实际运行模式显示。")}
      </Card>
      <Card title="图表时间范围">
        <Picker title="最近时长" value={String(chartHoursOf(cfg))} onChanged={v=>edit(x=>({...x,chartHours:Number(v) as ChartHours}))} pickerStyle="menu" disabled={busy}>{CHART_HOURS.map(h=><Text key={h} tag={String(h)}>{h} 小时{h===6?"（默认）":""}</Text>)}</Picker>
        {note(chartBucket(chartHoursOf(cfg))?`为保证图表可读性，曲线自动取 ${chartBucket(chartHoursOf(cfg))} 分钟中值，最新一次 TCP 延迟如实显示。\n超出纵轴的峰值用三角标记，图内峰值用实测点标记。`:"曲线展示原始采样，超出纵轴的峰值用三角标记。")}
        {note("仅改变图表横轴展示范围，采样周期与 24 小时统计不变。\n历史不足时按现有数据缩放。")}
      </Card>
      <Card title={`图表监测线路 · 展示 ${displayed(cfg.routes).length}/4`}>
        <Button title="读取 Loon 节点列表" action={()=>void work(lookup)} disabled={busy||!ready}/>
        <HStack spacing={8} frame={{maxWidth:"infinity",alignment:"leading"}}>
          <Text font={14} foregroundStyle={T1} lineLimit={1} accessibilityHidden>选择节点</Text>
          <Picker title="" accessibilityLabel="选择节点" value={candidate} onChanged={setCandidate} pickerStyle="menu" disabled={busy} frame={{minWidth:0,maxWidth:260,alignment:"leading"}}>{nodes.map(n=><Text key={n} tag={n}>{n}</Text>)}</Picker>
          <Button title="添加所选节点" action={()=>add(candidate)} disabled={busy} frame={{minWidth:100}}/>
        </HStack>
        {cfg.routes.map(r=><VStack key={r.id} alignment="leading" spacing={8} padding={8} background={<RoundedRectangle cornerRadius={11} fill={{light:"#FFFFFF",dark:"#1C1C1E"}}/>}>
          <Button action={()=>setExpanded(expanded===r.id?null:r.id)} buttonStyle="plain"><HStack spacing={8}><Image systemName="circle.fill" foregroundStyle={/^#[\da-f]{6}$/i.test(r.color)?r.color:BLUE}/><VStack alignment="leading" spacing={3}><Text font={14} fontWeight="semibold" fixedSize={{horizontal:false,vertical:true}}>{r.name}</Text><Text font={11} foregroundStyle={T2} fixedSize={{horizontal:false,vertical:true}}>{r.node} · {r.enabled?"已启用":"已暂停"}{r.visible?" · 显示":""}</Text></VStack><Spacer/><Image systemName={expanded===r.id?"chevron.up":"chevron.down"} font={12} foregroundStyle={T2}/></HStack></Button>
          {expanded===r.id?<>
          <TextField title="显示名称" value={r.name} onChanged={v=>update(r.id,{name:v},450)} disabled={busy}/>
          <TextField title="颜色 #RRGGBB" value={r.color} onChanged={v=>update(r.id,{color:v},450)} disabled={busy}/>
          <HStack spacing={10}>{COLORS.map(c=><Button key={c} buttonStyle="plain" action={()=>update(r.id,{color:c})} disabled={busy}><Image systemName={r.color===c?"checkmark.circle.fill":"circle.fill"} font={23} foregroundStyle={c}/></Button>)}</HStack>
          <Toggle title="启用探测" value={r.enabled} onChanged={v=>update(r.id,{enabled:v})} disabled={busy}/>
          <Toggle title="显示于面板" value={r.visible} onChanged={v=>update(r.id,{visible:v})} disabled={busy}/>
          <Button title="移除监测线路" action={()=>edit(v=>({...v,routes:v.routes.filter(x=>x.id!==r.id)}))} disabled={busy}/></>:null}
        </VStack>)}
        {note("最多监测 12 条，图表展示最多 4 条。\n测试地址由 Loon 原生设置决定。")}
      </Card>
      <Card title="历史数据">
        {!confirmReset?<Button title="清除历史数据" action={()=>setConfirmReset(true)} disabled={busy}/>:<>
          {note("清除后无法恢复，图表将从下一次采样重新开始。")}
          <HStack spacing={10}><Button title="取消" action={()=>setConfirmReset(false)} disabled={busy}/><Button title="确认清除" action={()=>void work(resetHistory)} disabled={busy}/></HStack>
        </>}
        {note("清除全部监测线路和当前出口的历史采样，保留 MCP Key、节点设置及后台采样配置。")}
      </Card>
    </>:null}
    {!showSettings&&(hasPanelData(d)||rows.some(r=>r.count>0||(r.incomplete??0)>0))?<Card title="最近 24 小时历史明细">
      <HistoryTable rows={rows}/>
      {note("延迟采用 Loon 原生 TCP 握手耗时，抖动为相邻成功采样差值均值，失败率为实际采样中未取得有效 TCP 结果的占比，未发起采样不计入。")}
    </Card>:null}
  </VStack>
 </ScrollView></NavigationStack>
}
async function main(){await Navigation.present(<Main/>);if(activeWork)await activeWork;await activeAutosave?.flush();Script.exit()}
void main()
