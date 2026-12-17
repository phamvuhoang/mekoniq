// S-LADDER (MKQ-ENG-LAD-01): one reading of the evidence the Lab already holds. Seven fixed rungs, each with its own status and evidence; the claim is the highest rung
// that is tested together with every applicable rung below it (VL-10). A tested rung above a gap is kept and marked, never counted (VL-11). No boolean in the output (VL-12).
// Rung 7 is reached only through a person's acceptance sidecar bound to the record's sha256 (VL-13); rung 6 only from a hardware link with measured numbers (VL-14).
// Pure: no network, no file, no clock. The record's own acceptance flag is never read.
import type {ArmTaskReportV1,StopReportV1,TuningResultV1} from '../shared/navigation2d';
import type {StudyResult} from '../studies/evaluate';
import type {ReadinessReport} from '../venue/report-view';
import {overallLevel,type MaturityLevels} from './calibration';
export type Rung=1|2|3|4|5|6|7;
export type RungStatus='tested'|'failed'|'not_run'|'blocked_external'|'not_applicable';
export type LadderSubject='arm_task'|'venue'|'drive'|'study';
export type ReasonCode='NO_EVIDENCE'|'LAB_NOT_LOADED'|'NOT_DRAWN_HERE'|'ILLUSTRATIVE_VIEW'|'MOCK_PLANT'|'OUTSIDE_ENVELOPE'|'SWEEP_HIT'|'JOBS_FAILED'|'CLAUSES_FAILED'|'CONTACT_DISALLOWED'|'NO_REAL_ARM'|'ADMISSION_FAILED'|'ROUTE_BLOCKED'|'NEEDS_SURVEY'|'SITE_GATES_EXTERNAL'|'NOTHING_TO_DRAW'|'ERC_BLOCKED'|'BENCH_NOT_COMPLETED'|'STOP_NOT_FIRED'|'STOP_INVARIANT_VIOLATED'|'STOP_NOT_EVIDENCED'|'STOP_NOT_MATCHED'|'NOT_HARDWARE_LINK'|'NOT_MEASURED'|'NO_SIDECAR'|'SIDECAR_SHA_MISMATCH'|'SIDECAR_INVALID'|'STUDY_NOT_DRAWN'|'NO_REQUIREMENT'|'MISSING_INPUT'|'OUTSIDE_MODEL_DOMAIN'|'REQUIREMENT_NOT_MET'|'NO_LINKED_RUN';
export type LabelKind='model'|'link'|'measurement'|'platform';
export interface RungLabel {kind:LabelKind;value:string}
export type FactKey='run'|'scenario'|'seed'|'scene'|'programs'|'handoffInterface'|'fixture'|'engine'|'grip'|'armModel'|'sweepHits'|'disallowedContacts'|'jobs'|'clauses'|'venue'|'venueKind'|'navigationModel'|'stations'|'driveModel'|'controlProfile'|'electricalBundle'|'ercState'|'benchStatus'|'stops'|'invariants'|'measurementRef'|'recordSha256'|'acceptedBy'|'acceptedAt'|'gates'|'study'|'studyModel'|'margin';
export interface Fact {k:FactKey;v:string}
export interface RungInput {rung:Rung;status:RungStatus;reason?:ReasonCode;labels?:RungLabel[];digests?:Record<string,string>;facts?:Fact[]}
export interface LadderRung {rung:Rung;status:RungStatus;reason:ReasonCode|null;labels:RungLabel[];digests:Record<string,string>;facts:Fact[];note:null|'floating'|'stale'}
export interface Ladder {subject:LadderSubject;rungs:LadderRung[];claim:0|Rung;gaps:{rung:Rung;status:RungStatus;reason:ReasonCode|null}[];split:{object:string;rungs:Rung[]}[]}
export interface AcceptanceInput {recordSha256:string;sidecar:unknown}
export interface MeasurementInput {origin:'simulated'|'synthetic'|'measured';link:'in_process'|'protocol_double'|'controller_in_the_loop'|'hardware';ref:string;digests?:Record<string,string>}
export interface LadderOptions {current?:Record<string,string>;measurement?:MeasurementInput|null;acceptance?:AcceptanceInput|null}

