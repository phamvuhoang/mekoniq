// S-SCAN capture marking in the browser (plan 04 Task 17, P20): the person marks both ends of each survey distance and a few anchors on the preview slice, and the page
// seals that as a venue-capture-marks document (the same digest the source CLI computes). Scale and check errors are the CLI's, never computed here. Also: the unknown
// layer (outline minus the observed regions) and the drawing rules of a scan-born draft.
import {canonicalJson,sha256Hex} from '../twin/hash';
import {addDoor,sealVenue,type P,type Venue} from './model';

export const JSON_LIMIT=4*1024*1024,PNG_LIMIT=16*1024*1024;
export interface SliceDoc{pass:'preview'|'final';manifest:{id:string;digest:string};image:{path:string;sha256:string;widthPx:number;heightPx:number};grid:{unitsPerPx:number;unit:'scan'|'m';origin:P};generator:string|null;digest:string}
export interface SurveyDoc{id:string;revision:number;digest:string;distances:{id:string;label:string;valueM:number;role:'calibration'|'check';answers?:string}[]}
type Ref={id:string;revision:number;digest:string};
/** madeOn: the survey set and design in use when the first point was made (stampMarks); points are never sealed under others (fix-0cf75f79). */
export interface MarkSession{slice:SliceDoc;survey:SurveyDoc|null;pairs:Record<string,{a:P|null;b:P|null}>;anchors:{id:string;scan:P|null;venue:P|null}[];madeOn?:{survey:Ref|null;design:Ref|null}|null}
export type CaptureFileKind='slice'|'survey'|'marks'|'capture_report'|'venue'|'readiness_report';
const KINDS:Record<string,CaptureFileKind>={'venue-capture-slice':'slice','survey-measurement-set':'survey','venue-capture-marks':'marks','venue-capture-report':'capture_report','venue-spatial-model':'venue','venue-readiness-report':'readiness_report'};
export function classifyCaptureFile(doc:unknown):CaptureFileKind|null{const t=(doc as {documentType?:unknown}|null)?.documentType;return typeof t==='string'?KINDS[t]??null:null;}

const r=(v:number,d:number)=>{const k=10**d,x=Math.round(v*k)/k;return x===0?0:x;};
export const pxToScan=(s:SliceDoc,px:P):P=>{const k=s.grid.unitsPerPx,[ox,oy]=s.grid.origin;return [r(ox+px[0]*k,6),r(oy+(s.image.heightPx-px[1])*k,6)];};
export const scanToPx=(s:SliceDoc,p:P):P=>{const k=s.grid.unitsPerPx,[ox,oy]=s.grid.origin;return [r((p[0]-ox)/k,6),r(s.image.heightPx-(p[1]-oy)/k,6)];};
const done=(p:P|null):p is P=>!!p&&p.every(Number.isFinite);

const ref=(v:Ref|null|undefined):Ref|null=>v?{id:v.id,revision:v.revision,digest:v.digest}:null;
const same=(a:Ref|null,b:Ref|null)=>a?.id===b?.id&&a?.revision===b?.revision&&a?.digest===b?.digest;
const hasPoints=(m:MarkSession)=>Object.values(m.pairs).some(q=>q.a||q.b)||m.anchors.some(a=>a.scan||a.venue);
/** Call before writing a point: while nothing is marked, the session follows its inputs; once something is, it remembers them. A null input is bound on a later write. */
export function stampMarks(m:MarkSession,design:Venue|null):void{
 const now={survey:ref(m.survey),design:ref(design)};
 m.madeOn=!hasPoints(m)||!m.madeOn?now:{survey:m.madeOn.survey??now.survey,design:m.madeOn.design??now.design};
}
/** Points made on another survey set or design than the ones open now. While this is not empty the points are locked: only reopening those inputs or clearing them helps. */
export const marksStale=(m:MarkSession,design:Venue|null):string[]=>hasPoints(m)&&m.madeOn?[...m.madeOn.survey&&!same(m.madeOn.survey,ref(m.survey))?['MARKS_STALE:survey']:[],...m.madeOn.design&&!same(m.madeOn.design,ref(design))?['MARKS_STALE:basedOn']:[]]:[];
/** The design's content matches its digest under the sealVenue convention; a design that does not is never a basedOn. */
export const venueSealed=(v:Venue):boolean=>typeof v?.digest==='string'&&sealVenue(v).digest===v.digest;
/** What still stops the export, by code; empty means the marks can be sealed. */
export function marksReady(m:MarkSession,design:Venue|null):string[]{
 const stale=marksStale(m,design);
 if(!m.survey)return [...stale,'MARKS_SURVEY_REQUIRED',...design?.kind==='as_designed'?[]:['MARKS_DESIGN_REQUIRED']];
 const out:string[]=[...stale];
 for(const d of m.survey.distances){const p=m.pairs[d.id];if(!p||!done(p.a)||!done(p.b))out.push(`MARKS_PAIR_MISSING:${d.id}`);}
 if(m.anchors.length<3)out.push('MARKS_ANCHORS_TOO_FEW');
 for(const a of m.anchors)if(!done(a.scan)||!done(a.venue))out.push(`MARKS_ANCHOR_INCOMPLETE:${a.id}`);
 if(design?.kind!=='as_designed')out.push('MARKS_DESIGN_REQUIRED');
 return out;
}
/** One sealed VenueCaptureMarksV1, pairs in the order of the survey set. */
export async function sealMarks(m:MarkSession,design:Venue,id:string,revision=1):Promise<Record<string,unknown>>{
 const missing=marksReady(m,design);if(missing.length)throw new Error(missing[0]);
 const s=m.survey!,body={schemaVersion:1,documentType:'venue-capture-marks',id,revision,supersedes:null,manifest:{id:m.slice.manifest.id,digest:m.slice.manifest.digest},
  survey:{id:s.id,revision:s.revision,digest:s.digest},slice:{digest:m.slice.digest},basedOn:{id:design.id,revision:design.revision,digest:design.digest},
  pairs:s.distances.map(d=>({distanceId:d.id,a:m.pairs[d.id]!.a!,b:m.pairs[d.id]!.b!})),anchors:m.anchors.map(a=>({id:a.id,scan:a.scan!,venue:a.venue!}))};
 return {...body,digest:sha256Hex(new TextEncoder().encode(canonicalJson(body)))};
}

