// R7.1 CadTreeV1 (spec 4.1): a tool-neutral CAD tree. Until Serve has CAD, the reference tree is generated from the Lab assembly the R5 compile resolves,
// one node per mechanical BOM line; every field nobody knows (file, material, process, supplier) is null and never guessed.
import {readFile} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {resolveAssembly} from '../assembly';
import type {ComponentRevision,EngineeringProject,ResolvedAssembly} from '../contracts';
import {cmp,problem,sealMfg,type CadNode,type CadTreeV1,type Problem} from './contracts';

/** Which reference nodes are bought rather than made: an authoring decision of the reference tree, not something the assembly knows. */
export const SERVE_REF_KINDS:Record<string,'make'|'buy'>={wheel:'buy',caster:'buy',lidar:'buy'};
export const SERVE_REF_FIXTURE='robotics/simulation-mujoco/fixtures/serve-tray-v1';

export function cadTreeFromAssembly(input:{project:{id:string;revision:number};resolved:ResolvedAssembly;components:Record<string,ComponentRevision>;kinds:Record<string,'make'|'buy'>}):CadTreeV1{
 const children:CadNode[]=input.resolved.bom.lines.map(l=>{
  const nodeId=l.componentId.replace(/^serve-/,'');
  return {nodeId,parentNodeId:'serve',partNumber:'MKQ-SRV-'+nodeId.toUpperCase(),revision:'A',qty:l.qty,kind:input.kinds[nodeId]??'make',componentDigest:l.componentDigest,
   instanceIds:[...l.instanceIds].sort(cmp),file:null,material:null,process:null,supplier:null};
 }).sort((a,b)=>cmp(a.nodeId,b.nodeId));
 const root:CadNode={nodeId:'serve',parentNodeId:null,partNumber:'MKQ-SRV',revision:'A',qty:1,kind:'assembly',componentDigest:null,instanceIds:[],file:null,material:null,process:null,supplier:null};
 return sealMfg<CadTreeV1>({schemaVersion:1,documentType:'cad-tree',id:'serve-cad-ref-v1',revision:1,
  origin:{kind:'reference_from_assembly',tool:'author-serve-cad-ref',project:input.project,assemblyDigest:input.resolved.assemblyDigest},nodes:[root,...children]});
}

/** The committed reference tree, from the same project and components the R5 compile reads (tests/support/electrical.ts shippedContext). */
export async function serveReferenceTree(repoRoot:string):Promise<CadTreeV1>{
 const json=async(f:string)=>JSON.parse(await readFile(join(repoRoot,SERVE_REF_FIXTURE,f),'utf8'));
 const project=await json('serve-3d-project.json') as EngineeringProject,parts=await json('serve-3d-components.json') as {components:Record<string,ComponentRevision>;models:Record<string,Record<string,unknown>>};
 const {resolved,problems}=resolveAssembly(project,parts.components,{models:parts.models});
 if(!resolved)throw new Error('SERVE_PROJECT_UNRESOLVED '+JSON.stringify(problems.slice(0,3)));
 return cadTreeFromAssembly({project:{id:project.id,revision:project.revision},resolved,components:parts.components,kinds:SERVE_REF_KINDS});
}

/** Structural rules the schema cannot say. A file path is a trust boundary (`--files DIR` reads it), so it must stay relative and inside. */
export function checkCadTree(tree:CadTreeV1):Problem[]{
 const out:Problem[]=[],bad=(i:number,d:string)=>out.push(problem('CAD_TREE_INVALID',`/nodes/${i}`,d));
 const ids=new Map<string,number>();
 tree.nodes.forEach((n,i)=>{if(ids.has(n.nodeId))bad(i,`duplicate nodeId ${n.nodeId}`);else ids.set(n.nodeId,i);});
 const roots=tree.nodes.filter(n=>n.parentNodeId===null);
 if(roots.length!==1)bad(0,`${roots.length} root nodes; exactly one is needed`);
 tree.nodes.forEach((n,i)=>{
  if(!Number.isInteger(n.qty)||n.qty<1)bad(i,`qty ${n.qty} is not a positive integer`);
  if(n.parentNodeId!==null&&!ids.has(n.parentNodeId))bad(i,`unknown parent ${n.parentNodeId}`);
  if(n.file&&(isAbsolute(n.file.path)||n.file.path.includes('\\')||n.file.path.split('/').includes('..')))bad(i,`file path ${n.file.path} must be relative and stay inside the files directory`);
  const seen=new Set<string>();let p:string|null=n.nodeId;
  while(p!==null&&ids.has(p)){if(seen.has(p)){bad(i,`cycle through ${p}`);break;}seen.add(p);p=tree.nodes[ids.get(p)!]!.parentNodeId;}
 });
 return out;
}