/** VL-31: the only (subject, rung) pairs that may be not_applicable, each with its fixed reason. Evidence cannot declare one. */
export const NOT_APPLICABLE:readonly {subject:LadderSubject;rung:Rung;reason:ReasonCode}[]=Object.freeze([{subject:'drive',rung:2,reason:'NOTHING_TO_DRAW'},{subject:'study',rung:2,reason:'STUDY_NOT_DRAWN'}]);
const RUNGS:readonly Rung[]=[1,2,3,4,5,6,7];
const SHA=/^[0-9a-f]{64}$/,INSTANT=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
/** The shape of an ISO instant and a real one: no month 99, no 31 February. */
const instant=(x:string)=>{if(!INSTANT.test(x))return false;const d=new Date(x);return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,19)===x.slice(0,19);};
const rung=(rung:Rung,status:RungStatus,reason:ReasonCode|null,x:Partial<Pick<LadderRung,'labels'|'digests'|'facts'>>={}):LadderRung=>({rung,status,reason,labels:x.labels??[],digests:x.digests??{},facts:x.facts??[],note:null});

function measured(m:MeasurementInput):LadderRung{
 if(m.link!=='hardware')return rung(6,'not_run','NOT_HARDWARE_LINK');
 if(m.origin!=='measured')return rung(6,'not_run','NOT_MEASURED');
 return rung(6,'tested',null,{labels:[{kind:'link',value:m.link},{kind:'measurement',value:m.origin}],facts:[{k:'measurementRef',v:m.ref}],digests:{...m.digests??{}}});
}
/** P3: the shape of a real sidecar (schemaVersion 1, review-acceptance, a person, an instant, a lowercase sha256) and bound to this record's sha256. */
function sidecarRung(a:AcceptanceInput|null|undefined):LadderRung{
 const s=a?.sidecar;
 if(s===null||s===undefined)return rung(7,'not_run','NO_SIDECAR');
 if(typeof s!=='object'||Array.isArray(s))return rung(7,'failed','SIDECAR_INVALID');
 const o=s as Record<string,unknown>;
 if(o.schemaVersion!==1||o.documentType!=='review-acceptance'||typeof o.acceptedBy!=='string'||!o.acceptedBy.trim()||typeof o.acceptedAt!=='string'||!instant(o.acceptedAt)||typeof o.recordSha256!=='string'||!SHA.test(o.recordSha256))return rung(7,'failed','SIDECAR_INVALID');
 if(o.recordSha256!==a!.recordSha256)return rung(7,'failed','SIDECAR_SHA_MISMATCH');
 const gates=Array.isArray(o.gates)?o.gates.filter((g):g is string=>typeof g==='string'):[];
 return rung(7,'tested',null,{facts:[{k:'recordSha256',v:o.recordSha256.slice(0,12)},{k:'acceptedBy',v:o.acceptedBy},{k:'acceptedAt',v:o.acceptedAt},...gates.length?[{k:'gates' as const,v:gates.join(', ')}]:[]]});
}

