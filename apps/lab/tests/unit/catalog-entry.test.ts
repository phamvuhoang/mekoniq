// SV0 B2, Review Focus 1: one place writes the samples catalog; a rebuilt sample keeps its position, a new one goes last.
import {describe,expect,test} from 'vitest';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {upsertCatalogEntry,writeCatalogEntries} from '../../scripts/catalog-entry.mjs';

const IDS=['hardware-candidate','stop-report','arm-task','arm-cell-report','arm-teach-replay','safety-trace'];
const e=(id:string,sha='0'.repeat(64))=>({id,kind:id.replace(/-/g,'_'),manifest:`samples/${id}/manifest.json`,sha256:sha,calibration:'not_calibrated',accepted:false});
const six=()=>IDS.map(id=>e(id));
const withTmp=async(fn:(dir:string)=>Promise<void>)=>{const d=mkdtempSync(join(tmpdir(),'catalog-'));try{await fn(d);}finally{rmSync(d,{recursive:true,force:true});}};
const sha=(s:string)=>createHash('sha256').update(s).digest('hex');

describe('catalog entries (SV0 B2)',()=>{
 test('upsert keeps the position of an existing entry',()=>{
  const out=upsertCatalogEntry(six(),e('arm-task','1'.repeat(64)));expect(out.map(x=>x.id)).toEqual(IDS);expect(out[2]!.sha256).toBe('1'.repeat(64));
 });
 test('upsert appends a new entry',()=>{expect(upsertCatalogEntry(six().slice(0,5),e('safety-trace')).map(x=>x.id)).toEqual(IDS);});
 test('Review Focus 1: the arm-teach-replay builder call on a six-entry catalog keeps safety-trace last',()=>withTmp(async d=>{
  const p=join(d,'catalog.json');writeFileSync(p,JSON.stringify(six(),null,2)+'\n');
  await writeCatalogEntries(p,[e('arm-teach-replay','2'.repeat(64))]);
  const out=JSON.parse(readFileSync(p,'utf8'));expect(out.map((x:{id:string})=>x.id)).toEqual(IDS);expect(out.at(-1).id).toBe('safety-trace');
 }));
 test('writeCatalogEntries replaces arm-cell-report in place; the five other entries keep their bytes',()=>withTmp(async d=>{
  const p=join(d,'catalog.json');writeFileSync(p,JSON.stringify(six(),null,2)+'\n');
  const before=JSON.parse(readFileSync(p,'utf8')),next=sha('new arm-cell manifest');
  await writeCatalogEntries(p,[e('arm-cell-report',next)]);
  const raw=readFileSync(p,'utf8'),after=JSON.parse(raw);
  expect(after.map((x:{id:string})=>x.id)).toEqual(IDS);expect(after[3].sha256).toBe(next);
  for(const i of [0,1,2,4,5])expect(JSON.stringify(after[i],null,2)).toBe(JSON.stringify(before[i],null,2));
  expect(raw.endsWith('}\n]\n')).toBe(true);
 }));
 test('writeCatalogEntries creates a missing catalog (and its folder) in the order of the entries given',()=>withTmp(async d=>{
  const p=join(d,'public/samples/catalog.json');await writeCatalogEntries(p,[e('hardware-candidate'),e('stop-report'),e('arm-task')]);
  expect(readFileSync(p,'utf8')).toBe(JSON.stringify([e('hardware-candidate'),e('stop-report'),e('arm-task')],null,2)+'\n');
 }));
});
