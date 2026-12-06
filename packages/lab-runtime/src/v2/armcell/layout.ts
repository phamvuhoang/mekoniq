// The arm cell layout of the feasibility report (A1 spec §4.2, plan P8–P10): its limits, admission and digest, the arm model it is analysed against, the expansion of its sequence into
// IK targets in the arm base frame, and the tolerance corners of each station. Pure: no clock, no randomness, no child process (T-D14).
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import type {ArmCellHandoffStation,ArmCellLayoutV1,ArmCellStation,ArmFeasibilityPolicyV1} from '../../../../contracts/generated/navigation2d';
import {loadOracleProfile} from '../algorithm/checker';
import {qmul,qrotate,quaternionFromYaw,type Quat,type Vec3} from '../frames';
import type {ArmGeometry} from '../models/arm-collision';
import {XARM6_SI,type ArmModelSI,type IkTarget} from '../models/arm-kinematics';
import {readArmInertialModel,type ArmInertialModel} from '../models/arm-statics';
import {documentDigest,sealDocument,validateArmCellLayoutShape,validateFeasibilityPolicyShape} from '../navigation2d/contracts';
import {readArmCellFixture} from '../armtask/fixture';
import {readXArmFixture} from '../simulation3d/arm-cell-scene';
import type {HandoffInterfaceV1} from '../simulation3d/handoff-interface';
import {mujocoProgramSet} from '../simulation3d/mujoco-arm-ports';

export type {ArmCellLayoutV1,ArmFeasibilityPolicyV1} from '../../../../contracts/generated/navigation2d';
export const ARM_CELL_LIMITS={stations:16,via:16,statics:64,sequence:64,bytes:256*1024} as const;
export interface ArmCellProblem {code:string;path:string;detail:string}
export interface ArmAnalysisModel {modelId:'xarm6-reference';modelRevision:string;si:ArmModelSI;inertial:ArmInertialModel;torqueLimitNm:number[];geometry:ArmGeometry}
type Basis='measured'|'derived'|'nominal'|'assumed';
type AnyStation=ArmCellStation|ArmCellHandoffStation;
const DRIVE_MODEL='fixtures/drive-v1/xarm6-drive-nominal-v1.json';

/** Đọc component.json, physics.json và drive model; ARM_ANALYSIS_MODEL_INVALID khi giới hạn mô-men của drive model khác `limits.effort` của component.
 * The collision geometry is the MuJoCo arm cell's (mujocoProgramSet): the xArm capsules, the palm and the side-held cup. */
export function readArmAnalysisModel(workerRoot:string):ArmAnalysisModel{
 const f=readXArmFixture(workerRoot),component=JSON.parse(f.componentText) as {joints:{id:string;limits?:{effort?:{value:number}}}[]};
 const drive=JSON.parse(readFileSync(join(workerRoot,DRIVE_MODEL),'utf8')) as {axes:{axisId:string;torque:{limitNm:number}}[]};
 const torqueLimitNm=XARM6_SI.jointNames.map((n,i)=>{
  const axis=drive.axes.find(a=>a.axisId.endsWith(`/${n}`)),effort=component.joints.find(j=>j.id===n)?.limits?.effort?.value;
  if(!axis||!(axis.torque.limitNm>0)||axis.torque.limitNm!==effort)throw new Error(`ARM_ANALYSIS_MODEL_INVALID: ${n} drive limit ${axis?.torque.limitNm} N·m, component effort ${effort} N·m`);void i;
  return axis.torque.limitNm;});
 const oracle=loadOracleProfile().profile.mujocoArm;if(!oracle)throw new Error('ARM_ANALYSIS_MODEL_INVALID: the oracle profile has no mujocoArm block');
 const geometry=mujocoProgramSet(f,oracle,[]).collision!.geometry!;
 return {modelId:'xarm6-reference',modelRevision:XARM6_SI.revision,si:XARM6_SI,inertial:readArmInertialModel(f.componentText,XARM6_SI.toolM),torqueLimitNm,geometry};
}
export const sealArmCellLayout=(doc:Omit<ArmCellLayoutV1,'digest'>):ArmCellLayoutV1=>sealDocument(doc as ArmCellLayoutV1,'digest');
export const sealFeasibilityPolicy=(doc:Omit<ArmFeasibilityPolicyV1,'digest'>):ArmFeasibilityPolicyV1=>sealDocument(doc as ArmFeasibilityPolicyV1,'digest');

