/* eslint-disable @typescript-eslint/no-explicit-any -- tests edit documents into shapes the types forbid */
// S-CAD Task 5 (CIN04, part of CIN06): the four computed rules of spec MKQ-ENG-SCAD-01 §5.4 inside the R7.1 manufacturing package.
import {beforeAll,describe,expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildManufacturingPackage,verifyManufacturingPackage,type ManufacturingInputs} from '../../packages/lab-runtime/src/engineering/manufacturing/package';
import {importCad,type CadExportManifestV1,type CadMeasureV1} from '../../packages/lab-runtime/src/engineering/manufacturing/cad-import';
import {sealMfg,type CadTreeV1,type MbomPlanV1,type Problem} from '../../packages/lab-runtime/src/engineering/manufacturing/contracts';
import {bracket,digestsFor,h,manifestOf,measureOf,plate,tray,TRAY_AND_BRACKET} from '../support/cad';
import {hwbCandidate} from '../support/manufacturing';

const enc=new TextEncoder(),dec=new TextDecoder(),sha=(b:Uint8Array|string)=>createHash('sha256').update(b).digest('hex');
const FX='robotics/manufacturing/fixtures',REF=`${FX}/serve-hw-b-ref-package`;
const bytes=(f:string)=>new Uint8Array(readFileSync(f)),json=(v:unknown)=>enc.encode(JSON.stringify(v,null,2)+'\n'),doc=(b:Uint8Array)=>JSON.parse(dec.decode(b));
const reseal=<T extends {digest:string}>(d:T,f:(x:any)=>void):T=>{const c=structuredClone(d) as any;f(c);const {digest:_,...rest}=c;void _;return sealMfg<T>(rest);};

const BASE=doc(bytes(`${FX}/serve-cad-ref-v1.json`)) as CadTreeV1;
const POC=(()=>{const r=importCad(BASE,TRAY_AND_BRACKET,digestsFor(TRAY_AND_BRACKET));if(!r.ok)throw new Error(JSON.stringify(r.problems));return r.tree;})();
const POC_MBOM=reseal(doc(bytes(`${FX}/serve-mbom-hw-b-ref-v1.json`)) as MbomPlanV1,m=>{m.id='serve-mbom-hw-b-poc-v1';m.cadTree={id:POC.id,revision:POC.revision};m.finalAssembly.consumes.push({ebomLineId:'cad/lidar-bracket'});});
const nodeAt=(id:string)=>`/cadTree/nodes/${POC.nodes.findIndex(n=>n.nodeId===id)}`;

interface Cad{manifests:CadExportManifestV1[];measures:CadMeasureV1[];policy:unknown;sourceDigests:Record<string,string>;toolLockSha256:string|null}
const CAD:Cad={manifests:[TRAY_AND_BRACKET],measures:[measureOf(tray),measureOf(bracket)],policy:doc(bytes(`${FX}/cad-intake-policy-v1.json`)),sourceDigests:{'docs/sheet.pdf':h('c')},toolLockSha256:h('d')};
const asBytes=(c:Cad):NonNullable<ManufacturingInputs['cad']>=>({manifests:c.manifests.map(json),measures:c.measures.map(json),policy:c.policy===null?null:json(c.policy),sourceDigests:c.sourceDigests,toolLockSha256:c.toolLockSha256});
let candidate:ManufacturingInputs['candidate']=[];
beforeAll(async()=>{candidate=(await hwbCandidate()).files;},60_000);
const raw=(c:Cad|null,tree:CadTreeV1=POC,mbom:MbomPlanV1=POC_MBOM)=>buildManufacturingPackage({candidate,cadTree:json(tree),mbom:json(mbom),policy:bytes(`${FX}/quote-policy-ref-v1.json`),options:null,date:'2026-12-03',fileDigests:null,...c?{cad:asBytes(c)}:{}});
const build=async(c:Cad|null)=>{const r=await raw(c);if(!r.ok)throw new Error(JSON.stringify(r.problems));return r;};
const blockers=async(c:Cad|null,code?:string)=>(await build(c)).manifest.blockers.filter(b=>code?b.code===code:b.code.startsWith('CAD_'));
const codes=async(c:Cad|null)=>(await build(c)).manifest.blockers.map(b=>b.code);
const refusals=async(c:Cad):Promise<Problem[]>=>{const r=await raw(c);if(r.ok)throw new Error('expected a refusal');return r.problems;};
const text=(files:{path:string;bytes:Uint8Array}[],p:string)=>dec.decode(files.find(f=>f.path===p)!.bytes);
const edit=(c:Cad,node:string,f:(p:any)=>void):Cad=>({...c,manifests:c.manifests.map(m=>reseal(m,d=>f(d.parts.find((p:any)=>p.nodeId===node))))});
const pinned=(c:Cad):Cad=>({...c,manifests:c.manifests.map(m=>reseal(m,d=>{for(const p of d.parts)for(const x of p.parameters)Object.assign(x,{basis:'pinned_document',source:{path:'docs/sheet.pdf',sha256:h('c'),locator:'p. 1'}});}))});

