// Admission of an arm-only run (A0 spec §6.1, §6.3, §7.6, plan P6): the roles of the project (its one arm, its receiving point), the stand-in's run offset against the handoff interface's envelope,
// and the run's scene: the nominal cell (buildArmCellScene, whose 5 cm layout check stays on the nominal tray) with the stand-in's tray and body boxes moved by the offset. The station mount never
// moves: observations stay in the station frame, so the scorer sees the offset as the receiver's centre (Task 9's convention).
import {validateProjectV2,type LabProjectV2} from '../contracts';
import {composePose} from '../frames';
import {XARM6_SI} from '../models/arm-kinematics';
import {sealDocument,validateArmCellScene,type ArmCellSceneV1} from '../navigation2d/contracts';
import type {ArmTaskDefinition} from '../scenario-registry';
import {checkWorld} from '../scenario-runner';
import {buildArmCellScene} from '../simulation3d/arm-cell-scene';
import {fromStation,type HandoffInterfaceV1} from '../simulation3d/handoff-interface';
import type {MujocoRuntimeOptions} from '../simulation3d/mujoco';
import type {ArmCellFixture,ReceiverStandin} from './fixture';
import {baseBox} from './plant';

type V3=[number,number,number];
export interface ArmTaskRoles {armId:string;receiverPointId:string}
const byId=(a:{id:string},b:{id:string})=>a.id<b.id?-1:a.id>b.id?1:0;
/** Ném đúng một mã, theo thứ tự: ARM_TASK_ARM_MISSING, ARM_TASK_PROJECT_NOT_ARM_ONLY, ARM_SCENE_UNAVAILABLE, ARM_MODEL_MISMATCH, ARM_TASK_RECEIVER_POINT_MISSING, ARM_CELL_LAYOUT_MISMATCH.
 * Before them a document that is not a LabProjectV2 is INVALID_PROJECT; after them checkWorld's id and bounds checks (INVALID_PROJECT). Roles: the first arm and the first coffee_pickup point by id. */
export function admitArmTaskProject(project:unknown,cell:ArmCellFixture):{project:LabProjectV2;roles:ArmTaskRoles}{
 const valid=validateProjectV2(project);if(!valid.ok)throw new Error('INVALID_PROJECT');
 const p=structuredClone(valid.value),arm=p.entities.filter(e=>e.kind==='arm').sort(byId)[0],profile=p.armCollisionProfile;
 if(!arm)throw new Error('ARM_TASK_ARM_MISSING: the project has no arm entity');
 const other=p.entities.find(e=>e.kind!=='arm');if(other)throw new Error(`ARM_TASK_PROJECT_NOT_ARM_ONLY: entity ${other.id} is a ${other.kind}`);
 if(!profile)throw new Error('ARM_SCENE_UNAVAILABLE: the project has no armCollisionProfile');
 if(profile.modelId!==XARM6_SI.id||profile.modelRevision!==XARM6_SI.revision)throw new Error(`ARM_MODEL_MISMATCH: profile ${profile.modelId}@${profile.modelRevision.slice(0,8)}, the arm-only cell is ${XARM6_SI.id}`);
 const point=p.world.points.filter(x=>x.kind==='coffee_pickup').sort(byId)[0];
 if(!point)throw new Error('ARM_TASK_RECEIVER_POINT_MISSING: the project has no receiving point (kind coffee_pickup)');
 buildArmCellScene(p,cell,0,{armId:arm.id,propIds:['cup-1']}); // ARM_CELL_LAYOUT_MISMATCH: the nominal tray is not on the receiving point
 checkWorld(p,XARM6_SI);
 return {project:p,roles:{armId:arm.id,receiverPointId:point.id}};
}
/** INVALID_RECEIVER_OFFSET khi không hữu hạn; ARM_TASK_RECEIVER_OFFSET_OUT_OF_ENVELOPE khi |xy|>centerToleranceM hoặc |z|>topHeightToleranceM mà allowOutside không bật. Never clipped. */
export function admitReceiverOffset(offset:unknown,iface:HandoffInterfaceV1,allowOutside:boolean):{offsetM:V3;envelope:'inside'|'outside_envelope'}{
 if(!Array.isArray(offset)||offset.length!==3||!offset.every(x=>typeof x==='number'&&Number.isFinite(x)))throw new Error('INVALID_RECEIVER_OFFSET');
 const o=[...offset] as V3,inside=Math.hypot(o[0],o[1])<=iface.receiver.centerToleranceM&&Math.abs(o[2])<=iface.receiver.topHeightToleranceM;
 if(!inside&&!allowOutside)throw new Error(`ARM_TASK_RECEIVER_OFFSET_OUT_OF_ENVELOPE: (${o.join(', ')}) m is outside ${iface.receiver.centerToleranceM} m xy, ${iface.receiver.topHeightToleranceM} m z`);
 return {offsetM:o,envelope:inside?'inside':'outside_envelope'};
}
/** Scene của run: bố trí danh định qua buildArmCellScene (kiểm 5 cm như cũ), rồi mặt đỡ 'tray' và các hộp thân dời theo offset. ARM_TASK_SUPPORT_UNKNOWN khi một feed nêu mặt đỡ scene không có.
 * The body boxes join the scene's statics (arm base frame, the plant's swept boxes); the tray moves in the map frame through the profile's baseInMap. The moved stand-in keeps the station mount. */
export function buildArmTaskScene(project:LabProjectV2,cell:ArmCellFixture,task:ArmTaskDefinition,seed:number,roles:ArmTaskRoles,offsetM:readonly number[],runtime:Pick<MujocoRuntimeOptions,'padFrictionOverride'|'physicsOverride'>={}):{scene:ArmCellSceneV1;standin:ReceiverStandin}{
 const move=<T extends {centerM:V3}>(b:T):T=>({...structuredClone(b),centerM:b.centerM.map((c,i)=>c+offsetM[i]!) as V3});
 const s=cell.standin,standin:ReceiverStandin={...structuredClone(s),support:move(s.support),body:s.body.map(move)};
 const nominal=buildArmCellScene(project,{...cell,physics:{...cell.physics,...runtime.physicsOverride}},seed,{armId:roles.armId,propIds:task.feeds.map(f=>f.propId),
  extraStatics:standin.body.map(b=>baseBox(standin.mount,b)),...runtime.padFrictionOverride!==undefined?{padFriction:runtime.padFrictionOverride}:{}});
 const tray=[...composePose(nominal.arm.baseInMap,{position:fromStation(standin.mount,standin.support.centerM),quaternionXyzw:[0,0,0,1]}).position];
 const scene=sealDocument({...nominal,supports:nominal.supports.map(x=>x.id==='tray'?{...x,centerM:tray}:x)},'sceneDigest');
 const checked=validateArmCellScene(scene);if(!checked.ok)throw new Error(`ARM_SCENE_INVALID: ${checked.issues.map(i=>`${i.path} ${i.code}`).join('; ')}`);
 const unknown=task.feeds.find(f=>!scene.supports.some(x=>x.id===f.supportId));
 if(unknown)throw new Error(`ARM_TASK_SUPPORT_UNKNOWN: feed ${unknown.propId} names support ${unknown.supportId}`);
 return {scene,standin};
}
