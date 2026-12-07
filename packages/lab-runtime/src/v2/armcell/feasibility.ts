// The six computations of the arm cell feasibility report (A1 spec §4.3, §4.4, plan P10–P12) and the verdict of each station. Pure TypeScript, no simulation (T-D14): IK by solvePose
// chained along the sequence from the home configuration, joint margins, Jacobian condition, the capsule sweep of every segment with and without the held cup, the quintic segment time,
// and the static gravity torque over the drive limit. Every threshold comes from the policy (T-D15). The inertial torque of accelerating is not computed; the report says so.
import {quinticSegment} from '../../../../cell-adapters/src/arm-motion';
import {TICK_MS} from '../clock';
import {qrotate,quaternionFromYaw,type Vec3} from '../frames';
import {armClearance,checkArmSweep,type ArmObstacle} from '../models/arm-collision';
import {jacobianCondition,solvePose} from '../models/arm-kinematics';
import {gravityTorque} from '../models/arm-statics';
import type {HandoffInterfaceV1} from '../simulation3d/handoff-interface';
import {expandSequence,toleranceCorners,type ArmAnalysisModel,type ArmCellLayoutV1,type ArmFeasibilityPolicyV1,type CellTarget} from './layout';

export type StationVerdict='reachable'|'marginal'|'unreachable'|'collision'|'needs_measurement';
export interface Reason {code:string;detail:string;targetId?:string;segment?:[string,string];joint?:string;value?:number;limit?:number;pair?:string;fraction?:number}
export interface TargetResult {targetId:string;q:number[]|null;ikReason:string|null;residual:{positionM:number;orientationRad:number}|null;condition:number|null;maxJointDeltaRad:number|null;
 jointMarginRad:number[]|null;staticLoadFraction:number[]|null}
export interface SegmentResult {from:string;to:string;ticks:number;seconds:number;held:boolean;sweep:'clear'|'COLLISION'|'SWEEP_UNCERTAIN'|'not_run';pair:string|null;fraction:number|null;minClearanceM:number|null}
type Dep={path:string;basis:'assumed'|'nominal'};
export interface StationResult {stationId:string;verdict:StationVerdict;reasons:Reason[];corners:{tested:number;reached:number};
 minJointMarginRad:number|null;maxCondition:number|null;maxStaticLoadFraction:number|null;dependsOn:Dep[]}
export interface CellAnalysis {targets:TargetResult[];segments:SegmentResult[];stations:StationResult[];
 cycle:{ticks:number;seconds:number;perHour:number;gripWaitTicks:number;releaseWaitTicks:number;complete:boolean};notes:string[]}

/** The IK restart seed of the report (fixed, so the same inputs give the same bytes). */
export const FEASIBILITY_RNG_SEED=20261204;
/** ponytail: the margin along a segment is sampled at this many equal steps of its joint-space line; the sweep, not the sample, proves there is no collision. Finer if a margin sits near a threshold. */
const CLEARANCE_SAMPLES=64;
/** ponytail: IK continuity along a straight move at a station is followed in this many equal steps; a branch flip shows as one step or as an end that is not the target's solution. */
const CONTINUITY_STEPS=16;
const pairText=(p:readonly string[]|null|undefined)=>p?`${p[0]}:${p[1]}`:null;
const maxOf=(xs:number[])=>xs.length?Math.max(...xs):null;

