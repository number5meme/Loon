// Optional Shortcuts entry: take a single sample and refresh the widget.
import {Script,Widget} from "scripting"
import {probeNow} from "./client"
async function main(){try{await probeNow();Widget.reloadAll();Script.exit("Loon Probe sampling complete")}catch(e){Script.exit("Loon Probe: "+String(e))}}
void main()
