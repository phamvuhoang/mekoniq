// One-at-a-time sensitivity, the "measure first" list and the boundary search (ES-50…55, ES-60…62).
import type {SourceRef} from '../shared/engineering';
import type {EngineeringStudyV1,SourceKind} from './document';
import {evaluateStudy,type Quantity,type RequirementReason,type RequirementStatus} from './evaluate';
import {MODELS,modelOf,type StudyModel} from './models';
export interface EndResult {status:RequirementStatus;reason:RequirementReason|null;margin:number|null;outputs:Quantity[]|null}
// Group 1: an end of the range changes the result of the requirement check or leaves the domain of the model. Group 2: the rest.
export interface SensitivityRow {parameter:string;unit:string;effective:SourceKind;group:1|2;atMin:EndResult;atMax:EndResult;swing:number|null;
 outputSwings:{name:string;value:number|null;unit:string}[]}
export interface Sensitivity {method:'one_at_a_time';basis:{kind:'margin'|'output';name:string;unit:string}|null;ranked:SensitivityRow[];measureFirst:string[];unranged:string[]}
export type SeekResult={status:'found';value:number;unit:string}|{status:'met_at_both_ends'}|{status:'not_met_at_both_ends'}
 |{status:'multiple_boundaries';count:number;first:number;unit:string}|{status:'outside_domain'}
 |{status:'not_available';reason:'NO_REQUIREMENT'|'NO_RANGE'|'MISSING_INPUT'};
export const SEEK_POINTS=64;
export const SEEK_ROUNDS=60;
const withValue=(d:EngineeringStudyV1,name:string,value:number):EngineeringStudyV1=>({...d,parameters:{...d.parameters,[name]:{...d.parameters[name]!,value}}});
const distance=(a:number|null,b:number|null)=>a===null||b===null?null:Math.abs(b-a);

export function sensitivity(document:EngineeringStudyV1,designSources:readonly SourceRef[],catalog:readonly StudyModel[]=MODELS):Sensitivity{
 const base=evaluateStudy(document,designSources,catalog),model=modelOf(document.model.version,catalog)!;
 const params=[...model.inputs,...model.limits],has=(name:string)=>(document.parameters[name]?.value??null)!==null;
 const unranged=params.filter(p=>p.numeric==='real'&&has(p.name)&&!document.parameters[p.name]!.range).map(p=>p.name);
 if(!model.inputs.every(p=>has(p.name)))return {method:'one_at_a_time',basis:null,ranked:[],measureFirst:[],unranged};
 // The margin ranks when there is one; otherwise the first output of the model.
 const r=document.requirement,target=r&&has(r.limit)?model.outputs.find(o=>o.name===r.output):undefined,{name,unit}=target??model.outputs[0]!;
 const basis={kind:target?'margin' as const:'output' as const,name,unit};
 const end=(parameter:string,x:number):EndResult=>{
  const {requirement:q,outputs}=evaluateStudy(withValue(document,parameter,x),designSources,catalog);
  return {status:q.status,reason:q.reason,margin:q.margin?.value??null,outputs};
 };
 const measure=(e:EndResult)=>target?e.margin:e.outputs?.[0]!.value??null;
 const ranked=params.flatMap(({name:parameter}):SensitivityRow[]=>{
  const p=document.parameters[parameter];
  if(!p?.range)return [];
  const atMin=end(parameter,p.range.min),atMax=end(parameter,p.range.max);
  // Every function input has a value here, so no outputs means the end is outside the domain of the model (ES-55).
  const one=[atMin,atMax].some(e=>!e.outputs||e.status!==base.requirement.status||e.reason!==base.requirement.reason);
  return [{parameter,unit:p.unit,effective:base.sources.find(s=>s.parameter===parameter)!.effective,group:one?1:2,atMin,atMax,
   swing:distance(measure(atMin),measure(atMax)),
   outputSwings:model.outputs.map((o,i)=>({name:o.name,value:distance(atMin.outputs?.[i]!.value??null,atMax.outputs?.[i]!.value??null),unit:o.unit}))}];
 });
 // ES-51, ES-55: group; an unknown swing first; then the larger swing; then the name.
 ranked.sort((a,b)=>a.group-b.group||Number(b.swing===null)-Number(a.swing===null)||(b.swing??0)-(a.swing??0)||(a.parameter<b.parameter?-1:1));
 return {method:'one_at_a_time',basis,ranked,measureFirst:ranked.filter(x=>x.effective==='assumed'||x.effective==='derived').map(x=>x.parameter),unranged};
}

export function seekBoundary(document:EngineeringStudyV1,parameter:string,catalog:readonly StudyModel[]=MODELS):SeekResult{
 const unavailable=(reason:'NO_REQUIREMENT'|'NO_RANGE'|'MISSING_INPUT'):SeekResult=>({status:'not_available',reason});
 if(!document.requirement)return unavailable('NO_REQUIREMENT');
 const p=document.parameters[parameter];
 if(!p?.range)return unavailable('NO_RANGE');
 // The sources do not move the margin, so none are passed.
 const check=(d:EngineeringStudyV1)=>evaluateStudy(d,[],catalog).requirement;
 if(check(document).reason==='MISSING_INPUT')return unavailable('MISSING_INPUT');
 // Is the requirement met at x? null: there is no margin there, x is outside the domain of the model.
 const met=(x:number)=>{const m=check(withValue(document,parameter,x)).margin;return m&&m.value>=0;};
 const {min,max}=p.range,last=SEEK_POINTS-1;
 // The last point is max itself: the formula can land one ulp above it, outside the domain.
 const points=Array.from({length:SEEK_POINTS},(_,i)=>i<last?min+(max-min)*i/last:max),signs=points.map(met);
 if(signs.includes(null))return {status:'outside_domain'};
 const changes=signs.flatMap((s,i)=>i&&s!==signs[i-1]?[i]:[]),first=changes[0];
 if(first===undefined)return {status:signs[0]?'met_at_both_ends':'not_met_at_both_ends'};
 let lo=points[first-1]!,hi=points[first]!;
 for(let round=0;round<SEEK_ROUNDS;round++){
  const mid=(lo+hi)/2,s=met(mid);
  if(s===null)return {status:'outside_domain'};
  if(s===signs[first-1])lo=mid;else hi=mid;
 }
 const value=(lo+hi)/2;
 return changes.length===1?{status:'found',value,unit:p.unit}:{status:'multiple_boundaries',count:changes.length,first:value,unit:p.unit};
}
