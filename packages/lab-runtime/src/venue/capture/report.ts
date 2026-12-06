// S-SCAN differences, survey states and the capture report (plan 04 Task 13, P17/P21/P24, spec 6.6, SC-04/05/21, SCN09/SCN10). Differences are looked for only inside
// the coverage: an element outside it is "not observed", never "missing". The report re-checks scale and check errors from its inputs; it never re-runs the slice.
// Not imported by any gateway module.
import {hashJson} from '../../v2/hash';
import {pointDistance,pointInPolygon,polygonsOverlap} from '../../v2/navigation2d/geometry';
import type {SurveyItem} from '../clearance';
import {admitVenue,type VenueSpatialModelV1} from '../contracts';
import {segmentDistance,signedArea,type P} from '../geometry';
import {sealCapture,validateCaptureMarks,validateCaptureReport,type CaptureManifestV1,type CaptureMarksV1,type CaptureSliceV1,type Ref,type SurveySetV1,type Vec2} from './contracts';
import {fitScale,type CaptureFit,type FitLine,type FrameFit} from './fit';
import {checkCaptureInputs,type CaptureIssue} from './intake';
import {OPENING_MATCH_M,surveyKey} from './revision';

type Venue=VenueSpatialModelV1;type Opening=Venue['levels'][number]['openings'][number];
export const DIFF_MIN_M=0.05,WALL_MATCH_M=1.0;
export type DifferenceKind='wall_shifted'|'wall_missing'|'wall_added'|'opening_width_changed'|'opening_missing'|'opening_added'|'obstacle_added'|'obstacle_missing';
export interface Difference{kind:DifferenceKind;designId:string|null;observedId:string|null;valueM:number|null;at:Vec2}
export type SurveyState='measured'|'scan_only'|'none';
export interface SurveyLine{key:string;state:SurveyState;distanceId:string|null;basis:string|null;at:Vec2;measure:string}
export const CAPTURE_REPORT_LIMITS=['LIMIT_HORIZONTAL_ONLY','LIMIT_ONE_LEVEL','LIMIT_ONE_MOMENT','LIMIT_HEIGHT_NOT_CHECKED','LIMIT_TOOL_NOT_CHECKED','LIMIT_THIN_OBJECTS','LIMIT_ROLES_SELF_DECLARED','LIMIT_NOT_SITE_SURVEY'] as const;
export interface CaptureReportV1{schemaVersion:1;documentType:'venue-capture-report';accepted:false;synthetic:boolean;generator:string|null;
 identity:{manifest:{id:string;digest:string};survey:Ref&{supersedes:Ref|null};marks:(Ref&{supersedes:Ref|null})|null;previewSlice:string|null;finalSlice:string|null;basedOn:Ref;revision:Ref|null;tool:{name:string;version:string;lockDigest:string}};
 claims:{form:'point_cloud'|'parametric';tool:CaptureManifestV1['tool'];capture:CaptureManifestV1['capture'];declared:CaptureManifestV1['declared'];instrument:SurveySetV1['instrument']};
 scale:{factor:number;calibration:FitLine[];declared:CaptureFit['declared']}|null;
 check:{lines:FitLine[];maxCheckErrorM:number;instrumentM:number;errorBandM:number;limitM:number;basis:'derived'|'assumed'}|null;
 frame:FrameFit|null;
 coverage:{declaredBy:'scan_slice'|'operator';cellM:number|null;observedPct:number;sliceBandM:[number,number]|null;thresholds:{occupiedMinPoints:number;floorMinPoints:number}|null}|null;
 differences:Difference[]|null;survey:{previousDigest:string;lines:SurveyLine[]}|null;
 issues:CaptureIssue[];limits:string[];notRechecked:string[];digest:string}

