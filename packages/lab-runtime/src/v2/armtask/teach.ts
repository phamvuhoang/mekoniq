import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import Ajv from 'ajv';
import type {ArmTeachPolicyV1} from '../../../../contracts/generated/navigation2d';
import policySchema from '../../../../contracts/schemas/arm-teach-policy-v1.schema.json';
import {hashJson} from '../hash';
import {quinticSegment} from '../../../../cell-adapters/src/arm-motion';
import {checkArmSweep,type ArmGeometry,type ArmObstacle} from '../models/arm-collision';
import {forwardKinematics,solvePose,XARM6_SI,type ArmModelSI} from '../models/arm-kinematics';
import {qmul,type Vec3,type Quat} from '../frames';
import type {LabActionV2} from '../contracts';
import type {ArmTaskObservation,ArmTaskPlant} from './plant';
import {RESERVED_WAYPOINTS,type ArmProgramSetV1} from './taught';

export type {ArmTeachPolicyV1};
export const isTeachScenario=(d:{armTask?:{teach?:true}})=>d.armTask?.teach===true;
export const ARM_TEACH_FIXTURE_ID='arm-teach-v1';
const validPolicy=new Ajv().compile<ArmTeachPolicyV1>(policySchema);
export function readTeachPolicy(workerRoot:string):ArmTeachPolicyV1{
 const dir=join(workerRoot,'fixtures',ARM_TEACH_FIXTURE_ID),name='arm-teach-policy-v1.json';
 try{
  const bytes=readFileSync(join(dir,name)),manifest=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8')),doc:unknown=JSON.parse(bytes.toString('utf8'));
  if(manifest.files[name]!==createHash('sha256').update(bytes).digest('hex')||!validPolicy(doc))throw Error('shape or bytes');
  const {digest,...fields}=doc;
  if(hashJson(fields)!==digest||doc.jog.stopWithinTicks.value<2*doc.jog.maxSegmentTicks.value)throw Error('digest or stopping bound');
  return doc;
 }catch(error){throw new Error('ARM_TEACH_POLICY_INVALID',{cause:error});}
}

export type JogPayload={mode:'joint';joint:number;deltaRad:number}|{mode:'tcp';linearM:number[];angularRad:number[]};
export interface JogContext {model:ArmModelSI;policy:ArmTeachPolicyV1;commandedQ:readonly number[];world:readonly ArmObstacle[];
 geometry:ArmGeometry;allowedPairs?:readonly (readonly [string,string])[];heldCup:boolean;gripperRangeM:[number,number];maxAcceleration:readonly number[]}
type Refusal={ok:false;code:string;detail:string};
const refuse=(code:string,detail=code):Refusal=>({ok:false,code,detail});
export function admitJog(p:JogPayload,c:JogContext):{ok:true;goal:number[];ticks:number}|Refusal{
 const from=c.commandedQ,j=c.policy.jog;let goal=[...from];
 if(p.mode==='joint'){
  if(!Number.isFinite(p.deltaRad)||!Number.isInteger(p.joint)||p.joint<0||p.joint>=from.length)return refuse('ARM_JOG_TARGET_INVALID');
  if(Math.abs(p.deltaRad)>j.maxJointStepRad.value)return refuse('JOG_STEP_TOO_LARGE');
  if(!p.deltaRad)return refuse('JOG_STEP_ZERO');
  goal[p.joint]=from[p.joint]!+p.deltaRad;
 }else{
  const linear=Math.hypot(...p.linearM),angle=Math.hypot(...p.angularRad);
  if(linear>j.maxLinearStepM.value||angle>j.maxAngularStepRad.value)return refuse('JOG_STEP_TOO_LARGE');
  if(linear===0&&angle===0)return refuse('JOG_STEP_ZERO');
  const tcp=forwardKinematics(c.model,from).tcp,k=angle?Math.sin(angle/2)/angle:0;
  const rotation:Quat=[p.angularRad[0]!*k,p.angularRad[1]!*k,p.angularRad[2]!*k,Math.cos(angle/2)];
  const ik=solvePose(c.model,{position:tcp.position.map((v,i)=>v+p.linearM[i]!) as Vec3,quaternionXyzw:qmul(rotation,tcp.quaternionXyzw)},{q:from,rngSeed:0});
  if(!ik.ok)return refuse('JOG_IK_'+ik.reason);
  if(ik.condition>j.maxCondition.value)return refuse('JOG_CONDITION_HIGH',String(ik.condition));
  if(ik.maxJointDeltaRad>j.maxBranchJumpRad.value)return refuse('JOG_BRANCH_JUMP',String(ik.maxJointDeltaRad));
  goal=ik.q;
 }
 for(const [i,v] of goal.entries()){
  const lim=c.model.limits[i]!,over=Math.max(lim.min-v,v-lim.max);
  if(over>0)return refuse('JOG_JOINT_LIMIT',c.model.jointNames[i]+' '+over);
 }
 const sweep=checkArmSweep(c.model,from,goal,c);
 if(!sweep.ok)return refuse('JOG_'+sweep.reason,(sweep.pair??[]).join('/'));
 const ticks=quinticSegment(from,goal,{maxVelocity:c.model.limits.map(l=>l.maxVelocity),maxAcceleration:c.maxAcceleration,speedFraction:j.speedFraction.value,dtS:.02}).ticks;
 return ticks>j.maxSegmentTicks.value?refuse('JOG_SEGMENT_TOO_LONG',String(ticks)):{ok:true,goal,ticks};
}
export function admitGripper(openingM:number,c:JogContext){
 return Number.isFinite(openingM)&&openingM>=c.gripperRangeM[0]&&openingM<=c.gripperRangeM[1]?{ok:true as const}:refuse('GRIPPER_OUT_OF_RANGE',String(openingM));
}

