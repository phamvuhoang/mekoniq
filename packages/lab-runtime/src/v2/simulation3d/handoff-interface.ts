// HandoffInterfaceV1 (A0/X0 spec §7): what giver and receiver promise each other, written in the station frame (origin: floor projection of the nominal receiving centre, z up,
// x the docked receiver's nominal heading), and the pure static checks of that document. Callers supply the fixture bytes and the runtime constants.
import {createHash} from 'node:crypto';
import {qconj,qrotate,quaternionFromYaw} from '../frames';
import {documentDigest,sealDocument,validateHandoffInterfaceShape,type HandoffInterfaceV1} from '../navigation2d/contracts';

export type {HandoffInterfaceV1} from '../../../../contracts/generated/navigation2d';
export interface HandoffIssue {code:string;clause:string;detail:string}
export const HANDOFF_SEQUENCE=['receiver_ready','place','release_observed','receipt','giver_withdrawn','depart_allowed'] as const;
/** The envelope is closed up to this: a `derived` number is one floating-point subtraction. */
const ENVELOPE_EPS_M=1e-12;
/** Numbers that name the document, not the station: they carry no source. */
const METADATA=new Set(['schemaVersion','revision']);

/** Every numeric path of the document (e.g. 'receiver.centerToleranceM', 'receiver.body.0.minM'; a vector is one path); each must have exactly one `sources` row. */
export function numericFields(doc:HandoffInterfaceV1):string[]{
 const out:string[]=[];
 const walk=(v:unknown,path:string)=>{
  if(typeof v==='number'||Array.isArray(v)&&v.length>0&&v.every(x=>typeof x==='number'))out.push(path);
  else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v))walk(x,`${path}.${k}`);
 };
 for(const [k,v] of Object.entries(doc))if(!METADATA.has(k))walk(v,k);
 return out;
}
export const sealHandoffInterface=(doc:Omit<HandoffInterfaceV1,'digest'>):HandoffInterfaceV1=>sealDocument(doc as HandoffInterfaceV1,'digest');
/** Left side minus right side of the closing condition (spec §7.3); closed when ≤ 1e-12. */
export const envelopeSlackM=(doc:HandoffInterfaceV1):number=>doc.giver.placeToleranceM+doc.receiver.centerToleranceM+doc.payload.radiusM+doc.transfer.comMarginM-Math.min(...doc.receiver.region.halfExtentM);

export function checkHandoffInterface(doc:unknown,o:{readFixture:(path:string)=>Uint8Array|null;constants:Readonly<Record<string,number>>}):HandoffIssue[]{
 const out:HandoffIssue[]=[],add=(code:string,clause:string,detail:string)=>out.push({code,clause,detail});
 const shape=validateHandoffInterfaceShape(doc);
 if(!shape.ok)return shape.issues.map(i=>({code:'HANDOFF_SCHEMA_INVALID',clause:i.path.slice(1).replaceAll('/','.'),detail:`${i.code}: ${i.message}`}));
 const d=shape.value,digest=documentDigest(d,'digest');
 if(digest!==d.digest)add('HANDOFF_DIGEST_MISMATCH','digest',`the content hashes to ${digest}`);
 const rows=new Map<string,number>();for(const s of d.sources)rows.set(s.field,(rows.get(s.field)??0)+1);
 for(const f of numericFields(d))if(!rows.has(f))add('HANDOFF_SOURCE_MISSING',f,'the number has no source');
 for(const [f,n] of rows)if(n>1)add('HANDOFF_SOURCE_DUPLICATE',f,`${n} source rows`);
 for(const s of d.sources){
  if(s.kind==='fixture'){
   const bytes=o.readFixture(s.path),sha=bytes&&createHash('sha256').update(bytes).digest('hex');
   if(sha!==s.sha256)add('HANDOFF_SOURCE_HASH_MISMATCH',s.field,sha?`${s.path} hashes to ${sha}`:`${s.path} cannot be read`);
  }else if(s.kind==='constant'){
   const value=s.field.split('.').reduce<unknown>((v,k)=>(v as Record<string,unknown>|undefined)?.[k],d),now=Object.hasOwn(o.constants,s.export)?o.constants[s.export]:undefined;
   if(now===undefined||now!==value)add('HANDOFF_CONSTANT_MISMATCH',s.field,`${s.module} ${s.export} is ${String(now)}, the document says ${String(value)}`);
  }
 }
 const slack=envelopeSlackM(d);
 if(!(slack<=ENVELOPE_EPS_M))add('HANDOFF_ENVELOPE_OPEN','giver.placeToleranceM',`placeToleranceM + centerToleranceM + radiusM + comMarginM exceeds min(halfExtentM) by ${slack} m`);
 return out;
}

/** The station mounted in another frame: its origin and the yaw of its x axis there. */
export interface StationMount {originM:[number,number,number];yawRad:number}
export const toStation=(m:StationMount,p:readonly number[]):[number,number,number]=>qrotate(qconj(quaternionFromYaw(m.yawRad)),m.originM.map((o,i)=>p[i]!-o)) as [number,number,number];
export const fromStation=(m:StationMount,p:readonly number[]):[number,number,number]=>qrotate(quaternionFromYaw(m.yawRad),p).map((v,i)=>v+m.originM[i]!) as [number,number,number];
