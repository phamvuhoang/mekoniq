import {expect,test} from 'vitest';
import {MODELS} from '../../src/studies/models';
import {convert} from '../../src/studies/units';
import {checkStudy,parseStudy,studyDigest,MAX_STUDY_BYTES} from '../../src/studies/document';
import {sampleStudy} from '../../src/studies/samples';
import {hashJson} from '../../src/twin/hash';
/* eslint-disable @typescript-eslint/no-explicit-any */
const drive=()=>sampleStudy('drive-v1'),edit=(f:(d:any)=>void)=>{const d=drive() as any;f(d);return d;},codes=(raw:unknown)=>checkStudy(raw).problems.map(p=>p.code);
const ref={kind:'manufacturer',documentId:'ds-1',revision:'r3',locator:'4.2',contentSha256:'a'.repeat(64)};
test('ES-81 the three samples are valid documents; every parameter is assumed with the note EXAMPLE_VALUE',()=>{
 for(const m of MODELS){const s=sampleStudy(m.version);expect(checkStudy(s).problems,m.version).toEqual([]);expect(s.requirement).toEqual(m.defaultRequirement);
  for(const p of Object.values(s.parameters))expect(p.source).toEqual({kind:'assumed',note:'EXAMPLE_VALUE'});}
 expect(sampleStudy('drive-v1')).not.toBe(sampleStudy('drive-v1'));
});
test('EMS03 units: unknown, wrong dimension, deg for an efficiency, and the two conversions',()=>{
 expect(checkStudy(edit(d=>{d.parameters.massKg.unit='lb';})).problems).toMatchObject([{code:'UNIT_UNKNOWN:massKg',path:'/parameters/massKg/unit'}]);
 const wrong=checkStudy(edit(d=>{d.parameters.massKg.unit='m';})).problems;
 expect(wrong).toMatchObject([{code:'UNIT_DIMENSION_MISMATCH:massKg',path:'/parameters/massKg/unit'}]);expect(wrong[0]!.detail).toContain('M');expect(wrong[0]!.detail).toContain('L');
 expect(codes(edit(d=>{d.parameters.gearEfficiency.unit='deg';}))).toEqual(['UNIT_DIMENSION_MISMATCH:gearEfficiency']);
 expect(codes(edit(d=>{Object.assign(d.parameters.wheelRadiusM,{value:85,unit:'mm',range:{min:80,max:90}});}))).toEqual([]);
 expect(convert(85,'mm','m')).toBeCloseTo(0.085,12);expect(convert(5,'deg','rad')).toBeCloseTo(Math.PI/36,12);expect(convert(2,'h','s')).toBe(7200);
 expect(codes(edit(d=>{Object.assign(d.parameters.continuousMotorTorqueNm,{value:0.0001,unit:'Wh'});}))).toEqual(['UNIT_DIMENSION_MISMATCH:continuousMotorTorqueNm']);   // P18: N·m is per angle, energy is not
 for(const u of ['N*m','Nm','m/s^2'])expect(codes(edit(d=>{d.parameters.continuousMotorTorqueNm.unit=u;}))).toEqual(['UNIT_UNKNOWN:continuousMotorTorqueNm']);
});
test('EMS04 names, missing inputs, a result field, ranges',()=>{
 expect(codes(edit(d=>{d.parameters.payloadKg=d.parameters.massKg;}))).toEqual(['PARAMETER_UNKNOWN:payloadKg']);
 expect(checkStudy(edit(d=>{delete d.parameters.accelerationMps2;d.parameters.gearRatio.value=null;})).study).not.toBeNull();   // missing inputs keep the document valid
 expect(checkStudy(edit(d=>{d.result={motorTorqueNm:0};})).problems).toMatchObject([{code:'FIELD_UNKNOWN',path:'/result'}]);
 expect(checkStudy(edit(d=>{d.parameters.massKg.result=1;})).problems).toMatchObject([{code:'FIELD_UNKNOWN',path:'/parameters/massKg/result'}]);
 expect(checkStudy(edit(d=>{d.parameters.massKg.source.trusted='yes';})).problems).toMatchObject([{code:'FIELD_UNKNOWN',path:'/parameters/massKg/source/trusted'}]);
 expect(checkStudy(edit(d=>{d.model.x=1;d.requirement.x=1;d.parameters.massKg.range.x=1;d.parameters.massKg.source.refs=[{...ref,x:1}];})).problems.map(p=>`${p.code} ${p.path}`))
  .toEqual(['/model/x','/parameters/massKg/range/x','/parameters/massKg/source/refs/0/x','/requirement/x'].map(p=>`FIELD_UNKNOWN ${p}`));
 expect(codes(edit(d=>{d.parameters.massKg.range={min:50,max:60};}))).toEqual(['RANGE_INVALID:massKg']);              // does not contain 45
 expect(codes(edit(d=>{d.parameters.massKg.range={min:60,max:35};}))).toEqual(['RANGE_INVALID:massKg']);
 expect(codes(edit(d=>{d.parameters.gearEfficiency.range={min:0.7,max:1.1};}))).toEqual(['RANGE_INVALID:gearEfficiency']);   // leaves the model's domain
 expect(codes(edit(d=>{d.parameters.drivenWheels.range={min:1,max:4};}))).toEqual(['RANGE_NOT_ALLOWED:drivenWheels']);
 expect(codes(edit(d=>{d.parameters.massKg.value=null;}))).toEqual(['RANGE_INVALID:massKg']);                          // a range needs a value
});
test('ES-31 sources and ES-33 requirement',()=>{
 expect(codes(edit(d=>{d.parameters.massKg.source={kind:'manufacturer'};}))).toEqual(['SOURCE_INVALID:massKg']);
 expect(codes(edit(d=>{d.parameters.massKg.source={kind:'manufacturer',refs:[{...ref,contentSha256:undefined}]};}))).toEqual(['SOURCE_INVALID:massKg']);
 expect(codes(edit(d=>{d.parameters.massKg.source={kind:'assumed'};}))).toEqual(['SOURCE_INVALID:massKg']);
 expect(codes(edit(d=>{d.parameters.massKg.source={kind:'guess',note:'x'};}))).toEqual(['SOURCE_INVALID:massKg']);
 expect(codes(edit(d=>{d.parameters.massKg.source={kind:'manufacturer',refs:[ref]};}))).toEqual([]);
 for(const r of [{output:'torque',op:'<=',limit:'continuousMotorTorqueNm'},{output:'motorTorqueNm',op:'<',limit:'continuousMotorTorqueNm'},{output:'motorTorqueNm',op:'<=',limit:'massKg'}])
  expect(codes(edit(d=>{d.requirement=r;})),JSON.stringify(r)).toEqual(['REQUIREMENT_INVALID']);
 expect(codes(edit(d=>{delete d.requirement;}))).toEqual([]);
 const energy=sampleStudy('energy-v1');energy.requirement={output:'averagePowerW',op:'<=',limit:'drivePowerW'};   // ES-33: any declared parameter of the same dimension
 expect(codes(energy)).toEqual([]);
 for(const f of [(d:any)=>{d.schemaVersion=2;},(d:any)=>{d.id='../x';},(d:any)=>{d.revision=1.5;},(d:any)=>{d.title='x'.repeat(121);},(d:any)=>{d.draftedBy='ai';},(d:any)=>{d.model.version='drive-v2';}])
  expect(checkStudy(edit(f)).study).toBeNull();
});
test('ES-35 the digest is the hash of the canonical document and ignores key order',()=>{
 const a=drive(),b=drive();b.parameters=Object.fromEntries(Object.entries(b.parameters).reverse());
 expect(studyDigest(a)).toBe(hashJson(a));expect(studyDigest(b)).toBe(studyDigest(a));
 b.parameters.massKg!.value=46;expect(studyDigest(b)).not.toBe(studyDigest(a));
});
test('Review Focus 1: a value that is not finite, outside its domain or not an integer never becomes a document',()=>{
 const text=JSON.stringify(drive()).replace('"value":45','"value":1e999');expect(text).toContain('1e999');
 expect(parseStudy(text).problems.map(p=>p.code)).toEqual(['VALUE_NOT_FINITE:massKg']);
 expect(codes(edit(d=>{d.parameters.massKg.value='45';}))).toEqual(['VALUE_NOT_FINITE:massKg']);
 expect(codes(edit(d=>{d.parameters.massKg.value=0;}))).toEqual(['VALUE_OUT_OF_DOMAIN:massKg']);
 expect(codes(edit(d=>{d.parameters.gearEfficiency.value=1.2;}))).toEqual(['VALUE_OUT_OF_DOMAIN:gearEfficiency']);
 expect(codes(edit(d=>{d.parameters.drivenWheels.value=2.5;}))).toEqual(['VALUE_NOT_INTEGER:drivenWheels']);
 expect(parseStudy('{').problems.map(p=>p.code)).toEqual(['JSON_INVALID']);
 expect(parseStudy(JSON.stringify({...drive(),title:'x'.repeat(MAX_STUDY_BYTES)})).problems.map(p=>p.code)).toEqual(['FILE_TOO_LARGE']);
 for(const raw of [null,[],'x',42])expect(checkStudy(raw).study).toBeNull();
});
test('a note has at most 500 characters; an imported file with a longer one is refused', ()=>{
 const noted=(n:number)=>JSON.stringify(edit(d=>{d.parameters.massKg.source.note='x'.repeat(n);}));
 expect(parseStudy(noted(500)).problems).toEqual([]);
 expect(parseStudy(noted(501)).problems).toMatchObject([{code:'SOURCE_INVALID:massKg',path:'/parameters/massKg/source'}]);
});
