// One evaluation of a study (ES-40…45, ES-75): outputs, effective sources, the parameter level and the requirement check.
import type {MaturityLevel} from '../reports/calibration';
import type {SourceRef} from '../shared/engineering';
import {studyDigest,type EngineeringStudyV1,type SourceKind,type StudyProblem} from './document';
import {MODELS,modelOf,paramOf,type StudyModel} from './models';
import {convert} from './units';
export type RequirementStatus='tested'|'failed'|'not_run';
export type RequirementReason='NO_REQUIREMENT'|'MISSING_INPUT'|'OUTSIDE_MODEL_DOMAIN';
export interface Quantity {name:string;value:number;unit:string}
export interface RequirementResult {status:RequirementStatus;reason:RequirementReason|null;missing:string[];margin:{value:number;unit:string}|null}
export interface StudyResult {documentDigest:string;model:{id:string;version:string;constants:Quantity[]};outputs:Quantity[]|null;assumptions:string[];
 sources:{parameter:string;declared:SourceKind;effective:SourceKind}[];problems:StudyProblem[];level:MaturityLevel|null;requirement:RequirementResult}
export const KIND_ORDER:readonly SourceKind[]=['assumed','derived','manufacturer','measured'];   // lowest first
// ES-43: a derived value has no calibration record here, so it stays assumed.
export const LEVEL_OF_KIND:Readonly<Record<SourceKind,MaturityLevel>>={measured:'calibrated',manufacturer:'nominal',derived:'assumed',assumed:'assumed'};
const rank=(k:SourceKind)=>KIND_ORDER.indexOf(k);
// The highest kind the design gives this exact document (id, revision and bytes); -1 when it does not cite it.
const vouched=(r:SourceRef,design:readonly SourceRef[])=>design.reduce((top,d)=>
 d.documentId===r.documentId&&d.revision===r.revision&&d.contentSha256===r.contentSha256?Math.max(top,rank(d.kind)):top,-1);

// `values` are in the units of the function; `missing` are the function inputs without a value.
function checkRequirement({requirement:r}:EngineeringStudyV1,model:StudyModel,values:Readonly<Record<string,number>>,missing:string[],outputs:Quantity[]|null):RequirementResult{
 const notRun=(reason:RequirementReason,names:string[]=[]):RequirementResult=>({status:'not_run',reason,missing:names,margin:null});
 if(!r)return notRun('NO_REQUIREMENT');
 const limit=values[r.limit],absent=limit===undefined&&!missing.includes(r.limit)?[...missing,r.limit]:missing;
 if(limit===undefined||absent.length)return notRun('MISSING_INPUT',absent);
 const output=outputs?.find(o=>o.name===r.output);
 if(!output)return notRun('OUTSIDE_MODEL_DOMAIN');
 const bound=convert(limit,paramOf(model,r.limit)!.unit,output.unit),margin=r.op==='<='?bound-output.value:output.value-bound;
 return {status:margin>=0?'tested':'failed',reason:null,missing:[],margin:{value:margin,unit:output.unit}};
}

// Pure (ES-40). The document has passed checkStudy; designSources are the references the open design cites, empty without one.
export function evaluateStudy(document:EngineeringStudyV1,designSources:readonly SourceRef[],catalog:readonly StudyModel[]=MODELS):StudyResult{
 const model=modelOf(document.model.version,catalog);
 if(!model)throw new Error(`STUDY_MODEL_UNKNOWN:${document.model.version}`);
 const values:Record<string,number>={},sources:StudyResult['sources']=[],problems:StudyProblem[]=[];
 for(const {name,unit} of [...model.inputs,...model.limits]){
  const p=document.parameters[name];
  if(!p||p.value===null)continue;
  values[name]=convert(p.value,p.unit,unit);
  const {kind,refs=[]}=p.source;
  let effective=kind;
  if(kind!=='assumed'){
   // ES-75: every ref must be a document of the design, and none can raise the kind above what the design gives it.
   const at=refs.length?Math.min(...refs.map(r=>vouched(r,designSources))):-1;
   if(at<rank(kind)){
    effective=at<0?'assumed':KIND_ORDER[at]!;
    const code=`${at<0?'SOURCE_NOT_IN_DESIGN':'SOURCE_KIND_LOWERED'}:${name}`;
    problems.push({code,path:`/parameters/${name}/source`,detail:`declared ${kind}, effective ${effective}`});
   }
  }
  sources.push({parameter:name,declared:kind,effective});
 }
 // The level covers what was used: the function inputs and the limit of the requirement (ES-43); with no output there is none.
 const used=sources.filter(s=>s.parameter===document.requirement?.limit||model.inputs.some(p=>p.name===s.parameter));
 const missing=model.inputs.filter(p=>values[p.name]===undefined).map(p=>p.name);
 const computed=!missing.length&&model.constraints.every(c=>c.holds(values))
  ?model.compute(Object.fromEntries(model.inputs.map(p=>[p.name,values[p.name]!])),Object.fromEntries(model.constants.map(c=>[c.name,c.value]))):null;
 // Finite inputs can still overflow; a result that is not finite counts as no result.
 const outputs=computed&&Object.values(computed).every(Number.isFinite)?model.outputs.map(o=>({name:o.name,value:computed[o.name]!,unit:o.unit})):null;
 return {documentDigest:studyDigest(document),model:{id:model.id,version:model.version,constants:model.constants.map(({name,value,unit})=>({name,value,unit}))},
  outputs,assumptions:[...model.assumptions],sources,problems,
  level:outputs&&used.length?LEVEL_OF_KIND[KIND_ORDER[Math.min(...used.map(s=>rank(s.effective)))]!]:null,
  requirement:checkRequirement(document,model,values,missing,outputs)};
}
