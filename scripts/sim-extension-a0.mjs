// A0 structural table (spec 03 §10, plan 01 Task 13): 21 cases and the six gates of A0 (arm standalone and the handoff contract), each case naming the suites that must be green.
// Same immutable qualification core as R4–R6 (`qualify`). What this table does NOT do: it does not record anything. REG08 reads the R6 record of the same tuple; CLD10/CLD11 need a branch push
// and a Cloud Run deploy order and stay `not_run` until those exist. ARS05 selects the whole MuJoCo arm task file and the spec-literal grip injection file
// (`ars-mujoco-grip`, its expected-red GRIP_NOT_FORMED test kept alone so it fails ARS05 only, ruling R24) plus the mock receiver-absent fault (`ars-unit`). Nothing here is `accepted`.
import {statSync} from 'node:fs';
import {join} from 'node:path';
import {qualify,checkQualification} from './irsim-qualification.mjs';
import {checkPlaywrightResult,checkPlaywrightProcess} from './r4-playwright.mjs';
import {checkR2bExecutedFiles,SUITES_R2B} from './sim-extension-r2b.mjs';
const V=(id,files,repo='source')=>({id,repo,kind:'vitest',files});
const R2B=id=>V(id,SUITES_R2B.find(s=>s.id===id).files); // JNT01: the R2b table's own lists, never a copy
// the journey needs the real runtime: one spec per launcher on alternate ports, so a developer's Lab on 4175/4176 is never touched
const E=(id,spec,provider)=>({id,repo:'lab',kind:'playwright',command:['scripts/test-irsim-e2e.mjs','--same-origin','--provider',provider,'--ui-port','42455','--runtime-port','42456',spec]});
const P=(id,spec)=>({id,repo:'lab',kind:'playwright',command:['node_modules/@playwright/test/cli.js','test','tests/e2e/'+spec,'--reporter=json']});
// order matters: `joint` runs before `ars-mujoco`, which reads the joint run report (LAB_A0_JOINT_REPORT) for ARS07
export const SUITES_A0=[
 V('ars-unit',['tests/unit/armtask-scenario.test.ts','tests/unit/armtask-backends.test.ts','tests/unit/armtask-admission.test.ts','tests/unit/armtask-outcome.test.ts','tests/unit/armtask-plant.test.ts','tests/unit/armtask-runner-mock.test.ts','tests/unit/armtask-request.test.ts']),
 V('ars-gateway',['tests/integration/armtask-gateway.test.ts']),
 V('hif-unit',['tests/unit/handoff-interface.test.ts','tests/unit/arm-cell-fixture.test.ts','tests/unit/handoff-conformance.test.ts','tests/unit/handoff-score.test.ts','tests/unit/armtask-campaign.test.ts','tests/unit/cell-fixture-digests.test.ts']),
 R2B('cell-contracts'),R2B('cell-runtime'),
 V('joint',['tests/integration/joint-handoff.test.ts']),
 V('ars-mujoco',['tests/integration/mujoco-arm-task.test.ts']),
 V('ars-mujoco-grip',['tests/integration/mujoco-arm-grip-injection.test.ts']),
 V('hif-standin',['tests/integration/mujoco-handoff-standin.test.ts']),
 V('track-unit',['tests/unit/track-record.test.ts']),
 V('web-unit',['tests/unit/scenario-groups.test.ts','tests/unit/arm-task-report.test.ts','tests/unit/samples.test.ts'],'lab'),
 E('e2e-arm-journey','mujoco-arm-task.spec.ts','mujoco'),
 P('e2e-arm-groups','arm-groups.spec.ts'),P('e2e-arm-sample','arm-sample-offline.spec.ts'),
];
export const CASES_A0={
 ARS01:{suites:['ars-unit']},ARS02:{suites:['ars-unit']},ARS03:{suites:['ars-unit','ars-gateway']},ARS04:{suites:['ars-mujoco']},ARS05:{suites:['ars-unit','ars-mujoco','ars-mujoco-grip']},ARS06:{suites:['ars-mujoco']},ARS07:{suites:['ars-unit','ars-mujoco']},
 HIF01:{suites:['hif-unit']},HIF02:{suites:['hif-unit']},HIF03:{suites:['hif-unit']},HIF04:{suites:['hif-unit','hif-standin']},
 JNT01:{suites:['cell-contracts','cell-runtime']},JNT02:{suites:['joint']},JNT03:{suites:['hif-unit']},JNT04:{suites:['hif-unit']},
 WEB17:{suites:['e2e-arm-journey']},WEB18:{suites:['web-unit','e2e-arm-groups']},WEB19:{suites:['e2e-arm-sample']},
 REG08:{input:'r6Record',suites:['track-unit']},
 CLD10:{notRun:'push_order_pending: the x86-64 image runs MJ-ARM-PP01 against the Mac result only after the user orders a branch push at this source commit'},
 CLD11:{notRun:'deploy_order_pending: Cloud Run serves the arm task scenario only after the user orders the deploy'},
};
export const GATES_A0={'G-ARM1':['ARS01','ARS02','ARS03','ARS04','ARS05','ARS06','ARS07'],'G-HIF1':['HIF01','HIF02','HIF03','HIF04'],'G-JOINT1':['JNT01','JNT02','JNT03','JNT04'],
 'G-WEB5':['WEB17','WEB18','WEB19'],'G-REG8':['REG08'],'G-CLOUD5':['CLD10','CLD11']};
