// Deterministic generator for robotics/simulation-mujoco/fixtures/arm-cell-v1 (A0/X0 spec §6.1, §7.2; plan P1, P2, P7, P9): the arm-only cell and handoff interface v1, every number read
// from coffee-delivery-cell-v1 (the joint fixture MJ-CELL-BV01 runs), xarm6-g2-v1 or a runtime constant; none typed in. No arm model, physics or mesh is copied: the manifest names their sha256.
// Run: pnpm exec tsx scripts/generate-arm-cell-fixture.mts [--check]   (--check: generate in memory, compare with the committed directory, exit 1 naming each differing file)
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {composePose,invertPose,qconj,qmul,quaternionFromYaw,type Pose} from '../packages/lab-runtime/src/v2/frames';
import {HANDOFF_SEQUENCE,numericFields,sealHandoffInterface,toStation,fromStation,type HandoffInterfaceV1,type StationMount} from '../packages/lab-runtime/src/v2/simulation3d/handoff-interface';
import {MUJOCO_ARM_RELEASE_TIMEOUT_TICKS} from '../packages/lab-runtime/src/v2/simulation3d/mujoco-arm-ports';
import type {ReceiverStandin} from '../packages/lab-runtime/src/v2/armtask/fixture';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..'),WORKER=join(ROOT,'robotics/simulation-mujoco'),ID='arm-cell-v1',JOINT='coffee-delivery-cell-v1',ARM='xarm6-g2-v1';
type V3=[number,number,number];type Source=HandoffInterfaceV1['sources'][number];type Row=Source extends infer S?S extends unknown?Omit<S,'field'>:never:never;
interface Link {id:string;collision:{pose:{xyzM:V3;quaternionXyzw:number[]};geometry:{kind:string;sizeM?:V3;radiusM?:number;lengthM?:number}}[]}
interface Joint {id:string;parent:string;child:string;origin:{xyzM:V3;quaternionXyzw:number[]}}
const sha=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
const text=(v:unknown)=>Buffer.from(JSON.stringify(v,null,2)+'\n');
/** The receiver body groups of plan P7, by mobile-physical.json link id; `lower-body` takes every other link whose top is below the bottom of the receiving plate. */
const GROUPS:[string,string[]][]=[['upper-tray',['tray-2/plate','tray-3/plate']],['support-left',['support-left/rod']],['support-right',['support-right/rod']]];

