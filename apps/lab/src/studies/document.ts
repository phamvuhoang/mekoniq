// The engineering study document (ES-30…35): its type, its checks and its digest. It carries inputs, never a result.
import type {SourceRef} from '../shared/engineering';
import {hashJson} from '../twin/hash';
import {MODELS,inDomain,modelOf,paramOf,type ParamDecl,type StudyModel} from './models';
import {UNITS,convert,dimText,sameDim} from './units';
export type SourceKind=SourceRef['kind'];
export interface StudySource {kind:SourceKind;note?:string;refs?:SourceRef[];designPaths?:string[]}
export interface StudyParameter {value:number|null;unit:string;source:StudySource;range?:{min:number;max:number}}
export interface StudyRequirement {output:string;op:'<='|'>=';limit:string}
export interface EngineeringStudyV1 {schemaVersion:1;documentType:'engineering-study';id:string;revision:number;title:string;model:{id:string;version:string};
 parameters:Record<string,StudyParameter>;requirement?:StudyRequirement;draftedBy:'person'|'tool'}
export interface StudyProblem {code:string;path:string;detail:string}
export interface StudyCheck {study:EngineeringStudyV1|null;problems:StudyProblem[]}   // study is null exactly when there is a problem
export const MAX_STUDY_BYTES=64*1024;
const MAX_NOTE=500;
type Obj=Record<string,unknown>;
const isObj=(v:unknown):v is Obj=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const finite=(v:unknown):v is number=>Number.isFinite(v);
const KINDS:readonly unknown[]=['manufacturer','measured','derived','assumed'] satisfies SourceKind[];
// The same limits as SourceRef in engineering-component.schema.json.
export const isRef=(r:unknown):r is SourceRef=>isObj(r)&&KINDS.includes(r.kind)&&[r.documentId,r.revision,r.locator].every(v=>typeof v==='string'&&v.length>0&&v.length<=200)
 &&typeof r.contentSha256==='string'&&/^[0-9a-f]{64}$/.test(r.contentSha256)&&(r.uncertaintyAbs===undefined||finite(r.uncertaintyAbs)&&r.uncertaintyAbs>=0);
