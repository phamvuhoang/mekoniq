// WEB17 (A0): the arm task report (Results tab) and the live job list (twin details). Every job with its outcome and reason, the not_calibrated label always,
// outside_envelope whenever the run had it; nothing about orders. All strings in vi/ja/en.
import {expect,test,vi} from 'vitest';
vi.hoisted(()=>{(globalThis as Record<string,unknown>).localStorage={getItem:()=>'vi',setItem:()=>{}};(globalThis as Record<string,unknown>).document={documentElement:{lang:'vi'}};});
import {setLocale} from '../../src/i18n';
import type {ArmTaskReportV1} from '../../src/shared/navigation2d';
import type {ArmTaskView} from '../../src/scenarios/controls';
import {armTaskJobsHtml,armTaskReportHtml} from '../../src/reports/arm-task';
const CLAUSES=['receiver.center','receiver.yaw','receiver.topHeight','receiver.atRest','giver.afterReady','giver.insideMargin','giver.relativeSpeed','giver.hold','giver.placeTolerance','giver.withdrawal','receiver.stay'] as const;
const job=(jobId:string,program:'cup-pick'|'cup-place',propId:string,status:ArmTaskReportV1['jobs'][number]['status'],reasonCode:string|null=null,accepted:number|null=25,ended:number|null=260):ArmTaskReportV1['jobs'][number]=>({jobId,program,programHash:'c'.repeat(64),propId,commandId:status==='skipped'?null:`run-1:${jobId}`,acceptedTick:status==='skipped'?null:accepted,endedTick:status==='skipped'?null:ended,status,reasonCode,ticks:status==='skipped'?null:ended!-accepted!,seconds:status==='skipped'?null:(ended!-accepted!)*0.02,
 grip:program==='cup-pick'&&status!=='skipped'?{openingM:0.0794,objectPresent:status==='completed',liftM:status==='completed'?0.151:null,maxSlipM:0.0028}:null,place:program==='cup-place'&&status!=='skipped'?{restingOn:'tray',insideMargin:true,relativeMps:0.0067,holdTicks:211,offsetFromStationM:0.0079}:null});
const nominal:ArmTaskReportV1={schemaVersion:1,documentType:'arm-task-report',runId:'run-1',scenario:{id:'MJ-ARM-PP01',revision:1,hash:'d'.repeat(64)},seed:7,plant:{id:'mujoco_arm',engineVersion:'3.17.0',grip:'contact'},
 identity:{sceneDigest:'9941'.padEnd(64,'0'),programsDigest:'275d'.padEnd(64,'0'),handoffInterfaceDigest:'40bd'.padEnd(64,'0'),fixture:{id:'arm-cell-v1',revision:1}},receiver:{offsetM:[0,0,0],envelope:'inside',presentFromTick:0,readyTick:10},
 jobs:[job('pick-1','cup-pick','cup-1','completed'),job('place-1','cup-place','cup-1','completed',null,260,670),job('pick-2','cup-pick','cup-2','completed',null,673,908),job('place-2','cup-place','cup-2','completed',null,908,1318)],
 cycles:[{propId:'cup-1',pickJobId:'pick-1',placeJobId:'place-1',ticks:645,seconds:12.9},{propId:'cup-2',pickJobId:'pick-2',placeJobId:'place-2',ticks:645,seconds:12.9}],
 tracking:{peakRad:[0.0179,0.017,0.0109,0.00036,0.0099,0.00007],rmsRad:[0.005,0.0065,0.0043,0.0001,0.0032,0.00004]},collisions:{disallowedContacts:0,sweepHits:0},
 handoffs:['cup-1','cup-2'].map(propId=>({propId,steps:{receiver_ready:10,place:455,release_observed:460,receipt:484,giver_withdrawn:655,depart_allowed:655},clauses:CLAUSES.map(clause=>({clause,promise:clause.startsWith('giver')?'P-G' as const:'P-R' as const,status:'pass' as const,measured:0,limit:0.01,tick:484,reason:null}))})),
 calibration:'not_calibrated',provenance:'assumed',accepted:false};
