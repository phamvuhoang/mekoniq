import {describe,expect,test} from 'vitest';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {buildManufacturingPackage,verifyManufacturingPackage,type ManufacturingInputs} from '../../packages/lab-runtime/src/engineering/manufacturing/package';
import {sealMfg,type CadTreeV1,type MbomPlanV1} from '../../packages/lab-runtime/src/engineering/manufacturing/contracts';
import {hwbCandidate} from '../support/manufacturing';

const enc=new TextEncoder(),dec=new TextDecoder(),sha=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
const fx=(f:string)=>readFile(`robotics/manufacturing/fixtures/${f}`).then(b=>new Uint8Array(b));
const json=(v:unknown)=>enc.encode(JSON.stringify(v,null,2)+'\n');
const reseal=<T extends {digest:string}>(bytes:Uint8Array,f:(d:T)=>void)=>{const d=JSON.parse(dec.decode(bytes)) as T;f(d);const {digest:_,...rest}=d;void _;return json(sealMfg<T>(rest as Omit<T,'digest'>));};
const inputs=async(over:Partial<ManufacturingInputs>={}):Promise<ManufacturingInputs>=>({candidate:(await hwbCandidate()).files,cadTree:await fx('serve-cad-ref-v1.json'),mbom:await fx('serve-mbom-hw-b-ref-v1.json'),
 policy:await fx('quote-policy-ref-v1.json'),options:await fx('serve-options-ref-v1.json'),date:'2026-12-03',fileDigests:null,...over});
const fail=async(i:ManufacturingInputs)=>{const r=await buildManufacturingPackage(i);if(r.ok)throw new Error('expected a refusal');return r.problems.map(p=>p.code);};
const reader=(files:{path:string;bytes:Uint8Array}[])=>{const m=new Map(files.map(f=>[f.path,f.bytes]));return {m,read:async(p:string)=>m.get(p)??null,list:async()=>[...m.keys()]};};
const withChassisFile=(b:Uint8Array)=>reseal<CadTreeV1>(b,t=>{t.nodes.find(n=>n.nodeId==='chassis')!.file={path:'cad/chassis.step',sha256:'1'.repeat(64),format:'step'};});

