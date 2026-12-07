import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import Ajv from 'ajv';
import type {ArmTeachPolicyV1} from '../../../../contracts/generated/navigation2d';
import policySchema from '../../../../contracts/schemas/arm-teach-policy-v1.schema.json';
import {hashJson} from '../hash';
export type {ArmTeachPolicyV1};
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

import {quinticSegment} from '../../../../cell-adapters/src/arm-motion';
import {checkArmSweep,type ArmGeometry,type ArmObstacle} from '../models/arm-collision';
import {forwardKinematics,solvePose,type ArmModelSI} from '../models/arm-kinematics';
import {qmul,type Vec3,type Quat} from '../frames';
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