test('CIN04 CAD_PROVENANCE_MISSING: a make node with a file and no manifest for that hash',async()=>{
 expect((await blockers({...CAD,manifests:[]},'CAD_PROVENANCE_MISSING')).map(b=>b.path)).toEqual([nodeAt('tray'),nodeAt('lidar-bracket')]);
 expect(await codes(CAD)).not.toContain('CAD_PROVENANCE_MISSING');
},60_000);
test('a tree with files and no CAD input at all has both lines for each of them, and no CAD file in the package',async()=>{
 const r=await build(null),cad=r.manifest.blockers.filter(b=>b.code.startsWith('CAD_')&&b.code!=='CAD_TREE_REFERENCE');
 expect(cad.map(b=>`${b.code} ${b.path}`)).toEqual(['tray','lidar-bracket'].flatMap(n=>[`CAD_PROVENANCE_MISSING ${nodeAt(n)}`,`CAD_MEASURE_NOT_RUN ${nodeAt(n)}`]));
 expect(r.manifest.inputs).not.toHaveProperty('cad');expect(r.files.filter(f=>f.path.startsWith('inputs/cad/'))).toEqual([]);
 const order=r.manifest.blockers.map(b=>b.code);
 expect(order.lastIndexOf('FABRICATION_FILE_UNCHECKED')).toBeLessThan(order.indexOf('CAD_PROVENANCE_MISSING'));expect(order.lastIndexOf('CAD_MEASURE_NOT_RUN')).toBeLessThan(order.indexOf('KNOWN_GAP'));
},60_000);
test('CIN04 CAD_PARAMETER_ASSUMED: one line per assumed parameter, none for a verified pinned one',async()=>{
 expect((await blockers(CAD,'CAD_PARAMETER_ASSUMED')).map(b=>b.path)).toEqual([`${nodeAt('tray')}/parameters/sizeXMm`,`${nodeAt('lidar-bracket')}/parameters/sizeXMm`]);
 expect(await blockers(pinned(CAD),'CAD_PARAMETER_ASSUMED')).toEqual([]);
},60_000);
test('parameter lines are ordered by name, whatever the manifest order is',async()=>{
 const two=edit(CAD,'tray',p=>{p.parameters=[{name:'zMm',value:1,unit:'mm',basis:'assumed',source:null},{name:'aMm',value:1,unit:'mm',basis:'assumed',source:null}];});
 expect((await blockers(two,'CAD_PARAMETER_ASSUMED')).map(b=>b.path).slice(0,2)).toEqual([`${nodeAt('tray')}/parameters/aMm`,`${nodeAt('tray')}/parameters/zMm`]);
},60_000);
test.each<[string,Record<string,string>]>([['was not hashed',{}],['has another hash',{'docs/sheet.pdf':h('e')}]])('P7: a pinned parameter whose source %s counts as assumed',async(_,sourceDigests)=>{
 const b=await blockers({...pinned(CAD),sourceDigests},'CAD_PARAMETER_ASSUMED');
 expect(b).toHaveLength(4);for(const x of b)expect(x.detail).toContain('source not verified');
},60_000);
test('CIN04 CAD_MEASURE_NOT_RUN: no measure for that hash; with one the line is gone',async()=>{
 expect((await blockers({...CAD,measures:[]},'CAD_MEASURE_NOT_RUN')).map(b=>b.path)).toEqual([nodeAt('tray'),nodeAt('lidar-bracket')]);
 expect((await blockers({...CAD,measures:[CAD.measures[0]!]},'CAD_MEASURE_NOT_RUN')).map(b=>b.path)).toEqual([nodeAt('lidar-bracket')]);
 expect(await codes(CAD)).not.toContain('CAD_MEASURE_NOT_RUN');
},60_000);
test('review focus 4: a measure made with another tool lock does not clear the blocker',async()=>{
 const b=await blockers({...CAD,toolLockSha256:h('0')},'CAD_MEASURE_NOT_RUN');
 expect(b.map(x=>x.detail)).toEqual(['tray: measured with another tool lock','lidar-bracket: measured with another tool lock']);
},60_000);
test('CIN04 CAD_MEASURE_MISMATCH: a declaration that disagrees with the measure refuses the build',async()=>{
 const p=await refusals(edit(CAD,'tray',x=>{x.declared.holes[0].centerMm[0]+=1;}));
 expect(p).toEqual([expect.objectContaining({code:'CAD_MEASURE_MISMATCH',path:`${nodeAt('tray')}/declared/holes/0/centerMm`,blocking:true,detail:expect.stringContaining('tray')})]);
},60_000);
const unrelated=manifestOf([plate({nodeId:'other',partNumber:'OTHER',file:{path:'cad/other.step',sha256:h('9'),format:'step'},source:null})],{id:'other'});
const sameFileOtherClaim=manifestOf([{...tray,declared:{...tray.declared!,volumeMm3:1}}],{id:'second'});
const sameIdOtherFile=manifestOf([plate({nodeId:'other',partNumber:'OTHER',file:{path:'cad/other.step',sha256:h('9'),format:'step'},source:null}),bracket],{id:TRAY_AND_BRACKET.id});
test.each<[string,(c:Cad)=>Cad,string]>([
 ['two manifests that disagree about one file',c=>({...c,manifests:[...c.manifests,sameFileOtherClaim]}),'CAD_MANIFEST_CONFLICT'],
 ['two different manifests under one id and revision',c=>({...c,manifests:[...c.manifests,sameIdOtherFile]}),'CAD_MANIFEST_CONFLICT'],
 ['two measures that disagree about one file',c=>({...c,measures:[...c.measures,measureOf(tray,{areaMm2:2})]}),'CAD_MEASURE_CONFLICT'],
 ['a manifest for no node of the tree',c=>({...c,manifests:[...c.manifests,unrelated]}),'CAD_INPUT_UNUSED'],
 ['a measure for no node of the tree',c=>({...c,measures:[...c.measures,measureOf(unrelated.parts[0]!)]}),'CAD_INPUT_UNUSED'],
 ['a measure and no policy',c=>({...c,policy:null}),'CAD_POLICY_REQUIRED'],
 ['a manifest with a stale digest',c=>({...c,manifests:[{...c.manifests[0]!,id:'x'}]}),'CAD_MANIFEST_INVALID'],
 ['a manifest whose path leaves its folder',c=>edit(c,'tray',p=>{p.file.path='../x.step';}),'CAD_MANIFEST_INVALID'],
 ['a measure with a stale digest',c=>({...c,measures:[{...c.measures[0]!,areaMm2:9}]}),'CAD_MEASURE_INVALID'],
 ['a policy edited after sealing',c=>({...c,policy:{...(c.policy as object),revision:2}}),'CAD_POLICY_INVALID'],
])('review focus 3: %s refuses the build',async(_,change,code)=>{expect((await refusals(change(CAD))).map(p=>p.code)).toContain(code);},60_000);
test('the same document given twice is not a conflict and is listed once',async()=>{
 const r=await build({...CAD,manifests:[...CAD.manifests,...CAD.manifests],measures:[...CAD.measures,CAD.measures[0]!]});
 expect(r.manifest.inputs.cad!.manifests).toHaveLength(1);expect(r.manifest.inputs.cad!.measures).toHaveLength(2);
},60_000);
test('the package records its CAD inputs and drift.md says whether the measure check ran',async()=>{
 const r=await build(CAD),cad=r.manifest.inputs.cad!;
 expect(cad).toEqual({manifests:[{id:TRAY_AND_BRACKET.id,revision:1,digest:TRAY_AND_BRACKET.digest}],measures:CAD.measures.map(m=>({fileSha256:m.file.sha256,digest:m.digest})),
  policy:{id:'cad-intake-policy-v1',revision:1,digest:(CAD.policy as {digest:string}).digest},toolLockSha256:h('d'),sourceDigests:CAD.sourceDigests});
 expect(r.files.map(f=>f.path).filter(p=>p.startsWith('inputs/cad/'))).toEqual(['inputs/cad/context.json',`inputs/cad/manifests/${TRAY_AND_BRACKET.id}-r1.json`,...CAD.measures.map(m=>`inputs/cad/measures/${m.file.sha256}.json`),'inputs/cad/policy.json']);
 expect(text(r.files,'drift.md')).toContain('| CAD_MEASURE_MISMATCH | đạt / pass |');
 for(const c of [{...CAD,measures:[]},{...CAD,toolLockSha256:h('0')},null])expect(text((await build(c)).files,'drift.md')).toMatch(/\| CAD_MEASURE_MISMATCH \| không chạy \/ not run/);
},90_000);
const reader=(files:{path:string;bytes:Uint8Array}[])=>{const m=new Map(files.map(f=>[f.path,f.bytes]));return {m,verify:()=>verifyManufacturingPackage(async p=>m.get(p)??null,async()=>[...m.keys()])};};
/** An edit of one file that also fixes the manifest's list and the checksums. */
const rewrite=(m:Map<string,Uint8Array>,path:string,b:Uint8Array|null)=>{
 const man=doc(m.get('manifest.json')!),sums=doc(m.get('checksums.json')!);
 if(b){m.set(path,b);Object.assign(man.files.find((f:any)=>f.path===path),{sha256:sha(b),bytes:b.length});sums.files[path]=sha(b);}
 else{m.delete(path);man.files=man.files.filter((f:any)=>f.path!==path);delete sums.files[path];}
 m.set('manifest.json',json(man));sums.files['manifest.json']=sha(m.get('manifest.json')!);m.set('checksums.json',json(sums));
};
test('a package built with CAD inputs verifies from its own inputs folder, and an edit there is caught',async()=>{
 const files=(await build(CAD)).files,measure=`inputs/cad/measures/${CAD.measures[0]!.file.sha256}.json`;
 expect(await reader(files).verify()).toEqual([]);
 const edited=reader(files);rewrite(edited.m,measure,json(measureOf(tray,{areaMm2:7})));expect((await edited.verify()).join()).toContain('REGENERATION_MISMATCH');
 for(const path of [measure,'inputs/cad/context.json','inputs/cad/policy.json',`inputs/cad/manifests/${TRAY_AND_BRACKET.id}-r1.json`]){
  const gone=reader(files);rewrite(gone.m,path,null);expect(await gone.verify()).toContain(`FILE_MISSING ${path}`);
 }
 for(const bad of ['nope','{"sourceDigests":{"x":1},"toolLockSha256":null}','{"sourceDigests":{},"toolLockSha256":7}','null']){
  const broken=reader(files);rewrite(broken.m,'inputs/cad/context.json',enc.encode(bad));expect(await broken.verify()).toContain('CAD_CONTEXT_INVALID');
 }
},120_000);
test('with every CAD blocker cleared the package is still not manufacturable while the tree is a reference tree',async()=>{
 const r=await build(pinned(CAD));
 expect(r.manifest.blockers.filter(b=>/^CAD_(PROVENANCE|PARAMETER|MEASURE)/.test(b.code))).toEqual([]);expect(r.manifest.blockers.map(b=>b.code)).toContain('CAD_TREE_REFERENCE');expect(r.manifest.manufacturable).toBe(false);
},60_000);

