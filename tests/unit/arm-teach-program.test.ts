import {afterEach,expect,test} from 'vitest';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {readArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import {createArmTaskRun} from '../../packages/lab-runtime/src/v2/armtask/runner';
import {sealProgramSet,type ArmProgramSetV1} from '../../packages/lab-runtime/src/v2/armtask/taught';
import {XARM6_SI,forwardKinematics} from '../../packages/lab-runtime/src/v2/models/arm-kinematics';
import type {ScenarioRun} from '../../packages/lab-runtime/src/v2/scenario-runner';
const cell=readArmCellFixture(resolve('robotics/simulation-mujoco')),ids:ScenarioRun[]=[],dirs:string[]=[];
afterEach(async()=>{for(const r of ids.splice(0))await r.close();for(const d of dirs.splice(0))await rm(d,{recursive:true,force:true});});
const act=async(r:ScenarioRun,kind:string,payload:object)=>{const v=await r.snapshot();return r.action({actionId:kind+'-'+v.run.runRevision,expectedRevision:v.run.runRevision,kind,payload});};
async function open(){const d=await mkdtemp(join(tmpdir(),'arm-program-'));dirs.push(d);const r=await createArmTaskRun({project:cell.project,scenarioId:'ARM-TEACH01',scenarioRevision:1,seed:42,mode:'mock',access:'simulated',backendSetId:'mock-arm',sourceCommit:'test'},{directory:d,enabledBackends:['mock_arm']});ids.push(r);await r.start();await act(r,'step',{ticks:10});return r;}
function draft(r:ScenarioRun):Omit<ArmProgramSetV1,'digest'>{
 const waypoints:ArmProgramSetV1['waypoints']={};const alias=(key:string)=>'t-'+key;
 for(const [key,q] of Object.entries(cell.programs.waypoints)){const tcp=forwardKinematics(XARM6_SI,q).tcp;waypoints[alias(key)]={q:[...q],measuredQ:[...q],tcp:{position:[...tcp.position],quaternionXyzw:[...tcp.quaternionXyzw]},gripperOpeningM:.02};}
 const steps=['cup-pick','cup-place'].flatMap(k=>cell.programs.choreography[k]!.map(s=>({...s,waypoint:alias(s.waypoint)})));
 return {schemaVersion:1,documentType:'arm-program-set',id:'fixture-route',revision:1,modelId:XARM6_SI.id,modelRevision:XARM6_SI.revision,
  taughtIn:{runId:r.id,scenarioId:'ARM-TEACH01',fixture:{id:cell.cell.id,revision:cell.cell.revision}},provenance:'taught_in_simulation',calibration:'not_calibrated',accepted:false,
  waypoints,programs:{demo:{steps}},motion:{profile:'quintic-sync-v1',speedFraction:.5}};
}
test('a fixture-derived taught pick and place needs a receipt observed on this run',async()=>{
 const r=await open(),d=draft(r);await act(r,'runTaught',{program:'demo',programSet:sealProgramSet(d)});
 const v=await act(r,'step',{ticks:1400});expect(v.armTask!.jobs[0]).toMatchObject({status:'completed',program:'demo'});
 expect(await r.report()).toMatchObject({armTask:{jobs:[{grip:{objectPresent:true},place:{insideMargin:true}}]}});
});
test('a completed motion gripping away from the source fails on mock custody evidence',async()=>{
 const r=await open(),d=draft(r);d.programs.demo!.steps=[{waypoint:'t-home',action:'grip'}];await act(r,'runTaught',{program:'demo',programSet:sealProgramSet(d)});
 expect((await act(r,'step',{ticks:10})).armTask!.jobs[0]).toMatchObject({status:'failed',reasonCode:'GRIP_NOT_FORMED'});
});
test('digest-valid invalid programs leave both the pose and job ledger intact',async()=>{
 const r=await open(),q=(await r.snapshot()).armTask!.teach!.commandedQ;
 for(const [code,edit] of [
  ['TAUGHT_PROGRAM_INVALID',d=>d.waypoints['t-home']!.q[0]=20],['TAUGHT_MODEL_MISMATCH',d=>d.modelId='other'],
  ['TAUGHT_SPEED_TOO_HIGH',d=>d.motion.speedFraction=.8],['TAUGHT_PROGRAM_RESERVED',d=>d.programs['cup-pick']=d.programs.demo!],
  ['TAUGHT_WAYPOINT_RESERVED',d=>d.waypoints.home=d.waypoints['t-home']!],['TAUGHT_RELEASE_OUTSIDE_RECEIVER',d=>d.programs.demo!.steps=[{waypoint:'t-pick',action:'release'}]]
 ] as [string,(d:ReturnType<typeof draft>)=>void][]){const d=draft(r);edit(d);await expect(act(r,'runTaught',{program:'demo',programSet:sealProgramSet(d)})).rejects.toThrow(code);}
 const v=await act(r,'step',{ticks:10});expect(v.armTask!.jobs).toEqual([]);expect(v.armTask!.teach!.commandedQ).toEqual(q);
});
test('an oversized step list refuses with its limit code before changing any motion',async()=>{
 const r=await open(),d=draft(r),valid=sealProgramSet(d);valid.programs.demo!.steps=Array(1000000).fill({waypoint:'t-home'});
 await expect(act(r,'runTaught',{program:'demo',programSet:valid})).rejects.toThrow('TAUGHT_LIMIT');
 expect((await r.snapshot()).armTask!.jobs).toEqual([]);
});
test('manual mock closure at the taught pick pose creates no custody during raw replay',async()=>{
 const r=await open(),d=draft(r);d.programs.demo!.steps=[{waypoint:'t-pickApproach'},{waypoint:'t-pick'}];
 await act(r,'runTaught',{program:'demo',programSet:sealProgramSet(d)});await act(r,'step',{ticks:500});
 await act(r,'gripper',{openingM:0});await act(r,'step',{ticks:5});await act(r,'cancel',{});
 const record=await r.teachTrace!(),dir=await mkdtemp(join(tmpdir(),'arm-replay-test-'));dirs.push(dir);
 const replay=await createArmTaskRun({project:cell.project,scenarioId:'ARM-TEACH01',scenarioRevision:1,seed:42,mode:'mock',access:'simulated',backendSetId:'mock-arm',sourceCommit:'test',armTask:{replayOf:{runId:r.id}}},{directory:dir,enabledBackends:['mock_arm'],teachReplay:{record}});
 ids.push(replay);await replay.start();await act(replay,'step',{ticks:1000});expect(await replay.report()).toMatchObject({armTask:{replay:{match:true}}});
});
