// A1 Task 11: the A1 qualification table (spec 04 §5), the stage's suite selection of the track recorder and the pytest invocation of the suite runner. Nothing here records or accepts.
import {expect,test} from 'vitest';
import {resolve} from 'node:path';
// @ts-expect-error plain ESM script
import {SUITES_A1,CASES_A1,GATES_A1,qualifyA1Structure,validateA1Selectors,tableA1} from '../../scripts/sim-extension-a1.mjs';
// @ts-expect-error plain ESM script
import {stageSuites} from '../../scripts/track-record.mjs';
// @ts-expect-error plain ESM script
import {suiteInvocation} from '../../scripts/record-sim-extension-a0.mjs';
// @ts-expect-error plain ESM script
import {CASES_A0,GATES_A0} from '../../scripts/sim-extension-a0.mjs';

type Suite={id:string;kind:string;repo:string;files?:string[];command?:string[];python?:string;cwd?:string};type Input={suites:Record<string,unknown>[]}&Record<string,unknown>;
const allGreen:Input={suites:(SUITES_A1 as Suite[]).map(s=>({id:s.id,kind:s.kind,exitCode:0,result:{summary:{passed:3,failed:0,skipped:0,total:3}}})),lab:true,sourceCommit:'a'.repeat(40),
 artifactDispositions:Object.fromEntries(['KIN01','KIN02','FEA03','FEA04'].map(id=>[id,{status:'tested',issues:[]}]))};
const withSuite=(i:Input,id:string,over:object):Input=>({...i,suites:i.suites.map(s=>s.id===id?{...s,...over}:s)});
const statuses=(q:{gates:Record<string,{status:string}>})=>Object.fromEntries(Object.entries(q.gates).map(([g,x])=>[g,x.status]));
const STAGE=['kin-unit','kin-oracle','kin-py','fea-unit','fea-gateway','web-unit-a1','e2e-arm-cell-journey','e2e-arm-cell-i18n','e2e-arm-cell-sample'];
const listing={sentinels:[{id:'s1',track:'arm',artifact:'suites/ars-mujoco/artifacts/a.json'},{id:'s2',track:'serve',artifact:'suites/ars-gateway/artifacts/b.json'},{id:'s3',track:'joint',artifact:'suites/joint/artifacts/c.json'}]};

test('every case of spec §5 has a row and every gate its cases',()=>{
 expect(Object.keys(CASES_A1).sort()).toEqual(['CLD12','CLD13','FEA01','FEA02','FEA03','FEA04','FEA05','KIN01','KIN02','KIN03','KIN04','WEB20','WEB21','WEB22']);
 expect(Object.keys(GATES_A1)).toEqual(['G-KIN1','G-FEA1','G-WEB6','G-CLOUD6']);expect(Object.values(GATES_A1).flat().sort()).toEqual(Object.keys(CASES_A1).sort());
 expect((SUITES_A1 as Suite[]).map(s=>s.id)).toEqual(STAGE);
});
test('all suites green gives three tested gates and G-CLOUD6 not_run; nothing is accepted',()=>{
 const q=qualifyA1Structure(allGreen);expect(statuses(q)).toEqual({'G-KIN1':'tested','G-FEA1':'tested','G-WEB6':'tested','G-CLOUD6':'not_run'});
 for(const g of Object.values(q.gates as Record<string,{accepted:boolean}>))expect(g.accepted).toBe(false);
 expect(q.cases.CLD12.reason).toMatch(/^push_order_pending: /);expect(q.cases.CLD13.reason).toMatch(/^deploy_order_pending: /);
});
test('a skipped oracle suite is not_run, never tested',()=>{expect(qualifyA1Structure(withSuite(allGreen,'kin-oracle',{result:{summary:{passed:3,failed:0,skipped:3,total:6}}})).gates['G-KIN1'].status).toBe('not_run');});
test('a failed web suite fails G-WEB6 and FEA05 only',()=>{const q=qualifyA1Structure(withSuite(allGreen,'e2e-arm-cell-sample',{exitCode:1}));
 expect(statuses(q)).toEqual({'G-KIN1':'tested','G-FEA1':'failed','G-WEB6':'failed','G-CLOUD6':'not_run'});expect(q.cases.FEA04.status).toBe('tested');});
test('every suite selector names a file or directory of this tree',()=>{expect(()=>validateA1Selectors(tableA1(),{source:resolve('.'),lab:resolve('apps/lab')})).not.toThrow();});
test('the browser journey runs on the alternate ports through the MuJoCo launcher',()=>{
 const j=(SUITES_A1 as Suite[]).find(s=>s.id==='e2e-arm-cell-journey')!;expect(j.command).toEqual(expect.arrayContaining(['--provider','mujoco','--ui-port','42455','--runtime-port','42456','mujoco-arm-cell-journey.spec.ts']));
});
test('the track recorder knows stage a1: its nine suites, the four of G-JOINT1 and the suites of the compared sentinel rows',()=>{
 const ids=(stageSuites('a1',STAGE,'arm',listing) as Suite[]).map(s=>s.id);
 const joint=[...new Set((GATES_A0['G-JOINT1'] as string[]).flatMap(id=>CASES_A0[id].suites as string[]))];
 expect(ids.slice(0,9)).toEqual(STAGE);expect(ids.slice(9).sort()).toEqual([...new Set([...joint,'ars-gateway'])].sort()); // the arm row is the stage's own track: not compared
 expect(()=>stageSuites('a1',['no-such-suite'],'arm',listing)).toThrow('UNKNOWN_SUITE:no-such-suite');
 expect(()=>stageSuites('a1',['ars-unit'],'arm',listing)).toThrow('UNKNOWN_SUITE:ars-unit'); // an A0 suite is not a stage suite of a1
 expect(()=>stageSuites('a9',STAGE,'arm',listing)).toThrow('UNKNOWN_STAGE:a9');
 expect((stageSuites('a0',['ars-unit'],'arm',listing) as Suite[]).map(s=>s.id)[0]).toBe('ars-unit');
});
test('a pytest suite runs its pinned interpreter in its own directory without bytecode or cache and writes JUnit XML',()=>{
 const s=(SUITES_A1 as Suite[]).find(x=>x.kind==='pytest')!,inv=suiteInvocation(s,{root:'/src',lab:'/lab',abs:'/out/suites/kin-py/result.xml'});
 expect(inv).toEqual({executable:'/src/.venv-armkin/bin/python',args:['-B','-m','pytest','tests','-q','-p','no:cacheprovider','--junitxml=/out/suites/kin-py/result.xml'],cwd:'/src/robotics/arm-analysis'});
});
test('without the A1 evidence read back, KIN01, KIN02, FEA03 and FEA04 are not_run, never tested',()=>{
 const q=qualifyA1Structure({...allGreen,artifactDispositions:undefined});for(const id of ['KIN01','KIN02','FEA03','FEA04'])expect(q.cases[id].status).toBe('not_run');
 expect(statuses(q)).toEqual({'G-KIN1':'not_run','G-FEA1':'not_run','G-WEB6':'tested','G-CLOUD6':'not_run'});
});
