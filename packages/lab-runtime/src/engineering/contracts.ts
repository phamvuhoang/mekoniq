import Ajv,{type ErrorObject} from 'ajv';
import addFormats from 'ajv-formats';
import type {VenueSpatialModelV1,ComponentRevision,EngineeringProject,EngineeringRef,EngineeringCompileInput,BundleReceipt,EngineeringArchive,EngineeringCandidate,Problem,ResolvedAssembly,CompiledScene,Scalar,ActuatorModel,SensorModel,ProcessModel} from '../../../contracts/generated/engineering';
import faultScheduleSchema from '../../../contracts/schemas/lab-fault-schedule.schema.json';
import cellCommandSchema from '../../../contracts/schemas/cell-command.schema.json';
import cellObservationSchema from '../../../contracts/schemas/cell-observation.schema.json';
import projectV2Schema from '../../../contracts/schemas/lab-project-v2.schema.json';
import assetSchema from '../../../contracts/schemas/asset-revision.schema.json';
import recipeSchema from '../../../contracts/schemas/coffee-recipe.schema.json';
import componentSchema from '../../../contracts/schemas/engineering-component.schema.json';
import projectSchema from '../../../contracts/schemas/engineering-project.schema.json';
import bundleSchema from '../../../contracts/schemas/engineering-bundle.schema.json';
import archiveSchema from '../../../contracts/schemas/engineering-project-archive.schema.json';
import candidateSchema from '../../../contracts/schemas/engineering-candidate.schema.json';
import venueSchema from '../../../contracts/schemas/venue-spatial-model-v1.schema.json';
import venueReportSchema from '../../../contracts/schemas/venue-readiness-report-v1.schema.json';
import {classifyField} from '../v2/contracts';
export type {VenueSpatialModelV1,ActuatorModel,SensorModel,ProcessModel,ComponentRevision,EngineeringProject,EngineeringRef,EngineeringCompileInput,BundleReceipt,EngineeringArchive,EngineeringCandidate,Problem,ResolvedAssembly,CompiledScene};
export type {Link,Joint,Port,Shape,Geometry,ModelRef,Instance,Connection,Assembly,Digest,Vec3,Pose,SourceRef,Scalar,EntityBinding,ResolvedModels,ModelDocument,Bom,BomLine,Placement,ResolvedPort,SceneFrame,WheelBinding} from '../../../contracts/generated/engineering';
export interface Checked{ok:boolean;problems:Problem[];}

const ajv=new Ajv({allErrors:true,strict:true,discriminator:true});addFormats(ajv);
// Cross-file $refs resolve by file name, exactly like the generator does.
for(const [key,schema] of Object.entries({'lab-fault-schedule.schema.json':faultScheduleSchema,'cell-command.schema.json':cellCommandSchema,'cell-observation.schema.json':cellObservationSchema,'lab-project-v2.schema.json':projectV2Schema,'asset-revision.schema.json':assetSchema,'coffee-recipe.schema.json':recipeSchema,'engineering-component.schema.json':componentSchema,'engineering-project.schema.json':projectSchema,'engineering-bundle.schema.json':bundleSchema,'engineering-project-archive.schema.json':archiveSchema,'engineering-candidate.schema.json':candidateSchema,'venue-spatial-model-v1.schema.json':venueSchema,'venue-readiness-report-v1.schema.json':venueReportSchema}))ajv.addSchema(schema,key);

const problem=(code:string,path:string,detail:string):Problem=>({code,path,blocking:true,detail});
function schemaProblems(errors:ErrorObject[]|null|undefined):Problem[]{
 return (errors??[]).filter(e=>e.keyword!=='if').map(e=>e.keyword==='additionalProperties'?problem(classifyField(String(e.params.additionalProperty)),e.instancePath,`Property "${String(e.params.additionalProperty)}" is not allowed`)
  :e.keyword==='required'?problem('FIELD_REQUIRED',e.instancePath,`Missing "${String(e.params.missingProperty)}"`)
  :problem('INVALID_FIELD',e.instancePath,e.message??'invalid'));
}
const shape=(key:string)=>{const validate=ajv.getSchema(key);if(!validate)throw new Error(`ENGINEERING_SCHEMA_MISSING ${key}`);return validate;};
const check=<T=unknown>(key:string,extra?:(value:T)=>Problem[])=>(input:unknown):Checked=>{
 const validate=shape(key);
 if(!validate(input))return {ok:false,problems:schemaProblems(validate.errors)};
 const problems=extra?.(input as T)??[];
 return {ok:problems.length===0,problems};
};

