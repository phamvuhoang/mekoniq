// A1 Task 8: POST /lab/v2/arm-cell/feasibility behind arm_cell_feasibility_v1 (plan P13, P14). The report is the pure function's; the policy is the server's fixture.
import {afterEach,expect,test} from 'vitest';
import {mkdtemp,rm} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {startLabGateway,type LabGateway} from '../../packages/lab-runtime/src/gateway';
import {readArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import {readArmAnalysisModel} from '../../packages/lab-runtime/src/v2/armcell/layout';
import {buildFeasibilityReport} from '../../packages/lab-runtime/src/v2/armcell/report';

const root=resolve('robotics/simulation-mujoco'),dir=join(root,'fixtures/coffee-bar-cell-v1'),hash='a'.repeat(64),origin='http://127.0.0.1:4175';
const cell=readArmCellFixture(root),model=readArmAnalysisModel(root);
const fx=JSON.parse(readFileSync(join(dir,'layout.json'),'utf8')),policy=JSON.parse(readFileSync(join(dir,'arm-feasibility-policy-v1.json'),'utf8'));
const gateways:LabGateway[]=[],dirs:string[]=[];
afterEach(async()=>{for(const g of gateways.splice(0))await g.close();for(const d of dirs.splice(0))await rm(d,{force:true,recursive:true});});
const post=(url:string,headers:Record<string,string>,body:unknown)=>fetch(url,{method:'POST',headers,body:typeof body==='string'?body:JSON.stringify(body)});
async function gateway(armCell=true){
 const directory=await mkdtemp(join(tmpdir(),'arm-cell-gw-'));dirs.push(directory);
 const g=await startLabGateway({port:0,directory,sourceCommit:'test-commit',schemaHash:hash,v2:{enabledBackends:['mock_amr','mock_coffee','mock_arm'],armTaskWorkerRoot:root,...armCell?{armCell:{workerRoot:root}}:{}}});gateways.push(g);
 const pair=async()=>{const r=await post(g.url+'/lab/v2/sessions',{Origin:origin,'Content-Type':'application/json'},{token:g.issuePairingToken()});expect(r.status).toBe(201);
  return {Origin:origin,'Content-Type':'application/json',Cookie:r.headers.get('set-cookie')!.split(';')[0]!,'X-CSRF-Token':(await r.json() as {csrfToken:string}).csrfToken};};
 const health=async()=>await (await fetch(g.url+'/lab/v2/health')).json() as {capabilities:string[]};
 return {g,pair,health,url:g.url+'/lab/v2/arm-cell/feasibility'};
}

test('the capability is advertised only with arm data',async()=>{
 expect((await (await gateway()).health()).capabilities).toContain('arm_cell_feasibility_v1');
 expect((await (await gateway(false)).health()).capabilities).not.toContain('arm_cell_feasibility_v1');
});
test('the route answers the fixture with the report the pure function builds',async()=>{
 const t=await gateway(),h=await t.pair(),r=await post(t.url,h,{layout:fx});expect(r.status).toBe(200);
 const body=await r.json();expect(body.report).toEqual(buildFeasibilityReport({layout:fx,policy,model,handoff:cell.handoff}));expect(body.layout).toEqual(fx);
});
test('a layout sent without a digest comes back sealed',async()=>{
 const t=await gateway(),h=await t.pair(),{digest,...bare}=fx,r=await post(t.url,h,{layout:bare});expect(r.status).toBe(200);expect((await r.json()).layout.digest).toBe(digest);
});
test.each([
 [{layout:fx,extra:1},400,'INVALID_ARM_CELL_REQUEST'],
 [{layout:fx,policy},400,'INVALID_ARM_CELL_REQUEST'],
 [{},400,'INVALID_ARM_CELL_REQUEST'],
 [{layout:fx,simulatedRunId:7},400,'INVALID_ARM_CELL_REQUEST'],
 [{layout:{...fx,digest:'0'.repeat(64)}},422,'ARM_CELL_REFUSED'],
])('a bad body is refused (%#)',async(body,status,code)=>{
 const t=await gateway(),h=await t.pair(),r=await post(t.url,h,body),b=await r.json();expect(r.status).toBe(status);expect(b.error).toBe(code);
 if(code==='ARM_CELL_REFUSED'){expect(b.problems).toContainEqual(expect.objectContaining({code:'ARM_CELL_DIGEST_MISMATCH',path:'/digest'}));expect(b.reasonCodes).toEqual(['ARM_CELL_DIGEST_MISMATCH']);}
});
test('GET is 405, a missing CSRF token is refused, a runtime without arm data answers 501',async()=>{
 const t=await gateway(),h=await t.pair();
 expect((await fetch(t.url,{headers:{Cookie:h.Cookie}})).status).toBe(405);
 expect((await post(t.url,{...h,'X-CSRF-Token':'nope'},{layout:fx})).status).toBe(403);
 const u=await gateway(false),r=await post(u.url,await u.pair(),{layout:fx});expect(r.status).toBe(501);expect((await r.json()).error).toBe('ARM_CELL_UNAVAILABLE');
});
test('a simulated run of another session, or no run, is not found; a run of another scenario does not compare',async()=>{
 const t=await gateway(),owner=await t.pair(),other=await t.pair();
 const run=await post(t.g.url+'/lab/v2/runs',other,{project:cell.project,scenarioId:'ARM-PP01',scenarioRevision:1,seed:42,mode:'mock',backendSetId:'mock-arm',access:'simulated',runtimeIdentity:{sourceCommit:'test-commit',schemaHash:hash}});
 expect(run.status).toBe(201);const id=(await run.json() as {run:{id:string}}).run.id;
 expect((await post(t.url,owner,{layout:fx,simulatedRunId:id})).status).toBe(404);
 expect((await post(t.url,owner,{layout:fx,simulatedRunId:'00000000-0000-0000-0000-000000000000'})).status).toBe(404);
 const mine=await post(t.url,other,{layout:fx,simulatedRunId:id}),b=await mine.json();expect(mine.status).toBe(409);expect(b.error).toBe('SIMULATED_RUN_MISMATCH');
});
test('a body over the limit is refused without being parsed',async()=>{
 const t=await gateway(),h=await t.pair();expect((await post(t.url,h,'{"layout":"'+'x'.repeat(300*1024)+'"}')).status).toBe(413);
});
