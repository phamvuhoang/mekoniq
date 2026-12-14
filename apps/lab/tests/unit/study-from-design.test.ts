import {expect,test} from 'vitest';
import {componentDigest} from '../../src/project/engineering-archive';
import type {ComponentRevision,SourceRef} from '../../src/shared/engineering';
import {checkStudy} from '../../src/studies/document';
import {evaluateStudy} from '../../src/studies/evaluate';
import {designSources,studyFromDesign} from '../../src/studies/from-design';
import {sha256Hex} from '../../src/twin/hash';
import {makeEngineeringArchive} from '../support/engineering';
/** Edit components and re-point the instances at their new digests, as withBattery does in engineering-estimates.test.ts. */
function retag(f:(c:ComponentRevision)=>void){
 const a=makeEngineeringArchive();
 for(const c of a.manifest.components){const before=componentDigest(c);f(c);const after=componentDigest(c);for(const i of a.manifest.project.assembly.instances)if(i.componentDigest===before)i.componentDigest=after;}
 return a;
}
const kinds=(k:SourceRef['kind'],low?:SourceRef['kind'])=>retag(c=>c.links.forEach((l,i)=>{l.massKg.source.kind=low&&i===0?low:k;}));   // `low` on the first link of every component
test('EMS11 a drive study from the fixture design: what the design states, what the code hardcodes, what is missing',()=>{
 const a=makeEngineeringArchive(),{study,problems}=studyFromDesign(a.manifest.project,a,'drive-v1');
 expect(checkStudy(study).problems).toEqual([]);expect(study).toMatchObject({id:'from-design-drive',revision:1,draftedBy:'person',requirement:{output:'motorTorqueNm',op:'<=',limit:'continuousMotorTorqueNm'}});
 expect(study.parameters.massKg!.value).toBeCloseTo(20+2*(0.2+1.5)+6+1.2,9);expect(study.parameters.massKg!.unit).toBe('kg');
 expect(study.parameters.massKg!.source).toMatchObject({kind:'assumed',note:'SUM_OF_LINKS'});expect(study.parameters.massKg!.source.designPaths!.length).toBeGreaterThan(1);
 expect(study.parameters.wheelRadiusM).toMatchObject({value:0.1,unit:'m',source:{kind:'assumed',note:'DESIGN_ASSUMPTION'}});
 expect(study.parameters.gearRatio!.value).toBe(10);expect(study.parameters.gearEfficiency!.value).toBe(0.8);
 expect(study.parameters.drivenWheels).toEqual({value:2,unit:'1',source:{kind:'assumed',note:'HARDCODED_IN:design/engineering-estimates.ts'}});
 for(const n of ['continuousMotorTorqueNm','accelerationMps2','rollingResistance','slopeRadians'])expect(study.parameters[n],n).toBeUndefined();
 expect(Object.values(study.parameters).every(p=>p.range===undefined)).toBe(true);
 expect(evaluateStudy(study,designSources(a)).requirement).toEqual({status:'not_run',reason:'MISSING_INPUT',missing:['accelerationMps2','rollingResistance','slopeRadians','continuousMotorTorqueNm'],margin:null});
 expect(problems.map(p=>p.code)).toEqual(expect.arrayContaining(['ENERGY_CAPACITY_UNAVAILABLE','STABILITY_UNAVAILABLE']));
});
test('EMS11 the mass takes the lowest kind of its links, and a kind the design states is kept by construction (ES-72, ES-75)',()=>{
 const all=kinds('manufacturer'),m=studyFromDesign(all.manifest.project,all,'drive-v1').study;
 expect(m.parameters.massKg!.source.kind).toBe('manufacturer');expect(m.parameters.massKg!.source.refs).toHaveLength(1);   // the fixture cites one document for every link; equal refs are listed once
 const r=evaluateStudy(m,designSources(all));expect(r.sources.find(s=>s.parameter==='massKg')!.effective).toBe('manufacturer');expect(r.problems).toEqual([]);
 const mixed=kinds('measured','manufacturer');expect(studyFromDesign(mixed.manifest.project,mixed,'drive-v1').study.parameters.massKg!.source.kind).toBe('manufacturer');
 const one=kinds('measured','assumed');expect(studyFromDesign(one.manifest.project,one,'drive-v1').study.parameters.massKg!.source.kind).toBe('assumed');
});
test('ES-74 energy and stop distance: only what the design states; scenario choices start missing',()=>{
 const a=makeEngineeringArchive(),e=studyFromDesign(a.manifest.project,a,'energy-v1').study;
 expect(e.parameters.volts).toMatchObject({value:25.5,unit:'V',source:{kind:'assumed',note:'MIDPOINT_OF_PORT_RANGE'}});expect(e.parameters.volts!.range).toBeUndefined();   // P11
 expect(Object.keys(e.parameters)).toEqual(['volts']);
 expect(Object.keys(studyFromDesign(a.manifest.project,a,'stop-distance-v1').study.parameters)).toEqual([]);
 const empty=makeEngineeringArchive({omitBlobs:true});expect(Object.keys(studyFromDesign(empty.manifest.project,empty,'drive-v1').study.parameters)).toEqual([]);
});