export function generateArmCellFixture(root:string,o:{constants?:Record<string,number>}={}):Map<string,Uint8Array>{
 const fx=join(root,'fixtures'),bytes=(p:string)=>readFileSync(join(fx,p)),doc=(p:string)=>JSON.parse(bytes(p).toString('utf8'));
 const constants={MUJOCO_ARM_RELEASE_TIMEOUT_TICKS,...o.constants};
 const P={policy:`${JOINT}/handoff-policy.json`,physical:`${JOINT}/mobile-physical.json`,load:`${JOINT}/empty-load.json`,programs:`${JOINT}/programs.json`,layout:`${ARM}/cell-layout.json`};
 const policy=doc(P.policy),physical=doc(P.physical) as {baseFrameId:string;links:Link[];joints:Joint[];drive:{leftJointId:string;wheelRadiusM:{value:number};driveFrameInBase:{xyzM:V3;quaternionXyzw:number[]}}};
 const load=doc(P.load),programsBytes=bytes(P.programs),programs=JSON.parse(programsBytes.toString('utf8')),layout=doc(P.layout),project=doc(`${JOINT}/project.json`),scene=doc(`${JOINT}/lab-world-scene.json`);
 // P1: the arm model and physics are one set of bytes in xarm6-g2-v1 and in the joint fixture.
 const componentSha256=sha(bytes(`${ARM}/component.json`)),physicsSha256=sha(bytes(`${ARM}/physics.json`));
 if(componentSha256!==sha(bytes(`${JOINT}/arm-component.json`))||physicsSha256!==sha(bytes(`${JOINT}/arm-physics.json`)))throw Error('ARM_MODEL_NOT_JOINT_MODEL');
 if(load.modelRef.sha256!==sha(bytes(P.physical)))throw Error('LOAD_PROFILE_MODEL_MISMATCH');
 const base=project.armCollisionProfile.baseInMap;
 if(base.position.some((v:number)=>v!==0)||base.quaternionXyzw.join()!==[0,0,0,1].join())throw Error('ARM_BASE_NOT_MAP_ORIGIN');// the arm base frame is the map frame below
 const support=load.supports.find((s:{supportId:string})=>s.supportId===policy.supportId);if(!support)throw Error('RECEIVING_SUPPORT_MISSING');
 // The mobile chain at the dock pose (compile_mobile.py): drive frame at dock.poseDriveMap, chassis at wheel radius above the floor.
 const inBase=new Map<string,Pose>([[physical.baseFrameId,{position:[0,0,0],quaternionXyzw:[0,0,0,1]}]]),pending=[...physical.joints];
 while(pending.length){const i=pending.findIndex(j=>inBase.has(j.parent));if(i<0)throw Error('MOBILE_CHAIN_INVALID');const j=pending.splice(i,1)[0]!;inBase.set(j.child,composePose(inBase.get(j.parent)!,{position:j.origin.xyzM,quaternionXyzw:j.origin.quaternionXyzw}));}
 const rim=physical.joints.find(j=>j.id===physical.drive.leftJointId)!.child,[X,Y,yaw]=policy.dock.poseDriveMap as V3,df=physical.drive.driveFrameInBase;
 const b0=composePose({position:[X,Y,0],quaternionXyzw:quaternionFromYaw(yaw)},invertPose({position:df.xyzM,quaternionXyzw:df.quaternionXyzw}));
 const baseMap:Pose={position:[b0.position[0]!,b0.position[1]!,physical.drive.wheelRadiusM.value-inBase.get(rim)!.position[2]!],quaternionXyzw:b0.quaternionXyzw};
 const linkMap=(id:string)=>composePose(baseMap,inBase.get(id)!),plate=linkMap(support.parentBodyId);
 const mount:StationMount={originM:[plate.position[0]!,plate.position[1]!,0],yawRad:yaw};
 const topHeightM=composePose(plate,{position:support.poseInBody.positionM,quaternionXyzw:support.poseInBody.quaternionXyzw}).position[2]!;
 const leverM=Math.hypot(plate.position[0]!-X,plate.position[1]!-Y),drive=toStation(mount,[X,Y,0]);
 // Collision shapes as station-frame corner clouds (box, sphere cube, cylinder box: worldArmObstacles' envelope).
 const corners=(l:Link)=>l.collision.flatMap(c=>{const g=c.geometry,h=g.kind==='box'?g.sizeM!.map(n=>n/2):g.kind==='sphere'?[g.radiusM!,g.radiusM!,g.radiusM!]:g.kind==='cylinder'?[g.radiusM!,g.radiusM!,g.lengthM!/2]:null;if(!h)throw Error('COLLISION_GEOMETRY_UNSUPPORTED');
  const at=composePose(linkMap(l.id),{position:c.pose.xyzM,quaternionXyzw:c.pose.quaternionXyzw});return [0,1,2,3,4,5,6,7].map(k=>toStation(mount,composePose(at,{position:h.map((v,i)=>k>>i&1?v:-v),quaternionXyzw:[0,0,0,1]}).position));});
 const aabb=(ps:V3[])=>({lo:[0,1,2].map(i=>Math.min(...ps.map(p=>p[i]!))) as V3,hi:[0,1,2].map(i=>Math.max(...ps.map(p=>p[i]!))) as V3});
 const link=(id:string)=>physical.links.find(l=>l.id===id)??(()=>{throw Error(`LINK_MISSING: ${id}`);})(),plateBox=aabb(corners(link(support.parentBodyId)));
 const named=new Set([support.parentBodyId,...GROUPS.flatMap(([,ids])=>ids)]),lower=physical.links.filter(l=>!named.has(l.id)&&aabb(corners(l)).hi[2]<plateBox.lo[2]).map(l=>l.id);
 const uncovered=physical.links.filter(l=>!named.has(l.id)&&!lower.includes(l.id)).map(l=>l.id);if(uncovered.length)throw Error(`RECEIVER_LINK_UNCOVERED: ${uncovered.join(', ')}`);
 const groups=[...GROUPS,['lower-body',lower]] as [string,string[]][],boxes=groups.map(([id,ids])=>({id,ids,...aabb(ids.flatMap(i=>corners(link(i))))}));
 // Interface v1 (spec §7.2), station frame.
 const half=[layout.tray.sizeM[0]/2,layout.tray.sizeM[1]/2] as [number,number],d=policy.dock,r=policy.receiver,cup=layout.cup;
 const centerToleranceM=d.xyToleranceM+leverM*d.yawToleranceRad,comMarginM=r.comMarginM,place=programs.targets.place;
 const placeInStation={position:toStation(mount,place.position),quaternionXyzw:[...qmul(qconj(quaternionFromYaw(yaw)),place.quaternionXyzw)]};
 const clearanceM=placeInStation.position[2]-cup.heightM/2-topHeightM;if(!(clearanceM>0))throw Error(`HANDOFF_CLEARANCE_NONPOSITIVE: ${clearanceM} m`);
 const topHeightToleranceM=clearanceM/2,cupPlace=programs.programs.choreography['cup-place'] as {waypoint:string;action?:string}[];
 const widen=(b:{lo:V3;hi:V3})=>{const r=Math.max(...[b.lo[0],b.hi[0]].flatMap(x=>[b.lo[1],b.hi[1]].map(y=>Math.hypot(x-drive[0],y-drive[1])))),dxy=d.xyToleranceM+r*d.yawToleranceRad,w=[dxy,dxy,topHeightToleranceM];
  return {minM:b.lo.map((v,i)=>v-w[i]!) as V3,maxM:b.hi.map((v,i)=>v+w[i]!) as V3};};
 const draft:Omit<HandoffInterfaceV1,'digest'>={schemaVersion:1,documentType:'handoff-interface',id:'coffee-bar-handoff-v1',revision:1,provenance:'assumed',calibration:'not_calibrated',accepted:false,frame:'station',
  payload:{kind:'cup',radiusM:cup.radiusM,heightM:cup.heightM,maxMassKg:cup.emptyMassKg+cup.drinkMassKg},
  receiver:{region:{halfExtentM:half},topHeightM,topHeightToleranceM,centerToleranceM,yawToleranceRad:d.yawToleranceRad,atRest:{maxLinearMps:d.maxLinearMps,maxAngularRadps:d.maxAngularRadps,holdTicks:d.holdTicks},
   body:boxes.map(b=>({id:b.id,...widen(b)}))},
  giver:{placeInStation,placeToleranceM:Math.min(...half)-cup.radiusM-comMarginM-centerToleranceM,withdrawal:cupPlace.slice(cupPlace.findIndex(s=>s.action==='release')+1).map(s=>s.waypoint)},
  transfer:{comMarginM,maxRelativeMps:r.maxRelativeMps,holdTicks:r.holdTicks,releaseTimeoutTicks:constants.MUJOCO_ARM_RELEASE_TIMEOUT_TICKS},
  sequence:[...HANDOFF_SEQUENCE],sources:[]};
 const fixture=(path:string,locator:string)=>({kind:'fixture' as const,path,sha256:sha(bytes(path)),locator}),derived=(locator:string)=>({kind:'derived' as const,locator});
 const dock=(k:string)=>fixture(P.policy,`dock.${k}`),chain=`the joint chain of ${P.physical} at ${P.policy} dock.poseDriveMap, chassis/base at wheel radius above the floor`;
 const rows:Record<string,Row>={
  'payload.radiusM':fixture(P.layout,'cup.radiusM'),'payload.heightM':fixture(P.layout,'cup.heightM'),'payload.maxMassKg':fixture(P.layout,'cup.emptyMassKg + cup.drinkMassKg'),
  'receiver.region.halfExtentM':fixture(P.layout,'tray.sizeM[0], tray.sizeM[1] halved'),
  'receiver.topHeightM':fixture(P.load,`z of supports[${policy.supportId}].poseInBody on ${support.parentBodyId}, placed by ${chain} (modelRef.sha256 pins the model)`),
  'receiver.topHeightToleranceM':derived('(giver.placeInStation.position[2] - payload.heightM / 2 - receiver.topHeightM) / 2: half the clearance between the cup bottom at the place pose and the support top'),
  'receiver.centerToleranceM':derived(`${P.policy} dock.xyToleranceM + |drive frame -> ${support.parentBodyId} centre| x dock.yawToleranceRad, the lever arm from ${chain}`),
  'receiver.yawToleranceRad':dock('yawToleranceRad'),'receiver.atRest.maxLinearMps':dock('maxLinearMps'),'receiver.atRest.maxAngularRadps':dock('maxAngularRadps'),'receiver.atRest.holdTicks':dock('holdTicks'),
  ...Object.fromEntries(boxes.flatMap((b,i)=>(['minM','maxM'] as const).map(k=>[`receiver.body.${i}.${k}`,fixture(P.physical,`${b.id}: ${k==='minM'?'min':'max'} corner of the axis-aligned box of the collision shapes of ${b.ids.join(', ')} in the station frame, at ${P.policy} dock.poseDriveMap; ${k==='minM'?'minus':'plus'} dock.xyToleranceM + (farthest box corner from the drive frame) x dock.yawToleranceRad in x and y, receiver.topHeightToleranceM in z`)]))),
  'giver.placeInStation.position':fixture(P.programs,'targets.place.position in the station frame'),'giver.placeInStation.quaternionXyzw':fixture(P.programs,'targets.place.quaternionXyzw in the station frame'),
  'giver.placeToleranceM':derived('min(receiver.region.halfExtentM) - payload.radiusM - transfer.comMarginM - receiver.centerToleranceM'),
  'transfer.comMarginM':fixture(P.policy,'receiver.comMarginM'),'transfer.maxRelativeMps':fixture(P.policy,'receiver.maxRelativeMps'),'transfer.holdTicks':fixture(P.policy,'receiver.holdTicks'),
  'transfer.releaseTimeoutTicks':{kind:'constant',module:'simulation3d/mujoco-arm-ports',export:'MUJOCO_ARM_RELEASE_TIMEOUT_TICKS'},
  'giver.withdrawal':fixture(P.programs,'programs.choreography.cup-place: the waypoints after the release step')};
 const fields=[...numericFields(draft as HandoffInterfaceV1),'giver.withdrawal'];
 if(fields.length!==Object.keys(rows).length||fields.some(f=>!rows[f]))throw Error('HANDOFF_SOURCES_INCOMPLETE');
 const handoff=sealHandoffInterface({...draft,sources:fields.map(field=>({field,...rows[field]}) as Source)});
 // The stand-in receiver (station frame): the plate under the region, top at topHeightM, as thick as the receiving plate's box; the body boxes un-widened.
 const thick=link(support.parentBodyId).collision[0]!.geometry.sizeM![2],box=(b:{lo:V3;hi:V3})=>({centerM:b.lo.map((v,i)=>(v+b.hi[i]!)/2) as V3,sizeM:b.lo.map((v,i)=>b.hi[i]!-v) as V3});
 const standin:ReceiverStandin={schemaVersion:1,provenance:'assumed',calibration:'not_calibrated',accepted:false,frame:'station',mount,
  support:{id:'tray',centerM:[0,0,topHeightM-thick/2],sizeM:[2*half[0],2*half[1],thick]},body:boxes.map(b=>({id:b.id,...box(b)}))};
 // The scene has axis-aligned boxes only: the tray in the arm base frame needs a station yaw that is a multiple of pi/2.
 if(Math.abs(Math.sin(2*yaw))>1e-9)throw Error('STATION_YAW_NOT_AXIS_ALIGNED');
 const swap=Math.abs(Math.sin(yaw))>0.5,s=standin.support.sizeM;
 const cellLayout={schemaVersion:1,provenance:'assumed',frame:'arm_base',nozzleStand:layout.nozzleStand,tray:{centerM:fromStation(mount,standin.support.centerM),sizeM:swap?[s[1],s[0],s[2]]:[...s]},cup,
  grasp:{pick:scene.armCell.graspFrames.pick,place:scene.armCell.graspFrames.place,approachM:layout.grasp.approachM,liftM:layout.grasp.liftM}};
 const arm=project.entities.filter((e:{id:string;kind:string})=>e.id===policy.armId&&e.kind==='arm');if(arm.length!==1)throw Error('ARM_ENTITY_MISSING');
 const armProject={schemaVersion:2,id:ID,name:'Arm cell v1 (arm only)',revision:1,updatedAt:project.updatedAt,entities:arm,
  world:{id:ID,revision:1,width:2,height:2,points:[{id:'receiver',name:'Receiving station',kind:'coffee_pickup',x:mount.originM[0],y:mount.originM[1]}],obstacles:[]},armCollisionProfile:project.armCollisionProfile};
 const files=new Map<string,Uint8Array>([['project.json',text(armProject)],['cell-layout.json',text(cellLayout)],['programs.json',programsBytes],['receiver-standin.json',text(standin)],
  ['handoff-interface.json',text(handoff)],['README.md',Buffer.from(README(handoff,leverM,clearanceM))]]);
 files.set('manifest.json',text({schemaVersion:1,id:ID,revision:1,accepted:false,armModel:{fixture:ARM,componentSha256,physicsSha256},
  files:[...files.keys()].sort().map(path=>({path,sha256:sha(files.get(path)!),bytes:files.get(path)!.length}))}));
 return files;
}
const README=(h:HandoffInterfaceV1,leverM:number,clearanceM:number)=>`# arm-cell-v1

The arm-only cell of A0 (spec 03 §6.1) and handoff interface v1 \`${h.id}\` (§7), generated by \`pnpm exec tsx scripts/generate-arm-cell-fixture.mts\` from \`${JOINT}\` (the fixture MJ-CELL-BV01 runs) and \`${ARM}\`. Software-only: \`accepted:false\`, \`not_calibrated\`, every number \`assumed\`.

- No arm model, physics or mesh is copied: \`manifest.json\` names the sha256 of \`${ARM}/component.json\` and \`physics.json\`, which are also the joint fixture's \`arm-component.json\` and \`arm-physics.json\`. \`programs.json\` is the joint fixture's, byte for byte.
- Station frame: origin is the floor projection of the receiving plate centre with the AMR at its nominal dock pose, x the AMR heading. \`receiver-standin.json\` mounts it in the arm base frame and holds the stand-in plate (top at ${h.receiver.topHeightM.toFixed(4)} m) and the nominal receiver body boxes; the interface widens each box by the dock tolerances.
- \`centerToleranceM\` uses a ${leverM.toFixed(4)} m lever arm from the drive frame to the plate centre. The cup bottom clears the plate by ${(clearanceM*1000).toFixed(3)} mm at the place pose; \`topHeightToleranceM\` is half of it.
- \`project.json\` has one arm and one \`coffee_pickup\` point at the station origin (the receiving region, T-D10). The cell layout's tray is the stand-in plate in the arm base frame.
`;
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const dir=join(WORKER,'fixtures',ID),out=generateArmCellFixture(WORKER);
 if(process.argv.includes('--check')){
  let present:string[]=[];try{present=readdirSync(dir);}catch{/* no directory: every file differs */}
  const differ=[...new Set([...out.keys(),...present])].sort().filter(p=>{try{return !out.has(p)||!Buffer.from(out.get(p)!).equals(readFileSync(join(dir,p)));}catch{return true;}});
  for(const p of differ)console.error(`ARM_CELL_FIXTURE_STALE: ${p}`);
  process.exit(differ.length?1:0);
 }
 mkdirSync(dir,{recursive:true});for(const [p,b] of out)writeFileSync(join(dir,p),b);
 console.log(`${dir}: ${out.size} files`);
}
