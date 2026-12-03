// HandoffInterfaceV1 (A0/X0 spec §7): what giver and receiver promise each other, written in the station frame (origin: floor projection of the nominal receiving centre, z up,
// x the docked receiver's nominal heading), and the pure static checks of that document. Callers supply the fixture bytes and the runtime constants.
import {createHash} from 'node:crypto';
import {composePose,invertPose,qconj,qmul,qrotate,quaternionFromYaw,type Pose} from '../frames';
import {documentDigest,sealDocument,validateHandoffInterfaceShape,type HandoffInterfaceV1,type LabWorldSceneV1,type LoadProfileV1,type RobotPhysicalModelV1} from '../navigation2d/contracts';
import {checkArmSweep,type ArmGeometry,type ArmObstacle} from '../models/arm-collision';
import {forwardKinematics,XARM6_SI} from '../models/arm-kinematics';
import {worldArmGeometry} from './world-control';
import type {ArmProgramSet} from '../../../../cell-adapters/src/mock-arm';

export type {HandoffInterfaceV1} from '../../../../contracts/generated/navigation2d';
export interface HandoffIssue {code:string;clause:string;detail:string}
export const HANDOFF_SEQUENCE=['receiver_ready','place','release_observed','receipt','giver_withdrawn','depart_allowed'] as const;
/** The envelope is closed up to this: a `derived` number is one floating-point subtraction. */
const ENVELOPE_EPS_M=1e-12;
/** Numbers that name the document, not the station: they carry no source. */
const METADATA=new Set(['schemaVersion','revision']);

/** Every numeric path of the document (e.g. 'receiver.centerToleranceM', 'receiver.body.0.minM'; a vector is one path); each must have exactly one `sources` row. */
export function numericFields(doc:HandoffInterfaceV1):string[]{
 const out:string[]=[];
 const walk=(v:unknown,path:string)=>{
  if(typeof v==='number'||Array.isArray(v)&&v.length>0&&v.every(x=>typeof x==='number'))out.push(path);
  else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v))walk(x,`${path}.${k}`);
 };
 for(const [k,v] of Object.entries(doc))if(!METADATA.has(k))walk(v,k);
 return out;
}
export const sealHandoffInterface=(doc:Omit<HandoffInterfaceV1,'digest'>):HandoffInterfaceV1=>sealDocument(doc as HandoffInterfaceV1,'digest');
/** Left side minus right side of the closing condition (spec §7.3); closed when ≤ 1e-12. */
export const envelopeSlackM=(doc:HandoffInterfaceV1):number=>doc.giver.placeToleranceM+doc.receiver.centerToleranceM+doc.payload.radiusM+doc.transfer.comMarginM-Math.min(...doc.receiver.region.halfExtentM);

export function checkHandoffInterface(doc:unknown,o:{readFixture:(path:string)=>Uint8Array|null;constants:Readonly<Record<string,number>>}):HandoffIssue[]{
 const out:HandoffIssue[]=[],add=(code:string,clause:string,detail:string)=>out.push({code,clause,detail});
 const shape=validateHandoffInterfaceShape(doc);
 if(!shape.ok)return shape.issues.map(i=>({code:'HANDOFF_SCHEMA_INVALID',clause:i.path.slice(1).replaceAll('/','.'),detail:`${i.code}: ${i.message}`}));
 const d=shape.value,digest=documentDigest(d,'digest');
 if(digest!==d.digest)add('HANDOFF_DIGEST_MISMATCH','digest',`the content hashes to ${digest}`);
 const rows=new Map<string,number>();for(const s of d.sources)rows.set(s.field,(rows.get(s.field)??0)+1);
 for(const f of numericFields(d))if(!rows.has(f))add('HANDOFF_SOURCE_MISSING',f,'the number has no source');
 for(const [f,n] of rows)if(n>1)add('HANDOFF_SOURCE_DUPLICATE',f,`${n} source rows`);
 for(const s of d.sources){
  if(s.kind==='fixture'){
   const bytes=o.readFixture(s.path),sha=bytes&&createHash('sha256').update(bytes).digest('hex');
   if(sha!==s.sha256)add('HANDOFF_SOURCE_HASH_MISMATCH',s.field,sha?`${s.path} hashes to ${sha}`:`${s.path} cannot be read`);
  }else if(s.kind==='constant'){
   const value=s.field.split('.').reduce<unknown>((v,k)=>(v as Record<string,unknown>|undefined)?.[k],d),now=Object.hasOwn(o.constants,s.export)?o.constants[s.export]:undefined;
   if(now===undefined||now!==value)add('HANDOFF_CONSTANT_MISMATCH',s.field,`${s.module} ${s.export} is ${String(now)}, the document says ${String(value)}`);
  }
 }
 const slack=envelopeSlackM(d);
 if(!(slack<=ENVELOPE_EPS_M))add('HANDOFF_ENVELOPE_OPEN','giver.placeToleranceM',`placeToleranceM + centerToleranceM + radiusM + comMarginM exceeds min(halfExtentM) by ${slack} m`);
 return out;
}

