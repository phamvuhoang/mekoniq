import {expect,test} from 'vitest';
import type {JsonObject} from '../../packages/contracts/src/index';
import fixture from '../fixtures/restaurant-v1.json';
import {createRestaurantLab} from '../support/restaurant-lab';
import {createSimulator,completeSimulatedTravel} from '../support/restaurant-journey';
test('busy capable robot queues accepted work and starts it after previous stop without a dock detour',async()=>{
 const lab=await createRestaurantLab();try{
  const first=await lab.command('cashier','Mission.Create',{stops:[{action:'standby',targetId:'table-1'}]});
  expect(first.status).toBe('accepted');
  const second=await lab.command('cashier','Mission.Create',{stops:[{action:'standby',targetId:'table-2'}]});
  expect(second.status).toBe('accepted');
  expect((await lab.state<{status:string}>('mission',String(second.value.missionId))).status).toBe('queued');
  expect(await lab.count('RobotCommandIssued')).toBe(1);
  const sim=await createSimulator(lab);await completeSimulatedTravel(lab,sim,String(first.value.missionId));
  const before=await lab.state<{version:number;revision:number;currentStopId:string}>('mission',String(first.value.missionId));
  expect((await lab.command('cashier','Mission.ConfirmStop',{missionId:first.value.missionId!,expectedVersion:before.version,missionRevision:before.revision,stopId:before.currentStopId})).status).toBe('accepted');
  expect((await lab.state<{status:string}>('mission',String(second.value.missionId))).status).toBe('assigned');
  expect(await lab.count('RobotCommandIssued')).toBe(2);
  const robot=await lab.state<{missionId:string;availability:string}>('robot','sim-1');
  expect(robot).toMatchObject({missionId:second.value.missionId,availability:'busy'});
 }finally{await lab.close();}
});
test('queued cancellation leaves the active robot mission untouched',async()=>{
 const lab=await createRestaurantLab();try{
  const active=await lab.command('cashier','Mission.Create',{stops:[{action:'standby',targetId:'table-1'}]});
  const queued=await lab.command('cashier','Mission.Create',{stops:[{action:'standby',targetId:'table-2'}]});
  expect(queued.status).toBe('accepted');
  expect((await lab.command('cashier','Mission.Cancel',{missionId:queued.value.missionId!,expectedVersion:1})).status).toBe('accepted');
  expect((await lab.state<{status:string}>('mission',String(queued.value.missionId))).status).toBe('cancelled');
  expect((await lab.state<{missionId:string}>('robot','sim-1')).missionId).toBe(active.value.missionId);
  expect(await lab.count('RobotCommandIssued')).toBe(1);
 }finally{await lab.close();}
});

test('queued reassignment gives the venue to the waiting robot before the next mission can move',async()=>{
 const lab=await createRestaurantLab();try{
  await lab.seed('robot','sim-2',{...fixture.robot,id:'sim-2'} as JsonObject);
  for(const [missionId,robotId] of [['first','sim-1'],['waiting','sim-2'],['next','sim-1']]){
   expect((await lab.command('cashier','Mission.Create',{missionId,robotId,target:'table-1'})).status).toBe('accepted');
  }
  const right=(id:string)=>lab.state<JsonObject>('reservation',`__venue_movement__@${id}`);
  expect(await right('sim-2')).toMatchObject({missionId:'waiting',status:'pending'});
  await completeSimulatedTravel(lab,await createSimulator(lab),'first');
  expect(await right('sim-1')).toMatchObject({missionId:'first',status:'granted'});
  const m=await lab.state<JsonObject>('mission','first');
  expect((await lab.command('cashier','Mission.ConfirmStop',{missionId:'first',expectedVersion:m.version,missionRevision:m.revision,stopId:m.currentStopId})).status).toBe('accepted');
  expect(await right('sim-2')).toMatchObject({missionId:'waiting',status:'granted'});
  expect(await right('sim-1')).toMatchObject({missionId:'next',status:'pending'});
 }finally{await lab.close();}
});
