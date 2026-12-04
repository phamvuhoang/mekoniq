// Campaign handoff-standin-v1 (A0 spec §7.6, HIF04): MJ-ARM-PP01 on the MuJoCo xArm 6 onto the receiver stand-in moved by each case's offset. Offsets are written as multiples of the handoff
// interface's own numbers (radial: centerToleranceM at angleDeg from station +x; height: topHeightToleranceM; lateral: region.halfExtentM[1] along station +y), so a new interface moves the cases.
// A case is judged from its arm task report only (judgeStandinCase); missing data never passes. Runs go one at a time, each closed (its worker ended) before the next; nothing reads the wall clock.
import {join} from 'node:path';
import {defaultCatalog,ARM_ONLY_SET_ID,MUJOCO_ARM,type CapabilityCatalog} from '../capabilities';
import type {RunReport} from '../report';
import {scenarioRegistry} from '../scenario-registry';
import type {RunView} from '../scenario-runner';
import {HANDOFF_CLAUSES} from '../simulation3d/handoff-score';
import type {HandoffInterfaceV1} from '../simulation3d/handoff-interface';
import type {MujocoRuntimeOptions} from '../simulation3d/mujoco';
import type {ArmCellFixture} from './fixture';
import type {ArmTaskReportV1} from './report';
import {createArmTaskRun} from './runner';

type V3=[number,number,number];
export interface StandinCase {id:string;offsetM:V3;expect:'conform'|'fail_release'}
export interface StandinCaseResult {id:string;offsetM:V3;envelope:'inside'|'outside_envelope';verdict:'pass'|'fail';reasons:string[];armTask:ArmTaskReportV1}
interface StandinCampaign {id:string;revision:number;scenarioId:string;seed:number;runs:{id:string;offset:Record<string,unknown>;expect:StandinCase['expect']}[]}
const bad=(m:string):never=>{throw new Error(`STANDIN_CAMPAIGN_INVALID: ${m}`);};
const obj=(v:unknown,at:string)=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:bad(`${at} is not an object`);
const keys=(o:Record<string,unknown>,need:readonly string[],at:string,optional:readonly string[]=[])=>{for(const k of need)if(!Object.hasOwn(o,k))bad(`${at}.${k} missing`);for(const k of Object.keys(o))if(!need.includes(k)&&!optional.includes(k))bad(`${at}.${k} unknown`);};
const num=(v:unknown,at:string)=>typeof v==='number'&&Number.isFinite(v)?v:bad(`${at} is not a finite number`);
/** Case ids name directories: no separator, no dot segment. */
const ID=/^[A-Za-z0-9_-]{1,64}$/;
function parse(campaign:unknown):StandinCampaign{
 const c=obj(campaign,'campaign');keys(c,['schemaVersion','id','revision','scenarioId','seed','calibration','provenance','accepted','runs'],'campaign',['note']);
 if(c.schemaVersion!==1||c.accepted!==false||c.calibration!=='not_calibrated'||c.provenance!=='assumed')bad('schemaVersion 1, calibration not_calibrated, provenance assumed, accepted false');
 if(typeof c.id!=='string'||!ID.test(c.id)||typeof c.scenarioId!=='string'||!Number.isSafeInteger(c.revision)||(c.revision as number)<1||!Number.isSafeInteger(c.seed)||(c.seed as number)<0||(c.seed as number)>0xffffffff)bad('id, revision, scenarioId or seed');
 if(!Array.isArray(c.runs)||!c.runs.length)bad('runs is empty');
 const runs=(c.runs as unknown[]).map((r,i)=>{const o=obj(r,`runs[${i}]`);keys(o,['id','offset','expect'],`runs[${i}]`);
  if(typeof o.id!=='string'||!ID.test(o.id))bad(`runs[${i}].id`);if(o.expect!=='conform'&&o.expect!=='fail_release')bad(`runs[${i}].expect`);
  return {id:o.id as string,offset:obj(o.offset,`runs[${i}].offset`),expect:o.expect as StandinCase['expect']};});
 if(new Set(runs.map(r=>r.id)).size!==runs.length)bad('duplicate run id');
 return {id:c.id as string,revision:c.revision as number,scenarioId:c.scenarioId as string,seed:c.seed as number,runs};
}
// cos/sin of the multiples of 45° as exact as doubles get: the axis directions are exact zeros, never 6e-17
const S=Math.SQRT1_2,UNIT:Record<number,[number,number]>={0:[1,0],45:[S,S],90:[0,1],135:[-S,S],180:[-1,0],225:[-S,-S],270:[0,-1],315:[S,-S]};
function offsetOf(o:Record<string,unknown>,iface:HandoffInterfaceV1,at:string):V3{
 const r=iface.receiver;
 if(o.kind==='nominal'){keys(o,['kind'],at);return [0,0,0];}
 if(o.kind==='radial'){keys(o,['kind','angleDeg','ofCenterTolerance'],at);const u=UNIT[num(o.angleDeg,`${at}.angleDeg`)]??bad(`${at}.angleDeg is not a multiple of 45 in [0,360)`),k=num(o.ofCenterTolerance,`${at}.ofCenterTolerance`);
  // a radius of k tolerances never lands past it by rounding (an offset at the tolerance stays inside the envelope)
  const v:[number,number]=[k*r.centerToleranceM*u[0],k*r.centerToleranceM*u[1]];while(Math.hypot(...v)>Math.abs(k)*r.centerToleranceM){v[0]*=1-Number.EPSILON;v[1]*=1-Number.EPSILON;}
  return [v[0],v[1],0];}
 if(o.kind==='height'){keys(o,['kind','ofTopHeightTolerance'],at);return [0,0,num(o.ofTopHeightTolerance,`${at}.ofTopHeightTolerance`)*r.topHeightToleranceM];}
 if(o.kind==='lateral'){keys(o,['kind','ofRegionHalfWidth'],at);return [0,num(o.ofRegionHalfWidth,`${at}.ofRegionHalfWidth`)*r.region.halfExtentM[1],0];}
 return bad(`${at}.kind ${String(o.kind)}`);
}
/** The campaign's cases with their offsets in metres (station frame). STANDIN_CAMPAIGN_INVALID for any document that is not exactly the campaign shape. */
export function standinCases(campaign:unknown,iface:HandoffInterfaceV1):StandinCase[]{
 return parse(campaign).runs.map((r,i)=>({id:r.id,offsetM:offsetOf(r.offset,iface,`runs[${i}].offset`),expect:r.expect}));
}
/** conform: the report is of this interface, the offset inside the envelope, every job completed, each place within placeToleranceM, every handoff (one per place, none missing) reached depart_allowed
 * with every clause of HANDOFF_CLAUSES present and pass (R18), and no contact or sweep hit. fail_release: place-1 failed RELEASE_NOT_ON_RECEIVER, pick-2 and place-2 skipped, the offset outside the envelope. */
