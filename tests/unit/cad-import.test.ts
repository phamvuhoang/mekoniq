/* eslint-disable @typescript-eslint/no-explicit-any -- tests edit documents into shapes the types forbid */
import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {importCad,type CadExportManifestV1} from '../../packages/lab-runtime/src/engineering/manufacturing/cad-import';
import {checkCadTree} from '../../packages/lab-runtime/src/engineering/manufacturing/cad-tree';
import {validateCadTree,type CadTreeV1} from '../../packages/lab-runtime/src/engineering/manufacturing/contracts';
import {bracket,digestsFor,FULL_COVER,h,manifestOf,reseal,tray,TRAY_AND_BRACKET} from '../support/cad';

const base=JSON.parse(readFileSync('robotics/manufacturing/fixtures/serve-cad-ref-v1.json','utf8')) as CadTreeV1;
const run=(m:CadExportManifestV1,b:CadTreeV1=base)=>importCad(b,m,digestsFor(m));
const ok=(m:CadExportManifestV1,b:CadTreeV1=base)=>{const r=run(m,b);if(!r.ok)throw new Error(JSON.stringify(r.problems));return r;};
const problems=(m:CadExportManifestV1,b:CadTreeV1=base)=>{const r=run(m,b);if(r.ok)throw new Error('expected a refusal');return r.problems;};
const node=(t:CadTreeV1,id:string)=>t.nodes.find(n=>n.nodeId===id)!;

test('CIN02: tray gets its file and a bracket is added; the tree stays a reference tree',()=>{
 const r=ok(TRAY_AND_BRACKET);
 expect(node(r.tree,'tray').file).toEqual(TRAY_AND_BRACKET.parts[0]!.file);expect(node(r.tree,'tray').instanceIds).toEqual(['tray-1','tray-2','tray-3']);
 expect(node(r.tree,'lidar-bracket')).toMatchObject({componentDigest:null,instanceIds:[],kind:'make',qty:1,parentNodeId:'serve',supplier:null});
 expect(r.tree.origin).toEqual({...base.origin,tool:'import-cad'});expect(r.tree.origin.kind).toBe('reference_from_assembly');expect(r.tree.id).toBe('serve-cad-poc-v1');
 expect(r.tree.nodes.map(n=>n.nodeId)).toEqual([...base.nodes.map(n=>n.nodeId),'lidar-bracket']);
 expect(r.report).toEqual([{nodeId:'tray',status:'filled'},{nodeId:'lidar-bracket',status:'added'}]);
 expect(validateCadTree(r.tree)).toEqual([]);expect(checkCadTree(r.tree)).toEqual([]);
});
test('CIN02: the same inputs give the same bytes and the base tree is untouched',()=>{
 const before=JSON.stringify(base);expect(JSON.stringify(run(TRAY_AND_BRACKET))).toBe(JSON.stringify(run(TRAY_AND_BRACKET)));expect(JSON.stringify(base)).toBe(before);
});
test('CIN02: new nodes are appended by nodeId whatever the manifest order is',()=>{
 const m=manifestOf([{...bracket,nodeId:'zeta',partNumber:'Z',file:{...bracket.file!,path:'cad/z.step',sha256:h('8')}},bracket,tray],{id:'serve-cad-poc-v1'});
 expect(ok(m).tree.nodes.slice(base.nodes.length).map(n=>n.nodeId)).toEqual(['lidar-bracket','zeta']);
});
test('CIN02: null in the manifest leaves null in the tree, and a value is copied',()=>{
 expect(node(ok(TRAY_AND_BRACKET).tree,'tray')).toMatchObject({material:null,process:null,supplier:null});
 expect(node(ok(reseal(m=>{m.parts[0].material='AA5052';m.parts[0].revision='B';},TRAY_AND_BRACKET)).tree,'tray')).toMatchObject({material:'AA5052',revision:'B'});
});
test.each([['qty',(p:any)=>{p.qty=4;}],['partNumber',(p:any)=>{p.partNumber='MKQ-OTHER';}],['kind',(p:any)=>{p.kind='buy';p.file=null;p.declared=null;}],
 ['instanceIds',(p:any)=>{p.instanceIds=['tray-1'];}],['parentNodeId',(p:any)=>{p.parentNodeId='chassis';}]] as [string,(p:any)=>void][])('CIN02: an existing node whose %s differs is refused, not overwritten',(field,mutate)=>{expect(problems(reseal(m=>mutate(m.parts[0]),TRAY_AND_BRACKET))).toContainEqual(expect.objectContaining({code:'CAD_NODE_MISMATCH',path:`/parts/0/${field}`}));});
