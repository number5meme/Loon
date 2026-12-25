import {Config,Snapshot,chartHoursOf,sampleIntervalOf,cellularIntervalOf} from "./model"
export type SaveState={phase:"idle"|"pending"|"saving"|"saved"|"error",error?:string}
export type DraftRecord={base:Config,attempt?:Config,draft:Config}
export const sameConfig=(a:Config,b:Config)=>JSON.stringify([a.interval,cellularIntervalOf(a),a.enabled,a.routes,chartHoursOf(a),a.exitPolicy??""])===JSON.stringify([b.interval,cellularIntervalOf(b),b.enabled,b.routes,chartHoursOf(b),b.exitPolicy??""])
export function recoverDraft(base:Config,record?:DraftRecord|null):Config{
 try{if(record&&(sameConfig(base,record.base)||(record.attempt&&sameConfig(base,record.attempt)))&&!sameConfig(base,record.draft))return record.draft}catch{}
 return base
}
// A single writer for monitor config, including the remote Cron configuration.
// Keep drafts separate from the active configuration until saveConfig succeeds.
export class MonitorAutosave{
 private base:Config;private draft:Config;private attempt?:Config;private running:Promise<boolean>|null=null;
 private timer:ReturnType<typeof setTimeout>|null=null;private deadline=0;private paused=false;private revision=0;private blocked=-1;
 constructor(base:Config,draft:Config,private save:(cfg:Config)=>Promise<Snapshot>,private onDraft:(cfg:Config)=>void,private onSaved:(snap:Snapshot)=>void,private onState:(state:SaveState)=>void,private onRecord:(record:DraftRecord|null)=>void){this.base=base;this.draft=draft}
 get current(){return this.draft}
 get dirty(){return !sameConfig(this.base,this.draft)}
 private clearTimer(){if(this.timer!==null){clearTimeout(this.timer);this.timer=null}}
 private remember(){this.onRecord(this.dirty||this.running?{base:this.base,attempt:this.attempt,draft:this.draft}:null)}
 edit(change:(cfg:Config)=>Config,delay=0){
  const raw=change(this.draft),next={...raw,interval:sampleIntervalOf(raw),cellularInterval:cellularIntervalOf(raw)}
  if(sameConfig(next,this.draft))return
  this.draft=next;this.revision++;this.blocked=-1;this.deadline=Date.now()+delay;
  this.onDraft(next);this.remember();this.onState({phase:this.running?"saving":this.dirty?"pending":"saved"});this.schedule()
 }
 adopt(cfg:Config){if(this.dirty||this.running)return;this.base=cfg;this.draft=cfg;this.onDraft(cfg);this.remember()}
 private schedule(){
  this.clearTimer();if(this.paused||this.running||!this.dirty||this.blocked===this.revision)return;
  this.timer=setTimeout(()=>{this.timer=null;void this.start()},Math.max(0,this.deadline-Date.now()))
 }
 async pause(){this.paused=true;this.clearTimer();if(this.running)await this.running}
 resume(){this.paused=false;this.schedule()}
 private start():Promise<boolean>{
  if(this.running)return this.running
  if(!this.dirty)return Promise.resolve(true)
  const target=this.draft,rev=this.revision;
  this.attempt=target;this.onState({phase:"saving"});
  const task=Promise.resolve().then(async()=>{
   let snap:Snapshot
   try{snap=await this.save(target)}catch(e){
    if(this.revision===rev){this.blocked=rev;this.onState({phase:"error",error:e instanceof Error?e.message:"保存失败"})}
    else this.onState({phase:"pending"})
    return false
   }
   this.base=target;this.onSaved(snap);this.onState({phase:this.dirty?"pending":"saved"});return true
  }).finally(()=>{this.running=null;this.attempt=undefined;this.remember();this.schedule()})
  this.running=task;this.remember();return task
 }
 async flush():Promise<boolean>{
  this.clearTimer()
  while(this.dirty||this.running){
   const running=this.running
   if(!running)this.blocked=-1
   const ok=await(running??this.start())
   this.clearTimer()
   if(!ok&&this.blocked===this.revision)return false
  }
  this.remember();return true
 }
}
