// The arm task plants (A0 spec §6.3, T-D03, T-D08, T-D11): one interface over the mock arm (kinematic, grip as an event) and the MuJoCo xArm 6 (contact grip) of an arm-only run. Both drive the
// MockArmPlant state machine behind a MockArmAdapter, so commands keep "accepted is not done", reconcile and no blind resend. The runner feeds and collects props, the plant steps one 20 ms tick
// per call and returns what it observed in the station frame. No wall clock: report times are tick x TICK_MS from tick 0.
import {join} from 'node:path';
import {MockArmAdapter,MockArmPlant,type ArmCupWorld,type ArmProgramSet} from '../../../../cell-adapters/src/mock-arm';
import type {CellAdapter} from '../../../../cell-adapters/src/contract';
import {loadOracleProfile} from '../algorithm/checker';
import {TICK_MS} from '../clock';
import {composePose,invertPose} from '../frames';
import {hashJson} from '../hash';
import type {ArmObstacle} from '../models/arm-collision';
import {XARM6_SI} from '../models/arm-kinematics';
import type {ArmCellSceneV1,Sim3DSnapshotV1} from '../navigation2d/contracts';
import {holdSlot,irsimCapacity,releaseSlot} from '../navigation2d/runner';
import {WorkerLostError,type IRSimWorkerClient,type SpawnOptions} from '../navigation2d/worker-client';
import {ARM_CELL_ALLOWED_CONTACTS,writeArmCellBundle} from '../simulation3d/arm-cell-scene';
import {fromStation,toStation,type StationMount} from '../simulation3d/handoff-interface';
import {MUJOCO_MAX_ACTIVE_RUNS,MUJOCO_SLOT,type MujocoRuntimeOptions} from '../simulation3d/mujoco';
import {cellSupports,errorDetail,lostDetail,MUJOCO_ARM_RELEASE_TIMEOUT_TICKS,mujocoProgramSet,workerDetail} from '../simulation3d/mujoco-arm-ports';
import {SIM3D_FATAL_CODES,spawnMujocoWorker} from '../simulation3d/worker-client';
import type {TeachTick} from './teach-record';
import type {ArmCellFixture,ReceiverStandin} from './fixture';

type V3=[number,number,number];
/** Bộ chương trình của run chỉ có tay máy trên MuJoCo: byte của fixture, cộng khối contact của đường ghép và hình học va chạm có các hộp body.
 * The fixture's programs, the joint path's contact block (mujoco-world-ports.ts, field by field) and the xArm capsule geometry with the cell's static allowed pairs (gripper and held cup on the
 * nozzle stand and the tray); the stand-in's body boxes join the swept world (setCollisionWorld), where no pair allows them. */
export function armTaskProgramSet(cell:ArmCellFixture,oracle:{gripSettleTicks:number;dropTicks:number;liftMinM:number}):ArmProgramSet{
 return {...mujocoProgramSet(cell,oracle,ARM_CELL_ALLOWED_CONTACTS),contact:{openM:cell.physics.gripper.openingMaxM,closedM:0,gripSettleTicks:oracle.gripSettleTicks,dropTicks:oracle.dropTicks,
  liftMinM:oracle.liftMinM,releaseTimeoutTicks:MUJOCO_ARM_RELEASE_TIMEOUT_TICKS,releaseObservationRequired:true,releaseSettleTicks:25}};
}
/** What one program runs on this set: its steps, the waypoints they reach, the model, the motion, the contact block and the collision block. PROGRAM_NOT_APPROVED for a program the set lacks. */
export function armProgramHash(programs:ArmProgramSet,program:string):string{
 const steps=programs.choreography[program];if(!steps)throw new Error(`PROGRAM_NOT_APPROVED: ${program}`);
 return hashJson({program,modelId:programs.modelId,steps,waypoints:Object.fromEntries(steps.map(s=>[s.waypoint,programs.waypoints[s.waypoint]])),motion:programs.motion,contact:programs.contact??null,collision:programs.collision??null});
}
/** One tick as the plant saw it, station frame. Mock: the commanded state (opening = the commanded open or 0). MuJoCo: the engine's measured joints, opening, pads and props. */
export interface ArmTaskObservation {tick:number;q:number[];applied?:TeachTick['targets'];dq?:number[];dqBasis?:'engine'|'derived';gripperOpeningM:number|null;heldPropIds:string[];collisionIds:string[];
 props:{propId:string;xyzStationM:[number,number,number];restingOn:string|null}[]}
