// S-SCAN case table (plan 04 Task 21, spec §9): fourteen cases and four gates of the venue capture intake, each case naming the suites that must be green. Same
// immutable qualification core as R4–R6 (`qualify`). What this table does NOT do: it does not record anything (L17, D4: no Serve track record yet), and a synthetic
// capture never closes SCN11 / G-SCAN-REAL. G-SITE1 stays blocked_external in every result. Nothing here is `accepted`.
import {qualify,checkQualification} from './irsim-qualification.mjs';
import {checkPlaywrightResult,checkPlaywrightProcess} from './r4-playwright.mjs';
import {checkR2bExecutedFiles} from './sim-extension-r2b.mjs';
const V=(id,files,repo='source')=>({id,repo,kind:'vitest',files});
const P=(id,spec)=>({id,repo:'lab',kind:'playwright',command:['node_modules/@playwright/test/cli.js','test','tests/e2e/'+spec,'--reporter=json']});
export const SUITES_SCAN=[
 V('scn-unit',['tests/unit/venue-capture-contracts.test.ts','tests/unit/venue-capture-intake.test.ts','tests/unit/venue-capture-fit.test.ts','tests/unit/venue-capture-revision.test.ts','tests/unit/venue-capture-report.test.ts']),
 {id:'scn-py',repo:'source',kind:'pytest',python:'.venv-spatial/bin/python',cwd:'robotics/venue-import',files:['tests']},
 V('scn-venue',['tests/unit/venue-contracts.test.ts','tests/unit/venue-clearance.test.ts','tests/unit/venue-report.test.ts','tests/unit/venue-legacy-bytes.test.ts','tests/integration/venue-gateway.test.ts']),
 V('scn-chain',['tests/integration/venue-capture.test.ts']),
 V('web-unit',['tests/unit/venue-capture.test.ts','tests/unit/venue-editor.test.ts','tests/unit/samples.test.ts'],'lab'),
 P('e2e-marking','venue-capture-marking.spec.ts'),P('e2e-a11y','venue-capture-a11y.spec.ts'),P('e2e-sample','venue-capture-sample-offline.spec.ts'),
];
export const CASES_SCAN={
 SCN01:{suites:['scn-unit','scn-py','scn-chain']},SCN02:{suites:['scn-py']},SCN03:{suites:['scn-unit','scn-chain']},SCN04:{suites:['scn-unit','scn-chain']},SCN05:{suites:['scn-unit','scn-venue']},
 SCN06:{suites:['scn-py','scn-chain']},SCN07:{suites:['scn-venue']},SCN08:{suites:['scn-venue','scn-chain']},SCN09:{suites:['scn-unit']},SCN10:{suites:['scn-unit','scn-chain']},
 WEB35:{suites:['web-unit','e2e-marking']},WEB36:{suites:['web-unit','e2e-a11y']},WEB37:{suites:['e2e-sample']},
 SCN11:{notRun:'a real room, scanned and taped by a person: the user does it; a synthetic capture never counts'},
};
export const GATES_SCAN={'G-SCAN1':['SCN01','SCN02','SCN03','SCN04','SCN05'],'G-SCAN2':['SCN06','SCN07','SCN08','SCN09','SCN10'],'G-WEB11':['WEB35','WEB36','WEB37'],'G-SCAN-REAL':['SCN11']};
/** Outside S-SCAN: blocked_external in every result, never derived from a case. */
export const EXTERNAL_GATES_SCAN={'G-SITE1':'the site survey of a real venue'};
const equalKeys=(a,b)=>JSON.stringify(Object.keys(a??{}).sort())===JSON.stringify(Object.keys(b).sort());
export function tableScan(){
 const used=new Set(Object.values(CASES_SCAN).flatMap(c=>c.suites??[]));
 return {documentType:'sim-extension-qualification',campaign:false,
  checkSuiteResult:(suite,bytes)=>suite.kind==='vitest'?checkR2bExecutedFiles(suite,bytes):suite.kind==='playwright'?checkPlaywrightResult(suite,bytes):[],cases:CASES_SCAN,gates:GATES_SCAN,suites:SUITES_SCAN.filter(s=>used.has(s.id)),inputs(m,read){const reasons=[];
  if(m.accepted!==false||m.acceptedBy!==null||m.acceptedAt!==null)reasons.push('RECORD_ACCEPTED');
  if(!equalKeys(m.cases,CASES_SCAN))reasons.push('CASE_TABLE_MISMATCH');
  if(!equalKeys(m.gates,{...GATES_SCAN,...EXTERNAL_GATES_SCAN}))reasons.push('GATE_TABLE_MISMATCH');
  const actual=m.suites??[];if(actual.length!==used.size||new Set(actual.map(s=>s.id)).size!==actual.length||actual.some(s=>!used.has(s.id)))reasons.push('SUITE_TABLE_MISMATCH');
  for(const su of actual){const required=SUITES_SCAN.find(s=>s.id===su.id);if(required?.kind==='playwright')reasons.push(...checkPlaywrightProcess(required,su,read));}
  if(!/^[a-f0-9]{40}$/.test(m.lab?.commit??''))reasons.push('LAB_COMMIT_REQUIRED');
  return {input:{},reasons};},adjust(q){
   for(const g of Object.values(q.gates))g.status=g.cases.every(id=>q.cases[id].status==='tested')?'tested':g.cases.some(id=>q.cases[id].status==='failed')?'failed':'not_run';
   for(const [g,reason] of Object.entries(EXTERNAL_GATES_SCAN))q.gates[g]={status:'blocked_external',accepted:false,cases:[],reason};
   return q;
  }};
}
export const qualifyScanStructure=input=>qualify(input,tableScan());
export function checkScanStructure(m,read){try{return checkQualification(m,read,tableScan());}catch(e){return ['SCAN_STRUCTURE_INVALID:'+e.message];}}