export function ladderOf(subject:LadderSubject,rungs:readonly RungInput[],opts:LadderOptions={}):Ladder{
 const out=RUNGS.map(n=>{
  const i=rungs.find(r=>r.rung===n);
  if(!i)return rung(n,'not_run','NO_EVIDENCE');
  if(i.status==='not_applicable'){const na=NOT_APPLICABLE.find(x=>x.subject===subject&&x.rung===n);if(!na)throw new Error(`LADDER_NOT_APPLICABLE_REFUSED:${subject}:${n}`);return rung(n,'not_applicable',na.reason);}
  if((n===6||n===7)&&i.status==='tested')throw new Error(`LADDER_RUNG_GUARDED:${n}`);
  return rung(n,i.status,i.reason??(i.status==='tested'?null:'NO_EVIDENCE'),{labels:[...i.labels??[]],digests:{...i.digests??{}},facts:[...i.facts??[]]});
 });
 if(opts.measurement)out[5]=measured(opts.measurement);
 out[6]=sidecarRung(opts.acceptance);
 // P6: the reference revision of an object is the page's current one, else the one on the highest tested rung that carries it.
 const tested=out.filter(r=>r.status==='tested'),ref:Record<string,string>={...opts.current??{}};
 for(const r of [...tested].reverse())for(const [o,d] of Object.entries(r.digests))if(!(o in ref))ref[o]=d;
 const stale=(r:LadderRung)=>r.status==='tested'&&Object.entries(r.digests).some(([o,d])=>o in ref&&ref[o]!==d);
 let claim:0|Rung=0;
 for(const r of out){if(r.status==='not_applicable')continue;if(r.status==='tested'&&!stale(r)){claim=r.rung;continue;}break;}
 for(const r of out)r.note=stale(r)?'stale':r.status==='tested'&&r.rung>claim?'floating':null;
 const gaps=out.filter(r=>r.status==='failed'||r.status==='not_run'||r.status==='blocked_external'||r.note==='stale').map(r=>({rung:r.rung,status:r.status,reason:r.reason}));
 const objects=[...new Set(tested.flatMap(r=>Object.keys(r.digests)))].sort();
 const split=objects.filter(o=>new Set(tested.filter(r=>o in r.digests).map(r=>r.digests[o])).size>1).map(o=>({object:o,rungs:tested.filter(r=>o in r.digests&&r.digests[o]!==ref[o]).map(r=>r.rung)}));
 return {subject,rungs:out,claim,gaps,split};
}

// ---- Mappers (plan Task 2): what each page already holds → rungs. Missing data is not_run with a reason, never a guess (spec §10); nothing empty is ever tested (P9).
// Old reports kept in IndexedDB may miss fields, hence `?.` and `?? []` everywhere.
export interface ArmTaskInputs {report:ArmTaskReportV1|null;maturity:MaturityLevels|null;view:{armModel:'mesh'|'chain'|null;issues:number}|null;platform?:string|null;acceptance?:AcceptanceInput|null}
export interface VenueInputs {report:ReadinessReport|null;admission:{digest:string;ok:boolean}|null;drawnDigest:string|null;acceptance?:AcceptanceInput|null}
export interface DriveInputs {bench:{runId:string;driveDigest:string;controlProfile:{id:string;revision:number;digest:string};status:TuningResultV1['status']|null}|null;maturity:MaturityLevels|null;
 electrical:{digest:string;state:'compiled'|'blocked'}|null;
 /** Each stop report with the drive model it ran on; null when nothing names it (StopReportV1 carries no drive digest), and then it cannot count for this drive. */
 stop:readonly {report:StopReportV1;driveDigest:string|null}[]|null;measurement?:MeasurementInput|null;acceptance?:AcceptanceInput|null}
export interface StudyInputs {result:StudyResult|null;acceptance?:AcceptanceInput|null}
export interface LadderInputs {arm_task:ArmTaskInputs;venue:VenueInputs;drive:DriveInputs;study:StudyInputs}
const short=(d:string)=>d.slice(0,12);
const kN=(k:number,n:number)=>`${k}/${n}`;
const no=(r:Rung,status:RungStatus,reason:ReasonCode,x:Omit<RungInput,'rung'|'status'|'reason'>={}):RungInput=>({rung:r,status,reason,...x});

