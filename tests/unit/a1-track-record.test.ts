// A1 stage of the track record: the evidence beyond the suites (the kinematic oracle, an MJ-ARM-PP01 run and the feasibility report compared with it), read back from the files
// alone; the A1 cases and gates recomputed from that evidence; and the record refused when what it declares is not what the evidence says. The run here is the Lab's shipped
// arm task sample in a run directory of its own; the recorder makes a real one (lab-armtask.mjs run).
import {beforeAll,afterAll,expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cpSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
// @ts-expect-error plain ESM script
import {ARTIFACTS_A1,SUITES_A1,collectA1Evidence,a1Record,checkA1Record,qualifyA1,spawnIssues} from '../../scripts/sim-extension-a1.mjs';
// @ts-expect-error plain ESM script
import {stageSuites} from '../../scripts/track-record.mjs';

type Disposition={status:string;issues:string[]};type Evidence={artifactDispositions:Record<string,Disposition>;evidence:Record<string,unknown>};
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const sample=resolve('apps/lab/public/samples/arm-task/arm-task-report.json'),fixture=resolve('robotics/simulation-mujoco/fixtures/coffee-bar-cell-v1/layout.json');
const node=(...args:string[])=>spawnSync(process.execPath,args,{cwd:resolve('.'),encoding:'utf8',timeout:300_000,env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
let base='',good='';
const copy=async()=>{const d=await mkdtemp(join(tmpdir(),'a1-ev-'));cpSync(good,d,{recursive:true});return d;};
// the record's source commit; a run directory as lab-armtask.mjs run writes it: its manifest, the run report (with the run's own manifest and outcome) and the arm task report
const SRC='a1'.repeat(20);
type RunEdit={manifest?:Record<string,unknown>;runManifest?:Record<string,unknown>;outcome?:Record<string,unknown>;armTask?:Record<string,unknown>};
const runDir=(dir:string,report:Buffer,e:RunEdit={})=>{const d=join(dir,ARTIFACTS_A1.run);mkdirSync(d,{recursive:true});writeFileSync(join(d,'arm-task-report.json'),report);
 const arm=JSON.parse(report.toString('utf8'));
 const rr=Buffer.from(JSON.stringify({schemaVersion:1,manifest:{runId:arm.runId,sourceCommit:SRC,mode:'simulation',backends:[{id:'mujoco_arm',version:'3.17.0'}],seed:7,scenario:{id:'MJ-ARM-PP01',revision:1},...e.runManifest},
  outcome:{status:'completed',...e.outcome},armTask:{...arm,...e.armTask}}));writeFileSync(join(d,'run-report.json'),rr);
 writeFileSync(join(d,'manifest.json'),JSON.stringify({schemaVersion:1,command:'run',sourceCommit:SRC,scenarioId:'MJ-ARM-PP01',seed:7,...e.manifest,
  files:[{path:'arm-task-report.json',bytes:report.byteLength,sha256:sha(report)},{path:'run-report.json',bytes:rr.byteLength,sha256:sha(rr)}],accepted:false}));};
beforeAll(async()=>{
 base=await mkdtemp(join(tmpdir(),'a1-ev-base-'));good=join(base,'good');
 const o=node('scripts/lab-arm.mjs','oracle','--out',join(good,ARTIFACTS_A1.oracle));expect(o.status,o.stdout+o.stderr).toBe(0);
 runDir(good,readFileSync(sample));
 const f=node('scripts/lab-arm.mjs','feasibility','--layout',fixture,'--simulated-report',join(good,ARTIFACTS_A1.run,'arm-task-report.json'),'--out',join(good,ARTIFACTS_A1.feasibility));
 expect(f.status,f.stdout+f.stderr).toBe(1); // the handoff needs measuring under the plan policy
},600_000);
afterAll(async()=>{await rm(base,{recursive:true,force:true});});
const collect=(dir:string,o:{sourceCommit?:string;timeoutMs?:number}={}):Promise<Evidence>=>collectA1Evidence(dir,{root:resolve('.'),sourceCommit:SRC,...o});
const green=(SUITES_A1 as {id:string;kind:string}[]).map(s=>({id:s.id,kind:s.kind,exitCode:0,result:{summary:{passed:3,failed:0,skipped:0,total:3}}}));
const commands=[{id:'oracle',exitCode:0},{id:'run',exitCode:0},{id:'feasibility',exitCode:1}];

test('the evidence of a complete A1 directory: the oracle passes, the handoff corners are reached, FEA03 fails on the handoff with its clearance',async()=>{
 const e=await collect(good),d=e.artifactDispositions;
 expect(d.KIN01).toEqual({status:'tested',issues:[]});expect(d.KIN02).toEqual({status:'tested',issues:[]});expect(d.FEA04).toEqual({status:'tested',issues:[]});
 expect(d.FEA03).toEqual({status:'failed',issues:['A1_STATION_NOT_REACHABLE:handoff:needs_measurement']});
 const h=(e.evidence.stations as {stationId:string;verdict:string;reasons:{code:string;pair?:string;segment?:string[];value?:number}[]}[]).find(s=>s.stationId==='handoff')!;
 expect(h).toMatchObject({verdict:'needs_measurement',reasons:[{code:'CLEARANCE_LOW',pair:'link-6:tray',segment:['3/handoff/approach','3/handoff']}]});expect(h.reasons[0]!.value).toBeCloseTo(0.0137,4);
 expect(e.evidence.comparison).toMatchObject({scenarioId:'MJ-ARM-PP01',predictedCycleTicks:553,simulatedCycleTicks:645,threshold:0.15,chosenAfterData:true,within:true});
 expect(e.evidence.run).toMatchObject({scenarioId:'MJ-ARM-PP01',seed:7,sourceCommit:SRC,backends:['mujoco_arm'],outcome:'completed'});
},120_000);
test('the A1 gates recomputed from the evidence: G-FEA1 fails with FEA03, G-CLOUD6 stays not_run, nothing accepted',async()=>{
 const q=qualifyA1({suites:green,lab:true,artifactDispositions:(await collect(good)).artifactDispositions});
 expect(Object.fromEntries(Object.entries(q.gates as Record<string,{status:string;accepted:boolean}>).map(([g,x])=>[g,x.status]))).toEqual({'G-KIN1':'tested','G-FEA1':'failed','G-WEB6':'tested','G-CLOUD6':'not_run'});
 expect(q.cases.FEA03.reason).toContain('A1_STATION_NOT_REACHABLE:handoff');for(const g of Object.values(q.gates as Record<string,{accepted:boolean}>))expect(g.accepted).toBe(false);
},120_000);
test.each([
 ['no oracle output','KIN01','not_run','A1_ORACLE_MISSING',(d:string)=>rm(join(d,ARTIFACTS_A1.oracle),{recursive:true})],
 ['an oracle output that does not pass','KIN01','failed','A1_ORACLE_ORACLE_NOT_PASS',(d:string)=>{const p=join(d,ARTIFACTS_A1.oracle,'kinematic-oracle-v1.json'),x=JSON.parse(readFileSync(p,'utf8'));x.conclusion='fail';writeFileSync(p,JSON.stringify(x));}],
 ['no run','FEA03','not_run','A1_RUN_MISSING',(d:string)=>rm(join(d,ARTIFACTS_A1.run),{recursive:true})],
 ['a run file that is not its manifest\'s','FEA03','failed','A1_RUN_MANIFEST_MISMATCH',(d:string)=>writeFileSync(join(d,ARTIFACTS_A1.run,'arm-task-report.json'),readFileSync(sample,'utf8')+' ')],
 ['a compared report that is not the run\'s','FEA03','failed','A1_SIMULATED_REPORT_NOT_THE_RUN',(d:string)=>{const x=JSON.parse(readFileSync(sample,'utf8'));x.runId='00000000-0000-4000-8000-000000000000';runDir(d,Buffer.from(JSON.stringify(x)));}],
 ['an edited feasibility report','FEA03','failed','A1_REPORT_REGENERATION_MISMATCH',(d:string)=>{const p=join(d,ARTIFACTS_A1.feasibility,'report.json'),x=JSON.parse(readFileSync(p,'utf8'));x.stations[1].verdict='reachable';writeFileSync(p,JSON.stringify(x,null,2)+'\n');}],
 ['no feasibility report','FEA03','not_run','A1_REPORT_MISSING',(d:string)=>rm(join(d,ARTIFACTS_A1.feasibility),{recursive:true})],
 ['no feasibility report','FEA04','not_run','A1_REPORT_MISSING',(d:string)=>rm(join(d,ARTIFACTS_A1.feasibility),{recursive:true})],
 ['an edited feasibility report','FEA04','failed','A1_REPORT_REGENERATION_MISMATCH',(d:string)=>{const p=join(d,ARTIFACTS_A1.feasibility,'report.json'),x=JSON.parse(readFileSync(p,'utf8'));x.stations[1].corners.reached=8;x.segments[0].ticks+=1;writeFileSync(p,JSON.stringify(x,null,2)+'\n');}],
 ['a run made on a dirty source','FEA03','failed','A1_RUN_SOURCE_DIRTY',(d:string)=>runDir(d,readFileSync(sample),{manifest:{sourceCommit:SRC+'-dirty'},runManifest:{sourceCommit:SRC+'-dirty'}})],
 ['a run of another source commit','FEA03','failed','A1_RUN_SOURCE_NOT_THE_RECORD',(d:string)=>runDir(d,readFileSync(sample),{manifest:{sourceCommit:'b2'.repeat(20)},runManifest:{sourceCommit:'b2'.repeat(20)}})],
 ['two run manifests that disagree','FEA03','failed','A1_RUN_MANIFESTS_DISAGREE',(d:string)=>runDir(d,readFileSync(sample),{runManifest:{sourceCommit:'b2'.repeat(20)}})],
 ['a run report whose arm task is another run\'s','FEA03','failed','A1_RUN_REPORT_NOT_THE_ARM_TASK',(d:string)=>runDir(d,readFileSync(sample),{armTask:{runId:'00000000-0000-4000-8000-000000000000'}})],
 ['a run of another runId than its arm task report','FEA03','failed','A1_RUN_MANIFESTS_DISAGREE',(d:string)=>runDir(d,readFileSync(sample),{runManifest:{runId:'00000000-0000-4000-8000-000000000000'}})],
 ['a run with seed 8 in its run report','FEA03','failed','A1_RUN_NOT_MJ_ARM_PP01_SEED_7',(d:string)=>runDir(d,readFileSync(sample),{runManifest:{seed:8}})],
 ['a run on another backend','FEA03','failed','A1_RUN_BACKEND_NOT_MUJOCO',(d:string)=>runDir(d,readFileSync(sample),{runManifest:{backends:[{id:'mock_arm',version:'1'}]}})],
 ['a run that did not complete','FEA03','failed','A1_RUN_NOT_COMPLETED',(d:string)=>runDir(d,readFileSync(sample),{outcome:{status:'aborted'}})],
])('%s: %s is %s with %s',async(_,id,status,issue,edit)=>{
 const d=await copy();try{await edit(d);const x=(await collect(d)).artifactDispositions[id]!;expect(x.status).toBe(status);expect(x.issues).toContain(issue);}finally{await rm(d,{recursive:true,force:true});}
},120_000);
test('FEA04 is tested on a verified report of the fixture with 8/8 handoff corners, though FEA03 fails on the clearance alone',async()=>{
 const d=(await collect(good)).artifactDispositions;expect(d.FEA03.issues).toEqual(['A1_STATION_NOT_REACHABLE:handoff:needs_measurement']);expect(d.FEA04).toEqual({status:'tested',issues:[]});
},120_000);
test('FEA04 fails on a report regenerated from another layout than the fixture, even with its corners all reached',async()=>{
 const d=await copy();try{
  const l=JSON.parse(readFileSync(fixture,'utf8'));l.revision+=1;delete l.digest;const p=join(d,'other-layout.json');writeFileSync(p,JSON.stringify(l));
  await rm(join(d,ARTIFACTS_A1.feasibility),{recursive:true});
  const f=node('scripts/lab-arm.mjs','feasibility','--layout',p,'--simulated-report',join(d,ARTIFACTS_A1.run,'arm-task-report.json'),'--out',join(d,ARTIFACTS_A1.feasibility));expect([0,1]).toContain(f.status);
  const x=(await collect(d)).artifactDispositions.FEA04;expect(x.status).toBe('failed');expect(x.issues).toContain('A1_LAYOUT_NOT_THE_FIXTURE');
 }finally{await rm(d,{recursive:true,force:true});}
},300_000);
test('an oracle or a report check that times out fails its case with the timeout, never passes',async()=>{
 const d=(await collect(good,{timeoutMs:1})).artifactDispositions;
 expect(d.KIN01).toEqual({status:'failed',issues:['A1_ORACLE_TIMEOUT']});expect(d.FEA04.status).toBe('failed');expect(d.FEA04.issues).toContain('A1_REPORT_TIMEOUT');
},120_000);
test('every way a check process ends other than exit 0 has its own code',()=>{
 expect(spawnIssues({status:0,stdout:''},'X')).toEqual([]);
 expect(spawnIssues({status:null,signal:'SIGKILL',stdout:''},'X')).toEqual(['X_SIGNAL:SIGKILL']);
 expect(spawnIssues({status:null,signal:'SIGTERM',error:Object.assign(Error('t'),{code:'ETIMEDOUT'}),stdout:''},'X')).toEqual(['X_TIMEOUT']);
 expect(spawnIssues({status:null,signal:null,error:Object.assign(Error('n'),{code:'ENOENT'}),stdout:null},'X')).toEqual(['X_SPAWN_FAILED:ENOENT']);
 expect(spawnIssues({status:3,stdout:'nothing in capitals here\n'},'X')).toEqual(['X_EXIT:3']);
 expect(spawnIssues({status:1,stdout:'ORACLE_STALE row 4\n'},'X')).toEqual(['X_ORACLE_STALE']);
 expect(spawnIssues({status:2,stdout:'{"code":"BLOCKED_HERE"}\n'},'X')).toEqual(['X_BLOCKED:BLOCKED_HERE']);
});
test('a record reads back only when what it declares is what the evidence says',async()=>{
 const e=await collect(good),m={...a1Record({suites:green,commands,evidence:e}),identity:{before:{sourceCommit:SRC,dirty:false}}};expect(await checkA1Record(good,{...m,suites:green},{root:resolve('.')})).toEqual([]);
 // the same files under a record of another source commit: the run is not that record's
 const other={...m,identity:{before:{sourceCommit:'b2'.repeat(20),dirty:false}}};expect(await checkA1Record(good,{...other,suites:green},{root:resolve('.')})).toEqual(expect.arrayContaining(['ARTIFACT_DISPOSITION_MISMATCH:FEA03']));
 const lie=structuredClone(m);lie.a1.evidence.stations.find((s:{stationId:string})=>s.stationId==='handoff').verdict='reachable';
 expect(await checkA1Record(good,{...lie,suites:green},{root:resolve('.')})).toContain('A1_EVIDENCE_MISMATCH:stations');
 const gate=structuredClone(m);gate.a1.gates['G-FEA1'].status='tested';expect(await checkA1Record(good,{...gate,suites:green},{root:resolve('.')})).toContain('A1_GATE_MISMATCH');
 const disp=structuredClone(m);disp.a1.artifactDispositions.FEA03={status:'tested',issues:[]};expect(await checkA1Record(good,{...disp,suites:green},{root:resolve('.')})).toContain('ARTIFACT_DISPOSITION_MISMATCH:FEA03');
 expect(await checkA1Record(good,{...m,suites:green.filter(s=>s.id!=='kin-py')},{root:resolve('.')})).toContain('SUITE_MISSING:kin-py');
 const crash=structuredClone(m);crash.a1.commands[1].exitCode=2;expect(await checkA1Record(good,{...crash,suites:green},{root:resolve('.')})).toContain('A1_COMMAND_FAILED:run');
},300_000);
test('stage a1 runs its fixed table of nine suites, never a subset',()=>{
 const listing={sentinels:[]},nine=(SUITES_A1 as {id:string}[]).map(s=>s.id);
 expect(()=>stageSuites('a1',nine.filter(s=>s!=='kin-py'),'arm',listing)).toThrow('A1_SUITES_INCOMPLETE:kin-py');
 expect((stageSuites('a1',nine,'arm',listing) as {id:string}[]).map(s=>s.id).slice(0,9)).toEqual(nine);
});
