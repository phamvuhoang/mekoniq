import {expect,test} from 'vitest';
import {resolve} from 'node:path';
import {admitGripper,admitJog,readTeachPolicy,type JogContext} from '../../packages/lab-runtime/src/v2/armtask/teach';
import {readArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import {armTaskProgramSet} from '../../packages/lab-runtime/src/v2/armtask/plant';
import {XARM6_SI,forwardKinematics} from '../../packages/lab-runtime/src/v2/models/arm-kinematics';
import {validateActionV2} from '../../packages/lab-runtime/src/v2/contracts';
const root=resolve('robotics/simulation-mujoco'),cell=readArmCellFixture(root),set=armTaskProgramSet(cell,{gripSettleTicks:5,dropTicks:5,liftMinM:.01});
function ctx():JogContext{return {commandedQ:set.waypoints.home!,policy:readTeachPolicy(root),model:XARM6_SI,world:[],geometry:set.collision!.geometry,
 heldCup:false,gripperRangeM:[0,cell.physics.gripper.openingMaxM],maxAcceleration:cell.physics.maxAccelerationRadS2};}
test('a joint and TCP command reach their admitted goals',()=>{
 const c=ctx(),d=admitJog({mode:'joint',joint:2,deltaRad:.05},c);expect(d).toMatchObject({ok:true,goal:c.commandedQ.map((v,i)=>v+(i===2?.05:0))});
 const a=forwardKinematics(c.model,c.commandedQ).tcp,cart=admitJog({mode:'tcp',linearM:[.001,0,0],angularRad:[0,0,0]},c);
 expect(cart.ok).toBe(true);if(cart.ok)expect(forwardKinematics(c.model,cart.goal).tcp.position[0]-a.position[0]).toBeCloseTo(.001,5);
});
test('step size, zero, joint limit, collision, duration and gripper admission reject before movement',()=>{
 const c=ctx(),j={mode:'joint' as const,joint:0,deltaRad:.05};
 expect(admitJog({...j,deltaRad:.051},c)).toMatchObject({ok:false,code:'JOG_STEP_TOO_LARGE'});
 expect(admitJog({...j,deltaRad:0},c)).toMatchObject({ok:false,code:'JOG_STEP_ZERO'});
 expect(admitJog(j,{...c,commandedQ:[c.model.limits[0]!.max,...c.commandedQ.slice(1)]})).toMatchObject({ok:false,code:'JOG_JOINT_LIMIT'});
 expect(admitJog(j,{...c,world:[{kind:'sphere',id:'blocked',center:forwardKinematics(c.model,c.commandedQ).tcp.position,radiusM:.1}]})).toMatchObject({ok:false,code:'JOG_COLLISION'});
 c.policy.jog.maxSegmentTicks.value=1;expect(admitJog(j,c)).toMatchObject({ok:false,code:'JOG_SEGMENT_TOO_LONG'});
 expect(admitGripper(-1,c).ok).toBe(false);expect(admitGripper(.02,c).ok).toBe(true);
});
test('all teach actions have closed shapes and a joint jog rejects a mixed payload',()=>{
 const valid=(kind:string,payload:object)=>validateActionV2({actionId:'a',expectedRevision:0,kind,payload}).ok;
 expect(valid('jog',{mode:'joint',joint:2,deltaRad:.02})).toBe(true);expect(valid('gripper',{openingM:.02})).toBe(true);
 expect(valid('saveWaypoint',{name:'pick1'})).toBe(true);expect(valid('jog',{mode:'joint',joint:2,deltaRad:.02,linearM:[0,0,1]})).toBe(false);
});
test('a TCP jog checks both IK condition and branch continuity before motion',()=>{
 const c=ctx(),cart={mode:'tcp' as const,linearM:[.001,0,0],angularRad:[0,0,0]};
 c.policy.jog.maxCondition.value=1;expect(admitJog(cart,c)).toMatchObject({ok:false,code:'JOG_CONDITION_HIGH'});
 c.policy.jog.maxCondition.value=1000;c.policy.jog.maxBranchJumpRad.value=1e-7;
 expect(admitJog(cart,c)).toMatchObject({ok:false,code:'JOG_BRANCH_JUMP'});
});
test('unresolved clearance at the swept base link refuses a jog',()=>{
 const c=ctx(),r=c.geometry.linkRadiiM![0]!+.002+.0001;
 const d=admitJog({mode:'joint',joint:0,deltaRad:.03},{...c,world:[{kind:'sphere',id:'near-base',center:[r,0,.05],radiusM:.002}]});
 expect(d).toMatchObject({ok:false,code:'JOG_SWEEP_UNCERTAIN'});
});