export function judgeStandinCase(c:StandinCase,report:ArmTaskReportV1,iface:HandoffInterfaceV1):Pick<StandinCaseResult,'verdict'|'reasons'>{
 const reasons:string[]=[],jobs=report.jobs,find=(id:string)=>jobs.find(j=>j.jobId===id);
 if(report.identity.handoffInterfaceDigest!==iface.digest)reasons.push(`HANDOFF_INTERFACE_MISMATCH: ${report.identity.handoffInterfaceDigest}`);
 if(c.expect==='fail_release'){
  if(report.receiver.envelope!=='outside_envelope')reasons.push('RECEIVER_INSIDE_ENVELOPE');
  const p=find('place-1');if(p?.status!=='failed'||p.reasonCode!=='RELEASE_NOT_ON_RECEIVER')reasons.push(`PLACE_1_NOT_RELEASE_NOT_ON_RECEIVER: place-1 ${p?`${p.status} ${p.reasonCode}`:'missing'}`);
  for(const id of ['pick-2','place-2']){const j=find(id);if(j?.status!=='skipped')reasons.push(`LATER_JOB_NOT_SKIPPED: ${id} ${j?.status??'missing'}`);}
 }else{
  if(report.receiver.envelope!=='inside')reasons.push('RECEIVER_OUTSIDE_ENVELOPE');
  if(!jobs.length)reasons.push('NO_JOBS');
  for(const j of jobs)if(j.status!=='completed')reasons.push(`JOB_NOT_COMPLETED: ${j.jobId} ${j.status} ${j.reasonCode}`);
  const tol=iface.giver.placeToleranceM,places=jobs.filter(j=>j.program==='cup-place');
  for(const j of places){const d=j.place?.offsetFromStationM;if(typeof d!=='number')reasons.push(`PLACE_OFFSET_MISSING: ${j.jobId}`);else if(!(d<=tol))reasons.push(`PLACE_OFFSET_EXCEEDED: ${j.jobId} ${d} > ${tol}`);}
  for(const id of [...new Set([...places.map(j=>j.propId),...report.handoffs.map(h=>h.propId)])]){
   const h=report.handoffs.find(x=>x.propId===id);if(!h){reasons.push(`HANDOFF_MISSING: ${id}`);continue;}
   if(h.steps.depart_allowed===null)reasons.push(`HANDOFF_NOT_DEPARTED: ${id}`);
   for(const k of HANDOFF_CLAUSES){const s=h.clauses.find(x=>x.clause===k)?.status??'missing';if(s!=='pass')reasons.push(`HANDOFF_CLAUSE_NOT_PASS: ${id} ${k} ${s}`);}
  }
  const {disallowedContacts:n,sweepHits:m}=report.collisions;if(n!==0||m!==0)reasons.push(`COLLISIONS: ${n} disallowed contacts, ${m} sweep hits`);
 }
 return {verdict:reasons.length?'fail':'pass',reasons};
}