const r4=(v:number)=>{const r=Math.round(v*1e4)/1e4;return r===0?0:r;};
const centre=(ps:readonly (readonly number[])[]):Vec2=>[r4(ps.reduce((s,p)=>s+p[0]!,0)/ps.length),r4(ps.reduce((s,p)=>s+p[1]!,0)/ps.length)];
const mid=(o:Opening):Vec2=>centre(o.segment);
/** The coverage test of the clearance check (Task 11) without the sliced band; a revision without coverage was observed everywhere. */
const covered=(v:Venue)=>(q:P)=>!v.coverage||v.coverage.regions.some(r=>pointInPolygon(q,r.outer as P[])&&!r.holes.some(h=>pointInPolygon(q,h as P[])));

/** P21. Sorted by kind, then by the design id (else the observed id). */
export function diffRevisions(base:Venue,observed:Venue):Difference[]{
 const t=Math.max(observed.capture?.errorBandM??0,DIFF_MIN_M),inside=covered(observed),B=base.levels[0]!,O=observed.levels[0]!,out:Difference[]=[];
 const add=(kind:DifferenceKind,designId:string|null,observedId:string|null,valueM:number|null,at:Vec2)=>out.push({kind,designId,observedId,valueM,at});
 for(const w of B.walls){
  const seen=(w.polygon as P[]).filter(inside);if(!seen.length)continue;
  const near=seen.map(v=>{const d=O.walls.map(o=>({id:o.id,d:pointDistance(v,o.polygon as P[])})).sort((a,b)=>a.d-b.d)[0];return {v,id:d?.id??null,d:d?.d??Infinity};});
  if(near.every(n=>n.d>WALL_MATCH_M)){add('wall_missing',w.id,null,null,[r4(seen[0]![0]),r4(seen[0]![1])]);continue;}
  const worst=near.reduce((m,n)=>n.d>m.d?n:m);
  if(worst.d>t)add('wall_shifted',w.id,worst.id,r4(worst.d),[r4(worst.v[0]),r4(worst.v[1])]);
 }
 for(const o of O.walls)if((o.polygon as P[]).every(v=>B.walls.every(w=>pointDistance(v,w.polygon as P[])>WALL_MATCH_M)))add('wall_added',null,o.id,null,centre(o.polygon));
 const pick=(o:Opening,among:Opening[])=>among.map(x=>({x,d:Math.hypot(mid(x)[0]-mid(o)[0],mid(x)[1]-mid(o)[1])})).filter(x=>x.d<=OPENING_MATCH_M).sort((a,b)=>a.d-b.d)[0]?.x??null;
 for(const o of B.openings){const m=pick(o,O.openings);
  if(!m){if(inside(mid(o)))add('opening_missing',o.id,null,null,mid(o));}
  else if(Math.abs(m.clearWidthM.value-o.clearWidthM.value)>t)add('opening_width_changed',o.id,m.id,r4(m.clearWidthM.value-o.clearWidthM.value),mid(o));}
 for(const o of O.openings)if(!pick(o,B.openings))add('opening_added',null,o.id,null,mid(o));
 for(const o of B.obstacles)if(!O.obstacles.some(x=>polygonsOverlap(o.polygon as P[],x.polygon as P[]))&&inside(centre(o.polygon)))add('obstacle_missing',o.id,null,null,centre(o.polygon));
 for(const o of O.obstacles)if(!B.obstacles.some(x=>polygonsOverlap(o.polygon as P[],x.polygon as P[])))add('obstacle_added',null,o.id,null,centre(o.polygon));
 const id=(d:Difference)=>d.designId??d.observedId??'';
 return out.sort((a,b)=>a.kind<b.kind?-1:a.kind>b.kind?1:id(a)<id(b)?-1:id(a)>id(b)?1:0);
}

/** P17, L13: measured when a distance answers the item; scan only when the observed revision shows it; nothing yet otherwise. */
export function surveyStates(previous:SurveyItem[],survey:SurveySetV1,observed:Venue|null):SurveyLine[]{
 const inside=observed?covered(observed):null;
 return previous.map(s=>{
  const key=surveyKey(s),at:Vec2=[s.at[0],s.at[1]],line={key,at,measure:s.measure},d=survey.distances.find(x=>x.answers===key);
  if(d)return {...line,state:'measured',distanceId:d.id,basis:'measured'};
  if(observed&&s.openingId!==null){const o=observed.levels[0]!.openings.find(x=>segmentDistance(at,x.segment[0] as P,x.segment[1] as P)<=OPENING_MATCH_M);if(o)return {...line,state:'scan_only',distanceId:null,basis:o.clearWidthM.basis};}
  if(observed&&s.openingId===null&&inside!(at))return {...line,state:'scan_only',distanceId:null,basis:observed.capture?.basis??null};
  return {...line,state:'none',distanceId:null,basis:null};
 }) as SurveyLine[];
}