/** The station mounted in another frame: its origin and the yaw of its x axis there. */
export interface StationMount {originM:[number,number,number];yawRad:number}
export const toStation=(m:StationMount,p:readonly number[]):[number,number,number]=>qrotate(qconj(quaternionFromYaw(m.yawRad)),m.originM.map((o,i)=>p[i]!-o)) as [number,number,number];
export const fromStation=(m:StationMount,p:readonly number[]):[number,number,number]=>qrotate(quaternionFromYaw(m.yawRad),p).map((v,i)=>v+m.originM[i]!) as [number,number,number];

// ---- Static conformance of the joint fixture to the interface (spec §7.4 "Phía nhận" / "Phía giao", static rows). `mount` is the station in the arm base frame. ----
/** The joint fixture documents the checks read, parsed; `armGeometry` is the arm's collision geometry the joint run sweeps with (worldArmGeometry). */
export interface JointWorldFiles {policy:unknown;scene:LabWorldSceneV1;mobilePhysical:unknown;emptyLoad:unknown;programs:{programs:ArmProgramSet};programsBytes:Uint8Array;armGeometry:ArmGeometry}
interface Policy {supportId:string;dock:{poseDriveMap:[number,number,number];xyToleranceM:number;yawToleranceRad:number;maxLinearMps:number;maxAngularRadps:number;holdTicks:number};receiver:{maxRelativeMps:number;holdTicks:number;comMarginM:number}}
type Physical=RobotPhysicalModelV1;type Support=LoadProfileV1['supports'][number];
/** The scene's admitted files (readWorldFixture) as the documents the checks read. */
export function jointWorldFiles(scene:LabWorldSceneV1,files:ReadonlyMap<string,Uint8Array>):JointWorldFiles{
 const bytes=(p:string)=>files.get(p)??(()=>{throw Error(`JOINT_WORLD_FILE_MISSING: ${p}`);})(),doc=(p:string):unknown=>JSON.parse(Buffer.from(bytes(p)).toString('utf8'));
 return {policy:doc(scene.handoffPolicyRef.path),scene,mobilePhysical:doc(scene.models.mobilePhysical.path),emptyLoad:doc(scene.models.emptyLoad.path),
  programs:doc(scene.programsRef.path) as {programs:ArmProgramSet},programsBytes:new Uint8Array(bytes(scene.programsRef.path)),armGeometry:worldArmGeometry(scene,files)};
}
/** Every link of the receiver in the arm base frame with its drive frame at `drive` (map x, y, yaw): the chain of compile_mobile.py, chassis at wheel radius above the floor. */
function receiverLinks(w:JointWorldFiles,drive:readonly number[]):Map<string,Pose>{
 const m=w.mobilePhysical as Physical,inBase=new Map<string,Pose>([[m.baseFrameId,{position:[0,0,0],quaternionXyzw:[0,0,0,1]}]]),pending=[...m.joints];
 while(pending.length){const i=pending.findIndex(j=>inBase.has(j.parent));if(i<0)throw Error('MOBILE_CHAIN_INVALID');const j=pending.splice(i,1)[0]!;inBase.set(j.child,composePose(inBase.get(j.parent)!,{position:j.origin.xyzM,quaternionXyzw:j.origin.quaternionXyzw}));}
 const dr=m.drive,rim=dr&&m.joints.find(j=>j.id===dr.leftJointId)?.child;if(!dr||!rim)throw Error('MOBILE_CHAIN_INVALID');const df=dr.driveFrameInBase;
 const b0=composePose({position:[drive[0]!,drive[1]!,0],quaternionXyzw:quaternionFromYaw(drive[2]!)},invertPose({position:df.xyzM,quaternionXyzw:df.quaternionXyzw}));
 const base=composePose(invertPose(w.scene.armCell.arm.baseInMap),{position:[b0.position[0]!,b0.position[1]!,dr.wheelRadiusM.value-inBase.get(rim)!.position[2]!],quaternionXyzw:b0.quaternionXyzw});
 return new Map([...inBase].map(([id,p])=>[id,composePose(base,p)]));
}
const supportOf=(w:JointWorldFiles)=>{const s=(w.emptyLoad as LoadProfileV1).supports?.find(x=>x.supportId===(w.policy as Policy).supportId);return s&&(w.mobilePhysical as Physical).links.some(l=>l.id===s.parentBodyId)?s:undefined;};
const supportPose=(links:Map<string,Pose>,s:Support)=>composePose(links.get(s.parentBodyId)!,{position:s.poseInBody.positionM,quaternionXyzw:s.poseInBody.quaternionXyzw});
const yawOf=(q:readonly number[])=>Math.atan2(2*(q[3]!*q[2]!+q[0]!*q[1]!),1-2*(q[1]!**2+q[2]!**2));
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
/** The station of the joint world in the arm base frame: the floor projection of the receiving support centre with the receiver at the policy dock pose, x along its heading. */
export function jointStationMount(w:JointWorldFiles):StationMount{
 const s=supportOf(w),d=(w.policy as Policy).dock.poseDriveMap;if(!s)throw Error('RECEIVING_SUPPORT_MISSING');
 const c=supportPose(receiverLinks(w,d),s).position;return {originM:[c[0]!,c[1]!,0],yawRad:wrap(d[2]-yawOf(w.scene.armCell.arm.baseInMap.quaternionXyzw))};
}
/** Station-frame corners of a link's collision shapes (box; sphere as its cube; cylinder as its box), one array of 8 per shape: worldArmObstacles' envelope. */
const shapeCorners=(l:Physical['links'][number],at:Pose,mount:StationMount)=>l.collision.map(c=>{
 const g=c.geometry,h=g.kind==='box'?g.sizeM.map(n=>n/2):g.kind==='sphere'?[g.radiusM,g.radiusM,g.radiusM]:g.kind==='cylinder'?[g.radiusM,g.radiusM,g.lengthM/2]:null;if(!h)throw Error('COLLISION_GEOMETRY_UNSUPPORTED');
 const p=composePose(at,{position:c.pose.xyzM,quaternionXyzw:c.pose.quaternionXyzw});return [0,1,2,3,4,5,6,7].map(k=>toStation(mount,composePose(p,{position:h.map((v,i)=>k>>i&1?v:-v),quaternionXyzw:[0,0,0,1]}).position));});
