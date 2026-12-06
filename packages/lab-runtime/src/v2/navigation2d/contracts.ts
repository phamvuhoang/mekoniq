import worldEvidenceSchema from '../../../../contracts/schemas/world-evidence-v1.schema.json';
import worldSchema from '../../../../contracts/schemas/lab-world-scene-v1.schema.json';
import loadSchema from '../../../../contracts/schemas/load-profile-v1.schema.json';
import physicsSchema from '../../../../contracts/schemas/physics-evidence-v1.schema.json';
import Ajv,{type ErrorObject} from 'ajv';
import addFormats from 'ajv-formats';
import componentSchema from '../../../../contracts/schemas/engineering-component.schema.json';
import physicalSchema from '../../../../contracts/schemas/robot-physical-model-v1.schema.json';
import modelSchema from '../../../../contracts/schemas/navigation-model-2d-v1.schema.json';
import sceneSchema from '../../../../contracts/schemas/navigation-scene-v1.schema.json';
import reportSchema from '../../../../contracts/schemas/model-validation-report-v1.schema.json';
import workerSchema from '../../../../contracts/schemas/irsim-worker-v1.schema.json';
import evidenceSchema from '../../../../contracts/schemas/navigation-run-evidence-v1.schema.json';
import algorithmSchema from '../../../../contracts/schemas/algorithm-result-v1.schema.json';
import sim3dSchema from '../../../../contracts/schemas/sim3d-worker-v1.schema.json';
import armScene3dSchema from '../../../../contracts/schemas/arm-scene-3d-v1.schema.json';
import armCellSceneSchema from '../../../../contracts/schemas/arm-cell-scene-v1.schema.json';
import driveIoSchema from '../../../../contracts/schemas/drive-io-v1.schema.json';
import handoffInterfaceSchema from '../../../../contracts/schemas/handoff-interface-v1.schema.json';
import armTaskReportSchema from '../../../../contracts/schemas/arm-task-report-v1.schema.json';
import armCellLayoutSchema from '../../../../contracts/schemas/arm-cell-layout-v1.schema.json';
import armFeasibilityPolicySchema from '../../../../contracts/schemas/arm-feasibility-policy-v1.schema.json';
import armFeasibilityReportSchema from '../../../../contracts/schemas/arm-cell-feasibility-report-v1.schema.json';
import type {AlgorithmResultV1,ArmCellSceneV1,ArmTaskReportV1,HandoffInterfaceV1,ArmScene3DV1,Sim3DRequestV1,Sim3DResponseV1,Sim3DSnapshotV1,World3DV1,IRSimRequestV1,IRSimResponseV1,IRSimSnapshotV1,LidarScanV1,ModelValidationReportV1,NavigationModel2DV1,NavigationPolicyV1,NavigationRunEvidenceV1,NavigationSceneV1,RobotPhysicalModelV1} from '../../../../contracts/generated/navigation2d';
import {inertiaProblems} from '../../engineering/inertia';
import {hashJson} from '../hash';
export type {AlgorithmResultV1,ArmCellSceneV1,HandoffInterfaceV1,ArmScene3DV1,Sim3DRequestV1,Sim3DResponseV1,Sim3DSnapshotV1,World3DV1,IRSimRequestV1,IRSimResponseV1,IRSimSnapshotV1,LidarScanV1,ModelValidationReportV1,NavigationModel2DV1,NavigationPolicyV1,NavigationRunEvidenceV1,NavigationSceneV1,RobotPhysicalModelV1};
export type {LoadProfileV1,PhysicsEvidenceV1,PhysicsTickRecord,ContactAggregate,LoadObservation} from '../../../../contracts/generated/navigation2d';
export type {StopMetricsV1,StopPolicyV1,StopOracleV1,StopReportV1} from '../../../../contracts/generated/navigation2d';
export type {InputIdentity,ArtifactRef,Vec2,SensorMount,Lidar2DProjection} from '../../../../contracts/generated/navigation2d';

