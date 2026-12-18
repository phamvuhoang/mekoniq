// SVT14 (digest part), SVT15: the per-case definition digest against the R3 reference, and the runner column.
import {describe,expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {CATALOGS,caseDefinitionDigest,runnerOf} from '../../src/safety-trace/scenario';
import {hashJson} from '../../src/twin/hash';

const root=`${__dirname}/../../../..`;
const read=(p:string)=>JSON.parse(readFileSync(`${root}/${p}`,'utf8'));
const camp=(c:'stop-v1'|'fault-v1')=>read(CATALOGS[c].path);
const all=(c:any)=>Object.fromEntries(c.cases.map((k:{id:string})=>[k.id,caseDefinitionDigest(c,k.id)]));
const changed=(a:Record<string,string>,b:Record<string,string>)=>Object.keys(a).filter(k=>a[k]!==b[k]);

describe('SVT14 case definition digest (SV-19)',()=>{
 test('SVT14 the 39 digests equal the R3 reference trace_table_v3.py on main 9023ef8b',()=>{
  const ref=JSON.parse(readFileSync(`${__dirname}/../fixtures/safety-trace/reference-digests.json`,'utf8')).digests as [string,string,string][];
  const got=(['stop-v1','fault-v1'] as const).flatMap(c=>{const k=camp(c);return k.cases.map((x:{id:string})=>[c,x.id,caseDefinitionDigest(k,x.id)]);});
  expect(got).toEqual(ref);expect(got.length).toBe(39);
 });
 test('SVT14 a changed note changes no digest',()=>{const c=camp('stop-v1');expect(changed(all(c),all({...c,note:'x'}))).toEqual([]);});
 test('SVT14 a changed seed of s1-normal changes only s1-normal',()=>{
  const c=camp('stop-v1'),d=structuredClone(c);d.cases.find((k:any)=>k.id==='s1-normal').seed=8;expect(changed(all(c),all(d))).toEqual(['s1-normal']);});
 test('SVT14 a changed s5-emergency-coast-r1 changes r1, r2 and r3 (repeatOf)',()=>{
  const c=camp('stop-v1'),d=structuredClone(c);d.cases.find((k:any)=>k.id==='s5-emergency-coast-r1').seed=8;
  expect(changed(all(c),all(d))).toEqual(['s5-emergency-coast-r1','s5-emergency-coast-r2','s5-emergency-coast-r3']);});
 test('SVT14 a changed shared field (maxTicks) changes every digest of the catalog',()=>{
  for(const k of ['stop-v1','fault-v1'] as const){const c=camp(k);expect(changed(all(c),all({...c,maxTicks:c.maxTicks+1})).length).toBe(c.cases.length);}});
 test('SVT14 hashJson is RFC 8785 on the 16 real a0-02 stop reports: each recomputed digest equals report.digest',()=>{
  const s=read('docs/implementation/evidence/arm-track/a0-candidate-02-9fba2c53-lab-9152866-2026-12-13/records/stop-v1-summary.json');
  expect(s.reports.length).toBe(16);
  for(const {report:{digest,...rest}} of s.reports)expect(hashJson(rest)).toBe(digest);
 });
});
describe('SVT15 runner column (§5.7)',()=>{
 test('SVT15 a catalog without a runner in the closed table is no_runner + CATALOG_RUNNER_MISSING',()=>expect(runnerOf('tending-fault-v1')).toEqual({runnable:'no_runner',code:'CATALOG_RUNNER_MISSING'}));
 test('SVT15 stop-v1 and fault-v1 have a runner in source',()=>{expect(runnerOf('stop-v1')).toEqual({runnable:'runner_in_source'});expect(runnerOf('fault-v1')).toEqual({runnable:'runner_in_source'});});
});