const CONFORMANCE_EPS_M=1e-12;
/** The nominal dock pose and the eight sign combinations of (±xyToleranceM, ±xyToleranceM, ±yawToleranceRad) of the policy, in map x, y, yaw. */
const ninePoses=(d:Policy['dock'])=>[d.poseDriveMap,...[0,1,2,3,4,5,6,7].map(k=>d.poseDriveMap.map((v,i)=>v+(k>>i&1?1:-1)*(i<2?d.xyToleranceM:d.yawToleranceRad)))];

/** Spec §7.4 receiver side, static: support exists and holds the region, dock tolerance within centerToleranceM/yawToleranceRad, rest condition at least as tight, support height,
 * every other link inside one body box (each at the nine poses), and the policy dock pose is the scene's initial pose. `detail` names the link for RECEIVER_BODY_OUTSIDE. */
export function checkReceiverConformance(iface:HandoffInterfaceV1,mount:StationMount,world:JointWorldFiles):HandoffIssue[]{
 const out:HandoffIssue[]=[],add=(code:string,clause:string,detail:string)=>out.push({code,clause,detail});
 const p=world.policy as Policy,d=p.dock,r=iface.receiver,init=world.scene.navigation.robots[0]?.initialPoseMap;
 if(!init||d.poseDriveMap.some((v,i)=>Math.abs(i<2?v-init[i]!:wrap(v-init[i]!))>1e-9))add('RECEIVER_DOCK_POSE_MISMATCH','receiver',`policy dock.poseDriveMap ${JSON.stringify(d.poseDriveMap)}, scene initialPoseMap ${JSON.stringify(init)}`);
 const s=supportOf(world);if(!s){add('RECEIVER_SUPPORT_MISSING','receiver.region',`no support ${p.supportId} on a link of the receiver`);return out;}
 if(d.maxLinearMps>r.atRest.maxLinearMps||d.maxAngularRadps>r.atRest.maxAngularRadps||d.holdTicks<r.atRest.holdTicks)
  add('RECEIVER_REST_LOOSER','receiver.atRest',`policy dock ${d.maxLinearMps} m/s, ${d.maxAngularRadps} rad/s, ${d.holdTicks} ticks; interface ${r.atRest.maxLinearMps}, ${r.atRest.maxAngularRadps}, ${r.atRest.holdTicks}`);
 const m=world.mobilePhysical as Physical,c=toStation(mount,supportPose(receiverLinks(world,d.poseDriveMap),s).position);
 // the centre moves at most xyToleranceM plus the yaw tolerance on the lever arm from the drive frame (chord <= arc), on top of its nominal offset from the station origin
 const dv=toStation(mount,composePose(invertPose(world.scene.armCell.arm.baseInMap),{position:[d.poseDriveMap[0],d.poseDriveMap[1],0],quaternionXyzw:[0,0,0,1]}).position);
 const bound=Math.hypot(c[0],c[1])+d.xyToleranceM+Math.hypot(c[0]-dv[0],c[1]-dv[1])*d.yawToleranceRad;
 if(bound>r.centerToleranceM+CONFORMANCE_EPS_M||d.yawToleranceRad>r.yawToleranceRad)
  add('RECEIVER_CENTER_TOLERANCE_EXCEEDED','receiver.centerToleranceM',`the dock tolerance moves the region centre up to ${bound} m (interface ${r.centerToleranceM}) and yaw up to ${d.yawToleranceRad} rad (interface ${r.yawToleranceRad})`);
 const links=m.links.filter(l=>l.id!==s.parentBodyId),outside=new Set<string>();let region:string|null=null,height:string|null=null;
 const ring=s.polygonM,ccw=ring.reduce((a,v,i)=>a+v[0]!*ring[(i+1)%ring.length]![1]!-ring[(i+1)%ring.length]![0]!*v[1]!,0)>0?1:-1;
 for(const pose of ninePoses(d)){
  const at=receiverLinks(world,pose),sp=supportPose(at,s),top=toStation(mount,sp.position)[2];
  if(height===null&&!(Math.abs(top-r.topHeightM)<=r.topHeightToleranceM))height=`support top at ${top} m with the drive at ${JSON.stringify(pose)}`;
  // region corners (station, at the support top) in the support frame must lie inside its polygon
  const inv=invertPose({position:toStation(mount,sp.position),quaternionXyzw:qmul(qconj(quaternionFromYaw(mount.yawRad)),sp.quaternionXyzw)}),[hx,hy]=r.region.halfExtentM as [number,number];
  for(const [x,y] of [[-hx,-hy],[hx,-hy],[hx,hy],[-hx,hy]] as const){const q=composePose(inv,{position:[x,y,top],quaternionXyzw:[0,0,0,1]}).position;
   if(region===null&&ring.some((a,i)=>{const b=ring[(i+1)%ring.length]!;return ccw*((b[0]!-a[0]!)*(q[1]!-a[1]!)-(b[1]!-a[1]!)*(q[0]!-a[0]!))< -CONFORMANCE_EPS_M;}))region=`region corner (${x}, ${y}) is off ${s.supportId} with the drive at ${JSON.stringify(pose)}`;}
  for(const l of links)if(!outside.has(l.id)&&shapeCorners(l,at.get(l.id)!,mount).some(cs=>!r.body.some(b=>cs.every(v=>v.every((x,i)=>x>=b.minM[i]!-CONFORMANCE_EPS_M&&x<=b.maxM[i]!+CONFORMANCE_EPS_M)))))outside.add(l.id);
 }
 if(region)add('RECEIVER_REGION_NOT_CONTAINED','receiver.region',region);
 if(height)add('RECEIVER_TOP_HEIGHT_OUT','receiver.topHeightM',height);
 for(const id of links.map(l=>l.id).filter(id=>outside.has(id)))add('RECEIVER_BODY_OUTSIDE','receiver.body',id);
 return out;
}