/** Content hash of the schemas a physical model is projected against; recorded as projection.sourceSchemaHash. */
export const NAVIGATION_SCHEMA_HASH=hashJson([componentSchema,physicalSchema]);

export interface NavigationIssue{path:string;code:string;message:string;}
export type NavigationDocument=RobotPhysicalModelV1|NavigationModel2DV1|NavigationSceneV1|ModelValidationReportV1;
export type NavigationCheck={ok:true;value:NavigationDocument}|{ok:false;issues:NavigationIssue[]};

const FILES:Record<string,object>={'world-evidence-v1.schema.json':worldEvidenceSchema,'lab-world-scene-v1.schema.json':worldSchema,'load-profile-v1.schema.json':loadSchema,'physics-evidence-v1.schema.json':physicsSchema,'engineering-component.schema.json':componentSchema,'robot-physical-model-v1.schema.json':physicalSchema,'navigation-model-2d-v1.schema.json':modelSchema,'navigation-scene-v1.schema.json':sceneSchema,'model-validation-report-v1.schema.json':reportSchema,'irsim-worker-v1.schema.json':workerSchema,'navigation-run-evidence-v1.schema.json':evidenceSchema,'algorithm-result-v1.schema.json':algorithmSchema,'sim3d-worker-v1.schema.json':sim3dSchema,'arm-scene-3d-v1.schema.json':armScene3dSchema,'arm-cell-scene-v1.schema.json':armCellSceneSchema,'drive-io-v1.schema.json':driveIoSchema,'handoff-interface-v1.schema.json':handoffInterfaceSchema,'arm-task-report-v1.schema.json':armTaskReportSchema,'arm-cell-layout-v1.schema.json':armCellLayoutSchema,'arm-feasibility-policy-v1.schema.json':armFeasibilityPolicySchema,'arm-cell-feasibility-report-v1.schema.json':armFeasibilityReportSchema};
const ajv=new Ajv({allErrors:true,strict:true,discriminator:true});addFormats(ajv);
for(const [key,schema] of Object.entries(FILES))ajv.addSchema(schema,key);
const KEYS:Record<string,{schema:string;digest:string}>={
 'robot-physical-model':{schema:'robot-physical-model-v1.schema.json',digest:'modelDigest'},
 'navigation-model-2d':{schema:'navigation-model-2d-v1.schema.json',digest:'modelDigest'},
 'navigation-scene':{schema:'navigation-scene-v1.schema.json',digest:'sceneDigest'},
 'model-validation-report':{schema:'model-validation-report-v1.schema.json',digest:'reportDigest'}};

const issue=(path:string,code:string,message:string):NavigationIssue=>({path,code,message});
function schemaIssues(errors:ErrorObject[]|null|undefined):NavigationIssue[]{
 return (errors??[]).filter(e=>!['if','oneOf','anyOf'].includes(e.keyword)).map(e=>e.keyword==='additionalProperty'||e.keyword==='additionalProperties'?issue(e.instancePath,'UNKNOWN_FIELD',`Property "${String(e.params.additionalProperty)}" is not allowed`)
  :e.keyword==='required'?issue(e.instancePath,'FIELD_REQUIRED',`Missing "${String(e.params.missingProperty)}"`):issue(e.instancePath,'INVALID_FIELD',e.message??'invalid'));
}
/** Canonical digest of a document without its own digest field (spec §1). */
export const documentDigest=(doc:object,field:string)=>{const {[field]:_,...rest}=doc as Record<string,unknown>;void _;return hashJson(rest);};
export const sealDocument=<T extends object>(doc:T,field:string):T=>({...doc,[field]:documentDigest(doc,field)});

