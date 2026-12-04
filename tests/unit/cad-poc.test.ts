/* eslint-disable @typescript-eslint/no-explicit-any -- reads committed documents */
// S-CAD Task 6 (CIN03, CIN05, rest of CIN06): the two trial parts and everything generated from them, read from the committed fixture.
import {expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {existsSync,mkdtempSync,readdirSync,readFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {checkCadManifest,compareMeasure,importCad} from '../../packages/lab-runtime/src/engineering/manufacturing/cad-import';
import {sealMfg,validateCadMeasure,validateCadTree} from '../../packages/lab-runtime/src/engineering/manufacturing/contracts';
import {buildManufacturingPackage} from '../../packages/lab-runtime/src/engineering/manufacturing/package';

const FX='robotics/manufacturing/fixtures',P=`${FX}/serve-cad-poc-v1`,REF=`${FX}/serve-hw-b-ref-package`;
const json=(f:string)=>JSON.parse(readFileSync(f,'utf8')),sha=(f:string)=>createHash('sha256').update(readFileSync(f)).digest('hex');
const manifest=()=>json(`${P}/manifest.json`),tree=()=>json(`${P}/tree.json`),pkg=()=>json(`${P}/package/manifest.json`),policy=()=>json(`${FX}/cad-intake-policy-v1.json`);
const part=(id:string)=>manifest().parts.find((p:any)=>p.nodeId===id),measureOf=(id:string)=>json(`${P}/measures/${part(id).file.sha256}.json`);
const digestsOf=(m:any)=>Object.fromEntries(m.parts.flatMap((p:any)=>[p.file,p.source]).filter(Boolean).map((f:any)=>[f.path,sha(`${P}/${f.path}`)]));
const nodeAt=(t:any,id:string)=>`/cadTree/nodes/${t.nodes.findIndex((n:any)=>n.nodeId===id)}`;
const node=(args:string[])=>spawnSync(process.execPath,args,{encoding:'utf8',timeout:150_000});
/** CSV as lab-manufacturing writes it: quoted fields with doubled quotes. */
const csv=(f:string)=>{
 const rows=readFileSync(f,'utf8').trimEnd().split('\n').map(l=>[...l.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m=>m[1]===undefined?m[2]!:m[1].replace(/""/g,'"')));
 return new Map(rows.slice(1).map(r=>[r[0]!,Object.fromEntries(rows[0]!.map((k,i)=>[k,r[i]]))]));
};

test('the committed PoC is what the author script builds',()=>{
 const r=node(['node_modules/tsx/dist/cli.mjs','scripts/author-serve-cad-poc.mts','--check']);expect(r.status,r.stdout+r.stderr).toBe(0);
},180_000);
test('CIN01 on the PoC: the manifest and its files hash as declared, its sources too; no STEP exceeds the policy size',()=>{
 const m=manifest();expect(checkCadManifest(m,digestsOf(m))).toEqual([]);
 for(const p of m.parts){expect(statSync(`${P}/${p.file.path}`).size).toBeLessThanOrEqual(policy().maxStepBytes.value);for(const x of p.parameters)if(x.source)expect(x.source.sha256).toBe(sha(x.source.path));}
 expect(m.parts.map((p:any)=>p.nodeId)).toEqual(['tray','lidar-bracket']);expect(m.parts.flatMap((p:any)=>p.parameters).every((x:any)=>x.basis==='assumed')).toBe(true);
});
test('CIN03: the committed measures agree with the declarations of P1 and P2 and were made with this lock',()=>{
 for(const p of manifest().parts){const m=measureOf(p.nodeId);expect(validateCadMeasure(m)).toEqual([]);expect(compareMeasure(p,m,policy()),p.nodeId).toEqual([]);expect(m.tool.lockSha256).toBe(sha('robotics/cad-intake/requirements.lock'));}
 expect(measureOf('tray').holes).toHaveLength(4);expect(measureOf('lidar-bracket').holes).toHaveLength(6);
});
test('CIN03: one hole spacing changed in the declaration of the tray is a mismatch',()=>{
 const p=structuredClone(part('tray'));p.declared.holes[0].centerMm[0]+=1;expect(compareMeasure(p,measureOf('tray'),policy()).map(x=>x.path)).toEqual(['declared/holes/0/centerMm']);
});
test.skipIf(!existsSync(resolve('.venv-cad/bin/python')))('CIN03: measuring the committed STEP files again on this machine gives the committed bytes',()=>{
 const t=mkdtempSync(join(tmpdir(),'cad-poc-'));
 for(const p of manifest().parts){
  const out=join(t,`${p.nodeId}.json`),r=node(['scripts/lab-manufacturing.mjs','measure','--step',`${P}/${p.file.path}`,'--out',out]);expect(r.status,r.stdout+r.stderr).toBe(0);
  expect(readFileSync(out,'utf8')).toBe(readFileSync(`${P}/measures/${p.file.sha256}.json`,'utf8'));
 }
},180_000);
const TRAY_PARAMETERS=['cornerRadiusMm','mountHoleDiameterMm','mountHoleOffsetXMm','mountHoleOffsetYMm','sizeXMm','sizeYMm','thicknessMm'];
test('CIN04 on the PoC: tray loses FABRICATION_FILE_MISSING, gains its assumed-parameter lines, and the package is still not manufacturable',()=>{
 const ref=json(`${REF}/manifest.json`),b=pkg().blockers,at=nodeAt(tree(),'tray');expect(at).toBe('/cadTree/nodes/5');
 expect(ref.blockers).toContainEqual(expect.objectContaining({code:'FABRICATION_FILE_MISSING',path:at}));
 expect(b.filter((x:any)=>x.code==='CAD_PARAMETER_ASSUMED'&&x.path.startsWith(`${at}/`)).map((x:any)=>x.path)).toEqual(TRAY_PARAMETERS.map(n=>`${at}/parameters/${n}`));
 expect(b.filter((x:any)=>x.code==='FABRICATION_FILE_MISSING').map((x:any)=>x.path)).toEqual(['/cadTree/nodes/2','/cadTree/nodes/4']);
 const codes=b.map((x:any)=>x.code);expect(codes).toContain('CAD_TREE_REFERENCE');
 for(const c of ['CAD_MEASURE_NOT_RUN','CAD_PROVENANCE_MISSING','FABRICATION_FILE_UNCHECKED'])expect(codes).not.toContain(c);
 expect(pkg().manufacturable).toBe(false);expect(readFileSync(`${P}/package/drift.md`,'utf8')).toContain('| CAD_MEASURE_MISMATCH | đạt / pass |');
});
test('CIN06: the bracket changes the EBOM by exactly one line of quantity one',()=>{
 const now=csv(`${P}/package/ebom.csv`),old=csv(`${REF}/ebom.csv`);
 expect([...now.keys()].filter(k=>!old.has(k)).map(k=>now.get(k))).toEqual([expect.objectContaining({ebomLineId:'cad/lidar-bracket',qty:'1',kind:'make'})]);
 expect([...old.keys()].filter(k=>!now.has(k))).toEqual([]);expect([...old.keys()].filter(k=>JSON.stringify(old.get(k))!==JSON.stringify(now.get(k)))).toEqual([]);
 expect(readFileSync(`${P}/package/mbom.csv`,'utf8')).toContain('cad/lidar-bracket,1');
});
const walk=(d:string,p=''):string[]=>readdirSync(join(d,p),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(d,join(p,e.name)):[join(p,e.name)]);
test('CIN06: with the reference MBOM plan the PoC tree is refused',async()=>{
 const bytes=(f:string)=>new Uint8Array(readFileSync(f)),c=join(REF,'inputs/candidate');
 const r=await buildManufacturingPackage({candidate:walk(c).map(p=>({path:p,bytes:bytes(join(c,p))})),cadTree:bytes(`${P}/tree.json`),mbom:bytes(`${FX}/serve-mbom-hw-b-ref-v1.json`),policy:bytes(`${FX}/quote-policy-ref-v1.json`),options:null,date:json(`${REF}/manifest.json`).date,fileDigests:null});
 if(r.ok)throw new Error('expected a refusal');expect(r.problems.map(p=>p.code).some(x=>x==='MBOM_INVALID'||x==='MBOM_LINE_UNCONSUMED'),JSON.stringify(r.problems)).toBe(true);
},60_000);
test('P2: a changed parameter under the same revision is refused; under revision B it gives a new tree',()=>{
 const base=tree(),next=(revision:string)=>{const {digest:_,...m}=manifest();void _;m.revision=2;const b=m.parts[1];b.revision=revision;b.file.sha256='9'.repeat(64);b.parameters.find((x:any)=>x.name==='thicknessMm').value=4;return sealMfg<any>(m);};
 const digests=(m:any)=>({...digestsOf(manifest()),[m.parts[1].file.path]:'9'.repeat(64)});
 const same=importCad(base,next('A'),digests(next('A')));expect(same.ok).toBe(false);expect(same.ok?[]:same.problems.map(p=>p.code)).toContain('CAD_REVISION_REUSED');
 const b=importCad(base,next('B'),digests(next('B')));if(!b.ok)throw new Error(JSON.stringify(b.problems));expect(b.tree.digest).not.toBe(base.digest);expect(validateCadTree(b.tree)).toEqual([]);
});
test('the PoC package verifies from its inputs',()=>{const r=node(['scripts/lab-manufacturing.mjs','verify','--package',`${P}/package`]);expect(r.status,r.stdout+r.stderr).toBe(0);},180_000);
test('CIN05: the X and Y extents of the measured tray box are those of the load profile polygon',()=>{
 const poly:[number,number][]=json('robotics/simulation-mujoco/fixtures/serve-tray-v1/cup-triple.json').supports[0].polygonM,m=measureOf('tray'),size=(k:0|1)=>1000*(Math.max(...poly.map(p=>p[k]))-Math.min(...poly.map(p=>p[k])));
 for(const k of [0,1] as const)expect(Math.abs(m.bboxMm[k]-size(k))).toBeLessThanOrEqual(policy().lengthToleranceMm.value);
});
const HANDOFF='robotics/simulation-mujoco/fixtures/arm-cell-v1/handoff-interface.json';
test.skipIf(!existsSync(HANDOFF))('CIN05: the tray contains the receive region of the handoff interface, and no hole lies under a cup',()=>{
 const x=json(HANDOFF),m=measureOf('tray');
 expect(1000*x.receiver.region.halfExtentM[0]).toBeLessThanOrEqual(m.bboxMm[0]/2);expect(1000*x.receiver.region.halfExtentM[1]).toBeLessThanOrEqual(m.bboxMm[1]/2);
 for(const hole of m.holes)expect(Math.max(Math.abs(hole.centerMm[0])-1000*x.receiver.region.halfExtentM[0],Math.abs(hole.centerMm[1])-1000*x.receiver.region.halfExtentM[1])).toBeGreaterThan(1000*x.payload.radiusM+hole.diameterMm/2);
});
test('the reference tree, the reference plan and the reference package do not mention the PoC',()=>{
 for(const f of [`${FX}/serve-cad-ref-v1.json`,`${FX}/serve-mbom-hw-b-ref-v1.json`,...walk(REF).map(p=>join(REF,p))])expect(readFileSync(f,'utf8'),f).not.toMatch(/serve-cad-poc|hw-b-poc|lidar-bracket/);
});