const source=(kind:SourceRef['kind']):SourceRef=>({kind,documentId:'fixture',revision:'1',locator:'x',contentSha256:'a'.repeat(64)});
const rated=(usable=0.8)=>retag(c=>{if(c.id==='battery-24v')c.battery={portId:'out',capacityAh:{value:20,unit:'Ah',source:source('manufacturer')},usableFraction:{value:usable,unit:'1',source:source('assumed')}};});
test('ES-71 a battery rating on the supplying port carries the source of its own scalar',()=>{
 const a=rated(),{study,problems}=studyFromDesign(a.manifest.project,a,'energy-v1');
 expect(checkStudy(study).problems).toEqual([]);
 expect(study.parameters.ampHours).toEqual({value:20,unit:'Ah',source:{kind:'manufacturer',refs:[source('manufacturer')],designPaths:['/components/battery-24v/battery/capacityAh']}});
 expect(study.parameters.usable).toEqual({value:0.8,unit:'1',source:{kind:'assumed',note:'DESIGN_ASSUMPTION',refs:[source('assumed')],designPaths:['/components/battery-24v/battery/usableFraction']}});
 const r=evaluateStudy(study,designSources(a));expect(r.sources.find(s=>s.parameter==='ampHours')!.effective).toBe('manufacturer');expect(r.problems).toEqual([]);   // the walk reaches refs outside the model blobs
 expect(problems.map(p=>p.code)).not.toContain('ENERGY_CAPACITY_UNAVAILABLE');
});
test('a design value outside the domain of the model stays out of the study and is reported',()=>{
 const a=rated(1.2),{study,problems}=studyFromDesign(a.manifest.project,a,'energy-v1');
 expect(checkStudy(study).problems).toEqual([]);expect(Object.keys(study.parameters)).toEqual(['volts','ampHours']);
 expect(problems).toContainEqual(expect.objectContaining({code:'VALUE_OUT_OF_DOMAIN:usable',path:'/components/battery-24v/battery/usableFraction'}));
});

/** Rewrite the drive model blob (nothing checks its schema) and re-point the chassis at it. */
function withModel(edit:(model:any)=>void,text=(json:string)=>json){
 const a=makeEngineeringArchive(),blob=a.manifest.blobs.find(b=>b.mediaType==='application/json')!;
 const model=JSON.parse(new TextDecoder().decode(a.files[blob.file]));edit(model);
 const bytes=new TextEncoder().encode(text(JSON.stringify(model))),digest=sha256Hex(bytes);
 delete a.files[blob.file];a.files[`blobs/${digest}`]=bytes;Object.assign(blob,{digest,file:`blobs/${digest}`,sizeBytes:bytes.length});
 const chassis=a.manifest.components.find(c=>c.id==='amr-chassis')!,before=componentDigest(chassis);
 chassis.models[0]!.digest=digest;
 for(const i of a.manifest.project.assembly.instances)if(i.componentDigest===before)i.componentDigest=componentDigest(chassis);
 return a;
}
const MODEL='/components/amr-chassis/models/fixture-drive';
test('Review Focus 3: a design scalar with a bad source or unit never throws and never makes an invalid study',()=>{
 const from=(a:ReturnType<typeof withModel>)=>{
  const out=studyFromDesign(a.manifest.project,a,'drive-v1');expect(checkStudy(out.study).problems).toEqual([]);
  evaluateStudy(out.study,designSources(a));return out;
 };
 for(const edit of [(m:any)=>{delete m.drive.wheelRadiusM.source;},(m:any)=>{m.drive.wheelRadiusM.source='datasheet';}])
  expect(from(withModel(edit)).study.parameters.wheelRadiusM).toEqual({value:0.1,unit:'m',source:{kind:'assumed',note:'SOURCE_UNREADABLE',designPaths:[`${MODEL}/drive/wheelRadiusM`]}});
 const inch=from(withModel(m=>{m.drive.wheelRadiusM.unit='inch';}));
 expect(inch.study.parameters.wheelRadiusM).toBeUndefined();
 expect(inch.problems).toContainEqual(expect.objectContaining({code:'DESIGN_UNIT_UNUSABLE',path:`${MODEL}/drive/wheelRadiusM`}));
 const seconds=from(withModel(m=>{m.transmission.ratio.unit='s';}));                       // in the table, wrong dimension
 expect(seconds.study.parameters.gearRatio).toBeUndefined();expect(seconds.problems.map(p=>p.code)).toContain('DESIGN_UNIT_UNUSABLE');
 expect(from(withModel(m=>{m.drive.wheelRadiusM={...m.drive.wheelRadiusM,value:100,unit:'mm'};})).study.parameters.wheelRadiusM).toMatchObject({value:100,unit:'mm'});
 // a field SourceRef does not have, and a number that canonical JSON refuses
 const extra=from(withModel(m=>{m.drive.wheelRadiusM.source.page=4;}));
 expect(extra.study.parameters.wheelRadiusM!.source.refs![0]).not.toHaveProperty('page');
 const huge=from(withModel(m=>{m.drive.wheelRadiusM.source.uncertaintyAbs=7654321;},json=>json.replace('7654321','1e999')));
 expect(huge.study.parameters.wheelRadiusM!.source.note).toBe('SOURCE_UNREADABLE');
});
test('P12 only a component the design uses can cite a source; a link mass in an unknown unit leaves the mass missing',()=>{
 const a=makeEngineeringArchive(),spare=structuredClone(a.manifest.components[0]!);
 spare.id='spare';spare.links[0]!.massKg.source.documentId='spare-sheet';a.manifest.components.push(spare);
 expect(designSources(a).map(r=>r.documentId)).not.toContain('spare-sheet');
 const g=retag(c=>{if(c.id==='battery-24v')c.links[0]!.massKg.unit='g';}),{study,problems}=studyFromDesign(g.manifest.project,g,'drive-v1');
 expect(study.parameters.massKg).toBeUndefined();expect(study.parameters.gearRatio!.value).toBe(10);
 expect(problems).toContainEqual(expect.objectContaining({code:'DESIGN_UNIT_UNUSABLE',path:'/assembly/instances/battery/links/pack/massKg'}));
});