const walk=(value:unknown,path:string,visit:(node:Record<string,unknown>,path:string)=>void)=>{
 if(Array.isArray(value))value.forEach((v,i)=>walk(v,`${path}/${i}`,visit));
 else if(value&&typeof value==='object'){visit(value as Record<string,unknown>,path);for(const [k,v] of Object.entries(value))walk(v,`${path}/${k}`,visit);}
};
function quaternionIssues(doc:unknown):NavigationIssue[]{
 const out:NavigationIssue[]=[];
 walk(doc,'',(n,path)=>{const q=n.quaternionXyzw;if(Array.isArray(q)&&q.length===4){const norm=Math.hypot(...(q as number[]));if(Math.abs(norm-1)>1e-6)out.push(issue(`${path}/quaternionXyzw`,'QUATERNION_NOT_NORMALIZED',`|q|=${norm}`));}});
 return out;
}
const dupes=(ids:string[],base:string)=>{const seen=new Set<string>();return ids.flatMap((id,i)=>seen.has(id)?[issue(`${base}/${i}`,'DUPLICATE_ID',id)]:(seen.add(id),[]));};
const cross=(o:[number,number],a:[number,number],b:[number,number])=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
const segmentsCross=(a:[number,number],b:[number,number],c:[number,number],d:[number,number])=>cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0;
/** Simple polygon without a repeated closing vertex or self-intersection; `ccw` also demands counter-clockwise order (footprints). */
export function polygonIssues(v:[number,number][],path:string,ccw=true):NavigationIssue[]{
 const n=v.length,area2=v.reduce((s,p,i)=>{const q=v[(i+1)%n]!;return s+p[0]*q[1]-q[0]*p[1];},0);
 const out:NavigationIssue[]=[];
 if(n>1&&v[0]![0]===v[n-1]![0]&&v[0]![1]===v[n-1]![1])out.push(issue(path,'POLYGON_CLOSED','the first vertex must not be repeated at the end'));
 if(Math.abs(area2)<1e-12)out.push(issue(path,'POLYGON_DEGENERATE','area must be positive'));
 else if(ccw&&area2<0)out.push(issue(path,'POLYGON_NOT_CCW','vertices must be counter-clockwise'));
 for(let i=0;i<n;i++)for(let j=i+2;j<n;j++){if(i===0&&j===n-1)continue;if(segmentsCross(v[i]!,v[(i+1)%n]!,v[j]!,v[(j+1)%n]!)){out.push(issue(path,'POLYGON_SELF_INTERSECTING',`edges ${i} and ${j} cross`));return out;}}
 return out;
}

