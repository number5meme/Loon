import {fetch as sFetch} from "scripting"
import {append,snapshot,parsePair,LatencyPair,Histories,Sample,isUnattempted,SNAPSHOT_VERSION} from "./native"
import {CRON_CODE,CRON_LINE} from "./cron-engine"
import {resolvePolicyExit} from "./exit"
export {CRON_CODE,CRON_LINE}
export const LPX_URL="https://raw.githubusercontent.com/number5meme/Loon/main/Plugin/LoonProbe/LoonProbe.lpx"
export const LPX_SCHEME="loon://import?plugin="+encodeURIComponent(LPX_URL)
export async function openCronPlugin(){let opened=false;try{opened=await Safari.openURL(LPX_SCHEME)}catch{}if(!opened){try{opened=await Safari.openURL("https://www.nsloon.com/openloon/import?plugin="+encodeURIComponent(LPX_URL))}catch{}}return opened}
import {Config,Dashboard,Overview,ExitReading,DEFAULT,validate,DEFAULT_MCP_PORT,parseMcpPort,sampleIntervalOf,cellularIntervalOf,effectiveInterval} from "./model"
const KEY="loon-probe-mcp-key", PORT="loon-probe-mcp-port-v1", CONFIG="loon-probe-config", CACHE="loon-probe-native-dashboard-v2", HISTORY="loon-probe-tcp-history-v2", LAST="loon-probe-tcp-last-v2", START="loon-probe-tcp-start-v3", LOCK="loon-probe-tcp-lock-v2", RESET="loon-probe-history-reset-v1";
export const hasKey=()=>!!loadKey()
function loadKey():string|null {try{return Keychain.get(KEY,{synchronizable:false})}catch{return null}}
export const localPort=():number=>parseMcpPort(Storage.get<number>(PORT)??DEFAULT_MCP_PORT)
// Compatibility interval is conservative for already-installed older Cron JS.
const cronConfig=(cfg:Config)=>({...cfg,wifiInterval:sampleIntervalOf(cfg),interval:cellularIntervalOf(cfg),cellularInterval:cellularIntervalOf(cfg),mcpPort:localPort()})
export const localConfig=():Config=>Storage.get<Config>(CONFIG)??DEFAULT
export const cached=():Dashboard=>{
 const d=Storage.get<Dashboard>(CACHE)??{snap:null,overview:null}
 if(!resetAt())return d.snap&&(d.snap.version!==SNAPSHOT_VERSION||d.snap.rows.some(r=>r.min===undefined||r.max===undefined||r.incomplete===undefined))?{...d,snap:snap(),overview:d.overview?{...d.overview,exitReading:readExit(d.overview)}:null}:d
 return {...d,snap:snap(),overview:d.overview?{...d.overview,exitReading:readExit(d.overview)}:null}
}
const EXIT_HISTORY="loon-probe-current-exit-history-v1", EXIT_LOCK="loon-probe-current-exit-lock-v1", EXIT_PAIR="loon-probe-current-exit-pair-v1";
const CURSOR="loon-probe-tcp-cursor-v2",CRON_MODE="loon-probe-cron-mode-v1",CRON_STATUS="loon-probe-cron-status-v1",CRON_INSTALL="loon-probe-cron-install-state-v1";
export const cronMode=()=>Storage.get<boolean>(CRON_MODE)===true
export type CronStatus={configured:boolean,lastTick?:number|null,lastRun?:number|null,lastStart?:number|null,intervals?:{wifi:number,cellular:number,wifiActive?:boolean}|null,engine?:{capability:number,version?:string|null}|null,sampling?:boolean,error?:string|null,sampleWarning?:string|null,mcpPort?:number,lastTickPort?:number|null}
export const cronStatus=():CronStatus=>Storage.get<CronStatus>(CRON_STATUS)??{configured:false}
function setCronStatus(s?:CronStatus){if(s)Storage.set(CRON_STATUS,s)}
export type CronPhase="off"|"pending"|"awaiting"|"running"|"stale"|"unauthorized"|"paused"|"cleanup"
export function classifyCron(authorized:boolean,status:CronStatus,installed:boolean,enabled:boolean,t=Date.now(),port=DEFAULT_MCP_PORT):CronPhase{
 if(!authorized)return "off";
 if(!status.configured||(status.mcpPort??DEFAULT_MCP_PORT)!==port)return "unauthorized";
 if(!status.lastTick||(status.lastTickPort??DEFAULT_MCP_PORT)!==port)return installed?"awaiting":"pending";
 if(t-status.lastTick>180000)return "stale";
 return enabled?"running":"paused"
}
export function cronPhase():CronPhase{if(cronMode()&&Storage.get<string>(CRON_INSTALL)==="removed")return "cleanup";return classifyCron(cronMode(),cronStatus(),Storage.get<string>(CRON_INSTALL)==="added",localConfig().enabled,Date.now(),localPort())}
export function cronUpdateRecommended(){const status=cronStatus(),phase=cronPhase();return (phase==="running"||phase==="paused")&&typeof status.engine?.capability==="number"&&status.engine.capability<2}
export function cronLabel(phase:CronPhase){return ({off:"未开启",pending:"已授权 · 待安装",awaiting:"已添加 · 待首次运行",running:"后台运行中",stale:"后台未按时唤醒",unauthorized:"Cron 未授权",paused:"已安装 · 采样暂停",cleanup:"已卸载 · 待清理 Key"} as const)[phase]}


