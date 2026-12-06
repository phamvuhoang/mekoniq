// S-SCAN input checks (plan 04 Task 2, spec SC-10/11/14/20/21): re-hash the files, read the licences, count the roles, pin the marks to what they were made on.
// Never throws: everything wrong is an issue. Not imported by any gateway module.
import {validateCaptureManifest,validateCaptureMarks,validateSurveySet,type CaptureManifestV1,type CaptureMarksV1,type CaptureSliceV1,type Problem,type SurveySetV1} from './contracts';

export interface CaptureIssue{code:string;severity:'blocking'|'warning';subject:string|null;detail:string}
export const CAPTURE_LIMITS={maxBytes:1073741824,maxPointsBinary:20_000_000,maxPointsAscii:2_000_000,minCalibration:2,minCheck:3,maxCoverageVertices:20_000} as const;
export const NONCOMMERCIAL=/(^|[^a-z])nc([^a-z]|$)|non-?commercial|research[ -]only/i;
export const blocking=(issues:CaptureIssue[])=>issues.filter(i=>i.severity==='blocking');
const B=(code:string,subject:string|null,detail:string):CaptureIssue=>({code,severity:'blocking',subject,detail});
const W=(code:string,subject:string|null,detail:string):CaptureIssue=>({code,severity:'warning',subject,detail});
const invalid=(code:string,ps:Problem[])=>ps.map(p=>B(code,p.path,p.detail));
const dupes=(xs:string[])=>[...new Set(xs.filter((x,i)=>xs.indexOf(x)!==i))];

/** files: what the CLI measured on disk for each manifest path; null when the file is absent. */
export function checkCaptureInputs(i:{manifest:unknown;survey:unknown;files:Record<string,{sha256:string;bytes:number}|null>}):{manifest:CaptureManifestV1|null;survey:SurveySetV1|null;issues:CaptureIssue[]}{
 const issues:CaptureIssue[]=[];
 const mp=validateCaptureManifest(i.manifest),manifest=mp.length?null:i.manifest as CaptureManifestV1;issues.push(...invalid('CAPTURE_MANIFEST_INVALID',mp));
 if(manifest){
  for(const f of manifest.files){
   const d=i.files[f.path]??null;
   if(!d)issues.push(B('CAPTURE_FILE_MISSING',f.path,'the manifest names a file that is not in the capture folder'));
   else if(d.sha256!==f.sha256||d.bytes!==f.bytes)issues.push(B('CAPTURE_FILE_HASH_MISMATCH',f.path,`file on disk is ${d.bytes} bytes sha256 ${d.sha256}; the manifest says ${f.bytes} bytes sha256 ${f.sha256}`));
   else if(d.bytes>CAPTURE_LIMITS.maxBytes)issues.push(B('CAPTURE_FILE_TOO_LARGE',f.path,`${d.bytes} bytes is above the ${CAPTURE_LIMITS.maxBytes} byte ceiling; downsample outside the product and seal the manifest again`));
  }
  for(const k of ['licence','weightsLicence'] as const){const v=manifest.tool[k];
   if(NONCOMMERCIAL.test(v))issues.push(W('CAPTURE_LICENCE_NONCOMMERCIAL',k,`tool ${k} "${v}" reads as non-commercial; deciding whether the revision may be used is a person's call`));
   else if(v.trim().toLowerCase()==='unknown')issues.push(W('CAPTURE_LICENCE_UNKNOWN',k,`tool ${k} is declared unknown`));}
 }
 const sp=validateSurveySet(i.survey),survey=sp.length?null:i.survey as SurveySetV1;issues.push(...invalid('SURVEY_INVALID',sp));
 if(survey){
  for(const id of dupes(survey.distances.map(d=>d.id)))issues.push(B('SURVEY_DISTANCE_ID_DUPLICATE',id,'two distances share one id'));
  for(const a of dupes(survey.distances.flatMap(d=>d.answers?[d.answers]:[])))issues.push(B('SURVEY_ANSWERS_DUPLICATE',a,'two distances answer the same survey item'));
  const n=(r:'calibration'|'check')=>survey.distances.filter(d=>d.role===r).length;
  if(n('calibration')<CAPTURE_LIMITS.minCalibration)issues.push(B('SURVEY_TOO_FEW','calibration',`${n('calibration')} calibration distances; at least ${CAPTURE_LIMITS.minCalibration} are needed`));
  if(n('check')<CAPTURE_LIMITS.minCheck)issues.push(B('SURVEY_TOO_FEW','check',`${n('check')} check distances; at least ${CAPTURE_LIMITS.minCheck} are needed`));
  if(survey.revision>1)issues.push(W('SURVEY_SUPERSEDES',null,`survey set revision ${survey.revision} replaces ${survey.supersedes?`revision ${survey.supersedes.revision}`:'an earlier revision'}: the roles were declared again`));
 }
 return {manifest,survey,issues};
}

/** The marks must point at the manifest, survey set, preview slice and design revision in use. */
export function checkMarks(marks:unknown,ctx:{manifest:CaptureManifestV1;survey:SurveySetV1;slice:CaptureSliceV1;base:{id:string;revision:number;digest:string;kind:string}}):{marks:CaptureMarksV1|null;issues:CaptureIssue[]}{
 const p=validateCaptureMarks(marks);if(p.length)return {marks:null,issues:invalid('MARKS_INVALID',p)};
 const m=marks as CaptureMarksV1,issues:CaptureIssue[]=[],{manifest,survey,slice,base}=ctx;
 const stale=(subject:string,ok:boolean)=>{if(!ok)issues.push(B('MARKS_STALE',subject,`the marks were made on another ${subject}; mark again on the current one`));};
 stale('manifest',m.manifest.id===manifest.id&&m.manifest.digest===manifest.digest);
 stale('survey',m.survey.id===survey.id&&m.survey.revision===survey.revision&&m.survey.digest===survey.digest);
 stale('slice',m.slice.digest===slice.digest);
 stale('basedOn',m.basedOn.id===base.id&&m.basedOn.revision===base.revision&&m.basedOn.digest===base.digest);
 if(base.kind!=='as_designed')issues.push(B('MARKS_BASE_NOT_DESIGN',null,`the marks are based on a ${base.kind} revision; a scan is placed in the frame of an as_designed revision`));
 const ids=new Set(survey.distances.map(d=>d.id)),paired=new Set(m.pairs.map(x=>x.distanceId));
 for(const x of m.pairs)if(!ids.has(x.distanceId))issues.push(B('MARKS_PAIR_UNKNOWN',x.distanceId,'a pair names a distance the survey set does not have'));
 for(const d of survey.distances)if(!paired.has(d.id))issues.push(B('MARKS_PAIR_MISSING',d.id,`distance ${d.id} (${d.label}) has no marked pair`));
 if(m.revision>1)issues.push(W('MARKS_SUPERSEDES',null,`marks revision ${m.revision} replaces an earlier revision`));
 return {marks:m,issues};
}
