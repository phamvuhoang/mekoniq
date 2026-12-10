#!/usr/bin/env node
// CLD14 measuring aid, not a verdict: replays a teach record (MuJoCo; a mock record for the self-check) as `lab-armtask.mjs replay` does, one tick per step, and writes the difference between the recorded and the
// replayed engine state at every tick (q and dq per joint, gripper opening, prop positions, held props, collisions), so that the cross-platform tolerance can be chosen from data.
// dq as compared (P1, approved 2026-12-10 after CLD14 B): dqTickMeanRadS, the difference of the tick-mean velocity (q_t - q_t-1)/tick of recorded and replayed q, the quantity a
// tolerance-mode replay checks against dqRadS. dqRadS is the instantaneous engine dq at the tick's end, kept as an observation only (summary.compared).
// The run is a tolerance-mode replay with a measuring bound (MEASURE) so a continuous difference never ends it; a discrete one (held props, collisions, prop count) still ends it at its tick.
//   node scripts/a2-cld14-deviation.mjs --record DIR --out DIR [--python PATH] [--source SHA]
// DIR/deviation.ndjson (one line per compared tick) and DIR/summary.json. --python defaults to <source>/.venv-mujoco/bin/python, --source to the path-based source commit.
// Exit 0 written (whatever the differences), 1 written up to the tick where the run broke (e.g. PLANT_UNSTABLE; summary.runError), 2 bad usage, an existing DIR, a refused record or
// a missing prerequisite (nothing written). accepted:false everywhere.
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {lstatSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tsImport} from 'tsx/esm/api';
import {sourceCommit} from './repo-identity.mjs';
const MEASURE=1e9,root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),workerRoot=join(root,'robotics/simulation-mujoco'),o={};
const usage=m=>{console.error(`${m}\nusage: a2-cld14-deviation.mjs --record DIR --out DIR [--python PATH] [--source SHA]`);process.exit(2);};
const argv=process.argv.slice(2);for(let i=0;i<argv.length;i+=2){const k=argv[i]?.slice(2),v=argv[i+1];if(!['record','out','python','source'].includes(k)||!v||v.startsWith('--')||k in o)usage(`BAD_OPTION:${argv[i]}`);o[k]=v;}
if(!o.record||!o.out)usage('MISSING_OPTION');
const out=resolve(o.out),exists=(()=>{try{lstatSync(out);return true;}catch{return false;}})();if(exists)usage(`OUT_EXISTS: ${out}`);
const json=v=>JSON.stringify(v,null,2)+'\n',max=(a,b)=>b.value>a.value?b:a;
let run,temp;
try{
 const rt=p=>tsImport(join(root,'packages/lab-runtime/src/v2',p),import.meta.url);
 const [{readTeachRecord,teachState},{readArmCellFixture},{createArmTaskRun},{defaultCatalog,ARM_ONLY_SET_ID},{mujocoFromOptions},{TICK_MS}]=await Promise.all(['armtask/teach-record.ts','armtask/fixture.ts','armtask/runner.ts','capabilities.ts','simulation3d/mujoco.ts','clock.ts'].map(rt));
 const record=await readTeachRecord(resolve(o.record)),identity=record.manifest.identity;
 const simulation=identity.plant.id==='mujoco_arm';
 temp=await mkdtemp(join(tmpdir(),'cld14-deviation-'));const cell=readArmCellFixture(workerRoot);
 let runtime,catalog=defaultCatalog;
 if(simulation){const probe=await mujocoFromOptions({enabled:true,python:o.python??join(root,'.venv-mujoco/bin/python'),workerRoot,lockPath:join(workerRoot,'requirements.lock'),directory:join(temp,'probe')});
  runtime=probe.arm.runtime;if(!runtime)throw Error('MUJOCO_PREREQUISITE_MISSING: '+probe.arm.capability.reason);catalog={...defaultCatalog,backends:defaultCatalog.backends.map(b=>b.id===probe.arm.capability.id?probe.arm.capability:b)};}
 const tolerance={qRad:MEASURE,dqRadS:MEASURE,gripperM:MEASURE,propM:MEASURE};
 const input={project:cell.project,scenarioId:identity.scenario.id,scenarioRevision:identity.scenario.revision,seed:identity.seed,mode:simulation?'simulation':'mock',backendSetId:simulation?ARM_ONLY_SET_ID:'mock-arm',access:'simulated',sourceCommit:o.source??sourceCommit(root),armTask:{replayOf:{runId:identity.runId}}};
 run=await createArmTaskRun(input,{runtime,catalog,directory:join(temp,'run'),enabledBackends:[identity.plant.id],teachReplay:{record,tolerance}});
 if(!run.st)throw Error('RUN_STATE_UNAVAILABLE');
 const rows=[],peak={q:Array(6).fill(null),dq:Array(6).fill(null),mean:Array(6).fill(null)};let recordedPrevious=record.manifest.initial.q,previous=record.manifest.initial.q,gripper=null,props=null,discrete=null,last=0;
 let runError=null,v=await run.start();
 try{while(v.run.status==='running'){
  v=await run.action({kind:'step',actionId:'deviation-'+v.run.runRevision,expectedRevision:v.run.runRevision,payload:{ticks:1}});
  const obs=run.st.obs;if(!obs||obs.tick===last)continue;
  if(obs.tick!==last+1)throw Error('TICK_SKIPPED:'+last+'->'+obs.tick);last=obs.tick;
  const rec=record.ticks[obs.tick-1],a=rec.state,b=teachState(obs,previous,rec.targets.gripperOpeningM);
  const dmean=a.q.map((x,i)=>Math.abs((x-recordedPrevious[i])-(b.q[i]-previous[i]))*1000/TICK_MS);previous=b.q;recordedPrevious=a.q;
  const dq=a.q.map((x,i)=>Math.abs(x-b.q[i])),ddq=a.dq.map((x,i)=>Math.abs(x-b.dq[i])),dg=Math.abs(a.gripperOpeningM-b.gripperOpeningM);
  const sameProps=a.props.length===b.props.length&&a.props.every((p,i)=>p.propId===b.props[i].propId&&p.restingOn===b.props[i].restingOn);
  const dp=sameProps?Math.max(0,...a.props.flatMap((p,i)=>p.xyzStationM.map((x,j)=>Math.abs(x-b.props[i].xyzStationM[j])))):null;
  const row={tick:obs.tick,qRad:dq,dqTickMeanRadS:dmean,dqRadS:ddq,gripperM:dg,propM:dp,dqBasis:[a.dqBasis,b.dqBasis],heldPropIdsEqual:JSON.stringify(a.heldPropIds)===JSON.stringify(b.heldPropIds),collisionIdsEqual:JSON.stringify(a.collisionIds)===JSON.stringify(b.collisionIds),propsEqual:sameProps};
  rows.push(row);
  for(let i=0;i<6;i++){peak.q[i]=max(peak.q[i]??{value:-1},{value:dq[i],tick:obs.tick});peak.dq[i]=max(peak.dq[i]??{value:-1},{value:ddq[i],tick:obs.tick});peak.mean[i]=max(peak.mean[i]??{value:-1},{value:dmean[i],tick:obs.tick});}
  gripper=max(gripper??{value:-1},{value:dg,tick:obs.tick});if(dp!==null)props=max(props??{value:-1},{value:dp,tick:obs.tick});
  if(!discrete&&(!row.heldPropIdsEqual||!row.collisionIdsEqual||!sameProps||a.dqBasis!==b.dqBasis))discrete={tick:obs.tick,heldPropIds:[a.heldPropIds,b.heldPropIds],collisionIds:[a.collisionIds,b.collisionIds],props:sameProps?null:[a.props,b.props],dqBasis:[a.dqBasis,b.dqBasis]};
 }}catch(e){runError={message:e.message,lastComparedTick:last};}
 const replay=runError?null:(await run.report()).armTask.replay;if(!runError&&!replay)throw Error('REPLAY_RESULT_MISSING');
 await mkdir(out);await writeFile(join(out,'deviation.ndjson'),rows.map(r=>JSON.stringify(r)).join('\n')+'\n',{flag:'wx'});
 const summary={schemaVersion:1,documentType:'a2-cld14-deviation',accepted:false,purpose:'measuring aid for choosing the CLD14 tolerance; not a CLD14 result',
  record:{runId:identity.runId,manifestSha256:record.manifestSha256,platform:identity.platform,scenario:identity.scenario.id,seed:identity.seed,engineVersion:identity.plant.engineVersion,ticks:record.ticks.length},
  replayedOn:{platform:process.platform+'-'+process.arch,engineVersion:runtime?.engineVersion??null,sourceCommit:input.sourceCommit},measuringBound:MEASURE,compared:{dq:'tickMean',dqRadS:'observation'},ticksCompared:rows.length,
  runError,stateDigestEqual:replay?replay.stateDigest===replay.recordedStateDigest:null,firstDiscreteDifference:discrete,max:{qRad:peak.q,dqTickMeanRadS:peak.mean,dqRadS:peak.dq,gripperM:gripper,propM:props},replay};
 await writeFile(join(out,'summary.json'),json(summary),{flag:'wx'});console.log(json({ticksCompared:rows.length,stateDigestEqual:summary.stateDigestEqual,firstDiscreteDifference:discrete?.tick??null,runError}));if(runError)process.exitCode=1;
}catch(e){console.error(e.message);process.exitCode=2;}
finally{await run?.close();if(temp)await rm(temp,{recursive:true,force:true});}
process.exit(process.exitCode??0);