/** The place TCP of the joint program within this of giver.placeInStation (spec §7.4); its orientation within the model's IK angle tolerance. */
const PLACE_MATCH_M=0.001;
/** Spec §7.4 giver side, static: FK of the place waypoint is placeInStation, the steps after release are the withdrawal, checkArmSweep of every consecutive cup-place segment
 * against the body boxes in the arm base frame (held cup up to the release step), the policy's receipt criteria at least as tight as `transfer`, and the arm cell programs are the joint ones byte for byte.
 * `detail` names the body box for GIVER_SWEEP_HITS_BODY; the clause names the segment and the arm part. */
export function checkGiverConformance(iface:HandoffInterfaceV1,mount:StationMount,world:JointWorldFiles,armCellProgramsBytes:Uint8Array):HandoffIssue[]{
 const out:HandoffIssue[]=[],add=(code:string,clause:string,detail:string)=>out.push({code,clause,detail});
 const set=world.programs.programs,steps=set.choreography['cup-place']??[],release=steps.findIndex(s=>s.action==='release'),g=iface.giver;
 const placeQ=release<0?undefined:set.waypoints[steps[release]!.waypoint];
 if(!placeQ)add('GIVER_PLACE_MISMATCH','giver.placeInStation','cup-place has no release step at a known waypoint');
 else{const tcp=forwardKinematics(XARM6_SI,placeQ).tcp,pos=toStation(mount,tcp.position),q=qmul(qconj(quaternionFromYaw(mount.yawRad)),tcp.quaternionXyzw);
  const dm=Math.hypot(...pos.map((v,i)=>v-g.placeInStation.position[i]!)),da=2*Math.acos(Math.min(1,Math.abs(q.reduce((a,v,i)=>a+v*g.placeInStation.quaternionXyzw[i]!,0))));
  if(!(dm<=PLACE_MATCH_M&&da<=XARM6_SI.tolerances.ikAngleRad))add('GIVER_PLACE_MISMATCH','giver.placeInStation',`FK of ${steps[release]!.waypoint} is ${dm} m and ${da} rad from placeInStation`);}
 const after=release<0?[]:steps.slice(release+1).map(s=>s.waypoint);
 if(JSON.stringify(after)!==JSON.stringify(g.withdrawal))add('GIVER_WITHDRAWAL_MISMATCH','giver.withdrawal',`cup-place after release: ${JSON.stringify(after)}`);
 const rp=(world.policy as Policy).receiver,t=iface.transfer;
 if(rp.maxRelativeMps>t.maxRelativeMps||rp.holdTicks<t.holdTicks||rp.comMarginM<t.comMarginM)
  add('GIVER_RECEIPT_LOOSER','transfer',`policy receiver ${rp.maxRelativeMps} m/s, ${rp.holdTicks} ticks, ${rp.comMarginM} m; interface ${t.maxRelativeMps}, ${t.holdTicks}, ${t.comMarginM}`);
 // body boxes in the arm base frame: the box of the eight station corners (exact for a station yaw that is a multiple of pi/2, larger otherwise)
 const boxes:ArmObstacle[]=iface.receiver.body.map(b=>{const cs=[0,1,2,3,4,5,6,7].map(k=>fromStation(mount,[0,1,2].map(i=>k>>i&1?b.maxM[i]!:b.minM[i]!)));
  return {id:b.id,kind:'box',min:[0,1,2].map(i=>Math.min(...cs.map(c=>c[i]!))),max:[0,1,2].map(i=>Math.max(...cs.map(c=>c[i]!)))};}),ids=new Set(boxes.map(b=>b.id));
 for(let i=0;i+1<steps.length;i++){
  const a=steps[i]!.waypoint,b=steps[i+1]!.waypoint,r=checkArmSweep(XARM6_SI,set.waypoints[a]!,set.waypoints[b]!,{world:boxes,heldCup:i<release,geometry:world.armGeometry});
  if(!r.ok)add('GIVER_SWEEP_HITS_BODY',`cup-place ${a} -> ${b}: ${r.pair?.find(x=>!ids.has(x))??'arm'} ${r.reason} at ${r.fraction}, clearance ${r.clearanceM} m`,r.pair?.find(x=>ids.has(x))??(r.pair??[]).join('/'));
 }
 if(!Buffer.from(armCellProgramsBytes).equals(Buffer.from(world.programsBytes)))add('GIVER_PROGRAMS_DIFFER','giver','the arm cell programs are not the joint fixture\'s bytes');
 return out;
}
