// A rule-based client has no globally unique exit. Follow FINAL (or an
// explicitly chosen policy group), never depend on a profile author's names.
export type ExitTarget={exit:string,policy:string,exitNote?:string}
const nameOf=(v:any):string|undefined=>typeof v==="string"&&v.trim()&&v!=="—"?v:typeof v?.name==="string"&&v.name.trim()?v.name:undefined
const picked=(g:any)=>nameOf(g?.selected)??nameOf(g?.items?.find((x:any)=>x?.selected===true||x?.isSelected===true)?.name)
const isGroup=(g:any)=>g&&typeof g.name==="string"&&typeof g.type==="string"&&g.type!=="node"
export async function resolvePolicyExit(st:any,groups:any[],custom:string|undefined,readFinal:()=>Promise<string|undefined>,readGroup:(name:string)=>Promise<any>):Promise<ExitTarget>{
 if(st.flowMode==="direct")return {exit:"DIRECT",policy:"全局直连"}
 const map=new Map(groups.filter(isGroup).map(g=>[g.name,g]));const rule=st.flowMode==="rule",global=st.flowMode==="global"||st.flowMode==="proxy"
 let root:string|undefined,explicit=false
 if(global){root=nameOf(st.globalPolicy)??nameOf(st.selectedPolicy);if(!root)return {exit:"—",policy:"全局代理",exitNote:"未获取全局策略"}}
 else if(rule){
  root=nameOf(custom);explicit=!!root
  if(!root){try{root=nameOf(await readFinal())}catch{}}
  if(!root){
   const children=new Set([...map.values()].map(picked).filter(Boolean));const candidates=[...map.values()].filter(g=>!children.has(g.name)&&picked(g))
   if(candidates.length===1)root=candidates[0].name
   else return {exit:"—",policy:"自动分流",exitNote:"请选择出口策略组"}
  }
 }else return {exit:"—",policy:"—",exitNote:"未获取分流模式"}
 const chain:string[]=[],seen=new Set<string>();let current=root!;
 for(let depth=0;depth<20;depth++){
  if(seen.has(current))return {exit:"—",policy:chain.join(" › "),exitNote:"策略组循环引用"}
  let g=map.get(current);let detail:any
  // FINAL/global may directly target a node. If the group page was incomplete, query by name before treating it as a terminal.
  if(!g&&(explicit&&chain.length===0||groups.length===0)&&!['DIRECT','REJECT','REJECT-DROP','REJECT-TINYGIF'].includes(current)){try{detail=await readGroup(current);if(isGroup(detail)&&detail.name===current){g=detail;map.set(current,g)}}catch{}}
  if(!g){if(explicit&&chain.length===0)return {exit:"—",policy:current,exitNote:"策略组不可用，请重新选择"};return {exit:current,policy:chain.length?chain.join(" › "):global?"全局代理":"FINAL"}}
  seen.add(current);chain.push(current)
  if(g.type.toLowerCase()==="load-balance")return {exit:"—",policy:chain.join(" › "),exitNote:"负载均衡 · 无固定出口"}
  let next=picked(g)
  if(!next){try{detail=detail??await readGroup(current);next=picked(detail)}catch{}}
  if(!next)return {exit:"—",policy:chain.join(" › "),exitNote:"未获取选中节点"}
  current=next
 }
 return {exit:"—",policy:chain.join(" › "),exitNote:"策略链过长"}
}
