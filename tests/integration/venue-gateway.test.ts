// R6 runtime routes: POST /lab/v2/venue/admit (pure admission + projected world) and POST /lab/v2/venue/report (readiness report of a compiled venue bundle this
// session may read; venue and clearance from the bundle, never the request). The report path compiles through the real portable compiler: skipped without .venv-irsim.
import {afterEach,expect,test} from 'vitest';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {startLabGateway,type LabGateway} from '../../packages/lab-runtime/src/gateway';
import {createEngineeringService} from '../../packages/lab-runtime/src/engineering/gateway';
import {createNavigationCompiler} from '../../packages/lab-runtime/src/engineering/navigation-compiler';
import {validateVenueReport} from '../../packages/lab-runtime/src/engineering/contracts';
import {projectVenueWorld} from '../../packages/lab-runtime/src/venue/projection';
import {irPython,irsimAvailable,workerRoot} from '../support/irsim-mission';
import {testCompiler,writeFixtureCatalog} from '../support/engineering';
import {navigationFixture} from '../support/navigation2d';
import {asObserved,readinessVenue,venueCompileInput} from '../support/venue';
import {manifest} from '../support/venue-capture';

const roots:string[]=[],gateways:LabGateway[]=[];
afterEach(async()=>{for(const g of gateways.splice(0))await g.close();for(const d of roots.splice(0))await rm(d,{recursive:true,force:true});});
const temp=async(p:string)=>{const d=await mkdtemp(join(tmpdir(),p));roots.push(d);return d;};
async function boot(engineering=true){
 const directory=await temp('venue-gw-'),catalogRoot=await temp('venue-cat-');
 await writeFixtureCatalog(catalogRoot,navigationFixture('serve').fixture as never);
 const service=createEngineeringService({directory:join(directory,'engineering'),catalogRoot,compiler:testCompiler,compilers:{'engineering-irsim-2d-v1':createNavigationCompiler({python:irPython,workerRoot,descriptionHelperRoot:resolve('robotics/simulation')})}});
 const g=await startLabGateway({port:0,directory:join(directory,'runs'),sourceCommit:'test-commit',schemaHash:'a'.repeat(64),v2:engineering?{engineering:service}:{}});gateways.push(g);
 const pair=async()=>{const r=await fetch(g.url+'/lab/v2/sessions',{method:'POST',headers:{origin:'http://127.0.0.1:4175','content-type':'application/json'},body:JSON.stringify({token:g.issuePairingToken()})});return {cookie:r.headers.get('set-cookie')!.split(';')[0]!,origin:'http://127.0.0.1:4175','content-type':'application/json','x-csrf-token':String((await r.json()).csrfToken)};};
 const post=(h:Record<string,string>,path:string,body:unknown)=>fetch(g.url+'/lab/v2/'+path,{method:'POST',headers:h,body:JSON.stringify(body)});
 return {g,pair,post};
}

test('admit returns the issues and, for an admitted venue, exactly the world projection; refuses other fields and requests without CSRF',async()=>{
 const t=await boot(false),h=await t.pair(),v=readinessVenue();
 const ok=await (await t.post(h,'venue/admit',{venue:v})).json();
 expect(ok).toEqual({ok:true,issues:[],world:projectVenueWorld(v).world});
 const bad=await (await t.post(h,'venue/admit',{venue:{...v,digest:'0'.repeat(64)}})).json();
 expect([bad.ok,bad.world,bad.issues.map((i:{code:string})=>i.code)]).toEqual([false,null,['VENUE_DIGEST_MISMATCH']]);
 expect((await t.post(h,'venue/admit',{venue:v,extra:1})).status).toBe(422);
 expect((await t.post({...h,'x-csrf-token':'nope'},'venue/admit',{venue:v})).status).toBe(403);
 expect((await fetch(t.g.url+'/lab/v2/venue/admit',{headers:{cookie:h.cookie}})).status).toBe(405);
 // the report needs the engineering service
 expect((await t.post(h,'venue/report',{engineeringRef:{bundleDigest:'a'.repeat(64),projectDigest:'b'.repeat(64)},robotId:'amr-1'})).status).toBe(400);
 const health=await (await fetch(t.g.url+'/lab/v2/health')).json();
 expect(health.capabilities).not.toContain('venue_readiness_v1');
});

test.skipIf(!irsimAvailable)('report of a compiled venue bundle: built from the bundle, schema-valid; another session, a robot outside the bundle and an unknown run are refused',async()=>{
 const t=await boot(),owner=await t.pair(),other=await t.pair();
 expect((await (await fetch(t.g.url+'/lab/v2/health')).json()).capabilities).toContain('venue_readiness_v1');
 const receipt=await (await t.post(owner,'engineering/compile',{project:venueCompileInput(readinessVenue(),[[1,1,0]]).project})).json();
 expect(receipt.state).toBe('compiled');
 const ref={bundleDigest:receipt.bundleDigest,projectDigest:receipt.projectDigest};
 const res=await t.post(owner,'venue/report',{engineeringRef:ref,robotId:'amr-1'});expect(res.status).toBe(200);
 const report=await res.json();
 expect(validateVenueReport(report).problems).toEqual([]);
 expect([report.venue.id,report.venue.digest,report.bundleDigest,report.fleet]).toEqual(['venue-r6-sample',readinessVenue().digest,ref.bundleDigest,null]);
 expect(report.reachability.map((r:{reachable:string})=>r.reachable)).toEqual(['yes','yes','yes','yes']);
 expect((await t.post(other,'venue/report',{engineeringRef:ref,robotId:'amr-1'})).status).toBe(403);
 expect((await t.post(owner,'venue/report',{engineeringRef:ref,robotId:'robot09'})).status).toBe(404);
 expect((await t.post(owner,'venue/report',{engineeringRef:ref,robotId:'amr-1',fleet:{single:'nope',double:'nope'}})).status).toBe(404);
 expect((await t.post(owner,'venue/report',{engineeringRef:ref,robotId:'amr-1',fleet:{single:'a'}})).status).toBe(422);
 // a legacy (venue-free) bundle has no report
 const legacy=await (await t.post(owner,'engineering/compile',{project:navigationFixture('serve').fixture.project})).json();
 const r2=await t.post(owner,'venue/report',{engineeringRef:{bundleDigest:legacy.bundleDigest,projectDigest:legacy.projectDigest},robotId:'amr-1'});
 expect([r2.status,(await r2.json()).error]).toEqual([409,'VENUE_NOT_IN_BUNDLE']);
},180_000);

test('S-SCAN Task 11: admit takes a valid as_observed revision born from a scan and refuses a raw capture manifest',async()=>{
 const t=await boot(false),h=await t.pair(),o=asObserved(readinessVenue());
 expect(await (await t.post(h,'venue/admit',{venue:o})).json()).toEqual({ok:true,issues:[],world:projectVenueWorld(o).world});
 const raw=await (await t.post(h,'venue/admit',{venue:manifest()})).json();
 expect([raw.ok,raw.world]).toEqual([false,null]);expect(raw.issues.map((i:{code:string})=>i.code)).toContain('VENUE_SCHEMA_INVALID');
});
