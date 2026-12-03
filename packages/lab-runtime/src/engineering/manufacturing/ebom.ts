// R7.1 EBOM (spec 5.1, 5.2): mechanical nodes from the CAD tree plus the electrical lines of the R5 bundle. The R5 mechanical lines (from the assembly) only serve the
// CAD ↔ assembly drift check. A CAD node an electrical device realises (HW-B hub wheels are the wheels) leaves the EBOM so nothing is counted twice.
import type {ElectricalBundleV1} from '../electrical/contracts';
import {checkCadTree} from './cad-tree';
import {cmp,problem,type CadTreeV1,type EbomLine,type MbomPlanV1,type Problem} from './contracts';

const ELECTRICAL=/^(eld|mate|wire)\//;
const sameIds=(a:readonly string[],b:readonly string[])=>a.length===b.length&&[...a].sort(cmp).every((x,i)=>x===[...b].sort(cmp)[i]);

export function buildEbom(tree:CadTreeV1,bundle:ElectricalBundleV1,realisedBy:MbomPlanV1['realisedBy']):{lines:EbomLine[];problems:Problem[]}{
 const invalid=checkCadTree(tree);
 if(invalid.length)return {lines:[],problems:invalid};
 const problems:Problem[]=[],drift=(path:string,d:string)=>problems.push(problem('CAD_ASSEMBLY_MISMATCH',path,d));
 if(tree.origin.assemblyDigest!==bundle.inputs.assemblyDigest)drift('/origin/assemblyDigest',`tree is for assembly ${tree.origin.assemblyDigest.slice(0,8)}, the candidate for ${bundle.inputs.assemblyDigest.slice(0,8)}`);
 const mech=bundle.bom.lines.filter(l=>!ELECTRICAL.test(l.lineId)),matched=new Set<string>();
 tree.nodes.forEach((n,i)=>{
  if(n.componentDigest===null)return;
  const l=mech.find(m=>m.componentDigest===n.componentDigest&&!matched.has(m.lineId));
  if(!l)return drift(`/nodes/${i}`,`${n.nodeId}: no assembly line for component ${n.componentDigest.slice(0,8)}`);
  matched.add(l.lineId);
  if(l.qty!==n.qty||!sameIds(l.instanceIds,n.instanceIds))drift(`/nodes/${i}`,`${n.nodeId}: qty ${n.qty} [${n.instanceIds.join(',')}] but the assembly has ${l.qty} [${l.instanceIds.join(',')}]`);
 });
 for(const l of mech)if(!matched.has(l.lineId))drift(`/bom/${l.lineId}`,`assembly line ${l.lineId} has no CAD node`);
 const electrical:EbomLine[]=bundle.bom.lines.filter(l=>ELECTRICAL.test(l.lineId)).map(l=>({ebomLineId:l.lineId,origin:'electrical',partNumber:l.sku,componentId:l.componentId,componentDigest:l.componentDigest,
  kind:l.lineId.startsWith('eld/')?'device':l.lineId.startsWith('mate/')?'connector':'wire',qty:l.qty,price:l.price,instanceIds:[...l.instanceIds],realises:null}));
 const realised=new Set<string>(),seenNode=new Set<string>(),seenLine=new Set<string>();
 realisedBy.forEach((r,i)=>{
  if(seenNode.has(r.cadNodeId)||seenLine.has(r.ebomLineId))return void problems.push(problem('MBOM_INVALID',`/realisedBy/${i}`,`${r.cadNodeId} → ${r.ebomLineId}: a node or a line may appear in realisedBy only once`));
  seenNode.add(r.cadNodeId);seenLine.add(r.ebomLineId);
  const n=tree.nodes.find(x=>x.nodeId===r.cadNodeId),e=electrical.find(x=>x.ebomLineId===r.ebomLineId);
  if(!n||!e)return void problems.push(problem('MBOM_LINE_UNKNOWN',`/realisedBy/${i}`,`${n?'':`CAD node ${r.cadNodeId} `}${e?'':`EBOM line ${r.ebomLineId} `}not found`.trim()));
  if(n.qty!==e.qty)return void problems.push(problem('REALISATION_QTY_MISMATCH',`/realisedBy/${i}`,`${r.cadNodeId} qty ${n.qty} but ${r.ebomLineId} qty ${e.qty}`));
  realised.add(n.nodeId);e.realises='cad/'+n.nodeId;
 });
 const cad:EbomLine[]=tree.nodes.filter(n=>!realised.has(n.nodeId)).map(n=>({ebomLineId:'cad/'+n.nodeId,origin:'cad',partNumber:n.partNumber,componentId:null,componentDigest:n.componentDigest,
  kind:n.kind,qty:n.qty,price:null,instanceIds:[...n.instanceIds],realises:null}));
 return {lines:[...cad.sort((a,b)=>cmp(a.ebomLineId,b.ebomLineId)),...electrical.sort((a,b)=>cmp(a.ebomLineId,b.ebomLineId))],problems};
}
