// A1 structural table (spec 04 §5, plan 02 Task 11): 14 cases and the four gates of A1 (kinematic oracle, cell feasibility, the Arm cell page, cloud), each case naming the suites
// that must be green. Same qualification core as A0 (`qualify`). This table records nothing: a stage-a1 track record (scripts/track-record.mjs --stage a1) runs these suites with the
// four of G-JOINT1 and the compared sentinel rows; the policy thresholds stay assumed until the user fixes them. CLD12/CLD13 need a push and a deploy order. Nothing here is `accepted`.
import {statSync} from 'node:fs';
import {join} from 'node:path';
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
 V('fea-unit',['tests/unit/arm-cell-layout.test.ts','tests/unit/arm-cell-feasibility.test.ts','tests/unit/arm-cell-report.test.ts','tests/unit/lab-arm-cli.test.ts']),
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
export function tableA1(){
 const used=new Set(Object.values(CASES_A1).flatMap(c=>c.suites??[]));
 return {documentType:'sim-extension-qualification',campaign:false,
  checkSuiteResult:(suite,bytes)=>suite.kind==='vitest'?checkR2bExecutedFiles(suite,bytes):suite.kind==='playwright'?checkPlaywrightResult(suite,bytes):[],cases:CASES_A1,gates:GATES_A1,suites:SUITES_A1.filter(s=>used.has(s.id)),
  // a failed case fails its gate (the core only knows tested/not_run for gates)
  adjust(q){for(const g of Object.values(q.gates))if(g.cases.some(id=>q.cases[id].status==='failed'))g.status='failed';return q;}};
}
export const qualifyA1Structure=input=>qualify(input,tableA1());
export function checkA1Structure(m,read){try{return checkQualification(m,read,tableA1());}catch(e){return ['A1_STRUCTURE_INVALID:'+e.message];}}
/** Every file a suite names must exist (`repo:path`; a pytest suite names paths under its cwd, a directory counts); all missing ones in one error. */
export function validateA1Selectors(table,roots){
 const missing=[];
 for(const suite of table.suites){
  const base=join(roots[suite.repo],suite.cwd??''),paths=suite.files??[suite.command[0],...suite.command.filter(x=>x.endsWith('.spec.ts')).map(x=>x.startsWith('tests/')?x:'tests/e2e/'+x)];
  for(const p of paths){const st=statSync(join(base,p),{throwIfNoEntry:false});if(!(suite.kind==='pytest'?st:st?.isFile()))missing.push(suite.repo+':'+join(suite.cwd??'',p));}
 }
 if(missing.length)throw Error('A1_SELECTOR_MISSING:'+[...new Set(missing)].join(','));
}