const problem=(code:string,path:string,detail:string):ArmCellProblem=>({code,path,detail});
/** ARM_CELL_LIMIT before the text is parsed; ARM_CELL_SCHEMA_INVALID for text that is not JSON. */
export function parseArmCellLayout(text:string|Uint8Array):{ok:true;value:unknown}|{ok:false;problems:ArmCellProblem[]}{
 const bytes=typeof text==='string'?Buffer.byteLength(text):text.byteLength;
 if(bytes>ARM_CELL_LIMITS.bytes)return {ok:false,problems:[problem('ARM_CELL_LIMIT','',`${bytes} bytes is over ${ARM_CELL_LIMITS.bytes}`)]};
 try{return {ok:true,value:JSON.parse(typeof text==='string'?text:Buffer.from(text).toString('utf8'))};}catch{return {ok:false,problems:[problem('ARM_CELL_SCHEMA_INVALID','','not JSON')]};}
}
/** The first number that is not finite, by JSON pointer (JSON has none; a parsed object can). */
const nonFinite=(v:unknown,path=''):string|null=>{
 if(typeof v==='number')return Number.isFinite(v)?null:path;
 if(Array.isArray(v)){for(let i=0;i<v.length;i++){const p=nonFinite(v[i],`${path}/${i}`);if(p!==null)return p;}return null;}
 if(v&&typeof v==='object'){for(const [k,x] of Object.entries(v)){const p=nonFinite(x,`${path}/${k}`);if(p!==null)return p;}}
 return null;
};
const isHandoff=(s:AnyStation):s is ArmCellHandoffStation=>'interfaceRef' in s;

/** Mã, theo thứ tự: ARM_CELL_LIMIT (trước schema, không duyệt mảng quá trần), ARM_CELL_SCHEMA_INVALID (kể cả số không hữu hạn), ARM_CELL_DIGEST_MISMATCH, rồi gom mọi lỗi ngữ nghĩa:
 * ARM_CELL_MODEL_UNKNOWN, ARM_CELL_MODEL_REVISION_MISMATCH, ARM_CELL_HOME_OUT_OF_LIMITS, ARM_CELL_ID_RESERVED, ARM_CELL_ID_DUPLICATE, ARM_CELL_QUATERNION_INVALID, ARM_CELL_STATIC_EMPTY,
 * ARM_CELL_SUPPORT_UNKNOWN, ARM_CELL_SEQUENCE_UNKNOWN, HANDOFF_INTERFACE_MISMATCH. Nothing is normalised or clipped. */
export function admitArmCellLayout(doc:unknown,ctx:{model:ArmAnalysisModel;handoff:HandoffInterfaceV1}):{ok:true;layout:ArmCellLayoutV1}|{ok:false;problems:ArmCellProblem[]}{
 const no=(problems:ArmCellProblem[])=>({ok:false as const,problems});
 if(doc&&typeof doc==='object'&&!Array.isArray(doc)){
  const limits=(['stations','via','statics','sequence'] as const).flatMap(k=>{const a=(doc as Record<string,unknown>)[k];
   return Array.isArray(a)&&a.length>ARM_CELL_LIMITS[k]?[problem('ARM_CELL_LIMIT',`/${k}`,`${a.length} items, at most ${ARM_CELL_LIMITS[k]}`)]:[];});
  if(limits.length)return no(limits);
 }
 const bad=nonFinite(doc);if(bad!==null)return no([problem('ARM_CELL_SCHEMA_INVALID',bad,'not a finite number')]);
 const shape=validateArmCellLayoutShape(doc);if(shape.length)return no(shape.map(i=>problem('ARM_CELL_SCHEMA_INVALID',i.path,`${i.code}: ${i.message}`)));
 const l=doc as ArmCellLayoutV1;
 if(documentDigest(l,'digest')!==l.digest)return no([problem('ARM_CELL_DIGEST_MISMATCH','/digest','the digest is not the hash of the document')]);
 const out:ArmCellProblem[]=[],{model,handoff}=ctx;
 if(l.arm.modelId!==model.modelId)out.push(problem('ARM_CELL_MODEL_UNKNOWN','/arm/modelId',`${l.arm.modelId} is not ${model.modelId}`));
 else if(l.arm.modelRevision!==model.modelRevision)out.push(problem('ARM_CELL_MODEL_REVISION_MISMATCH','/arm/modelRevision',`the runtime analyses revision ${model.modelRevision}`));
 l.arm.homeJointsRad.forEach((q,i)=>{const lim=model.si.limits[i]!;if(q<lim.min||q>lim.max)out.push(problem('ARM_CELL_HOME_OUT_OF_LIMITS',`/arm/homeJointsRad/${i}`,`${q} rad is outside [${lim.min}, ${lim.max}]`));});
 const named=new Set<string>(),statics=new Set<string>();
 const own=(id:string,path:string,set:Set<string>)=>{if(id==='home')out.push(problem('ARM_CELL_ID_RESERVED',path,'home is the reserved id of the home configuration'));
  else if(set.has(id))out.push(problem('ARM_CELL_ID_DUPLICATE',path,`${id} is used twice`));set.add(id);};
 const unit=(q:readonly number[],path:string)=>{if(Math.abs(Math.hypot(...q)-1)>1e-6)out.push(problem('ARM_CELL_QUATERNION_INVALID',path,`|q| = ${Math.hypot(...q)}`));};
 l.stations.forEach((s,i)=>{own(s.id,`/stations/${i}/id`,named);unit(s.tcp.quaternionXyzw,`/stations/${i}/tcp/quaternionXyzw`);});
 l.via.forEach((v,i)=>{own(v.id,`/via/${i}/id`,named);unit(v.tcp.quaternionXyzw,`/via/${i}/tcp/quaternionXyzw`);});
 l.statics.forEach((b,i)=>{own(b.id,`/statics/${i}/id`,statics);if(b.min.some((n,k)=>n>=b.max[k]!))out.push(problem('ARM_CELL_STATIC_EMPTY',`/statics/${i}`,'min must be below max on every axis'));});
 l.stations.forEach((s,i)=>{if(!statics.has(s.supportId))out.push(problem('ARM_CELL_SUPPORT_UNKNOWN',`/stations/${i}/supportId`,`no static box ${s.supportId}`));
  if(isHandoff(s)){if(s.interfaceRef.id!==handoff.id)out.push(problem('HANDOFF_INTERFACE_MISMATCH',`/stations/${i}/interfaceRef/id`,`the runtime has ${handoff.id}`));
   else if(s.interfaceRef.digest!==handoff.digest)out.push(problem('HANDOFF_INTERFACE_MISMATCH',`/stations/${i}/interfaceRef/digest`,`the runtime has ${handoff.id} at ${handoff.digest}`));}});
 l.sequence.forEach((x,i)=>{if(x!=='home'&&!named.has(x))out.push(problem('ARM_CELL_SEQUENCE_UNKNOWN',`/sequence/${i}`,`no station or via ${x}`));});
 return out.length?no(out):{ok:true,layout:l};
}