/** The plant is gone (worker lost, a hold refused) or closed: the running program is unknown, the arm latched. `code` is the arm's stop reason. */
export class ArmTaskPlantLost extends Error {constructor(readonly code:string,readonly detail?:string){super(detail?`${code}: ${detail}`:code);this.name='ArmTaskPlantLost';}}
export interface ArmTaskPlant {readonly id:'mock_arm'|'mujoco_arm';readonly engineVersion:string|null;readonly grip:'commanded_mock'|'contact';
 readonly adapter:CellAdapter;readonly arm:MockArmPlant;readonly sceneDigest:string|null;readonly programs:ArmProgramSet;
 stepRaw?(targets:TeachTick['targets'],placements:TeachTick['placements']):Promise<ArmTaskObservation>;
 /** Một tick 20 ms. placements: pose (hệ trạm) để sinh vật, null để lấy vật đi. Ném ArmTaskPlantLost khi worker mất hoặc từ chối giữ. */
 step(placements:readonly {propId:string;xyzStationM:[number,number,number]|null}[]):Promise<ArmTaskObservation>;
 /** Tay máy bị chốt, không gửi gì thêm. Gọi nhiều lần vẫn an toàn. */
 close(reason:string):Promise<void>}
export interface ArmTaskPlantContext {runId:string;armId:string;directory:string;seed:number;receiverPresent:()=>boolean;
 /** Runner cấp mỗi tick: vật nào đang nằm hợp lệ trên bên nhận (Task 7 restingInsideMargin). */teachGripRadiusM?:number;releaseObservation:(o:ArmTaskObservation)=>{propId:string;valid:boolean}|undefined}

/** The receiver the arm's evidence names (receiverId, slot): the stand-in has no robot. */
const STANDIN_RECEIVER={robotId:'receiver-standin',slot:1};
const oracleOf=()=>{const o=loadOracleProfile().profile.mujocoArm;if(!o)throw new Error('ARM_ORACLE_PROFILE_MISSING: the oracle profile has no mujocoArm thresholds');return o;};
/** A station-frame box in the arm base frame: the box of its eight corners (exact for a station yaw that is a multiple of pi/2, which the fixture generator requires). */
export const baseBox=(m:StationMount,b:{id:string;centerM:readonly number[];sizeM:readonly number[]}):ArmObstacle=>{
 const cs=[0,1,2,3,4,5,6,7].map(k=>fromStation(m,b.centerM.map((c,i)=>c+(k>>i&1?.5:-.5)*b.sizeM[i]!)));
 return {id:b.id,kind:'box',min:[0,1,2].map(i=>Math.min(...cs.map(c=>c[i]!))),max:[0,1,2].map(i=>Math.max(...cs.map(c=>c[i]!)))};};
/** The swept world of the arm (arm base frame): cellSupports of the run's cell (the nozzle stand of the layout, the stand-in's tray where the run moved it), then the stand-in's body boxes. */
const sweptWorld=(cell:ArmCellFixture,standin:ReceiverStandin):ArmObstacle[]=>[...cellSupports(cell.layout).filter(o=>o.id!=='tray'),baseBox(standin.mount,standin.support),...standin.body.map(b=>baseBox(standin.mount,b))];

/** ponytail: a mock prop rests on a support whose footprint holds its centre and whose top is within 5 mm of its bottom; no physics, no tipping. */
const MOCK_REST_GAP_M=0.005;
/** The mock arm task plant: XARM6_SI, the fixture's programs without contact (grip is an event), the cups a ledger. take() hands over the cup resting on a source support (any but the stand-in's),
 * put() sets it at giver.placeInStation (xy) on the stand-in support. A placement of a held cup is refused as the worker refuses it (PROP_HELD): the arm latches, nothing is placed then or later. */
