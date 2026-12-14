// One sample study per model (ES-81). Every number is an example value, not a value of any robot.
import type {EngineeringStudyV1} from './document';
import {modelOf,paramOf} from './models';
type Row=readonly [value:number,range?:readonly [min:number,max:number],unit?:string];   // no unit: the unit of the function
const SAMPLES:Record<string,{id:string;title:string;rows:Record<string,Row>}>={
 'drive-v1':{id:'drive-example',title:'Drive example',rows:{massKg:[45,[35,60]],accelerationMps2:[0.5,[0.3,0.8]],rollingResistance:[0.02,[0.01,0.05]],
  slopeRadians:[0,[0,5],'deg'],wheelRadiusM:[0.085,[0.08,0.09]],drivenWheels:[2],gearRatio:[20],gearEfficiency:[0.8,[0.7,0.9]],continuousMotorTorqueNm:[0.32]}},
 'energy-v1':{id:'energy-example',title:'Energy example',rows:{volts:[24],ampHours:[20],usable:[0.8],derating:[0.9,[0.8,1]],driveDuty:[0.35,[0.2,0.5]],taskDuty:[0.25],
  drivePowerW:[60,[40,90]],taskPowerW:[40],idlePowerW:[12,[8,20]],requiredHours:[8]}},
 'stop-distance-v1':{id:'stop-distance-example',title:'Stop distance example',rows:{speedMps:[0.8,[0.5,1.2]],reactionSeconds:[0.3,[0.2,0.6]],decelerationMps2:[1.2,[0.8,2]],clearanceM:[0.6]}},
};
export const sampleStudy=(version:string):EngineeringStudyV1=>{
 const m=modelOf(version),s=SAMPLES[version];
 if(!m||!s)throw new Error(`MODEL_UNKNOWN:${version}`);
 return {schemaVersion:1,documentType:'engineering-study',id:s.id,revision:1,title:s.title,model:{id:m.id,version},
  parameters:Object.fromEntries(Object.entries(s.rows).map(([name,[value,range,unit]])=>
   [name,{value,unit:unit??paramOf(m,name)!.unit,source:{kind:'assumed',note:'EXAMPLE_VALUE'},...range&&{range:{min:range[0],max:range[1]}}}])),
  requirement:{...m.defaultRequirement},draftedBy:'person'};
};