describe('manufacturing package',()=>{
 test('reference package is not manufacturable',async()=>{
  const r=await buildManufacturingPackage(await inputs());if(!r.ok)throw new Error(JSON.stringify(r.problems));
  const m=r.manifest,codes=new Set(m.blockers.map(b=>b.code));
  expect(m).toMatchObject({status:'draft',hardwareValidated:false,controlAuthority:false,manufacturable:false,date:'2026-12-03'});
  for(const c of ['CAD_TREE_REFERENCE','NO_DOCUMENTED_OPTION','FABRICATION_FILE_MISSING','KNOWN_GAP','CANDIDATE_READINESS_OPEN'])expect(codes.has(c)).toBe(true);
  expect(m.blockers.every(b=>b.blocking===false)).toBe(true);
  const paths=r.files.map(f=>f.path);
  for(const p of ['manifest.json','checksums.json','ebom.csv','mbom.csv','assembly-guide.md','qc-template.json','qc-checklist.csv','qc-checklist.md','quote.json','quote.md','drift.md',
   'inputs/cad-tree.json','inputs/mbom.json','inputs/quote-policy.json','inputs/config-options.json','inputs/candidate/manifest.json','inputs/candidate/electrical-bundle.json'])expect(paths).toContain(p);
  expect(paths).toEqual([...paths].sort());
  expect(r.quote.status).toBe('incomplete');
 });
 test('deterministic',async()=>{
  const a=await buildManufacturingPackage(await inputs()),b=await buildManufacturingPackage(await inputs());
  if(!a.ok||!b.ok)throw new Error('refused');
  expect(a.files.map(f=>[f.path,sha(f.bytes)])).toEqual(b.files.map(f=>[f.path,sha(f.bytes)]));
 });
 test('selected options change only the returned quote',async()=>{
  const a=await buildManufacturingPackage(await inputs()),b=await buildManufacturingPackage(await inputs(),['tray-2']);
  if(!a.ok||!b.ok)throw new Error('refused');
  expect(b.quote.delta.removed).toEqual([{ebomLineId:'cad/tray',qty:1}]);
  expect(b.files.map(f=>sha(f.bytes))).toEqual(a.files.map(f=>sha(f.bytes)));
 });
 test('refusal: CAD drift',async()=>expect(await fail(await inputs({cadTree:reseal<CadTreeV1>(await fx('serve-cad-ref-v1.json'),t=>{t.nodes.find(n=>n.nodeId==='tray')!.qty=2;})}))).toContain('CAD_ASSEMBLY_MISMATCH'));
 test('refusal: MBOM gap',async()=>expect(await fail(await inputs({mbom:reseal<MbomPlanV1>(await fx('serve-mbom-hw-b-ref-v1.json'),m=>{const s=m.subassemblies[0]!;s.consumes=s.consumes.filter(c=>!('ebomLineId' in c&&c.ebomLineId==='cad/caster'));})}))).toContain('MBOM_LINE_UNCONSUMED'));
 test('refusal: fabrication file differs',async()=>expect(await fail(await inputs({cadTree:withChassisFile(await fx('serve-cad-ref-v1.json')),fileDigests:{'cad/chassis.step':'0'.repeat(64)}}))).toContain('FABRICATION_FILE_MISMATCH'));
 test('refusal: tampered candidate',async()=>{
  const i=await inputs(),f=i.candidate.find(x=>x.path==='electrical-bundle.json')!,b=new Uint8Array(f.bytes);b[10]=b[10]===32?33:32;
  expect(await fail({...i,candidate:i.candidate.map(x=>x===f?{path:x.path,bytes:b}:x)})).toEqual(['CANDIDATE_INVALID']);
 });
 test('refusal: unreadable input',async()=>expect(await fail(await inputs({policy:enc.encode('{')}))).toEqual(['INPUT_INVALID']));
 test('a checked file clears its blocker, an unchecked one does not',async()=>{
  const tree=withChassisFile(await fx('serve-cad-ref-v1.json'));
  const checked=await buildManufacturingPackage(await inputs({cadTree:tree,fileDigests:{'cad/chassis.step':'1'.repeat(64)}}));
  const unchecked=await buildManufacturingPackage(await inputs({cadTree:tree}));
  if(!checked.ok||!unchecked.ok)throw new Error('refused');
  const of=(r:typeof checked,code:string)=>r.ok?r.manifest.blockers.filter(b=>b.code===code&&b.detail.startsWith('chassis')):[];
  expect(of(checked,'FABRICATION_FILE_MISSING')).toEqual([]);expect(of(checked,'FABRICATION_FILE_UNCHECKED')).toEqual([]);
  expect(of(unchecked,'FABRICATION_FILE_UNCHECKED')).toHaveLength(1);
  // S-CAD: a file alone, checked or not, clears nothing about where it came from or whether it was measured
  for(const r of [checked,unchecked])for(const code of ['CAD_PROVENANCE_MISSING','CAD_MEASURE_NOT_RUN'])expect(of(r,code)).toHaveLength(1);
 });
});

