import Ajv from 'ajv';
import {TICK_MS} from '../clock';
import type {ArmTaskObservation} from './plant';
import {createHash} from 'node:crypto';
import {mkdir,readdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {canonicalBytes,type JsonValue} from '../../../../contracts/src';
import type {ArmTeachRecordV1} from '../../../../contracts/generated/navigation2d';
import schema from '../../../../contracts/schemas/arm-teach-record-v1.schema.json';
import {READ_LIMITS} from '../navigation2d/evidence';
import {readBoundedPhysicsFile} from '../simulation3d/physics-evidence';
export type {ArmTeachRecordV1};
export type TeachRecordIdentity=ArmTeachRecordV1['identity'];
export type TeachInitial=ArmTeachRecordV1['initial'];
export interface TeachState extends TeachInitial {dq:number[];dqBasis:'derived'|'engine';heldPropIds:string[];collisionIds:string[]}
export interface TeachTick {tick:number;targets:{q:number[];gripperOpeningM:number;mockGripperAction?:'grip'|'release'|null};placements:{propId:string;xyzStationM:number[]|null}[];command:{actionId:string;kind:string}|null;state:TeachState}
export function teachState(o:ArmTaskObservation,previous:readonly number[],opening:number):TeachState{
 return {q:[...o.q],dq:o.dq??o.q.map((v,i)=>(v-previous[i]!)*1000/TICK_MS),dqBasis:o.dqBasis??'derived',gripperOpeningM:o.gripperOpeningM??opening,heldPropIds:[...o.heldPropIds],collisionIds:[...o.collisionIds],props:structuredClone(o.props)};
}
const validate=new Ajv().compile<ArmTeachRecordV1>(schema),sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const canonical=(s:TeachState)=>canonicalBytes(s as unknown as JsonValue);
export function stateDigestOf(states:Iterable<TeachState>){const h=createHash('sha256');for(const s of states)h.update(canonical(s));return h.digest('hex');}
const validTick=new Ajv().compile<TeachTick>(schema.definitions.TeachTick);
const MANIFEST='manifest.json';
export async function openTeachRecord(directory:string,identity:TeachRecordIdentity,initial:TeachInitial,options:{maxBytes:number;chunkTicks:number}){
 const {maxBytes,chunkTicks}=options;
 if(!Number.isSafeInteger(maxBytes)||maxBytes<2048||maxBytes>16*1024*1024||!Number.isInteger(chunkTicks)||chunkTicks<1||chunkTicks>1000)throw Error('TRACE_READ_LIMIT');
 await mkdir(directory,{recursive:true,mode:0o700});if((await readdir(directory)).length)throw Error('TRACE_DIRECTORY_IN_USE');
 const chunks:ArmTeachRecordV1['chunks']=[],hash=createHash('sha256');let buffer:TeachTick[]=[],used=0,sealed=0,closed:ArmTeachRecordV1|undefined;
 const flush=async()=>{
  if(!buffer.length)return;
  const bytes=gzipSync(buffer.map(t=>JSON.stringify(t)+'\n').join('')),path='ticks-'+String(chunks.length+1).padStart(6,'0')+'.ndjson.gz';
  if(used+bytes.length+2048+(chunks.length+1)*220>maxBytes||chunks.length>=READ_LIMITS.chunksPerStream)throw Error('TRACE_QUOTA_EXCEEDED');
  await writeFile(join(directory,path),bytes,{flag:'wx',mode:0o600});chunks.push({path,sha256:sha(bytes),bytes:bytes.length,firstTick:buffer[0]!.tick,lastTick:buffer.at(-1)!.tick});
  for(const t of buffer)hash.update(canonical(t.state));sealed+=buffer.length;used+=bytes.length;buffer=[];
 };
 return {async append(t:TeachTick){if(closed||t.tick!==sealed+buffer.length+1)throw Error('TEACH_RECORD_GAP');buffer.push(structuredClone(t));if(buffer.length>=chunkTicks)await flush();},
  async close(reason:string){if(closed)return closed;let terminalReason=reason;
   if(reason!=='TRACE_QUOTA_EXCEEDED'){try{await flush();}catch(e){if((e as Error).message!=='TRACE_QUOTA_EXCEEDED')throw e;terminalReason='TRACE_QUOTA_EXCEEDED';}}
   const m:ArmTeachRecordV1={schemaVersion:1,documentType:'arm-teach-record',accepted:false,identity,initial,chunks,coverage:{firstTick:sealed?1:0,lastTick:sealed,complete:terminalReason!=='TRACE_QUOTA_EXCEEDED'},stateDigest:hash.copy().digest('hex'),terminalReason};
   if(!validate(m))throw Error('TEACH_RECORD_INVALID');const bytes=JSON.stringify(m);if(used+Buffer.byteLength(bytes)>maxBytes)throw Error('TRACE_QUOTA_EXCEEDED');
   await writeFile(join(directory,MANIFEST),bytes,{flag:'wx',mode:0o600});closed=m;return m;
  }};
}
async function bounded(dir:string,file:string,limit:number){try{return await readBoundedPhysicsFile(dir,file,limit);}catch(e){throw Error((e as NodeJS.ErrnoException).code==='ENOENT'?'TRACE_CHUNK_MISSING':'TRACE_READ_LIMIT');}}
export async function readTeachRecord(directory:string,o:{allowIncomplete?:boolean}={}){
 const raw=await bounded(directory,MANIFEST,READ_LIMITS.manifestBytes),m:unknown=JSON.parse(raw.toString());if(!validate(m))throw Error('TEACH_RECORD_INVALID');
 if(!m.coverage.complete&&!o.allowIncomplete)throw Error('TEACH_RECORD_INCOMPLETE');
 const ticks:TeachTick[]=[];let inflated=0,used=raw.length;
 for(const [i,c] of m.chunks.entries()){
  if(c.firstTick!==ticks.length+1||c.path!=='ticks-'+String(i+1).padStart(6,'0')+'.ndjson.gz')throw Error('TEACH_RECORD_GAP');
  const b=await bounded(directory,c.path,READ_LIMITS.chunkBytes);used+=b.length;if(used>16*1024*1024)throw Error('TRACE_READ_LIMIT');
  if(b.length!==c.bytes||sha(b)!==c.sha256)throw Error('TRACE_CHUNK_HASH_MISMATCH');
  let text:string;try{text=gunzipSync(b,{maxOutputLength:Math.min(READ_LIMITS.chunkInflated,READ_LIMITS.totalInflated-inflated)}).toString();}catch{throw Error('TRACE_COMPRESSION_INVALID');}
  inflated+=Buffer.byteLength(text);if(!text.endsWith('\n'))throw Error('TEACH_RECORD_GAP');
  for(const l of text.slice(0,-1).split('\n')){if(l.length>READ_LIMITS.lineBytes||ticks.length>=60000)throw Error('TRACE_READ_LIMIT');let t:unknown;try{t=JSON.parse(l);}catch{throw Error('TEACH_RECORD_TICK_INVALID');}if(!validTick(t))throw Error('TEACH_RECORD_TICK_INVALID');
   if(t.tick!==ticks.length+1)throw Error('TEACH_RECORD_GAP');ticks.push(t);}
  if(ticks.length!==c.lastTick)throw Error('TEACH_RECORD_GAP');
 }
 if(m.coverage.firstTick!==(ticks.length?1:0)||m.coverage.lastTick!==ticks.length)throw Error('TEACH_RECORD_GAP');
 if(stateDigestOf(ticks.map(t=>t.state))!==m.stateDigest)throw Error('TEACH_RECORD_DIGEST_MISMATCH');return {manifest:m,manifestSha256:sha(raw),ticks};
}