const refOf=(x:{id:string;revision:number;digest:string})=>({id:x.id,revision:x.revision,digest:x.digest});
const area=(v:Venue)=>Math.abs(signedArea(v.levels[0]!.outline as P[]));
export function buildCaptureReport(i:{manifest:CaptureManifestV1;survey:SurveySetV1;marks:CaptureMarksV1|null;preview:CaptureSliceV1|null;final:CaptureSliceV1|null;fit:CaptureFit|null;frame:FrameFit|null;
 base:Venue;observed:Venue|null;previous:{digest:string;survey:SurveyItem[]}|null;issues:CaptureIssue[];lockDigest:string}):CaptureReportV1{
 const {manifest:m,survey:s,marks,fit,observed:obs,final}=i;
 const generator=obs?.capture?.generator??final?.generator??i.preview?.generator??m.generator??null,synthetic=generator!==null;
 const cov=fit?obs?.coverage??(final?.coverage?{declaredBy:'scan_slice' as const,cellM:final.coverage.cellM,regions:final.coverage.regions}:null):null;
 const observedPct=final?.coverage?final.coverage.observedAreaM2/final.coverage.outlineAreaM2*100
  :obs&&cov?cov.regions.reduce((a,r)=>a+Math.abs(signedArea(r.outer as P[]))-r.holes.reduce((h,x)=>h+Math.abs(signedArea(x as P[])),0),0)/area(obs)*100:0;
 return sealCapture<CaptureReportV1>({schemaVersion:1,documentType:'venue-capture-report',accepted:false,synthetic,generator,
  identity:{manifest:{id:m.id,digest:m.digest},survey:{...refOf(s),supersedes:s.supersedes},marks:marks?{...refOf(marks),supersedes:marks.supersedes}:null,
   previewSlice:i.preview?.digest??null,finalSlice:final?.digest??null,basedOn:refOf(i.base),revision:fit&&obs?refOf(obs):null,tool:{name:'mekoniq-venue-capture',version:'1',lockDigest:i.lockDigest}},
  claims:{form:m.form,tool:m.tool,capture:m.capture,declared:m.declared,instrument:s.instrument},
  scale:fit?{factor:fit.scale,calibration:fit.calibration,declared:fit.declared}:null,
  check:fit?{lines:fit.check,maxCheckErrorM:fit.maxCheckErrorM,instrumentM:fit.instrumentM,errorBandM:fit.errorBandM,limitM:fit.limitM,basis:fit.basis}:null,
  frame:fit?i.frame:null,
  coverage:cov?{declaredBy:cov.declaredBy,cellM:cov.cellM,observedPct:Math.round(observedPct*10)/10,sliceBandM:(obs?.capture?.sliceBandM??(final?[final.band.low,final.band.high]:null)) as [number,number]|null,thresholds:final?.thresholds??null}:null,
  differences:fit&&obs?diffRevisions(i.base,obs):null,
  survey:i.previous?{previousDigest:i.previous.digest,lines:surveyStates(i.previous.survey,s,obs)}:null,
  issues:i.issues,limits:[...CAPTURE_REPORT_LIMITS,...synthetic?['LIMIT_SYNTHETIC']:[],...cov?.declaredBy==='operator'?['LIMIT_COVERAGE_DECLARED']:[]],notRechecked:['slice','coverage']});
}