export function mockArmTaskPlant(cell:ArmCellFixture,standin:ReceiverStandin,ctx:ArmTaskPlantContext):ArmTaskPlant{
 const programs=armTaskProgramSet(cell,oracleOf()),world=sweptWorld(cell,standin),supports=world.slice(0,2),m=standin.mount,h=cell.layout.cup.heightM;
 const props=new Map<string,V3>(); // props not held, station frame
 const restingOn=(p:readonly number[])=>{const b=fromStation(m,p);return supports.find(s=>s.kind==='box'&&[0,1].every(i=>b[i]!>=s.min[i]!&&b[i]!<=s.max[i]!)&&Math.abs(b[2]-h/2-s.max[2]!)<=MOCK_REST_GAP_M)?.id??null;};
 const cups:ArmCupWorld={take:id=>{if(ctx.teachGripRadiusM!==undefined&&Math.hypot(...arm.tcp(state.q).map((v,i)=>v-cell.layout.grasp.pick.position[i]!))>ctx.teachGripRadiusM)return null;
   const hit=[...props].find(([k,p])=>(id===undefined||k===id)&&![null,standin.support.id as string].includes(restingOn(p)));if(!hit)return null;props.delete(hit[0]);return hit[0];},
  put:id=>{const at=ctx.teachGripRadiusM!==undefined?toStation(m,arm.tcp(state.q)):cell.handoff.giver.placeInStation.position,s=standin.support;props.set(id,[at[0],at[1],s.centerM[2]+s.sizeM[2]/2+h/2]);}};
 delete programs.contact; // grip is an event: no contact block
 const state=MockArmPlant.initial(ctx.armId,undefined,programs);let boots=0,closed=false,refused=false;
 const arm=new MockArmPlant(state,()=>state.tick*TICK_MS,()=>`boot-${++boots}:arm`,cups,()=>ctx.receiverPresent()?STANDIN_RECEIVER:null,XARM6_SI,undefined,programs);
 arm.setCollisionWorld(world);
 const openM=cell.physics.gripper.openingMaxM,adapter=new MockArmAdapter(arm,ctx.runId,ctx.armId);
 function snapshot():ArmTaskObservation{
   const all=[...props].map(([propId,p])=>({propId,xyzStationM:[...p] as V3,restingOn:restingOn(p)}));
   if(state.holding)all.push({propId:state.holding,xyzStationM:toStation(m,arm.tcp(state.q)),restingOn:null}); // the cup centre is the TCP (grasp frames of the layout)
   return {tick:state.tick,q:[...state.q],gripperOpeningM:state.gripperCommandM??(state.gripper==='open'?openM:0),heldPropIds:state.holding?[state.holding]:[],collisionIds:[],props:all.sort((a,b)=>a.propId<b.propId?-1:1)};
 }
 return {id:'mock_arm',engineVersion:null,grip:'commanded_mock',adapter,arm,sceneDigest:null,programs,
  async step(placements){
   if(closed)throw new ArmTaskPlantLost('PLANT_CLOSED');
   if(!refused){if(placements.some(p=>p.propId===state.holding)){refused=true;arm.halt('PROP_HELD');}else for(const p of placements)if(p.xyzStationM)props.set(p.propId,[...p.xyzStationM]);else props.delete(p.propId);}
   const previousGrip=state.gripper;arm.advance();
   if(ctx.teachGripRadiusM!==undefined&&previousGrip!==state.gripper)state.gripperCommandM=state.gripper==='open'?openM:0;
   const o=snapshot();if(ctx.teachGripRadiusM!==undefined)o.applied={q:[...o.q],gripperOpeningM:o.gripperOpeningM!,mockGripperAction:previousGrip===state.gripper?null:state.gripper==='open'?'release':'grip'};return o;
  },
  async stepRaw(target,placements){
   if(closed)throw new ArmTaskPlantLost('PLANT_CLOSED');
   for(const p of placements)if(p.xyzStationM)props.set(p.propId,[...p.xyzStationM] as V3);else props.delete(p.propId);
   const before=state.gripperCommandM??openM;state.tick++;state.q=[...target.q];state.gripperCommandM=target.gripperOpeningM;
   const event=target.mockGripperAction===undefined?(before>0&&target.gripperOpeningM===0?'grip':before<openM&&target.gripperOpeningM===openM?'release':null):target.mockGripperAction;
   if(event==='grip'&&!state.holding)state.holding=cups.take();
   if(event==='release'&&state.holding){cups.put(state.holding,STANDIN_RECEIVER);state.holding=null;}
   return snapshot();
  },
  async close(reason){if(closed)return;closed=true;if(!state.stop?.latched)arm.halt(reason);}};
}

