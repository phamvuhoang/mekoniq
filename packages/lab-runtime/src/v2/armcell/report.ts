// ArmCellFeasibilityReportV1 (A1 spec §4.5, plan P14): the analysis of analyseCell with the digests of its inputs, what needs measuring, and the predicted cycle beside the mean cycle of an
// MJ-ARM-PP01 run, judged by the policy's comparison threshold when it has one. Sealed by its digest; the same inputs give the same bytes. Reason details stay in the analysis: the report holds codes and numbers, which the Lab words in three languages.
import type {ArmCellFeasibilityReportV1} from '../../../../contracts/generated/navigation2d';
import type {ArmTaskReportV1} from '../armtask/report';
import {documentDigest,sealDocument,validateArmTaskReport,validateFeasibilityReportShape} from '../navigation2d/contracts';
import type {HandoffInterfaceV1} from '../simulation3d/handoff-interface';
import {hashJson} from '../hash';
import {analyseCell} from './feasibility';
import type {ArmAnalysisModel,ArmCellLayoutV1,ArmCellProblem,ArmFeasibilityPolicyV1} from './layout';

export type {ArmCellFeasibilityReportV1} from '../../../../contracts/generated/navigation2d';
export const COMPARISON_SCENARIO='MJ-ARM-PP01';
/** comparison.reportSha256: the hash of the run report's RFC 8785 canonical JSON, so the route (an object) and the CLI (a file, however formatted) name one run alike. */
export const armTaskReportSha256=(r:ArmTaskReportV1)=>hashJson(r);
type Report=ArmCellFeasibilityReportV1;
const mismatch=(detail:string)=>new Error(`SIMULATED_RUN_MISMATCH: ${detail}`);

/** SIMULATED_RUN_MISMATCH khi báo cáo run không phải MJ-ARM-PP01, không `completed` đủ việc (hoặc không có chu kỳ), hoặc fixture của nó khác `layout.derivedFrom.fixture`. */
export function buildFeasibilityReport(i:{layout:ArmCellLayoutV1;policy:ArmFeasibilityPolicyV1;model:ArmAnalysisModel;handoff:HandoffInterfaceV1;
 simulated?:{report:ArmTaskReportV1}}):Report{
 const {layout,policy,model,handoff}=i,a=analyseCell(layout,policy,{model,handoff});
 let comparison:Report['comparison']=null;
 if(i.simulated){
  const r=i.simulated.report,shape=validateArmTaskReport(r),from=layout.derivedFrom?.fixture;
  if(!shape.ok)throw mismatch(`the run report is not an arm task report (${shape.issues.map(x=>`${x.path} ${x.code}`).join('; ')})`);
  if(r.scenario.id!==COMPARISON_SCENARIO)throw mismatch(`scenario ${r.scenario.id}, not ${COMPARISON_SCENARIO}`);
  if(!r.jobs.length||r.jobs.some(j=>j.status!=='completed')||!r.cycles.length)throw mismatch('the run did not complete every job');
  if(!from||r.identity.fixture.id!==from.id||r.identity.fixture.revision!==from.revision)throw mismatch(`fixture ${r.identity.fixture.id}@${r.identity.fixture.revision}, the layout is derived from ${from?`${from.id}@${from.revision}`:'no fixture'}`);
  const simulated=r.cycles.reduce((n,c)=>n+c.ticks,0)/r.cycles.length,difference=a.cycle.ticks-simulated,fraction=difference/simulated,threshold=policy.comparison?.scenarioId===COMPARISON_SCENARIO?policy.comparison.cycleFraction.value:null;
  comparison={scenarioId:COMPARISON_SCENARIO,runId:r.runId,reportSha256:armTaskReportSha256(r),predictedCycleTicks:a.cycle.ticks,simulatedCycleTicks:simulated,differenceTicks:difference,differenceFraction:fraction,
   threshold:{value:threshold,chosenAfterData:true},within:threshold===null?null:Math.abs(fraction)<=threshold};
 }
 const affects=new Map<string,{path:string;basis:'assumed'|'nominal';affects:string[]}>();
 for(const s of a.stations)if(s.verdict!=='reachable')for(const d of s.dependsOn){const e=affects.get(d.path)??{...d,affects:[]};if(!e.affects.includes(s.stationId))e.affects.push(s.stationId);affects.set(d.path,e);}
 const handoffStation=layout.stations.some(s=>'interfaceRef' in s);
 return sealDocument<Report>({schemaVersion:1,documentType:'arm-cell-feasibility-report',accepted:false,calibration:'not_calibrated',
  identity:{layout:{id:layout.id,revision:layout.revision,digest:layout.digest},policy:{id:policy.id,revision:policy.revision,digest:policy.digest},
   armModel:{id:'xarm6-reference',revision:model.modelRevision,componentSha256:model.inertial.componentSha256},handoffInterfaceDigest:handoffStation?handoff.digest:null},
  stations:a.stations.map(s=>({...s,reasons:s.reasons.map(({detail:_d,...r})=>r)})),targets:a.targets,segments:a.segments,cycle:a.cycle,
  needsMeasurement:[...affects.values()].sort((x,y)=>x.path<y.path?-1:x.path>y.path?1:0),comparison,notes:a.notes as Report['notes'],digest:''},'digest');
}
/** ARM_CELL_REPORT_INVALID (shape, by path) or ARM_CELL_REPORT_DIGEST_MISMATCH. */
export function validateFeasibilityReport(doc:unknown):ArmCellProblem[]{
 const shape=validateFeasibilityReportShape(doc);if(shape.length)return shape.map(x=>({code:'ARM_CELL_REPORT_INVALID',path:x.path,detail:`${x.code}: ${x.message}`}));
 const r=doc as Report;return documentDigest(r,'digest')===r.digest?[]:[{code:'ARM_CELL_REPORT_DIGEST_MISMATCH',path:'/digest',detail:'the digest is not the hash of the report'}];
}