const failedReport:ArmTaskReportV1={...nominal,jobs:[job('pick-1','cup-pick','cup-1','failed','GRIP_NOT_FORMED',25,260),job('place-1','cup-place','cup-1','skipped'),job('pick-2','cup-pick','cup-2','skipped'),job('place-2','cup-place','cup-2','skipped')],cycles:[],handoffs:[],collisions:{disallowedContacts:1,sweepHits:0}};
const outside:ArmTaskReportV1={...nominal,receiver:{...nominal.receiver,offsetM:[0.03,0,0],envelope:'outside_envelope'},handoffs:[{...nominal.handoffs[0]!,clauses:nominal.handoffs[0]!.clauses.map(c=>c.clause==='receiver.center'?{...c,status:'fail' as const,measured:0.03,limit:0.0127,reason:'RECEIVER_OFF_CENTER'}:c)}]};
const view:ArmTaskView={jobs:[{jobId:'pick-1',program:'cup-pick',propId:'cup-1',status:'completed',reasonCode:null},{jobId:'place-1',program:'cup-place',propId:'cup-1',status:'running',reasonCode:null},{jobId:'pick-2',program:'cup-pick',propId:'cup-2',status:'pending',reasonCode:null},{jobId:'place-2',program:'cup-place',propId:'cup-2',status:'pending',reasonCode:null}],
 receiver:{present:true,ready:true,offsetM:[0,0,0],envelope:'inside'},props:[{propId:'cup-1',at:'held'},{propId:'cup-2',at:'support'}],armLatched:false};

test('the arm task report shows every job with its outcome and reason, and the not_calibrated label',()=>{const html=armTaskReportHtml(failedReport);for(const s of ['pick-1','GRIP_NOT_FORMED','not_calibrated'])expect(html).toContain(s);expect(html).not.toMatch(/order|table/i);
 for(const j of failedReport.jobs)expect(html).toMatch(new RegExp(`data-job="${j.jobId}"[^>]*data-status="${j.status}"`));
 expect(html).toContain('data-testid="arm-task-collisions"');expect(html).not.toContain('outside_envelope');
});
test('a nominal report: four completed jobs, both cycles, every handoff clause passing, nothing about orders',()=>{
 const html=armTaskReportHtml(nominal);
 expect(html.match(/data-status="completed"/g)).toHaveLength(4);expect(html).toContain('22/22');expect(html).toContain('not_calibrated');expect(html).toContain('assumed');expect(html).not.toMatch(/order|table/i);
});
test('an outside_envelope run is labelled',()=>{const html=armTaskReportHtml(outside);expect(html).toContain('outside_envelope');expect(html).toContain('RECEIVER_OFF_CENTER');expect(html).toContain('not_calibrated');});
test('runtime text is escaped',()=>{expect(armTaskReportHtml({...failedReport,jobs:[{...failedReport.jobs[0]!,reasonCode:'<img onerror=x>'}]})).not.toContain('<img');});
test('the live job list: each job with its state, the receiver and where each cup is',()=>{
 const html=armTaskJobsHtml(view);
 for(const j of view.jobs)expect(html).toMatch(new RegExp(`data-job="${j.jobId}"[^>]*data-status="${j.status}"`));
 expect(html).toContain('cup-1');expect(html).toContain('data-testid="arm-task-receiver"');expect(html).not.toMatch(/order|table/i);
 expect(armTaskJobsHtml({...view,receiver:{...view.receiver,envelope:'outside_envelope'}})).toContain('outside_envelope');
});
test.each(['vi','ja','en'] as const)('every new string exists in %s',lang=>{
 setLocale(lang);
 const heading={vi:'Báo cáo việc tay máy',ja:'アーム作業レポート',en:'Arm task report'}[lang],done={vi:'xong',ja:'完了',en:'completed'}[lang];
 for(const html of [armTaskReportHtml(nominal),armTaskReportHtml(outside),armTaskReportHtml(failedReport),armTaskJobsHtml(view)]){expect(html).not.toContain('undefined');expect(html).not.toMatch(/<(h3|h4|dt|b)>\s*<\//);}
 expect(armTaskReportHtml(nominal)).toContain(heading);expect(armTaskReportHtml(nominal)).toContain(done);
 setLocale('vi');
});