/** One IK target of the expanded sequence. `pose` is in the arm base frame; `home` has none and holds `homeQ`. */
export interface CellTarget {id:string;stationId:string|null;kind:'home'|'approach'|'station'|'lift'|'retreat'|'via';pose:IkTarget|null;homeQ:number[]|null;action:'grip'|'release'|null;held:boolean;
 /** đường dẫn các trường `assumed`/`nominal` mà đích này phụ thuộc */dependsOn:{path:string;basis:'assumed'|'nominal'}[]}
type Pose={position:Vec3;quaternionXyzw:Quat};
const toBase=(l:ArmCellLayoutV1,p:Pose):IkTarget=>{const b=l.arm.baseInMap,q=quaternionFromYaw(-b.yawRad);
 return {position:qrotate(q,[0,1,2].map(i=>p.position[i]!-b.positionM[i]!) as Vec3),quaternionXyzw:qmul(q,p.quaternionXyzw)};};
/** A station's nominal TCP in the map frame; a handoff station's TCP is in its station frame. */
const stationInMap=(s:AnyStation,offsetStation:readonly number[]=[0,0,0]):Pose=>{
 const p=s.tcp.position.map((v,i)=>v+offsetStation[i]!) as Vec3,q=s.tcp.quaternionXyzw as Quat;
 if(!isHandoff(s))return {position:p,quaternionXyzw:q};
 const y=quaternionFromYaw(s.mount.yawRad);return {position:qrotate(y,p).map((v,i)=>v+s.mount.originM[i]!) as Vec3,quaternionXyzw:qmul(y,q)};};
const shifted=(p:Pose,d:readonly number[]):Pose=>({position:p.position.map((v,i)=>v+d[i]!) as Vec3,quaternionXyzw:p.quaternionXyzw});
const weak=(path:string,basis:Basis)=>basis==='assumed'||basis==='nominal'?[{path,basis}]:[];

/** `sequence` thành dãy đích: trạm gắp ra approach → station(grip) → lift; trạm đặt ra approach → station(release) → retreat; `held` đúng từ sau grip tới release.
 * Approach and retreat back off along the tool z by approachM (arm-cell-v1's pickApproach and placeApproach); a pick then lifts straight up by liftM. */