/** Canonical units for component scalars without a narrower field rule. */
export const ALLOWED_UNITS=['1','m','kg','kg*m^2','rad','rad/s','rad/s^2','m/s','m/s^2','N','N*m','V','A','Ah','Wh','W','Ohm','s','Hz'] as const;
const QUATERNION_TOLERANCE=1e-6;
function walk(value:unknown,path:string,visit:(node:Record<string,unknown>,path:string)=>void){
 if(Array.isArray(value))value.forEach((v,i)=>walk(v,`${path}/${i}`,visit));
 else if(value&&typeof value==='object'){visit(value as Record<string,unknown>,path);for(const [k,v] of Object.entries(value))walk(v,`${path}/${k}`,visit);}
}
const poseProblems=(root:unknown,base=''):Problem[]=>{
 const out:Problem[]=[];
 walk(root,base,(node,path)=>{const q=node.quaternionXyzw;if(Array.isArray(q)&&q.length===4){const norm=Math.hypot(...(q as number[]));if(Math.abs(norm-1)>QUATERNION_TOLERANCE)out.push(problem('QUATERNION_NOT_NORMALIZED',`${path}/quaternionXyzw`,`|q|=${norm}`));}});
 return out;
};
const duplicates=(ids:string[],base:string):Problem[]=>{
 const seen=new Set<string>(),out:Problem[]=[];
 ids.forEach((id,i)=>{if(seen.has(id))out.push(problem('DUPLICATE_ID',`${base}/${i}/id`,id));seen.add(id);});
 return out;
};
const unit=(s:Scalar|undefined,expected:string[],path:string):Problem[]=>s&&!expected.includes(s.unit)?[problem('UNIT_NOT_ALLOWED',`${path}/unit`,`"${s.unit}" is not one of ${expected.join(', ')}`)]:[];

/** Optional ratings (payload, battery, support points): they must name real ports/links of this component, use fixed units and sit in a physical range. */
function ratingRules(c:ComponentRevision,dimensioned:Set<unknown>):Problem[]{
 const out:Problem[]=[],port=(id:string)=>c.ports.find(p=>p.id===id),range=(ok:boolean,path:string,detail:string)=>{if(!ok)out.push(problem('RATING_RANGE',path,detail));};
 const dim=(s:Scalar,units:string[],path:string)=>{out.push(...unit(s,units,path));dimensioned.add(s);};
 const payloads=c.payloadRatings??[];
 out.push(...duplicates(payloads.map(r=>r.portId),'/payloadRatings').map(p=>({...p,path:p.path.replace(/\/id$/,'/portId')})));
 payloads.forEach((r,i)=>{
  const base=`/payloadRatings/${i}`;
  if(port(r.portId)?.kind!=='mount')out.push(problem('RATING_REFERENCE_INVALID',`${base}/portId`,`${r.portId} is not a mount port of this component`));
  dim(r.maxMassKg,['kg'],`${base}/maxMassKg`);dim(r.maxMomentNm,['N*m'],`${base}/maxMomentNm`);
  range(r.maxMassKg.value>0,`${base}/maxMassKg`,'rated mass must be positive');range(r.maxMomentNm.value>0,`${base}/maxMomentNm`,'rated moment must be positive');
 });
 const b=c.battery;
 if(b){
  const p=port(b.portId);
  if(!p||p.kind!=='power'||p.direction!=='out')out.push(problem('RATING_REFERENCE_INVALID','/battery/portId',`${b.portId} is not a power output port of this component`));
  dim(b.capacityAh,['Ah'],'/battery/capacityAh');dim(b.usableFraction,['1'],'/battery/usableFraction');
  range(b.capacityAh.value>0,'/battery/capacityAh','capacity must be positive');range(b.usableFraction.value>0&&b.usableFraction.value<=1,'/battery/usableFraction','usable fraction must be in (0, 1]');
 }
 (c.supportPoints??[]).forEach((s,i)=>{if(!c.links.some(l=>l.id===s.linkId))out.push(problem('RATING_REFERENCE_INVALID',`/supportPoints/${i}/linkId`,`${s.linkId} is not a link of this component`));});
 return out;
}

