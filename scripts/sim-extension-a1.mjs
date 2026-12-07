// A1 structural table (spec 04 §5, plan 02 Task 11): 14 cases and the four gates of A1 (kinematic oracle, cell feasibility, the Arm cell page, cloud), each case naming the suites
// that must be green. Same qualification core as A0 (`qualify`). This table records nothing: a stage-a1 track record (scripts/track-record.mjs --stage a1) runs these suites with the
// four of G-JOINT1 and the compared sentinel rows; the policy thresholds stay assumed until the user fixes them. CLD12/CLD13 need a push and a deploy order. Nothing here is `accepted`.
import {existsSync,readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {qualify,checkQualification} from './irsim-qualification.mjs';
import {checkPlaywrightResult} from './r4-playwright.mjs';
import {checkR2bExecutedFiles} from './sim-extension-r2b.mjs';
const V=(id,files,repo='source')=>({id,repo,kind:'vitest',files});
// the journey needs the real runtime: one spec per launcher on alternate ports, so a developer's Lab on 4175/4176 is never touched (as A0's)
const E=(id,spec,provider)=>({id,repo:'lab',kind:'playwright',command:['scripts/test-irsim-e2e.mjs','--same-origin','--provider',provider,'--ui-port','42455','--runtime-port','42456',spec]});
const P=(id,spec)=>({id,repo:'lab',kind:'playwright',command:['node_modules/@playwright/test/cli.js','test','tests/e2e/'+spec,'--reporter=json']});
export const SUITES_A1=[
 V('kin-unit',['tests/unit/arm-statics.test.ts','tests/unit/arm-analysis-tool.test.ts','tests/unit/arm-oracle-input.test.ts','tests/unit/lab-arm-verify.test.ts']),
 V('kin-oracle',['tests/integration/arm-oracle.test.ts']),
 {id:'kin-py',repo:'source',kind:'pytest',python:'.venv-armkin/bin/python',cwd:'robotics/arm-analysis',files:['tests']},
 V('fea-unit',['tests/unit/arm-cell-layout.test.ts','tests/unit/arm-cell-feasibility.test.ts','tests/unit/arm-cell-continuity.test.ts','tests/unit/arm-cell-report.test.ts','tests/unit/lab-arm-cli.test.ts']),
 V('fea-gateway',['tests/integration/arm-cell-gateway.test.ts']),
 V('web-unit-a1',['tests/unit/arm-cell-model.test.ts','tests/unit/arm-cell-report-view.test.ts','tests/unit/samples.test.ts'],'lab'),
 E('e2e-arm-cell-journey','mujoco-arm-cell-journey.spec.ts','mujoco'),
 P('e2e-arm-cell-i18n','arm-cell-i18n.spec.ts'),P('e2e-arm-cell-sample','arm-cell-sample-offline.spec.ts'),
];
export const CASES_A1={
 KIN01:{suites:['kin-oracle','kin-py']},KIN02:{suites:['kin-unit','kin-oracle']},KIN03:{suites:['kin-oracle']},KIN04:{suites:['kin-unit','kin-oracle']},
 FEA01:{suites:['fea-unit']},FEA02:{suites:['fea-unit']},FEA03:{suites:['fea-unit','fea-gateway']},FEA04:{suites:['fea-unit']},FEA05:{suites:['fea-unit','web-unit-a1','e2e-arm-cell-sample']},
 WEB20:{suites:['e2e-arm-cell-journey']},WEB21:{suites:['e2e-arm-cell-i18n']},WEB22:{suites:['e2e-arm-cell-sample']},
 CLD12:{notRun:'push_order_pending: the x86-64 image serves arm_cell_feasibility_v1 only after the user orders a branch push at this source commit'},
 CLD13:{notRun:'deploy_order_pending: Cloud Run serves the arm cell route only after the user orders the deploy'},
};
export const GATES_A1={'G-KIN1':['KIN01','KIN02','KIN03','KIN04'],'G-FEA1':['FEA01','FEA02','FEA03','FEA04','FEA05'],'G-WEB6':['WEB20','WEB21','WEB22'],'G-CLOUD6':['CLD12','CLD13']};
/** Cases read from the A1 evidence besides their suites: the oracle output (KIN01, KIN02), the feasibility report compared with a real MJ-ARM-PP01 run (FEA03) and its handoff corners (FEA04). */
export const ARTIFACT_CASES_A1=['KIN01','KIN02','FEA03','FEA04'];
export function tableA1(){
 const used=new Set(Object.values(CASES_A1).flatMap(c=>c.suites??[]));
 return {documentType:'sim-extension-qualification',campaign:false,
  checkSuiteResult:(suite,bytes)=>suite.kind==='vitest'?checkR2bExecutedFiles(suite,bytes):suite.kind==='playwright'?checkPlaywrightResult(suite,bytes):[],cases:CASES_A1,gates:GATES_A1,suites:SUITES_A1.filter(s=>used.has(s.id)),
  // the evidence's disposition joins the suites' (as A0's): a failed artifact fails its case, a missing one leaves it not_run; then a failed case fails its gate
  adjust(q,input){
   for(const id of ARTIFACT_CASES_A1){const c=q.cases[id],d=input?.artifactDispositions?.[id]??{status:'not_run',issues:['A1_ARTIFACT_READBACK_PENDING']};
    if(d.status==='failed'||d.status!=='tested'&&c.status!=='failed'){c.status=d.status==='failed'?'failed':'not_run';c.reason=[c.reason,`artifact ${d.status}: ${d.issues.join('; ')}`].filter(Boolean).join('; ');}
    else if(d.status==='tested')c.evidence.push(`artifact:${id}`);}
   for(const g of Object.values(q.gates))g.status=g.cases.some(id=>q.cases[id].status==='failed')?'failed':g.cases.every(id=>q.cases[id].status==='tested')?'tested':'not_run';
   q.notRun=Object.entries(q.cases).filter(([,c])=>c.status!=='tested').map(([id,c])=>({id,reason:c.reason}));return q;}};
}
export const qualifyA1=input=>qualify(input,tableA1()),qualifyA1Structure=qualifyA1;
export function checkA1Structure(m,read){try{return checkQualification(m,read,tableA1());}catch(e){return ['A1_STRUCTURE_INVALID:'+e.message];}}
/** Every file a suite names must exist (`repo:path`; a pytest suite names paths under its cwd, a directory counts); all missing ones in one error. */
export function validateA1Selectors(table,roots,stage='A1'){
 const missing=[];
 for(const suite of table.suites){
  const base=join(roots[suite.repo],suite.cwd??''),paths=suite.files??[suite.command[0],...suite.command.filter(x=>x.endsWith('.spec.ts')).map(x=>x.startsWith('tests/')?x:'tests/e2e/'+x)];
  for(const p of paths){const st=statSync(join(base,p),{throwIfNoEntry:false});if(!(suite.kind==='pytest'?st:st?.isFile()))missing.push(suite.repo+':'+join(suite.cwd??'',p));}
 }
 if(missing.length)throw Error(stage+'_SELECTOR_MISSING:'+[...new Set(missing)].join(','));
}

// ---- the A1 evidence of a stage-a1 track record (beside its suites, under a1/ of the record) ----
export const ARTIFACTS_A1={oracle:'a1/oracle',run:'a1/run',feasibility:'a1/feasibility'};
export const A1_FIXTURE='robotics/simulation-mujoco/fixtures/coffee-bar-cell-v1';
/** The three commands the recorder runs after the suites, in order: the oracle, one real MJ-ARM-PP01 seed-7 run, the fixture's feasibility report compared with that run. */
export const a1Commands=out=>[
 {id:'oracle',args:['scripts/lab-arm.mjs','oracle','--out',join(out,ARTIFACTS_A1.oracle)]},
 {id:'run',args:['scripts/lab-armtask.mjs','run','--scenario','MJ-ARM-PP01','--seed','7','--out',join(out,ARTIFACTS_A1.run)]},
 {id:'feasibility',args:['scripts/lab-arm.mjs','feasibility','--layout',join(A1_FIXTURE,'layout.json'),'--simulated-report',join(out,ARTIFACTS_A1.run,'arm-task-report.json'),'--out',join(out,ARTIFACTS_A1.feasibility)]}];
/** Exit codes the record accepts: the oracle and the run pass; feasibility writes its report (1 = a station not reachable, which FEA03 judges). */
const A1_EXITS={oracle:[0],run:[0],feasibility:[0,1]};
export function produceA1Artifacts(out,{root,env}){
 const done=[];for(const c of a1Commands(out)){const r=spawnSync(process.execPath,c.args,{cwd:root,env,stdio:['ignore','pipe','pipe'],encoding:'utf8',timeout:900_000});done.push({id:c.id,args:c.args.map(a=>a.startsWith(out)?a.slice(out.length+1):a),exitCode:r.status??-1});
  if(!A1_EXITS[c.id].includes(r.status))break;}
 return done;
}
const sha=b=>createHash('sha256').update(b).digest('hex');
const bytes=p=>{try{return readFileSync(p);}catch{return null;}};
const parse=b=>{try{return b?JSON.parse(b.toString('utf8')):null;}catch{return null;}};
const files=dir=>readdirSync(dir,{recursive:true}).filter(p=>statSync(join(dir,p)).isFile()).sort();
const disposition=issues=>{const missing=issues.filter(x=>/_MISSING(:|$)/.test(x));const use=missing.length?missing:issues;return {status:!use.length?'tested':missing.length?'not_run':'failed',issues:use};};
/** Every A1 artifact read back from the files alone: per-case dispositions of KIN01, KIN02, FEA03, FEA04 and the evidence a record must declare exactly (stations with their reasons,
 * segments with pair and clearance, the comparison, the run). The oracle and the report are re-verified by lab-arm.mjs against this tree. */
/** The issues of a check process (spawnSync result) under one prefix: none only for exit 0. A timeout, a signal, a failed spawn and an exit with no code of its own each have one. */
export function spawnIssues(r,prefix){
 if(r.error?.code==='ETIMEDOUT')return [prefix+'_TIMEOUT'];if(r.signal)return [`${prefix}_SIGNAL:${r.signal}`];if(r.error)return [`${prefix}_SPAWN_FAILED:${r.error.code??r.error.name}`];
 if(r.status===0)return [];const out=r.stdout??'';
 if(r.status===2){try{return [`${prefix}_BLOCKED:`+JSON.parse(out.trim().split('\n').at(-1)).code];}catch{return [prefix+'_CRASHED'];}}
 const codes=[...new Set(out.split('\n').map(l=>/^[A-Z][A-Z0-9_]*/.exec(l)?.[0]).filter(Boolean))];return codes.length?codes.map(c=>`${prefix}_${c}`):[`${prefix}_EXIT:${r.status}`];
}
/** sourceCommit: the record's (identity.before.sourceCommit); the run must be of that clean commit. */
export async function collectA1Evidence(dir,{root,sourceCommit,timeoutMs=300_000}){
 const node=args=>spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',timeout:timeoutMs,env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
 // the oracle: its output, re-verified (schema, every row within the spec's tolerance, nothing stale against this tree)
 const oDir=join(dir,ARTIFACTS_A1.oracle),oracle=[];
 if(!existsSync(join(oDir,'kinematic-oracle-v1.json')))oracle.push('A1_ORACLE_MISSING');else oracle.push(...spawnIssues(node(['scripts/lab-arm.mjs','verify','--oracle',oDir]),'A1_ORACLE'));
 // the run: every file its manifest's, none unlisted, MJ-ARM-PP01 seed 7
 const rDir=join(dir,ARTIFACTS_A1.run),man=parse(bytes(join(rDir,'manifest.json'))),runReport=bytes(join(rDir,'arm-task-report.json')),run=[];let runEvidence=null;
 if(!man||!runReport)run.push('A1_RUN_MISSING');else{
  const listed=new Map((man.files??[]).map(f=>[f.path,f.sha256]));
  if(files(rDir).filter(p=>p!=='manifest.json').some(p=>listed.get(p)!==sha(readFileSync(join(rDir,p))))||[...listed.keys()].some(p=>!existsSync(join(rDir,p))))run.push('A1_RUN_MANIFEST_MISMATCH');
  // bound to the record: the run of its clean source commit; the two manifests (the directory's, the run report's) and the arm task report name one run of MJ-ARM-PP01 seed 7
  // on the MuJoCo arm, completed
  const r=parse(runReport),rr=parse(bytes(join(rDir,'run-report.json'))),rm=rr?.manifest;
  if(!rr)run.push('A1_RUN_REPORT_MISSING');else{
   if(/-dirty$/.test(man.sourceCommit??''))run.push('A1_RUN_SOURCE_DIRTY');else if(!/^[0-9a-f]{40}$/.test(sourceCommit??'')||man.sourceCommit!==sourceCommit)run.push('A1_RUN_SOURCE_NOT_THE_RECORD');
   if(rm?.sourceCommit!==man.sourceCommit||rm?.runId!==r?.runId)run.push('A1_RUN_MANIFESTS_DISAGREE');
   if(!isDeepStrictEqual(rr.armTask,r))run.push('A1_RUN_REPORT_NOT_THE_ARM_TASK');
   if(!(rm?.backends?.length>0)||rm.backends.some(b=>b.id!=='mujoco_arm'))run.push('A1_RUN_BACKEND_NOT_MUJOCO');
   if(rr.outcome?.status!=='completed'||(r?.jobs??[]).some(j=>j.status!=='completed'))run.push('A1_RUN_NOT_COMPLETED');}
  if(man.scenarioId!=='MJ-ARM-PP01'||man.seed!==7||r?.scenario?.id!=='MJ-ARM-PP01'||r?.seed!==7||rm&&(rm.scenario?.id!=='MJ-ARM-PP01'||rm.seed!==7))run.push('A1_RUN_NOT_MJ_ARM_PP01_SEED_7');
  runEvidence={runId:r?.runId??null,sourceCommit:man.sourceCommit??null,scenarioId:man.scenarioId??null,seed:man.seed??null,backends:rm?.backends?.map(b=>b.id)??null,outcome:rr?.outcome?.status??null,
   cycleTicks:(r?.cycles??[]).map(c=>c.ticks),jobs:(r?.jobs??[]).map(j=>j.status),reportSha256:sha(runReport)};}
 // the report: regenerated byte for byte from its inputs, the inputs the committed fixture's, compared with this run
 // integrity: the report verified and regenerated, of the committed fixture (FEA04 and FEA03); the verdicts and the comparison: FEA03 only
 const fDir=join(dir,ARTIFACTS_A1.feasibility),report=parse(bytes(join(fDir,'report.json'))),sound=[],fea=[];
 if(!report)sound.push('A1_REPORT_MISSING');else{
  const r=node(['scripts/lab-arm.mjs','verify','--report',fDir]);sound.push(...r.status===1&&!r.error&&!r.signal?['A1_REPORT_REGENERATION_MISMATCH']:spawnIssues(r,'A1_REPORT'));
  for(const [p,code] of [['layout.json','A1_LAYOUT_NOT_THE_FIXTURE'],['arm-feasibility-policy-v1.json','A1_POLICY_NOT_THE_FIXTURE']]){
   const mine=parse(bytes(join(fDir,'inputs',p==='layout.json'?'layout.json':'policy.json'))),fixture=parse(bytes(join(root,A1_FIXTURE,p)));if(!mine||mine.digest!==fixture?.digest)sound.push(code);}
  const sim=bytes(join(fDir,'inputs/simulated-report.json'));if(runReport&&(!sim||!sim.equals(runReport)))fea.push('A1_SIMULATED_REPORT_NOT_THE_RUN');
  const c=report.comparison;if(!c)fea.push('A1_COMPARISON_MISSING');else if(c.threshold?.value==null)fea.push('A1_COMPARISON_THRESHOLD_UNSET');else if(c.within!==true)fea.push('A1_CYCLE_OUTSIDE_THRESHOLD');
  if(report.cycle?.complete!==true)fea.push('A1_CYCLE_INCOMPLETE');
  for(const s of report.stations??[])if(s.verdict!=='reachable')fea.push(`A1_STATION_NOT_REACHABLE:${s.stationId}:${s.verdict}`);}
 const handoff=report?.stations?.find(s=>s.stationId==='handoff'),corners=!report?[]:!handoff||handoff.corners.tested!==8||handoff.corners.reached!==8?[`A1_HANDOFF_CORNERS:${handoff?.corners.reached??0}/${handoff?.corners.tested??0}`]:[];
 const c=report?.comparison;
 return {artifactDispositions:{KIN01:disposition(oracle),KIN02:disposition(oracle),FEA03:disposition([...run,...sound,...fea]),FEA04:disposition([...sound,...corners])},
  evidence:{oracle:oracle.length?oracle:'pass',run:runEvidence,reportDigest:report?.digest??null,
   stations:report?.stations?.map(s=>({stationId:s.stationId,verdict:s.verdict,reasons:s.reasons,corners:s.corners}))??null,
   segments:report?.segments?.map(s=>({from:s.from,to:s.to,sweep:s.sweep,pair:s.pair,minClearanceM:s.minClearanceM}))??null,
   comparison:c?{scenarioId:c.scenarioId,runId:c.runId,reportSha256:c.reportSha256,predictedCycleTicks:c.predictedCycleTicks,simulatedCycleTicks:c.simulatedCycleTicks,differenceTicks:c.differenceTicks,
    differenceFraction:c.differenceFraction,threshold:c.threshold.value,chosenAfterData:c.threshold.chosenAfterData,within:c.within}:null}};
}
/** The a1 block of a stage-a1 track record: the commands, the evidence and its dispositions, and the A1 cases and gates computed from the suites and that evidence. */
export function a1Record({suites,commands,evidence:e}){
 const q=qualifyA1({suites,lab:true,artifactDispositions:e.artifactDispositions});
 return {a1:{commands,evidence:e.evidence,artifactDispositions:e.artifactDispositions,cases:q.cases,gates:q.gates,notRun:q.notRun}};
}
/** Reader of the a1 block: the nine suites present, the commands ended as they may, and the evidence, its dispositions, the A1 cases and gates all recomputed from the files and equal
 * to what the record declares. A gate the evidence fails is not a read-back problem: the record states it (G-FEA1 failed). Returns issues ([] = reads back). */
export async function checkA1Record(dir,m,{root}){
 const r=[],a=m.a1??{},suites=Array.isArray(m.suites)?m.suites:[];
 for(const s of SUITES_A1)if(!suites.some(x=>x.id===s.id))r.push('SUITE_MISSING:'+s.id);
 for(const id of Object.keys(A1_EXITS)){const c=(a.commands??[]).find(x=>x.id===id);if(!c||!A1_EXITS[id].includes(c.exitCode))r.push('A1_COMMAND_FAILED:'+id);}
 const e=await collectA1Evidence(dir,{root,sourceCommit:m.identity?.before?.sourceCommit});
 for(const k of new Set([...Object.keys(e.evidence),...Object.keys(a.evidence??{})]))if(!isDeepStrictEqual(e.evidence[k],a.evidence?.[k]))r.push('A1_EVIDENCE_MISMATCH:'+k);
 for(const id of ARTIFACT_CASES_A1)if(!isDeepStrictEqual(e.artifactDispositions[id],a.artifactDispositions?.[id]))r.push('ARTIFACT_DISPOSITION_MISMATCH:'+id);
 const q=qualifyA1({suites,lab:true,artifactDispositions:e.artifactDispositions});
 if(!isDeepStrictEqual(JSON.parse(JSON.stringify(q.cases)),a.cases)||!isDeepStrictEqual(JSON.parse(JSON.stringify(q.gates)),a.gates))r.push('A1_GATE_MISMATCH');
 if(a.gates?.['G-CLOUD6']?.status!=='not_run')r.push('G-CLOUD6_NOT_NOT_RUN');
 return r;
}
