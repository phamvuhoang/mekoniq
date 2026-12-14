import {expect,test} from 'vitest';
import type {SourceRef} from '../../src/shared/engineering';
import type {EngineeringStudyV1} from '../../src/studies/document';
import {evaluateStudy} from '../../src/studies/evaluate';
import type {StudyModel} from '../../src/studies/models';
import {sampleStudy} from '../../src/studies/samples';
import {seekBoundary,sensitivity,SEEK_POINTS,SEEK_ROUNDS} from '../../src/studies/sensitivity';
import {DIMENSIONLESS} from '../../src/studies/units';
const drive=()=>sampleStudy('drive-v1'),s4=(x:number)=>Number(x.toPrecision(4));
const REF:SourceRef={kind:'measured',documentId:'doc-1',revision:'r1',locator:'p.1',contentSha256:'1'.repeat(64)};
test('EMS05 the example of spec §5.8: three outputs, the margin, and the order of the six parameters',()=>{
 const d=drive(),r=evaluateStudy(d,[]),s=sensitivity(d,[]);
 expect(r.outputs!.map(o=>[o.name,s4(o.value),o.unit])).toEqual([['forceN',31.33,'N'],['wheelTorqueNm',1.331,'N·m'],['motorTorqueNm',0.08322,'N·m']]);
 expect(s4(r.requirement.margin!.value)).toBe(0.2368);
 expect(s.ranked.map(x=>[x.parameter,s4(x.swing!),x.group])).toEqual([['slopeRadians',0.1021,2],['accelerationMps2',0.05977,2],['rollingResistance',0.0469,2],['massKg',0.04623,2],['gearEfficiency',0.02113,2],['wheelRadiusM',0.00979,2]]);
 expect(s.basis).toEqual({kind:'margin',name:'motorTorqueNm',unit:'N·m'});expect(s.method).toBe('one_at_a_time');
 expect(s.unranged).toEqual(['gearRatio','continuousMotorTorqueNm']);                                                 // drivenWheels is an integer: it takes no range
 expect(s.measureFirst).toEqual(s.ranked.map(x=>x.parameter));                                                         // every sample source is assumed
 expect(s.ranked[0]!.unit).toBe('deg');expect(s.ranked[0]!.atMax).toMatchObject({status:'tested',reason:null});
});
test('EMS09 a parameter that changes the verdict ranks above a larger swing that does not; no range, no rank',()=>{
 const d=drive();d.parameters.continuousMotorTorqueNm!.value=0.085;
 for(const n of ['accelerationMps2','rollingResistance','slopeRadians','wheelRadiusM'])delete d.parameters[n]!.range;
 d.parameters.massKg!.range={min:20,max:45};d.parameters.gearEfficiency!.range={min:0.78,max:0.8};
 const s=sensitivity(d,[]);
 expect(s.ranked.map(x=>[x.parameter,x.group,s4(x.swing!)])).toEqual([['gearEfficiency',1,0.002134],['massKg',2,0.04623]]);
 expect(s.ranked[0]!.atMin.status).toBe('failed');expect(s.ranked[0]!.atMax.status).toBe('tested');
 expect(s.unranged).toEqual(['accelerationMps2','rollingResistance','slopeRadians','wheelRadiusM','gearRatio','continuousMotorTorqueNm']);
 d.parameters.massKg!.source={kind:'measured',refs:[REF]};
 expect(sensitivity(d,[REF]).measureFirst).toEqual(['gearEfficiency']);expect(sensitivity(d,[]).measureFirst).toEqual(['gearEfficiency','massKg']);   // P7
});
test('ES-55 an end of a range outside the model: not_run there, no swing, first in group one',()=>{
 const e=sampleStudy('energy-v1');e.parameters.driveDuty!.range={min:0.1,max:0.9};                                    // 0.9 + 0.25 > 1
 const top=sensitivity(e,[]).ranked[0]!;
 expect(top).toMatchObject({parameter:'driveDuty',group:1,swing:null,atMax:{status:'not_run',reason:'OUTSIDE_MODEL_DOMAIN',margin:null}});
});
test('P8 no margin: the first output ranks; a missing function input ranks nothing',()=>{
 const none=drive();delete none.requirement;const s=sensitivity(none,[]);
 expect(s.basis).toEqual({kind:'output',name:'forceN',unit:'N'});expect(s.ranked[0]!.parameter).toBe('slopeRadians');expect(s.ranked.every(x=>x.group===2)).toBe(true);
 const gap=drive();delete gap.parameters.gearRatio;expect(sensitivity(gap,[])).toMatchObject({basis:null,ranked:[],measureFirst:[]});
});
const WAVE:StudyModel={id:'wave',version:'wave-v1',inputs:[{name:'x',dim:DIMENSIONLESS,unit:'1',numeric:'real',domain:{ge:0,le:10}}],limits:[{name:'limit',dim:DIMENSIONLESS,unit:'1',numeric:'real',domain:{}}],
 constants:[],outputs:[{name:'y',dim:DIMENSIONLESS,unit:'1'}],constraints:[],defaultRequirement:{output:'y',op:'<=',limit:'limit'},assumptions:[],compute:v=>({y:(v.x!-2)*(v.x!-5)*(v.x!-8)})};
