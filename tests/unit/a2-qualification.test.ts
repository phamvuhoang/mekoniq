import {expect,test} from 'vitest';
import {resolve} from 'node:path';
// @ts-expect-error script module
import {SUITES_A2,CASES_A2,GATES_A2,qualifyA2Structure,checkA2Selectors} from '../../scripts/sim-extension-a2.mjs';
// @ts-expect-error script module
import {stageSuites} from '../../scripts/track-record.mjs';

const ids=(SUITES_A2 as {id:string}[]).map(s=>s.id);
const suites=ids.map(id=>({id,exitCode:0,result:{summary:{passed:1,failed:0,skipped:0}}}));
const q=(jointGate?:string,rows=suites)=>qualifyA2Structure({suites:rows,jointGate});
const listing={sentinels:[]};

test('all twelve cases have a gate and every fixed suite has runnable selectors',()=>{
 expect(Object.keys(CASES_A2).sort()).toEqual(['CLD14','TCH01','TCH02','TCH03','TCH04','TCH05','TCH06','TCH07','TCH08','WEB23','WEB24','WEB25']);
 expect(Object.values(GATES_A2).flat().sort()).toEqual(Object.keys(CASES_A2).sort());
 expect(Object.keys(GATES_A2)).toEqual(['G-TCH1','G-WEB7','G-CLOUD7']);
 expect(()=>checkA2Selectors({source:resolve('.'),lab:resolve('apps/lab')})).not.toThrow();
 expect(()=>checkA2Selectors({source:resolve('absent-a2-source'),lab:resolve('apps/lab')})).toThrow(/A2_SELECTOR_MISSING:source:tests\/unit\/mock-arm-jog/);
});
test('tested software gates remain unsigned and CLD14 stays unmeasured',()=>{
 const out=q('tested');
 expect(out.gates['G-TCH1']).toMatchObject({status:'tested',accepted:false});
 expect(out.gates['G-WEB7']).toMatchObject({status:'tested',accepted:false});
 expect(out.gates['G-CLOUD7']).toMatchObject({status:'not_run',accepted:false});
 expect(out.cases.CLD14.reason).toMatch(/^deploy_order_pending:/);
});
test.each([['failed','failed'],['not_run','not_run'],[undefined,'not_run']])('TCH08 requires the same record joint gate %s', (joint,status)=>{
 expect(q(joint).cases.TCH08.status).toBe(status);
 expect(q(joint).gates['G-TCH1'].status).toBe(status);
});
test('skipped web units with passing browser suites leave WEB24 unmeasured',()=>{
 const rows=suites.map(s=>s.id==='web-unit-a2'?{...s,result:{summary:{passed:1,failed:0,skipped:1}}}:s);
 expect(q('tested',rows).gates['G-WEB7'].status).toBe('not_run');
});
test('stage selection refuses unknown, duplicate or missing suites and adds all four joint suites',()=>{
 const rows=stageSuites('a2',ids,'arm',listing) as {id:string}[];
 expect(rows.slice(0,7).map(s=>s.id)).toEqual(ids);
 expect(rows.slice(7).map(s=>s.id).sort()).toEqual(['cell-contracts','cell-runtime','hif-unit','joint']);
 expect(()=>stageSuites('a2',ids.slice(1),'arm',listing)).toThrow(/INCOMPLETE/);
 expect(()=>stageSuites('a2',[...ids,ids[0]],'arm',listing)).toThrow(/DUPLICATE/);
 expect(()=>stageSuites('a2',['invented'],'arm',listing)).toThrow(/UNKNOWN_SUITE/);
 expect(()=>stageSuites('a2',ids,'serve',listing)).toThrow(/ARM_TRACK/);
});

test('the A2 reader rejects a green summary attached to another Vitest selection',async()=>{
 const {mkdtempSync,mkdirSync,writeFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 // @ts-expect-error script module
 const {checkA2Runs}=await import('../../scripts/sim-extension-a2.mjs');
 const dir=mkdtempSync(join(tmpdir(),'a2-reader-')),prefix='suites/tch-gateway';
 try{
  mkdirSync(join(dir,prefix),{recursive:true});
  writeFileSync(join(dir,prefix,'result.json'),JSON.stringify({testResults:[{name:'tests/integration/unrelated.test.ts',status:'passed',assertionResults:[{status:'passed'}]}]}));
  writeFileSync(join(dir,prefix,'process.json'),'{}');
  const s=SUITES_A2[1],row={id:s.id,repo:s.repo,kind:s.kind,exitCode:0,process:prefix+'/process.json',result:{file:prefix+'/result.json'}};
  expect(checkA2Runs(dir,[row],[s])).toEqual(expect.arrayContaining(['SUITE_FILE_MISSING:tch-gateway:tests/integration/arm-teach-gateway.test.ts','A2_SUITE_PROCESS:tch-gateway']));
  expect(checkA2Runs(dir,[row,row],[s])).toContain('A2_SUITE_IDENTITY:tch-gateway');
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('the WEB23 readback requires retained teaching, execution and measured jog receipts',async()=>{
 // @ts-expect-error script module
 const {checkA2Journey}=await import('../../scripts/sim-extension-a2.mjs');
 expect(await checkA2Journey('missing-a2-record')).toEqual(expect.arrayContaining(['A2_WEB23_UNREADABLE']));
});

test('resealing changed waypoints cannot bind a different program to the completed job',async()=>{
 const {readFileSync}=await import('node:fs');
 const {armProgramHash,armTaskProgramSet}=await import('../../packages/lab-runtime/src/v2/armtask/plant');
 const {readArmCellFixture}=await import('../../packages/lab-runtime/src/v2/armtask/fixture');
 const {loadOracleProfile}=await import('../../packages/lab-runtime/src/v2/algorithm/checker');
 const {toArmProgramSet,sealProgramSet}=await import('../../packages/lab-runtime/src/v2/armtask/taught');
 // @ts-expect-error script module
 const {matchesA2Job}=await import('../../scripts/sim-extension-a2.mjs');
 const saved=JSON.parse(readFileSync('apps/lab/public/samples/arm-teach-replay/program-set.json','utf8'));
 const program=Object.keys(saved.programs)[0]!;
 const base=armTaskProgramSet(readArmCellFixture(resolve('robotics/simulation-mujoco')),loadOracleProfile().profile.mujocoArm!);
 const job={program,programHash:armProgramHash(toArmProgramSet(saved,base),program)};
 expect(await matchesA2Job(saved,job)).toBe(true);
 const {digest,...draft}=saved;
 const first=draft.programs[program].steps[0].waypoint;
 draft.waypoints[first].q[0]+=0.0001;
 const changed=sealProgramSet(draft);
 expect(changed.digest).not.toBe(digest);
 expect(await matchesA2Job(changed,job)).toBe(false);
});