export function analyseCell(layout:ArmCellLayoutV1,policy:ArmFeasibilityPolicyV1,ctx:{model:ArmAnalysisModel;handoff:HandoffInterfaceV1}):CellAnalysis{
 const {model,handoff}=ctx,si={...model.si,tolerances:{...model.si.tolerances,ikPositionM:policy.ik.positionM.value,ikAngleRad:policy.ik.angleRad.value}};
 const geometry={...model.geometry,cupRadiusM:layout.payload.heldCup.radiusM,cupHeightM:layout.payload.heldCup.heightM};
 const notes=['INERTIAL_TORQUE_NOT_COMPUTED','NO_HUMAN_SAFETY_CONCLUSION'],b=layout.arm.baseInMap,unyaw=quaternionFromYaw(-b.yawRad);
 if(Math.abs(Math.sin(2*b.yawRad))>1e-12)notes.push('STATIC_BOX_INFLATED');
 // P8: a static box in the arm base frame is the axis-aligned box of its eight corners (exact for a base yaw that is a multiple of 90 degrees, larger otherwise).
 const world:ArmObstacle[]=layout.statics.map(s=>{const cs=[0,1,2,3,4,5,6,7].map(k=>qrotate(unyaw,[0,1,2].map(i=>(k>>i&1?s.max[i]!:s.min[i]!)-b.positionM[i]!) as Vec3));
  return {id:s.id,kind:'box',min:[0,1,2].map(i=>Math.min(...cs.map(c=>c[i]!))) as Vec3,max:[0,1,2].map(i=>Math.max(...cs.map(c=>c[i]!))) as Vec3};});
 const allowedPairs=[...new Set(layout.stations.map(s=>s.supportId))].flatMap(id=>[['gripper',id],['held-cup',id]] as [string,string][]);
 const payload={massKg:layout.payload.massKg,comInToolM:layout.payload.comInToolM};
 const solve=(pose:NonNullable<CellTarget['pose']>,seed:readonly number[])=>{
  const r=solvePose(si,pose,{q:seed,rngSeed:FEASIBILITY_RNG_SEED});
  return r.ok&&r.condition>policy.ik.maxCondition.value?{...r,ok:false as const,reason:'NEAR_SINGULARITY'}:r;};
 // ---- targets: IK chained from home. A station's own pose is solved first from the previous solution, then its approach, lift or retreat from the station's solution, so the
 // straight moves at a station stay on one branch (P12). maxJointDeltaRad is the move from the previous target in the sequence (reported, not a branch test). ----
 const expanded=expandSequence(layout,handoff),targets:TargetResult[]=new Array(expanded.length);let seed=[...layout.arm.homeJointsRad];
 const result=(t:CellTarget,s:ReturnType<typeof solve>|null):TargetResult=>{
  if(!s)return {targetId:t.id,q:[...t.homeQ!],ikReason:null,residual:{positionM:0,orientationRad:0},condition:null,maxJointDeltaRad:null,jointMarginRad:null,staticLoadFraction:null};
  return s.ok?{targetId:t.id,q:s.q,ikReason:null,residual:s.residual,condition:s.condition,maxJointDeltaRad:null,jointMarginRad:null,staticLoadFraction:null}
   :{targetId:t.id,q:null,ikReason:s.reason,residual:s.residual??null,condition:s.condition??null,maxJointDeltaRad:null,jointMarginRad:null,staticLoadFraction:null};};
 for(let k=0;k<expanded.length;){
  const t=expanded[k]!;let end=k+1;
  if(t.kind==='home'){targets[k]=result(t,null);seed=[...t.homeQ!];k=end;continue;}
  if(t.stationId)while(end<expanded.length&&expanded[end]!.stationId===t.stationId&&expanded[end]!.kind!=='approach')end++;
  const group=expanded.slice(k,end),main=group.findIndex(x=>x.kind==='station'),first=main<0?0:main,r0=solve(group[first]!.pose!,seed),from=r0.ok?r0.q:seed;
  targets[k+first]=result(group[first]!,r0);
  group.forEach((x,i)=>{if(i!==first)targets[k+i]=result(x,solve(x.pose!,from));});
  const last=[...targets.slice(k,end)].reverse().find(x=>x.q);if(last)seed=last.q!;
  k=end;
 }
 let prev:number[]|null=null;
 targets.forEach((r,k)=>{if(!r.q)return;const q=r.q,held=expanded[k]!.held;
  if(prev)r.maxJointDeltaRad=Math.max(...q.map((v,i)=>Math.abs(v-prev![i]!)));if(expanded[k]!.kind==='home')r.maxJointDeltaRad=null;prev=q;
  r.condition??=jacobianCondition(si,q).condition;r.jointMarginRad=q.map((v,i)=>Math.min(v-si.limits[i]!.min,si.limits[i]!.max-v));
  r.staticLoadFraction=gravityTorque(model.inertial,q,held?payload:undefined).map((v,i)=>Math.abs(v)/model.torqueLimitNm[i]!);});
 // ---- IK continuity (P12): along each straight move between two targets of one station (approach, station, lift, retreat) the IK is followed from the first solution in
 // CONTINUITY_STEPS steps of the Cartesian line; the largest joint step, or the gap left to the second target's own solution, is the branch jump; a step
 // with no IK solution is CONTINUITY_UNVERIFIED on that move. Joint moves between targets of
 // different stations or vias are joint-space moves, large by design, and are not judged here. ----
 const jumps=new Map<string,Reason[]>();
 for(let k=1;k<expanded.length;k++){
  const a=expanded[k-1]!,z=expanded[k]!,qa=targets[k-1]!.q,qz=targets[k]!.q;if(!a.stationId||a.stationId!==z.stationId||!qa||!qz||!a.pose||!z.pose)continue;
  const step=(p:readonly number[],q:readonly number[])=>q.reduce((w,v,i)=>Math.abs(v-p[i]!)>w.value?{value:Math.abs(v-p[i]!),i}:w,{value:0,i:0});
  const qa0=a.pose.quaternionXyzw,qz0=z.pose.quaternionXyzw,sign=qa0.reduce((n,v,i)=>n+v*qz0[i]!,0)<0?-1:1;
  let q:readonly number[]=qa,worst={value:0,i:0},lost:number|null=null;
  for(let n=1;n<=CONTINUITY_STEPS;n++){const f=n/CONTINUITY_STEPS,quat=qa0.map((v,i)=>v+(sign*qz0[i]!-v)*f),norm=Math.hypot(...quat);
   const r=solve({position:a.pose.position.map((v,i)=>v+(z.pose!.position[i]!-v)*f) as Vec3,quaternionXyzw:quat.map(v=>v/norm) as [number,number,number,number]},q);
   if(!r.ok){lost=f;break;} // the line leaves the IK: its continuity cannot be followed, however close the two ends are
   const s0=step(q,r.q);if(s0.value>worst.value)worst=s0;q=r.q;}
  if(lost!==null)jumps.set(a.stationId,[...jumps.get(a.stationId)??[],{code:'CONTINUITY_UNVERIFIED',detail:`${a.id} → ${z.id}: no IK solution at ${(lost*100).toFixed(1)} % of the straight move, so it is not known to stay on one branch`,
   segment:[a.id,z.id],targetId:z.id,fraction:lost}]);
  else{const end=step(q,qz);if(end.value>worst.value)worst=end;}
  if(worst.value>policy.ik.maxBranchJumpRad.value)jumps.set(a.stationId,[...jumps.get(a.stationId)??[],{code:'IK_BRANCH_JUMP',detail:`${a.id} → ${z.id}: the IK leaves its branch, ${si.jointNames[worst.i]} steps ${worst.value.toFixed(4)} rad`,
   segment:[a.id,z.id],targetId:z.id,joint:si.jointNames[worst.i]!,value:worst.value,limit:policy.ik.maxBranchJumpRad.value}]);
 }
 // ---- segments: time and sweep between neighbouring targets that both have a solution ----
 const segments:SegmentResult[]=[];
 for(let k=1;k<expanded.length;k++){
  const a=targets[k-1]!,z=targets[k]!,held=expanded[k]!.held;
  if(!a.q||!z.q){segments.push({from:a.targetId,to:z.targetId,ticks:0,seconds:0,held,sweep:'not_run',pair:null,fraction:null,minClearanceM:null});continue;}
  const ticks=quinticSegment(a.q,z.q,{maxVelocity:si.limits.map(l=>l.maxVelocity),maxAcceleration:layout.motion.maxAccelerationRadS2,speedFraction:layout.motion.speedFraction,dtS:TICK_MS/1000}).ticks;
  const opts={world,heldCup:held,geometry,allowedPairs},sw=checkArmSweep(si,a.q,z.q,opts);
  let minClearanceM=sw.ok?Infinity:sw.clearanceM??null,near:[string,string]|null=sw.pair??null;
  if(sw.ok)for(let i=0;i<=CLEARANCE_SAMPLES;i++){const c=armClearance(si,a.q.map((v,j)=>v+(z.q![j]!-v)*i/CLEARANCE_SAMPLES),opts);if(c.clearanceM<minClearanceM!){minClearanceM=c.clearanceM;near=c.pair;}}
  segments.push({from:a.targetId,to:z.targetId,ticks,seconds:ticks*TICK_MS/1000,held,sweep:sw.ok?'clear':sw.reason!,pair:pairText(near),fraction:sw.ok?null:sw.fraction??null,
   minClearanceM:minClearanceM===Infinity?null:minClearanceM});
 }
 // ---- stations ----
 const lim=policy.marginal,staticPath=(id:string)=>{const i=layout.statics.findIndex(s=>s.id===id);const s=layout.statics[i];return s&&(s.basis==='assumed'||s.basis==='nominal')?[{path:`/statics/${i}`,basis:s.basis}]:[];};
 const stationIds=[...new Set(expanded.flatMap(t=>t.stationId?[t.stationId]:[]))];
 // a via or home target belongs to the station its move serves (the next station in the sequence; after the last one, the last), so its IK failure, its branch jump and
 // the segments touching it are judged by a station: no target or segment of the cycle is left unjudged
 const owner=expanded.map((t,k)=>t.stationId??expanded.slice(k).find(x=>x.stationId)?.stationId??expanded.slice(0,k).reverse().find(x=>x.stationId)?.stationId??null);
 const stations=stationIds.map((stationId):StationResult=>{
  const idx=expanded.flatMap((t,i)=>owner[i]===stationId?[i]:[]),own=new Set(idx.map(i=>targets[i]!.targetId)),T=idx.map(i=>targets[i]!),E=idx.map(i=>expanded[i]!);
  const S=segments.filter(s=>own.has(s.from)||own.has(s.to)),reasons:Reason[]=[];
  for(const t of T)if(!t.q)reasons.push({code:`IK_${t.ikReason}`,detail:`no IK solution for ${t.targetId}: ${t.ikReason}`,targetId:t.targetId,...t.residual?{value:t.residual.positionM}:{}});
  const nominal=T[E.findIndex(e=>e.kind==='station')];let corners={tested:0,reached:0};
  if(nominal?.q){const cs=toleranceCorners(layout,stationId,handoff);corners={tested:cs.length,reached:0};
   cs.forEach((c,k)=>{const r=solve(c,nominal.q!);if(r.ok)corners.reached++;
    else reasons.push({code:'CORNER_UNREACHABLE',detail:`tolerance corner ${k} of ${stationId}: ${r.reason}`,targetId:nominal.targetId,value:k});});}
  for(const s of S)if(s.sweep==='COLLISION')reasons.push({code:'SEGMENT_COLLISION',detail:`${s.from} → ${s.to} collides (${s.pair})`,segment:[s.from,s.to],pair:s.pair!,fraction:s.fraction!});
  const unreachable=reasons.some(r=>r.code.startsWith('IK_')||r.code==='CORNER_UNREACHABLE'),collision=reasons.some(r=>r.code==='SEGMENT_COLLISION');
  const solved=T.filter(t=>t.q),margins=solved.flatMap(t=>t.jointMarginRad!.map((m,i)=>({t,m,i}))),worst=margins.reduce<typeof margins[number]|null>((w,x)=>!w||x.m<w.m?x:w,null);
  const condition=maxOf(solved.map(t=>t.condition!)),loads=solved.flatMap(t=>t.staticLoadFraction!.map((f,i)=>({t,f,i}))),heavy=loads.reduce<typeof loads[number]|null>((w,x)=>!w||x.f>w.f?x:w,null);
  reasons.push(...jumps.get(stationId)??[]); // after the two flags: a branch jump or an unverified move is never read as unreachable, and is shown even beside a collision
  if(!unreachable&&!collision){
   if(worst&&worst.m<lim.jointMarginRad.value)reasons.push({code:'JOINT_MARGIN_LOW',detail:`${si.jointNames[worst.i]} is ${worst.m.toFixed(4)} rad from its limit at ${worst.t.targetId}`,targetId:worst.t.targetId,joint:si.jointNames[worst.i]!,value:worst.m,limit:lim.jointMarginRad.value});
   const hot=solved.find(t=>t.condition===condition);
   if(condition!==null&&condition>lim.condition.value)reasons.push({code:'CONDITION_HIGH',detail:`condition ${condition.toFixed(1)} at ${hot!.targetId}`,targetId:hot!.targetId,value:condition,limit:lim.condition.value});
   const tight=S.filter(s=>s.minClearanceM!==null).reduce<SegmentResult|null>((w,s)=>!w||s.minClearanceM!<w.minClearanceM!?s:w,null);
   if(tight&&tight.minClearanceM!<lim.clearanceM.value)reasons.push({code:'CLEARANCE_LOW',detail:`${tight.from} → ${tight.to} passes ${tight.minClearanceM!.toFixed(4)} m from ${tight.pair}`,segment:[tight.from,tight.to],pair:tight.pair!,value:tight.minClearanceM!,limit:lim.clearanceM.value});
   for(const s of S)if(s.sweep==='SWEEP_UNCERTAIN')reasons.push({code:'SEGMENT_SWEEP_UNCERTAIN',detail:`${s.from} → ${s.to}: the sweep could not prove clearance near ${s.pair}`,segment:[s.from,s.to],pair:s.pair??'',fraction:s.fraction??0});
   if(heavy&&heavy.f>lim.staticLoadFraction.value)reasons.push({code:'STATIC_LOAD_HIGH',detail:`${si.jointNames[heavy.i]} holds ${(heavy.f*100).toFixed(1)} % of its torque limit at ${heavy.t.targetId}`,targetId:heavy.t.targetId,joint:si.jointNames[heavy.i]!,value:heavy.f,limit:lim.staticLoadFraction.value});
  }
  const deps=new Map<string,Dep>();for(const d of [...E.flatMap(e=>e.dependsOn),...reasons.flatMap(r=>r.pair?r.pair.split(':').flatMap(staticPath):[])])deps.set(d.path,d);
  const dependsOn=[...deps.values()].sort((x,y)=>x.path<y.path?-1:x.path>y.path?1:0);
  const verdict:StationVerdict=unreachable?'unreachable':collision?'collision':reasons.length?(dependsOn.length?'needs_measurement':'marginal'):'reachable';
  return {stationId,verdict,reasons,corners,minJointMarginRad:worst?.m??null,maxCondition:condition,maxStaticLoadFraction:heavy?.f??null,dependsOn};
 });
 const complete=segments.every(s=>s.sweep!=='not_run')&&targets.every(t=>t.q);
 const grips=expanded.filter(t=>t.action==='grip').length,releases=expanded.filter(t=>t.action==='release').length;
 const ticks=complete?segments.reduce((n,s)=>n+s.ticks,0)+grips*layout.motion.gripWaitTicks+releases*layout.motion.releaseWaitTicks:0,seconds=ticks*TICK_MS/1000;
 if(!complete)notes.push('CYCLE_INCOMPLETE');
 return {targets,segments,stations,cycle:{ticks,seconds,perHour:seconds>0?3600/seconds:0,gripWaitTicks:layout.motion.gripWaitTicks,releaseWaitTicks:layout.motion.releaseWaitTicks,complete},notes};
}
