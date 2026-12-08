// R6-03 VEN04 (G-VEN1): FD01 on a venue model through the real engineering service and the real IR-SIM worker. The run's own bundle carries the venue model;
// its id, revision and digest are read back from the bundle and matched against the scene world. Skipped, with the reason, where .venv-irsim is not provisioned.
import {afterAll,afterEach,expect,test} from 'vitest';
import {copyFile,mkdir,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {admitVenue,type VenueSpatialModelV1} from '../../packages/lab-runtime/src/venue/contracts';
import type {NavigationSceneV1} from '../../packages/lab-runtime/src/v2/navigation2d/contracts';
import type {RunReport} from '../../packages/lab-runtime/src/v2/report';
import type {ScenarioRun} from '../../packages/lab-runtime/src/v2/scenario-runner';
import {createIRSimScenarioRun} from '../../packages/lab-runtime/src/v2/navigation2d/runner';
import {finish,irsimAvailable,irsimBundle,irsimProviders,removeBundles,temp} from '../support/irsim-mission';
import {readinessVenue,venueCompileInput} from '../support/venue';
import {compareFleet,summariseRun} from '../../packages/lab-runtime/src/venue/fleet';
import {buildReadinessReport} from '../../packages/lab-runtime/src/venue/report';
import type {ClearanceAssessmentV1} from '../../packages/lab-runtime/src/venue/clearance';
import type {NavigationFixtureName} from '../support/navigation2d';

const runs:ScenarioRun[]=[],dirs:string[]=[];
afterAll(removeBundles);
afterEach(async()=>{for(const r of runs.splice(0))await r.close().catch(()=>{});for(const d of dirs.splice(0))await rm(d,{recursive:true,force:true});});
/** The recorder sets LAB_R6_ARTIFACT_DIR to keep the case artifacts; a plain test run writes nothing. */
const artifact=async(name:string,value:unknown)=>{const d=process.env.LAB_R6_ARTIFACT_DIR;if(!d)return;await mkdir(d,{recursive:true});await writeFile(join(d,name),JSON.stringify(value,null,1)+'\n');};
const file=async(b:Awaited<ReturnType<typeof irsimBundle>>,path:string)=>JSON.parse(Buffer.from(await b.service.bundleFile(b.locked.ref.bundleDigest,path)).toString('utf8'));

test.skipIf(!irsimAvailable)('VEN04 FD01 on a venue model: the run bundle carries the venue, the scene world repeats its id and revision, one order served',async()=>{
 const v=readinessVenue();expect(admitVenue(v).ok).toBe(true);
 const b=await irsimBundle('serve','owner',venueCompileInput(v,[[1,1,0]]).project);
 const bundled=await file(b,'venue-spatial-model.json') as VenueSpatialModelV1,scene=await file(b,'navigation-scene.json') as NavigationSceneV1;
 expect([bundled.id,bundled.revision,bundled.digest]).toEqual([v.id,v.revision,v.digest]);
 expect(admitVenue(bundled).ok).toBe(true);
 expect([scene.world.id,scene.world.revision]).toEqual([v.id,v.revision]);
 expect(scene.limitations[0]).toContain(v.digest);
 const dir=await temp('venue-irsim-');dirs.push(dir);
 const run=await createIRSimScenarioRun({project:b.locked.runtimeProjection.project,scenarioId:'IR-VEN-FD01',scenarioRevision:1,seed:5,mode:'simulation',access:'simulated',backendSetId:'engineering-irsim-2d-v1',sourceCommit:'test-commit',engineering:b.locked},await irsimProviders(dir,b.service));runs.push(run);
 await run.start();await finish(run,500,30000);
 const r=await run.report() as RunReport;
 expect(r.outcome).toMatchObject({status:'completed',served:'1'});
 expect(r.businessEvents.some(e=>e.type==='DeliveryHandedOff')).toBe(true);
 await artifact('venue-mission.json',{case:'VEN04',venue:{id:bundled.id,revision:bundled.revision,digest:bundled.digest},scene:{worldId:scene.world.id,worldRevision:scene.world.revision,sceneDigest:scene.sceneDigest},
  bundleDigest:b.locked.ref.bundleDigest,scenario:r.manifest.scenario,seed:5,outcome:r.outcome});
},300_000);

async function runOn(name:NavigationFixtureName,poses:[number,number,number][],scenarioId:string,seed:number,attempt:number){
 const b=await irsimBundle(name,'owner',venueCompileInput(readinessVenue(),poses,name).project),dir=await temp('venue-fleet-');dirs.push(dir);
 const run=await createIRSimScenarioRun({project:b.locked.runtimeProjection.project,scenarioId,scenarioRevision:1,seed,mode:'simulation',access:'simulated',backendSetId:'engineering-irsim-2d-v1',sourceCommit:'test-commit',engineering:b.locked},await irsimProviders(dir,b.service));runs.push(run);
 await run.start();await finish(run,500,30000);const r=await run.report() as RunReport;await run.close();
 const traceDir=process.env.LAB_AMR_VENUE_TRACE_DIR;
 if(traceDir){
  const trajectoryDir=join(traceDir,'trajectories',r.manifest.runId);
  await mkdir(trajectoryDir,{recursive:true});
  await writeFile(join(traceDir,`${scenarioId}-${attempt}.json`),JSON.stringify({summary:summariseRun(r),report:r},null,1)+'\n');
  await copyFile(join(dir,'bundle','navigation-scene.json'),join(trajectoryDir,'navigation-scene.json'));
  for(const chunk of r.navigation2d!.artifacts.trajectory)await copyFile(join(dir,'evidence',chunk.path),join(trajectoryDir,chunk.path));
 }
 return r;
}
test.skipIf(!irsimAvailable)('RDY03 one and two robots on the same venue, order script and seed; each run repeated gives the same result digest',async()=>{
 const one=[[1,1,0]] as [number,number,number][],two=[[1,1,0],[1,6,0]] as [number,number,number][];
 const [s1,s2]=[await runOn('serve',one,'IR-VEN01',61,1),await runOn('serve',one,'IR-VEN01',61,2)];
 const [d1,d2]=[await runOn('fleet',two,'IR-VEN02',61,1),await runOn('fleet',two,'IR-VEN02',61,2)];
 for(const r of [s1,s2,d1,d2]){
  expect(r.metrics.collision).toMatchObject({available:true,contacts:0});
  expect(r.metrics.navigation?.coverage).toBe('complete');
 }
 const f=compareFleet(s1,d1,{single:s2,double:d2});
 expect(f.repeat).toEqual({single:true,double:true});
 expect([f.single.robots,f.double.robots,f.seed]).toEqual([1,2,61]);
 expect(f.single.makespanS).toBeGreaterThan(0);
 for(const run of [f.single,f.double]){
  expect(run.outcome).toMatchObject({status:'completed',served:'4'});
  expect(run.orders.map(o=>o.tableId)).toEqual(['t-01','t-02','t-03','t-04']);
  expect(run.orders.every(o=>o.handedOffTick!==null)).toBe(true);
  expect(run.maxConcurrentMovers).toBe(1);
 }
 // the report accepts these real runs as runs of this venue (their manifest world hash is the venue projection's)
 const v=readinessVenue(),b=await irsimBundle('serve','owner',venueCompileInput(v,one).project);
 const report=buildReadinessReport(v,await file(b,'venue-clearance/amr-1.json') as ClearanceAssessmentV1,f,b.locked.ref.bundleDigest);
 expect(report.fleet?.digest).toBe(f.digest);
 await artifact('fleet-comparison.json',f);await artifact('readiness-report.json',report);
},900_000);