describe('verify',()=>{
 const built=async()=>{const r=await buildManufacturingPackage(await inputs());if(!r.ok)throw new Error('refused');return r.files;};
 test('a fresh package reads back',async()=>{const {read,list}=reader(await built());expect(await verifyManufacturingPackage(read,list)).toEqual([]);});
 test('an edited file breaks its checksum',async()=>{
  const {m,read,list}=reader(await built()),b=new Uint8Array(m.get('assembly-guide.md')!);b[b.length-2]=65;m.set('assembly-guide.md',b);
  expect(await verifyManufacturingPackage(read,list)).toContain('CHECKSUM_MISMATCH assembly-guide.md');
 });
 test('an edit with matching checksums is caught by regeneration',async()=>{
  const {m,read,list}=reader(await built()),b=enc.encode(dec.decode(m.get('assembly-guide.md')!)+'edited\n');m.set('assembly-guide.md',b);
  const man=JSON.parse(dec.decode(m.get('manifest.json')!));man.files.find((f:{path:string})=>f.path==='assembly-guide.md').sha256=sha(b);man.files.find((f:{path:string})=>f.path==='assembly-guide.md').bytes=b.length;
  const mb=json(man);m.set('manifest.json',mb);
  const sums=JSON.parse(dec.decode(m.get('checksums.json')!));sums.files['assembly-guide.md']=sha(b);sums.files['manifest.json']=sha(mb);m.set('checksums.json',json(sums));
  const p=await verifyManufacturingPackage(read,list);
  expect(p).toContain('REGENERATION_MISMATCH assembly-guide.md');expect(p.some(x=>x.startsWith('CHECKSUM_MISMATCH'))).toBe(false);
 });
 test('an extra file',async()=>{const {m,read,list}=reader(await built());m.set('extra.txt',enc.encode('x'));expect(await verifyManufacturingPackage(read,list)).toContain('FILE_EXTRA extra.txt');});
 test('a missing input',async()=>{const {m,read,list}=reader(await built());m.delete('inputs/mbom.json');expect(await verifyManufacturingPackage(read,list)).toContain('FILE_MISSING inputs/mbom.json');});
 test('a broken manifest',async()=>{const {m,read,list}=reader(await built());m.set('manifest.json',enc.encode('{}'));expect(await verifyManufacturingPackage(read,list)).toContain('MANIFEST_INVALID');});
});

describe('review fixes',()=>{
 const built=async()=>{const r=await buildManufacturingPackage(await inputs());if(!r.ok)throw new Error('refused');return r.files;};
 test('verify refuses a package whose inputs were removed and manifest rewritten',async()=>{
  const {m,read,list}=reader(await built());
  for(const p of [...m.keys()])if(p.startsWith('inputs/'))m.delete(p);
  const man=JSON.parse(dec.decode(m.get('manifest.json')!));man.files=man.files.filter((f:{path:string})=>!f.path.startsWith('inputs/'));man.manufacturable=true;man.blockers=[];
  const mb=json(man);m.set('manifest.json',mb);
  const files:Record<string,string>={};for(const [p,b] of m)if(p!=='checksums.json')files[p]=sha(b);m.set('checksums.json',json({algorithm:'sha256',files}));
  const p=await verifyManufacturingPackage(read,list);
  expect(p).toContain('FILE_MISSING inputs/cad-tree.json');expect(p).toContain('FILE_MISSING inputs/candidate/manifest.json');expect(p).toContain('FILE_MISSING inputs/config-options.json');
 });
 test('verify refuses checksum paths that leave the package',async()=>{
  const {m,read,list}=reader(await built()),sums=JSON.parse(dec.decode(m.get('checksums.json')!));sums.files['../../etc/hosts']='0'.repeat(64);m.set('checksums.json',json(sums));
  let asked=false;const r=async(p:string)=>{if(p.includes('..'))asked=true;return read(p);};
  expect(await verifyManufacturingPackage(r,list)).toEqual(['CHECKSUMS_INVALID']);expect(asked).toBe(false);
 });
 test('an impossible date is refused',async()=>expect(await fail(await inputs({date:'2026-13-45'}))).toEqual(['INPUT_INVALID']));
 test('drift.md does not claim an unrun file check passed',async()=>{
  const r=await buildManufacturingPackage(await inputs());if(!r.ok)throw new Error('refused');
  const d=dec.decode(r.files.find(f=>f.path==='drift.md')!.bytes);
  expect(d).toMatch(/\| FABRICATION_FILE_MISMATCH \| không chạy \/ not run/);
 });
});
