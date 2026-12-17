// The closed catalogue (ES-10…13): three existing calculations with their declared parameters. It adds no formula.
import {estimateDrive,stoppingDistance,type DriveInput} from '../estimates/drive';
import {estimateDutyEnergy} from '../estimates/energy';
import {UNITS,type Dim} from './units';
export interface Domain {gt?:number;ge?:number;lt?:number;le?:number}
export interface ParamDecl {name:string;dim:Dim;unit:string;numeric:'real'|'integer';domain:Domain}
export interface StudyModel {id:string;version:string;inputs:readonly ParamDecl[];limits:readonly ParamDecl[];
 constants:readonly {name:string;value:number;unit:string;dim:Dim}[];outputs:readonly {name:string;dim:Dim;unit:string}[];
 constraints:readonly {id:string;params:readonly string[];holds:(v:Readonly<Record<string,number>>)=>boolean}[];
 defaultRequirement:{output:string;op:'<='|'>=';limit:string};assumptions:readonly string[];
 compute:(inputs:Readonly<Record<string,number>>,constants:Readonly<Record<string,number>>)=>Record<string,number>|null}
const out=(name:string,unit:string)=>({name,unit,dim:UNITS[unit]!.dim});
const par=(name:string,unit:string,domain:Domain,numeric:ParamDecl['numeric']='real'):ParamDecl=>({...out(name,unit),numeric,domain});
const positive:Domain={gt:0},atLeastZero:Domain={ge:0},efficiency:Domain={gt:0,le:1},share:Domain={ge:0,le:1};
export const MODELS:readonly StudyModel[]=[
 {id:'drive',version:'drive-v1',
  inputs:[par('massKg','kg',positive),par('accelerationMps2','m/s²',atLeastZero),par('rollingResistance','1',atLeastZero),par('slopeRadians','rad',{gt:-Math.PI/2,lt:Math.PI/2}),
   par('wheelRadiusM','m',positive),par('drivenWheels','1',positive,'integer'),par('gearRatio','1',positive),par('gearEfficiency','1',efficiency)],
  limits:[par('continuousMotorTorqueNm','N·m',atLeastZero)],
  constants:[{...out('gravityMps2','m/s²'),value:9.81}],
  outputs:[out('forceN','N'),out('wheelTorqueNm','N·m'),out('motorTorqueNm','N·m')],
  constraints:[],
  defaultRequirement:{output:'motorTorqueNm',op:'<=',limit:'continuousMotorTorqueNm'},
  assumptions:['Quasi-static wheel traction model','Peak torque does not establish continuous capability','No traction, thermal or hardware acceptance claim'],
  compute:(inputs,constants)=>{
   const r=estimateDrive(inputs as unknown as DriveInput,constants.gravityMps2);
   return r&&{forceN:r.forceN,wheelTorqueNm:r.wheelTorqueNm,motorTorqueNm:r.motorTorqueNm};
  }},
 {id:'energy',version:'energy-v1',
  inputs:[par('volts','V',positive),par('ampHours','Ah',positive),par('usable','1',efficiency),par('derating','1',efficiency),
   par('driveDuty','1',share),par('taskDuty','1',share),par('drivePowerW','W',positive),par('taskPowerW','W',positive),par('idlePowerW','W',positive)],
  limits:[par('requiredHours','h',positive)],
  constants:[],
  outputs:[out('usableWh','Wh'),out('averagePowerW','W'),out('runtimeHours','h')],
  // idle = 1 − driveDuty − taskDuty >= −1e-9, written as the sum estimateDutyEnergy checks, so both agree to the last bit.
  constraints:[{id:'IDLE_DUTY',params:['driveDuty','taskDuty'],holds:v=>v.driveDuty!+v.taskDuty!-1<=1e-9}],
  defaultRequirement:{output:'runtimeHours',op:'>=',limit:'requiredHours'},
  assumptions:['Power measured at battery','Constant duty cycle; no hardware validation'],
  compute:v=>{
   const r=estimateDutyEnergy({volts:v.volts,ampHours:v.ampHours,usable:v.usable,derating:v.derating,
    phases:[{duty:v.driveDuty!,watts:v.drivePowerW!},{duty:v.taskDuty!,watts:v.taskPowerW!},{duty:Math.max(0,1-v.driveDuty!-v.taskDuty!),watts:v.idlePowerW!}]});
   return r.estimate&&{usableWh:r.estimate.usableWh,averagePowerW:r.watts,runtimeHours:r.estimate.runtimeHours};
  }},
 {id:'stop-distance',version:'stop-distance-v1',
  inputs:[par('speedMps','m/s',atLeastZero),par('reactionSeconds','s',atLeastZero),par('decelerationMps2','m/s²',positive)],
  limits:[par('clearanceM','m',atLeastZero)],
  constants:[],
  outputs:[out('distanceM','m')],
  constraints:[],
  defaultRequirement:{output:'distanceM',op:'<=',limit:'clearanceM'},
  assumptions:['Constant speed during the reaction time','Constant deceleration to rest','No slope, load or surface claim'],
  compute:v=>{
   const distanceM=stoppingDistance({speedMps:v.speedMps!,reactionSeconds:v.reactionSeconds!,decelerationMps2:v.decelerationMps2!});
   return distanceM===null?null:{distanceM};
  }},
];
export const inDomain=(d:Domain,x:number)=>(d.gt===undefined||x>d.gt)&&(d.ge===undefined||x>=d.ge)&&(d.lt===undefined||x<d.lt)&&(d.le===undefined||x<=d.le);
export const modelOf=(version:string,catalog:readonly StudyModel[]=MODELS)=>catalog.find(m=>m.version===version);
export const paramOf=(m:StudyModel,name:string)=>m.inputs.find(p=>p.name===name)??m.limits.find(p=>p.name===name);
