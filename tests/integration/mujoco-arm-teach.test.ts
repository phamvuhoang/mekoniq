import {afterEach,describe,expect,test} from 'vitest';
import {join} from 'node:path';
import {readArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import {sealProgramSet,type ArmProgramSetV1} from '../../packages/lab-runtime/src/v2/armtask/taught';
import {XARM6_SI,forwardKinematics} from '../../packages/lab-runtime/src/v2/models/arm-kinematics';
import {ARM_ONLY_SET_ID} from '../../packages/lab-runtime/src/v2/capabilities';
import {loadOracleProfile} from '../../packages/lab-runtime/src/v2/algorithm/checker';
import {validateArmTaskReport} from '../../packages/lab-runtime/src/v2/navigation2d/contracts';
import type {ScenarioRun} from '../../packages/lab-runtime/src/v2/scenario-runner';
import {mujocoGateway,mujocoInput,mujocoProcessScope,mujocoReady,mujocoRoot,mujocoTemp,mujocoWorkers,removeMujocoDirs} from '../support/mujoco-arm';
import {writeArtifact} from '../support/joint-handoff';
const cell=readArmCellFixture(mujocoRoot),oracle=loadOracleProfile().profile.mujocoArm!,runs:ScenarioRun[]=[];
afterEach(async()=>{for(const r of runs.splice(0))await r.close();expect(mujocoWorkers()).toEqual([]);await removeMujocoDirs();});
async function open(){
 const gw=await mujocoGateway(),directory=join(await mujocoTemp('mj-teach-'),'run');
 const r=mujocoProcessScope.observeRun(await gw.sim.simulationFactory(mujocoInput(cell.project,7,'MJ-ARM-TEACH01',ARM_ONLY_SET_ID),{directory,catalog:gw.sim.catalog,enabledBackends:['mujoco_arm']}));
 runs.push(r);await r.start();await act(r,'step',{ticks:25});return r;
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
 test('TCH05: admitted fixture route must have a physical grip and receiver receipt',async()=>{
  const r=await open(),doc=route(r);await act(r,'runTaught',{program:'demo',programSet:doc});
  let v=await r.snapshot();while(v.armTask!.jobs[0]!.status==='running'&&v.tick<6000)v=await act(r,'step',{ticks:100});
  const report=(await r.report() as unknown as {armTask:{jobs:object[];receiver:object}}).armTask;console.log('taught route',JSON.stringify({tick:v.tick,job:report.jobs[0]}));
  expect(report.jobs[0]).toMatchObject({program:'demo',status:'completed',grip:{objectPresent:true},place:{insideMargin:true}});expect(report.receiver).toMatchObject({envelope:'inside'});
  expect(validateArmTaskReport(report).ok).toBe(true);writeArtifact('arm-teach-taught.json',report);
 },240000);
});
