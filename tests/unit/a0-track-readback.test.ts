// F7 (final review): a first positive pass of both readers on hand-built, fully consistent record directories in temp directories (accepted:false), so the user's long chain is never the
// first time verifyA0Directory or verifyTrackDirectory answers []. No suite runs and nothing is recorded. The nested R6 readback (scripts/r6-readback.mjs, which re-reads R5 and below) is
// stubbed to []: that chain has its own readers and tests; everything the A0 reader checks of the R6 input itself (release, tuple, gates, reasons, never a track record) is real.
import {afterEach,expect,test,vi} from 'vitest';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
vi.mock('../../scripts/r6-readback.mjs',()=>({verifyR6Directory:async()=>[]}));
// @ts-expect-error plain ESM script
import {tableA0,qualifyA0Structure,EXTERNAL_GATES_A0,ARTIFACTS_A0,GATES_A0,CASES_A0} from '../../scripts/sim-extension-a0.mjs';
// @ts-expect-error plain ESM script
import {collectA0ArtifactDispositions,verifyA0Directory} from '../../scripts/a0-readback.mjs';
// @ts-expect-error plain ESM script
import {collectSentinels,listingAt,jointGate,verifyTrackDirectory} from '../../scripts/track-record.mjs';
// @ts-expect-error plain ESM script
import {evidenceInventory} from '../../scripts/r2b-readback.mjs';
// @ts-expect-error plain ESM script
import {summarizeResult} from '../../scripts/irsim-qualification.mjs';
import campaign from '../../robotics/simulation-mujoco/campaigns/handoff-standin-v1.json';
import {readArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import {createArmTaskRun} from '../../packages/lab-runtime/src/v2/armtask/runner';
import {standinCases} from '../../packages/lab-runtime/src/v2/armtask/campaign';
import type {ArmTaskReportV1} from '../../packages/lab-runtime/src/v2/armtask/report';

type Suite={id:string;kind:string;repo:string;files?:string[];command?:string[]};type Entry=Record<string,unknown>&{id:string};type Row={id:string;track:string;compare:string;tolerance?:number|null};
const cell=readArmCellFixture(resolve('robotics/simulation-mujoco')),HEAD=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const dirs:string[]=[];afterEach(()=>{for(const d of dirs.splice(0))rmSync(d,{recursive:true,force:true});});
const tmp=()=>{const d=mkdtempSync(join(tmpdir(),'a0-happy-'));dirs.push(d);return d;};
const put=(dir:string,p:string,v:unknown)=>{mkdirSync(dirname(join(dir,p)),{recursive:true});writeFileSync(join(dir,p),typeof v==='string'?v:JSON.stringify(v));};
const closures={portable:'1'.repeat(64),native:'2'.repeat(64)},LAB='c'.repeat(40);
const identity={before:{sourceCommit:HEAD,dirty:false,toolClosures:closures,node:'v24.22.2'},after:{sourceCommit:HEAD,dirty:false,toolClosures:closures,node:'v24.22.2'},identityStable:true};
const lab={commit:LAB,dirty:false,pin:{sourceCommit:HEAD,artifactSha256:'3'.repeat(64),portableToolsDigest:closures.portable,schemaHash:'4'.repeat(64)}};
/** A green suite entry with its result file (and, for Playwright, the process file the reader checks against the result's timing). */
function suite(dir:string,s:Suite):Entry{
 const prefix=`suites/${s.id}`,text=s.kind==='vitest'?JSON.stringify({numPassedTests:s.files!.length,numFailedTests:0,numPendingTests:0,numTodoTests:0,numTotalTests:s.files!.length,
  testResults:s.files!.map(f=>({name:`/repo/${f}`,status:'passed',message:'',assertionResults:[{status:'passed'}]}))})
  :(()=>{const spec=s.command!.find(a=>a.endsWith('.spec.ts'))!.replace(/^tests\/e2e\//,'');
   put(dir,prefix+'/process.json',{startedAt:'2026-12-04T00:00:00.000Z',finishedAt:'2026-12-04T00:00:03.000Z',status:'completed',exitCode:0,exitSignal:null,spawnError:null,writeError:null,command:'/usr/bin/node',args:s.command});
   return JSON.stringify({stats:{expected:1,unexpected:0,skipped:0,flaky:0,startTime:'2026-12-04T00:00:01.000Z',duration:1000},errors:[],
    suites:[{file:spec,specs:[{file:spec,ok:true,id:'spec-1',title:'journey',tests:[{status:'expected',expectedStatus:'passed',results:[{status:'passed',errors:[]}]}]}]}]});})();
 put(dir,prefix+'/result.json',text);
 return {id:s.id,repo:s.repo,kind:s.kind,exitCode:0,process:prefix+'/process.json',result:{file:prefix+'/result.json',sha256:sha(text),summary:summarizeResult(s.kind,text)}};
}
/** The artifacts both records read: the nominal MuJoCo wrapper (a real mock ARM-PP01 report labelled MJ-ARM-PP01), the twelve stand-in cases, the joint score and run report, and the gateway sentinels. */
async function artifacts(dir:string){
 const d=tmp(),r=await createArmTaskRun({project:cell.project,scenarioId:'ARM-PP01',scenarioRevision:1,seed:42,mode:'mock',access:'simulated',backendSetId:'mock-arm',sourceCommit:'test'},{directory:join(d,'run'),enabledBackends:['mock_arm']});
 let report:ArmTaskReportV1,endTick:number;
 try{let v=await r.start();while(v.run.status==='running'){const s=await r.snapshot();v=await r.action({actionId:`step-${s.run.runRevision}`,expectedRevision:s.run.runRevision,kind:'step',payload:{ticks:500}});}
  report=((await r.report()) as unknown as {armTask:ArmTaskReportV1}).armTask;endTick=v.tick;}finally{await r.close().catch(()=>{});}
 report.scenario.id='MJ-ARM-PP01';const fail=structuredClone(report);fail.receiver.envelope='outside_envelope';
 fail.jobs=fail.jobs.map(j=>j.jobId==='place-1'?{...j,status:'failed',reasonCode:'RELEASE_NOT_ON_RECEIVER'}:j.jobId==='pick-2'||j.jobId==='place-2'?{...j,status:'skipped',reasonCode:null}:j);
 put(dir,ARTIFACTS_A0.nominal,{report,completedJobs:4,endTick,maxPlaceOffsetM:0.0079});
 put(dir,ARTIFACTS_A0.standin,{campaignId:'handoff-standin-v1',interfaceDigest:cell.handoff.digest,accepted:false,maxPlaceOffsetM:0.0079,
  cases:standinCases(campaign,cell.handoff).map(c=>({id:c.id,offsetM:c.offsetM,envelope:c.expect==='conform'?'inside':'outside_envelope',verdict:'pass',reasons:[],armTask:c.expect==='conform'?report:fail}))});
 put(dir,ARTIFACTS_A0.jointScore,{interfaceDigest:cell.handoff.digest,seed:7,served:'2',endTick:4800,handoffsPassed:2,handoffs:[],violations:[],complete:true,gaps:[]});
 put(dir,ARTIFACTS_A0.jointReport,{manifest:{armProgram:{programs:{contact:{}}}}});
 put(dir,'suites/ars-gateway/artifacts/arm-task-mock.json',{completedJobs:4});put(dir,'suites/ars-gateway/artifacts/serve-mock.json',{served:'1',endTick:900});
}
/** A complete, consistent A0 release record: every suite green, CLD10/CLD11 not_run by the table, the R6 record of the same tuple, sentinels.json from the listing at HEAD, every file listed. */
async function a0Record(platform?:string){
 const d=tmp();await artifacts(d);
 const r6={schemaVersion:1,documentType:'sim-extension-qualification',release:'r6',recordKind:'release',accepted:false,acceptedBy:null,acceptedAt:null,identity:{before:{sourceCommit:HEAD}},lab:{commit:LAB},
  gates:{'G-VEN1':{status:'tested'},'G-CLOUD4':{status:'not_run'}},cases:{VEN01:{status:'tested'},CLD07:{status:'not_run',reason:'push_order_pending'}}};
 put(d,'inputs/r6/qualification.json',r6);
 const suites=(tableA0().suites as Suite[]).map(s=>suite(d,s));
 const m:Record<string,unknown>={schemaVersion:1,documentType:'sim-extension-qualification',release:'a0',recordKind:'release',scope:'full',candidateId:'fixture',accepted:false,acceptedBy:null,acceptedAt:null,identity,lab,
  campaign:null,performance:null,inputs:{r6Record:{file:'inputs/r6/qualification.json',sha256:sha(readFileSync(join(d,'inputs/r6/qualification.json')))}},suites,commands:[{id:'licenses',exitCode:0,process:'suites/licenses/process.json'}],
  externalGates:Object.fromEntries(Object.entries(EXTERNAL_GATES_A0).map(([g,needs])=>[g,{status:'blocked_external',accepted:false,needs}]))};
 m.artifactDispositions=(await collectA0ArtifactDispositions(d,m)).artifactDispositions;Object.assign(m,qualifyA0Structure({suites,lab:true,sourceCommit:HEAD,artifactDispositions:m.artifactDispositions}));
 put(d,'sentinels.json',JSON.stringify(collectSentinels(d,listingAt(HEAD).listing,platform))+'\n');
 m.artifacts=evidenceInventory(d);put(d,'qualification.json',JSON.stringify(m,null,2)+'\n');return {d,m};
}

test('verifyA0Directory answers [] for a fully consistent A0 record (accepted:false, five gates tested, G-CLOUD5 not_run), and a changed artifact breaks it',async()=>{
 const {d,m}=await a0Record();
 expect(await verifyA0Directory(d)).toEqual([]);
 expect(Object.fromEntries(Object.entries(m.gates as Record<string,{status:string}>).map(([g,x])=>[g,x.status]))).toEqual({'G-ARM1':'tested','G-HIF1':'tested','G-JOINT1':'tested','G-WEB5':'tested','G-REG8':'tested','G-CLOUD5':'not_run'});
 expect(Object.keys(m.gates as object)).toEqual(Object.keys(GATES_A0));expect(Object.keys(m.cases as object).sort()).toEqual(Object.keys(CASES_A0).sort());expect(m.accepted).toBe(false);
 put(d,ARTIFACTS_A0.jointScore,{interfaceDigest:cell.handoff.digest,seed:7,served:'2',endTick:4800,handoffsPassed:1,handoffs:[],violations:[],complete:true,gaps:[]});
 expect(await verifyA0Directory(d)).toEqual(expect.arrayContaining(['JOINT_HANDOFFS_NOT_PASSED','ARTIFACT_DISPOSITION_MISMATCH:JNT02']));},120000);

/** A consistent arm track record against `release`, made on `platform`, read with a seam listing whose tolerances are all fixed (never written to the repository). */
async function trackRecord(release:string,platform?:string){
 const t=tmp();await artifacts(t);
 for(const f of ['qualification.json','sentinels.json'])put(t,'inputs/release/'+f,readFileSync(join(release,f),'utf8'));
 const at=listingAt(HEAD),filled={...at.listing,sentinels:at.listing.sentinels.map((s:Row)=>s.compare==='tolerance'?{...s,tolerance:(s.tolerance??0)+1}:s)}; // the seam: fixed tolerances, never written to the repository
 const compared=filled.sentinels.filter((s:Row)=>s.track!=='arm'),stage=['ars-unit'];
 const suites=(tableA0().suites as Suite[]).filter(s=>['ars-unit','ars-gateway','cell-contracts','cell-runtime','joint','hif-unit'].includes(s.id)).map(s=>suite(t,s));
 const baseline=JSON.parse(readFileSync(join(release,'sentinels.json'),'utf8')),current=collectSentinels(t,{...filled,sentinels:compared},platform);
 const m:Record<string,unknown>={schemaVersion:1,documentType:'track-qualification',recordKind:'track',track:'arm',stage:'a1',accepted:false,acceptedBy:null,acceptedAt:null,identity,lab,
  baseline:{file:'inputs/release/qualification.json',sha256:sha(readFileSync(join(t,'inputs/release/qualification.json')))},stageSuites:stage,suites,...jointGate(t,suites,HEAD),
  sentinelComparison:{listingSha256:at.sha256,compared:compared.map((s:Row)=>s.id),baseline:baseline.values,current:current.values,mismatches:[]}};
 put(t,'sentinels.json',JSON.stringify(current)+'\n');
 m.artifacts=evidenceInventory(t);put(t,'qualification.json',JSON.stringify(m,null,2)+'\n');
 return {t,filled,at,m};
}
test('verifyTrackDirectory answers [] for a consistent arm track record once every tolerance is fixed, and refuses the same record while the committed listing has one unset',async()=>{
 const release=(await a0Record()).d,{t,filled,at,m}=await trackRecord(release);
 expect((m.gates as Record<string,{status:string}>)['G-JOINT1']!.status).toBe('tested');
 expect(await verifyTrackDirectory(t,filled)).toEqual([]);
 const unset=at.listing.sentinels.filter((s:Row)=>s.compare==='tolerance'&&s.tolerance===null).map((s:Row)=>s.id);
 expect(await verifyTrackDirectory(t)).toEqual(unset.length?['SENTINEL_TOLERANCE_UNSET:'+unset.join(',')]:[]);},120000);

/** Rewrites one record's sentinels.json (undefined = remove its platform) and lists the new bytes, so only the platform rule can object. */
function onPlatform(d:string,platform:string|undefined){
 const m=JSON.parse(readFileSync(join(d,'qualification.json'),'utf8'));rmSync(join(d,'qualification.json'));
 put(d,'sentinels.json',JSON.stringify({...JSON.parse(readFileSync(join(d,'sentinels.json'),'utf8')),platform})+'\n');
 m.artifacts=evidenceInventory(d);put(d,'qualification.json',JSON.stringify(m,null,2)+'\n');
}
test('TQ-04 readback: a record made elsewhere reads back here; a release record without a platform does not',async()=>{
 const {d}=await a0Record('testos-testarch');expect(await verifyA0Directory(d)).toEqual([]); // the reader never compares with its own host
 onPlatform(d,undefined);expect(await verifyA0Directory(d)).toContain('SENTINEL_PLATFORM_MISSING');},120000);
test('TQ-04 readback: a track record of another platform than its baseline, or without sentinels.json, does not read back',async()=>{
 const release=(await a0Record('testos-testarch')).d,{t,filled}=await trackRecord(release,'testos-testarch');
 expect(await verifyTrackDirectory(t,filled)).toEqual([]);
 onPlatform(t,'testos-otherarch');expect(await verifyTrackDirectory(t,filled)).toEqual(['SENTINEL_PLATFORM_MISMATCH']);
 onPlatform(t,undefined);expect(await verifyTrackDirectory(t,filled)).toContain('SENTINEL_PLATFORM_MISMATCH');
 rmSync(join(t,'sentinels.json'));expect(await verifyTrackDirectory(t,filled)).toContain('SENTINELS_MISSING');},120000);