/** The server catalog with the MuJoCo arm installed: a MujocoRuntimeOptions only exists after a real worker describe (mujocoFromOptions), which gives the arm exactly this entry. */
const catalog:CapabilityCatalog={...defaultCatalog,backends:defaultCatalog.backends.map(b=>b.id===MUJOCO_ARM.id?{id:b.id,modes:['simulation'],accesses:['simulated'],installed:true,compatible:true,reachable:true,commissioned:true}:b)};
export interface ArmTaskRunOptions {runtime:MujocoRuntimeOptions;directory:string;cell:ArmCellFixture;scenarioId:string;seed:number;offsetM?:V3;/** campaign only: an offset outside the envelope runs */outsideEnvelope?:true;sourceCommit?:string;signal?:AbortSignal}
/** One arm task run on the arm-only set to its end, then closed (its worker ended) whatever happens; ARM_TASK_ABORTED when `signal` aborts between steps. The project is the cell fixture's. */
export async function runArmTask(o:ArmTaskRunOptions):Promise<{view:RunView;report:RunReport&{armTask:ArmTaskReportV1}}>{
 const def=scenarioRegistry.get(o.scenarioId);if(!def?.armTask)throw new Error('SCENARIO_UNSUPPORTED');
 const run=await createArmTaskRun({project:o.cell.project,scenarioId:def.id,scenarioRevision:def.revision,seed:o.seed,mode:'simulation',access:'simulated',backendSetId:ARM_ONLY_SET_ID,sourceCommit:o.sourceCommit??'unknown',
  ...o.offsetM?{armTask:{receiverOffsetM:o.offsetM}}:{}},{directory:o.directory,runtime:o.runtime,catalog,enabledBackends:[MUJOCO_ARM.id],...o.outsideEnvelope?{outsideEnvelope:true as const}:{}});
 try{
  let v=await run.start();
  while(v.run.status==='running'){if(o.signal?.aborted)throw new Error('ARM_TASK_ABORTED');v=await run.action({actionId:`step-${v.run.runRevision}`,expectedRevision:v.run.runRevision,kind:'step',payload:{ticks:200}});}
  return {view:v,report:await run.report() as RunReport&{armTask:ArmTaskReportV1}};
 }finally{await run.close();}
}
/** The campaign's cases (or `only` of them, in campaign order; an unknown id is STANDIN_CASE_UNKNOWN), one run each in `directory`/<case id>. Only a fail_release case gets the campaign seam
 * (outsideEnvelope): a conform case goes through the runner's own admission, so an offset outside the envelope is refused (ARM_TASK_RECEIVER_OFFSET_OUT_OF_ENVELOPE), never run. maxPlaceOffsetM: the largest offsetFromStationM of a completed place over the cases run (NaN when none: no data never passes a bound). */
export async function runStandinCampaign(o:{runtime:MujocoRuntimeOptions;directory:string;campaign:unknown;cell:ArmCellFixture;only?:readonly string[];sourceCommit?:string;signal?:AbortSignal}):Promise<{campaignId:string;interfaceDigest:string;accepted:false;cases:StandinCaseResult[];maxPlaceOffsetM:number}>{
 const doc=parse(o.campaign),iface=o.cell.handoff,all=standinCases(o.campaign,iface);
 for(const id of o.only??[])if(!all.some(c=>c.id===id))throw new Error(`STANDIN_CASE_UNKNOWN: ${id}`);
 const cases:StandinCaseResult[]=[];
 for(const c of all.filter(c=>!o.only||o.only.includes(c.id))){
  const {report}=await runArmTask({runtime:o.runtime,directory:join(o.directory,c.id),cell:o.cell,scenarioId:doc.scenarioId,seed:doc.seed,offsetM:c.offsetM,...c.expect==='fail_release'?{outsideEnvelope:true as const}:{},...o.sourceCommit?{sourceCommit:o.sourceCommit}:{},...o.signal?{signal:o.signal}:{}});
  cases.push({id:c.id,offsetM:c.offsetM,envelope:report.armTask.receiver.envelope,...judgeStandinCase(c,report.armTask,iface),armTask:report.armTask});
 }
 const offsets=cases.flatMap(c=>c.armTask.jobs.filter(j=>j.program==='cup-place'&&j.status==='completed').map(j=>j.place?.offsetFromStationM??Number.NaN));
 return {campaignId:doc.id,interfaceDigest:iface.digest,accepted:false,cases,maxPlaceOffsetM:offsets.length?Math.max(...offsets):Number.NaN};
}