function physicalRules(m:RobotPhysicalModelV1):NavigationIssue[]{
 const out=[...dupes(m.links.map(l=>l.id),'/links'),...dupes(m.joints.map(j=>j.id),'/joints'),...dupes(m.sensors.map(s=>s.sensorId),'/sensors')];
 m.links.forEach((l,i)=>{
  if(l.massKg.unit!=='kg')out.push(issue(`/links/${i}/massKg/unit`,'UNIT_NOT_ALLOWED',`"${l.massKg.unit}" must be kg`));
  if(l.inertiaKgM2===null)out.push(issue(`/links/${i}/inertiaKgM2`,'INERTIA_INVALID','inertia is unknown; a runnable physical model needs a tensor'));
  else{const bad=[...(l.massKg.value>0?[]:['NON_POSITIVE_MASS']),...inertiaProblems(l.inertiaKgM2)];if(bad.length)out.push(issue(`/links/${i}/inertiaKgM2`,'INERTIA_INVALID',bad.join(', ')));}
 });
 if(m.drive){
  if(m.drive.wheelRadiusM.unit!=='m')out.push(issue('/drive/wheelRadiusM/unit','UNIT_NOT_ALLOWED','must be m'));
  if(m.drive.wheelSeparationM.unit!=='m')out.push(issue('/drive/wheelSeparationM/unit','UNIT_NOT_ALLOWED','must be m'));
  if(m.drive.actuatorMaxSpeedRadps.unit!=='rad/s'||!(m.drive.actuatorMaxSpeedRadps.value>0))out.push(issue('/drive/actuatorMaxSpeedRadps','UNIT_NOT_ALLOWED','must be a positive rad/s value'));
 }
 return out;
}
function modelRules(m:NavigationModel2DV1):NavigationIssue[]{
 const out=[...polygonIssues(m.footprint.verticesM as [number,number][],'/footprint/verticesM'),...dupes(m.sensors.map(s=>s.id),'/sensors')];
 m.sensors.forEach((s,i)=>{if(s.rangeMinM>=s.rangeMaxM)out.push(issue(`/sensors/${i}/rangeMinM`,'INVALID_FIELD','range minimum must be below maximum'));});
 return out;
}
const same=(a:unknown,b:unknown)=>hashJson(a)===hashJson(b);
function sceneRules(s:NavigationSceneV1):NavigationIssue[]{
 const out=[...dupes(s.robots.map(r=>r.robotId),'/robots'),...dupes(s.actors.map(a=>a.id),'/actors'),...dupes(s.zones.map(z=>z.id),'/zones'),...dupes([...s.world.obstacles,...s.world.boundaries].map(o=>o.id),'/world/obstacles')];
 if(s.engine.id==='mujoco_3d'&&s.engine.timestepMs*s.engine.substeps!==s.clock.tickMs)out.push(issue('/engine','PHYSICS_CLOCK_MISMATCH','substep timestepMs times substeps must equal clock.tickMs'));
 if(!same({id:s.world.id,revision:s.world.revision,hash:s.world.hash},s.inputs.world))out.push(issue('/world','WORLD_MISMATCH','scene world differs from the pinned input world'));
 if(documentDigest(s.policy,'hash')!==s.policy.hash)out.push(issue('/policy/hash','DIGEST_MISMATCH','policy hash does not match its content'));
 s.robots.forEach((r,i)=>{
  const nested=validateNavigationDocument(r.model);
  if(!nested.ok)out.push(...nested.issues.map(x=>({...x,path:`/robots/${i}/model${x.path}`})));
  if(r.robotId!==r.model.robotId)out.push(issue(`/robots/${i}/robotId`,'ROBOT_MISMATCH',`model belongs to ${r.model.robotId}`));
  if(!same(r.model.inputs,s.inputs))out.push(issue(`/robots/${i}/model/inputs`,'INPUT_IDENTITY_MISMATCH','robot model was projected from different inputs than the scene'));
  if(!same(r.model.navigationPolicyRef,{id:s.policy.id,revision:s.policy.revision,hash:s.policy.hash}))out.push(issue(`/robots/${i}/model/navigationPolicyRef`,'POLICY_MISMATCH','robot model pins a different policy than the scene'));
 });
 for(const [k,list] of [['obstacles',s.world.obstacles],['boundaries',s.world.boundaries]] as const)list.forEach((o,i)=>out.push(...polygonIssues(o.verticesM as [number,number][],`/world/${k}/${i}/verticesM`,false)));
 s.zones.forEach((z,i)=>out.push(...polygonIssues(z.polygonM as [number,number][],`/zones/${i}/polygonM`,false)));
 return out;
}
/** Optional artifacts (SRDF needs a semantic profile; the reference URDF can be withheld for serializer precision) may be not_run in a passing report. */
const OPTIONAL_CHECKS=new Set(['SRDF','REFERENCE-EXPORT']);
/** pass requires: ran, no blocking issue, and every check pass (or an optional one not run). */
function reportRules(r:ModelValidationReportV1):NavigationIssue[]{
 if(r.result!=='pass')return r.result==='fail'&&r.execution==='not_run'?[issue('/result','REPORT_INCONSISTENT','a report that did not run cannot fail')]:[];
 const bad=r.execution!=='ran'?'execution is '+r.execution:r.issues.some(i=>i.severity==='error')?'it lists error issues':r.checks.some(c=>c.result!=='pass'&&!(c.result==='not_run'&&OPTIONAL_CHECKS.has(c.id)))?'a check did not pass':r.checks.length===0?'no check ran':'';
 return bad?[issue('/result','REPORT_INCONSISTENT',`result "pass" is not allowed: ${bad}`)]:[];
}