export const TEACH_ACTIONS=['jog','gripper','saveWaypoint','runTaught'] as const;
export const isTeachAction=(kind:string)=>TEACH_ACTIONS.some(a=>a===kind);
export class TeachSession {
 private waypoints:{name:string;q:number[];measuredQ:number[];tcp:ArmProgramSetV1['waypoints'][string]['tcp'];gripperOpeningM:number}[]=[];
 private pending?:{goal:number[];expires:number};
 private refusal:{actionId:string;code:string;detail:string;tick:number}|null=null;
 private last:{actionId:string;kind:string;tick:number}|null=null;
 constructor(readonly plant:ArmTaskPlant,readonly policy:ArmTeachPolicyV1,private range:[number,number],private armId:string){}
 context():JogContext{
  const {state}=this.plant.arm,{motion,collision}=this.plant.programs;
  if(motion.profile!=='quintic-sync-v1'||!collision)throw Error('ARM_TEACH_FIXTURE_INVALID');
  return {commandedQ:state.commandedQ??state.q,model:XARM6_SI,policy:this.policy,world:[...state.collision!.world,...state.collision?.scene?.world??[]],...collision,maxAcceleration:motion.maxAccelerationRadS2,gripperRangeM:this.range,heldCup:this.plant.arm.heldCupForSweep!==null};
 }
 reject(id:string,tick:number,code:string,detail=code):never{this.refusal={actionId:id,code,detail,tick};throw Error('INVALID_STATE:'+code);}
 action(a:LabActionV2,tick:number){
  const arm=this.plant.arm,s=arm.state,reject=(code:string,detail?:string)=>this.reject(a.actionId,tick,code,detail);
  if(a.kind==='injectFault'){
   const {faultId,entityId}=a.payload;
   if(entityId&&entityId!==this.armId)return reject('TEACH_SUBJECT_UNKNOWN');
   if(faultId!=='arm-stop'&&faultId!=='arm-estop'&&faultId!=='arm-reset')return reject('ARM_TASK_ACTION_UNSUPPORTED');
   arm.fault(faultId);this.pending=undefined;
  }else if(a.kind==='reconcile'){
   if(a.payload.subjectId!==this.armId)return reject('TEACH_SUBJECT_UNKNOWN');
   if(!arm.reconcileStop())return reject('ARM_RECONCILE_REQUIRED');
  }else{
   if(a.kind==='saveWaypoint'&&(arm.jogActive()||s.programs.some(p=>p.state==='running')||s.stop?.latched||s.stop?.reconcileRequired))return reject('WAYPOINT_NOT_AT_REST');
   if(s.stop?.latched)return reject('ARM_STOP_LATCHED');if(s.stop?.reconcileRequired)return reject('ARM_RECONCILE_REQUIRED');
   const c=this.context();
   if(a.kind==='jog'){
    if(this.pending)return reject('JOG_QUEUE_FULL');
    const d=admitJog(a.payload,{...c,commandedQ:s.jog?.goal??c.commandedQ});if(!d.ok)return reject(d.code,d.detail);
    if(s.jog)this.pending={goal:d.goal,expires:tick+this.policy.jog.holdTicks.value};
    else{const code=arm.jogTo(d.goal,this.policy.jog.speedFraction.value);if(code)return reject(code);}
   }else if(a.kind==='gripper'){
    const d=admitGripper(a.payload.openingM,c);if(!d.ok)return reject(d.code,d.detail);
    const code=arm.setGripperCommand(a.payload.openingM);if(code)return reject(code);
   }else if(a.kind==='saveWaypoint'){
    const {name}=a.payload;if(RESERVED_WAYPOINTS.includes(name))return reject('WAYPOINT_NAME_RESERVED');
    if(this.waypoints.some(w=>w.name===name))return reject('WAYPOINT_NAME_DUPLICATE');
    if(this.waypoints.length>=this.policy.waypoints.max.value)return reject('WAYPOINT_LIMIT');
    const tcp=forwardKinematics(c.model,s.q).tcp;this.waypoints.push({name,q:[...c.commandedQ],measuredQ:[...s.q],tcp:{position:[...tcp.position],quaternionXyzw:[...tcp.quaternionXyzw]},gripperOpeningM:s.gripperOpeningM??s.gripperCommandM??this.range[1]});
   }else return reject('ARM_TASK_ACTION_UNSUPPORTED');
  }
  this.last={actionId:a.actionId,kind:a.kind,tick};
 }
 beforeTick(tick:number){
  const p=this.pending;if(!p)return;const arm=this.plant.arm;
  if(tick>p.expires||arm.state.stop?.latched||arm.state.stop?.reconcileRequired){this.pending=undefined;return;}
  if(!arm.jogActive()){this.pending=undefined;arm.jogTo(p.goal,this.policy.jog.speedFraction.value);}
 }
 markProgram(id:string,tick:number){this.last={actionId:id,kind:'runTaught',tick};}
 close(){this.pending=undefined;}
 view(o:ArmTaskObservation|null){const s=this.plant.arm.state,q=s.commandedQ??s.q,tcp=forwardKinematics(XARM6_SI,s.q).tcp;
  return structuredClone({policyDigest:this.policy.digest,commandedQ:q,measuredQ:o?.q??s.q,tcp,gripperOpeningM:o?.gripperOpeningM??this.range[1],gripperCommandM:s.gripperCommandM??this.range[1],
   jog:{active:this.plant.arm.jogActive(),pending:!!this.pending},waypoints:this.waypoints,stop:s.stop??null,lastRefusal:this.refusal,lastCommand:this.last});
 }
}
export type TeachView=ReturnType<TeachSession['view']>;
