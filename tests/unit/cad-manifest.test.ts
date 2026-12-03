import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {checkCadManifest} from '../../packages/lab-runtime/src/engineering/manufacturing/cad-import';
import {validateCadManifest,validateCadMeasure,validateCadPolicy} from '../../packages/lab-runtime/src/engineering/manufacturing/contracts';
import {h,MANIFEST,MEASURE,plate,reseal} from '../support/cad';

const good=MANIFEST,digests:Record<string,string>={'cad/plate.step':good.parts[0]!.file!.sha256,'cad/plate.py':good.parts[0]!.source!.sha256};
const policy=()=>JSON.parse(readFileSync('robotics/manufacturing/fixtures/cad-intake-policy-v1.json','utf8'));

test('CIN01: a sealed manifest whose files hash as declared has no problem',()=>{expect(checkCadManifest(good,digests)).toEqual([]);});
test('CIN01: the three schemas are loaded and sealed documents validate',()=>{expect(validateCadManifest(good)).toEqual([]);expect(validateCadMeasure(MEASURE)).toEqual([]);expect(validateCadPolicy(policy())).toEqual([]);});
test.each([
 ['a file with another hash',()=>[good,{...digests,'cad/plate.step':h('0')}],'CAD_FILE_HASH_MISMATCH','/parts/0/file/sha256'],
 ['a file that is not there',()=>[good,{'cad/plate.py':digests['cad/plate.py']}],'CAD_FILE_MISSING','/parts/0/file/path'],
 ['a source script with another hash',()=>[good,{...digests,'cad/plate.py':h('0')}],'CAD_SOURCE_HASH_MISMATCH','/parts/0/source/sha256'],
 ['a stale digest',()=>[{...good,id:'other'},digests],'DIGEST_MISMATCH','/digest'],
 ['the same revision with another file',()=>[reseal(m=>{m.parts.push({...m.parts[0],nodeId:'plate-2',file:{...m.parts[0].file,path:'cad/other.step',sha256:h('1')}});}),null],'CAD_REVISION_REUSED','/parts/1/revision'],
 ['a duplicate node',()=>[reseal(m=>{m.parts.push({...m.parts[0]});}),null],'CAD_NODE_DUPLICATE','/parts/1/nodeId'],
 ['a path that leaves the folder',()=>[reseal(m=>{m.parts[0].file.path='../secret.step';}),null],'CAD_PATH_OUTSIDE','/parts/0/file/path'],
 ['an absolute source path',()=>[reseal(m=>{m.parts[0].source.path='/etc/passwd';}),null],'CAD_PATH_OUTSIDE','/parts/0/source/path'],
 ['a parameter source that leaves the folder',()=>[reseal(m=>{m.parts[0].parameters[1].source.path='docs/../../secret';}),null],'CAD_PATH_OUTSIDE','/parts/0/parameters/1/source/path'],
 ['65 parts',()=>[reseal(m=>{m.parts=Array.from({length:65},(_,i)=>({...m.parts[0],nodeId:`p${i}`,partNumber:`PN-${i}`}));}),null],'CAD_LIMIT','/parts'],
] as [string,()=>unknown[],string,string][])('CIN01: %s is refused',(_,make,code,path)=>{const [doc,d]=make() as [unknown,Record<string,string>|null];expect(checkCadManifest(doc,d)).toContainEqual(expect.objectContaining({code,path,blocking:true}));});
test('a pinned or derived parameter without a source, and a make part without a file, fail the schema',()=>{
 for(const bad of [reseal(m=>{m.parts[0].parameters[1].source=null;}),reseal(m=>{m.parts[0].parameters[1].basis='derived';m.parts[0].parameters[1].source=null;}),
  reseal(m=>{m.parts[0].file=null;}),reseal(m=>{m.parts[0].declared=null;})])expect(checkCadManifest(bad,null).map(p=>p.code)).toContain('SCHEMA_INVALID');
 expect(checkCadManifest(reseal(m=>{m.parts[0]=plate({kind:'buy',file:null,declared:null,source:null});}),null)).toEqual([]);
});
test('a manifest id that could leave the package is refused',()=>{expect(checkCadManifest(reseal(m=>{m.id='../x';}),null).map(p=>p.code)).toContain('SCHEMA_INVALID');});
test('material and process stay null when the author leaves them null',()=>{expect(good.parts[0]!.material).toBeNull();expect(good.parts[0]!.process).toBeNull();expect(validateCadManifest(good)).toEqual([]);});
test('the policy carries the proposed values, each one assumed',()=>{
 const p=policy(),keys=['lengthToleranceMm','volumeToleranceFraction','axisToleranceRad','maxStepBytes','measureTimeoutS'];
 expect(keys.map(k=>p[k].value)).toEqual([0.01,1e-4,1e-4,2097152,60]);
 for(const k of keys)expect(p[k].source.kind,k).toBe('assumed');
});
