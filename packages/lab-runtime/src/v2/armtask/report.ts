// Job outcomes and the job report of an arm-only run (A0 spec §6.3 T-D28, §6.4, plan P4). A job is completed on the plant's evidence for it and, for a place, on the receipt observed against the
// handoff interface; "the program completed" alone never completes a job. Missing data never passes. The report is ArmTaskReportV1 (arm-task-report-v1.schema.json), beside RunReport under `armTask`.
import type {CellExecutionState} from '../../../../cell-adapters/src/contract';
import type {ArmJobRecord,ArmTaskReportV1} from '../../../../contracts/generated/navigation2d';
import {TICK_MS} from '../clock';
import {validateArmTaskReport} from '../navigation2d/contracts';
import type {HandoffResult} from '../simulation3d/handoff-score';

export type ArmJobStatus='completed'|'failed'|'unknown'|'skipped';
export type {ArmTaskReportV1,ArmJobRecord} from '../../../../contracts/generated/navigation2d';
const text=(v:unknown)=>typeof v==='string'&&v.length?v:null;
/** Bảng T-D28. cup-pick: objectPresent and liftPoseReached must both be true. cup-place: released, the evidence's cupId is the receipt's prop (the runner passes the receipt of the job's prop),
 * the handoff reached `receipt` and no clause failed; else RECEIPT_NOT_OBSERVED. A failed program: the plant's first reason code. Unknown, not_found (or a lost plant, which leaves the program
 * unknown with its stop reason): unknown with that code. */
export function jobOutcome(program:'cup-pick'|'cup-place',state:CellExecutionState,reasonCodes:readonly string[],receipt:HandoffResult|null):{status:Exclude<ArmJobStatus,'skipped'>;reasonCode:string|null}{
 return programOutcome(program==='cup-pick'?[{action:'grip'},{lift:true}]:[{action:'release'}],state,reasonCodes,receipt);
}
export function programOutcome(steps:readonly {action?:'grip'|'release';lift?:boolean}[],state:CellExecutionState,reasonCodes:readonly string[],receipt:HandoffResult|null):ReturnType<typeof jobOutcome>{
 const e=state.evidence as Record<string,unknown>,failed=(reasonCode:string)=>({status:'failed' as const,reasonCode});
 if(state.status==='completed'){
  if(steps.some(s=>s.action==='grip')&&e.objectPresent!==true)return failed('GRIP_NOT_FORMED');
  if(steps.some(s=>s.lift)&&e.liftPoseReached!==true)return failed('LIFT_NOT_REACHED');
  if(!steps.some(s=>s.action==='release'))return {status:'completed',reasonCode:null};
  const ok=e.released===true&&text(e.cupId)!==null&&!!receipt&&receipt.propId===e.cupId&&receipt.steps.receipt!==null&&!receipt.clauses.some(c=>c.status==='fail');
  return ok?{status:'completed',reasonCode:null}:failed('RECEIPT_NOT_OBSERVED');
 }
 if(state.status==='failed')return failed(reasonCodes[0]??text(e.stopReason)??'ARM_JOB_FAILED');
 return {status:'unknown',reasonCode:text(e.stopReason)??reasonCodes[0]??(state.status==='not_found'?'COMMAND_NOT_FOUND':'OUTCOME_UNKNOWN')};
}

/** What the runner knows at report time; buildArmTaskReport adds the cycles and the labels, and checks the result against the schema (ARM_TASK_REPORT_INVALID). */
export type ArmTaskReportInput=Omit<ArmTaskReportV1,'schemaVersion'|'documentType'|'cycles'|'calibration'|'provenance'|'accepted'|'handoffs'>&{handoffs:readonly HandoffResult[]};
/** A cycle is a completed cup-place and the completed cup-pick of its prop before it: its time runs from the pick's acceptance to the place's end. */
export function buildArmTaskReport(i:ArmTaskReportInput):ArmTaskReportV1{
 const cycles=i.jobs.flatMap((place,k)=>{
  const pick=place.program==='cup-place'&&place.status==='completed'?i.jobs.slice(0,k).filter(j=>j.program==='cup-pick'&&j.propId===place.propId&&j.status==='completed').at(-1):undefined;
  if(!pick||pick.acceptedTick===null||place.endedTick===null)return [];
  const ticks=place.endedTick-pick.acceptedTick;return [{propId:place.propId,pickJobId:pick.jobId,placeJobId:place.jobId,ticks,seconds:ticks*TICK_MS/1000}];
 });
 const report:ArmTaskReportV1={schemaVersion:1,documentType:'arm-task-report',...i.teach?{teach:i.teach}:{},...i.replay?{replay:i.replay}:{},runId:i.runId,scenario:i.scenario,seed:i.seed,plant:i.plant,identity:i.identity,receiver:i.receiver,jobs:i.jobs,cycles,
  tracking:i.tracking,collisions:i.collisions,handoffs:structuredClone(i.handoffs) as ArmTaskReportV1['handoffs'],calibration:'not_calibrated',provenance:'assumed',accepted:false};
 const checked=validateArmTaskReport(report);
 if(!checked.ok)throw new Error(`ARM_TASK_REPORT_INVALID: ${checked.issues.slice(0,3).map(x=>`${x.path} ${x.code}`).join('; ')}`);
 return report;
}
/** The record of a job before anything happened to it. */
export const pendingJob=(j:{jobId:string;program:ArmJobRecord['program'];propId:string},programHash:string):ArmJobRecord=>({jobId:j.jobId,program:j.program,programHash,propId:j.propId,commandId:null,
 acceptedTick:null,endedTick:null,status:'pending',reasonCode:null,ticks:null,seconds:null,grip:null,place:null});