const requestValidator=ajv.getSchema('irsim-worker-v1.schema.json')!,responseValidator=ajv.getSchema('irsim-worker-v1.schema.json#/definitions/IRSimResponseV1')!;
/** The worker wire is validated with the same schema at both ends (the Python worker loads the same file). */
export const validateIRSimRequest=(input:unknown):{ok:true;value:IRSimRequestV1}|{ok:false;issues:NavigationIssue[]}=>requestValidator(input)?{ok:true,value:input as IRSimRequestV1}:{ok:false,issues:schemaIssues(requestValidator.errors)};
export const validateIRSimResponse=(input:unknown):{ok:true;value:IRSimResponseV1}|{ok:false;issues:NavigationIssue[]}=>responseValidator(input)?{ok:true,value:input as IRSimResponseV1}:{ok:false,issues:schemaIssues(responseValidator.errors)};

const sim3dRequestValidator=ajv.getSchema('sim3d-worker-v1.schema.json')!,sim3dResponseValidator=ajv.getSchema('sim3d-worker-v1.schema.json#/definitions/Sim3DResponseV1')!,algorithmValidator=ajv.getSchema('algorithm-result-v1.schema.json')!;
/** mekoniq-sim3d/1: the IR-SIM envelope and ops, with the 3D pose and wheel speeds required on every robot state. */
export const validateSim3DRequest=(input:unknown):{ok:true;value:Sim3DRequestV1}|{ok:false;issues:NavigationIssue[]}=>sim3dRequestValidator(input)?{ok:true,value:input as Sim3DRequestV1}:{ok:false,issues:schemaIssues(sim3dRequestValidator.errors)};
export const validateSim3DResponse=(input:unknown):{ok:true;value:Sim3DResponseV1}|{ok:false;issues:NavigationIssue[]}=>sim3dResponseValidator(input)?{ok:true,value:input as Sim3DResponseV1}:{ok:false,issues:schemaIssues(sim3dResponseValidator.errors)};
/** The strict snapshot (every robot carries `scans`): what a consumer sees after the worker client carried the last LiDAR publication forward. */
export const validateSim3DSnapshot=ajv.getSchema('sim3d-worker-v1.schema.json#/definitions/Sim3DSnapshotV1')!;
export const validateAlgorithmResult=(input:unknown):{ok:true;value:AlgorithmResultV1}|{ok:false;issues:NavigationIssue[]}=>algorithmValidator(input)?{ok:true,value:input as AlgorithmResultV1}:{ok:false,issues:schemaIssues(algorithmValidator.errors)};

const armSceneValidator=ajv.getSchema('arm-scene-3d-v1.schema.json')!;
/** arm-scene-3d-v1 (R1.1 D26): the world one Webots arm run is built from. Sealed by `sceneDigest`; statics are the arm-base-frame obstacles of the arm collision check. */
export function validateArmScene3D(input:unknown):{ok:true;value:ArmScene3DV1}|{ok:false;issues:NavigationIssue[]}{
 if(!armSceneValidator(input))return {ok:false,issues:schemaIssues(armSceneValidator.errors)};
 const doc=input as ArmScene3DV1,issues=[...quaternionIssues(doc),...dupes(doc.statics.map(o=>o.id),'/statics')];
 if(documentDigest(doc,'sceneDigest')!==doc.sceneDigest)issues.push(issue('/sceneDigest','DIGEST_MISMATCH','digest does not match the document content'));
 doc.statics.forEach((o,i)=>{if(o.kind==='box'&&o.min.some((n,k)=>n>=o.max[k]!))issues.push(issue(`/statics/${i}`,'BOX_DEGENERATE','min must be below max on every axis'));});
 return issues.length?{ok:false,issues}:{ok:true,value:doc};
}