function armTaskRungs(i:ArmTaskInputs):RungInput[]{
 const r=i.report,id=r?.identity,out:RungInput[]=[],str=(x:unknown):x is string=>typeof x==='string'&&x.length>0,idRev=(x:{id?:unknown;revision?:unknown}|undefined)=>x?.id!==undefined?`${x.id} r${x.revision??'—'}`:'—';
 const handoffInterface=str(id?.handoffInterfaceDigest)?id.handoffInterfaceDigest:undefined;
 // rung 1 needs all three digests: a partial identity is not a declared one
 out.push(r&&id&&str(id.sceneDigest)&&str(id.programsDigest)&&str(id.handoffInterfaceDigest)?{rung:1,status:'tested',digests:{scene:id.sceneDigest,programs:id.programsDigest,handoffInterface:id.handoffInterfaceDigest},
  facts:[{k:'run',v:String(r.runId??'—')},{k:'scenario',v:idRev(r.scenario)},{k:'seed',v:String(r.seed??'—')},{k:'fixture',v:idRev(id.fixture)},
   {k:'scene',v:short(id.sceneDigest)},{k:'programs',v:short(id.programsDigest)},{k:'handoffInterface',v:short(id.handoffInterfaceDigest)}]}:no(1,'not_run','LAB_NOT_LOADED'));
 // P7: only the mesh drawn by this page's viewer counts; the fallback chain is an illustration (VL-22).
 out.push(!i.view?no(2,'not_run','NOT_DRAWN_HERE'):i.view.armModel==='mesh'&&i.view.issues===0?{rung:2,status:'tested',facts:[{k:'armModel',v:'mesh'}]}:no(2,'not_run','ILLUSTRATIVE_VIEW',{facts:[{k:'armModel',v:i.view.armModel??'—'}]}));
 // P8: the swept collision check is the one static check with a number in the report.
 const c=r?.collisions,hf:Fact[]=handoffInterface?[{k:'handoffInterface',v:short(handoffInterface)}]:[];
 out.push(!c||typeof c.sweepHits!=='number'?no(3,'not_run','LAB_NOT_LOADED'):c.sweepHits===0?{rung:3,status:'tested',facts:[{k:'sweepHits',v:'0'},...hf]}:no(3,'failed','SWEEP_HIT',{facts:[{k:'sweepHits',v:String(c.sweepHits)},...hf]}));
 const p=r?.plant;
 if(!p)out.push(no(4,'not_run','LAB_NOT_LOADED'));
 else{
  const labels:RungLabel[]=[{kind:'model',value:i.maturity?overallLevel(i.maturity):r!.provenance},...i.platform?[{kind:'platform' as const,value:i.platform}]:[]];
  const facts:Fact[]=[{k:'engine',v:p.id==='mujoco_arm'?`mujoco ${p.engineVersion??'—'}`:p.id},{k:'grip',v:p.grip??'—'}];
  out.push(p.id==='mujoco_arm'?{rung:4,status:'tested',labels,facts}:no(4,'not_run','MOCK_PLANT',{labels,facts}));
 }
 if(!r)out.push(no(5,'not_run','LAB_NOT_LOADED'));
 else{
  const jobs=r.jobs??[],handoffs=r.handoffs??[],clauses=handoffs.flatMap(h=>h.clauses??[]),contacts=r.collisions?.disallowedContacts,counted=typeof contacts==='number';
  const facts:Fact[]=[{k:'jobs',v:kN(jobs.filter(j=>j.status==='completed').length,jobs.length)},{k:'clauses',v:kN(clauses.filter(c=>c.status==='pass').length,clauses.length)},{k:'disallowedContacts',v:counted?String(contacts):'—'}];
  // evidence of a violation fails the rung even when other evidence is missing; missing evidence (no contact count, a handoff with no clause) is never a pass
  out.push(r.receiver?.envelope==='outside_envelope'?no(5,'not_run','OUTSIDE_ENVELOPE',{facts})
   :jobs.some(j=>j.status!=='completed')?no(5,'failed','JOBS_FAILED',{facts})
   :clauses.some(c=>c.status==='fail')?no(5,'failed','CLAUSES_FAILED',{facts})
   :counted&&contacts!==0?no(5,'failed','CONTACT_DISALLOWED',{facts})
   :r.receiver?.envelope!=='inside'||!jobs.length||!handoffs.length||handoffs.some(h=>!h.clauses?.length)||clauses.some(c=>c.status!=='pass')||!counted?no(5,'not_run','NO_EVIDENCE',{facts})
   :{rung:5,status:'tested',facts});
 }
 out.push(no(6,'not_run','NO_REAL_ARM'));
 return out;
}

