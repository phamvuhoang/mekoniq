// A1 Task 6 (FEA02): reach, margins, sweep, cycle time and static load of an arm cell, and the verdict of each station.
import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {readArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import {readArmAnalysisModel,sealArmCellLayout,sealFeasibilityPolicy,type ArmCellLayoutV1,type ArmFeasibilityPolicyV1} from '../../packages/lab-runtime/src/v2/armcell/layout';
import {analyseCell} from '../../packages/lab-runtime/src/v2/armcell/feasibility';
import {gravityTorque} from '../../packages/lab-runtime/src/v2/models/arm-statics';

const root=resolve('robotics/simulation-mujoco'),dir=join(root,'fixtures/coffee-bar-cell-v1');
const cell=readArmCellFixture(root),model=readArmAnalysisModel(root),ctx={model,handoff:cell.handoff};
const fx:ArmCellLayoutV1=JSON.parse(readFileSync(join(dir,'layout.json'),'utf8')),policy:ArmFeasibilityPolicyV1=JSON.parse(readFileSync(join(dir,'arm-feasibility-policy-v1.json'),'utf8'));
const strip=<T extends {digest:string}>(d:T):Omit<T,'digest'>=>{const rest:Partial<T>={...d};delete rest.digest;return rest as Omit<T,'digest'>;};
const seal=(d:ArmCellLayoutV1)=>sealArmCellLayout(strip(d));
const withStation=(l:ArmCellLayoutV1,id:string,tcp:{position:number[]}):ArmCellLayoutV1=>{const d=structuredClone(l);const s=d.stations.find(x=>x.id===id)!;s.tcp.position=tcp.position;return seal(d);};
const withStatic=(l:ArmCellLayoutV1,b:{id:string;min:number[];max:number[]}):ArmCellLayoutV1=>{const d=structuredClone(l);d.statics.push({...b,basis:'assumed'});return seal(d);};
const withBasis=(l:ArmCellLayoutV1,basis:'measured'):ArmCellLayoutV1=>seal(JSON.parse(JSON.stringify(l).replace(/"basis":"[a-z]+"/g,`"basis":"${basis}"`)));
const withPolicy=(key:'clearanceM'|'jointMarginRad',value:number)=>sealFeasibilityPolicy(strip({...policy,marginal:{...policy.marginal,[key]:{...policy.marginal[key],value}}}));
// The pick approaches along +x at y = 0, z = 0.15 (TCP 0.392 → 0.512 m): a wall across that line, and a side box 5 mm clear of the closest body of the arm (policy clearance 0.01 m).
const boxAcrossApproach={id:'wall',min:[0.45,-0.1,0.12],max:[0.46,0.1,0.18]};
const verdicts=(l:ArmCellLayoutV1,p=policy)=>Object.fromEntries(analyseCell(l,p,ctx).stations.map(s=>[s.stationId,s.verdict]));
// the gripper capsule (radius gripperRadiusM about the tool axis, which runs along +x at y = 0 near the pick) is the body nearest to a box beside the pick at y ≥ its radius + gap
const sideBox=(gapM:number)=>({id:'shelf',min:[0.42,model.geometry.gripperRadiusM+gapM,0.12],max:[0.52,0.17,0.18]});
const boxNearPath=sideBox(0.005);

test('FEA02 reachable: the fixture, every corner reached',()=>{
 const a=analyseCell(fx,policy,ctx);expect(verdicts(fx)).toEqual({'nozzle-stand':'reachable',handoff:'reachable'});
 for(const s of a.stations)expect(s.corners).toEqual({tested:8,reached:8});expect(a.cycle.complete).toBe(true);
 expect(a.cycle.ticks).toBe(a.segments.reduce((n,s)=>n+s.ticks,0)+fx.motion.gripWaitTicks+fx.motion.releaseWaitTicks);
 expect(a.cycle.seconds).toBeCloseTo(a.cycle.ticks*0.02,12);expect(a.cycle.perHour).toBeCloseTo(3600/a.cycle.seconds,9);
 expect(a.segments.every(s=>s.sweep==='clear')).toBe(true);expect(a.notes).toEqual(['INERTIAL_TORQUE_NOT_COMPUTED','NO_HUMAN_SAFETY_CONCLUSION']);
});
test('FEA02 unreachable: a station 1.2 m away names the solver reason',()=>{
 const a=analyseCell(withStation(fx,'nozzle-stand',{position:[1.2,0,0.3]}),policy,ctx),s=a.stations.find(x=>x.stationId==='nozzle-stand')!;
 expect(s.verdict).toBe('unreachable');expect(s.reasons[0]!.code).toMatch(/^IK_(UNREACHABLE|JOINT_LIMIT)$/);expect(s.reasons[0]!.value).toBeGreaterThan(0);
 expect(a.cycle.complete).toBe(false);expect(a.cycle.seconds).toBe(0);expect(a.cycle.perHour).toBe(0);expect(a.notes).toContain('CYCLE_INCOMPLETE');
 expect(a.segments.some(x=>x.sweep==='not_run')).toBe(true);
});
test('FEA02 collision: a box across the approach names the pair and the place on the segment',()=>{
 const s=analyseCell(withStatic(fx,boxAcrossApproach),policy,ctx).stations.find(x=>x.stationId==='nozzle-stand')!;
 expect(s.verdict).toBe('collision');expect(s.reasons[0]).toMatchObject({code:'SEGMENT_COLLISION',pair:expect.stringContaining('wall')});expect(s.reasons[0]!.fraction).toBeGreaterThan(0);
 expect(s.reasons[0]!.segment).toHaveLength(2);
});
test('FEA02 marginal: a box 5 mm from the path, every input measured',()=>{
 const s=analyseCell(withBasis(withStatic(fx,boxNearPath),'measured'),policy,ctx).stations.find(x=>x.stationId==='nozzle-stand')!;
 expect(s.verdict).toBe('marginal');expect(s.reasons.map(r=>r.code)).toEqual(['CLEARANCE_LOW']);expect(s.reasons[0]!.value).toBeCloseTo(0.005,3);expect(s.dependsOn).toEqual([]);
});
test('FEA02 needs_measurement: the same layout with assumed inputs',()=>{
 const s=analyseCell(withStatic(fx,boxNearPath),policy,ctx).stations.find(x=>x.stationId==='nozzle-stand')!;
 expect(s.verdict).toBe('needs_measurement');expect(s.dependsOn.length).toBeGreaterThan(0);expect(s.dependsOn).toContainEqual({path:`/statics/${fx.statics.length}`,basis:'assumed'});
});
test('review focus 3: a solution on another branch is flagged, not reported reachable',()=>{
 const tight=sealFeasibilityPolicy(strip({...policy,ik:{...policy.ik,maxBranchJumpRad:{...policy.ik.maxBranchJumpRad,value:0.05}}}));
 const s=analyseCell(fx,tight,ctx).stations[0]!;expect(s.verdict).not.toBe('reachable');
 expect(s.reasons.find(r=>r.code==='IK_BRANCH_JUMP')).toMatchObject({joint:expect.any(String),value:expect.any(Number),limit:0.05});
});
test('the static load is the gravity torque over the drive limit, with the payload only while held',()=>{
 const a=analyseCell(fx,policy,ctx),lift=a.targets.find(t=>t.targetId.endsWith('nozzle-stand/lift'))!,first=a.targets.find(t=>t.targetId.endsWith('nozzle-stand/approach'))!;
 const pay={massKg:fx.payload.massKg,comInToolM:fx.payload.comInToolM};
 expect(lift.staticLoadFraction![1]).toBeCloseTo(Math.abs(gravityTorque(model.inertial,lift.q!,pay)[1]!)/model.torqueLimitNm[1]!,12);
 expect(first.staticLoadFraction![1]).toBeCloseTo(Math.abs(gravityTorque(model.inertial,first.q!)[1]!)/model.torqueLimitNm[1]!,12);
 expect(lift.staticLoadFraction![1]).not.toBeCloseTo(Math.abs(gravityTorque(model.inertial,lift.q!)[1]!)/model.torqueLimitNm[1]!,6);
});
test('the IK solutions of the fixture are its taught waypoints',()=>{
 const w=cell.programs.waypoints,name:Record<string,string>={'nozzle-stand/approach':'pickApproach','nozzle-stand':'pick','nozzle-stand/lift':'lift',high:'high','handoff/approach':'placeApproach',handoff:'place','handoff/retreat':'placeApproach',home:'home'};
 for(const t of analyseCell(fx,policy,ctx).targets){const n=name[t.targetId.replace(/^\d+\//,'')]!;expect(n,t.targetId).toBeDefined();
  expect(Math.max(...t.q!.map((v,i)=>Math.abs(v-w[n]![i]!))),t.targetId).toBeLessThanOrEqual(1e-6);}
});
test('no threshold is read from code: changing a policy value moves the verdict',()=>{
 expect(verdicts(withStatic(fx,boxNearPath),withPolicy('clearanceM',0.001))['nozzle-stand']).toBe('reachable');
 expect(verdicts(fx,withPolicy('jointMarginRad',1.5))['nozzle-stand']).toBe('needs_measurement');
});
test('a base yaw that is no multiple of 90 degrees inflates the static boxes and says so',()=>{
 const d=structuredClone(fx);d.arm.baseInMap.yawRad=0.3;expect(analyseCell(seal(d),policy,ctx).notes).toContain('STATIC_BOX_INFLATED');
});
test('the same inputs give the same analysis',()=>{expect(JSON.stringify(analyseCell(fx,policy,ctx))).toBe(JSON.stringify(analyseCell(fx,policy,ctx)));});
test('review: a via no IK reaches is charged to the station the move serves, never two green rows',()=>{
 const d=structuredClone(fx);d.via[0]!.tcp.position=[2,0,0.3];const a=analyseCell(seal(d),policy,ctx);
 expect(a.cycle.complete).toBe(false);expect(a.stations.some(s=>s.verdict==='unreachable')).toBe(true);
 expect(a.stations.flatMap(s=>s.reasons).some(r=>r.code.startsWith('IK_')&&r.targetId?.endsWith('/high'))).toBe(true);
});
test('review: every segment and every target is judged by some station',()=>{
 const d=structuredClone(fx);d.statics.push({id:'b',min:[0.13,-0.02,0.48],max:[0.17,0.02,0.52],basis:'assumed'});const a=analyseCell(seal(d),policy,ctx);
 const judged=new Set(a.stations.flatMap(s=>s.reasons.flatMap(r=>r.segment?[r.segment.join('>')]:[])));
 for(const s of a.segments)if(s.sweep==='COLLISION')expect(judged).toContain(`${s.from}>${s.to}`);
});
