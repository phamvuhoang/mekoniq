// Test documents for the arm cell page: the coffee-bar-cell-v1 layout as the source fixture holds it, and a hand-made report with one collision.
import {readFileSync} from 'node:fs';
import type {ArmCellFeasibilityReportV1,ArmCellLayoutV1} from '../../src/shared/navigation2d';
export const layout=():ArmCellLayoutV1=>JSON.parse(readFileSync(new URL('../../../../robotics/simulation-mujoco/fixtures/coffee-bar-cell-v1/layout.json',import.meta.url),'utf8'));
const H='a'.repeat(64),q=[0,0,0,0,0,0];
export const reportWithCollision=():ArmCellFeasibilityReportV1=>({schemaVersion:1,documentType:'arm-cell-feasibility-report',accepted:false,calibration:'not_calibrated',
 identity:{layout:{id:'coffee-bar-cell-v1',revision:1,digest:H},policy:{id:'coffee-bar-cell-policy',revision:1,digest:H},armModel:{id:'xarm6-reference',revision:H,componentSha256:H},handoffInterfaceDigest:H},
 stations:[
  {stationId:'nozzle-stand',verdict:'reachable',reasons:[],corners:{tested:8,reached:8},minJointMarginRad:0.4,maxCondition:12.5,maxStaticLoadFraction:0.21,dependsOn:[]},
  {stationId:'handoff',verdict:'collision',reasons:[{code:'SEGMENT_COLLISION',segment:['3/handoff/approach','3/handoff'],pair:'link-6:tray',fraction:0.5},{code:'CLEARANCE_LOW',value:0.004,limit:0.01,pair:'link-6:tray'}],corners:{tested:8,reached:8},minJointMarginRad:0.3,maxCondition:20,maxStaticLoadFraction:0.25,dependsOn:[]},
 ],
 targets:[{targetId:'0/home',q,ikReason:null,residual:{positionM:0,orientationRad:0},condition:10,maxJointDeltaRad:null,jointMarginRad:q,staticLoadFraction:q}],
 segments:[{from:'0/home',to:'1/nozzle-stand/approach',ticks:120,seconds:2.4,held:false,sweep:'clear',pair:null,fraction:null,minClearanceM:0.05},
  {from:'3/handoff/approach',to:'3/handoff',ticks:40,seconds:0.8,held:true,sweep:'COLLISION',pair:'link-6:tray',fraction:0.5,minClearanceM:0}],
 cycle:{ticks:553,seconds:11.06,perHour:325.5,gripWaitTicks:25,releaseWaitTicks:25,complete:true},needsMeasurement:[],comparison:null,
 notes:['INERTIAL_TORQUE_NOT_COMPUTED','NO_HUMAN_SAFETY_CONCLUSION'],digest:H});
