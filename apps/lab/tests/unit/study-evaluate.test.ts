import {expect,test} from 'vitest';
import {estimateDrive} from '../../src/estimates/drive';
import type {SourceRef} from '../../src/shared/engineering';
import {studyDigest} from '../../src/studies/document';
import {evaluateStudy,LEVEL_OF_KIND,type StudyResult} from '../../src/studies/evaluate';
import {sampleStudy} from '../../src/studies/samples';
import {hashJson} from '../../src/twin/hash';
const drive=()=>sampleStudy('drive-v1'),s4=(x:number)=>Number(x.toPrecision(4)),out=(r:StudyResult,n:string)=>r.outputs!.find(o=>o.name===n)!.value;
const REF=(n:number,kind:SourceRef['kind']):SourceRef=>({kind,documentId:`doc-${n}`,revision:'r1',locator:'p.1',contentSha256:String(n).repeat(64)});
const src=(r:StudyResult,p:string)=>r.sources.find(s=>s.parameter===p)!;
const booleans=(v:unknown):number=>typeof v==='boolean'?1:v&&typeof v==='object'?Object.values(v).reduce<number>((n,x)=>n+booleans(x),0):0;
test('EMS07 requirement: tested, failed, NO_REQUIREMENT, MISSING_INPUT',()=>{
 const ok=evaluateStudy(drive(),[]).requirement;expect(ok).toMatchObject({status:'tested',reason:null,missing:[]});expect(ok.margin!.unit).toBe('N·m');expect(s4(ok.margin!.value)).toBe(0.2368);
 const low=drive();low.parameters.continuousMotorTorqueNm!.value=0.05;const bad=evaluateStudy(low,[]).requirement;
 expect(bad).toMatchObject({status:'failed',reason:null});expect(s4(bad.margin!.value)).toBe(-0.03322);
 const none=drive();delete none.requirement;const n=evaluateStudy(none,[]);
 expect(n.requirement).toEqual({status:'not_run',reason:'NO_REQUIREMENT',missing:[],margin:null});expect(n.outputs).toHaveLength(3);
 const noInput=drive();delete noInput.parameters.massKg;delete noInput.parameters.accelerationMps2;const a=evaluateStudy(noInput,[]);
 expect(a.outputs).toBeNull();expect(a.requirement).toEqual({status:'not_run',reason:'MISSING_INPUT',missing:['massKg','accelerationMps2'],margin:null});
 const noLimit=drive();delete noLimit.parameters.continuousMotorTorqueNm;const b=evaluateStudy(noLimit,[]);
 expect(b.outputs).toHaveLength(3);expect(b.requirement).toMatchObject({status:'not_run',reason:'MISSING_INPUT',missing:['continuousMotorTorqueNm']});
});
test('EMS06 deterministic, and no boolean anywhere in the result',()=>{
 const a=evaluateStudy(drive(),[]),b=evaluateStudy(drive(),[]);
 expect(hashJson(a)).toBe(hashJson(b));expect(booleans(a)).toBe(0);
 for(const k of ['ok','passed','provenance'])expect(JSON.stringify(a)).not.toContain(`"${k}"`);                       // ES-44, ES-45
 expect(a.documentDigest).toBe(studyDigest(drive()));expect(a.model).toEqual({id:'drive',version:'drive-v1',constants:[{name:'gravityMps2',value:9.81,unit:'m/s²'}]});
 expect(a.assumptions).toHaveLength(3);
});
test('ES-23 mm and deg are converted before the function runs',()=>{
 const d=drive();Object.assign(d.parameters.wheelRadiusM!,{value:85,unit:'mm',range:{min:80,max:90}});
 expect(s4(out(evaluateStudy(d,[]),'motorTorqueNm'))).toBe(0.08322);
 d.parameters.slopeRadians!.value=5;expect(s4(out(evaluateStudy(d,[]),'motorTorqueNm'))).toBe(0.1853);
});
test('EMS08 the level is the lowest over the effective sources',()=>{
 const d=drive(),refs=[REF(1,'measured')];for(const p of Object.values(d.parameters))p.source={kind:'measured',refs};
 expect(evaluateStudy(d,refs).level).toBe('calibrated');
 d.parameters.rollingResistance!.source={kind:'assumed',note:'floor not measured'};expect(evaluateStudy(d,refs).level).toBe('assumed');
 const m=drive();for(const p of Object.values(m.parameters))p.source={kind:'manufacturer',refs:[REF(2,'manufacturer')]};
 expect(evaluateStudy(m,[REF(2,'manufacturer')]).level).toBe('nominal');
 const x=drive();for(const p of Object.values(x.parameters))p.source={kind:'derived',refs:[REF(3,'derived')]};expect(evaluateStudy(x,[REF(3,'derived')]).level).toBe('assumed');
 expect(LEVEL_OF_KIND).toEqual({measured:'calibrated',manufacturer:'nominal',derived:'assumed',assumed:'assumed'});
});
test('EMS12 a declared source counts only when the open design cites it; the document digest does not move',()=>{
 const d=drive(),ref=REF(1,'measured');d.parameters.massKg!.source={kind:'measured',refs:[ref]};
 const off=evaluateStudy(d,[]),on=evaluateStudy(d,[ref]);
 expect(src(off,'massKg')).toEqual({parameter:'massKg',declared:'measured',effective:'assumed'});
 expect(off.problems).toMatchObject([{code:'SOURCE_NOT_IN_DESIGN:massKg',path:'/parameters/massKg/source'}]);
 expect(src(on,'massKg').effective).toBe('measured');expect(on.problems).toEqual([]);expect(off.documentDigest).toBe(on.documentDigest);
});
test('Review Focus 2: a matching document cannot raise the kind, and one unmatched ref lowers the source',()=>{
 const d=drive();d.parameters.massKg!.source={kind:'measured',refs:[REF(1,'measured')]};
 const maker=evaluateStudy(d,[REF(1,'manufacturer')]);                 // the same document, cited by the design as manufacturer data
 expect(src(maker,'massKg').effective).toBe('manufacturer');expect(maker.problems.map(p=>p.code)).toEqual(['SOURCE_KIND_LOWERED:massKg']);
 d.parameters.massKg!.source={kind:'measured',refs:[REF(1,'measured'),REF(2,'measured')]};
 expect(src(evaluateStudy(d,[REF(1,'measured')]),'massKg').effective).toBe('assumed');
 d.parameters.massKg!.source={kind:'measured',refs:[{...REF(1,'measured'),contentSha256:'f'.repeat(64)}]};
 expect(evaluateStudy(d,[REF(1,'measured')]).problems.map(p=>p.code)).toEqual(['SOURCE_NOT_IN_DESIGN:massKg']);        // same id and revision, other bytes
});
test('EMS14 energy-v1, the duty constraint, and the old status field of estimateDrive',()=>{
 const e=evaluateStudy(sampleStudy('energy-v1'),[]);
 expect(e.outputs!.map(o=>[o.name,s4(o.value),o.unit])).toEqual([['usableWh',345.6,'Wh'],['averagePowerW',35.8,'W'],['runtimeHours',9.654,'h']]);   // 35.8 = 0.35·60 + 0.25·40 + 0.4·12: the idle duty is 1 − 0.35 − 0.25
 expect(e.requirement.status).toBe('tested');expect(s4(e.requirement.margin!.value)).toBe(1.654);
 const over=sampleStudy('energy-v1');over.parameters.driveDuty={value:0.8,unit:'1',source:{kind:'assumed',note:'t'}};                           // 0.8 + 0.25 > 1
 expect(evaluateStudy(over,[])).toMatchObject({outputs:null,requirement:{status:'not_run',reason:'OUTSIDE_MODEL_DOMAIN',margin:null}});
 for(const [limit,status,old] of [[0.32,'tested','sufficient_for_model'],[0.05,'failed','insufficient']] as const){
  const d=drive();d.parameters.continuousMotorTorqueNm!.value=limit;const v=(n:string)=>d.parameters[n]!.value!;
  expect(evaluateStudy(d,[]).requirement.status).toBe(status);
  expect(estimateDrive({massKg:v('massKg'),accelerationMps2:v('accelerationMps2'),rollingResistance:v('rollingResistance'),slopeRadians:0,wheelRadiusM:v('wheelRadiusM'),drivenWheels:v('drivenWheels'),gearRatio:v('gearRatio'),gearEfficiency:v('gearEfficiency'),continuousMotorTorqueNm:limit})!.continuousTorqueStatus).toBe(old);
 }
 const s=evaluateStudy(sampleStudy('stop-distance-v1'),[]);expect(s4(out(s,'distanceM'))).toBe(0.5067);expect(s4(s.requirement.margin!.value)).toBe(0.09333);
});
test('finite inputs that overflow give no outputs, like a compute that returns null',()=>{
 const d=drive();d.parameters.massKg={value:1e308,unit:'kg',source:{kind:'assumed',note:'t'}};
 expect(evaluateStudy(d,[])).toMatchObject({outputs:null,requirement:{status:'not_run',reason:'OUTSIDE_MODEL_DOMAIN',missing:[],margin:null}});
});
test('ES-33 a limit that is also a function input is named once when it is missing',()=>{
 const d=sampleStudy('energy-v1');d.requirement={output:'averagePowerW',op:'<=',limit:'drivePowerW'};delete d.parameters.drivePowerW;
 expect(evaluateStudy(d,[]).requirement).toEqual({status:'not_run',reason:'MISSING_INPUT',missing:['drivePowerW'],margin:null});
});
test('no parameter level when no output can be computed; a missing limit alone keeps it',()=>{
 const noInput=drive();delete noInput.parameters.massKg;expect(evaluateStudy(noInput,[]).level).toBeNull();
 const over=sampleStudy('energy-v1');over.parameters.driveDuty!.value=0.9;over.parameters.taskDuty!.value=0.9;
 const o=evaluateStudy(over,[]);expect(o.outputs).toBeNull();expect(o.level).toBeNull();
 const noLimit=drive();delete noLimit.parameters.continuousMotorTorqueNm;expect(evaluateStudy(noLimit,[]).level).toBe('assumed');
});
