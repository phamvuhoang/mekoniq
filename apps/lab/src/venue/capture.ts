// S-SCAN capture marking in the browser (plan 04 Task 17, P20): the person marks both ends of each survey distance and a few anchors on the preview slice, and the page
// seals that as a venue-capture-marks document (the same digest the source CLI computes). Scale and check errors are the CLI's, never computed here. Also: the unknown
// layer (outline minus the observed regions) and the drawing rules of a scan-born draft.
import {canonicalJson,sha256Hex} from '../twin/hash';
import {addDoor,sealVenue,type P,type Venue} from './model';

export const JSON_LIMIT=4*1024*1024,PNG_LIMIT=16*1024*1024;
export interface SliceDoc{pass:'preview'|'final';manifest:{id:string;digest:string};image:{path:string;sha256:string;widthPx:number;heightPx:number};grid:{unitsPerPx:number;unit:'scan'|'m';origin:P};generator:string|null;digest:string}
export interface SurveyDoc{id:string;revision:number;digest:string;distances:{id:string;label:string;valueM:number;role:'calibration'|'check';answers?:string}[]}
export interface MarkSession{slice:SliceDoc;survey:SurveyDoc|null;pairs:Record<string,{a:P|null;b:P|null}>;anchors:{id:string;scan:P|null;venue:P|null}[]}
export type CaptureFileKind='slice'|'survey'|'marks'|'capture_report'|'venue'|'readiness_report';
const KINDS:Record<string,CaptureFileKind>={'venue-capture-slice':'slice','survey-measurement-set':'survey','venue-capture-marks':'marks','venue-capture-report':'capture_report','venue-spatial-model':'venue','venue-readiness-report':'readiness_report'};
export function classifyCaptureFile(doc:unknown):CaptureFileKind|null{const t=(doc as {documentType?:unknown}|null)?.documentType;return typeof t==='string'?KINDS[t]??null:null;}

const r=(v:number,d:number)=>{const k=10**d,x=Math.round(v*k)/k;return x===0?0:x;};
export const pxToScan=(s:SliceDoc,px:P):P=>{const k=s.grid.unitsPerPx,[ox,oy]=s.grid.origin;return [r(ox+px[0]*k,6),r(oy+(s.image.heightPx-px[1])*k,6)];};
export const scanToPx=(s:SliceDoc,p:P):P=>{const k=s.grid.unitsPerPx,[ox,oy]=s.grid.origin;return [r((p[0]-ox)/k,6),r(s.image.heightPx-(p[1]-oy)/k,6)];};
const done=(p:P|null):p is P=>!!p&&p.every(Number.isFinite);

/** What still stops the export, by code; empty means the marks can be sealed. */
export function marksReady(m:MarkSession,design:Venue|null):string[]{
 if(!m.survey)return ['MARKS_SURVEY_REQUIRED',...design?.kind==='as_designed'?[]:['MARKS_DESIGN_REQUIRED']];
 const out:string[]=[];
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
