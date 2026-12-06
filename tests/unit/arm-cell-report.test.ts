/* eslint-disable @typescript-eslint/no-explicit-any -- tests edit documents into shapes the types forbid */
// A1 Task 7 (FEA03, FEA04, part of FEA05): the arm cell feasibility report and its comparison with a simulated MJ-ARM-PP01 run.
import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {readArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import {readArmAnalysisModel,sealArmCellLayout,sealFeasibilityPolicy,type ArmCellLayoutV1,type ArmFeasibilityPolicyV1} from '../../packages/lab-runtime/src/v2/armcell/layout';
import {armTaskReportSha256,buildFeasibilityReport,validateFeasibilityReport} from '../../packages/lab-runtime/src/v2/armcell/report';
import type {ArmTaskReportV1} from '../../packages/lab-runtime/src/v2/armtask/report';
import schema from '../../packages/contracts/schemas/arm-cell-feasibility-report-v1.schema.json';

const root=resolve('robotics/simulation-mujoco'),dir=join(root,'fixtures/coffee-bar-cell-v1');
const cell=readArmCellFixture(root),model=readArmAnalysisModel(root);
const fx:ArmCellLayoutV1=JSON.parse(readFileSync(join(dir,'layout.json'),'utf8')),policy:ArmFeasibilityPolicyV1=JSON.parse(readFileSync(join(dir,'arm-feasibility-policy-v1.json'),'utf8'));
const sample:ArmTaskReportV1=JSON.parse(readFileSync(resolve('apps/lab/public/samples/arm-task/arm-task-report.json'),'utf8'));
const armTaskReport=(o:{cycles?:{ticks:number}[];scenarioId?:string;fixtureId?:string}={}):ArmTaskReportV1=>{const r=structuredClone(sample);
 if(o.cycles)r.cycles=o.cycles.map((c,i)=>({...r.cycles[i%r.cycles.length]!,ticks:c.ticks,seconds:c.ticks*0.02}));if(o.scenarioId)r.scenario.id=o.scenarioId;if(o.fixtureId)r.identity.fixture.id=o.fixtureId;return r;};
const seal=(d:ArmCellLayoutV1)=>{const rest:Partial<ArmCellLayoutV1>={...d};delete rest.digest;return sealArmCellLayout(rest as Omit<ArmCellLayoutV1,'digest'>);};
const withMount=(l:ArmCellLayoutV1,m:{originM:number[]}):ArmCellLayoutV1=>{const d=structuredClone(l);const s=d.stations.find(x=>x.id==='handoff')! as {mount:{originM:number[]}};s.mount.originM=m.originM;return seal(d);};
const build=(o:Partial<Parameters<typeof buildFeasibilityReport>[0]>={})=>buildFeasibilityReport({layout:fx,policy,model,handoff:cell.handoff,...o});

test('FEA03: the report carries its inputs\' digests; under the plan policy the fixture\'s handoff is not reachable',()=>{
 const r=build();expect(r.stations.map(s=>s.verdict)).toEqual(['reachable','needs_measurement']);
 expect(r.identity.layout).toEqual({id:fx.id,revision:fx.revision,digest:fx.digest});expect(r.identity.policy).toEqual({id:policy.id,revision:policy.revision,digest:policy.digest});
 expect(r.identity.armModel).toEqual({id:'xarm6-reference',revision:model.modelRevision,componentSha256:model.inertial.componentSha256});
 expect(r.identity.handoffInterfaceDigest).toBe(cell.handoff.digest);expect(r.accepted).toBe(false);expect(r.calibration).toBe('not_calibrated');
 expect(r.comparison).toBeNull();expect(validateFeasibilityReport(r)).toEqual([]);
});
const withComparison=(c:ArmFeasibilityPolicyV1['comparison']|undefined)=>{const p:any=structuredClone(policy);delete p.digest;if(c)p.comparison=c;else delete p.comparison;return sealFeasibilityPolicy(p);};
test('FEA03: the predicted cycle is set beside the measured one, with no verdict when the policy has no threshold',()=>{
 const sim=armTaskReport({cycles:[{ticks:1500},{ticks:1520}]}),r=build({policy:withComparison(undefined),simulated:{report:sim}});
 expect(r.comparison).toMatchObject({scenarioId:'MJ-ARM-PP01',runId:sample.runId,reportSha256:armTaskReportSha256(sim),simulatedCycleTicks:1510,predictedCycleTicks:r.cycle.ticks,threshold:{value:null,chosenAfterData:true},within:null});
 expect(r.comparison!.differenceTicks).toBe(r.cycle.ticks-1510);expect(r.comparison!.differenceFraction).toBeCloseTo((r.cycle.ticks-1510)/1510,12);expect(validateFeasibilityReport(r)).toEqual([]);
});
test('FEA03: the policy of coffee-bar-cell-v1 fixes 0.15 after seeing the data, and judges a 645-tick run within it',()=>{
 expect(policy.comparison).toMatchObject({scenarioId:'MJ-ARM-PP01',chosenAfterData:true,cycleFraction:{value:0.15}});
 const r=build({simulated:{report:armTaskReport({cycles:[{ticks:645},{ticks:645}]})}});
 expect(r.comparison).toMatchObject({predictedCycleTicks:553,simulatedCycleTicks:645,differenceTicks:-92,threshold:{value:0.15,chosenAfterData:true},within:true});
 expect(build({policy:withComparison({...policy.comparison!,cycleFraction:{...policy.comparison!.cycleFraction,value:0.1}}),simulated:{report:armTaskReport({cycles:[{ticks:645}]})}}).comparison!.within).toBe(false);
});
test('the run report digest is the hash of its canonical JSON, whatever the key order',()=>{
 const sim=armTaskReport(),reordered=JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(sim).reverse())));
 expect(armTaskReportSha256(reordered)).toBe(armTaskReportSha256(sim));expect(armTaskReportSha256(sim)).toMatch(/^[0-9a-f]{64}$/);
 expect(build({simulated:{report:reordered}}).comparison!.reportSha256).toBe(build({simulated:{report:sim}}).comparison!.reportSha256);
});
test.each([
 ['another scenario',armTaskReport({scenarioId:'ARM-PP01'})],
 ['another fixture',armTaskReport({fixtureId:'other-cell'})],
 ['a job not completed',(()=>{const r=armTaskReport();r.jobs[1]!.status='failed';return r;})()],
 ['no cycle',armTaskReport({cycles:[]})],
])('a simulated report with %s is refused',(_,report)=>{expect(()=>build({simulated:{report}})).toThrow('SIMULATED_RUN_MISMATCH');});
test('FEA04: the eight corners of the handoff envelope are reached',()=>{expect(build().stations.find(s=>s.stationId==='handoff')!.corners).toEqual({tested:8,reached:8});});
test('FEA04: moving the handoff mount out of reach changes the verdict and the reason',()=>{
 const s=build({layout:withMount(fx,{originM:[1.1,0.35,0]})}).stations.find(x=>x.stationId==='handoff')!;
 expect(s.verdict).toBe('unreachable');expect(s.reasons[0]!.code).toMatch(/^IK_|CORNER_UNREACHABLE/);
});
test('FEA05: the same inputs give the same bytes, sealed by their digest',()=>{
 const a=build(),b=build();expect(JSON.stringify(a)).toBe(JSON.stringify(b));
 const edited=structuredClone(a);edited.cycle.ticks+=1;expect(validateFeasibilityReport(edited)).toContainEqual(expect.objectContaining({code:'ARM_CELL_REPORT_DIGEST_MISMATCH'}));
});
test('the report has no free-text field and says what it does not conclude',()=>{
 const r=build();expect(r.notes).toEqual(expect.arrayContaining(['INERTIAL_TORQUE_NOT_COMPUTED','NO_HUMAN_SAFETY_CONCLUSION']));
 // every string of the schema is a constant, an enum, a pattern-bound id/code/digest/path, or a joint name; none is free text
 const free:string[]=[];const walk=(s:any,p:string)=>{if(!s||typeof s!=='object')return;if(s.type==='string'&&!s.pattern&&!s.enum&&!('const' in s))free.push(p);for(const [k,v] of Object.entries(s))walk(v,`${p}/${k}`);};
 walk(schema,'');expect(free).toEqual([]);
});
test('needsMeasurement lists the assumed inputs behind every station that is not reachable',()=>{
 const d=structuredClone(fx);d.statics.push({id:'shelf',min:[0.42,model.geometry.gripperRadiusM+0.005,0.12],max:[0.52,0.17,0.18],basis:'assumed'});
 const r=build({layout:seal(d)});expect(r.stations.find(s=>s.stationId==='nozzle-stand')!.verdict).toBe('needs_measurement');
 expect(r.needsMeasurement).toContainEqual({path:`/statics/${fx.statics.length}`,basis:'assumed',affects:['nozzle-stand']});
 expect(r.needsMeasurement.map(n=>n.path)).toEqual([...r.needsMeasurement.map(n=>n.path)].sort());
 expect(build().needsMeasurement.every(n=>n.affects.join()==='handoff')).toBe(true); // the fixture: only the handoff, for its 13.7 mm clearance to the tray
});
