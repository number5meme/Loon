// Optional Loon Probe native TCP Cron. No embedded credentials; local loopback only.
(function(){
 const P="loon-probe.tcp.cron.v1.", DAY=86400000, now=()=>Date.now();
 function get(k,d=null){try{const v=$persistentStore.read(P+k);return v?JSON.parse(v):d}catch(_){return d}}
 function put(k,v){if(!$persistentStore.write(JSON.stringify(v),P+k))throw Error("存储失败")}
 function secret(){return $persistentStore.read(P+"key")||""}
 function setSecret(v){if(!$persistentStore.write(v,P+"key"))throw Error("Key 保存失败")}
 function clearSecret(){$persistentStore.write(undefined,P+"key");if(secret())throw Error("Key 清除失败")}
 function portOf(v){const n=v?.mcpPort??9270;if(!Number.isInteger(n)||n<1||n>65535)throw Error("MCP 端口须为 1–65535");return n}
 function config(v){portOf(v);if(!v||!Array.isArray(v.routes)||v.routes.length>12||!Number.isInteger(v.interval)||v.interval<1||v.interval>60)throw Error("无效设置");const ids=new Set();for(const r of v.routes){if(!/^[a-zA-Z0-9_-]{1,64}$/.test(r.id)||ids.has(r.id)||typeof r.node!=="string"||!r.node||typeof r.enabled!=="boolean")throw Error("无效线路");ids.add(r.id)}return v}
 // Legacy Cron uses interval only. Store the cellular interval there, and keep Wi-Fi separate.
 function normalized(v){config(v);const pick=(n,d)=>[1,3,5,10,15].includes(n)?n:d;const cell=pick(v.cellularInterval,5);return {...v,wifiInterval:pick(v.wifiInterval??v.interval,3),cellularInterval:cell,interval:cell}}
 function migrated(){const v=get("config");if(!v)return null;const c=normalized(v);if(v.wifiInterval!==c.wifiInterval||v.cellularInterval!==c.cellularInterval||v.interval!==c.interval)put("config",c);return c}
 function wifiNetwork(){try{const c=JSON.parse($config.getConfig()||"{}");return typeof c.ssid==="string"&&!!c.ssid.trim()}catch(_){return false}}
 function intervalOf(cfg){return wifiNetwork()?cfg.wifiInterval:cfg.cellularInterval}
 function previousStart(){const v=get("lastStart"),last=get("lastRun");return v&&v.completedAt===last?v:null}
 function configuredIntervals(){try{const raw=get("config");config(raw);const modern=[1,3,5,10,15].includes(raw.wifiInterval)&&[1,3,5,10,15].includes(raw.cellularInterval);return {wifi:modern?raw.wifiInterval:raw.interval,cellular:modern?raw.cellularInterval:raw.interval,wifiActive:wifiNetwork()}}catch(_){return null}}
 function installedEngine(){const tick=get("lastTick"),mark=get("engineTick");if(tick&&mark?.at===tick&&Number.isInteger(mark.capability))return {capability:mark.capability,version:typeof mark.version==="string"?mark.version:null};if(tick&&get("networkAwareTick")===tick)return {capability:1,version:"0.4.3"};return tick?{capability:0,version:null}:null}
 function state(){return {configured:!!secret(),lastTick:get("lastTick"),lastRun:get("lastRun"),lastStart:previousStart()?.at??null,intervals:configuredIntervals(),engine:installedEngine(),sampling:!!(get("lock")&&now()-get("lock").at<120000),error:get("error"),sampleWarning:get("sampleWarning"),mcpPort:portOf(get("config")),lastTickPort:get("lastTickPort")}}
 function sleep(ms){return new Promise(resolve=>setTimeout(resolve,ms))}
 function raw(node,key,port){return new Promise((resolve,reject)=>{
  let done=false;const complete=(err,data)=>{if(done)return;done=true;clearTimeout(timer);err?reject(Error(err)):resolve(data)}
  const timer=setTimeout(()=>complete("本机 MCP 超时"),10500);
  try{$httpClient.post({url:"http://127.0.0.1:"+port+"/mcp",node:"DIRECT",timeout:9000,"auto-redirect":false,"auto-cookie":false,headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json","Accept":"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"loon_benchmark_node",arguments:{node}}})},(e,r,d)=>{
   if(e||!r){complete("本机 MCP 连接失败");return}
   if(r.status===401||r.status===403){complete("MCP Key 或网络测试权限失效");return}
   let v;try{v=JSON.parse(d)}catch(_){try{v=String(d).split(/\r?\n/).filter(l=>l.startsWith("data:")).map(l=>{try{return JSON.parse(l.slice(5))}catch(_){return null}}).find(x=>x?.id===1)}catch(_){}}
   if(/benchmark_busy/i.test(JSON.stringify(v?.error??v?.result??{}))){complete("benchmark_busy");return}
   if(r.status<200||r.status>=300||!v||v.error||v.result?.isError){complete("原生测速接口暂不可用");return}
   let x=v.result?.structuredContent;try{if(!x)x=JSON.parse(v.result?.content?.find(x=>x.type==="text")?.text??"null")}catch(_){}
   if(x?.error){complete(/benchmark_busy/i.test(String(x.error))?"benchmark_busy":"原生测速接口暂不可用");return}
   const value=x?.results?.[node];
   if(typeof value!=="string"){complete("原生测速未返回节点结果");return}
   if(/^reused(?:\s*,|\s*$)/i.test(value.trim())){complete(null,"reused");return}
   const parts=value.split(",").map(s=>s.trim());
   if(parts.length===2){const m=/^(\d+(?:\.\d+)?)\s*ms$/i.exec(parts[0]);if(m){complete(null,Math.round(Number(m[1])));return}if(/timeout|fail|error|unavailable|^[-—]+$|^(-1)\s*ms$/i.test(parts[0])){complete(null,null);return}}
   if(/^(timeout|fail(?:ed|ure)?|error|unavailable|[-—]+)$/i.test(value.trim())){complete(null,null);return}
   complete("无法辨认原生 TCP 测速结果")
  })}catch(_){complete("本机 MCP 请求失败")}
 })}
 async function benchmark(node,key,port){for(let i=0;i<3;i++){try{return await raw(node,key,port)}catch(e){if(e.message!=="benchmark_busy")throw e;if(i<2)await sleep(500*(i+1))}}throw Error("Loon 正在执行其他测速")}
 function samples(r,kind="history"){const h=get(kind+"."+r.id);return h?.node===r.node&&Array.isArray(h.samples)?h.samples.filter(s=>Array.isArray(s)&&Number.isFinite(s[0])&&s[0]>=now()-DAY&&s[0]>(get("resetAt",0)||0)&&(s[1]===null||Number.isFinite(s[1]))).slice(-1440):[]}
 async function sample(force){
  const key=secret(),cfg=migrated();if(!key||!cfg)return {skipped:"disabled"};
  if(!cfg.enabled&&!force)return {skipped:"disabled"};
  const routes=cfg.routes.filter(r=>r.enabled);if(!routes.length)return {skipped:"no_routes"};
  const t=now(),legacy=get("lastRun",0)||0,epoch=get("resetAt",0)||0;
  const saved=previousStart(),last=saved?.at>epoch?saved:{at:legacy,scheduled:true};
  // Cron wakes on minute boundaries, not on completion time. Comparing slots
  // tolerates small differences in wake latency without skipping a full minute.
  const startAt=Math.max(last.at||0,epoch),interval=intervalOf(cfg);
  const due=last.at>epoch&&last.scheduled?Math.floor(t/60000)-Math.floor(startAt/60000)>=interval:t-startAt>=interval*60000-1000;
  if(!force&&!due)return {skipped:"not_due"};
  const lock=get("lock");if(lock&&t-lock.at<120000)return {skipped:"busy"};
  const token=String(t)+Math.random();put("lock",{at:t,token});
  let count=0,processed=0,incomplete=0,error=null;
  const start=(get("cursor",0)||0)%routes.length;
  try{
   const pending=[];
   const current=r=>secret()===key&&(get("resetAt",0)||0)===epoch&&get("config")?.routes?.some(x=>x.id===r.id&&x.node===r.node&&x.enabled);
   function record(r,at,ms,status){const kind=status.startsWith("未完成")?"incomplete":"history",h=samples(r,kind);h.push([at,ms,status]);put(kind+"."+r.id,{node:r.node,samples:h.slice(-1440)})}
   async function attempt(r,at){
    try{
     const ms=await benchmark(r.node,key,portOf(cfg));
     if(!current(r))return null;
     if(ms==="reused")return "结果复用";
     record(r,at,ms,ms===null?"TCP 失败":"TCP");count++;return null;
    }catch(e){return String(e.message||"测速异常").slice(0,100)}
   }
   for(let i=0;i<routes.length;i++){
    if(secret()!==key||(get("resetAt",0)||0)!==epoch)break;
    const r=routes[(start+i)%routes.length],at=now();
    if(i>0&&at-t>32000){pending.push({r,at,reason:"采样时间不足",retry:false});continue}
    processed++;
    const reason=await attempt(r,at);if(reason&&current(r))pending.push({r,at,reason,retry:true});
   }
   // Give every route its first opportunity before a bounded second attempt.
   for(const p of pending){
    if(!current(p.r))continue;
    if(p.retry&&now()-t+11000<=32000){
     await sleep(350);if(!current(p.r))continue;
     const reason=await attempt(p.r,now());if(!reason)continue;p.reason=reason;
    }
    if(!current(p.r))continue;
    record(p.r,p.at,null,"未完成："+p.reason);incomplete++;error=p.r.name+": "+p.reason;
   }
   if((get("resetAt",0)||0)!==epoch)return {skipped:"history_reset"};
   put("cursor",(start+processed)%routes.length);
   if(count||incomplete){const completedAt=now();put("lastRun",completedAt);put("lastStart",{at:t,scheduled:!force,completedAt})}
   put("error",null);put("sampleWarning",error);return {sampled:count,incomplete,warning:error}
  }finally{if(get("lock")?.token===token)put("lock",null)}
 }
 async function run(){
  let a={action:"tick"};if(typeof $argument!=="undefined"&&$argument){try{a=typeof $argument==="string"?JSON.parse($argument):$argument}catch(_){throw Error("无效参数")}}
  switch(a.action){
   case "setup":{
     const c=normalized(a.config);const k=typeof a.key==="string"?a.key.trim():"";if(!k||k.length>1024)throw Error("MCP Key 无效");
     // Test capability before retaining the credential. No value is returned or logged.
     const ms=await benchmark("DIRECT",k,portOf(c));if(ms===null)throw Error("原生 TCP 自检失败");
     if(!secret()||portOf(get("config"))!==portOf(c)){put("lastTick",null);put("lastTickPort",null)};put("config",c);setSecret(k);put("error",null);put("sampleWarning",null);return {ok:true,state:state(),testMs:typeof ms==="number"?ms:null}
   }
   case "configure":if(!secret())throw Error("尚未开启 Cron");put("config",normalized(a.config));return {ok:true,state:state()};
   case "status":return {state:state()};
   case "read":{
    const cfg=secret()?migrated():get("config"), since=a.since??{}, h={};let more=false
    for(const r of cfg?.routes??[]){const raw=(a.includeIncomplete?[...samples(r),...samples(r,"incomplete")].sort((x,y)=>x[0]-y[0]).slice(-1440):samples(r)).filter(s=>s[0]>Number(since[r.id]??0));if(raw.length>240)more=true;h[r.id]={node:r.node,samples:raw.slice(0,240)}}
    return {state:state(),histories:h,more}
   }
   case "clear_history":{
    const cutoff=now();put("resetAt",cutoff);const cfg=get("config"),ids=new Set((cfg?.routes??[]).map(r=>r.id));
    if(Array.isArray(a.routeIds))for(const id of a.routeIds.slice(0,100))if(typeof id==="string"&&/^[a-zA-Z0-9_-]{1,64}$/.test(id))ids.add(id);
    for(const id of ids){put("history."+id,null);put("incomplete."+id,null)};put("lastRun",null);put("lastStart",null);put("cursor",0);put("sampleWarning",null);return {ok:true,resetAt:cutoff,state:state()}
   }
   case "probe":return {result:await sample(true),state:state()};
   case "disable":if(state().sampling)throw Error("采样正在进行，请稍后重试");clearSecret();put("error",null);put("sampleWarning",null);return {ok:true,state:state()};
   case "tick":if(!secret())return {skipped:"disabled"};{const tick=now();put("lastTick",tick);put("networkAwareTick",tick);put("engineTick",{at:tick,capability:2,version:"0.5.6"});put("lastTickPort",portOf(get("config")));return sample(false);}
   default:throw Error("未知操作");
  }
 }
 run().then(r=>$done(r)).catch(e=>$done({error:String(e.message||"操作失败").slice(0,120)}))
})();