/** Outside A0 (spec §10): recorded `blocked_external` in every record, never derived from a case. */
export const EXTERNAL_GATES_A0={'G-ARM-HW':'the real arm runs this program','G-HIF-HW':'one real handoff measured against the interface'};
/** Where the recorder writes the artifacts the readback re-verifies (each suite gets LAB_A0_ARTIFACT_DIR = suites/<suite>/artifacts). */
export const ARTIFACTS_A0={nominal:'suites/ars-mujoco/artifacts/arm-task-nominal.json',standin:'suites/hif-standin/artifacts/handoff-standin-v1.json',
 jointScore:'suites/joint/artifacts/joint-handoff-score.json',jointReport:'suites/joint/artifacts/joint-run-report.json'};
const equalKeys=(a,b)=>JSON.stringify(Object.keys(a??{}).sort())===JSON.stringify(Object.keys(b).sort());
const DISPOSITION=['tested','not_run','failed','blocked_external','blocked'];
export function tableA0(){
 const used=new Set(Object.values(CASES_A0).flatMap(c=>c.suites??[]));
 return {documentType:'sim-extension-qualification',campaign:false,
  checkSuiteResult:(suite,bytes)=>suite.kind==='vitest'?checkR2bExecutedFiles(suite,bytes):suite.kind==='playwright'?checkPlaywrightResult(suite,bytes):[],cases:CASES_A0,gates:GATES_A0,suites:SUITES_A0.filter(s=>used.has(s.id)),inputs(m,read){const reasons=[];
  if(m.accepted!==false||m.acceptedBy!==null||m.acceptedAt!==null)reasons.push('RECORD_ACCEPTED');
  if(m.recordKind!=='release')reasons.push('RECORD_KIND_NOT_RELEASE');
  if(!equalKeys(m.cases,CASES_A0))reasons.push('CASE_TABLE_MISMATCH');
  if(!equalKeys(m.gates,GATES_A0))reasons.push('GATE_TABLE_MISMATCH');
  if(!equalKeys(m.externalGates,EXTERNAL_GATES_A0)||Object.values(m.externalGates??{}).some(g=>g.status!=='blocked_external'||g.accepted!==false))reasons.push('EXTERNAL_GATES_MISMATCH');
  const actual=m.suites??[];if(actual.length!==used.size||new Set(actual.map(s=>s.id)).size!==actual.length||actual.some(s=>!used.has(s.id)))reasons.push('SUITE_TABLE_MISMATCH');
  for(const su of actual){const required=SUITES_A0.find(s=>s.id===su.id);if(required?.kind==='playwright')reasons.push(...checkPlaywrightProcess(required,su,read));}
  if(!/^[a-f0-9]{40}$/.test(m.lab?.commit??''))reasons.push('LAB_COMMIT_REQUIRED');
  if(!equalKeys(m.artifactDispositions,CASES_A0)||Object.values(m.artifactDispositions??{}).some(x=>!DISPOSITION.includes(x?.status)||!Array.isArray(x?.issues)))reasons.push('ARTIFACT_DISPOSITION_SHAPE');
  return {input:{artifactDispositions:m.artifactDispositions},reasons};},adjust(q,input){
   for(const [id,c]of Object.entries(q.cases)){const d=input.artifactDispositions?.[id]??{status:'not_run',issues:['ARTIFACT_READBACK_PENDING']};
    if(d.status!=='tested'&&c.status!=='failed'||d.status==='failed'){c.status=d.status==='blocked'||d.status==='blocked_external'?'not_run':d.status;c.reason=(d.status==='blocked'||d.status==='blocked_external'?d.status+': ':'artifact '+d.status+': ')+d.issues.join('; ');}else if(c.status==='tested')c.evidence.push('artifact:'+id);
   }
   q.notRun=Object.entries(q.cases).filter(([,c])=>c.status!=='tested').map(([id,c])=>({id,reason:c.reason}));
   for(const g of Object.values(q.gates))g.status=g.cases.every(id=>q.cases[id].status==='tested')?'tested':g.cases.some(id=>q.cases[id].status==='failed')?'failed':'not_run';return q;
  }};
}
export const qualifyA0Structure=input=>qualify(input,tableA0());
export function checkA0Structure(m,read){try{return checkQualification(m,read,tableA0());}catch(e){return ['A0_STRUCTURE_INVALID:'+e.message];}}
/** What the MuJoCo suites (joint, ars-mujoco, ars-mujoco-grip, hif-standin, the arm journey) need on the host; without it they skip, so the recorder refuses before any suite starts. */
export const PREREQUISITES_A0=['.venv-mujoco/bin/python'];
/** The prerequisites missing under `root` (relative paths; [] = all present). */
export const missingA0Prerequisites=root=>PREREQUISITES_A0.filter(p=>!statSync(join(root,p),{throwIfNoEntry:false}));
/** Every file a suite names must exist (`repo:path`); all missing ones are named in one error, so the plan output lists what later tasks still add. */
export function validateA0Selectors(table,roots){
 const missing=[];
 for(const suite of table.suites){const paths=suite.files??[suite.command[0],...suite.command.filter(x=>x.endsWith('.spec.ts')).map(x=>x.startsWith('tests/')?x:'tests/e2e/'+x)];
  for(const p of paths)if(!statSync(join(roots[suite.repo],p),{throwIfNoEntry:false})?.isFile())missing.push(suite.repo+':'+p);}
 if(missing.length)throw Error('A0_SELECTOR_MISSING:'+[...new Set(missing)].join(','));
}