function venueRungs(i:VenueInputs):RungInput[]{
 const r=i.report,a=i.admission&&i.drawnDigest!==null&&i.admission.digest===i.drawnDigest?i.admission:null;
 const facts:Fact[]=r?[{k:'venue',v:`${r.venue?.id} r${r.venue?.revision}`},{k:'venueKind',v:String(r.venue?.kind)}]:a?[{k:'venue',v:short(a.digest)}]:[];
 const out:RungInput[]=[a&&!a.ok?no(1,'failed','ADMISSION_FAILED',{digests:{venue:a.digest},facts})
  :a?{rung:1,status:'tested',digests:{venue:a.digest},facts}
  :r?.venue?.digest?{rung:1,status:'tested',digests:{venue:r.venue.digest},facts}:no(1,'not_run','LAB_NOT_LOADED')];
 out.push(i.drawnDigest!==null?{rung:2,status:'tested',digests:{venue:i.drawnDigest},facts:[{k:'venue',v:short(i.drawnDigest)}]}:no(2,'not_run','NOT_DRAWN_HERE'));
 if(!r)out.push(no(3,'not_run','LAB_NOT_LOADED'));
 else{
  const st=r.reachability??[],digests:Record<string,string>={...r.venue?.digest?{venue:r.venue.digest}:{},...r.robot?.navigationModelDigest?{navigationModel:r.robot.navigationModelDigest}:{}};
  const facts3:Fact[]=[{k:'stations',v:kN(st.filter(s=>s.reachable==='yes').length,st.length)},...r.robot?.navigationModelDigest?[{k:'navigationModel' as const,v:short(r.robot.navigationModelDigest)}]:[]];
  out.push(!st.length?no(3,'not_run','NO_EVIDENCE',{facts:facts3})
   :st.some(s=>s.reachable==='no')?no(3,'failed','ROUTE_BLOCKED',{digests,facts:facts3})
   :st.some(s=>s.reachable!=='yes')?no(3,'blocked_external','NEEDS_SURVEY',{digests,facts:facts3})
   :{rung:3,status:'tested',digests,facts:facts3});
 }
 // P10: the venue page holds no IR-SIM run yet.
 out.push(no(4,'not_run','LAB_NOT_LOADED'),no(5,'not_run','LAB_NOT_LOADED'),no(6,'blocked_external','SITE_GATES_EXTERNAL'));
 return out;
}