/** The MuJoCo arm task plant, in the sequence of mujoco-arm-ports.ts: it holds the host's MuJoCo slot from open to close (a failed open returns it), writes the bundle of `scene`, starts one worker,
 * `create` (sceneRef arm-cell-scene.json) and `start`; then per tick the arm generates its targets, `step` sends them with the placements (map frame), and the snapshot becomes the observation and
 * arm.observe(q, collisionIds, extras) with the runner's releaseObservation. A lost worker or a refused hold latches the arm (running program unknown) and throws ArmTaskPlantLost, then and on every
 * later step; nothing is resent and no worker replaces it. A refused placement latches the arm with the worker's code, and the tick is held without placements (none is sent again). */
export async function mujocoArmTaskPlant(cell:ArmCellFixture,scene:ArmCellSceneV1,standin:ReceiverStandin,runtime:MujocoRuntimeOptions,ctx:ArmTaskPlantContext,spawn:(o:SpawnOptions)=>Promise<IRSimWorkerClient>=spawnMujocoWorker):Promise<ArmTaskPlant>{
 if(runtime.cellDisturbance)throw new Error('WORLD_PERTURBATION_SCOPE_INVALID');
 if(!irsimCapacity(runtime.maxActiveRuns??MUJOCO_MAX_ACTIVE_RUNS,ctx.runId,MUJOCO_SLOT))throw new Error('MUJOCO_CAPACITY');
 holdSlot(MUJOCO_SLOT,ctx.runId);
 try{return await open();}catch(e){releaseSlot(MUJOCO_SLOT,ctx.runId);throw e;}
 async function open():Promise<ArmTaskPlant>{
  const oracle=oracleOf(),physics={...cell.physics,...runtime.physicsOverride},programs=armTaskProgramSet({...cell,physics},oracle),m=standin.mount;
  const state={...MockArmPlant.initial(ctx.armId,undefined,programs),plantId:'mujoco_arm' as const};let boots=0;
  // the pads say what is held: the cup world hands over exactly the cup they hold, and the engine places it
  const arm=new MockArmPlant(state,()=>state.tick*TICK_MS,()=>`boot-${++boots}:arm`,{take:id=>id??null,put:()=>{}},()=>ctx.receiverPresent()?STANDIN_RECEIVER:null,XARM6_SI,
   {reachTolRad:oracle.reachTolRad,settleTicks:oracle.settleTicks,followTolRad:oracle.followTolRad,followTicks:oracle.followTicks},programs);
  arm.setCollisionWorld(sweptWorld(cell,standin));
  const bundle=join(ctx.directory,'mujoco-arm','bundle');await writeArmCellBundle(bundle,scene,cell,physics);
  const w=await spawn({python:runtime.python,workerRoot:runtime.workerRoot,runId:ctx.runId,bundleRoot:bundle,runDirectory:join(ctx.directory,'mujoco-arm','run'),lockDigest:runtime.lockDigest,
   schemaDir:runtime.schemaDir,sceneDigest:scene.sceneDigest,...runtime.onRequestTiming?{onRequestTiming:runtime.onRequestTiming}:{},...runtime.entry?{entry:runtime.entry}:{}});
  let n=0,tick=0,refused=false,lost:{code:string;detail?:string}|undefined,closing:Promise<void>|undefined;
  const ask=(op:string,payload:unknown)=>w.request({protocol:'mekoniq-sim3d/1',requestId:`${op}-${++n}`,runId:ctx.runId,expectedTick:tick,op,payload});
  try{
   for(const [op,payload] of [['create',{sceneRef:'arm-cell-scene.json',seed:ctx.seed,arms:[{armId:ctx.armId,sceneRef:'arm-cell-scene.json'}]}],['start',{}]] as const){
    const r=await ask(op,payload);if(!r.ok)throw new Error(`MUJOCO_ARM_CREATE_FAILED: ${(r as {error:{code:string}}).error.code}`);
   }
  }catch(e){await w.close('create failed').catch(()=>{});throw e instanceof WorkerLostError?new Error(`MUJOCO_ARM_CREATE_FAILED: ${e.code}`):e;}
  const baseInMap=scene.arm.baseInMap,mapInBase=invertPose(baseInMap),openM=programs.contact!.openM;
  const inMap=(xyz:readonly number[])=>{const p=composePose(baseInMap,{position:fromStation(m,xyz),quaternionXyzw:[0,0,0,1]});return {position:[...p.position],quaternionXyzw:[...p.quaternionXyzw]};};
  const inBase=(p:readonly number[])=>[...composePose(mapInBase,{position:p,quaternionXyzw:[0,0,0,1]}).position];
  const lose=(code:string,detail?:string):never=>{if(!lost){lost={code,...detail!==undefined?{detail}:{}};arm.halt(code,detail);}throw new ArmTaskPlantLost(code,detail);};
  const send=(placements:{propId:string;pose:ReturnType<typeof inMap>|null}[],targets:{q:number[];gripperOpeningM:number})=>ask('step',{targetTick:tick+1,velocities:[],actorUpdates:[],jointTargets:[{armId:ctx.armId,positionsRad:targets.q}],
   gripperTargets:[{armId:ctx.armId,openingM:targets.gripperOpeningM}],...placements.length?{propPlacements:placements}:{}});
  async function apply(placements:TeachTick['placements'],raw?:TeachTick['targets']):Promise<ArmTaskObservation>{
    if(closing)throw new ArmTaskPlantLost('PLANT_CLOSED');
    if(lost)throw new ArmTaskPlantLost(lost.code,lost.detail);
    if(!raw)arm.advance(); // this tick's commanded joints and gripper (a latched arm holds where it stopped)
    const applied=raw??{q:[...state.commandedQ??state.q],gripperOpeningM:state.gripperCommandM??openM};
    const wire=refused?[]:placements.map(p=>({propId:p.propId,pose:p.xyzStationM?inMap(p.xyzStationM):null}));
    try{
     let r=await send(wire,applied);
     if(!r.ok){
      const {code,detail}=(r as {error:{code:string;detail?:string}}).error;
      // fatal, or a refused step that placed nothing (the plant cannot even hold): lost. A refused placement: latch with its code, and hold this tick without placements
      if((SIM3D_FATAL_CODES as readonly string[]).includes(code)||!wire.length)return lose(code,workerDetail(code,detail));
      refused=true;arm.halt(code,workerDetail(code,detail));r=await send([],applied);
      if(!r.ok){const e=(r as {error:{code:string;detail?:string}}).error;return lose(e.code,workerDetail(e.code,e.detail));}
     }
     tick++;
     const s=r.result as Sim3DSnapshotV1,a=s.arms?.[0];if(!a)return lose('ARM_SNAPSHOT_MISSING');
     const base=(s.props??[]).map(p=>({propId:p.propId,position:inBase(p.position),restingOn:p.restingOn}));
     const o:ArmTaskObservation={tick:s.tick,applied,q:[...a.positionsRad],dq:[...a.velocitiesRadS],dqBasis:'engine',gripperOpeningM:a.gripper?.openingM??null,heldPropIds:[...a.gripper?.heldPropIds??[]],collisionIds:[...a.collisionIds],
      props:base.map(p=>({propId:p.propId,xyzStationM:toStation(m,p.position),restingOn:p.restingOn}))};
     const release=ctx.releaseObservation(o);
     if(!raw)arm.observe(a.positionsRad,a.collisionIds,{...a.gripper?{gripper:{openingM:a.gripper.openingM,heldPropIds:[...a.gripper.heldPropIds]}}:{},props:base,...release?{releaseObservation:release}:{}});
     return o;
    }catch(e){if(e instanceof ArmTaskPlantLost)throw e;return e instanceof WorkerLostError?lose('WORKER_LOST',lostDetail(e)):lose('WORKER_FAILED',errorDetail(e));}
  }
  return {id:'mujoco_arm',engineVersion:runtime.engineVersion,grip:'contact',adapter:new MockArmAdapter(arm,ctx.runId,ctx.armId),arm,sceneDigest:scene.sceneDigest,programs,
   step:placements=>apply([...placements]),stepRaw:(targets,placements)=>apply(placements,targets),
   close(reason){return closing??=(async()=>{if(!state.stop?.latched)arm.halt(reason);await w.close(reason).catch(()=>{});releaseSlot(MUJOCO_SLOT,ctx.runId);})();}};
 }
}
