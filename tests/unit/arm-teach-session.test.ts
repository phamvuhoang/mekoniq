import {afterEach,expect,test,vi} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {readArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import {createArmTaskRun} from '../../packages/lab-runtime/src/v2/armtask/runner';
import type {ScenarioRun} from '../../packages/lab-runtime/src/v2/scenario-runner';
const cell=readArmCellFixture(resolve('robotics/simulation-mujoco')),dirs:string[]=[],runs:ScenarioRun[]=[];
afterEach(async()=>{vi.useRealTimers();for(const run of runs.splice(0))await run.close();for(const dir of dirs.splice(0))rmSync(dir,{recursive:true,force:true});});
async function open(scenarioId='ARM-TEACH01'){
 const dir=mkdtempSync(join(tmpdir(),'teach-session-'));dirs.push(dir);
 const r=await createArmTaskRun({project:cell.project,scenarioId,scenarioRevision:1,seed:42,mode:'mock',access:'simulated',backendSetId:'mock-arm',sourceCommit:'test'},{directory:dir,enabledBackends:['mock_arm']});
 runs.push(r);await r.start();return r;
}
const act=async(r:ScenarioRun,kind:string,payload:object)=>{const rev=(await r.snapshot()).run.runRevision;return r.action({kind,payload,actionId:kind+'-'+rev,expectedRevision:rev});};
const j={mode:'joint',joint:0,deltaRad:.002};
test('a jog executes once with at most one queued command, then rests until another command',async()=>{
 const r=await open(),q=(await r.snapshot()).armTask!.teach!.commandedQ[0]!;
 await act(r,'jog',j);await act(r,'jog',j);
 await expect(act(r,'jog',j)).rejects.toThrow('JOG_QUEUE_FULL');
 const v=await act(r,'step',{ticks:70});expect(v.run.status).toBe('running');expect(v.armTask!.teach!.commandedQ[0]).toBeCloseTo(q+.004,10);
 expect(v.armTask!.teach!.jog).toEqual({active:false,pending:false});expect(v.armTask!.jobs).toEqual([]);
});
test('an expired queued jog is dropped and stop/reset/reconcile cannot cause movement',async()=>{
 const r=await open(),q=(await r.snapshot()).armTask!.teach!.commandedQ[0]!;
 await act(r,'jog',{...j,deltaRad:.05});await act(r,'jog',j);expect((await act(r,'step',{ticks:70})).armTask!.teach!.commandedQ[0]).toBeCloseTo(q+.05,9);
 await act(r,'injectFault',{faultId:'arm-stop'});await expect(act(r,'jog',j)).rejects.toThrow('ARM_STOP_LATCHED');
 await act(r,'injectFault',{faultId:'arm-reset'});await expect(act(r,'jog',j)).rejects.toThrow('ARM_RECONCILE_REQUIRED');
 await act(r,'reconcile',{subjectId:'arm-1'});await act(r,'gripper',{openingM:.03});expect((await act(r,'step',{ticks:5})).armTask!.teach!.gripperOpeningM).toBe(.03);
});
test('a lost client lease latches the mock and ends the session',async()=>{
 vi.useFakeTimers();const r=await open();await act(r,'jog',j);await vi.advanceTimersByTimeAsync(60001);
 expect(await r.snapshot()).toMatchObject({run:{status:'needs_attention'},armTask:{armLatched:true},attention:[{reason:'TEACH_IDLE_EXPIRED'}]});
});
test('ordinary arm jobs refuse teach actions',async()=>{const r=await open('ARM-PP01');await expect(act(r,'jog',j)).rejects.toThrow('TEACH_NOT_TEACH_RUN');});

test('a stationary point can be saved and run as a named, sealed program',async()=>{
 const {sealProgramSet}=await import('../../packages/lab-runtime/src/v2/armtask/taught');
 const {XARM6_SI}=await import('../../packages/lab-runtime/src/v2/models/arm-kinematics');
 const r=await open();await expect(act(r,'saveWaypoint',{name:'home'})).rejects.toThrow('WAYPOINT_NAME_RESERVED');
 await act(r,'jog',j);await expect(act(r,'saveWaypoint',{name:'above'})).rejects.toThrow('WAYPOINT_NOT_AT_REST');
 await act(r,'step',{ticks:50});const v=await act(r,'saveWaypoint',{name:'above'});await expect(act(r,'saveWaypoint',{name:'above'})).rejects.toThrow('WAYPOINT_NAME_DUPLICATE');
 const {name,...pt}=v.armTask!.teach!.waypoints[0]!;
 const doc=sealProgramSet({schemaVersion:1,documentType:'arm-program-set',id:'example',revision:1,modelId:XARM6_SI.id,modelRevision:XARM6_SI.revision,
  taughtIn:{runId:r.id,scenarioId:'ARM-TEACH01',fixture:{id:cell.cell.id,revision:cell.cell.revision}},provenance:'taught_in_simulation',accepted:false,calibration:'not_calibrated',
  waypoints:{[name]:pt},programs:{demo:{steps:[{waypoint:name}]}},motion:{profile:'quintic-sync-v1',speedFraction:.5}});
 await expect(act(r,'runTaught',{program:'demo',programSet:{...doc,digest:'0'.repeat(64)}})).rejects.toThrow('TAUGHT_DIGEST_MISMATCH');
 await act(r,'gripper',{openingM:.03});await act(r,'runTaught',{program:'demo',programSet:doc});const result=await act(r,'step',{ticks:20});
 expect(result.armTask!.teach!.gripperOpeningM).toBe(.03);expect(result.armTask!.jobs[0]).toMatchObject({jobId:'taught-1',program:'demo',status:'completed'});
 expect((await r.report() as unknown as {armTask:{jobs:{program:string}[]}}).armTask.jobs[0]?.program).toBe('demo');
});

test('an empty teach session has a readable A0 report',async()=>{
 const r=await open();expect(await r.report()).toMatchObject({armTask:{accepted:false,jobs:[]}});
});

test('the 33rd saved point and repeated names leave the point library unchanged',async()=>{
 const r=await open();for(let i=0;i<32;i++)await act(r,'saveWaypoint',{name:'point-'+i});
 await expect(act(r,'saveWaypoint',{name:'point-32'})).rejects.toThrow('WAYPOINT_LIMIT');
 await expect(act(r,'saveWaypoint',{name:'point-7'})).rejects.toThrow('WAYPOINT_NAME_DUPLICATE');
 expect((await r.snapshot()).armTask!.teach!.waypoints).toHaveLength(32);
});

test('a run that exhausts its recording quota latches and exposes the incomplete prefix',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'teach-quota-'));dirs.push(dir);
 const run=await createArmTaskRun({project:cell.project,scenarioId:'ARM-TEACH01',scenarioRevision:1,seed:1,mode:'mock',access:'simulated',backendSetId:'mock-arm',sourceCommit:'test'},{directory:dir,enabledBackends:['mock_arm'],teachRecordBudgetBytes:4096});
 runs.push(run);await run.start();const stopped=await act(run,'step',{ticks:2500});expect(stopped.run.status).toBe('needs_attention');expect(stopped.armTask!.armLatched).toBe(true);
 expect(stopped.attention[0]!.reason).toBe('TRACE_QUOTA_EXCEEDED');expect((await run.teachTrace!()).manifest.coverage.complete).toBe(false);
 await expect(act(run,'jog',{mode:'joint',joint:0,deltaRad:.005})).rejects.toThrow('RUN_FINISHED');
});
