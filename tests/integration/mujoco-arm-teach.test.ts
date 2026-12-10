import {afterEach,describe,expect,test} from 'vitest';
import {cp,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {readArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import {readTeachRecord} from '../../packages/lab-runtime/src/v2/armtask/teach-record';
import {sealProgramSet,type ArmProgramSetV1} from '../../packages/lab-runtime/src/v2/armtask/taught';
import {XARM6_SI,forwardKinematics} from '../../packages/lab-runtime/src/v2/models/arm-kinematics';
import {ARM_ONLY_SET_ID} from '../../packages/lab-runtime/src/v2/capabilities';
import {loadOracleProfile} from '../../packages/lab-runtime/src/v2/algorithm/checker';
import {validateArmTaskReport} from '../../packages/lab-runtime/src/v2/navigation2d/contracts';
import type {ScenarioRun} from '../../packages/lab-runtime/src/v2/scenario-runner';
import {mujocoGateway,mujocoInput,mujocoProcessScope,mujocoReady,mujocoRoot,mujocoTemp,mujocoWorkers,removeMujocoDirs} from '../support/mujoco-arm';
import {writeArtifact} from '../support/joint-handoff';
const cell=readArmCellFixture(mujocoRoot),oracle=loadOracleProfile().profile.mujocoArm!,runs:ScenarioRun[]=[];
// CLD14 record hooks: LAB_A2_SEED (default 7, the seed of records A and B) and LAB_A2_JOG='joint:deltaRad' (default '0:0.001', record B's teach chain) pick the seed and the
// final jog before each sampled waypoint. With LAB_A2_SAMPLED_OUT the sampled job record is written and not replayed here: its first replay is the native one.
const SEED=Number(process.env.LAB_A2_SEED??7),[JOG_JOINT,JOG_RAD]=(process.env.LAB_A2_JOG??'0:0.001').split(':').map(Number);
if(!Number.isSafeInteger(SEED)||SEED<0||!Number.isInteger(JOG_JOINT)||JOG_JOINT!<0||JOG_JOINT!>5||!Number.isFinite(JOG_RAD)||Math.abs(JOG_RAD!)>.01)throw Error('LAB_A2_SEED_OR_JOG_INVALID');
afterEach(async()=>{for(const r of runs.splice(0))await r.close();expect(mujocoWorkers()).toEqual([]);await removeMujocoDirs();});
const directories=new WeakMap<ScenarioRun,string>();
async function open(){
 const gw=await mujocoGateway(),directory=join(await mujocoTemp('mj-teach-'),'run');
 const r=mujocoProcessScope.observeRun(await gw.sim.simulationFactory(mujocoInput(cell.project,SEED,'MJ-ARM-TEACH01',ARM_ONLY_SET_ID),{directory,catalog:gw.sim.catalog,enabledBackends:['mujoco_arm']}));
 runs.push(r);directories.set(r,directory);await r.start();await act(r,'step',{ticks:25});return r;
}
const act=async(r:ScenarioRun,kind:string,payload:object)=>{const v=await r.snapshot();return r.action({actionId:kind+'-'+v.run.runRevision,expectedRevision:v.run.runRevision,kind,payload});};
function route(r:ScenarioRun){
 const waypoints:ArmProgramSetV1['waypoints']={};
 for(const [k,q] of Object.entries(cell.programs.waypoints)){const t=forwardKinematics(XARM6_SI,q).tcp;waypoints['t-'+k]={q:[...q],measuredQ:[...q],tcp:{position:[...t.position],quaternionXyzw:[...t.quaternionXyzw]},gripperOpeningM:cell.physics.gripper.openingMaxM};}
 const steps=['cup-pick','cup-place'].flatMap(k=>cell.programs.choreography[k]!.map(s=>({...s,waypoint:'t-'+s.waypoint})));
 return sealProgramSet({schemaVersion:1,documentType:'arm-program-set',id:'fixture-route',revision:1,modelId:XARM6_SI.id,modelRevision:XARM6_SI.revision,taughtIn:{runId:r.id,scenarioId:'MJ-ARM-TEACH01',fixture:{id:cell.cell.id,revision:cell.cell.revision}},provenance:'taught_in_simulation',calibration:'not_calibrated',accepted:false,waypoints,programs:{demo:{steps}},motion:{profile:'quintic-sync-v1',speedFraction:.5}});
}
describe.skipIf(!mujocoReady)('MuJoCo teach, one worker per run',()=>{
 test('TCH01: joint and TCP jog settle on engine measurements',async()=>{
  const r=await open();await act(r,'jog',{mode:'joint',joint:0,deltaRad:.05});const first=(await act(r,'step',{ticks:75})).armTask!.teach!;
  expect(Math.abs(first.measuredQ[0]!-first.commandedQ[0]!)).toBeLessThanOrEqual(oracle.reachTolRad);
  await act(r,'jog',{mode:'tcp',linearM:[0,0,.01],angularRad:[0,0,0]});const next=(await act(r,'step',{ticks:75})).armTask!.teach!;
  expect(next.tcp.position[2]).toBeCloseTo(first.tcp.position[2]!+.01,3);
 },120000);
 test('manual pad closure holds the cup at pick and holds nothing at home',async()=>{
  const r=await open();await act(r,'gripper',{openingM:.03});const air=await act(r,'step',{ticks:80});expect(air.armTask!.props.filter(p=>p.at==='held')).toEqual([]);
  await act(r,'gripper',{openingM:cell.physics.gripper.openingMaxM});await act(r,'step',{ticks:50});const {digest,...base}=route(r);expect(digest).toHaveLength(64);
  base.programs.demo!.steps=[{waypoint:'t-pickApproach'},{waypoint:'t-pick'}];await act(r,'runTaught',{program:'demo',programSet:sealProgramSet(base)});await act(r,'step',{ticks:500});
  await act(r,'gripper',{openingM:.03});const atPick=await act(r,'step',{ticks:100});expect(atPick.armTask!.props.filter(p=>p.at==='held').map(p=>p.propId)).toEqual(['cup-1']);
 },120000);
 test('the sweep refuses a jog into the receiver support before the engine receives its target',async()=>{
  const r=await open(),jog={mode:'joint',joint:0,deltaRad:.05};
  for(let i=0;i<18;i++){await act(r,'jog',jog);const v=await act(r,'step',{ticks:70});if(v.armTask!.armLatched)throw Error('APPROACH_LATCHED:'+i+':'+JSON.stringify(v.armTask!.teach!.stop));}
  const before=(await r.snapshot()).armTask!.teach!.commandedQ;await expect(act(r,'jog',jog)).rejects.toThrow('JOG_COLLISION');
  const after=await act(r,'step',{ticks:20});expect(after.armTask!.teach!.commandedQ).toEqual(before);
  expect((await r.report() as unknown as {armTask:{collisions:{disallowedContacts:number}}}).armTask.collisions.disallowedContacts).toBe(0);
 },120000);
 test('TCH05/TCH06: a program composed from saved engine waypoints earns a receipt and replays exactly',async()=>{
  const r=await open(),guide=route(r);
  const move=async(steps:string[])=>{
   const {digest,...d}=guide;expect(digest).toHaveLength(64);
   d.programs={positioning:{steps:steps.map(waypoint=>({waypoint:'t-'+waypoint}))}};
   try{await act(r,'runTaught',{program:'positioning',programSet:sealProgramSet(d)});}catch(e){throw Error(JSON.stringify({steps,refusal:(await r.snapshot()).armTask!.teach!.lastRefusal}),{cause:e});}
   let v=await r.snapshot();while(v.armTask!.jobs.at(-1)!.status==='running')v=await act(r,'step',{ticks:40});
   expect(v.armTask!.jobs.at(-1),JSON.stringify({steps,tick:v.tick,stop:v.armTask!.teach!.stop,attention:v.attention})).toMatchObject({status:'completed'});return v;
  };
  // Use fixture waypoints to position the arm. Jog the final increment and sample both the command and the worker observation through saveWaypoint.
  const saveTicks:{name:string;tick:number;actionId:string}[]=[];
  for(const name of ['home','high','placeApproach','place','lift','pickApproach','pick']){
   if(name==='lift')await move(['placeApproach','high','home','pickApproach','lift']);else if(name!=='home')await move([name]);
   await act(r,'jog',{mode:'joint',joint:JOG_JOINT,deltaRad:JOG_RAD});await act(r,'step',{ticks:60});const saved=await act(r,'saveWaypoint',{name:'s-'+name});saveTicks.push({name:'s-'+name,tick:saved.tick,actionId:saved.armTask!.teach!.lastCommand!.actionId});
  }
  const sampled=(await r.snapshot()).armTask!.teach!.waypoints;expect(sampled).toHaveLength(7);
  expect(sampled.some(p=>p.q.some((q,i)=>q!==p.measuredQ[i]))).toBe(true);
  const steps=guide.programs.demo!.steps.map(step=>({...step,waypoint:'s-'+step.waypoint.slice(2)}));
  const {digest,...d}=guide;expect(digest).toHaveLength(64);
  const doc=sealProgramSet({...d,id:'sampled-engine-points',waypoints:Object.fromEntries(sampled.map(({name,...point})=>[name,point])),programs:{sampled:{steps}}});
  await act(r,'cancel',{});const teachingDir=join(directories.get(r)!,'teach-record');
  const teachingRecord=await readTeachRecord(teachingDir);
  for(const {name,tick} of saveTicks){const row=teachingRecord.ticks[tick-1]!;expect(doc.waypoints[name]).toMatchObject({q:row.targets.q,measuredQ:row.state.q,gripperOpeningM:row.state.gripperOpeningM});}
  writeArtifact('arm-teach-saved-waypoints.json',{sourceRun:r.id,manifestSha256:teachingRecord.manifestSha256,saveTicks,programSetDigest:doc.digest});
  const jobRun=await open();try{await act(jobRun,'runTaught',{program:'sampled',programSet:doc});}catch(e){
   const refusal=(await jobRun.snapshot()).armTask!.teach!.lastRefusal;throw Error(JSON.stringify({refusal,point:sampled.find(p=>refusal?.detail.startsWith(p.name))}),{cause:e});
  }let v=await jobRun.snapshot();while(v.armTask!.jobs.at(-1)!.status==='running')v=await act(jobRun,'step',{ticks:40});
  const report=(await jobRun.report() as unknown as {armTask:{jobs:object[]}}).armTask;
  console.log('sampled job',JSON.stringify(report.jobs.at(-1)));expect(report.jobs.at(-1)).toMatchObject({program:'sampled',status:'completed',grip:{objectPresent:true},place:{insideMargin:true,restingOn:'tray'}});
  await act(jobRun,'cancel',{});const dir=join(directories.get(jobRun)!,'teach-record'),record=await readTeachRecord(dir);
  if(process.env.LAB_A2_SAMPLED_OUT){
   await cp(teachingDir,process.env.LAB_A2_SAMPLED_OUT+'-teaching',{recursive:true,errorOnExist:true,force:false});
   await cp(dir,process.env.LAB_A2_SAMPLED_OUT,{recursive:true,errorOnExist:true,force:false});await writeFile(process.env.LAB_A2_SAMPLED_OUT+'-program.json',JSON.stringify(doc,null,2)+'\n',{flag:'wx'});
  }
  writeArtifact('arm-teach-sampled.json',report);if(process.env.LAB_A2_SAMPLED_OUT)return;
  const gw=await mujocoGateway(),input=mujocoInput(cell.project,SEED,'MJ-ARM-TEACH01',ARM_ONLY_SET_ID);input.armTask={replayOf:{runId:jobRun.id}};
  const replay=mujocoProcessScope.observeRun(await gw.sim.simulationFactory(input,{directory:join(await mujocoTemp('mj-replay-sampled-'),'run'),catalog:gw.sim.catalog,enabledBackends:['mujoco_arm'],teachReplay:{record}}));
  runs.push(replay);v=await replay.start();while(v.run.status==='running')v=await act(replay,'step',{ticks:500});
  const result=(await replay.report() as unknown as {armTask:{replay:object}}).armTask.replay;writeArtifact('arm-teach-sampled-replay.json',result);
  expect(result).toMatchObject({match:true,ticks:record.ticks.length,stateDigest:record.manifest.stateDigest,firstDivergence:null});
 },240000);
 test('TCH05: admitted fixture route must have a physical grip and receiver receipt',async()=>{
  const r=await open(),doc=route(r);await act(r,'runTaught',{program:'demo',programSet:doc});
  let v=await r.snapshot();while(v.armTask!.jobs[0]!.status==='running'&&v.tick<6000)v=await act(r,'step',{ticks:100});
  const report=(await r.report() as unknown as {armTask:{jobs:object[];receiver:object}}).armTask;console.log('taught route',JSON.stringify({tick:v.tick,job:report.jobs[0]}));
  expect(report.jobs[0]).toMatchObject({program:'demo',status:'completed',grip:{objectPresent:true},place:{insideMargin:true}});expect(report.receiver).toMatchObject({envelope:'inside'});
  expect(validateArmTaskReport(report).ok).toBe(true);writeArtifact('arm-teach-taught.json',report);
  await act(r,'cancel',{});const dir=join(directories.get(r)!,'teach-record'),record=await readTeachRecord(dir);
  if(process.env.LAB_A2_RECORD_OUT)await cp(dir,process.env.LAB_A2_RECORD_OUT,{recursive:true,errorOnExist:true,force:false});
  const gw=await mujocoGateway(),input=mujocoInput(cell.project,SEED,'MJ-ARM-TEACH01',ARM_ONLY_SET_ID);input.armTask={replayOf:{runId:r.id}};
  const replay=mujocoProcessScope.observeRun(await gw.sim.simulationFactory(input,{directory:join(await mujocoTemp('mj-replay-'),'run'),catalog:gw.sim.catalog,enabledBackends:['mujoco_arm'],teachReplay:{record}}));
  runs.push(replay);await replay.start();await act(replay,'step',{ticks:record.ticks.length+1});
  const result=(await replay.report() as unknown as {armTask:{replay:object}}).armTask.replay;
  writeArtifact('arm-teach-replay.json',result);console.log('TCH06',JSON.stringify(result));expect(result).toMatchObject({match:true,ticks:record.ticks.length,stateDigest:record.manifest.stateDigest,firstDivergence:null});
 },240000);
});
