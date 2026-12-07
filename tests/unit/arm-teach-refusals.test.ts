import {afterAll,expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {act,cleanupRuns,openCoffee,openFixture,runDirectory} from '../support/lab-v2';
import {createBenchRun} from '../../packages/lab-runtime/src/v2/control/bench-runner';
import {createArmTaskRun} from '../../packages/lab-runtime/src/v2/armtask/runner';
import {readArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import type {ScenarioRun} from '../../packages/lab-runtime/src/v2/scenario-runner';
import {irsimBundle,irsimAvailable,openRun,removeBundles} from '../support/irsim-mission';
const root=resolve('robotics/simulation-mujoco'),cell=readArmCellFixture(root);
const runs:ScenarioRun[]=[];
afterAll(async()=>{for(const r of runs)await r.close();await cleanupRuns();await removeBundles();});
const w={q:[0,0,0,0,0,0],measuredQ:[0,0,0,0,0,0],tcp:{position:[0,0,0],quaternionXyzw:[0,0,0,1]},gripperOpeningM:.03};
const single={schemaVersion:1,documentType:'arm-program-set',id:'a',revision:1,provenance:'taught_in_simulation',accepted:false,calibration:'not_calibrated',modelId:'x',modelRevision:'r',
 taughtIn:{runId:'r',scenarioId:'ARM-TEACH01',fixture:{id:'arm-cell-v1',revision:1}},waypoints:{a:w},programs:{demo:{steps:[{waypoint:'a'}]}},motion:{profile:'quintic-sync-v1',speedFraction:.1},digest:'0'.repeat(64)};
async function check(r:ScenarioRun,code:string){runs.push(r);for(const [kind,payload] of Object.entries({jog:{mode:'joint',joint:0,deltaRad:.01},gripper:{openingM:.02},saveWaypoint:{name:'p'},runTaught:{program:'demo',programSet:single}})){
 await expect(act(r,kind,payload)).rejects.toThrow('INVALID_STATE:'+code);
}}
test('serve, joint and non-teach arm runs refuse all four teach actions',async()=>{
 for(const r of [await openFixture('FD01',{seed:1}),await openCoffee('BV01',{seed:1}),
 await createArmTaskRun({project:cell.project,scenarioId:'ARM-PP01',scenarioRevision:1,seed:42,mode:'mock',access:'simulated',backendSetId:'mock-arm',sourceCommit:'test'},{directory:await runDirectory(),enabledBackends:['mock_arm']})])await check(r,'TEACH_NOT_TEACH_RUN');
});
test('arm bench refuses all teach actions before any work is sent to its plant',async()=>{
 const runtime={workerRoot:root,python:'/unused',schemaDir:resolve('packages/contracts/schemas'),engineVersion:'3.17.0',lockDigest:'0'.repeat(64)};
 const bench={schemaVersion:1 as const,scenarioId:'MJ-BENCH-ARM' as const,axis:'J3' as const,signal:{kind:'step' as const,amplitude:.1,atTick:10},driveExperimentId:'drive-nominal-v1' as const,controlProfile:JSON.parse(readFileSync(join(root,'fixtures/drive-v1/xarm6-control-v1.json'),'utf8'))};
 const r=await createBenchRun({project:undefined,scenarioId:bench.scenarioId,scenarioRevision:1,seed:7,mode:'simulation',access:'simulated',backendSetId:'engineering-mujoco-bench-v1',sourceCommit:'test',bench},{directory:await runDirectory(),enabledBackends:['mujoco_arm'],runtime});await check(r,'BENCH_ACTION_UNSUPPORTED');
});
test.skipIf(!irsimAvailable)('IR-FD01 refuses all teach actions before stepping the plant',async()=>{
 const r=await openRun(await runDirectory(),await irsimBundle());await check(r,'TEACH_NOT_TEACH_RUN');
});
test('a teach definition cannot create a hardware run',async()=>{
 await expect(createArmTaskRun({project:cell.project,scenarioId:'ARM-TEACH01',scenarioRevision:1,seed:42,mode:'hardware',access:'live',backendSetId:'mock-arm',sourceCommit:'test'},{directory:await runDirectory(),enabledBackends:['mock_arm']})).rejects.toThrow('TEACH_SIMULATION_ONLY');
});
