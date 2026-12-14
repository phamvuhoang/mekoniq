// The engineering studies page (ES-80…92): the state and the events; studies/study-view.ts builds the HTML. No document, no window.
// An edit is a copy of the document that passed checkStudy; a refused one leaves the old document and shows its code next to the box.
import {evidenceLadder} from '../reports/ladder';
import {ladderStripHtml} from '../reports/ladder-view';
import type {EngineeringArchiveFiles} from '../project/engineering-archive';
import type {EngineeringProject} from '../shared/engineering';
import {checkStudy,type EngineeringStudyV1,type StudyParameter,type StudyProblem} from '../studies/document';
import {evaluateStudy,type StudyResult} from '../studies/evaluate';
import {designSources,studyFromDesign} from '../studies/from-design';
import {modelOf,paramOf} from '../studies/models';
import {sampleStudy} from '../studies/samples';
import {seekBoundary,sensitivity,type SeekResult} from '../studies/sensitivity';
import {noteText,studiesPageHtml,type StudyViewState} from '../studies/study-view';

type Design={project:EngineeringProject;archive:EngineeringArchiveFiles};
const num=(text:string)=>text.trim()?Number(text):null;   // an empty box is a missing input, never zero; other text gives NaN, which the check refuses

export class StudiesWorkspace {
 private doc=sampleStudy('drive-v1');
 private origin:StudyViewState['origin']='sample';
 private seek:Record<string,SeekResult>={};
 private fieldErrors:Record<string,string>={};
 private pendingRange:Record<string,{min:string;max:string}>={};
 private importProblems:StudyProblem[]=[];
 private designProblems:StudyProblem[]=[];
 constructor(private readonly rerender:()=>void,readonly download:(name:string,data:string|Blob)=>void,private readonly design:()=>Design|null){}
 study():EngineeringStudyV1 {return this.doc;}
 result():StudyResult {return evaluateStudy(this.doc,this.sources());}
 fieldError(parameter:string):string|null {return this.fieldErrors[parameter]??null;}
 private sources(){const d=this.design();return d?designSources(d.archive):[];}
 html():string {
  const sources=this.sources(),result=evaluateStudy(this.doc,sources);
  return studiesPageHtml({modelVersion:this.doc.model.version,origin:this.origin,study:this.doc,result,sensitivity:sensitivity(this.doc,sources),
   seek:this.seek,fieldErrors:this.fieldErrors,pendingRange:this.pendingRange,importProblems:this.importProblems,designProblems:this.designProblems,
   ladderHtml:ladderStripHtml(evidenceLadder('study',{result}),{testid:'study-ladder'})});
 }
 private open(doc:EngineeringStudyV1,origin:StudyViewState['origin'],designProblems:StudyProblem[]=[]):void {
  this.doc=doc;this.origin=origin;this.designProblems=designProblems;this.seek={};this.fieldErrors={};this.pendingRange={};this.importProblems=[];
  this.rerender();
 }
 private fromDesign():void {
  const version=this.doc.model.version,d=this.design();
  if(d){const {study,problems}=studyFromDesign(d.project,d.archive,version);return this.open(study,'design',problems);}
  this.open({...sampleStudy(version),id:`from-design-${this.doc.model.id}`,title:'From the open design',parameters:{}},'design');
 }
 click(action:string,value?:string):void {
  if(action==='study-sample')this.open(sampleStudy(this.doc.model.version),'sample');
  else if(action==='study-from-design')this.fromDesign();
  else if(action==='study-seek'&&value){this.seek={...this.seek,[value]:seekBoundary(this.doc,value)};this.rerender();}
 }
 change(id:string,value:string):void {
  if(id==='study-model'){if(modelOf(value))this.open(sampleStudy(value),'sample');return;}
  const [,field,name]=/^study-(p|slide|min|max|note)-(\w+)$/.exec(id)??[];
  const decl=name?paramOf(modelOf(this.doc.model.version)!,name):undefined;
  if(!field||!name||!decl)return;
  const old=this.doc.parameters[name];
  let next:StudyParameter=old?structuredClone(old):{value:null,unit:decl.unit,source:{kind:'assumed',note:'ENTERED_ON_PAGE'}};
  if(field==='note'){
   if(old?.source.kind!=='assumed')return;
   next.source.note=value;
  }else if(field==='min'||field==='max'){
   const typed=this.pendingRange[name]??{min:String(old?.range?.min??''),max:String(old?.range?.max??'')},ends={...typed,[field]:value};
   const min=num(ends.min),max=num(ends.max);
   this.pendingRange[name]=ends;
   if(min===null&&max===null){if(!old)return this.commit(name,null);delete next.range;}
   else if(min===null||max===null)return this.refuse(name,`RANGE_INCOMPLETE:${name}`);
   else next.range={min,max};
  }else{
   const x=num(value);
   if(x===null&&!old)return this.commit(name,null);
   if(old&&x!==old.value){
    // ES-83, P14: a changed value is no longer the sourced value, nor the one a note of the Lab describes (noteText translates only those codes).
    const {kind,note=''}=old.source;
    if(kind!=='assumed'||noteText(note)!==note)next.source={kind:'assumed',note:'EDITED_ON_PAGE'};
   }
   next={...next,value:x};
   if(x===null)delete next.range;
  }
  this.commit(name,next);
 }
 private refuse(name:string,code:string):void {this.fieldErrors[name]=code;this.rerender();}
 /** `next` null: there was nothing and nothing was typed. */
 private commit(name:string,next:StudyParameter|null):void {
  if(next){
   const doc={...this.doc,parameters:{...this.doc.parameters,[name]:next}},[problem]=checkStudy(doc).problems;
   if(problem)return this.refuse(name,problem.code);
   this.doc=doc;this.seek={};
  }
  delete this.fieldErrors[name];delete this.pendingRange[name];
  this.rerender();
 }
 async file(_f:File):Promise<void> {}   // Task 10
}
