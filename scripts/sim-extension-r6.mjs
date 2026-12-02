// R6 structural table (plan-r6 §3): 22 cases and the seven gates of R6 (Venue Readiness), each case naming the suites that must be green. Same immutable qualification core as R4/R5 (`qualify`).
// What this table does NOT do: it does not record anything. REG07 reads the R5 record of the same tuple (the full chain Lab regression → … → r5 runs before r6). CLD07–CLD09 need the CI image on
// native x86-64 (a push of the branch r6/cld-native at the source commit, never main) and CLD08 a Cloud Run deploy order: until those exist they stay `not_run` here. Nothing here is `accepted`.
// CLD06 (from R5) is not an R6 case: it is tracked in the R6 status beside G-CLOUD4 and never opens or closes it.
import {statSync} from 'node:fs';
import {join} from 'node:path';
import {qualify,checkQualification} from './irsim-qualification.mjs';
import {checkPlaywrightResult,checkPlaywrightProcess} from './r4-playwright.mjs';
import {checkR2bExecutedFiles} from './sim-extension-r2b.mjs';
const V=(id,files,repo='source')=>({id,repo,kind:'vitest',files});
// the journey needs the real runtime: one spec per launcher on alternate ports, so a developer's Lab on 4175/4176 is never touched
const E=(id,spec,provider,...extra)=>({id,repo:'lab',kind:'playwright',command:['scripts/test-irsim-e2e.mjs','--same-origin','--provider',provider,...extra,'--ui-port','42455','--runtime-port','42456',spec]});
const P=(id,spec)=>({id,repo:'lab',kind:'playwright',command:['node_modules/@playwright/test/cli.js','test','tests/e2e/'+spec,'--reporter=json']});
export const SUITES_R6=[
 V('ven-unit',['tests/unit/venue-contracts.test.ts','tests/unit/venue-legacy-bytes.test.ts','tests/unit/venue-projection.test.ts','tests/unit/venue-limits.test.ts']),
 // VEN04 and RDY03 on the real IR-SIM worker (.venv-irsim); the run writes venue-mission.json, fleet-comparison.json and readiness-report.json beside its result
 V('ven-irsim',['tests/integration/venue-irsim.test.ts']),
 V('clr-unit',['tests/unit/venue-clearance.test.ts']),
 V('rdy-unit',['tests/unit/venue-report.test.ts','tests/integration/venue-gateway.test.ts']),
 V('imp-source',['tests/unit/venue-trace.test.ts','tests/integration/venue-import.test.ts']),
 {id:'imp-py',repo:'source',kind:'pytest',python:'.venv-spatial/bin/python',cwd:'robotics/venue-import',files:['tests']},
 V('web-unit',['tests/unit/venue-editor.test.ts'],'lab'),
 E('e2e-journey','irsim-venue-journey.spec.ts','irsim'),
 P('e2e-print','venue-print.spec.ts'),P('e2e-a11y','venue-a11y.spec.ts'),P('e2e-sample','venue-sample-offline.spec.ts'),
];
const cases=(ids,suites,extra={})=>Object.fromEntries(ids.map(id=>[id,{suites,...extra}]));
export const CASES_R6={
 ...cases(['VEN01','VEN02','VEN03'],['ven-unit']),VEN04:{suites:['ven-irsim']},
 ...cases(['CLR01','CLR02','CLR03','CLR04'],['clr-unit']),
 RDY01:{suites:['rdy-unit','web-unit']},RDY02:{suites:['e2e-print']},RDY03:{suites:['ven-irsim','rdy-unit']},
 ...cases(['IMP01','IMP02','IMP03'],['imp-py','imp-source']),IMP04:{suites:['imp-source','web-unit','e2e-sample']},
 WEB14:{suites:['e2e-journey']},WEB15:{suites:['e2e-a11y']},WEB16:{suites:['e2e-sample']},
 REG07:{input:'r5Record'},
 CLD07:{notRun:'push_order_pending: the CI image on native x86-64 (.github/workflows/r6-cld-native.yml) runs on a push of the branch r6/cld-native at this source commit, after the record'},
 CLD08:{notRun:'deploy_order_pending: Cloud Run serves the venue routes only after the user orders the deploy (scripts/record-r6-cloud.mjs)'},
 CLD09:{notRun:'push_order_pending: the image file inventory and the IFC refusal come from the same native x86-64 workflow run'},
};
export const GATES_R6={
 'G-VEN1':['VEN01','VEN02','VEN03','VEN04'],'G-CLR1':['CLR01','CLR02','CLR03','CLR04'],'G-RDY1':['RDY01','RDY02','RDY03'],'G-IMP1':['IMP01','IMP02','IMP03','IMP04'],
 'G-WEB4':['WEB14','WEB15','WEB16'],'G-REG7':['REG07'],'G-CLOUD4':['CLD07','CLD08','CLD09'],
};
/** Outside R6 (spec §8): recorded `blocked_external` in every record, never derived from a case. */
export const EXTERNAL_GATES_R6={'G-SITE1':'a site survey of a real venue by a person, measured against the model, signed','G-HW-VEN':'the real robot driven through the real venue under supervision'};
/** R5 gates the user cut when closing R5 (2026-12-02, "R5 không có I/O ảo, CLD06 chuyển sang R6"): REG07 does not require them tested, only explained. */
export const R5_CUT=['G-VIO1','G-CLOUD3'];
/** Where the recorder writes the artifacts the readback re-verifies (beside each suite's result). */
export const ARTIFACTS_R6={venueMission:'suites/ven-irsim/artifacts/venue-mission.json',fleet:'suites/ven-irsim/artifacts/fleet-comparison.json',report:'suites/ven-irsim/artifacts/readiness-report.json',
 pdfs:['vi','ja','en'].map(l=>`suites/e2e-print/artifacts/venue-report-${l}.pdf`)};
