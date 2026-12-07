import {test,expect} from 'vitest';
import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {importBenchRecord} from '../../src/reports/bench-record';

const root=fileURLToPath(new URL('../fixtures/bench-record-sim/',import.meta.url));
async function files(dir=''):Promise<{path:string;bytes:Uint8Array}[]>{
 const result=[];
 for(const e of await readdir(join(root,dir),{withFileTypes:true})){
  const path=join(dir,e.name);
  if(e.isDirectory())result.push(...await files(path));
  else result.push({path,bytes:await readFile(join(root,path))});
 }
 return result;
}
const original=await files();
test('KTW01 reads the directory, retains every case and caps simulation evidence',async()=>{
 const r=await importBenchRecord(original);expect(r.ok).toBe(true);
 if(!r.ok)throw Error(r.detail);
 expect(r.view.kit).toHaveLength(2);expect(r.view.kit.every(d=>d.level==='candidate')).toBe(true);
 expect(r.view.banner).toBe('protocol_double');
 expect(r.view.acceptance).toHaveLength(Object.keys(r.record.cases).length);
 expect(r.view.acceptance.find(c=>c.id==='KSN02')).toMatchObject({status:'not_run',reason:'NOT_RECORDED'});
 expect(r.view.parameters.map(p=>p.group)).toEqual(['encoder','delays','watchdog','torque','disable']);
 expect(r.view.parameters.every(p=>p.measured===null&&Boolean(p.reason))).toBe(true);
});
const trace=original.find(f=>f.path.endsWith('.gz'))!;
test.each([
 ['missing manifest',original.filter(f=>f.path!=='manifest.json'),'BENCH_RECORD_MISSING'],
 ['missing trace',original.filter(f=>f!==trace),'BENCH_FILE_MISSING'],
 ['altered trace',original.map(f=>f===trace?{...f,bytes:Uint8Array.from(f.bytes,(n,i)=>i===0?n^1:n)}:f),'BENCH_FILE_HASH_MISMATCH'],
 ['duplicate',original.concat(trace),'BENCH_RECORD_INVALID'],
 ['unlisted file',original.concat({...trace,path:'other.json'}),'BENCH_RECORD_INVALID']
] as const)('KTW01 rejects %s',async(_,rows,code)=>{expect(await importBenchRecord(rows)).toMatchObject({ok:false,code});});
test('KTW01 names an unsupported writer schema version before rendering anything',async()=>{
 const patched=original.map(f=>f.path==='bench-record.json'?{...f,bytes:new TextEncoder().encode(JSON.stringify({...JSON.parse(new TextDecoder().decode(f.bytes)),schemaVersion:2}))}:f);
 expect(await importBenchRecord(patched)).toMatchObject({ok:false,code:'BENCH_SCHEMA_UNSUPPORTED',detail:expect.stringContaining('2')});
});

test('a hash-consistent manifest cannot admit a false acceptance or forged hardware provenance',async()=>{
 const {createHash}=await import('node:crypto');
 for(const patch of [{accepted:true},{host:{...JSON.parse(new TextDecoder().decode(original.find(f=>f.path==='bench-record.json')!.bytes)).host,testLevel:'hardware'}}]){
  const json=(path:string)=>JSON.parse(new TextDecoder().decode(original.find(f=>f.path===path)!.bytes));
  const encode=(v:unknown)=>new TextEncoder().encode(JSON.stringify(v));
  const data=encode({...json('bench-record.json'),...patch});
  const manifest=json('manifest.json');
  Object.assign(manifest.files.find((f:{path:string})=>f.path==='bench-record.json'),{sha256:createHash('sha256').update(data).digest('hex'),bytes:data.length});
  const copy=original.map(f=>f.path==='bench-record.json'?{...f,bytes:data}:f.path==='manifest.json'?{...f,bytes:encode(manifest)}:f);
  expect(await importBenchRecord(copy)).toMatchObject({ok:false,code:'BENCH_RECORD_INVALID'});
 }
});
test('a detached review referring to another digest rejects the directory',async()=>{
 const mismatch={documentType:'review-acceptance',record:'bench-record.json',recordSha256:'0'.repeat(64)};
 const review={path:'acceptance.json',bytes:new TextEncoder().encode(JSON.stringify(mismatch))};
 expect(await importBenchRecord([...original,review])).toMatchObject({ok:false,detail:'acceptance.json'});
});
