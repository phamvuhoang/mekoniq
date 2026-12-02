// R6-03 VEN04 (G-VEN1): FD01 on a venue model through the real engineering service and the real IR-SIM worker. The run's own bundle carries the venue model;
// its id, revision and digest are read back from the bundle and matched against the scene world. Skipped, with the reason, where .venv-irsim is not provisioned.
import {afterAll,afterEach,expect,test} from 'vitest';
import {rm} from 'node:fs/promises';
import {admitVenue,type VenueSpatialModelV1} from '../../packages/lab-runtime/src/venue/contracts';
import type {NavigationSceneV1} from '../../packages/lab-runtime/src/v2/navigation2d/contracts';
import type {RunReport} from '../../packages/lab-runtime/src/v2/report';
import type {ScenarioRun} from '../../packages/lab-runtime/src/v2/scenario-runner';
import {createIRSimScenarioRun} from '../../packages/lab-runtime/src/v2/navigation2d/runner';
import {finish,irsimAvailable,irsimBundle,irsimProviders,removeBundles,temp} from '../support/irsim-mission';
import {readinessVenue,venueCompileInput} from '../support/venue';

const runs:ScenarioRun[]=[],dirs:string[]=[];
afterAll(removeBundles);
afterEach(async()=>{for(const r of runs.splice(0))await r.close().catch(()=>{});for(const d of dirs.splice(0))await rm(d,{recursive:true,force:true});});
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
},300_000);