function componentRules(c:ComponentRevision):Problem[]{
 const out=[...poseProblems(c),...duplicates(c.links.map(l=>l.id),'/links'),...duplicates(c.joints.map(j=>j.id),'/joints'),...duplicates(c.ports.map(p=>p.id),'/ports')];
 const dimensioned=new Set<unknown>();
 c.links.forEach((l,i)=>{out.push(...unit(l.massKg,['kg'],`/links/${i}/massKg`));dimensioned.add(l.massKg);});
 c.ports.forEach((p,i)=>{if(p.continuousCurrentA){out.push(...unit(p.continuousCurrentA,['A'],`/ports/${i}/continuousCurrentA`));dimensioned.add(p.continuousCurrentA);}});
 // ids are joined as <instance>/<local id> everywhere downstream; a separator inside a local id would make ownership ambiguous
 const sep=(id:string|undefined,path:string)=>{if(id!==undefined&&id.includes('/'))out.push(problem('ID_SEPARATOR',path,`"${id}" must not contain "/"`));};
 c.links.forEach((l,i)=>sep(l.id,`/links/${i}/id`));
 c.joints.forEach((j,i)=>{sep(j.id,`/joints/${i}/id`);sep(j.parent,`/joints/${i}/parent`);sep(j.child,`/joints/${i}/child`);});
 c.ports.forEach((p,i)=>{sep(p.id,`/ports/${i}/id`);sep(p.link,`/ports/${i}/link`);});
 out.push(...ratingRules(c,dimensioned));
 c.joints.forEach((j,i)=>{
  if(j.kind==='fixed')return;
  const linear=j.kind==='prismatic',base=`/joints/${i}/limits`,l=j.limits as unknown as Record<string,Scalar>;
  const angle=linear?['m']:['rad'],speed=linear?['m/s']:['rad/s'],effort=linear?['N']:['N*m'];
  out.push(...unit(l.velocity,speed,`${base}/velocity`),...unit(l.effort,effort,`${base}/effort`));
  if(l.lower&&l.upper){out.push(...unit(l.lower,angle,`${base}/lower`),...unit(l.upper,angle,`${base}/upper`));if(l.lower.value>=l.upper.value)out.push(problem('JOINT_LIMITS_INVERTED',base,`lower ${l.lower.value} must be below upper ${l.upper.value}`));}
  Object.values(l).forEach(s=>dimensioned.add(s));
 });
 walk(c,'',(node,path)=>{if(typeof node.unit==='string'&&'value' in node&&!dimensioned.has(node)&&!(ALLOWED_UNITS as readonly string[]).includes(node.unit))out.push(problem('UNIT_NOT_ALLOWED',`${path}/unit`,`"${node.unit}" is not an allowed unit`));});
 return out;
}
export const validateComponentRevision=check<ComponentRevision>('engineering-component.schema.json',componentRules);

