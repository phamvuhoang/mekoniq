import {readFileSync} from 'node:fs';
import {expect,test,vi} from 'vitest';
vi.hoisted(()=>{(globalThis as Record<string,unknown>).localStorage={getItem:()=>'vi',setItem:()=>{}};(globalThis as Record<string,unknown>).document={documentElement:{lang:'vi'}};});
import {evidenceLadder} from '../../src/reports/ladder';
import type {ArmTaskReportV1,StopReportV1} from '../../src/shared/navigation2d';
import type {ReadinessReport} from '../../src/venue/report-view';
const sample=<T,>(p:string)=>JSON.parse(readFileSync(new URL(`../../public/samples/${p}`,import.meta.url),'utf8')) as T;
const arm=sample<ArmTaskReportV1>('arm-task/arm-task-report.json');
const venueReport=sample<ReadinessReport>('venue-report/report.json'),venueModel=sample<{digest:string}>('venue-report/venue.json');
const bundle=sample<{digest:string;state:'compiled'|'blocked'}>('hardware-candidate/electrical-bundle.json');
const stops=['s1-normal','s1-protective','s1-emergency-brake','s1-emergency-coast'].map(n=>sample<StopReportV1>(`stop-report/${n}.json`));
const bound=(r:readonly StopReportV1[],driveDigest:string|null='1'.repeat(64))=>r.map(report=>({report,driveDigest}));
const statuses=(l:{rungs:{status:string}[]})=>l.rungs.map(r=>r.status);

