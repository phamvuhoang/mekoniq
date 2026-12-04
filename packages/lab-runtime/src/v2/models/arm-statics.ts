// The arm's vendor joint chain and static gravity torque (A1, spec MKQ-ENG-A1-01 TA-13 and 4.3), from component.json alone. Pure.
// The chain is the vendor joint origins, not the D-H table of arm-kinematics.ts (the two differ by about 2 um). Frames are the arm base frame, gravity is -z.
// Static only: inertial torque while accelerating is not in it. The kinematic oracle (robotics/arm-analysis) checks it against Pinocchio and MuJoCo.
import {createHash} from 'node:crypto';
import {ModelError} from '../frames';

export const GRAVITY_MPS2=9.81;
export interface Pose{positionM:[number,number,number];rotation:number[]/* 3×3 by rows, 9 numbers */}
export interface ArmInertialModel{modelId:string;componentSha256:string;jointNames:string[];
 /** six revolute joints: the joint frame in the parent frame, the axis in the joint frame */joints:{origin:Pose;axis:[number,number,number]}[];
 /** seven bodies: the base and six links; the sixth link has every gripper link at angle 0 merged into it. inertiaKgM2 is xx xy xz yy yz zz about comM, in the link frame */
 bodies:{massKg:number;comM:[number,number,number];inertiaKgM2:number[]}[];
 toolM:[number,number,number]}
export interface Payload{massKg:number;comInToolM:readonly number[]}
type V3=[number,number,number];
interface Link{id:string;massKg?:{value:number};comM?:number[];inertiaKgM2?:number[]}
interface Joint{id:string;kind:string;parent:string;child:string;axis?:number[];origin:{xyzM:number[];quaternionXyzw:number[]}}

const bad=(detail:string)=>new ModelError('ARM_INERTIAL_MODEL_INVALID',detail);
const ID=[1,0,0,0,1,0,0,0,1];
const mm=(a:readonly number[],b:readonly number[])=>[0,1,2].flatMap(i=>[0,1,2].map(j=>a[3*i]!*b[j]!+a[3*i+1]!*b[3+j]!+a[3*i+2]!*b[6+j]!));
const mv=(r:readonly number[],v:readonly number[]):V3=>[r[0]!*v[0]!+r[1]!*v[1]!+r[2]!*v[2]!,r[3]!*v[0]!+r[4]!*v[1]!+r[5]!*v[2]!,r[6]!*v[0]!+r[7]!*v[1]!+r[8]!*v[2]!];
const transpose=(r:readonly number[])=>[r[0]!,r[3]!,r[6]!,r[1]!,r[4]!,r[7]!,r[2]!,r[5]!,r[8]!];
const add=(a:readonly number[],b:readonly number[]):V3=>[a[0]!+b[0]!,a[1]!+b[1]!,a[2]!+b[2]!];
const sub=(a:readonly number[],b:readonly number[]):V3=>[a[0]!-b[0]!,a[1]!-b[1]!,a[2]!-b[2]!];
const cross=(a:readonly number[],b:readonly number[]):V3=>[a[1]!*b[2]!-a[2]!*b[1]!,a[2]!*b[0]!-a[0]!*b[2]!,a[0]!*b[1]!-a[1]!*b[0]!];
const compose=(a:Pose,b:Pose):Pose=>({positionM:add(a.positionM,mv(a.rotation,b.positionM)),rotation:mm(a.rotation,b.rotation)});
const finite=(v:unknown,n:number):v is number[]=>Array.isArray(v)&&v.length===n&&v.every(x=>typeof x==='number'&&Number.isFinite(x));
/** 3×3 by rows from a quaternion xyzw (normalised first). */
export const quatRotation=(q:readonly number[]):number[]=>{
 const n=Math.hypot(...q),[x,y,z,w]=q.map(v=>v/n) as [number,number,number,number];
 return [1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)];
};
const axisRotation=(axis:readonly number[],a:number):number[]=>{const s=Math.sin(a/2);return quatRotation([axis[0]!*s,axis[1]!*s,axis[2]!*s,Math.cos(a/2)]);};
const originOf=(j:Joint):Pose=>{
 if(!finite(j.origin?.xyzM,3)||!finite(j.origin?.quaternionXyzw,4)||!(Math.hypot(...j.origin.quaternionXyzw)>0))throw bad(`${j.id}: origin`);
 return {positionM:[...j.origin.xyzM] as V3,rotation:quatRotation(j.origin.quaternionXyzw)};
};
const bodyOf=(l:Link)=>{
 const mass=l.massKg?.value;
 if(typeof mass!=='number'||!(mass>0)||!Number.isFinite(mass)||!finite(l.comM,3)||!finite(l.inertiaKgM2,6))throw bad(`${l.id}: mass, centre of mass or inertia`);
 return {massKg:mass,comM:[...l.comM] as V3,inertiaKgM2:[...l.inertiaKgM2]};
};
/** One rigid body from parts given in one frame: mass, centre of mass, and inertia about it (parallel axis theorem). */
function merge(parts:{massKg:number;comM:V3;inertiaKgM2:number[];at:Pose}[]){
 const massKg=parts.reduce((s,p)=>s+p.massKg,0),coms=parts.map(p=>add(p.at.positionM,mv(p.at.rotation,p.comM)));
 const comM=[0,1,2].map(i=>parts.reduce((s,p,k)=>s+p.massKg*coms[k]![i]!,0)/massKg) as V3;
 const total=Array<number>(9).fill(0);
 parts.forEach((p,k)=>{
  const [xx,xy,xz,yy,yz,zz]=p.inertiaKgM2 as [number,number,number,number,number,number],r=p.at.rotation,turned=mm(mm(r,[xx,xy,xz,xy,yy,yz,xz,yz,zz]),transpose(r)),d=sub(coms[k]!,comM),dd=d[0]**2+d[1]**2+d[2]**2;
  for(let i=0;i<3;i++)for(let j=0;j<3;j++)total[3*i+j]!+=turned[3*i+j]!+p.massKg*((i===j?dd:0)-d[i]!*d[j]!);
 });
 return {massKg,comM,inertiaKgM2:[total[0]!,total[1]!,total[2]!,total[4]!,total[5]!,total[8]!]};
}