function driveRungs(i:DriveInputs):RungInput[]{
 const b=i.bench,out:RungInput[]=[];
 // rung 1 names the control profile the bench ran (its draft), not the profile it was drafted from
 out.push(b?{rung:1,status:'tested',digests:{driveModel:b.driveDigest,controlProfile:b.controlProfile.digest},
  facts:[{k:'run',v:b.runId},{k:'driveModel',v:short(b.driveDigest)},{k:'controlProfile',v:`${b.controlProfile.id} r${b.controlProfile.revision}`}]}:no(1,'not_run','LAB_NOT_LOADED'));
 out.push({rung:2,status:'not_applicable'});
 const e=i.electrical,ef:Fact[]=e?[{k:'electricalBundle',v:short(e.digest)},{k:'ercState',v:e.state}]:[];
 out.push(!e?no(3,'not_run','LAB_NOT_LOADED'):e.state==='compiled'?{rung:3,status:'tested',facts:ef}:no(3,'failed','ERC_BLOCKED',{facts:ef}));
 if(!b||b.status===null)out.push(no(4,'not_run','LAB_NOT_LOADED'));
 else{
  const x={labels:[...i.maturity?[{kind:'model' as const,value:overallLevel(i.maturity)}]:[],{kind:'link' as const,value:'controller_in_the_loop'}],digests:{driveModel:b.driveDigest},facts:[{k:'benchStatus' as const,v:b.status}]};
  out.push(b.status==='completed'?{rung:4,status:'tested',...x}:no(4,'failed','BENCH_NOT_COMPLETED',x));
 }
 const s=i.stop??[];
 if(!s.length)out.push(no(5,'not_run','LAB_NOT_LOADED'));
 else{
  // only stop reports run on the drive this ladder shows count; the others are listed in the facts, never judged here
  const mine=b?s.filter(x=>x.driveDigest===b.driveDigest).map(x=>x.report):[],shown=mine.length?mine:s.map(x=>x.report);
  const inv=shown.flatMap(x=>x.invariants??[]).filter(v=>v.result!=='not_applicable');
  const facts:Fact[]=[{k:'stops',v:kN(shown.filter(x=>x.verdict==='fired').length,shown.length)},{k:'invariants',v:kN(inv.filter(v=>v.result==='pass').length,inv.length)}];
  out.push(!mine.length?no(5,'not_run','STOP_NOT_MATCHED',{facts})
   :inv.some(v=>v.result==='violated')?no(5,'failed','STOP_INVARIANT_VIOLATED',{facts})
   :mine.some(x=>x.verdict!=='fired')?no(5,'failed','STOP_NOT_FIRED',{facts})
   :inv.some(v=>v.result!=='pass')?no(5,'not_run','STOP_NOT_EVIDENCED',{facts})
   :!inv.length?no(5,'not_run','NO_EVIDENCE',{facts})
   :{rung:5,status:'tested',facts});
 }
 out.push(no(6,'not_run','NO_EVIDENCE'));
 return out;
}

// EM spec §6.3: a study is a calculation. Rung 3 is its requirement check; nothing is drawn and no run is linked to it yet.
function studyRungs(i:StudyInputs):RungInput[]{
 const r=i.result,out:RungInput[]=[r?{rung:1,status:'tested',digests:{study:r.documentDigest},facts:[{k:'study',v:short(r.documentDigest)},{k:'studyModel',v:r.model.version}]}:no(1,'not_run','LAB_NOT_LOADED'),{rung:2,status:'not_applicable'}];
 if(!r)out.push(no(3,'not_run','LAB_NOT_LOADED'));
 else{
  const {status,reason,margin}=r.requirement;
  // the same three digits as sig() of ui/svg-plot, which imports i18n; this module stays pure
  out.push({rung:3,status,reason:status==='failed'?'REQUIREMENT_NOT_MET':reason??undefined,labels:r.level?[{kind:'model',value:r.level}]:[],facts:margin?[{k:'margin',v:`${Number(margin.value.toPrecision(3))} ${margin.unit}`}]:[]});
 }
 out.push(no(4,'not_run','NO_LINKED_RUN'),no(5,'not_run','NO_LINKED_RUN'),no(6,'not_run','NO_EVIDENCE'));
 return out;
}

/** VL-40: the ladder of one subject from what the page has loaded. */
export function evidenceLadder<S extends LadderSubject>(subject:S,inputs:LadderInputs[S]):Ladder{
 if(subject==='arm_task'){const i=inputs as ArmTaskInputs;return ladderOf(subject,armTaskRungs(i),{acceptance:i.acceptance??null});}
 if(subject==='venue'){const i=inputs as VenueInputs;return ladderOf(subject,venueRungs(i),{acceptance:i.acceptance??null,...i.drawnDigest!==null?{current:{venue:i.drawnDigest}}:{}});}
 if(subject==='study'){const i=inputs as StudyInputs;return ladderOf(subject,studyRungs(i),{acceptance:i.acceptance??null});}
 const i=inputs as DriveInputs;return ladderOf(subject,driveRungs(i),{acceptance:i.acceptance??null,measurement:i.measurement??null});
}
