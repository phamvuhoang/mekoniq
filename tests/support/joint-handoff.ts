import {mkdirSync,writeFileSync} from 'node:fs';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {RunReport} from '../../packages/lab-runtime/src/v2/report';
import type {LabWorldSceneV1,LoadProfileV1,RobotPhysicalModelV1} from '../../packages/lab-runtime/src/v2/navigation2d/contracts';
import type {WorldEvidenceRecord} from '../../packages/contracts/generated/navigation2d';
import {composePose,invertPose,type Pose} from '../../packages/lab-runtime/src/v2/frames';
import {loadOracleProfile} from '../../packages/lab-runtime/src/v2/algorithm/checker';
import type {ArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import type {JointWorldFiles,StationMount} from '../../packages/lab-runtime/src/v2/simulation3d/handoff-interface';
import type {worldStreamSamples} from '../../packages/lab-runtime/src/v2/simulation3d/handoff-score';
import {openCell,cellUntil,cellCampaign} from './mujoco-cell';
import {TICK_MS} from '../../packages/lab-runtime/src/v2/clock';
const RUN_EPOCH_MS=Date.parse('2026-11-01T00:00:00Z'); // scenario-runner.ts EPOCH: journal `at` is EPOCH + tick x TICK_MS
/** One full MJ-CELL-BV01 run, closed and read back from disk. The joint path is only observed. */
export async function runJointNominal(seed:number=cellCampaign.nominalSeeds[0]!):Promise<{report:RunReport;records:WorldEvidenceRecord[];scene:LabWorldSceneV1;complete:boolean;issues:string[];directory:string}>{
 const h=await openCell(seed,'joint');let report!:RunReport;
 try{await h.run.start();await cellUntil(h.run,()=>false,cellCampaign.maxTicks,50);({report}=await h.save('joint'));}
 finally{await h.run.close();}
 // after the finally, so a leftover never replaces the error of a failed run
 const left=h.processes.processes();if(left.length)throw Error(`JOINT_RUN_PROCESSES_LEFT ${JSON.stringify(left)}`);
 const {records,scene,complete,issues}=await h.readback();
 return {report,records,scene,complete,issues,directory:h.directory};
}
/** The tick the simulation itself completed at (sentinels serve.mock.fd01EndTick, joint.endTick): the last journal tick of the run, which must hold the robot released, idle, at its
 * parking spot. Read from the events' virtual time only, never from outcome.tick, which is the test driver's step boundary. Throws COMPLETION_TICK_UNDERIVABLE otherwise. */
export function completionTick(report:Pick<RunReport,'businessEvents'|'outcome'>):number{
 const tick=(at:string)=>(Date.parse(at)-RUN_EPOCH_MS)/TICK_MS,events=report.businessEvents,last=events.at(-1),t=last?tick(last.at):NaN;
 const parked=events.some(e=>e.type==='RobotReleased'&&tick(e.at)===t&&(e.state as {availability?:unknown}).availability==='idle');
 if(!parked||!Number.isInteger(t)||t<0||t>report.outcome.tick)throw Error(`COMPLETION_TICK_UNDERIVABLE ${JSON.stringify(last??null)}`);
 return t;
}
/** Writes `name` (JSON) into LAB_A0_ARTIFACT_DIR; nothing without it. */
export function writeArtifact(name:string,value:unknown):void{
 const dir=process.env.LAB_A0_ARTIFACT_DIR;if(!dir)return;mkdirSync(dir,{recursive:true});writeFileSync(join(dir,name),JSON.stringify(value,null,2)+'\n');
}
/** Runs runJointNominal and writes its full RunReport (manifest included) to joint-run-report.json in a new temporary directory; returns that path. */
export async function jointReport(seed?:number):Promise<string>{
 const {report}=await runJointNominal(seed),path=join(await mkdtemp('/tmp/mekoniq-joint-report-'),'joint-run-report.json');
 await writeFile(path,JSON.stringify(report,null,2)+'\n');return path;
}
const yawOf=(q:readonly number[])=>Math.atan2(2*(q[3]!*q[2]!+q[0]!*q[1]!),1-2*(q[1]!**2+q[2]!**2));
/** worldStreamSamples options for the joint cell, all from fixture files, none from a run: the interface station (arm-cell-v1 stand-in mount, arm base frame) moved into the map
 * by the joint scene's baseInMap; the policy's receiving support from the receiver's model chain (fixed joints from chassis/base, empty-load poseInBody), xy in the drive frame and
 * its top above the base frame (what pose3d.z reports); openM the gripper's openingMaxM (the joint path's contact.openM); the withdrawal end the last waypoint of giver.withdrawal. */
export function jointHandoffOptions(cell:ArmCellFixture,w:JointWorldFiles):Parameters<typeof worldStreamSamples>[1]{
 const m=w.mobilePhysical as RobotPhysicalModelV1,supportId=(w.policy as {supportId:string}).supportId,s=(w.emptyLoad as LoadProfileV1).supports.find(x=>x.supportId===supportId);
 if(!s||!m.drive)throw Error(`RECEIVING_SUPPORT_MISSING ${supportId}`);
 const inBase=(id:string):Pose=>{if(id===m.baseFrameId)return {position:[0,0,0],quaternionXyzw:[0,0,0,1]};const j=m.joints.find(x=>x.child===id);if(!j)throw Error(`MOBILE_CHAIN_INVALID ${id}`);
  return composePose(inBase(j.parent),{position:j.origin.xyzM,quaternionXyzw:j.origin.quaternionXyzw});};
 const top=composePose(inBase(s.parentBodyId),{position:s.poseInBody.positionM,quaternionXyzw:s.poseInBody.quaternionXyzw}).position,df=m.drive.driveFrameInBase;
 const xy=composePose(invertPose({position:df.xyzM,quaternionXyzw:df.quaternionXyzw}),{position:top,quaternionXyzw:[0,0,0,1]}).position;
 const b=w.scene.armCell.arm.baseInMap,st=cell.standin.mount,o=composePose(b,{position:st.originM,quaternionXyzw:[0,0,0,1]}).position;
 const mount:StationMount={originM:[o[0]!,o[1]!,o[2]!],yawRad:yawOf(b.quaternionXyzw)+st.yawRad},end=cell.programs.waypoints[cell.handoff.giver.withdrawal.at(-1)!];
 const reachTolRad=loadOracleProfile().profile.mujocoArm?.reachTolRad;if(!end||reachTolRad===undefined)throw Error('HANDOFF_OPTIONS_INCOMPLETE');
 return {mount,trayInDrive:{xyM:[xy[0]!,xy[1]!],topZM:top[2]!},supportId,openM:cell.physics.gripper.openingMaxM,withdrawalEndRad:end,reachTolRad};
}
