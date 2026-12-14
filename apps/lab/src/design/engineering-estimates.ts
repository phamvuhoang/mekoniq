import type {ComponentRevision,EngineeringProject,Problem,Scalar} from '../shared/engineering';
import type {DriveInput} from '../estimates/drive';
import type {EnergyInput} from '../estimates/energy';
import type {StabilityInput} from '../estimates/stability';
import type {EngineeringArchiveFiles} from '../project/engineering-archive';
import {componentDigest} from '../project/engineering-archive';

export interface EngineeringEstimateInputs {
  energy:EnergyInput|null;
  /** Everything the assembly can supply; acceleration, rolling resistance and slope are scenario choices the caller adds. */
  drive:Omit<DriveInput,'accelerationMps2'|'rollingResistance'|'slopeRadians'>|null;
  stability:StabilityInput|null;
  problems:Problem[];
}
export const DRIVEN_WHEELS=2;   // the design states no wheel count
/** The parts of the design that the calculators read, as the design states them, each with its path. */
export interface DesignSelection {problems:Problem[];
  drive:{links:{path:string;massKg:Scalar}[];modelPath:string;wheelRadiusM:Scalar;ratio:Scalar;efficiency:Scalar;stallTorqueNm:number}|null;
  energy:{portPath:string;voltageRangeV:[number,number];ratingPath:string|null;capacityAh:Scalar|null;usableFraction:Scalar|null}|null}
const miss=(code:string,path:string,detail:string):Problem=>({code,path,blocking:false,detail});
export function designSelection(project:EngineeringProject,content:EngineeringArchiveFiles):DesignSelection {
  const problems:Problem[]=[],byDigest=new Map<string,ComponentRevision>(content.manifest.components.map(c=>[componentDigest(c),c]));
  const parts=project.assembly.instances.map(i=>({instance:i,component:byDigest.get(i.componentDigest)}));
  for (const p of parts) if (!p.component) problems.push(miss('COMPONENT_MISSING',`/assembly/instances/${p.instance.id}`,'component revision is not in the local closure'));
  const known=parts.filter(p=>p.component);
  const amr=project.runtimeProject.entities.find(e=>e.kind==='amr');
  const bound=new Set(project.entityBindings.find(b=>b.entityId===amr?.id)?.instanceIds??[]);
  const mine=known.filter(p=>bound.has(p.instance.id));
  // drive: the AMR's drive model is the single source of wheel radius, ratio and efficiency
  let drive:DesignSelection['drive']=null;
  type Model={drive?:{wheelRadiusM:Scalar};transmission:{ratio:Scalar;efficiency:Scalar};torqueSpeedTable:{torque:Scalar}[]};
  const num=(s:unknown,positive=true)=>!!s&&typeof (s as Scalar).value==='number'&&Number.isFinite((s as Scalar).value)&&(!positive||(s as Scalar).value>0);
  const usable=(m:Model|null):m is Model=>!!m&&typeof m==='object'&&num(m.transmission?.ratio)&&num(m.transmission?.efficiency)&&m.transmission.efficiency.value<=1&&Array.isArray(m.torqueSpeedTable)&&m.torqueSpeedTable.length>0&&m.torqueSpeedTable.every(r=>num(r?.torque,false))&&(!m.drive||num(m.drive.wheelRadiusM));
  const modelOf=(c:ComponentRevision)=>c.models.filter(m=>m.kind==='actuator').flatMap(m=>{
    const path=`/components/${c.id}/models/${m.id}`,bytes=content.files[`blobs/${m.digest}`];
    if (!bytes) {problems.push(miss('MODEL_BLOB_MISSING',path,m.digest));return [];}
    let parsed:Model|null=null;
    try {parsed=JSON.parse(new TextDecoder().decode(bytes)) as Model;} catch {/* reported below */}
    if (!usable(parsed)) {problems.push(miss('MODEL_INVALID',path,'the blob is not a usable actuator model'));return [];}
    return [{path,model:parsed}];
  });
  const driveModel=mine.flatMap(p=>modelOf(p.component!)).find(m=>m.model.drive);
  if (!amr) problems.push(miss('NO_AMR_ENTITY','/runtimeProject/entities','the project has no AMR'));
  else if (!driveModel) problems.push(miss('DRIVE_MODEL_UNAVAILABLE',`/entityBindings/${amr.id}`,'no drive model with explicit wheel radius is available'));
  else if (parts.some(p=>bound.has(p.instance.id)&&!p.component)) problems.push(miss('DRIVE_MASS_INCOMPLETE',`/entityBindings/${amr.id}`,'a bound component is missing, so the AMR mass is unknown'));
  else {
    const {path,model}=driveModel;
    drive={modelPath:path,wheelRadiusM:model.drive!.wheelRadiusM,ratio:model.transmission.ratio,efficiency:model.transmission.efficiency,stallTorqueNm:Math.max(...model.torqueSpeedTable.map(r=>r.torque.value)),
      links:mine.flatMap(p=>p.component!.links.map(l=>({path:`/assembly/instances/${p.instance.id}/links/${l.id}/massKg`,massKg:l.massKg})))};
  }
  // energy: voltage comes from the battery's supplying power port; capacity and usable fraction only from a catalog rating that names that same port
  const supplier=mine.map(p=>p.component!).flatMap(c=>c.ports.filter(p=>p.kind==='power'&&p.direction==='out'&&p.voltageRangeV).map(port=>({component:c,port})))[0];
  const rating=supplier&&supplier.component.battery?.portId===supplier.port.id?supplier.component.battery:undefined;
  const energy:DesignSelection['energy']=supplier?{portPath:`/components/${supplier.component.id}/ports/${supplier.port.id}`,voltageRangeV:supplier.port.voltageRangeV!,
    ratingPath:rating?`/components/${supplier.component.id}/battery`:null,capacityAh:rating?.capacityAh??null,usableFraction:rating?.usableFraction??null}:null;
  if(!rating)problems.push(miss('ENERGY_CAPACITY_UNAVAILABLE','/components','no battery rating (capacity in Ah and usable fraction) names the supplying power port; the runtime estimate stays unavailable'));
  problems.push(miss('STABILITY_UNAVAILABLE','/components','support points are catalog data, but world positions come from the compiled assembly; stability stays unavailable until a bundle supplies placements'));
  return {problems,drive,energy};
}