/** ARM_INERTIAL_MODEL_INVALID on a missing link, a mass that is not positive, or a gripper_fix whose origin is not the identity (the TCP is measured from the flange). */
export function readArmInertialModel(componentText:string,toolM:readonly number[]):ArmInertialModel{
 const c=JSON.parse(componentText) as {id:string;links:Link[];joints:Joint[]};
 const links=new Map(c.links.map(l=>[l.id,l])),link=(id:string)=>{const l=links.get(id);if(!l)throw bad(`link ${id} is missing`);return l;};
 let parent='base';
 const bodies=[bodyOf(link(parent))];
 const joints=[1,2,3,4,5,6].map(i=>{
  const j=c.joints.find(x=>x.id===`J${i}`);
  if(!j||j.kind!=='revolute'||j.parent!==parent||!finite(j.axis,3)||!(Math.hypot(...j.axis)>0))throw bad(`J${i} does not continue the chain from ${parent}`);
  parent=j.child;bodies.push(bodyOf(link(parent)));
  const n=Math.hypot(...j.axis);
  return {origin:originOf(j),axis:j.axis.map(v=>v/n) as V3};
 });
 const flange=parent,fix=c.joints.find(j=>j.id==='gripper_fix');
 if(!fix||fix.kind!=='fixed'||fix.parent!==flange||fix.origin.xyzM.some(v=>v!==0)||fix.origin.quaternionXyzw.slice(0,3).some(v=>v!==0))throw bad('gripper_fix must hold the gripper at the flange with the identity origin');
 const parts=[{...bodies[6]!,at:{positionM:[0,0,0] as V3,rotation:ID}}],seen=new Set<string>();
 const walk=(from:string,at:Pose)=>{
  for(const j of c.joints.filter(x=>x.parent===from)){
   if(seen.has(j.child))throw bad(`${j.child} is reached twice`);
   seen.add(j.child);
   const here=compose(at,originOf(j));parts.push({...bodyOf(link(j.child)),at:here});walk(j.child,here);
  }
 };
 walk(flange,{positionM:[0,0,0],rotation:ID});
 bodies[6]=merge(parts);
 if(!finite([...toolM],3))throw bad('tool');
 return {modelId:c.id,componentSha256:createHash('sha256').update(componentText).digest('hex'),jointNames:joints.map((_,i)=>`J${i+1}`),joints,bodies,toolM:[...toolM] as V3};
}

export function chainFrames(m:ArmInertialModel,q:readonly number[]):{links:Pose[];flange:Pose;tcp:Pose}{
 if(q.length!==m.joints.length||!q.every(Number.isFinite))throw new ModelError('JOINT_COUNT',`expected ${m.joints.length} finite angles`);
 let t:Pose={positionM:[0,0,0],rotation:ID};
 const links=m.joints.map((j,i)=>t=compose(compose(t,j.origin),{positionM:[0,0,0],rotation:axisRotation(j.axis,q[i]!)}));
 const flange=links[links.length-1]!;
 return {links,flange,tcp:compose(flange,{positionM:m.toolM,rotation:ID})};
}

/** Every mass that moves with the chain: link `after` is the index of the last joint that moves it (the payload rides the sixth link, at the TCP). */
function masses(m:ArmInertialModel,q:readonly number[],payload?:Payload){
 const f=chainFrames(m,q),at=(pose:Pose,v:readonly number[])=>add(pose.positionM,mv(pose.rotation,v));
 const moving=f.links.map((pose,i)=>({after:i,massKg:m.bodies[i+1]!.massKg,comM:at(pose,m.bodies[i+1]!.comM)}));
 if(payload)moving.push({after:f.links.length-1,massKg:payload.massKg,comM:at(f.tcp,payload.comInToolM)});
 return {f,moving};
}
/** Torque (N·m) the mechanism must hold to stand still: +∂U/∂q. The payload sits at the TCP plus comInToolM. */
export function gravityTorque(m:ArmInertialModel,q:readonly number[],payload?:Payload):number[]{
 const {f,moving}=masses(m,q,payload);
 return m.joints.map((j,i)=>{
  const pose=f.links[i]!,axis=mv(pose.rotation,j.axis);
  return moving.filter(b=>b.after>=i).reduce((s,b)=>s+b.massKg*GRAVITY_MPS2*cross(axis,sub(b.comM,pose.positionM))[2],0);
 });
}
/** Potential energy (J); only the derivative test needs it. */
export function potentialEnergy(m:ArmInertialModel,q:readonly number[],payload?:Payload):number{
 const base=m.bodies[0]!;
 return masses(m,q,payload).moving.reduce((s,b)=>s+b.massKg*GRAVITY_MPS2*b.comM[2],base.massKg*GRAVITY_MPS2*base.comM[2]);
}