const armCellValidator=ajv.getSchema('arm-cell-scene-v1.schema.json')!;
/** arm-cell-scene-v1 (MuJoCo arm): the cell one MuJoCo run is built from (xArm 6 + gripper, nozzle stand, tray, cups). Sealed by `sceneDigest`; statics are the arm-base-frame obstacles of the arm collision check. */
export function validateArmCellScene(input:unknown):{ok:true;value:ArmCellSceneV1}|{ok:false;issues:NavigationIssue[]}{
 if(!armCellValidator(input))return {ok:false,issues:schemaIssues(armCellValidator.errors)};
 const doc=input as ArmCellSceneV1,issues=[...quaternionIssues(doc),...dupes(doc.statics.map(o=>o.id),'/statics'),...dupes(doc.props.map(p=>p.propId),'/props'),...dupes(doc.supports.map(s=>s.id),'/supports')];
 if(documentDigest(doc,'sceneDigest')!==doc.sceneDigest)issues.push(issue('/sceneDigest','DIGEST_MISMATCH','digest does not match the document content'));
 doc.statics.forEach((o,i)=>{if(o.kind==='box'&&o.min.some((n,k)=>n>=o.max[k]!))issues.push(issue(`/statics/${i}`,'BOX_DEGENERATE','min must be below max on every axis'));});
 return issues.length?{ok:false,issues}:{ok:true,value:doc};
}

const handoffInterfaceValidator=ajv.getSchema('handoff-interface-v1.schema.json')!;
/** handoff-interface-v1 (A0/X0 spec §7.2): shape, a unit place quaternion and non-degenerate body boxes. Digest, sources and the envelope are judged by checkHandoffInterface, each under its own code. */
export function validateHandoffInterfaceShape(input:unknown):{ok:true;value:HandoffInterfaceV1}|{ok:false;issues:NavigationIssue[]}{
 if(!handoffInterfaceValidator(input))return {ok:false,issues:schemaIssues(handoffInterfaceValidator.errors)};
 const doc=input as HandoffInterfaceV1,issues=quaternionIssues(doc);
 doc.receiver.body.forEach((b,i)=>{if(b.minM.some((n,k)=>n>=b.maxM[k]!))issues.push(issue(`/receiver/body/${i}`,'BOX_DEGENERATE','min must be below max on every axis'));});
 return issues.length?{ok:false,issues}:{ok:true,value:doc};
}

const armTaskReportValidator=ajv.getSchema('arm-task-report-v1.schema.json')!;
/** arm-task-report-v1 (A0 spec §6.4): the job report of an arm-only run, shape only. */
export const validateArmTaskReport=(input:unknown):{ok:true;value:ArmTaskReportV1}|{ok:false;issues:NavigationIssue[]}=>armTaskReportValidator(input)?{ok:true,value:input as ArmTaskReportV1}:{ok:false,issues:schemaIssues(armTaskReportValidator.errors)};

const evidenceValidator=ajv.getSchema('navigation-run-evidence-v1.schema.json')!;
/** navigation-run-evidence-v1 (report extension). It has no self digest: its artifacts carry the stored-byte hashes and its digests the normalized record identity. */
export const validateNavigationEvidence=(input:unknown):{ok:true;value:NavigationRunEvidenceV1}|{ok:false;issues:NavigationIssue[]}=>evidenceValidator(input)?{ok:true,value:input as NavigationRunEvidenceV1}:{ok:false,issues:schemaIssues(evidenceValidator.errors)};

export function validateNavigationDocument(input:unknown):NavigationCheck{
 const type=input&&typeof input==='object'?(input as Record<string,unknown>).documentType:undefined;
 const meta=typeof type==='string'&&Object.hasOwn(KEYS,type)?KEYS[type]:undefined;
 if(!meta)return {ok:false,issues:[issue('/documentType','DOCUMENT_TYPE_UNKNOWN',`unsupported documentType ${String(type)}`)]};
 const validate=ajv.getSchema(meta.schema)!;
 if(!validate(input))return {ok:false,issues:schemaIssues(validate.errors)};
 const doc=input as NavigationDocument,issues=[...quaternionIssues(doc)];
 if(documentDigest(doc,meta.digest)!==(doc as unknown as Record<string,string>)[meta.digest])issues.push(issue('/'+meta.digest,'DIGEST_MISMATCH','digest does not match the document content'));
 if(type==='robot-physical-model')issues.push(...physicalRules(doc as RobotPhysicalModelV1));
 else if(type==='navigation-model-2d')issues.push(...modelRules(doc as NavigationModel2DV1));
 else if(type==='navigation-scene')issues.push(...sceneRules(doc as NavigationSceneV1));
 else issues.push(...reportRules(doc as ModelValidationReportV1));
 return issues.length?{ok:false,issues}:{ok:true,value:doc};
}

