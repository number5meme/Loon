import {AppIntentManager,AppIntentProtocol,Widget} from "scripting"
import {probeNow} from "./client"
export const RefreshIntent=AppIntentManager.register({name:"LoonProbeRefresh",protocol:AppIntentProtocol.AppIntent,perform:async (_:undefined)=>{try{await probeNow()}finally{Widget.reloadAll()}}})