test('a new node under an unknown parent, or with no parent, is refused',()=>{
 for(const parent of ['nowhere',null])expect(problems(reseal(m=>{m.parts[1].parentNodeId=parent;},TRAY_AND_BRACKET))).toContainEqual(expect.objectContaining({code:'CAD_PARENT_UNKNOWN',path:'/parts/1/parentNodeId'}));
});
test('CIN02: a synthetic manifest that covers every make and assembly node gives a cad_export tree',()=>{
 const r=ok(FULL_COVER);expect(r.tree.origin.kind).toBe('cad_export');expect(r.tree.origin.tool).toBe('import-cad');expect(validateCadTree(r.tree)).toEqual([]);
 expect(ok(manifestOf(FULL_COVER.parts.slice(1),{id:'serve-cad-full-v1'})).tree.origin.kind).toBe('reference_from_assembly');
});
test('a base node that already has this revision with another file is refused',()=>{
 const first=ok(TRAY_AND_BRACKET).tree,second=reseal(m=>{m.revision=2;m.parts[0].file.sha256=h('9');},TRAY_AND_BRACKET);
 expect(problems(second,first)).toContainEqual(expect.objectContaining({code:'CAD_REVISION_REUSED',path:'/parts/0/revision'}));
 expect(ok(reseal(m=>{m.revision=2;m.parts[0].file.sha256=h('9');m.parts[0].revision='B';},TRAY_AND_BRACKET),first).tree.digest).not.toBe(first.digest);
});
test('the new tree may not take the id and revision of its base',()=>{expect(problems(reseal(m=>{m.id=base.id;m.revision=base.revision;},TRAY_AND_BRACKET))).toContainEqual(expect.objectContaining({code:'CAD_TREE_ID_REUSED'}));});
test('a broken base tree or manifest is returned as it is',()=>{
 expect(problems(TRAY_AND_BRACKET,{...base,id:'edited'}).map(p=>p.code)).toEqual(['DIGEST_MISMATCH']);
 const r=importCad(base,TRAY_AND_BRACKET,{});expect(r.ok).toBe(false);expect(r.ok?[]:r.problems.map(p=>p.code)).toContain('CAD_FILE_MISSING');
});
/** Two new nodes, x and y, under the parents given, declared in the order given. */
const pair=(parents:{x:string;y:string},order:('x'|'y')[])=>manifestOf(order.map((id,i)=>({...bracket,nodeId:id,parentNodeId:parents[id],partNumber:`PN-${id}`,file:{...bracket.file!,path:`cad/${id}.step`,sha256:h(String(i+7))},source:null})),{id:'serve-cad-poc-v1'});
test('a new node may hang under another new node, whatever the manifest order is',()=>{
 for(const order of [['x','y'],['y','x']] as ('x'|'y')[][]){
  const r=ok(pair({x:'serve',y:'x'},order));expect(node(r.tree,'x').parentNodeId).toBe('serve');expect(node(r.tree,'y').parentNodeId).toBe('x');expect(checkCadTree(r.tree)).toEqual([]);
 }
});
test('new nodes that are their own ancestors are refused',()=>{
 for(const m of [pair({x:'x',y:'serve'},['x','y']),pair({x:'y',y:'x'},['x','y'])])expect(problems(m).map(p=>p.code)).toContain('CAD_TREE_INVALID');
});
test('review: one part number and revision cannot name two files anywhere in the tree',()=>{
 const first=ok(TRAY_AND_BRACKET).tree,copy=(sha256:string)=>manifestOf([{...tray,nodeId:'tray-copy',instanceIds:[],qty:1,file:{path:'cad/tray-copy.step',sha256,format:'step'},source:null,parameters:[]}],{id:'serve-cad-copy-v1'});
 expect(problems(copy(h('9')),first)).toContainEqual(expect.objectContaining({code:'CAD_REVISION_REUSED',path:'/parts/0/revision'}));
 expect(node(ok(copy(tray.file!.sha256),first).tree,'tray-copy').revision).toBe('A');
});
