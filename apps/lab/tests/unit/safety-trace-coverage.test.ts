// Plan 03 Task 10: every SV0 rule maps to tests, and every mapped test ID names at least one test. A test name starts with its ID.
import {describe,expect,test} from 'vitest';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';

const LAB=join(__dirname,'../..');
/** Rule → test IDs (plan 03 Task 10). SV-28 is the human review before merge (Task 12 Step 7): no automatic test can stand in for it. */
const MAP:Record<string,string[]>={
 'SV-01':['SVT02'],'SV-02':['SVT03'],'SV-03':['SVT03'],'SV-04':['SVT04'],'SV-05':['SVT05'],'SV-06':['SVT06'],'SV-07':['SVT01','SVT12','SVT13'],
 'SV-08':['SVT11'],'SV-09':['SVT11'],'SV-10':['SVT10','WEB43'],'SV-11':['SVT10','WEB43'],'SV-12':['WEB43','catalog-entry'],'SV-13':['WEB43'],'SV-14':['WEB43'],'SV-15':['WEB43'],
 'SV-16':['SVT16','SVT07'],'SV-17':['SVT05'],'SV-18':['SVT17'],'SV-19':['SVT14'],'SV-20':['SVT13'],'SV-21':['SVT14'],'SV-22':['SVT07','SVT17'],'SV-23':['SVT10','WEB43'],
 'SV-24':['SVT13'],'SV-25':['SVT16','SVT07'],'SV-26':['SVT16','SVT07'],'SV-27':['SVT16','SVT07'],'SV-28':[],
 '§5.6':['SVT04','SVT08','SVT09'],'§5.7':['SVT15'],'P6':['catalog-entry'],
};
const files=[...readdirSync(join(LAB,'tests/unit')).filter(f=>/^safety-trace-.*\.test\.ts$/.test(f)).map(f=>join(LAB,'tests/unit',f)),join(LAB,'tests/e2e/safety-trace-offline.spec.ts')];
const names=files.flatMap(f=>[...readFileSync(f,'utf8').matchAll(/\btest\(\s*[`'"]([^`'"]+)/g)].map(m=>m[1]!));
const fileTests=(f:string)=>[...readFileSync(join(LAB,'tests/unit',f),'utf8').matchAll(/\btest\(/g)].length;

describe('every safety trace rule has its tests',()=>{
 test('every rule SV-01 to SV-28 is in the map',()=>{
  expect(Array.from({length:28},(_,i)=>`SV-${String(i+1).padStart(2,'0')}`).filter(r=>!Object.hasOwn(MAP,r))).toEqual([]);
 });
 test('only SV-28 (human review) has no automatic test',()=>expect(Object.keys(MAP).filter(r=>!MAP[r]!.length)).toEqual(['SV-28']));
 for(const id of [...new Set(Object.values(MAP).flat())].sort())test(`test ID ${id} names at least one test`,()=>{
  if(id==='catalog-entry'){expect(fileTests('catalog-entry.test.ts')).toBeGreaterThan(0);expect(fileTests('build-samples-catalog.test.ts')).toBeGreaterThan(0);return;}
  expect(names.filter(n=>n.startsWith(`${id} `)||n.startsWith(`WEB43 ${id} `)).length,id).toBeGreaterThan(0);
 });
 test('the hardening variants H00–H14 and the strict JSON tests J01–J11 keep their IDs (review of 2026-12-18)',()=>{
  const src=files.map(f=>readFileSync(f,'utf8')).join('\n');// H01–H03 sit in a table that one test() runs, so the source is searched, not the names
  for(let i=0;i<=14;i++)expect(new RegExp(`['\\s]H${String(i).padStart(2,'0')} `).test(src),`H${i}`).toBe(true);
  for(let i=1;i<=11;i++)expect(names.filter(n=>n.startsWith(`SVT17 J${String(i).padStart(2,'0')} `)).length,`J${i}`).toBe(1);
 });
 test('the 92 reference variants keep their SVT and variant IDs in the test name',()=>{
  const src=readFileSync(join(LAB,'tests/unit/safety-trace-records.test.ts'),'utf8');
  expect(src).toContain('test(`${v.svt} ${v.id} ${v.desc}`');
 });
});
