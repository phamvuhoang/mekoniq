// S-SCAN Task 21 (plan 04): the case table. Fourteen cases, four gates and G-SITE1; every file a suite names exists; with every suite green G-SCAN1, G-SCAN2 and
// G-WEB11 are tested, G-SCAN-REAL not_run and G-SITE1 blocked_external, nothing accepted; a suite that skipped (no venv) keeps its gates from being tested.
import {expect,test} from 'vitest';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
// @ts-expect-error plain ESM script
import {CASES_SCAN,EXTERNAL_GATES_SCAN,GATES_SCAN,SUITES_SCAN,qualifyScanStructure,tableScan} from '../../scripts/sim-extension-scan.mjs';

type Suite={id:string;repo:'source'|'lab';kind:string;files?:string[];cwd?:string;python?:string;command?:string[]};type Case={suites?:string[];notRun?:string};
const root=fileURLToPath(new URL('../../',import.meta.url)),base=(s:Suite)=>join(root,s.repo==='lab'?'apps/lab':'',s.cwd??'');
const run=(over:Record<string,{exitCode?:number;skipped?:number;failed?:number}> ={})=>(SUITES_SCAN as Suite[]).map(s=>{const o=over[s.id]??{};
 return {id:s.id,kind:s.kind,exitCode:o.exitCode??0,result:{summary:{passed:3,failed:o.failed??0,skipped:o.skipped??0,total:3+(o.skipped??0)+(o.failed??0)}}};});
const statuses=(q:{gates:Record<string,{status:string}>})=>Object.fromEntries(Object.entries(q.gates).map(([g,x])=>[g,x.status]));

test('every file of every suite exists, every suite a case names is in SUITES_SCAN',()=>{
 for(const s of SUITES_SCAN as Suite[]){
  for(const f of s.files??[])expect(existsSync(join(base(s),f)),`${s.id}:${f}`).toBe(true);
  for(const a of s.command??[])if(a.endsWith('.spec.ts'))expect(existsSync(join(base(s),a.startsWith('tests/')?a:'tests/e2e/'+a)),`${s.id}:${a}`).toBe(true);
 }
 const ids=new Set((SUITES_SCAN as Suite[]).map(s=>s.id));
 for(const [id,c] of Object.entries(CASES_SCAN as Record<string,Case>))for(const s of c.suites??[])expect(ids.has(s),`${id}:${s}`).toBe(true);
});
test('fourteen cases, four gates exactly as the plan, G-SITE1 outside',()=>{
 expect(Object.keys(CASES_SCAN)).toEqual(['SCN01','SCN02','SCN03','SCN04','SCN05','SCN06','SCN07','SCN08','SCN09','SCN10','WEB35','WEB36','WEB37','SCN11']);
 expect(GATES_SCAN).toEqual({'G-SCAN1':['SCN01','SCN02','SCN03','SCN04','SCN05'],'G-SCAN2':['SCN06','SCN07','SCN08','SCN09','SCN10'],'G-WEB11':['WEB35','WEB36','WEB37'],'G-SCAN-REAL':['SCN11']});
 expect(Object.values(GATES_SCAN as Record<string,string[]>).flat().sort()).toEqual(Object.keys(CASES_SCAN).sort());
 expect(Object.keys(EXTERNAL_GATES_SCAN)).toEqual(['G-SITE1']);expect((CASES_SCAN as Record<string,Case>).SCN11!.notRun).toMatch(/synthetic capture never counts/);
});
test('all suites green: three gates tested, G-SCAN-REAL not_run, G-SITE1 blocked_external, nothing accepted',()=>{
 const q=qualifyScanStructure({suites:run(),lab:true,sourceCommit:'a'.repeat(40)});
 expect(statuses(q)).toEqual({'G-SCAN1':'tested','G-SCAN2':'tested','G-WEB11':'tested','G-SCAN-REAL':'not_run','G-SITE1':'blocked_external'});
 expect(Object.values(q.gates as Record<string,{accepted:boolean}>).every(g=>g.accepted===false)).toBe(true);
 expect(q.cases.SCN11.status).toBe('not_run');expect(tableScan().documentType).toBe('sim-extension-qualification');
});
test.each(['scn-chain','scn-py'])('%s skipped (no venv): G-SCAN1 and G-SCAN2 are not tested',id=>{
 const q=qualifyScanStructure({suites:run({[id]:{skipped:2}}),lab:true,sourceCommit:'a'.repeat(40)});
 expect(q.gates['G-SCAN1'].status).not.toBe('tested');expect(q.gates['G-SCAN2'].status).not.toBe('tested');expect(q.gates['G-WEB11'].status).toBe('tested');
});
test('a red suite fails its gates; a missing suite leaves them not_run',()=>{
 const red=qualifyScanStructure({suites:run({'e2e-a11y':{exitCode:1,failed:1}}),lab:true,sourceCommit:'a'.repeat(40)});expect(red.gates['G-WEB11'].status).toBe('failed');
 const none=qualifyScanStructure({suites:run().filter(s=>s.id!=='scn-venue'),lab:true,sourceCommit:'a'.repeat(40)});
 expect([none.gates['G-SCAN1'].status,none.gates['G-SCAN2'].status]).toEqual(['not_run','not_run']);
});