const isP=(p:unknown)=>Array.isArray(p)&&p.length===2&&p.every(n=>typeof n==='number'&&Number.isFinite(n));
const digestOf=(d:Record<string,unknown>)=>{const {digest:_,...b}=d;void _;return sha256Hex(new TextEncoder().encode(canonicalJson(b)));};
/** The source checkMarks rule (lab-runtime venue/capture/intake.ts) in the browser, plus the file's own digest: [] means the marks belong to these inputs. */
export function checkMarksDoc(doc:unknown,ctx:{slice:SliceDoc;survey:SurveyDoc|null;design:Venue|null}):string[]{
 const m=doc as {documentType?:unknown;schemaVersion?:unknown;digest?:unknown;manifest?:{id:string;digest:string};survey?:Ref;slice?:{digest:string};basedOn?:Ref;pairs?:{distanceId:string;a:P;b:P}[];anchors?:{id:string;scan:P;venue:P}[]};
 if(!m||m.documentType!=='venue-capture-marks'||m.schemaVersion!==1||typeof m.digest!=='string'||!m.manifest||!m.survey||!m.slice||!m.basedOn||!Array.isArray(m.pairs)||!Array.isArray(m.anchors)
  ||!m.pairs.every(x=>typeof x?.distanceId==='string'&&isP(x.a)&&isP(x.b))||!m.anchors.every(x=>typeof x?.id==='string'&&isP(x.scan)&&isP(x.venue)))return ['MARKS_INVALID'];
 if(digestOf(m as Record<string,unknown>)!==m.digest)return ['MARKS_DIGEST_MISMATCH'];
 const {slice,survey,design}=ctx,out:string[]=[];
 if(m.manifest.id!==slice.manifest.id||m.manifest.digest!==slice.manifest.digest)out.push('MARKS_STALE:manifest');
 if(!same(ref(m.survey),ref(survey)))out.push('MARKS_STALE:survey');
 if(m.slice.digest!==slice.digest)out.push('MARKS_STALE:slice');
 if(!same(ref(m.basedOn),ref(design)))out.push('MARKS_STALE:basedOn');
 if(design&&design.kind!=='as_designed')out.push('MARKS_BASE_NOT_DESIGN');
 if(survey){const ids=new Set(survey.distances.map(d=>d.id)),paired=new Set(m.pairs.map(x=>x.distanceId));
  for(const x of m.pairs)if(!ids.has(x.distanceId))out.push(`MARKS_PAIR_UNKNOWN:${x.distanceId}`);
  for(const d of survey.distances)if(!paired.has(d.id))out.push(`MARKS_PAIR_MISSING:${d.id}`);}
 return out;
}
export const scanBorn=(v:Venue|null):boolean=>!!v?.capture;
const ring=(pts:readonly P[],toPx:(p:P)=>P)=>`M${pts.map(p=>toPx(p).map(n=>r(n,2)).join(' ')).join(' L')} Z`;
/** d of a <path fill-rule="evenodd">: the outline, then each observed outer ring (cut out), then each hole (unknown again). */
export function unknownPath(outline:readonly P[],coverage:NonNullable<Venue['coverage']>,toPx:(p:P)=>P):string{
 return [ring(outline,toPx),...coverage.regions.map(g=>ring(g.outer as P[],toPx)),...coverage.regions.flatMap(g=>g.holes.map(h=>ring(h as P[],toPx)))].join(' ');
}
/** A door on a scan-born draft: its width is the traced segment, its basis the scan's; neither is typed by the person. */
export const addScanDoor=(v:Venue,a:P,b:P):Venue=>addDoor(v,a,b,r(Math.hypot(b[0]-a[0],b[1]-a[1]),4),v.capture!.basis);
/** One more observed rectangle, only when the coverage is declared by a person (a parametric capture); a scan slice's coverage is not drawn by hand. */
export function addCoverageRect(v:Venue,a:P,b:P):Venue{
 if(v.coverage?.declaredBy!=='operator')throw new Error('COVERAGE_NOT_OPERATOR');
 const [x0,x1]=[Math.min(a[0],b[0]),Math.max(a[0],b[0])].map(n=>r(n,4)) as P,[y0,y1]=[Math.min(a[1],b[1]),Math.max(a[1],b[1])].map(n=>r(n,4)) as P;
 return sealVenue({...v,coverage:{...v.coverage,regions:[...v.coverage.regions,{outer:[[x0,y0],[x1,y0],[x1,y1],[x0,y1]],holes:[]}]}});
}