/**
 * Inputs for the existing calculators, taken only from the engineering design and its local closure. A value the design does not state stays absent and is reported;
 * service-preset numbers are never borrowed.
 */
export function engineeringEstimateInputs(project:EngineeringProject,content:EngineeringArchiveFiles):EngineeringEstimateInputs {
  const {problems,drive:d,energy:e}=designSelection(project,content);
  // no continuous rating is stated by the model, so the calculator reports it as missing rather than assuming one
  const drive:EngineeringEstimateInputs['drive']=d&&{massKg:d.links.reduce((n,l)=>n+l.massKg.value,0),wheelRadiusM:d.wheelRadiusM.value,drivenWheels:DRIVEN_WHEELS,gearRatio:d.ratio.value,gearEfficiency:d.efficiency.value,
    peakMotorTorqueNm:d.stallTorqueNm/(d.ratio.value*d.efficiency.value)};
  const energy:EnergyInput|null=e&&{volts:(e.voltageRangeV[0]+e.voltageRangeV[1])/2,...e.capacityAh&&e.usableFraction?{ampHours:e.capacityAh.value,usable:e.usableFraction.value}:{}};
  return {energy,drive,stability:null,problems};
}

export interface EstimateSummary {massKg:number|null;nominalUsableWh:number|null;missing:{code:string;detail:string}[]}
/**
 * What the design itself supports saying: AMR mass, and usable battery energy before any duty or derating (those are scenario choices). Anything the design
 * does not state is listed as missing, never filled from a preset.
 */
export function estimateSummary(project:EngineeringProject,content:EngineeringArchiveFiles):EstimateSummary {
  const r=engineeringEstimateInputs(project,content),e=r.energy;
  return {massKg:r.drive?.massKg??null,nominalUsableWh:e?.volts&&e.ampHours&&e.usable?e.volts*e.ampHours*e.usable:null,missing:r.problems.map(p=>({code:p.code,detail:p.detail}))};
}