const resetAt=()=>Storage.get<number>(RESET)??0;
const pruneHistory=(h:Histories,cutoff=resetAt()):Histories=>Object.fromEntries(Object.entries(h).map(([id,v])=>[id,{...v,samples:v.samples.filter(x=>x[0]>cutoff)}]));
const histories=()=>pruneHistory(Storage.get<Histories>(HISTORY)??{});
const lastRun=()=>{const last=Storage.get<number>(LAST);return last&&last>resetAt()?last:null};
const lastStart=()=>{const start=Storage.get<number>(START);return start&&start>resetAt()?start:lastRun()};
const snap=()=>snapshot(localConfig(),histories(),lastRun());
const message=(e:unknown)=>e instanceof Error?e.message:"连接失败";
let id=10
export async function call(name:string,args:any={},key?:string,timeout=9,port=localPort()):Promise<any>{
  const k=key??loadKey(); if(!k) throw Error("请先设置 MCP Key")
  const reqId=++id;
  let res:any;
  try{res=await sFetch(`http://127.0.0.1:${parseMcpPort(port)}/mcp`,{method:"POST",allowInsecureRequest:true,timeout,handleRedirect:async()=>null,headers:{Authorization:"Bearer "+k,"Content-Type":"application/json",Accept:"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:reqId,method:"tools/call",params:{name,arguments:args}})})}catch{throw Error("无法连接本机 Loon，请确认 VPN、MCP 服务和端口设置")}
  if(res.status===401||res.status===403)throw Error("MCP Key 或权限不正确")
  if(res.status<200||res.status>=300)throw Error("Loon MCP HTTP "+res.status)
  const body=await res.text();let v:any
  try{v=JSON.parse(body)}catch{const events=body.split(/\r?\n/).filter((l:string)=>l.startsWith("data:")).map((l:string)=>{try{return JSON.parse(l.slice(5))}catch{return null}});v=events.find((x:any)=>x?.id===reqId)}
  if(name==="loon_benchmark_node"&&v?.error&&/benchmark_busy/i.test(JSON.stringify(v.error)))throw Error("benchmark_busy")
  if(!v||v.error)throw Error("MCP 请求失败："+(v?.error?.message??"无有效响应"))
  let r=v.result?.structuredContent;
  if(!r){const t=v.result?.content?.find((x:any)=>x.type==="text")?.text;try{r=JSON.parse(t)}catch{r=t?{message:t}:null}}
  if(name==="loon_benchmark_node"&&/benchmark_busy/i.test(JSON.stringify(r??v.result)))throw Error("benchmark_busy")
  if(v.result?.isError||r?.error)throw Error("Loon："+(r?.message??r?.error??"权限不足或工具失败"))
  if(r==null)throw Error("MCP 无有效结果")
  return r
}
export async function saveKey(key:string,port=localPort()){
 const next=parseMcpPort(port),oldPort=localPort(),oldKey=loadKey(),trimmed=key.trim().replace(/^Bearer\s+/i,"")||oldKey
 if(!trimmed)throw Error("请输入 MCP Key")
 const st=await call("loon_status",{},trimmed,9,next);if(!st.flowMode)throw Error("未返回 Loon 状态")
 if(trimmed!==oldKey&&!Keychain.set(KEY,trimmed,{synchronizable:false,accessibility:"first_unlock_this_device"}))throw Error("无法保存到本机 Keychain")
 Storage.set(PORT,next)
 let cronWarning:string|undefined
 if(cronMode()&&(next!==oldPort||trimmed!==oldKey||(cronStatus().mcpPort??DEFAULT_MCP_PORT)!==next||!cronStatus().configured)){
  try{await remote("setup",{config:cronConfig(localConfig()),key:trimmed},20)}
  catch{setCronStatus({configured:false,mcpPort:next,error:"Cron 同步失败，请重新授权 Cron Key"});cronWarning="面板连接已保存；Cron 同步失败，请重新授权 Cron Key"}
 }
 return {...st,cronWarning}
}
export async function saveConfig(cfg:Config){validate(cfg);const old=localConfig();const samplingChanged=old.interval!==cfg.interval||cellularIntervalOf(old)!==cellularIntervalOf(cfg)||old.enabled!==cfg.enabled||JSON.stringify(old.routes)!==JSON.stringify(cfg.routes);if(cronMode()&&samplingChanged)await remote("configure",{config:cronConfig(cfg)});Storage.set(CONFIG,cfg);return snap()}
async function remote(action:string,args:any={},timeout=9){
 const r=await call("loon_script_run",{code:CRON_CODE,argument:JSON.stringify({action,...args}),tag:"Loon Probe Cron API",timeout:Math.min(50,timeout)},undefined,timeout+4)
 if(!r?.result)throw Error("Cron 未返回结果");
 if(r.result.error)throw Error(String(r.result.error));
 setCronStatus(r.result.state);return r.result
}
async function pullCron(strict=false){
 const epoch=resetAt();let h=histories(),since:Record<string,number>={},last=lastRun(),start=lastStart()
 for(const r of localConfig().routes){const v=h[r.id];since[r.id]=strict?epoch:Math.max(epoch,v?.samples[v.samples.length-1]?.[0]??0)}
 for(let i=0;i<7;i++){
  const r=await remote("read",{since,includeIncomplete:true},10)
  if(resetAt()!==epoch){if(strict)throw Error("历史数据已变更，请重试");return {result:{skipped:"history_reset"}}}
  if(r.state?.lastRun>epoch){last=Math.max(last??0,r.state.lastRun);start=Math.max(start??0,r.state.lastStart??r.state.lastRun)}
  if(strict&&(!r.histories||typeof r.histories!=="object"))throw Error("后台历史响应未确认")
  const cfg=localConfig()
  for(const route of cfg.routes){const v=r.histories?.[route.id];if(!v||v.node!==route.node||!Array.isArray(v.samples)||!v.samples.length)continue
   const old=h[route.id]?.node===route.node?h[route.id].samples:[], map=new Map(old.map(s=>[s[0],s]))
   for(const x of v.samples){if(Array.isArray(x)&&Number.isFinite(x[0])&&x[0]>epoch&&(x[1]===null||Number.isFinite(x[1])))map.set(x[0],x)}
   const merged=[...map.values()].filter(x=>x[0]>=Date.now()-86400000).sort((a,b)=>a[0]-b[0]).slice(-1440)
   h[route.id]={node:route.node,samples:merged};since[route.id]=Math.max(since[route.id]??0,v.samples[v.samples.length-1][0])
  }
  if(!r.more)break
  if(strict&&i===6)throw Error("后台历史尚未同步完成")
 }
 // Retain samples written by the foreground while our paged history read was in flight.
 const latest=histories();for(const [id,v] of Object.entries(latest)){
  const old=h[id];if(!old||old.node!==v.node){h[id]=v;continue}
  const map=new Map([...old.samples,...v.samples].map(x=>[x[0],x]));
  h[id]={node:v.node,samples:[...map.values()].filter(x=>x[0]>=Date.now()-86400000).sort((a,b)=>a[0]-b[0]).slice(-1440)}
 }
 const latestStart=Storage.get<number>(START)??0;Storage.set(HISTORY,pruneHistory(h));if(last&&last>resetAt())Storage.set(LAST,Math.max(last,lastRun()??0));if(start&&start>resetAt())Storage.set(START,Math.max(start,latestStart))
 return {result:{warning:cronStatus().error??undefined}}
}
export async function installCronPlugin(){
 if(!cronMode())throw Error("请先授权 Cron")
 if(cronPhase()==="running"||cronPhase()==="paused")return {installed:true,message:"Cron 插件已运行，无需重复安装"}
 try{
  const enable=async()=>{const r=await call("loon_plugin_set_enabled",{url:LPX_URL,enabled:true},undefined,15);if(r.success===false||r.enabled===false)throw Error("插件未启用")}
  try{await enable()}
  catch(_){const r=await call("loon_plugin_add",{url:LPX_URL,tag:"Loon Probe"},undefined,25);if(r.success===false)throw Error("插件未安装");await enable()}
  Storage.set(CRON_INSTALL,"added")
  return {installed:true,message:"LPX 已安装并启用，等待首次后台唤醒"}
 }catch(_){
  Storage.set(CRON_INSTALL,"pending")
  return {installed:false,message:"无法直接添加 LPX，请在 Loon 导入页确认安装"}
 }
}
// Refresh the installed remote plugin and dependencies without replacing its
// configuration line, arguments, permissions or locally stored credentials.
export async function updateCronPlugin(){
 if(!cronMode())throw Error("请先授权 Cron")
 try{
  const r=await call("loon_plugin_update",{url:LPX_URL},undefined,25)
  if(r.success===false||r.ok===false||r.updated===false)throw Error("插件未确认更新")
  return r.success===true||r.ok===true||r.updated===true?"更新请求已提交，等待新版后台唤醒确认。":"已请求 Loon 刷新 Cron 插件，等待后台唤醒确认。"
 }catch(_){return "未能通过 MCP 更新 Cron 插件，请在 Loon 的插件列表中更新 Loon Probe。"}
}
export async function enableCron(cfg:Config){
 validate(cfg);const key=loadKey();if(!key)throw Error("请先设置 MCP Key");
 // User explicitly presses the enable button after the credential disclosure.
 try{await remote("setup",{config:cronConfig(cfg),key},20)}catch(e){throw Error(message(e).split(key).join("[已隐藏]"))}
 Storage.set(CONFIG,cfg);Storage.set(CRON_MODE,true);Storage.set(CRON_INSTALL,"pending")
 return installCronPlugin()

}
// Inspect only our exact entries in the live active profile. Profile contents
// never leave the local script and are not retained, logged, or shown.
async function cronEntries(){
 let content="",revision:string|undefined,offset=0,complete=false;
 for(let i=0;i<100;i++){
  const r=await call("loon_profile_get",offset?{offset,revision}:{},undefined,10)
  if(typeof r?.content!=="string")throw Error("无法确认 Loon 插件是否存在")
  if(offset&&r.revision!==revision)throw Error("Loon 配置已变更，请重试")
  content+=r.content;revision=r.revision;
  if(!r.truncated){complete=true;break}
  if(!Number.isInteger(r.nextOffset)||r.nextOffset<=offset||!revision)throw Error("无法完整读取 Loon 配置")
  offset=r.nextOffset
 }
 if(!complete)throw Error("无法完整读取 Loon 配置")
 let section="",plugin=false;const legacy:string[]=[];
 for(const raw of content.split(/\r?\n/)){
  const line=raw.trim(),heading=/^\[([^\]]+)\]$/.exec(line);
  if(heading){section=heading[1].toLowerCase();continue}
  if(!line||line.startsWith("#")||line.startsWith("//"))continue;
  if(section==="plugin"&&line.split(",")[0].trim()===LPX_URL)plugin=true;
  if(section==="script"&&(line===CRON_LINE||/^cron\s+"\* \* \* \* \*"\s+then\s+script\("(?:loon-probe-tcp-cron\.js|https:\/\/raw\.githubusercontent\.com\/number5meme\/Loon\/main\/Plugin\/LoonProbe\/loon-probe-tcp-cron\.js)"\)\s+with\s+tag="Loon Probe TCP"\s*,\s*timeout=50$/.test(line)))legacy.push(line);
 }
 // A complete profile must contain at least one recognizable section.
 if(!/^\s*\[[^\]]+\]/m.test(content))throw Error("无法确认 Loon 配置")
 return {plugin,legacy}
}
export async function disableCron(){
 if(!cronMode())throw Error("Cron 尚未开启")
 // First retain all available history. A failed read must not clear the Key.
 try{await pullCron(true)}catch{throw Error("后台历史同步失败，未卸载；请重试")}
 let entries=await cronEntries();
 try{
  if(entries.plugin)await call("loon_plugin_delete",{url:LPX_URL},undefined,25)
  for(const script of entries.legacy)await call("loon_script_delete",{script,temporary:false},undefined,15)
 }catch{throw Error("Cron 插件卸载未确认，Key 和历史仍保留；请重试")}
 entries=await cronEntries();if(entries.plugin||entries.legacy.length)throw Error("Cron 插件仍存在，Key 和历史仍保留；请重试")
 Storage.set(CRON_INSTALL,"removed")
 // Any already-running round may still finish after plugin removal. Do not
 // clear the credential until its history is synced; retry is idempotent.
 try{
  const status=await remote("status");if(status.state?.sampling)throw Error("采样仍在结束")
  await pullCron(true)
  const r=await remote("disable");if(r?.state?.configured!==false)throw Error("尚未确认 Key 已清除")
 }catch{throw Error("插件已卸载，但后台历史或 Key 清理尚未确认；请重试")}
 Storage.set(CRON_MODE,false);Storage.set(CRON_INSTALL,"off")
 return "Cron 插件已卸载，额外 Key 已清除，历史数据已保留"
}
export async function renewCronKey(){const key=loadKey();if(!key)throw Error("请先设置 MCP Key");try{await remote("setup",{config:cronConfig(localConfig()),key},20)}catch(e){throw Error(message(e).split(key).join("[已隐藏]"))}return cronStatus()}
export async function checkCron(){
 if(!cronMode())return cronStatus();
 const before=JSON.stringify(cronStatus()),port=localPort();
 const r=await call("loon_script_run",{code:CRON_CODE,argument:JSON.stringify({action:"status"}),tag:"Loon Probe Cron status",timeout:5},undefined,8)
 if(typeof r?.result?.state?.configured!=="boolean")throw Error("未返回后台运行状态")
 // Do not overwrite a more recent status from an explicit setup/configuration.
 if(cronMode()&&localPort()===port&&JSON.stringify(cronStatus())===before)setCronStatus(r.result.state);
 return cronStatus()
}
async function sampleOrRead(pairs?:Map<string,TimedPair>,interval=cellularIntervalOf(localConfig())){
 if(!cronMode())return sampleNative(false,pairs,interval)
 const state=await pullCron().catch(e=>({error:message(e)}))
 const phase=cronPhase()
 if(phase==="running"||phase==="paused")return state
 try{return await sampleNative(false,pairs,interval)}catch(e){return {error:message(e)}}
}

async function importLegacyConfig(){
 if(Storage.get<Config>(CONFIG))return
 try{const r=await call("loon_script_run",{tag:"Loon Probe config migration",timeout:5,code:'try{let c=$persistentStore.read("loon-probe.v1.config");$done({config:c?JSON.parse(c):null})}catch(e){$done({config:null})}'},undefined,7);if(r?.result?.config){validate(r.result.config);Storage.set(CONFIG,r.result.config)}}catch{}
}
const sleepy=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms))
const isBusy=(e:unknown)=>/benchmark_busy|benchmark.+busy/i.test(message(e))
async function benchmarkPair(node:string):Promise<LatencyPair>{
 for(let i=0;i<3;i++){
  try{return parsePair(await call("loon_benchmark_node",{node},undefined,10),node)}
  catch(e){if(!isBusy(e))throw e;if(i<2)await sleepy(500*(i+1))}
 }
 throw Error("Loon 正在执行其他测速，请稍后刷新")
}
type TimedPair=LatencyPair&{at:number}
async function sampleNative(force=false,pairs?:Map<string,TimedPair>,interval=cellularIntervalOf(localConfig())){
 const cfg=localConfig(),t=Date.now(),last=lastStart(),epoch=resetAt()
 if(!cfg.enabled&&!force)return {result:{skipped:"disabled"}}
 if(!force&&t-Math.max(last??0,epoch)<interval*60000-1000)return {result:{skipped:"not_due"}}
 const routes=cfg.routes.filter(x=>x.enabled)
 if(!routes.length)return {result:{skipped:"no_routes"}}
 const old=Storage.get<{at:number,token:string}>(LOCK),exitLock=Storage.get<{at:number,token:string}>(EXIT_LOCK);if((old&&t-old.at<120000)||(exitLock&&t-exitLock.at<45000))return {result:{skipped:"busy",warning:"采样正在进行"}}
 const token=String(t)+Math.random();Storage.set(LOCK,{at:t,token})
 const start=(Storage.get<number>(CURSOR)??0)%routes.length, budget=force?65000:24000
 try{
  let h=histories(),count=0,processed=0,incomplete=0;const errors:string[]=[]
  const pending:{r:Config["routes"][number],at:number,reason:string,retry:boolean}[]=[]
  const active=(r:Config["routes"][number])=>resetAt()===epoch&&localConfig().routes.some(x=>x.id===r.id&&x.node===r.node&&x.enabled)
  async function attempt(r:Config["routes"][number],at:number):Promise<string|null>{
   try{
    const pair=await benchmarkPair(r.node);if(!active(r))return null;
    pairs?.set(r.node,{...pair,at});if(pair.reused)return "结果复用";
    h=append(h,r,[at,pair.tcp,pair.tcp===null?"TCP 失败":"TCP"]);count++;return null
   }catch(e){return message(e)}
  }
  for(let i=0;i<routes.length;i++){
   if(resetAt()!==epoch)break
   const r=routes[(start+i)%routes.length],at=Date.now()
   if(i>0&&at-t>budget){pending.push({r,at,reason:"采样时间不足",retry:false});continue}
   processed++;
   const reason=await attempt(r,at)
   if(reason&&active(r))pending.push({r,at,reason,retry:true})
  }
  // Retry after giving every route its first opportunity; one retry only.
  // Do not fabricate a TCP failure from a missing/reused MCP response.
  for(const p of pending){
   if(!active(p.r))continue
   if(p.retry&&Date.now()-t+11000<=budget){
    await sleepy(350);if(!active(p.r))continue
    const reason=await attempt(p.r,Date.now());if(!reason)continue;p.reason=reason
   }
   if(!active(p.r))continue
   h=append(h,p.r,[p.at,null,"未完成："+p.reason.slice(0,100)]);incomplete++;errors.push(p.r.name+": "+p.reason)
  }
  if(resetAt()!==epoch)return {result:{skipped:"history_reset"}}
  Storage.set(CURSOR,(start+processed)%routes.length)
  if(count||incomplete){Storage.set(HISTORY,pruneHistory(h));Storage.set(START,t);Storage.set(LAST,Date.now())}
  return {result:{sampled:count,incomplete,warning:errors[0]}}
 }finally{if(Storage.get<{token:string}>(LOCK)?.token===token)Storage.set(LOCK,{at:0,token:""})}
}
async function readGroups(){
 let groups:any[]=[],offset=0
 for(let i=0;i<20;i++){const p=await call("loon_policy_list",{limit:100,offset});groups.push(...(p.items??[]));offset+=p.items?.length??0;if(!p.hasMore||!p.items?.length)break}
 return groups
}
export async function listExitGroups():Promise<string[]>{return (await readGroups()).map(g=>g.name).filter((n):n is string=>typeof n==="string"&&!!n)}
export async function discover(){
 const groups=await readGroups()
 const nodes=new Set<string>(["DIRECT"]),map=new Map(groups.map(x=>[x.name,x]))
 for(let i=0;i<groups.length;i+=3) await Promise.all(groups.slice(i,i+3).map(async g=>{let off=0;for(let j=0;j<100;j++){const p=await call("loon_policy_get",{group:g.name,limit:100,offset:off});for(const n of p.items??[])if(n.type==="node"&&n.name)nodes.add(n.name);if(!p.hasMore||!p.items?.length)break;off+=p.items.length}}))
 return {nodes:[...nodes],groups,map}
}
async function findExit(st:any,groups:any[]){
 return resolvePolicyExit(st,groups,localConfig().exitPolicy,async()=>{const r=await call("loon_rule_search",{source:"local",type:"FINAL",limit:1},undefined,5);return r.items?.find((x:any)=>x.type==="FINAL")?.policy},async(group)=>call("loon_policy_get",{group,limit:100},undefined,5))
}
// Summary samples follow the resolved exit even if not configured as a monitored route.
type ExitHistory=Record<string,Sample[]>;
const EXIT_DAY=86400000;
function getExitHistory():ExitHistory{return Object.fromEntries(Object.entries(Storage.get<ExitHistory>(EXIT_HISTORY)??{}).map(([k,a])=>[k,a.filter(x=>x[0]>resetAt())]))}
function currentExitSamples(o:Pick<Overview,"profile"|"exit">,t=Date.now()):Sample[]{
 const cfg=localConfig(),h=histories(),key=JSON.stringify([o.profile,o.exit]),map=new Map<number,Sample>();
 for(const r of cfg.routes)if(r.enabled&&r.node===o.exit&&h[r.id]?.node===o.exit)for(const x of h[r.id].samples)map.set(x[0],x);
 for(const x of getExitHistory()[key]??[])map.set(x[0],x);
 return [...map.values()].filter(x=>x[0]>=t-EXIT_DAY&&x[0]<=t&&!isUnattempted(x)).sort((a,b)=>a[0]-b[0]).slice(-1440);
}
function readExit(o:Pick<Overview,"profile"|"exit">):ExitReading{
 if(!o.exit||["—","REJECT","REJECT-DROP","REJECT-TINYGIF"].includes(o.exit))return {lastAt:null,lastMs:null,count:0,failureRate:null};
 const a=currentExitSamples(o),last=a[a.length-1],key=JSON.stringify([o.profile,o.exit]);
 const p=(Storage.get<Record<string,TimedPair>>(EXIT_PAIR)??{})[key],pair=p&&p.at>resetAt()&&p.at>=Date.now()-EXIT_DAY?p:undefined;
 return {lastAt:pair?.at??last?.[0]??null,lastMs:pair?pair.tcp:last?.[1]??null,count:a.length,failureRate:a.length?a.filter(s=>s[1]===null).length/a.length:null,reused:pair?.reused,reusedAt:pair?.reused?pair.at:undefined,webMs:pair?.web,webMeasured:pair?.webMeasured,pairAt:pair?.at};
}
async function measureExit(o:Pick<Overview,"profile"|"exit">,force=false,fresh?:TimedPair,interval=cellularIntervalOf(localConfig())):Promise<ExitReading>{
 const cfg=localConfig(),t=Date.now(),epoch=resetAt(),key=JSON.stringify([o.profile,o.exit]);
 if(!o.exit||["—","REJECT","REJECT-DROP","REJECT-TINYGIF"].includes(o.exit))return {lastAt:null,lastMs:null,count:0,failureRate:null};
 const prior=readExit(o),lastAttempt=prior.pairAt??0;
 if((!cfg.enabled&&!force)||(!fresh&&t-Math.max(lastAttempt,force?0:epoch)<(force?5000:interval*60000-1000)))return prior;
 const lock=Storage.get<{at:number,token:string}>(EXIT_LOCK),routeLock=Storage.get<{at:number,token:string}>(LOCK);
 if(!fresh&&((lock&&t-lock.at<45000)||(routeLock&&t-routeLock.at<120000)))return prior;
 const token=String(t)+Math.random();Storage.set(EXIT_LOCK,{at:t,token});
 try{
  const pair=fresh??{...await benchmarkPair(o.exit),at:t};if(resetAt()!==epoch||pair.at<=epoch)return readExit(o);
  const previous=Storage.get<Record<string,TimedPair>>(EXIT_PAIR)??{};previous[key]=pair;
  Storage.set(EXIT_PAIR,Object.fromEntries(Object.entries(previous).filter(([,v])=>v.at>resetAt()&&v.at>=t-EXIT_DAY).sort((a,b)=>b[1].at-a[1].at).slice(0,24)));
  if(!pair.reused&&!fresh){
   const all=getExitHistory();
   const h=Object.fromEntries(Object.entries(all).map(([k,a])=>[k,a.filter(x=>x[0]>=t-EXIT_DAY)]).filter(([,a])=>(a as Sample[]).length)) as ExitHistory;
   h[key]=[...(h[key]??[]),[pair.at,pair.tcp,pair.tcp===null?"TCP 失败":"TCP"] as Sample].slice(-1440);
   const keep=Object.entries(h).sort((a,b)=>(b[1][b[1].length-1]?.[0]??0)-(a[1][a[1].length-1]?.[0]??0)).slice(0,24);
   Storage.set(EXIT_HISTORY,Object.fromEntries(keep));
  }
 }catch(_){/* MCP errors are not measured TCP failures. */}
 finally{if(Storage.get<{token:string}>(EXIT_LOCK)?.token===token)Storage.set(EXIT_LOCK,{at:0,token:""})}
 return readExit(o);
}
// Observe the policy after route sampling. URL-test/fallback may update the
// selected member while benchmarks are running. Timestamp the observation, not
// completion of later latency work, so old results cannot masquerade as new.
async function observeExit():Promise<Pick<Overview,"mode"|"profile"|"exit"|"policy"|"exitNote"|"updated">>{
 const observedAt=Date.now(),[st,p]=await Promise.all([call("loon_status"),readGroups().catch(()=>[])]);
 return {mode:({rule:"自动分流",global:"全局代理",proxy:"全局代理",direct:"全局直连"} as any)[st.flowMode]??"未知",profile:st.activeProfile??"",...await findExit(st,p),updated:observedAt}
}
// Query only the boolean classification; never return or persist the actual SSID.
export async function detectedInterval(cfg=localConfig()):Promise<number>{
 if(sampleIntervalOf(cfg)===cellularIntervalOf(cfg))return sampleIntervalOf(cfg);
 try{const r=await call("loon_script_run",{code:'try{const c=JSON.parse($config.getConfig()||"{}");$done({wifi:typeof c.ssid==="string"&&!!c.ssid.trim()})}catch(_){$done({wifi:false})}',tag:"Loon Probe network type",timeout:3},undefined,4);return effectiveInterval(cfg,r?.result?.wifi===true)}catch{return cellularIntervalOf(cfg)}
}
export async function loadDashboard():Promise<Dashboard>{
 if(!hasKey())return {snap:null,overview:null,connectionVerified:false,error:"请先设置 MCP Key"}
 let connected=false;try{
  await importLegacyConfig()
  const freshPairs=new Map<string,TimedPair>(),interval=await detectedInterval()
  const [m,s,probe]=await Promise.all([call("loon_memory").catch(()=>({})),call("loon_request_stats").catch(()=>({})),sampleOrRead(freshPairs,interval).catch(e=>({error:message(e)}))])
  const telemetry={up:s.uploadBytes,down:s.downloadBytes,active:s.statuses?.active,mem:m.usedBytes}
  let overview:Overview={...await observeExit(),...telemetry};connected=true
  const fresh=freshPairs.get(overview.exit),priorPairAt=readExit(overview).pairAt;
  overview.exitReading=await measureExit(overview,false,fresh,interval)
  // An independent exit benchmark can itself change automatic selection.
  // Re-resolve once and, if it switched, use only the new exit's own saved
  // reading; never attach the prior node's latency or chase switches forever.
  if(!fresh&&overview.exitReading.pairAt!==undefined&&overview.exitReading.pairAt!==priorPairAt){
   try{
    const next=await observeExit(),same=next.exit===overview.exit&&next.profile===overview.profile;
    overview={...next,...telemetry,exitReading:same?overview.exitReading:readExit(next)}
   }catch{}
  }
  const error=(probe as any).error??((probe as any).result?.incomplete?undefined:(probe as any).result?.warning)
  const cadence=cronStatus().intervals,cronInterval=!error&&cronPhase()==="running"&&cadence&&[1,3,5,10,15].includes(cadence.wifi)&&[1,3,5,10,15].includes(cadence.cellular)?{wifi:cadence.wifiActive===true,minutes:cadence.wifiActive===true?cadence.wifi:cadence.cellular}:undefined;
  const result:Dashboard={overview,snap:snap(),connectionVerified:true,sampleInterval:interval,cronInterval,error,stale:!!error}
  const newer=Storage.get<Dashboard>(CACHE);
  if(newer?.overview&&newer.overview.updated>overview.updated)return {...newer,snap:snap(),connectionVerified:true}
  Storage.set(CACHE,result);return result
 }catch(e){return {...cached(),snap:snap(),connectionVerified:connected,sampleInterval:cellularIntervalOf(localConfig()),error:message(e),stale:true}}
}
// Separate reset watermark prevents archived or in-flight samples from returning
// even if Loon is offline or an older Cron script is still running.
export async function clearHistory(){
 const prior=cached(),ids=[...new Set([...Object.keys(Storage.get<Histories>(HISTORY)??{}),...localConfig().routes.map(r=>r.id)])]
 function clearLocal(cutoff:number){
  Storage.set(RESET,Math.max(cutoff,resetAt()));Storage.set(HISTORY,{});Storage.set(LAST,0);Storage.set(START,0);Storage.set(CURSOR,0);Storage.set(EXIT_HISTORY,{});Storage.set(EXIT_PAIR,{})
  const dashboard:Dashboard={...prior,snap:snap(),overview:prior.overview?{...prior.overview,exitReading:readExit(prior.overview)}:null}
  Storage.set(CACHE,dashboard);return dashboard
 }
 let dashboard=clearLocal(Date.now()),warning:string|undefined
 if(cronMode()){
  try{const r=await remote("clear_history",{routeIds:ids},10);if(!r.ok||!Number.isFinite(r.resetAt))throw Error("后台清除未确认");dashboard=clearLocal(r.resetAt)}
  catch{warning="本地历史已清除；后台暂未确认，后续同步会忽略清除前的记录。"}
 }
 return {dashboard,warning}
}
export async function probeNow(){
 await importLegacyConfig();
 let result:any;const freshPairs=new Map<string,TimedPair>();
 if(cronMode()){
  await pullCron().catch(()=>null);
  if(cronStatus().configured&&cronPhase()!=="cleanup"){result=await remote("probe",{},47).catch(()=>null);if(result)await pullCron().catch(()=>null)}
 }
 if(!result||result.result?.skipped==="disabled")result=await sampleNative(true,freshPairs);
 try{
  const target=await observeExit();const exit=await measureExit(target,true,freshPairs.get(target.exit));
  if(exit.count&&result?.result?.skipped==="no_routes")result={result:{sampled:1}};
 }catch{}
 return result
}
