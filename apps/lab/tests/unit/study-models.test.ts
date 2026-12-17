import {expect,test} from 'vitest';
import {estimateDrive} from '../../src/estimates/drive';
import {convert,dimText,UNITS,type Dim} from '../../src/studies/units';
import {MODELS,inDomain,type Domain,type StudyModel} from '../../src/studies/models';
const BASE:Record<string,Record<string,number>>={
 'drive-v1':{massKg:45,accelerationMps2:0.5,rollingResistance:0.02,slopeRadians:0.05,wheelRadiusM:0.085,drivenWheels:2,gearRatio:20,gearEfficiency:0.8},
 'energy-v1':{volts:24,ampHours:20,usable:0.8,derating:0.9,driveDuty:0.35,taskDuty:0.25,drivePowerW:60,taskPowerW:40,idlePowerW:12},
 'stop-distance-v1':{speedMps:0.8,reactionSeconds:0.3,decelerationMps2:1.2}};
const ALONE:Record<string,Record<string,number>>={driveDuty:{taskDuty:0},taskDuty:{driveDuty:0}};   // one duty at its bound, the other at 0
const consts=(m:StudyModel)=>Object.fromEntries(m.constants.map(c=>[c.name,c.value]));
const rng=(seed:number)=>()=>(seed=(seed*1664525+1013904223)>>>0)/2**32;
const scale=(d:Dim,k:number[])=>k[0]!**d[0]*k[1]!**d[1]*k[2]!**d[2]*k[3]!**d[3];                     // the angle factor is always 1
function inhomogeneous(m:StudyModel,seed:number):string[]{
 const r=rng(seed),k=[0,1,2,3].map(()=>0.5+1.5*r()),base=BASE[m.version]!,a=m.compute(base,consts(m))!;
 const b=m.compute(Object.fromEntries(m.inputs.map(p=>[p.name,base[p.name]!*scale(p.dim,k)])),Object.fromEntries(m.constants.map(c=>[c.name,c.value*scale(c.dim,k)])))!;
 return m.outputs.filter(o=>!(Math.abs(b[o.name]!/(a[o.name]!*scale(o.dim,k))-1)<1e-9)).map(o=>o.name);
}
test('ES-10 the catalogue is closed: three models in a fixed order',()=>{expect(MODELS.map(m=>m.version)).toEqual(['drive-v1','energy-v1','stop-distance-v1']);});
test('ES-20 the unit table has exactly the seventeen units of the spec',()=>{
 expect(Object.keys(UNITS).sort()).toEqual(['1','A','Ah','N','N·m','V','W','Wh','deg','h','kg','m','m/s','m/s²','mm','rad','s'].sort());
 expect(UNITS.rad!.dim[4]).toBe(1);expect(UNITS['N·m']!.dim).toEqual([1,2,-2,0,-1]);expect(UNITS.deg!.dim[4]).toBe(1);expect(UNITS['1']!.dim).toEqual([0,0,0,0,0]);
});
test('ES-21…23 convert uses the table factors and throws for an unknown unit or another dimension',()=>{
 expect(convert(85,'mm','m')).toBeCloseTo(0.085,12);expect(convert(180,'deg','rad')).toBeCloseTo(Math.PI,12);expect(()=>convert(2,'Wh','N·m')).toThrow('UNIT_DIMENSION_MISMATCH');expect(()=>convert(2,'N·m','Wh')).toThrow('UNIT_DIMENSION_MISMATCH');
 for(const u of ['Nm','toString','constructor','__proto__'])expect(()=>convert(1,u,'m'),u).toThrow('UNIT_UNKNOWN');
 expect(()=>convert(1,'m','toString')).toThrow('UNIT_UNKNOWN');expect(()=>convert(1,'deg','1')).toThrow('UNIT_DIMENSION_MISMATCH');
 expect([dimText(UNITS.Wh!.dim),dimText(UNITS['1']!.dim),dimText(UNITS.deg!.dim),dimText(UNITS.V!.dim)]).toEqual(['M·L^2·T^-2','1','angle','M·L^2·T^-3·I^-1']);
});
test.each([1,2,3,4,5])('EMS01 every model is dimensionally homogeneous (seed %i)',seed=>{for(const m of MODELS)expect(inhomogeneous(m,seed),m.version).toEqual([]);});
test('EMS01 a model that declares the wrong dimension for one output does not pass',()=>{
 const drive=MODELS[0]!,wrong:StudyModel={...drive,outputs:drive.outputs.map(o=>o.name==='wheelTorqueNm'?{...o,dim:UNITS.N!.dim}:o)};
 expect(inhomogeneous(wrong,1)).toEqual(['wheelTorqueNm']);
});
const EPS=1e-9,edges=(d:Domain)=>[...new Set([d.gt,d.ge,d.lt,d.le].filter((x):x is number=>x!==undefined).flatMap(b=>[b-EPS,b,b+EPS]))];
test.each(MODELS.map(m=>[m.version,m] as const))('EMS02 %s: at every bound the declaration and the function agree',(_v,m)=>{
 for(const p of m.inputs)for(const x of [...edges(p.domain),...p.numeric==='integer'?[1,2.5]:[]]){
  const v={...BASE[m.version]!,...ALONE[p.name],[p.name]:x};
  const declared=m.inputs.every(q=>inDomain(q.domain,v[q.name]!)&&(q.numeric==='real'||Number.isInteger(v[q.name])))&&m.constraints.every(c=>c.holds(v));
  expect(m.compute(v,consts(m))!==null,`${p.name}=${x}`).toBe(declared);
 }
});
test('EMS02 driveDuty + taskDuty = 1 is inside the model, also where floating point makes 1 − a − b negative',()=>{
 const m=MODELS[1]!,idle=m.constraints[0]!;
 expect(1-0.9-0.1).toBeLessThan(0);                                    // the trap: −2.8e-17
 for(const [a,b] of [[0.7,0.3],[0.9,0.1],[0.8,0.2],[0.55,0.45],[1,0],[0,1]]){
  const v={...BASE['energy-v1']!,driveDuty:a!,taskDuty:b!};expect(idle.holds(v),`${a}+${b}`).toBe(true);expect(m.compute(v,{}),`${a}+${b}`).not.toBeNull();
 }
 const over={...BASE['energy-v1']!,driveDuty:0.9,taskDuty:0.1000001};expect(idle.holds(over)).toBe(false);expect(m.compute(over,{})).toBeNull();
});
test('ES-13 gravity is a named constant: the default keeps the old result, a passed value is used',()=>{
 const i=BASE['drive-v1'] as never;
 expect(estimateDrive(i)).toEqual(estimateDrive(i,9.81));expect(estimateDrive(i,1.62)!.forceN).toBeLessThan(estimateDrive(i)!.forceN);
 expect(MODELS[0]!.constants).toEqual([{name:'gravityMps2',value:9.81,unit:'m/s²',dim:UNITS['m/s²']!.dim}]);
});
test('ES-11 the assumptions are the sentences of the functions, word for word',()=>{
 expect(MODELS[0]!.assumptions).toEqual(estimateDrive(BASE['drive-v1'] as never)!.assumptions);
 expect(MODELS[1]!.assumptions).toEqual(['Power measured at battery','Constant duty cycle; no hardware validation']);
 expect(MODELS[2]!.assumptions).toEqual(['Constant speed during the reaction time','Constant deceleration to rest','No slope, load or surface claim']);
});