/** SCN10. Empty means the report matches its inputs. Never re-runs Python: the slice and the coverage are not re-checked (P24). */
export function verifyCaptureReport(i:{report:unknown;manifest:unknown;survey:unknown;marks:unknown;observed:unknown|null;files:Record<string,{sha256:string;bytes:number}|null>}):string[]{
 const out=new Set<string>(),inputs=checkCaptureInputs({manifest:i.manifest,survey:i.survey,files:i.files});
 for(const x of inputs.issues)if(x.severity==='blocking')out.add(x.code);
 if(validateCaptureReport(i.report).length){out.add('REPORT_INVALID');return [...out];}
 const r=i.report as CaptureReportV1,m=inputs.manifest,s=inputs.survey,same=(a:unknown,b:unknown)=>hashJson(a)===hashJson(b);
 // P24: the marks and the revision are read as documents (schema and the digest recomputed from their content), never by the digest they declare; every one the report names must be given
 if(r.identity.marks&&i.marks==null)out.add('REPORT_INPUT_MISSING:marks');
 if(r.identity.revision&&i.observed==null)out.add('REPORT_INPUT_MISSING:revision');
 const marksBad=i.marks!=null&&validateCaptureMarks(i.marks).length>0,obsBad=i.observed!=null&&admitVenue(i.observed).issues.some(x=>x.code==='VENUE_SCHEMA_INVALID'||x.code==='VENUE_DIGEST_MISMATCH');
 if(marksBad)out.add('MARKS_INVALID');if(obsBad)out.add('REVISION_INVALID');
 const marks=marksBad?null:i.marks as CaptureMarksV1|null,obs=obsBad?null:i.observed as Venue|null;
 if(m&&!same(r.identity.manifest,{id:m.id,digest:m.digest}))out.add('REPORT_IDENTITY_MISMATCH:manifest');
 if(s&&!same(r.identity.survey,{...refOf(s),supersedes:s.supersedes}))out.add('REPORT_IDENTITY_MISMATCH:survey');
 if(marks&&(!r.identity.marks||!same(r.identity.marks,{...refOf(marks),supersedes:marks.supersedes})))out.add('REPORT_IDENTITY_MISMATCH:marks');
 if(r.identity.revision&&obs&&!same(r.identity.revision,refOf(obs)))out.add('REPORT_IDENTITY_MISMATCH:revision');
 if(!r.identity.revision&&obs)out.add('REPORT_IDENTITY_MISMATCH:revision');
 // the reference pins of checkMarks that need no slice: the marks were made on this manifest, survey set and design (and on the preview the report names)
 if(marks&&m&&s){const stale=(k:string,ok:boolean)=>{if(!ok)out.add(`MARKS_STALE:${k}`);};
  stale('manifest',same(marks.manifest,{id:m.id,digest:m.digest}));stale('survey',same(marks.survey,refOf(s)));stale('basedOn',same(marks.basedOn,r.identity.basedOn));
  if(r.identity.previewSlice)stale('slice',marks.slice.digest===r.identity.previewSlice);}
 if(r.check&&r.scale&&marks&&m&&s){
  let fit:CaptureFit|null=null;try{fit=fitScale(s,marks,m.declared);}catch(e){out.add(`REPORT_FIT_MISMATCH:${(e as Error).message}`);}
  if(fit){
   if(fit.scale!==r.scale.factor)out.add('REPORT_FIT_MISMATCH:factor');
   const mine=new Map([...fit.calibration,...fit.check].map(l=>[l.distanceId,l])),theirs=[...r.scale.calibration,...r.check.lines];
   for(const l of theirs)if(!same(l,mine.get(l.distanceId)??null))out.add(`REPORT_FIT_MISMATCH:line:${l.distanceId}`);
   for(const id of mine.keys())if(!theirs.some(l=>l.distanceId===id))out.add(`REPORT_FIT_MISMATCH:line:${id}`);
   if(fit.errorBandM!==r.check.errorBandM)out.add('REPORT_FIT_MISMATCH:errorBandM');
   if(fit.basis!==r.check.basis)out.add('REPORT_FIT_MISMATCH:basis');
  }
 }
 if(r.check&&obs?.capture){if(obs.capture.errorBandM!==r.check.errorBandM)out.add('REPORT_REVISION_MISMATCH:errorBandM');if(obs.capture.basis!==r.check.basis)out.add('REPORT_REVISION_MISMATCH:basis');}
 return [...out];
}
