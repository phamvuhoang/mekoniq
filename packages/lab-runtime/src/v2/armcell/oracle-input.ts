// What the kinematic oracle is asked (A1, spec MKQ-ENG-A1-01 TA-10…TA-18): the configurations, the runtime's own numbers at each, and the bundle of the arm cell scene whose MJCF the
// MuJoCo side compiles. The scene is the xarm6-g2-v1 cell (the scene of MJ-BV01). The comparison is robotics/arm-analysis; this module computes only the TypeScript side.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {loadOracleProfile} from '../algorithm/checker';
import type {LabProjectV2} from '../contracts';
import {forwardKinematics,XARM6_SI} from '../models/arm-kinematics';
import {chainFrames,gravityTorque,quatRotation,readArmInertialModel,GRAVITY_MPS2,type Pose} from '../models/arm-statics';
import {buildArmCellScene,readXArmFixture,writeArmCellBundle,XARM_FIXTURE_ID} from '../simulation3d/arm-cell-scene';

export interface OracleConfiguration{id:string;q:number[];ts:{chain:{flange:Pose;tcp:Pose;gravityNm:number[];gravityPayloadNm:number[]};dh:{flangePositionM:number[];tcpPositionM:number[];flangeRotation:number[]/* 3×3 by rows, from the quaternion of forwardKinematics */}}}
export interface OracleInput{schemaVersion:1;bundleDir:string;workerRoot:string;componentSha256:string;physicsSha256:string;sceneDigest:string;
 payload:{massKg:number;comInToolM:[number,number,number]};toolM:[number,number,number];gravityMps2:number;toleranceAbs:1e-9;dhToleranceM:number;dhToleranceRad:number;configurations:OracleConfiguration[]}
/** The vendor file writes four right angles (J2, J4, J5, J6) as 1.5708, not π/2: 3.67e-6 rad each, so the D-H table's orientation can differ from the chain's by at most 1.47e-5 rad. */
export const DH_TOLERANCE_RAD=2e-5;
/** Both program sets that exist (TA-15), by the short name their configurations carry. */
const PROGRAM_SETS=[['bv01',XARM_FIXTURE_ID],['cell','coffee-delivery-cell-v1']] as const;
const json=<T>(path:string)=>JSON.parse(readFileSync(path,'utf8')) as T;

/** The twenty seeded configurations of fk-golden.json, then every waypoint of both program sets; a pose that is already listed is not listed again. */
export function oracleConfigurations(workerRoot:string):{id:string;q:number[]}[]{
 const fixtures=join(workerRoot,'fixtures');
 const golden=json<{poses:{q:number[]}[]}>(join(fixtures,XARM_FIXTURE_ID,'fk-golden.json')).poses.map((p,i)=>({id:`golden-${String(i+1).padStart(2,'0')}`,q:p.q}));
 const waypoints=PROGRAM_SETS.flatMap(([set,fixture])=>Object.entries(json<{programs:{waypoints:Record<string,number[]>}}>(join(fixtures,fixture,'programs.json')).programs.waypoints).map(([name,q])=>({id:`${set}/${name}`,q})));
 const seen=new Set<string>();
 return [...golden,...waypoints].filter(c=>!seen.has(c.q.join())&&!!seen.add(c.q.join()));
}

/** Writes the cell scene bundle into dir/bundle and returns the input that names it. */
export async function writeOracleInput(workerRoot:string,dir:string):Promise<OracleInput>{
 const root=resolve(workerRoot),bundleDir=join(resolve(dir),'bundle'),fixtureDir=join(root,'fixtures',XARM_FIXTURE_ID),fixture=readXArmFixture(root);
 const scene=buildArmCellScene(json<LabProjectV2>(join(fixtureDir,'coffee-cell-project.json')),fixture,42,{armId:'arm-1',propIds:['cup-1','cup-2']});
 await writeArmCellBundle(bundleDir,scene,fixture);
 const model=readArmInertialModel(fixture.componentText,XARM6_SI.toolM),sha=(name:string)=>createHash('sha256').update(readFileSync(join(fixtureDir,name))).digest('hex');
 const payload={massKg:fixture.layout.cup.emptyMassKg+fixture.layout.cup.drinkMassKg,comInToolM:[0,0,0] as [number,number,number]};
 const configurations=oracleConfigurations(root).map(({id,q})=>{
  const chain=chainFrames(model,q),dh=forwardKinematics(XARM6_SI,q);
  return {id,q,ts:{chain:{flange:chain.flange,tcp:chain.tcp,gravityNm:gravityTorque(model,q),gravityPayloadNm:gravityTorque(model,q,payload)},
   dh:{flangePositionM:[...dh.flange.position],tcpPositionM:[...dh.tcp.position],flangeRotation:quatRotation(dh.flange.quaternionXyzw)}}};
 });
 return {schemaVersion:1,bundleDir,workerRoot:root,componentSha256:sha('component.json'),physicsSha256:sha('physics.json'),sceneDigest:scene.sceneDigest,payload,toolM:model.toolM,
  gravityMps2:GRAVITY_MPS2,toleranceAbs:1e-9,dhToleranceM:loadOracleProfile().profile.mujocoArm!.fkTolM,dhToleranceRad:DH_TOLERANCE_RAD,configurations};
}
