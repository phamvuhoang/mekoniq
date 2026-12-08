import {resolve} from 'node:path';
import {expect,test} from 'vitest';
import {MockArmPlant} from '../../packages/cell-adapters/src/mock-arm';
import {readArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import {armTaskProgramSet,type ArmTaskPlant} from '../../packages/lab-runtime/src/v2/armtask/plant';
import {readTeachPolicy,TeachSession} from '../../packages/lab-runtime/src/v2/armtask/teach';
import {XARM6_SI} from '../../packages/lab-runtime/src/v2/models/arm-kinematics';

const root=resolve('robotics/simulation-mujoco');
const cell=readArmCellFixture(root);
const programs=armTaskProgramSet(cell,{gripSettleTicks:5,dropTicks:5,liftMinM:.01});
// A2 MuJoCo review: commanded pose at tick 775 and 3 mm witness box in the arm base.
const start=[0,.04228998209298847,-.3497515991643964,-Math.PI,1.263334710038568,0];
function setup(){
 const state=MockArmPlant.initial('arm-1',undefined,programs);
 state.q=[...start];
 const arm=new MockArmPlant(state,()=>0,()=>'boot',{take:()=>null,put:()=>{}},()=>null,XARM6_SI,
  {reachTolRad:.01,settleTicks:5,followTolRad:.1,followTicks:5},programs);
 arm.setCollisionWorld([{id:'cup-only-witness',kind:'box',min:[.5015,.0535,.1025],max:[.5045,.0565,.1055]}]);
 const teach=new TeachSession({arm,programs} as ArmTaskPlant,readTeachPolicy(root),[0,cell.physics.gripper.openingMaxM],'arm-1');
 const jog=()=>teach.action({actionId:'jog',expectedRevision:0,kind:'jog',payload:{mode:'joint',joint:0,deltaRad:.05}},state.tick);
 const observe=(q:number[],heldPropIds:string[])=>arm.observe(q,[],{gripper:{openingM:.03,heldPropIds}});
 return {arm,state,jog,observe};
}

test('manual pad contact rejects the cup-only jog until the pads release the cup',()=>{
 const {arm,state,jog,observe}=setup();
 observe(start,['cup-1']);
 expect(jog).toThrow('JOG_COLLISION');
 expect(arm.jogActive()).toBe(false);
 expect(state.holding).toBeNull();
 observe(start,[]);
 jog();
 expect(arm.jogActive()).toBe(true);
});

test('the measured jog sweep includes a cup first observed after admission',()=>{
 const {arm,state,jog,observe}=setup();
 observe(start,[]);
 jog();
 arm.advance();
 observe([.05,...start.slice(1)],['cup-1']);
 expect(state.stop?.reason).toBe('ARM_COLLISION');
 expect(state.collision?.evidence?.firstFailure).toMatchObject({
  heldCupId:'cup-1',result:{reason:'COLLISION',pair:['held-cup','cup-only-witness']}
 });
});
