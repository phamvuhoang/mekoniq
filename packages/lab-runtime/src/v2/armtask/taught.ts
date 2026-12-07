import Ajv from 'ajv';
import programSchema from '../../../../contracts/schemas/arm-program-set-v1.schema.json';
import type {ArmProgramSetV1} from '../../../../contracts/generated/navigation2d';
import {validatePrograms,type ArmProgramSet} from '../../../../cell-adapters/src/mock-arm';
import {hashJson} from '../hash';
import {forwardKinematics,jacobianCondition} from '../models/arm-kinematics';
import {checkArmSweep} from '../models/arm-collision';
import type {JogContext} from './teach';
export type {ArmProgramSetV1};
const valid=new Ajv().compile<ArmProgramSetV1>(programSchema);
const validDraft=new Ajv().compile<Omit<ArmProgramSetV1,'digest'>>({
 ...programSchema,required:programSchema.required.filter(key=>key!=='digest'),
});
export const RESERVED_WAYPOINTS=['home','lift','constructor','prototype'];
export const sealProgramSet=(doc:Omit<ArmProgramSetV1,'digest'>):ArmProgramSetV1=>({...structuredClone(doc),digest:hashJson(doc)});
export function sealProgramDraft(draft:Record<string,unknown>):ArmProgramSetV1|null{
 if(Object.hasOwn(draft,'digest')||!validDraft(draft))return null;
 const sealed=sealProgramSet(draft);
 return Buffer.byteLength(JSON.stringify(sealed))<=64*1024?sealed:null;
}
export function toArmProgramSet(doc:ArmProgramSetV1,base:ArmProgramSet):ArmProgramSet{
 if(base.motion.profile!=='quintic-sync-v1')throw Error('TAUGHT_PROGRAM_INVALID');
 const points=Object.fromEntries(Object.entries(doc.waypoints).map(([k,w])=>[k,[...w.q]]));
 return {...base,waypoints:{...points,home:base.waypoints.home!},choreography:Object.fromEntries(Object.entries(doc.programs).map(([k,p])=>[k,p.steps])),motion:{...base.motion,speedFraction:doc.motion.speedFraction}};
}
export interface TaughtProblem{code:string;path:string;detail:string}
export function checkProgramSet(raw:unknown,c:JogContext,base:ArmProgramSet,program:string,fixture:{id:string;revision:number},receiveRegion:(p:readonly number[])=>boolean):TaughtProblem[]{
 const problem=(code:string,path='',detail=code)=>[{code,path,detail}];
 if(!valid(raw))return problem('TAUGHT_SCHEMA_INVALID',valid.errors?.[0]?.instancePath);
 const {digest,...doc}=raw,points=Object.entries(doc.waypoints),programs=Object.entries(doc.programs);
 if(points.length>c.policy.waypoints.max.value||programs.length>c.policy.programs.max.value||programs.some(([,p])=>p.steps.length>c.policy.programs.maxSteps.value)||Buffer.byteLength(JSON.stringify(raw))>65536)return problem('TAUGHT_LIMIT');
 if(hashJson(doc)!==digest)return problem('TAUGHT_DIGEST_MISMATCH');
 if(doc.modelId!==c.model.id||doc.modelRevision!==c.model.revision||doc.taughtIn.fixture.id!==fixture.id||doc.taughtIn.fixture.revision!==fixture.revision)return problem('TAUGHT_MODEL_MISMATCH');
 if(programs.some(([k])=>['cup-pick','cup-place','constructor','prototype'].includes(k)))return problem('TAUGHT_PROGRAM_RESERVED');
 if(points.some(([k])=>RESERVED_WAYPOINTS.includes(k)))return problem('TAUGHT_WAYPOINT_RESERVED');
 if(!Object.hasOwn(doc.programs,program))return problem('TAUGHT_PROGRAM_UNKNOWN');
 if(doc.motion.speedFraction>c.policy.taught.maxSpeedFraction.value)return problem('TAUGHT_SPEED_TOO_HIGH');
 if(programs.some(([,p])=>p.steps.some(s=>!Object.hasOwn(doc.waypoints,s.waypoint))))return problem('TAUGHT_PROGRAM_INVALID');
 try{validatePrograms(toArmProgramSet(raw,base),c.model);}catch(e){return problem('TAUGHT_PROGRAM_INVALID','waypoints',String(e));}
 for(const [name,w] of points){
  if(jacobianCondition(c.model,w.q).condition>c.policy.jog.maxCondition.value)return problem('TAUGHT_CONDITION_HIGH',name);
  // measuredQ and aperture describe the engine observation. Only q is sent as a target; validatePrograms above checks its model limits.
 }
 for(const [id,p] of programs){
  let from=c.commandedQ,held=false;
  for(const step of p.steps){
   const q=doc.waypoints[step.waypoint]!.q;
   const sweep=checkArmSweep(c.model,from,q,{...c,heldCup:held});
   if(!sweep.ok)return problem(sweep.reason==='COLLISION'?'TAUGHT_SEGMENT_COLLISION':'TAUGHT_SEGMENT_UNCERTAIN',id+'/'+step.waypoint,(sweep.pair??[]).join('/'));
   if(step.action==='release'&&!receiveRegion(forwardKinematics(c.model,q).tcp.position))return problem('TAUGHT_RELEASE_OUTSIDE_RECEIVER',step.waypoint);
   if(step.action)held=step.action==='grip';from=q;
  }
 }
 return [];
}
