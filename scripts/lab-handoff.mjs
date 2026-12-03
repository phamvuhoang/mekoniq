#!/usr/bin/env node
// Static handoff conformance (A0/X0 spec §7.4): the interface document, then the receiver and giver sides of a joint fixture, from files, with no runtime.
//   node scripts/lab-handoff.mjs check --interface FILE --world DIR
// FILE is a HandoffInterfaceV1 document; the arm cell's programs.json beside it is the giver's program set. DIR is a joint fixture (lab-world-scene.json and the files it names);
// the interface's fixture sources resolve inside DIR's parent, confined there. The station mount is the joint world's (receiving support centre at the policy dock pose).
// Prints one JSON line {ok,issues,interfaceDigest}; exit 0 no issue, 1 issues, 2 bad usage or a file that cannot be read.
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tsImport} from 'tsx/esm/api';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),rt=p=>tsImport(join(root,'packages/lab-runtime/src/v2',p),import.meta.url);
const usage=(m)=>{console.error(`${m}\nusage: lab-handoff.mjs check --interface FILE --world DIR`);process.exit(2);};
const [command,...args]=process.argv.slice(2),o={};
for(let i=0;i<args.length;i++){const a=args[i];if(!['--interface','--world'].includes(a)||!args[i+1]||args[i+1].startsWith('--'))usage(`BAD_ARGUMENT:${a}`);o[a.slice(2)]=resolve(args[++i]);}
if(command!=='check')usage(`UNKNOWN_COMMAND:${command??''}`);
if(!o.interface||!o.world)usage('INTERFACE_AND_WORLD_REQUIRED');
const [H,{confined},{validateWorldScene},{MUJOCO_ARM_RELEASE_TIMEOUT_TICKS},{documentDigest}]=await Promise.all(['simulation3d/handoff-interface.ts','armtask/fixture.ts','simulation3d/world-scene.ts','simulation3d/mujoco-arm-ports.ts','navigation2d/contracts.ts'].map(rt));
let doc,armPrograms,world,mount,fixtures;
try{
 const need=(read,p)=>read(p)??(()=>{throw Error(`cannot read ${p}`);})(),json=b=>JSON.parse(Buffer.from(b).toString('utf8'));
 const own=confined(dirname(o.interface)),dir=confined(o.world);fixtures=confined(dirname(o.world));
 doc=json(need(own,basename(o.interface)));armPrograms=need(own,'programs.json');
 const scene=json(need(dir,'lab-world-scene.json'));validateWorldScene(scene);
 world=H.jointWorldFiles(scene,new Map([scene.handoffPolicyRef,scene.models.mobilePhysical,scene.models.emptyLoad,scene.programsRef,scene.models.armPhysics].map(r=>[r.path,need(dir,r.path)])));
 mount=H.jointStationMount(world);
}catch(e){usage(`UNREADABLE: ${e instanceof Error?e.message:String(e)}`);}
const issues=H.checkHandoffInterface(doc,{readFixture:fixtures,constants:{MUJOCO_ARM_RELEASE_TIMEOUT_TICKS}});
if(!issues.some(i=>i.code==='HANDOFF_SCHEMA_INVALID'))try{issues.push(...H.checkReceiverConformance(doc,mount,world),...H.checkGiverConformance(doc,mount,world,armPrograms));}catch(e){usage(`UNREADABLE: ${e instanceof Error?e.message:String(e)}`);}
let interfaceDigest=null;try{interfaceDigest=documentDigest(doc,'digest');}catch{/* not a document: the schema issues say so */}
console.log(JSON.stringify({ok:issues.length===0,issues,interfaceDigest}));
process.exit(issues.length?1:0);