// ES-31: an assumed value says why in a note; every other kind cites at least one complete reference.
function isSource(s:unknown):boolean{
 if(!isObj(s)||!KINDS.includes(s.kind))return false;
 const {kind,note,refs,designPaths}=s;
 if(note!==undefined&&!(typeof note==='string'&&note.length<=MAX_NOTE))return false;
 if(refs!==undefined&&!(Array.isArray(refs)&&refs.every(isRef)))return false;
 if(designPaths!==undefined&&!(Array.isArray(designPaths)&&designPaths.every(p=>typeof p==='string')))return false;
 return kind==='assumed'?!!note?.trim():!!refs?.length;
}
// The first fault of one parameter, in the order unit, value, range, source.
function parameterFault({unit,value,range,source}:Obj,decl:ParamDecl):[code:string,field:string,detail:string]|null{
 const u=typeof unit==='string'?UNITS[unit]:undefined;
 if(!u)return ['UNIT_UNKNOWN','unit',`unit ${JSON.stringify(unit)} is not in the table`];
 if(!sameDim(u.dim,decl.dim))return ['UNIT_DIMENSION_MISMATCH','unit',`expected ${dimText(decl.dim)}, got ${dimText(u.dim)}`];
 const own=(x:number)=>convert(x,unit as string,decl.unit);   // into the unit of the function
 if(value!==null){
  if(!finite(value)||!finite(own(value)))return ['VALUE_NOT_FINITE','value','the value is not a finite number'];
  if(decl.numeric==='integer'&&!Number.isInteger(value))return ['VALUE_NOT_INTEGER','value','the value is not an integer'];
  if(!inDomain(decl.domain,own(value)))return ['VALUE_OUT_OF_DOMAIN','value','the value is outside the domain of the model'];
 }
 if(range!==undefined){
  if(decl.numeric==='integer')return ['RANGE_NOT_ALLOWED','range','an integer parameter takes no range'];
  const {min,max}:Obj=isObj(range)?range:{};
  if(!finite(value)||!finite(min)||!finite(max)||!(min<max&&min<=value&&value<=max)||![min,max].every(x=>finite(own(x))&&inDomain(decl.domain,own(x))))
   return ['RANGE_INVALID','range','a range needs a value, min < max around it, and both ends in the domain of the model'];
 }
 return isSource(source)?null:['SOURCE_INVALID','source','assumed needs a note; every other kind needs a complete SourceRef'];
}
export function checkStudy(raw:unknown,catalog:readonly StudyModel[]=MODELS):StudyCheck{
 const problems:StudyProblem[]=[],add=(code:string,path:string,detail=code)=>{problems.push({code,path,detail});};
 const done=():StudyCheck=>({study:problems.length?null:raw as EngineeringStudyV1,problems});
 if(!isObj(raw)){add('NOT_AN_OBJECT','');return done();}
 // ES-34: no unknown field on any level.
 const known=(v:unknown,fields:string,path:string)=>{if(isObj(v))for(const k of Object.keys(v))if(!fields.split(' ').includes(k))add('FIELD_UNKNOWN',`${path}/${k}`);};
 known(raw,'schemaVersion documentType id revision title model parameters requirement draftedBy','');
 known(raw.model,'id version','/model');
 const parameters=isObj(raw.parameters)?raw.parameters:{};
 for(const [name,p] of Object.entries(parameters)){
  const at=`/parameters/${name}`;known(p,'value unit source range',at);
  if(!isObj(p))continue;
  known(p.range,'min max',`${at}/range`);known(p.source,'kind note refs designPaths',`${at}/source`);
  const refs=isObj(p.source)?p.source.refs:undefined;
  if(Array.isArray(refs))refs.forEach((r,i)=>known(r,'kind documentId revision locator contentSha256 uncertaintyAbs',`${at}/source/refs/${i}`));
 }
 known(raw.requirement,'output op limit','/requirement');
 const field=(name:string,valid:boolean)=>{if(!valid)add('FIELD_INVALID',`/${name}`);};
 field('schemaVersion',raw.schemaVersion===1);
 field('documentType',raw.documentType==='engineering-study');
 field('id',typeof raw.id==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(raw.id));
 field('revision',Number.isSafeInteger(raw.revision)&&(raw.revision as number)>=1);
 field('title',typeof raw.title==='string'&&raw.title.length<=120);
 field('parameters',isObj(raw.parameters));
 field('draftedBy',raw.draftedBy==='person'||raw.draftedBy==='tool');
 const declared:Obj=isObj(raw.model)?raw.model:{},model=modelOf(declared.version as string,catalog);
 if(!model||declared.id!==model.id){add('MODEL_UNKNOWN','/model');return done();}
 for(const [name,p] of Object.entries(parameters)){
  const decl=paramOf(model,name),at=`/parameters/${name}`;
  if(!decl)add(`PARAMETER_UNKNOWN:${name}`,at);
  else if(!isObj(p))add('FIELD_INVALID',at);
  else{const fault=parameterFault(p,decl);if(fault)add(`${fault[0]}:${name}`,`${at}/${fault[1]}`,fault[2]);}
 }
 if(raw.requirement!==undefined){
  // ES-33: the limit is any declared parameter, input or limit, with the dimension of the output.
  const r:Obj=isObj(raw.requirement)?raw.requirement:{};
  const output=model.outputs.find(o=>o.name===r.output),limit=paramOf(model,r.limit as string);
  if(!output||!limit||!sameDim(output.dim,limit.dim)||r.op!=='<='&&r.op!=='>=')add('REQUIREMENT_INVALID','/requirement');
 }
 return done();
}
export function parseStudy(text:string,catalog?:readonly StudyModel[]):StudyCheck{
 const fail=(code:string):StudyCheck=>({study:null,problems:[{code,path:'',detail:code}]});
 if(new TextEncoder().encode(text).length>MAX_STUDY_BYTES)return fail('FILE_TOO_LARGE');
 let raw:unknown;
 try{raw=JSON.parse(text);}catch{return fail('JSON_INVALID');}
 return checkStudy(raw,catalog);
}
export const studyDigest=(s:EngineeringStudyV1):string=>hashJson(s);   // ES-35