describe('CIN06: the R7.1 reference package',()=>{
 // sha256 of the three files as origin/main 318a5cbf has them. Every other file of the package is pinned through the old checksums.json.
 const OLD={drift:'820817d15ea3663fcaab520ac39cc31b4d7e7ca1cb1c7f11001cdd270ceed589',manifest:'14d4a804d3f0699824c690aae5d1435591929778172bfa50b934bb43c2d6d935',checksums:'cc5cbec1a0ef2df0edbb743bfb49b50dbb9a1caec0f75efcbf40f658620bbc90'};
 const walk=(d:string,p=''):string[]=>readdirSync(join(d,p),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(d,join(p,e.name)):[join(p,e.name)]);
 test('regenerates with one new drift row and nothing else, and the committed files are that package',async()=>{
  const input=(p:string)=>bytes(join(REF,'inputs',p)),man=doc(bytes(`${REF}/manifest.json`));
  const r=await buildManufacturingPackage({candidate:walk(join(REF,'inputs/candidate')).map(p=>({path:p,bytes:input(join('candidate',p))})),cadTree:input('cad-tree.json'),mbom:input('mbom.json'),policy:input('quote-policy.json'),options:input('config-options.json'),date:man.date,fileDigests:null});
  if(!r.ok)throw new Error(JSON.stringify(r.problems));
  for(const f of r.files)expect(sha(bytes(join(REF,f.path))),f.path).toBe(sha(f.bytes));
  expect(walk(REF).sort()).toEqual(r.files.map(f=>f.path).sort());
  const drift=text(r.files,'drift.md'),rows=drift.split('\n').filter(l=>l.startsWith('| CAD_MEASURE_MISMATCH |'));
  expect(rows).toEqual(['| CAD_MEASURE_MISMATCH | không chạy / not run (no usable --cad-measure) |']);
  // taking that one line out gives the old bytes of drift.md, and from them of manifest.json and checksums.json
  const before=enc.encode(drift.replace(rows[0]!+'\n',''));expect(sha(before)).toBe(OLD.drift);
  const m=doc(bytes(`${REF}/manifest.json`));expect(m.inputs).not.toHaveProperty('cad');Object.assign(m.files.find((f:any)=>f.path==='drift.md'),{sha256:sha(before),bytes:before.length});expect(sha(json(m))).toBe(OLD.manifest);
  const sums=doc(bytes(`${REF}/checksums.json`));Object.assign(sums.files,{'drift.md':OLD.drift,'manifest.json':OLD.manifest});expect(sha(json(sums))).toBe(OLD.checksums);
 },60_000);
});