function projectRules(p:EngineeringProject):Problem[]{
 const out=[...duplicates(p.assembly.instances.map(i=>i.id),'/assembly/instances'),...duplicates(p.entityBindings.map(b=>b.entityId).map(String),'/entityBindings'),...poseProblems(p.assembly,'/assembly')];
 if(p.mujocoExperimentId&&p.requestedProfile!=='engineering-mujoco-3d-v1')out.push(problem('MUJOCO_EXPERIMENT_PROFILE_REQUIRED','/mujocoExperimentId','payload experiments require the mobile MuJoCo profile'));
 if(p.driveExperimentId&&p.requestedProfile!=='engineering-mujoco-3d-v1')out.push(problem('DRIVE_EXPERIMENT_PROFILE_REQUIRED','/driveExperimentId','drive experiments require the mobile MuJoCo profile'));
 const bound=new Map<string,string>();
 p.entityBindings.forEach((b,i)=>b.instanceIds.forEach((id,j)=>{const other=bound.get(id);if(other&&other!==b.entityId)out.push(problem('DUPLICATE_INSTANCE_BINDING',`/entityBindings/${i}/instanceIds/${j}`,`${id} already bound to ${other}`));bound.set(id,b.entityId);}));
 return out;
}
/** Unit and range of one model scalar. A model scalar with the wrong unit is not reinterpreted: it is refused. */
const field=(out:Problem[],s:Scalar|undefined,units:string[],path:string,ok:((v:number)=>boolean)|null,why:string)=>{
 if(!s)return;
 out.push(...unit(s,units,path));
 if(ok&&!(Number.isFinite(s.value)&&ok(s.value)))out.push(problem('MODEL_PARAMETER_RANGE',path,why));
};
const positive=(v:number)=>v>0,nonNegative=(v:number)=>v>=0;
const actuatorRules=(m:ActuatorModel):Problem[]=>{
 const out:Problem[]=[];
 field(out,m.transmission.ratio,['1'],'/transmission/ratio',positive,'ratio must be positive');
 field(out,m.transmission.efficiency,['1'],'/transmission/efficiency',v=>v>0&&v<=1,'efficiency must be in (0, 1]');
 m.torqueSpeedTable.forEach((row,i,t)=>{
  field(out,row.speed,['rad/s'],`/torqueSpeedTable/${i}/speed`,nonNegative,'speed must not be negative');
  field(out,row.torque,['N*m'],`/torqueSpeedTable/${i}/torque`,nonNegative,'torque must not be negative');
  if(i&&row.speed.value<=t[i-1]!.speed.value)out.push(problem('MODEL_PARAMETER_RANGE',`/torqueSpeedTable/${i}/speed`,'speeds must strictly increase'));
 });
 field(out,m.currentLimit,['A'],'/currentLimit',positive,'current limit must be positive');
 field(out,m.voltageLimit,['V'],'/voltageLimit',positive,'voltage limit must be positive');
 field(out,m.damping,['N*m'],'/damping',nonNegative,'damping must not be negative');
 field(out,m.friction,['N*m'],'/friction',nonNegative,'friction must not be negative');
 field(out,m.torqueConstantNmPerA,['N*m/A'],'/torqueConstantNmPerA',positive,'torque constant must be positive');
 if(m.drive){field(out,m.drive.wheelRadiusM,['m'],'/drive/wheelRadiusM',positive,'wheel radius must be positive');field(out,m.drive.wheelSeparationM,['m'],'/drive/wheelSeparationM',positive,'wheel separation must be positive');}
 return out;
};
// Generic sensors declare their measured dimension through range.min; range.max and noise must match it exactly.
const SENSOR_MEASUREMENT_UNITS=[...ALLOWED_UNITS,'N*m/A','mL','mL/s','kg/m^3','degC'];
const sensorRules=(m:SensorModel):Problem[]=>{
 const out:Problem[]=[];
 const units=SENSOR_MEASUREMENT_UNITS.includes(m.range.min.unit)?[m.range.min.unit]:SENSOR_MEASUREMENT_UNITS;
 field(out,m.range.min,SENSOR_MEASUREMENT_UNITS,'/range/min',Number.isFinite,'range minimum must be finite');
 field(out,m.range.max,units,'/range/max',Number.isFinite,'range maximum must be finite');
 if(m.range.min.unit===m.range.max.unit&&m.range.min.value>=m.range.max.value)out.push(problem('MODEL_PARAMETER_RANGE','/range','min must be below max'));
 field(out,m.rateHz,['Hz'],'/rateHz',positive,'rate must be positive');
 field(out,m.fieldOfView,['rad'],'/fieldOfView',nonNegative,'field of view must not be negative');
 field(out,m.latency,['s'],'/latency',nonNegative,'latency must not be negative');
 field(out,m.dropoutProbability,['1'],'/dropoutProbability',v=>v>=0&&v<=1,'probability must be in [0, 1]');
 field(out,m.noise.stddev,units,'/noise/stddev',nonNegative,'standard deviation must not be negative');
 // a 2D LiDAR is metric, spins at most one turn and its beam count is bounded by the schema
 if(m.sensorType==='lidar_2d'){
  field(out,m.range.min,['m'],'/range/min',nonNegative,'range minimum must not be negative');
  field(out,m.range.max,['m'],'/range/max',positive,'range maximum must be positive');
  field(out,m.noise.stddev,['m'],'/noise/stddev',nonNegative,'standard deviation must not be negative');
  field(out,m.fieldOfView,['rad'],'/fieldOfView',v=>v>0&&v<=2*Math.PI+1e-12,'field of view must be in (0, 2*pi] rad');
 }
 return out;
};
// Legacy process fixtures use `1` to mean the unit named by that field (never an arbitrary dimensionless scale).
// Both spellings have identical numeric interpretation; validation must not convert values or change content digests.
const PROCESS_VOLUME_UNITS=['mL','1'];
const processRules=(m:ProcessModel):Problem[]=>{
 const out:Problem[]=[];
 m.reservoirs.forEach((r,i)=>{
  field(out,r.capacityMl,PROCESS_VOLUME_UNITS,`/reservoirs/${i}/capacityMl`,positive,'capacity must be positive');
  field(out,r.initialMl,PROCESS_VOLUME_UNITS,`/reservoirs/${i}/initialMl`,nonNegative,'initial volume must not be negative');
  if(PROCESS_VOLUME_UNITS.includes(r.initialMl.unit)&&PROCESS_VOLUME_UNITS.includes(r.capacityMl.unit)&&r.initialMl.value>r.capacityMl.value)out.push(problem('MODEL_PARAMETER_RANGE',`/reservoirs/${i}/initialMl`,'initial volume exceeds capacity'));
 });
 field(out,m.flowMlPerSec,['mL/s','1'],'/flowMlPerSec',positive,'flow must be positive');
 field(out,m.startupDelaySec,['s'],'/startupDelaySec',nonNegative,'startup delay must not be negative');
 field(out,m.maxDurationSec,['s'],'/maxDurationSec',positive,'maximum duration must be positive');
 field(out,m.densityKgPerM3,['kg/m^3','1'],'/densityKgPerM3',positive,'density must be positive');
 if(m.temperature){
  field(out,m.temperature.initialC,['degC','1'],'/temperature/initialC',v=>v>=-273.15,'temperature must be at least -273.15 Celsius');
  field(out,m.temperature.targetC,['degC','1'],'/temperature/targetC',v=>v>=-273.15,'temperature must be at least -273.15 Celsius');
 }
 if(m.temperature?.thermalTimeConstantSec)field(out,m.temperature.thermalTimeConstantSec,['s'],'/temperature/thermalTimeConstantSec',positive,'time constant must be positive');
 return out;
};
export const validateActuatorModel=check<ActuatorModel>('engineering-component.schema.json#/definitions/ActuatorModel',actuatorRules);
export const validateSensorModel=check<SensorModel>('engineering-component.schema.json#/definitions/SensorModel',sensorRules);
export const validateProcessModel=check<ProcessModel>('engineering-component.schema.json#/definitions/ProcessModel',processRules);
export const validateEngineeringProject=check<EngineeringProject>('engineering-project.schema.json',projectRules);
/** Schema shape of a venue spatial model only; semantic admission (digest, frame, geometry, references) is venue/contracts.ts admitVenue. */
export const validateVenueShape=check<VenueSpatialModelV1>('venue-spatial-model-v1.schema.json');
export const validateVenueReport=check<import('../venue/report').VenueReadinessReportV1>('venue-readiness-report-v1.schema.json');
export const validateEngineeringRef=check('engineering-bundle.schema.json#/definitions/EngineeringRef');
export const validateBundleReceipt=check('engineering-bundle.schema.json#/definitions/BundleReceipt');
export const validateEngineeringCompileInput=check<EngineeringCompileInput>('engineering-bundle.schema.json#/definitions/EngineeringCompileInput');
export const validateResolvedAssembly=check('engineering-bundle.schema.json#/definitions/ResolvedAssembly');
export const validateCompiledScene=check('engineering-bundle.schema.json#/definitions/CompiledScene');
const nested=(base:string,r:Checked):Problem[]=>r.problems.map(p=>({...p,path:base+p.path}));
export const validateEngineeringArchive=check<EngineeringArchive>('engineering-project-archive.schema.json',a=>[
 ...nested('/project',validateEngineeringProject(a.project)),
 ...a.components.flatMap((c,i)=>nested(`/components/${i}`,validateComponentRevision(c))),
 ...duplicates(a.blobs.map(b=>b.digest),'/blobs')]);
export const validateEngineeringCandidate=check<EngineeringCandidate>('engineering-candidate.schema.json',c=>nested('/project',validateEngineeringProject(c.project)));

export type DocumentKind='engineering-project'|'engineering-project-archive'|'engineering-candidate'|'engineering-component'|'lab-project-v2'|'lab-project-v1'|'unknown';
const ENGINEERING_TYPES=new Set(['engineering-project','engineering-project-archive','engineering-candidate']);
/** documentType wins over schemaVersion: project v1 and every engineering document share schemaVersion 1. */
export function classifyDocument(input:unknown):DocumentKind{
 if(!input||typeof input!=='object'||Array.isArray(input))return 'unknown';
 const d=input as Record<string,unknown>;
 if('documentType' in d)return typeof d.documentType==='string'&&ENGINEERING_TYPES.has(d.documentType)&&d.schemaVersion===1?d.documentType as DocumentKind:'unknown';
 if(d.schemaVersion===2)return 'lab-project-v2';
 if(d.schemaVersion===1)return 'identity' in d&&'links' in d?'engineering-component':'lab-project-v1';
 return 'unknown';
}