export function expandSequence(layout:ArmCellLayoutV1,handoff:HandoffInterfaceV1):CellTarget[]{
 void handoff;const out:CellTarget[]=[],arm=weak('/arm',layout.arm.basis),payload=weak('/payload',layout.payload.basis);let held=false;
 const push=(t:Omit<CellTarget,'held'|'dependsOn'>,deps:CellTarget['dependsOn'])=>{out.push({...t,held,dependsOn:[...arm,...deps,...held?payload:[]]});};
 layout.sequence.forEach((item,n)=>{
  if(item==='home'){push({id:`${n}/home`,stationId:null,kind:'home',pose:null,homeQ:[...layout.arm.homeJointsRad],action:null},[]);return;}
  const vi=layout.via.findIndex(v=>v.id===item);
  if(vi>=0){const v=layout.via[vi]!;push({id:`${n}/${v.id}`,stationId:null,kind:'via',pose:toBase(layout,{position:v.tcp.position as Vec3,quaternionXyzw:v.tcp.quaternionXyzw as Quat}),homeQ:null,action:null},weak(`/via/${vi}`,v.basis));return;}
  const si=layout.stations.findIndex(s=>s.id===item),s=layout.stations[si]!,deps=[...weak(`/stations/${si}`,s.basis),...isHandoff(s)?weak(`/stations/${si}/mount`,s.mount.basis):[]];
  const at=stationInMap(s),t=(kind:CellTarget['kind'],p:Pose,action:CellTarget['action']=null)=>push({id:`${n}/${s.id}${kind==='station'?'':`/${kind}`}`,stationId:s.id,kind,pose:toBase(layout,p),homeQ:null,action},deps);
  const back=shifted(at,qrotate(at.quaternionXyzw,[0,0,-s.approachM]));
  if(s.role==='pick'){t('approach',back);t('station',at,'grip');held=true;t('lift',shifted(at,[0,0,(s as ArmCellStation).liftM!]));}
  else{t('approach',back);t('station',at,'release');held=false;t('retreat',back);}
 });
 return out;
}
/** 8 góc của hộp dung sai (trạm thường, ±toleranceM theo trục của hệ map) hoặc 8 điểm biên phong bì của giao diện (trạm bàn giao, P10: (±c,0,±t) và (0,±c,±t) trong hệ trạm), trong hệ đế. */
export function toleranceCorners(layout:ArmCellLayoutV1,stationId:string,handoff:HandoffInterfaceV1):IkTarget[]{
 const s=layout.stations.find(x=>x.id===stationId);if(!s)throw new Error(`ARM_CELL_STATION_UNKNOWN: ${stationId}`);
 const sign=(k:number,b:number)=>k>>b&1?1:-1;
 if(!isHandoff(s))return [0,1,2,3,4,5,6,7].map(k=>toBase(layout,shifted(stationInMap(s),s.toleranceM.map((t,i)=>sign(k,i)*t))));
 const c=handoff.receiver.centerToleranceM,t=handoff.receiver.topHeightToleranceM;
 return [0,1,2,3,4,5,6,7].map(k=>{const z=sign(k,0)*t,e=sign(k,1)*c;return toBase(layout,stationInMap(s,k>>2&1?[0,e,z]:[e,0,z]));});
}

export const ARM_CELL_CAPABILITY='arm_cell_feasibility_v1';
/** The server's policy fixture, next to the layout fixture it was proposed for. */
export const ARM_CELL_POLICY_FIXTURE='fixtures/coffee-bar-cell-v1/arm-feasibility-policy-v1.json';
/** ARM_FEASIBILITY_POLICY_INVALID: shape (by path) or a digest that is not the hash of the document. */
export function admitFeasibilityPolicy(doc:unknown):ArmFeasibilityPolicyV1{
 const shape=validateFeasibilityPolicyShape(doc);if(shape.length)throw new Error(`ARM_FEASIBILITY_POLICY_INVALID: ${shape.map(i=>`${i.path} ${i.code}`).join('; ')}`);
 const p=doc as ArmFeasibilityPolicyV1;if(documentDigest(p,'digest')!==p.digest)throw new Error('ARM_FEASIBILITY_POLICY_INVALID: /digest is not the hash of the document');
 return p;
}
/** What the route and the CLI analyse against, read from one MuJoCo worker root: the arm model, the handoff interface of arm-cell-v1 and the policy fixture. Throws when any is unreadable. */
export function readArmCellContext(workerRoot:string):{model:ArmAnalysisModel;handoff:HandoffInterfaceV1;policy:ArmFeasibilityPolicyV1}{
 return {model:readArmAnalysisModel(workerRoot),handoff:readArmCellFixture(workerRoot).handoff,policy:admitFeasibilityPolicy(JSON.parse(readFileSync(join(workerRoot,ARM_CELL_POLICY_FIXTURE),'utf8')))};
}