const equalKeys=(a,b)=>JSON.stringify(Object.keys(a??{}).sort())===JSON.stringify(Object.keys(b).sort());
const DISPOSITION=['tested','not_run','failed','blocked_external','blocked'];
export function tableR6(){
 const used=new Set(Object.values(CASES_R6).flatMap(c=>c.suites??[]));
 return {documentType:'sim-extension-qualification',campaign:false,
  checkSuiteResult:(suite,bytes)=>suite.kind==='vitest'?checkR2bExecutedFiles(suite,bytes):suite.kind==='playwright'?checkPlaywrightResult(suite,bytes):[],cases:CASES_R6,gates:GATES_R6,suites:SUITES_R6.filter(s=>used.has(s.id)),inputs(m,read){const reasons=[];
  if(m.accepted!==false||m.acceptedBy!==null||m.acceptedAt!==null)reasons.push('RECORD_ACCEPTED');
  if(!equalKeys(m.cases,CASES_R6))reasons.push('CASE_TABLE_MISMATCH');
  if(!equalKeys(m.gates,GATES_R6))reasons.push('GATE_TABLE_MISMATCH');
  if(!equalKeys(m.externalGates,EXTERNAL_GATES_R6)||Object.values(m.externalGates??{}).some(g=>g.status!=='blocked_external'||g.accepted!==false))reasons.push('EXTERNAL_GATES_MISMATCH');
  const actual=m.suites??[];if(actual.length!==used.size||new Set(actual.map(s=>s.id)).size!==actual.length||actual.some(s=>!used.has(s.id)))reasons.push('SUITE_TABLE_MISMATCH');
  for(const su of actual){const required=SUITES_R6.find(s=>s.id===su.id);if(required?.kind==='playwright')reasons.push(...checkPlaywrightProcess(required,su,read));}
  if(!/^[a-f0-9]{40}$/.test(m.lab?.commit??''))reasons.push('LAB_COMMIT_REQUIRED');
  if(!equalKeys(m.artifactDispositions,CASES_R6)||Object.values(m.artifactDispositions??{}).some(x=>!DISPOSITION.includes(x?.status)||!Array.isArray(x?.issues)))reasons.push('ARTIFACT_DISPOSITION_SHAPE');
  return {input:{artifactDispositions:m.artifactDispositions},reasons};},adjust(q,input){
   for(const [id,c]of Object.entries(q.cases)){const d=input.artifactDispositions?.[id]??{status:'not_run',issues:['ARTIFACT_READBACK_PENDING']};
    if(d.status!=='tested'&&c.status!=='failed'||d.status==='failed'){c.status=d.status==='blocked'||d.status==='blocked_external'?'not_run':d.status;c.reason=(d.status==='blocked'||d.status==='blocked_external'?d.status+': ':'artifact '+d.status+': ')+d.issues.join('; ');}else if(c.status==='tested')c.evidence.push('artifact:'+id);
   }
   q.notRun=Object.entries(q.cases).filter(([,c])=>c.status!=='tested').map(([id,c])=>({id,reason:c.reason}));
   for(const g of Object.values(q.gates))g.status=g.cases.every(id=>q.cases[id].status==='tested')?'tested':g.cases.some(id=>q.cases[id].status==='failed')?'failed':'not_run';return q;
  }};
}
export const qualifyR6Structure=input=>qualify(input,tableR6());
export function checkR6Structure(m,read){try{return checkQualification(m,read,tableR6());}catch(e){return ['R6_STRUCTURE_INVALID:'+e.message];}}
export function validateR6Selectors(table,roots){
 for(const suite of table.suites)for(const file of suite.files??[])if(!statSync(join(roots[suite.repo],suite.cwd??'',file),{throwIfNoEntry:false}))throw Error('R6_SELECTOR_MISSING:'+suite.id+':'+file);
 for(const suite of table.suites)if(suite.command){for(const a of [suite.command[0],...suite.command.filter(x=>x.endsWith('.spec.ts')).map(x=>x.startsWith('tests/')?x:'tests/e2e/'+x)])if(!statSync(join(roots[suite.repo],a),{throwIfNoEntry:false})?.isFile())throw Error('R6_SELECTOR_MISSING:'+suite.id+':'+a);}
 for(const suite of table.suites)if(suite.python&&!statSync(join(roots.source,suite.python),{throwIfNoEntry:false}))throw Error('R6_PREREQUISITE_MISSING:'+suite.id+':'+suite.python);
}
