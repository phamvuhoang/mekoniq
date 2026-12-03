// R7.1 MBOM (spec 4.2): a hand-written plan that splits the EBOM into sub-assemblies. The machine only checks coverage: every EBOM line is consumed by exactly one
// sub-assembly (explicit id or a declared prefix), and every id the plan names exists.
import type {ElectricalBundleV1} from '../electrical/contracts';
import {problem,type CadTreeV1,type EbomLine,type MbomPlanV1,type Problem} from './contracts';

export const subassembliesOf=(m:MbomPlanV1)=>[...m.subassemblies,m.finalAssembly];

export function checkMbom(mbom:MbomPlanV1,tree:CadTreeV1,bundle:ElectricalBundleV1,ebom:readonly EbomLine[]):{assignment:Map<string,string>;problems:Problem[]}{
 const problems:Problem[]=[],assignment=new Map<string,string>(),ids=new Set(ebom.map(l=>l.ebomLineId));
 const d=bundle.inputs.design;
 if(mbom.design.id!==d.id||mbom.design.revision!==d.revision)problems.push(problem('MBOM_DESIGN_MISMATCH','/design',`plan is for ${mbom.design.id}@${mbom.design.revision}, the candidate is ${d.id}@${d.revision}`));
 if(mbom.cadTree.id!==tree.id||mbom.cadTree.revision!==tree.revision)problems.push(problem('MBOM_DESIGN_MISMATCH','/cadTree',`plan is for ${mbom.cadTree.id}@${mbom.cadTree.revision}, the tree is ${tree.id}@${tree.revision}`));
 const subs=subassembliesOf(mbom),seenSub=new Set<string>(),seenStep=new Set<string>();
 subs.forEach((s,i)=>{
  if(seenSub.has(s.id))problems.push(problem('MBOM_INVALID',`/subassemblies/${i}`,`duplicate sub-assembly ${s.id}`));seenSub.add(s.id);
  for(const st of s.steps){if(seenStep.has(st.id))problems.push(problem('MBOM_INVALID',`/subassemblies/${i}/steps`,`duplicate step ${st.id}`));seenStep.add(st.id);}
  s.consumes.forEach((c,j)=>{
   const path=`/subassemblies/${i}/consumes/${j}`,lines='ebomLineId' in c?(ids.has(c.ebomLineId)?[c.ebomLineId]:[]):ebom.filter(l=>l.ebomLineId.startsWith(c.ebomLinePrefix)).map(l=>l.ebomLineId);
   if(!lines.length)return void problems.push(problem('MBOM_LINE_UNKNOWN',path,`${'ebomLineId' in c?c.ebomLineId:c.ebomLinePrefix+'*'} matches no EBOM line`));
   for(const l of lines){const had=assignment.get(l);if(had!==undefined)problems.push(problem('MBOM_LINE_DUPLICATED',path,`${l} is consumed by ${had} and ${s.id}`));else assignment.set(l,s.id);}
  });
 });
 for(const l of ebom)if(!assignment.has(l.ebomLineId))problems.push(problem('MBOM_LINE_UNCONSUMED','/subassemblies',`${l.ebomLineId} is consumed by no sub-assembly`));
 mbom.knownGaps.forEach((g,i)=>{if(!ids.has(g.ebomLineId))problems.push(problem('MBOM_LINE_UNKNOWN',`/knownGaps/${i}`,`${g.ebomLineId} is not an EBOM line`));});
 return {assignment,problems};
}