/** Server-owned navigation policy fixture `irsim-2d-default-v1` (values from the contracts spec); not a measured hardware limit. */
export function defaultNavigationPolicy():NavigationPolicyV1{
 const parameters:NavigationPolicyV1['parameters']={safetyMarginM:0.02,controller:'grid-diff-v1',gridResolutionM:0.05,headingCount:8,distanceCostPerM:1,rotationCostPerRad:0.2,maxPlannerStates:2000000,maxLinearMps:0.5,maxAngularRadps:1,maxAccelerationMps2:0.5,maxAngularAccelerationRadps2:1.5,
  goalPositionToleranceM:0.05,goalYawToleranceRad:0.05,stoppedLinearMps:0.01,stoppedAngularRadps:0.02,arrivalHoldTicks:5,replanEveryTicks:50,scanFreshnessTicks:5,noProgressTicks:250,goalDeadlineTicks:6000};
 const draft={schemaVersion:1 as const,id:'irsim-2d-default-v1',revision:1,source:{kind:'assumed' as const,documentId:'irsim-2d-default-v1',revision:'1',locator:'specs/2026-11-08-linkforge-irsim/contracts.md#navigation-policy',contentSha256:hashJson(parameters)},parameters};
 return {...draft,hash:documentDigest(draft,'hash')};
}

/** Schema shape only; admitted engine semantics are enforced by the physics recorder/reader. */
export const validatePhysicsTickShape=ajv.getSchema('physics-evidence-v1.schema.json#/definitions/PhysicsTickRecord')!;
export const validatePhysicsEvidenceShape=ajv.getSchema('physics-evidence-v1.schema.json')!;

export type {LabWorldSceneV1} from '../../../../contracts/generated/navigation2d';
export const validateWorldSceneShape=(value:unknown):boolean=>ajv.validate('lab-world-scene-v1.schema.json',value) as boolean;

export const validateWorldEvidenceShape=ajv.getSchema('world-evidence-v1.schema.json')!;
export const validateWorldEvidenceRecordShape=ajv.getSchema('world-evidence-v1.schema.json#/definitions/WorldEvidenceRecord')!;

export const validateWorldControlShape=ajv.getSchema('sim3d-worker-v1.schema.json#/definitions/WorldControlV1')!;
const armCellLayoutValidator=ajv.getSchema('arm-cell-layout-v1.schema.json')!,armFeasibilityPolicyValidator=ajv.getSchema('arm-feasibility-policy-v1.schema.json')!;
/** arm-cell-layout-v1 and arm-feasibility-policy-v1 (A1 spec §4.2, §4.4): shape only. Limits, digests, ids and the arm model are judged by armcell/layout.ts. */
export const validateArmCellLayoutShape=(input:unknown):NavigationIssue[]=>armCellLayoutValidator(input)?[]:schemaIssues(armCellLayoutValidator.errors);
export const validateFeasibilityPolicyShape=(input:unknown):NavigationIssue[]=>armFeasibilityPolicyValidator(input)?[]:schemaIssues(armFeasibilityPolicyValidator.errors);
const armFeasibilityReportValidator=ajv.getSchema('arm-cell-feasibility-report-v1.schema.json')!;
export const validateFeasibilityReportShape=(input:unknown):NavigationIssue[]=>armFeasibilityReportValidator(input)?[]:schemaIssues(armFeasibilityReportValidator.errors);
