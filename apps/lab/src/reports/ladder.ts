// S-LADDER (MKQ-ENG-LAD-01): one reading of the evidence the Lab already holds. Seven fixed rungs, each with its own status and evidence; the claim is the highest rung
// that is tested together with every applicable rung below it (VL-10). A tested rung above a gap is kept and marked, never counted (VL-11). No boolean in the output (VL-12).
// Rung 7 is reached only through a person's acceptance sidecar bound to the record's sha256 (VL-13); rung 6 only from a hardware link with measured numbers (VL-14).
// Pure: no network, no file, no clock. The record's own acceptance flag is never read.
export type Rung=1|2|3|4|5|6|7;
export type RungStatus='tested'|'failed'|'not_run'|'blocked_external'|'not_applicable';
export type LadderSubject='arm_task'|'venue'|'drive';
export type ReasonCode='NO_EVIDENCE'|'LAB_NOT_LOADED'|'NOT_DRAWN_HERE'|'ILLUSTRATIVE_VIEW'|'MOCK_PLANT'|'OUTSIDE_ENVELOPE'|'SWEEP_HIT'|'JOBS_FAILED'|'CLAUSES_FAILED'|'CONTACT_DISALLOWED'|'NO_REAL_ARM'|'ADMISSION_FAILED'|'ROUTE_BLOCKED'|'NEEDS_SURVEY'|'SITE_GATES_EXTERNAL'|'NOTHING_TO_DRAW'|'ERC_BLOCKED'|'BENCH_NOT_COMPLETED'|'STOP_NOT_FIRED'|'STOP_INVARIANT_VIOLATED'|'NOT_HARDWARE_LINK'|'NOT_MEASURED'|'NO_SIDECAR'|'SIDECAR_SHA_MISMATCH'|'SIDECAR_INVALID';
export type LabelKind='model'|'link'|'measurement'|'platform';
export interface RungLabel {kind:LabelKind;value:string}
export type FactKey='run'|'scenario'|'seed'|'scene'|'programs'|'handoffInterface'|'fixture'|'engine'|'grip'|'armModel'|'sweepHits'|'disallowedContacts'|'jobs'|'clauses'|'venue'|'venueKind'|'navigationModel'|'stations'|'driveModel'|'controlProfile'|'electricalBundle'|'ercState'|'benchStatus'|'stops'|'invariants'|'measurementRef'|'recordSha256'|'acceptedBy'|'acceptedAt'|'gates';
export interface Fact {k:FactKey;v:string}
export interface RungInput {rung:Rung;status:RungStatus;reason?:ReasonCode;labels?:RungLabel[];digests?:Record<string,string>;facts?:Fact[]}
export interface LadderRung {rung:Rung;status:RungStatus;reason:ReasonCode|null;labels:RungLabel[];digests:Record<string,string>;facts:Fact[];note:null|'floating'|'stale'}
export interface Ladder {subject:LadderSubject;rungs:LadderRung[];claim:0|Rung;gaps:{rung:Rung;status:RungStatus;reason:ReasonCode|null}[];split:{object:string;rungs:Rung[]}[]}
export interface AcceptanceInput {recordSha256:string;sidecar:unknown}
export interface MeasurementInput {origin:'simulated'|'synthetic'|'measured';link:'in_process'|'protocol_double'|'controller_in_the_loop'|'hardware';ref:string;digests?:Record<string,string>}
export interface LadderOptions {current?:Record<string,string>;measurement?:MeasurementInput|null;acceptance?:AcceptanceInput|null}

/** VL-31: the only (subject, rung) pairs that may be not_applicable, each with its fixed reason. Evidence cannot declare one. */
export const NOT_APPLICABLE:readonly {subject:LadderSubject;rung:Rung;reason:ReasonCode}[]=Object.freeze([{subject:'drive',rung:2,reason:'NOTHING_TO_DRAW'}]);
const RUNGS:readonly Rung[]=[1,2,3,4,5,6,7];
const SHA=/^[0-9a-f]{64}$/,INSTANT=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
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
 if(o.schemaVersion!==1||o.documentType!=='review-acceptance'||typeof o.acceptedBy!=='string'||!o.acceptedBy.trim()||typeof o.acceptedAt!=='string'||!INSTANT.test(o.acceptedAt)||typeof o.recordSha256!=='string'||!SHA.test(o.recordSha256))return rung(7,'failed','SIDECAR_INVALID');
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