const wave=(min:number,max:number):EngineeringStudyV1=>({schemaVersion:1,documentType:'engineering-study',id:'wave',revision:1,title:'wave',model:{id:'wave',version:'wave-v1'},draftedBy:'person',requirement:WAVE.defaultRequirement,
 parameters:{x:{value:min,unit:'1',source:{kind:'assumed',note:'t'},range:{min,max}},limit:{value:0,unit:'1',source:{kind:'assumed',note:'t'}}}});
test('EMS10 seek: found, both ends, several boundaries on a model that is not monotonic, outside the domain',()=>{
 expect([SEEK_POINTS,SEEK_ROUNDS]).toEqual([64,60]);
 const d=drive();expect(seekBoundary(d,'massKg')).toEqual({status:'met_at_both_ends'});                               // the boundary is at 173.0 kg, outside 35…60
 d.parameters.massKg!.range={min:35,max:200};const f=seekBoundary(d,'massKg');
 expect(f.status).toBe('found');if(f.status==='found'){expect(s4(f.value)).toBe(173);expect(f.value).toBeCloseTo(173.04020142960945,6);expect(f.unit).toBe('kg');}
 const low=drive();low.parameters.continuousMotorTorqueNm!.value=0.05;expect(seekBoundary(low,'massKg')).toEqual({status:'not_met_at_both_ends'});
 const m=seekBoundary(wave(0,10),'x',[WAVE]);expect(m).toMatchObject({status:'multiple_boundaries',count:3,unit:'1'});if(m.status==='multiple_boundaries')expect(m.first).toBeCloseTo(2,9);
 const one=seekBoundary(wave(0,3),'x',[WAVE]);expect(one.status).toBe('found');if(one.status==='found')expect(one.value).toBeCloseTo(2,9);
 expect(seekBoundary(wave(2.5,4.5),'x',[WAVE])).toEqual({status:'not_met_at_both_ends'});
 const e=sampleStudy('energy-v1');e.parameters.driveDuty!.range={min:0.1,max:0.9};expect(seekBoundary(e,'driveDuty')).toEqual({status:'outside_domain'});
 expect(seekBoundary(drive(),'gearRatio')).toEqual({status:'not_available',reason:'NO_RANGE'});
 expect(seekBoundary(drive(),'drivenWheels')).toEqual({status:'not_available',reason:'NO_RANGE'});
 const none=drive();delete none.requirement;expect(seekBoundary(none,'massKg')).toEqual({status:'not_available',reason:'NO_REQUIREMENT'});
 const gap=drive();delete gap.parameters.gearRatio;expect(seekBoundary(gap,'massKg')).toEqual({status:'not_available',reason:'MISSING_INPUT'});
});
test('EMS10 seek: the last scan point is max itself; a midpoint outside the domain stops the search',()=>{
 const d=drive();d.parameters.gearEfficiency!.range={min:0.00122,max:1};                                             // min+(max-min)*63/63 > 1
 expect(seekBoundary(d,'gearEfficiency').status).toBe('found');
 const hole:StudyModel={...WAVE,constraints:[{id:'HOLE',params:['x'],holds:v=>Math.abs(v.x!-2)>0.01}]};             // between two scan points
 expect(seekBoundary(wave(0,10),'x',[hole])).toEqual({status:'outside_domain'});
});
test('ES-55 an end outside the domain is group one even when the check result does not change',()=>{
 const e=sampleStudy('energy-v1');delete e.requirement;e.parameters.driveDuty!.range={min:0.1,max:0.9};               // both ends: NO_REQUIREMENT
 expect(sensitivity(e,[]).ranked[0]).toMatchObject({parameter:'driveDuty',group:1,swing:null,atMax:{reason:'NO_REQUIREMENT',outputs:null}});
 const b=sampleStudy('energy-v1');b.parameters.driveDuty={...b.parameters.driveDuty!,value:0.8,range:{min:0.1,max:0.9}};   // 0.8 + 0.25 > 1 already
 expect(sensitivity(b,[]).ranked.find(x=>x.parameter==='derating')).toMatchObject({group:1,atMin:{reason:'OUTSIDE_MODEL_DOMAIN'},atMax:{reason:'OUTSIDE_MODEL_DOMAIN'}});
});
