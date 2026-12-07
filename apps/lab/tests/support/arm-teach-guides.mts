import fixture from '../../../../robotics/simulation-mujoco/fixtures/arm-cell-v1/programs.json' with {type:'json'};
import {forwardKinematics,XARM6_SI} from '../../../../packages/lab-runtime/src/v2/models/arm-kinematics';
import {sealProgramSet} from '../../../../packages/lab-runtime/src/v2/armtask/taught';
import type {ArmProgramSetV1} from '../../src/shared/navigation2d';

const id=process.argv[2]!;
 const waypoints:ArmProgramSetV1['waypoints']={};
 for(const [k,q] of Object.entries(fixture.programs.waypoints)){
  const tcp=forwardKinematics(XARM6_SI,q).tcp;waypoints['g-'+k]={q,measuredQ:q,tcp:{position:[...tcp.position],quaternionXyzw:[...tcp.quaternionXyzw]},gripperOpeningM:.0889};
 }
const guides:Record<string,ArmProgramSetV1>={};
for(const name of ['high','placeApproach','place','lift','pickApproach','pick']){
   const route=name==='lift'?['placeApproach','high','home','pickApproach','lift']:[name];
   const program='guide-'+name,guide=sealProgramSet({schemaVersion:1,documentType:'arm-program-set',id:program,revision:1,modelId:XARM6_SI.id,modelRevision:XARM6_SI.revision,taughtIn:{runId:id,scenarioId:'MJ-ARM-TEACH01',fixture:{id:'arm-cell-v1',revision:1}},provenance:'taught_in_simulation',calibration:'not_calibrated',accepted:false,waypoints,programs:{[program]:{steps:route.map(k=>({waypoint:'g-'+k}))}},motion:{profile:'quintic-sync-v1',speedFraction:.5}});
guides[name]=guide;
}
console.log(JSON.stringify(guides));
