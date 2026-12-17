// A study from the open design (ES-70…75): the part selection of the estimates, each scalar with its own unit and source.
import {DRIVEN_WHEELS,designSelection} from '../design/engineering-estimates';
import {componentDigest,type EngineeringArchiveFiles} from '../project/engineering-archive';
import type {EngineeringProject,Scalar,SourceRef} from '../shared/engineering';
import {canonicalJson} from '../twin/hash';
import {checkStudy,isRef,type EngineeringStudyV1,type StudyParameter,type StudyProblem} from './document';
import {KIND_ORDER} from './evaluate';
import {modelOf,paramOf} from './models';
import {UNITS,convert,sameDim} from './units';
const TITLES:Readonly<Record<string,string>>={drive:'Drive',energy:'Energy','stop-distance':'Stop distance'};
// Only the fields of SourceRef: a model blob has no schema, and checkStudy refuses any other field.
const bare=({kind,documentId,revision,locator,contentSha256,uncertaintyAbs}:SourceRef):SourceRef=>({kind,documentId,revision,locator,contentSha256,...uncertaintyAbs===undefined?{}:{uncertaintyAbs}});
const unique=(refs:readonly SourceRef[])=>{const by=new Map(refs.map(r=>[canonicalJson(r),r]));return [...by.keys()].sort().map(k=>by.get(k)!);};

// ES-75: every source the open design cites, found by shape in the components it uses and in their JSON model blobs.
export function designSources(archive:EngineeringArchiveFiles):SourceRef[]{
 const refs:SourceRef[]=[],used=new Set(archive.manifest.project.assembly.instances.map(i=>i.componentDigest));
 const walk=(v:unknown,depth=0)=>{
  if(!v||typeof v!=='object'||depth>60)return;
  if(isRef(v))refs.push(bare(v));
  for(const x of Object.values(v))walk(x,depth+1);
 };
 for(const c of archive.manifest.components){
  if(!used.has(componentDigest(c)))continue;
  walk(c);
  for(const m of c.models){
   const bytes=archive.files[`blobs/${m.digest}`];
   if(bytes)try{walk(JSON.parse(new TextDecoder().decode(bytes)));}catch{/* not JSON: it cites nothing */}
  }
 }
 return unique(refs);
}

export function studyFromDesign(project:EngineeringProject,archive:EngineeringArchiveFiles,modelVersion:string):{study:EngineeringStudyV1;problems:StudyProblem[]}{
 const model=modelOf(modelVersion);
 if(!model)throw new Error(`STUDY_MODEL_UNKNOWN:${modelVersion}`);
 const {problems:found,drive,energy}=designSelection(project,archive);
 const problems:StudyProblem[]=found.map(({code,path,detail})=>({code,path,detail})),parameters:Record<string,StudyParameter>={};
 // Each model takes only the names it declares.
 const put=(name:string,p:StudyParameter)=>{if(paramOf(model,name))parameters[name]=p;};
 // ES-74: a unit the function cannot take leaves the input missing.
 const unitFits=(name:string,unit:unknown,path:string)=>{
  const u=typeof unit==='string'?UNITS[unit]:undefined,decl=paramOf(model,name)!;
  if(u&&sameDim(u.dim,decl.dim))return true;
  problems.push({code:'DESIGN_UNIT_UNUSABLE',path,detail:`${name}: unit ${JSON.stringify(unit)}, expected ${decl.unit}`});
  return false;
 };
 // ES-71: the value keeps the unit and the source of its own scalar.
 const scalar=(name:string,{value,unit,source}:Scalar,path:string)=>{
  if(!paramOf(model,name)||!unitFits(name,unit,path))return;
  const designPaths=[path];
  put(name,{value,unit,source:!isRef(source)?{kind:'assumed',note:'SOURCE_UNREADABLE',designPaths}
   :{kind:source.kind,...source.kind==='assumed'?{note:'DESIGN_ASSUMPTION'}:{},refs:[bare(source)],designPaths}});
 };
 if(drive){
  // ES-72: a sum takes the lowest kind of its terms; a term without a readable source is assumed.
  if(paramOf(model,'massKg')&&drive.links.every(l=>unitFits('massKg',l.massKg.unit,l.path))){
   const sources=drive.links.map(l=>l.massKg.source),refs=unique(sources.filter(isRef).map(bare));
   const kind=KIND_ORDER[Math.min(...sources.map(s=>isRef(s)?KIND_ORDER.indexOf(s.kind):0))]??'assumed';
   put('massKg',{value:drive.links.reduce((n,l)=>n+convert(l.massKg.value,l.massKg.unit,'kg'),0),unit:'kg',
    source:{kind,...kind==='assumed'?{note:'SUM_OF_LINKS'}:{},refs,designPaths:drive.links.map(l=>l.path)}});
  }
  scalar('wheelRadiusM',drive.wheelRadiusM,`${drive.modelPath}/drive/wheelRadiusM`);
  put('drivenWheels',{value:DRIVEN_WHEELS,unit:'1',source:{kind:'assumed',note:'HARDCODED_IN:design/engineering-estimates.ts'}});   // ES-73
  scalar('gearRatio',drive.ratio,`${drive.modelPath}/transmission/ratio`);
  scalar('gearEfficiency',drive.efficiency,`${drive.modelPath}/transmission/efficiency`);
 }
 if(energy){
  // P11: the port states two bare numbers, so the midpoint is an assumption and they are not a range.
  const [low,high]=energy.voltageRangeV;
  put('volts',{value:(low+high)/2,unit:'V',source:{kind:'assumed',note:'MIDPOINT_OF_PORT_RANGE',designPaths:[`${energy.portPath}/voltageRangeV`]}});
  if(energy.capacityAh)scalar('ampHours',energy.capacityAh,`${energy.ratingPath}/capacityAh`);
  if(energy.usableFraction)scalar('usable',energy.usableFraction,`${energy.ratingPath}/usableFraction`);
 }
 const study:EngineeringStudyV1={schemaVersion:1,documentType:'engineering-study',id:`from-design-${model.id}`,revision:1,title:`${TITLES[model.id]} from the open design`,
  model:{id:model.id,version:model.version},parameters,requirement:{...model.defaultRequirement},draftedBy:'person'};
 // A design value the model cannot take (a zero mass, a usable fraction above 1) is a missing input, never a document that fails its own check.
 for(const {code,path} of checkStudy(study).problems){
  const name=path.split('/')[2]!;
  problems.push({code,path:parameters[name]?.source.designPaths?.[0]??path,detail:code});
  delete parameters[name];
 }
 return {study,problems};
}