test('LAD01 arm task, the shipped MJ-ARM-PP01 sample with no viewer: rungs 1, 3, 4, 5 tested, claim stops at 1 (D1, option A)',()=>{
 const l=evidenceLadder('arm_task',{report:arm,maturity:null,view:null});
 expect(statuses(l)).toEqual(['tested','not_run','tested','tested','tested','not_run','not_run']);
 expect(l.rungs[1]!.reason).toBe('NOT_DRAWN_HERE');expect(l.rungs[5]!.reason).toBe('NO_REAL_ARM');expect(l.rungs[6]!.reason).toBe('NO_SIDECAR');
 expect(l.claim).toBe(1);expect([3,4,5].map(n=>l.rungs[n-1]!.note)).toEqual(['floating','floating','floating']);
 expect(l.rungs[3]!.labels).toContainEqual({kind:'model',value:'assumed'});
 expect(l.rungs[4]!.facts).toContainEqual({k:'jobs',v:'4/4'});expect(l.rungs[4]!.facts).toContainEqual({k:'clauses',v:'22/22'});
 expect(l.rungs[0]!.digests.scene).toBe(arm.identity.sceneDigest);
});
test('LAD01 arm task, same report with the mesh drawn: claim 5; with the fallback chain drawn: ILLUSTRATIVE_VIEW and claim 1',()=>{
 expect(evidenceLadder('arm_task',{report:arm,maturity:null,view:{armModel:'mesh',issues:0}}).claim).toBe(5);
 const chain=evidenceLadder('arm_task',{report:arm,maturity:null,view:{armModel:'chain',issues:1}});
 expect(chain.rungs[1]).toMatchObject({status:'not_run',reason:'ILLUSTRATIVE_VIEW'});expect(chain.claim).toBe(1);
});
test('the model label is the weakest group when the runtime reports maturity',()=>{
 const maturity={geometry:'nominal',inertia:'assumed',drive:'illustrative',contact:'assumed',sensing:'assumed'} as const;
 expect(evidenceLadder('arm_task',{report:arm,maturity,view:null}).rungs[3]!.labels).toContainEqual({kind:'model',value:'illustrative'});
});
test('a mock arm run is the Scene2Sim case on real shapes: rung 4 not_run (MOCK_PLANT), rung 5 floating',()=>{
 const mock={...arm,plant:{id:'mock_arm',engineVersion:null,grip:'commanded_mock'}} as ArmTaskReportV1;
 const l=evidenceLadder('arm_task',{report:mock,maturity:null,view:{armModel:'mesh',issues:0}});
 expect(l.rungs[3]).toMatchObject({status:'not_run',reason:'MOCK_PLANT'});expect(l.claim).toBe(3);expect(l.rungs[4]!.note).toBe('floating');
});
test.each([
 ['a failed job',{...arm,jobs:[{...arm.jobs[0]!,status:'failed'},...arm.jobs.slice(1)]},'failed','JOBS_FAILED'],
 ['a failed clause',{...arm,handoffs:[{...arm.handoffs[0]!,clauses:[{...arm.handoffs[0]!.clauses[0]!,status:'fail'},...arm.handoffs[0]!.clauses.slice(1)]},...arm.handoffs.slice(1)]},'failed','CLAUSES_FAILED'],
 ['a disallowed contact',{...arm,collisions:{...arm.collisions,disallowedContacts:1}},'failed','CONTACT_DISALLOWED'],
 ['outside the envelope',{...arm,receiver:{...arm.receiver,envelope:'outside_envelope'}},'not_run','OUTSIDE_ENVELOPE'],
 ['Review Focus 2: no jobs',{...arm,jobs:[]},'not_run','NO_EVIDENCE'],
 ['Review Focus 2: no handoff scored',{...arm,handoffs:[]},'not_run','NO_EVIDENCE'],
] as const)('arm task rung 5 with %s is %s (%s)',(_n,report,status,reason)=>{
 expect(evidenceLadder('arm_task',{report:report as unknown as ArmTaskReportV1,maturity:null,view:null}).rungs[4]).toMatchObject({status,reason});
});
test('arm task rung 3 fails on a swept hit',()=>{
 expect(evidenceLadder('arm_task',{report:{...arm,collisions:{...arm.collisions,sweepHits:2}},maturity:null,view:null}).rungs[2]).toMatchObject({status:'failed',reason:'SWEEP_HIT'});
});
test('Review Focus 2: no report, or an old report without identity or handoffs, never throws and claims nothing',()=>{
 expect(evidenceLadder('arm_task',{report:null,maturity:null,view:null})).toMatchObject({claim:0});
 const old={...arm} as Record<string,unknown>;delete old.identity;delete old.handoffs;
 expect(()=>evidenceLadder('arm_task',{report:old as unknown as ArmTaskReportV1,maturity:null,view:null})).not.toThrow();
});
test('VL-13 an arm report that says accepted:true changes nothing',()=>{
 expect(evidenceLadder('arm_task',{report:{...arm,accepted:true} as unknown as ArmTaskReportV1,maturity:null,view:null}).rungs[6]).toMatchObject({status:'not_run',reason:'NO_SIDECAR'});
});
test('LAD01 venue, the shipped sample report with its model drawn: rungs 1–3 tested, claim 3, site gates blocked externally',()=>{
 const l=evidenceLadder('venue',{report:venueReport,admission:null,drawnDigest:venueModel.digest});
 expect(statuses(l)).toEqual(['tested','tested','tested','not_run','not_run','blocked_external','not_run']);
 expect(l.claim).toBe(3);expect(l.split).toEqual([]);expect(l.rungs[2]!.facts).toContainEqual({k:'stations',v:'4/4'});
 expect(l.rungs[5]!.reason).toBe('SITE_GATES_EXTERNAL');
});
test('LAD01 venue, the sample report alone: rung 2 NOT_DRAWN_HERE, claim 1; with another draft drawn: split, claim 0',()=>{
 expect(evidenceLadder('venue',{report:venueReport,admission:null,drawnDigest:null}).claim).toBe(1);
 const other=evidenceLadder('venue',{report:venueReport,admission:null,drawnDigest:'f'.repeat(64)});
 expect(other.claim).toBe(0);expect(other.split).toEqual([{object:'venue',rungs:[1,3]}]);
});
test('venue rung 3: one unreachable station fails, a survey-only shortfall is blocked externally, no station is no evidence',()=>{
 const r=(reach:string[])=>({...venueReport,reachability:reach.map((reachable,i)=>({...venueReport.reachability[0]!,stationId:`s${i}`,reachable}))}) as ReadinessReport;
 const three=(x:ReadinessReport)=>evidenceLadder('venue',{report:x,admission:null,drawnDigest:null}).rungs[2]!;
 expect(three(r(['yes','no','survey']))).toMatchObject({status:'failed',reason:'ROUTE_BLOCKED'});
 expect(three(r(['yes','survey']))).toMatchObject({status:'blocked_external',reason:'NEEDS_SURVEY'});
 expect(three(r([]))).toMatchObject({status:'not_run',reason:'NO_EVIDENCE'});
});
test('venue rung 1 from the admission of the drawn draft: failed admission is failed',()=>{
 expect(evidenceLadder('venue',{report:null,admission:{digest:'d'.repeat(64),ok:false},drawnDigest:'d'.repeat(64)}).rungs[0]).toMatchObject({status:'failed',reason:'ADMISSION_FAILED'});
 expect(evidenceLadder('venue',{report:null,admission:{digest:'d'.repeat(64),ok:true},drawnDigest:'d'.repeat(64)}).claim).toBe(2);
});
test('LAD01 drive, the shipped hardware candidate and stop samples with no bench: rung 2 not applicable, rung 3 tested; rung 5 has no drive to match the stops to',()=>{
 const l=evidenceLadder('drive',{bench:null,maturity:null,electrical:{digest:bundle.digest,state:bundle.state},stop:bound(stops)});
 expect(statuses(l)).toEqual(['not_run','not_applicable','tested','not_run','not_run','not_run','not_run']);
 expect(l.rungs[4]).toMatchObject({reason:'STOP_NOT_MATCHED'});expect(l.claim).toBe(0);expect(l.rungs[4]!.facts).toContainEqual({k:'stops',v:'4/4'});
});
test('LAD01 drive, with a completed bench: claim 5; an unstable bench fails rung 4',()=>{
 const bench={runId:'bench-1',driveDigest:'1'.repeat(64),controlProfile:{id:'xarm6-control-v1',revision:1,digest:'2'.repeat(64)},status:'completed'} as const;
 const l=evidenceLadder('drive',{bench,maturity:null,electrical:{digest:bundle.digest,state:'compiled'},stop:bound(stops)});
 expect(l.claim).toBe(5);expect(l.rungs[3]!.labels).toContainEqual({kind:'link',value:'controller_in_the_loop'});
 expect(evidenceLadder('drive',{bench:{...bench,status:'unstable'},maturity:null,electrical:null,stop:null}).rungs[3]).toMatchObject({status:'failed',reason:'BENCH_NOT_COMPLETED'});
 expect(evidenceLadder('drive',{bench,maturity:null,electrical:{digest:bundle.digest,state:'blocked'},stop:null}).rungs[2]).toMatchObject({status:'failed',reason:'ERC_BLOCKED'});
});
const bench1={runId:'bench-1',driveDigest:'1'.repeat(64),controlProfile:{id:'xarm6-control-v1',revision:2,digest:'2'.repeat(64)},status:'completed'} as const;
test('drive rung 5: a violated invariant fails; an empty list is not a pass',()=>{
 const bad=[{...stops[0]!,invariants:stops[0]!.invariants.map((x,i)=>i?x:{...x,result:'violated'})}] as StopReportV1[];
 const five=(s:readonly StopReportV1[]|null)=>evidenceLadder('drive',{bench:bench1,maturity:null,electrical:null,stop:s&&bound(s)}).rungs[4]!;
 expect(five(bad)).toMatchObject({status:'failed',reason:'STOP_INVARIANT_VIOLATED'});
 expect(five([{...stops[0]!,verdict:'not_fired'}])).toMatchObject({status:'failed',reason:'STOP_NOT_FIRED'});
 expect(five([])).toMatchObject({status:'not_run',reason:'LAB_NOT_LOADED'});
});
test('LAD05 through the drive subject: a protocol_double measurement leaves rung 6 not_run',()=>{
 expect(evidenceLadder('drive',{bench:null,maturity:null,electrical:null,stop:null,measurement:{origin:'measured',link:'protocol_double',ref:'session-1'}}).rungs[5]).toMatchObject({status:'not_run',reason:'NOT_HARDWARE_LINK'});
});
test('final review: a partial identity never throws and leaves rung 1 not run; missing scenario, fixture or grip never print undefined',()=>{
 for(const identity of [{},{...arm.identity,programsDigest:undefined},{...arm.identity,fixture:undefined}]){
  const r={...arm,identity} as unknown as ArmTaskReportV1;
  expect(()=>evidenceLadder('arm_task',{report:r,maturity:null,view:null})).not.toThrow();
 }
 expect(evidenceLadder('arm_task',{report:{...arm,identity:{}} as unknown as ArmTaskReportV1,maturity:null,view:null}).rungs[0]).toMatchObject({status:'not_run',reason:'LAB_NOT_LOADED'});
 const bare={...arm} as Record<string,unknown>;delete bare.scenario;delete bare.plant;
 expect(JSON.stringify(evidenceLadder('arm_task',{report:{...bare,plant:{id:'mujoco_arm',engineVersion:'3.17.0'}} as unknown as ArmTaskReportV1,maturity:null,view:null}))).not.toContain('undefined');
});
test('final review: an arm report without a receiver does not reach rung 5',()=>{
 const r={...arm} as Record<string,unknown>;delete r.receiver;
 expect(evidenceLadder('arm_task',{report:r as unknown as ArmTaskReportV1,maturity:null,view:null}).rungs[4]).toMatchObject({status:'not_run',reason:'NO_EVIDENCE'});
});
test('pre-merge: drive rung 5 — not_evidenced is not run, violated is failed, a stop report only counts for the drive on screen',()=>{
 const inv=(r:string)=>[{...stops[2]!,invariants:stops[2]!.invariants.map((x,i)=>i?x:{...x,result:r})}] as StopReportV1[];
 const five=(stop:{report:StopReportV1;driveDigest:string|null}[]|null,bench:typeof bench1|null=bench1)=>evidenceLadder('drive',{bench,maturity:null,electrical:null,stop}).rungs[4]!;
 expect(five(bound(inv('not_evidenced')))).toMatchObject({status:'not_run',reason:'STOP_NOT_EVIDENCED'});
 expect(five(bound([...inv('not_evidenced'),...inv('violated')]))).toMatchObject({status:'failed',reason:'STOP_INVARIANT_VIOLATED'});
 expect(five(bound(stops))).toMatchObject({status:'tested'});
 // the stop report carries no drive digest today: the Lab cannot match it, and says so
 expect(five(bound(stops,null))).toMatchObject({status:'not_run',reason:'STOP_NOT_MATCHED'});
 expect(five(bound(stops,'9'.repeat(64)))).toMatchObject({status:'not_run',reason:'STOP_NOT_MATCHED'});
 expect(five(bound(inv('violated'),'9'.repeat(64)))).toMatchObject({status:'not_run',reason:'STOP_NOT_MATCHED'});
 expect(five(bound(stops),null)).toMatchObject({status:'not_run',reason:'STOP_NOT_MATCHED'});
 // only not_applicable invariants: nothing was checked
 expect(five(bound([{...stops[0]!,invariants:stops[0]!.invariants.map(x=>({...x,result:'not_applicable' as const}))}]))).toMatchObject({status:'not_run',reason:'NO_EVIDENCE'});
});
test('pre-merge: arm rung 5 — a missing contact count or a handoff without clause evidence is not run; evidence of a violation still fails',()=>{
 const five=(r:unknown)=>evidenceLadder('arm_task',{report:r as ArmTaskReportV1,maturity:null,view:null}).rungs[4]!;
 const noContacts={...arm,collisions:{sweepHits:0}};
 expect(five(noContacts)).toMatchObject({status:'not_run',reason:'NO_EVIDENCE'});
 expect(five({...arm,collisions:undefined})).toMatchObject({status:'not_run',reason:'NO_EVIDENCE'});
 const bare={...arm,handoffs:[...arm.handoffs,{...arm.handoffs[0]!,propId:'cup-x',clauses:[]}]};
 expect(arm.handoffs.length).toBeGreaterThan(0);
 expect(five(bare)).toMatchObject({status:'not_run',reason:'NO_EVIDENCE'});
 const failClause={...arm.handoffs[0]!,clauses:arm.handoffs[0]!.clauses.map((c,i)=>i?c:{...c,status:'fail'})};
 expect(five({...noContacts,handoffs:[failClause,{...arm.handoffs[0]!,clauses:[]}]})).toMatchObject({status:'failed',reason:'CLAUSES_FAILED'});
 expect(five({...bare,jobs:arm.jobs.map((j,i)=>i?j:{...j,status:'failed'})})).toMatchObject({status:'failed',reason:'JOBS_FAILED'});
 expect(five({...bare,collisions:{sweepHits:0,disallowedContacts:2}})).toMatchObject({status:'failed',reason:'CONTACT_DISALLOWED'});
 expect(five({...arm,handoffs:[]})).toMatchObject({status:'not_run',reason:'NO_EVIDENCE'});
 expect(five(arm)).toMatchObject({status:'tested'});
});
