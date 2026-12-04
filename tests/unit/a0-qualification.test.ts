// A0 Task 13: the A0 qualification table (spec §10), its artifact reader and the recorder's refusals before any suite starts. Nothing here records or accepts anything.
import {afterEach,expect,test,vi} from 'vitest';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
// @ts-expect-error plain ESM script
import {SUITES_A0,CASES_A0,GATES_A0,EXTERNAL_GATES_A0,ARTIFACTS_A0,tableA0,qualifyA0Structure,validateA0Selectors,missingA0Prerequisites} from '../../scripts/sim-extension-a0.mjs';
// @ts-expect-error plain ESM script
import {SUITES_R2B} from '../../scripts/sim-extension-r2b.mjs';
// @ts-expect-error plain ESM script
import {checkJointScore,checkStandin,checkNominal,collectA0ArtifactDispositions,verifyA0Directory} from '../../scripts/a0-readback.mjs';
import {standinCases} from '../../packages/lab-runtime/src/v2/armtask/campaign';
import campaign from '../../robotics/simulation-mujoco/campaigns/handoff-standin-v1.json';
// @ts-expect-error plain ESM script
import {recordA0} from '../../scripts/record-sim-extension-a0.mjs';
import {readArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import {createArmTaskRun} from '../../packages/lab-runtime/src/v2/armtask/runner';
import type {ArmTaskReportV1} from '../../packages/lab-runtime/src/v2/armtask/report';

type Suite={id:string;kind:string;repo:string;files?:string[];command?:string[]};type Input={suites:Record<string,unknown>[]}&Record<string,unknown>;
const cell=readArmCellFixture(resolve('robotics/simulation-mujoco')),DIGEST=cell.handoff.digest,HEAD=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const dirs:string[]=[];afterEach(()=>{for(const d of dirs.splice(0))rmSync(d,{recursive:true,force:true});});
const tmp=()=>{const d=mkdtempSync(join(tmpdir(),'a0-qual-'));dirs.push(d);return d;};
const put=(dir:string,p:string,v:unknown)=>{mkdirSync(dirname(join(dir,p)),{recursive:true});writeFileSync(join(dir,p),typeof v==='string'?v:JSON.stringify(v));};
const allGreen:Input={suites:(SUITES_A0 as Suite[]).map(s=>({id:s.id,kind:s.kind,exitCode:0,result:{summary:{passed:3,failed:0,skipped:0,total:3}}})),lab:true,sourceCommit:'a'.repeat(40),
 artifactDispositions:Object.fromEntries(Object.keys(CASES_A0).map(id=>[id,{status:'tested',issues:[]}]))};
const withSuite=(i:Input,id:string,over:object):Input=>({...i,suites:i.suites.map(s=>s.id===id?{...s,...over}:s)});
const status=(q:{gates:Record<string,{status:string}>})=>Object.fromEntries(Object.entries(q.gates).map(([g,x])=>[g,x.status]));
const goodScore={interfaceDigest:DIGEST,seed:7,served:'2',handoffsPassed:2,handoffs:[],violations:[],complete:true,gaps:[]};
/** A campaign artifact the reader re-judges as passing: each case carries the mock ARM-PP01 report (a conform run), run-12 the same report turned into the expected release failure. */
async function goodStandin(){const {report}=await mockNominal(),fail=structuredClone(report);fail.receiver.envelope='outside_envelope';
 fail.jobs=fail.jobs.map(j=>j.jobId==='place-1'?{...j,status:'failed',reasonCode:'RELEASE_NOT_ON_RECEIVER'}:j.jobId==='pick-2'||j.jobId==='place-2'?{...j,status:'skipped',reasonCode:null}:j);
 return {campaignId:'handoff-standin-v1',interfaceDigest:DIGEST,accepted:false,maxPlaceOffsetM:0.0079,cases:standinCases(campaign,cell.handoff).map(c=>({id:c.id,offsetM:c.offsetM,envelope:c.expect==='conform'?'inside':'outside_envelope',verdict:'pass',reasons:[],armTask:c.expect==='conform'?report:fail}))};}
async function mockNominal(){ // a real ArmTaskReportV1 from ARM-PP01 on the mock plant, labelled as the MuJoCo scenario the reader requires
 const d=tmp(),r=await createArmTaskRun({project:cell.project,scenarioId:'ARM-PP01',scenarioRevision:1,seed:42,mode:'mock',access:'simulated',backendSetId:'mock-arm',sourceCommit:'test'},{directory:join(d,'run'),enabledBackends:['mock_arm']});
 try{let v=await r.start();while(v.run.status==='running'){const s=await r.snapshot();v=await r.action({actionId:`step-${s.run.runRevision}`,expectedRevision:s.run.runRevision,kind:'step',payload:{ticks:500}});}
  const report=((await r.report()) as unknown as {armTask:ArmTaskReportV1}).armTask;report.scenario.id='MJ-ARM-PP01';return {report,completedJobs:4,endTick:v.tick,maxPlaceOffsetM:0.0079};}finally{await r.close().catch(()=>{});}
}

test('every case of spec §10 has a row and every gate its cases',()=>{expect(Object.keys(CASES_A0).sort()).toEqual(['ARS01','ARS02','ARS03','ARS04','ARS05','ARS06','ARS07','CLD10','CLD11','HIF01','HIF02','HIF03','HIF04','JNT01','JNT02','JNT03','JNT04','REG08','WEB17','WEB18','WEB19']);
 expect(Object.keys(GATES_A0)).toEqual(['G-ARM1','G-HIF1','G-JOINT1','G-WEB5','G-REG8','G-CLOUD5']);expect(Object.values(GATES_A0).flat().sort()).toEqual(Object.keys(CASES_A0).sort());});
test('all suites green gives five tested gates and G-CLOUD5 not_run; nothing is accepted',()=>{const q=qualifyA0Structure(allGreen);expect(status(q)).toEqual({'G-ARM1':'tested','G-HIF1':'tested','G-JOINT1':'tested','G-WEB5':'tested','G-REG8':'tested','G-CLOUD5':'not_run'});
 for(const g of Object.values(q.gates as Record<string,{accepted:boolean}>))expect(g.accepted).toBe(false);
 expect(q.cases.CLD10.reason).toMatch(/^push_order_pending: /);expect(q.cases.CLD11.reason).toMatch(/^deploy_order_pending: /);
 expect(Object.keys(EXTERNAL_GATES_A0)).toEqual(['G-ARM-HW','G-HIF-HW']);});
test('a failed joint suite fails G-JOINT1 and nothing else',()=>{const q=qualifyA0Structure(withSuite(allGreen,'joint',{exitCode:1}));expect(q.gates['G-JOINT1'].status).toBe('failed');
 for(const g of ['G-ARM1','G-HIF1','G-WEB5','G-REG8'])expect(q.gates[g].status,g).toBe('tested');});
test('a suite that ran no test never passes a case; a failed or missing artifact downgrades only its case',()=>{
 expect(qualifyA0Structure(withSuite(allGreen,'hif-standin',{result:{summary:{passed:0,failed:0,skipped:0,total:0}}})).cases.HIF04.status).toBe('not_run');
 const q=qualifyA0Structure({...allGreen,artifactDispositions:{...allGreen.artifactDispositions as object,JNT02:{status:'failed',issues:['JOINT_SCORE_VIOLATION']},HIF04:{status:'not_run',issues:['ARTIFACT_MISSING:x']}}});
 expect([q.cases.JNT02.status,q.gates['G-JOINT1'].status,q.cases.HIF04.status,q.gates['G-HIF1'].status,q.gates['G-ARM1'].status]).toEqual(['failed','failed','not_run','not_run','tested']);});
test('R17/R24: ARS05 runs the mock fault, the whole MuJoCo arm task file and the spec-literal grip injection file; a red injection file fails ARS05 and G-ARM1 only',()=>{
 const suites=(CASES_A0.ARS05.suites as string[]).map(id=>(SUITES_A0 as Suite[]).find(s=>s.id===id)!);expect(suites.map(s=>s.id)).toEqual(['ars-unit','ars-mujoco','ars-mujoco-grip']);
 for(const s of suites)expect(Object.keys(s).sort()).toEqual(['files','id','kind','repo']); // no test-name filter of any kind
 expect(suites[0]!.files).toContain('tests/unit/armtask-runner-mock.test.ts');expect(suites[1]!.files).toEqual(['tests/integration/mujoco-arm-task.test.ts']);expect(suites[2]!.files).toEqual(['tests/integration/mujoco-arm-grip-injection.test.ts']);
 const title="test('ARS05: slippery pads fail the pick with GRIP_NOT_FORMED although the program completed, and skip the place'";
 expect(readFileSync('tests/integration/mujoco-arm-grip-injection.test.ts','utf8')).toContain(title);expect(readFileSync('tests/integration/mujoco-arm-task.test.ts','utf8')).not.toContain(title);
 const q=qualifyA0Structure(withSuite(allGreen,'ars-mujoco-grip',{exitCode:1,result:{summary:{passed:0,failed:1,skipped:0,total:1}}}));
 expect([q.cases.ARS04.status,q.cases.ARS05.status,q.cases.ARS06.status,q.cases.ARS07.status,q.gates['G-ARM1'].status]).toEqual(['tested','failed','tested','tested','failed']);});
test('R24: ARS04, ARS06 and ARS07 never select the grip injection suite',()=>{for(const id of ['ARS04','ARS06','ARS07'])expect(CASES_A0[id].suites,id).not.toContain('ars-mujoco-grip');});
test('the cell suites are the R2b table\'s own lists',()=>{for(const id of ['cell-contracts','cell-runtime'])expect((SUITES_A0 as Suite[]).find(s=>s.id===id)!.files).toBe((SUITES_R2B as Suite[]).find(s=>s.id===id)!.files);});
test('joint runs before ars-mujoco; the artifacts sit under suites/<suite>/artifacts/',()=>{const ids=(tableA0().suites as Suite[]).map(s=>s.id);expect(ids.indexOf('joint')).toBeLessThan(ids.indexOf('ars-mujoco'));
 for(const p of Object.values(ARTIFACTS_A0) as string[])expect(p).toMatch(/^suites\/[a-z0-9-]+\/artifacts\/[a-z0-9-]+\.json$/);
 expect(ARTIFACTS_A0).toEqual({nominal:'suites/ars-mujoco/artifacts/arm-task-nominal.json',standin:'suites/hif-standin/artifacts/handoff-standin-v1.json',jointScore:'suites/joint/artifacts/joint-handoff-score.json',jointReport:'suites/joint/artifacts/joint-run-report.json'});});
test('every selector names a real file, except the ones later tasks add (track-unit, Lab unit, e2e specs)',()=>{
 const later=new Set(['source:tests/unit/track-record.test.ts','lab:tests/unit/scenario-groups.test.ts','lab:tests/unit/arm-task-report.test.ts','lab:tests/unit/samples.test.ts','lab:tests/e2e/mujoco-arm-task.spec.ts','lab:tests/e2e/arm-groups.spec.ts','lab:tests/e2e/arm-sample-offline.spec.ts']);
 let missing:string[]=[];try{validateA0Selectors(tableA0(),{source:resolve('.'),lab:resolve('apps/lab')});}catch(e){missing=(e as Error).message.replace(/^A0_SELECTOR_MISSING:/,'').split(',');}
 for(const m of missing)expect(later.has(m),m).toBe(true);
 expect(()=>validateA0Selectors({suites:[{id:'x',repo:'source',kind:'vitest',files:['tests/unit/nope.test.ts']}]},{source:resolve('.')})).toThrow('A0_SELECTOR_MISSING:source:tests/unit/nope.test.ts');});
test('JNT02 artifact: complete, no violation, served 2, the interface of the recorded commit',()=>{
 expect(checkJointScore(goodScore,DIGEST)).toEqual([]);
 expect(checkJointScore({...goodScore,violations:[{clause:'receiver.center'}]},DIGEST)).toEqual(['JOINT_SCORE_VIOLATION']);
 expect(checkJointScore({...goodScore,complete:false},DIGEST)).toEqual(['JOINT_SCORE_INCOMPLETE']);
 expect(checkJointScore({...goodScore,interfaceDigest:'b'.repeat(64)},DIGEST)).toEqual(['JOINT_INTERFACE_MISMATCH']);
 expect(checkJointScore({...goodScore,gaps:[{tick:40,field:'cupXyzM'}]},DIGEST)).toEqual(['JOINT_SCORE_GAPS']);expect(checkJointScore({...goodScore,gaps:undefined},DIGEST)).toEqual(['JOINT_SCORE_GAPS']);
 expect(checkJointScore({...goodScore,handoffsPassed:1},DIGEST)).toEqual(['JOINT_HANDOFFS_NOT_PASSED']);
 expect(checkJointScore(goodScore,null)).toEqual(['HANDOFF_INTERFACE_UNREADABLE']);
 expect(checkJointScore(null,DIGEST,'p')).toEqual(['ARTIFACT_MISSING:p']);});
test('HIF04 artifact: the whole unfiltered campaign, twelve cases pass and re-judge pass, the interface and campaign of the recorded commit, never accepted',async()=>{
 const good=await goodStandin(),I=cell.handoff,check=(x:unknown)=>checkStandin(x,I,campaign);
 expect(await check(good)).toEqual([]);
 expect(await check({...good,only:['run-01']})).toEqual(['STANDIN_FILTERED']);
 expect(await check({...good,cases:good.cases.slice(0,11)})).toEqual(['STANDIN_PARTIAL']);
 expect(await check({...good,cases:good.cases.map((c,i)=>i===5?{...c,verdict:'fail'}:c)})).toEqual(['STANDIN_CASE_NOT_PASS:run-06']);
 expect(await check({...good,interfaceDigest:'b'.repeat(64)})).toEqual(['STANDIN_INTERFACE_MISMATCH']);
 expect(await check({...good,accepted:true})).toEqual(['STANDIN_ACCEPTED']);
 // a case's own verdict is never trusted: its report is judged again with the campaign's offset and expectation
 const collided=structuredClone(good.cases[2]!.armTask);collided.collisions.sweepHits=1;
 expect(await check({...good,cases:good.cases.map((c,i)=>i===2?{...c,armTask:collided}:c)})).toEqual(['STANDIN_CASE_REJUDGED_FAIL:run-03']);
 expect(await check({...good,cases:good.cases.map((c,i)=>i===11?{...c,armTask:good.cases[0]!.armTask}:c)})).toEqual(['STANDIN_CASE_REJUDGED_FAIL:run-12']);
 expect(await check({...good,cases:good.cases.map((c,i)=>i===4?{...c,offsetM:[0,0,0]}:c)})).toEqual(['STANDIN_CASE_OFFSET:run-05']);
 expect(await check({...good,cases:good.cases.map((c,i)=>i===0?{...c,armTask:undefined}:c)})).toEqual(['STANDIN_CASE_REJUDGED_FAIL:run-01']);
 expect(await checkStandin(good,null,campaign)).toEqual(['HANDOFF_INTERFACE_UNREADABLE']);expect(await checkStandin(good,I,null)).toEqual(['STANDIN_CAMPAIGN_UNREADABLE']);},60000);
test('ARS04 artifact: the wrapper\'s report is schema-valid with its four jobs completed',async()=>{
 const n=await mockNominal();expect(await checkNominal(n,DIGEST)).toEqual([]);
 expect((await checkNominal({...n,report:{...n.report,orderId:'x'}},DIGEST))[0]).toMatch(/^NOMINAL_SCHEMA:/);
 expect(await checkNominal({...n,report:{...n.report,jobs:n.report.jobs.map((j,i)=>i===3?{...j,status:'failed',reasonCode:'RELEASE_NOT_ON_RECEIVER'}:j)}},DIGEST)).toEqual(['NOMINAL_JOB_NOT_COMPLETED:place-2','NOMINAL_SUMMARY_MISMATCH']); // the summary still says 4
 expect(await checkNominal({...n,completedJobs:3},DIGEST)).toEqual(['NOMINAL_SUMMARY_MISMATCH']);
 expect(await checkNominal(n,'b'.repeat(64))).toEqual(['NOMINAL_INTERFACE_MISMATCH']);
 expect(await checkNominal(n.report,DIGEST)).toEqual(['NOMINAL_NOT_A_WRAPPER']);
 // every handoff clause pass and no collision, as ARS04 asserts on the run itself
 const r=structuredClone(n.report);r.handoffs[1]!.clauses=r.handoffs[1]!.clauses.map(c=>c.clause==='giver.hold'?{...c,status:'fail'}:c);
 expect(await checkNominal({...n,report:r},DIGEST)).toEqual(['NOMINAL_CLAUSE_NOT_PASS:cup-2:giver.hold']);
 expect(await checkNominal({...n,report:{...n.report,collisions:{disallowedContacts:1,sweepHits:0}}},DIGEST)).toEqual(['NOMINAL_COLLISIONS']);
 expect(await checkNominal({...n,report:{...n.report,handoffs:n.report.handoffs.slice(0,1)}},DIGEST)).toEqual(['NOMINAL_HANDOFF_COUNT']);});
test('the reader refuses a record whose joint score has a violation, a missing artifact, or accepted:true',async()=>{
 const standin=await goodStandin();
 const base=(over:Record<string,unknown>={})=>{const d=tmp();put(d,'qualification.json',{schemaVersion:1,documentType:'sim-extension-qualification',release:'a0',recordKind:'release',accepted:false,acceptedBy:null,acceptedAt:null,identity:{before:{sourceCommit:HEAD}},...over});
  put(d,ARTIFACTS_A0.standin,standin);put(d,ARTIFACTS_A0.jointScore,goodScore);put(d,ARTIFACTS_A0.jointReport,{manifest:{armProgram:{programs:{contact:{}}}}});return d;};
 const violated=base();put(violated,ARTIFACTS_A0.jointScore,{...goodScore,violations:[{clause:'giver.hold'}]});
 expect(await verifyA0Directory(violated)).toContain('JOINT_SCORE_VIOLATION');expect(await verifyA0Directory(base())).not.toContain('JOINT_SCORE_VIOLATION');
 const missing=base();rmSync(join(missing,ARTIFACTS_A0.standin));expect(await verifyA0Directory(missing)).toContain('ARTIFACT_MISSING:'+ARTIFACTS_A0.standin);
 expect((await collectA0ArtifactDispositions(missing,{identity:{before:{sourceCommit:HEAD}}})).artifactDispositions.HIF04.status).toBe('not_run');
 expect(await verifyA0Directory(base({accepted:true,acceptedBy:'someone',acceptedAt:'2026-12-04T00:00:00Z'}))).toContain('RECORD_ACCEPTED');
 expect(await verifyA0Directory(base({recordKind:'track'}))).toContain('RECORD_KIND_NOT_RELEASE');},120000);
test('the recorder refuses before any suite starts: unknown or missing options, an existing output, an output inside the repositories',async()=>{
 await expect(recordA0(['--bogus','x'])).rejects.toThrow('INVALID_OPTION:--bogus');
 await expect(recordA0(['--out',join(tmp(),'new')])).rejects.toThrow('MISSING_OPTION:--r6-record');
 await expect(recordA0(['--out',tmp(),'--r6-record',tmp()])).rejects.toThrow('OUT_EXISTS');
 await expect(recordA0(['--out',resolve('a0-record-must-not-exist'),'--r6-record',tmp()])).rejects.toThrow('OUTPUT_MUST_BE_OUTSIDE_REPOSITORIES');});
test('F7: the recorder needs .venv-mujoco before any suite starts, and --plan says whether it is there',async()=>{
 expect(missingA0Prerequisites(tmp())).toEqual(['.venv-mujoco/bin/python']);
 const here=existsSync(resolve('.venv-mujoco/bin/python'));expect(missingA0Prerequisites(resolve('.'))).toEqual(here?[]:['.venv-mujoco/bin/python']);
 const log=vi.spyOn(console,'log').mockImplementation(()=>{});
 try{expect(await recordA0(['--plan'])).toBe(0);const plan=JSON.parse(log.mock.calls[0]![0] as string);
  expect(plan).toMatchObject({prerequisites:['.venv-mujoco/bin/python'],missingPrerequisites:here?[]:['.venv-mujoco/bin/python']});}finally{log.mockRestore();}
 const text=readFileSync('scripts/record-sim-extension-a0.mjs','utf8'); // the refusal sits before the first suite runs
 expect(text.indexOf("A0_PREREQUISITE_MISSING")).toBeGreaterThan(0);expect(text.indexOf("A0_PREREQUISITE_MISSING")).toBeLessThan(text.indexOf('await runA0Suites('));});
