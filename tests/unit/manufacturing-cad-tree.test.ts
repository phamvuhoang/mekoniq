import {describe,expect,test} from 'vitest';
import {readFile} from 'node:fs/promises';
import {cadTreeFromAssembly,checkCadTree,SERVE_REF_KINDS,serveReferenceTree} from '../../packages/lab-runtime/src/engineering/manufacturing/cad-tree';
import {sealMfg,type CadTreeV1} from '../../packages/lab-runtime/src/engineering/manufacturing/contracts';

const FIXTURE='robotics/manufacturing/fixtures/serve-cad-ref-v1.json';
const node=(nodeId:string,parentNodeId:string|null,extra:Partial<CadTreeV1['nodes'][number]>={})=>({nodeId,parentNodeId,partNumber:'P-'+nodeId,revision:'A',qty:1,kind:'make' as const,componentDigest:null,instanceIds:[],file:null,material:null,process:null,supplier:null,...extra});
const tree=(nodes:CadTreeV1['nodes'])=>sealMfg<CadTreeV1>({schemaVersion:1,documentType:'cad-tree',id:'t',revision:1,origin:{kind:'cad_export',tool:'test',project:{id:'p',revision:1},assemblyDigest:'a'.repeat(64)},nodes});
const codes=(t:CadTreeV1)=>checkCadTree(t).map(p=>p.code);

describe('reference CAD tree',()=>{
 test('reproduces the committed fixture',async()=>{
  const t=await serveReferenceTree('.');
  expect(JSON.stringify(t,null,2)+'\n').toBe(await readFile(FIXTURE,'utf8'));
 });
 test('merges identical instances',async()=>{
  const t=await serveReferenceTree('.');
  expect(t.nodes).toHaveLength(7);
  expect(t.nodes[0]!.nodeId).toBe('serve');
  const tray=t.nodes.find(n=>n.nodeId==='tray')!;
  expect(tray.qty).toBe(3);expect(tray.instanceIds).toEqual(['tray-1','tray-2','tray-3']);
  expect(t.nodes.find(n=>n.nodeId==='wheel')!.kind).toBe('buy');
  expect(SERVE_REF_KINDS).toEqual({wheel:'buy',caster:'buy',lidar:'buy'});
  expect(checkCadTree(t)).toEqual([]);
 });
 test('nulls are never guessed',async()=>{
  for(const n of (await serveReferenceTree('.')).nodes)expect([n.file,n.material,n.process,n.supplier]).toEqual([null,null,null,null]);
 });
 test('the origin is the assembly',async()=>{
  const t=await serveReferenceTree('.');
  expect(t.origin).toMatchObject({kind:'reference_from_assembly',tool:'author-serve-cad-ref',project:{id:'serve-serve-3d',revision:1}});
  expect(cadTreeFromAssembly).toBeTypeOf('function');
 });
});

describe('invalid trees',()=>{
 const root=node('serve',null,{kind:'assembly'});
 test.each([
  ['unknown parent',[root,node('a','nope')]],
  ['cycle',[root,node('a','b'),node('b','a')]],
  ['duplicate nodeId',[root,node('a','serve'),node('a','serve')]],
  ['two roots',[root,node('other',null)]],
  ['zero qty',[root,node('a','serve',{qty:0})]],
  ['relative escape',[root,node('a','serve',{file:{path:'../x.step',sha256:'b'.repeat(64),format:'step'}})]],
  ['absolute path',[root,node('a','serve',{file:{path:'/etc/x',sha256:'b'.repeat(64),format:'step'}})]],
 ])('%s',(_,nodes)=>{const c=codes(tree(nodes));expect(c.length).toBeGreaterThan(0);expect(new Set(c)).toEqual(new Set(['CAD_TREE_INVALID']));});
});