describe('the CLI',()=>{
 const folder=()=>{
  const t=mkdtempSync(join(tmpdir(),'cad-rules-')),put=(p:string,v:unknown)=>{const f=join(t,p);mkdirSync(join(f,'..'),{recursive:true});writeFileSync(f,v instanceof Uint8Array||typeof v==='string'?v:json(v));return f;};
  const sheet='sheet\n',man=reseal(TRAY_AND_BRACKET,d=>{for(const p of d.parts)p.parameters[1].source.sha256=sha(sheet);});
  put('sources/docs/sheet.pdf',sheet);
  const lock=sha(bytes('robotics/cad-intake/requirements.lock'));
  const args=['--candidate',`${REF}/inputs/candidate`,'--cad',put('tree.json',POC),'--mbom',put('mbom.json',POC_MBOM),'--policy',`${FX}/quote-policy-ref-v1.json`,'--date','2026-12-03','--cad-manifest',put('manifest.json',man),
   '--cad-measure',put('tray.json',measureOf(tray,{tool:{...measureOf(tray).tool,lockSha256:lock}})),'--cad-measure',put('bracket.json',measureOf(bracket,{tool:{...measureOf(bracket).tool,lockSha256:lock}})),'--cad-policy',`${FX}/cad-intake-policy-v1.json`];
  return {t,put,args};
 };
 const cli=(...a:string[])=>spawnSync(process.execPath,['scripts/lab-manufacturing.mjs',...a],{encoding:'utf8',timeout:120_000});
 test('check and build take the CAD inputs; --cad-sources verifies the pinned parameters; the built package verifies',()=>{
  const f=folder(),without=cli('check',...f.args);expect(without.status,without.stderr).toBe(1);expect(without.stdout).toContain('source not verified');expect(without.stdout).not.toContain('CAD_MEASURE_NOT_RUN');
  const withSources=cli('check',...f.args,'--cad-sources',join(f.t,'sources'));expect(withSources.status,withSources.stderr).toBe(1);expect(withSources.stdout).not.toContain('source not verified');expect(withSources.stdout).toContain('CAD_PARAMETER_ASSUMED');
  const out=join(f.t,'package'),built=cli('build',...f.args,'--cad-sources',join(f.t,'sources'),'--out',out);expect(built.status,built.stderr).toBe(0);
  const v=cli('verify','--package',out);expect(v.status,v.stdout+v.stderr).toBe(0);
 },200_000);
 test.each(['check','build'])('%s refuses a CAD manifest over the size limit before reading it',(command)=>{
  const f=folder(),big=f.put('big.json',' '.repeat(256*1024+1)),r=cli(command,...f.args,'--cad-manifest',big,...command==='build'?['--out',join(f.t,'p')]:[]);
  expect(r.status).toBe(2);expect(r.stderr).toContain(`REFUSED CAD_LIMIT ${big}`);
 },90_000);
});
test('review: a make part that declares no parameter at all clears no assumed-parameter line',async()=>{
 const silent={...CAD,manifests:CAD.manifests.map(m=>reseal(m,d=>{for(const p of d.parts)p.parameters=[];}))},b=await blockers(silent,'CAD_PARAMETER_ASSUMED');
 expect(b.map(x=>x.path)).toEqual([`${nodeAt('tray')}/parameters`,`${nodeAt('lidar-bracket')}/parameters`]);for(const x of b)expect(x.detail).toContain('no parameter declared');
},60_000);
