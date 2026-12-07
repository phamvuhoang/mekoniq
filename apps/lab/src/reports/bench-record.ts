import Ajv from 'ajv';
import profileSchema from '../shared/engineering-schemas/device-profile-v1.schema.json';
import componentSchema from '../shared/engineering-schemas/engineering-component.schema.json';
import {benchRecordSchema,type BenchRecordV1} from '../shared/bench';
import {hashJson,sha256Hex} from '../twin/hash';
import {safeArtifactPath} from './verification';

export type BenchFile={path:string;bytes:Uint8Array};
type Ref=BenchRecordV1['artifacts'][number];
type Measure=BenchRecordV1['measurements'][number];
export type BenchParts=ReadonlyMap<string,Uint8Array>;
const ajv=new Ajv();
const validate=ajv.compile<BenchRecordV1>(benchRecordSchema);
const validProfile=ajv.addSchema(componentSchema,'engineering-component.schema.json').compile(profileSchema);
const decoder=new TextDecoder('utf-8',{fatal:true});
const parse=(bytes:Uint8Array):unknown=>JSON.parse(decoder.decode(bytes));
export const obj=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
export const rows=(v:unknown):Record<string,unknown>[]=>Array.isArray(v)?v.map(obj):[];
export const optionalJson=(parts:BenchParts,path:string):unknown=>parts.has(path)?parse(parts.get(path)!):null;
const invalid=(code:string,detail:string)=>({ok:false as const,code,detail});
export const FILE_LIMIT=512*1024*1024;
const refValid=(v:unknown):v is Ref=>{const x=obj(v);return typeof x.path==='string'&&safeArtifactPath(x.path)&&typeof x.sha256==='string'&&/^[0-9a-f]{64}$/.test(x.sha256)&&Number.isSafeInteger(x.bytes)&&Number(x.bytes)>=0;};
const manifest=(v:unknown):Ref[]=>{
 const m=obj(v);
 if(m.hashAlgorithm!=='sha256'||!Array.isArray(m.files)||!m.files.every(refValid)||new Set(m.files.map(f=>f.path)).size!==m.files.length)throw Error('manifest');
 return m.files;
};
const equalRef=(a:Ref|undefined,b:Ref)=>a?.bytes===b.bytes&&a.sha256===b.sha256;

// Same source requirements as the R5 profile reader, applied to the profile inside this record.
function documentedProfile(profile:Record<string,unknown>){
 const docs=rows(profile.documents),has=(kind:string)=>docs.some(d=>d.kind===kind);
 if(!obj(profile.variant).orderCode||!has('manual')||!has('datasheet'))return false;
 const io=rows(profile.ioPoints),interfaces=rows(profile.interfaces);
 if((interfaces.some(i=>i.profile==='cia402')||io.some(i=>obj(i.busExposure).kind==='cyclic'))&&!has('description_file'))return false;
 if((io.some(i=>i.safety)||obj(obj(profile.drive).stop).torqueOff)&&!has('safety_manual'))return false;
 function sourced(v:unknown):boolean{
  if(!v||typeof v!=='object')return true;
  const o=obj(v);
  if('documentId' in o&&'contentSha256' in o&&'locator' in o)return o.kind==='manufacturer'&&docs.some(d=>d.id===o.documentId&&d.digest===o.contentSha256);
  return Object.values(v).every(sourced);
 }
 return [profile.connectors,io,interfaces,profile.drive].every(sourced);
}
const compareRefs:Record<string,string>={KCL01:'dataset.json',KCL02:'tracking-lag.json',KCL03:'residuals.json',KCL04:'revision.json',KCL05:'reaction-distance.json'};

export function benchView(record:BenchRecordV1,parts:BenchParts){
 const sim=record.host.testLevel==='protocol_double',identity=obj(optionalJson(parts,'identity/identity.json'));
 const sidecar=obj(optionalJson(parts,'acceptance.json'));
 const signed=sidecar.documentType==='review-acceptance'&&sidecar.record==='bench-record.json'&&sidecar.recordSha256===sha256Hex(parts.get('bench-record.json')!)&&sidecar.candidateId===record.candidateId&&sidecar.sourceCommit===record.sourceCommit&&typeof sidecar.acceptedBy==='string'&&sidecar.acceptedBy.trim()!==''&&typeof sidecar.acceptedAt==='string'&&Number.isFinite(Date.parse(sidecar.acceptedAt))&&Array.isArray(sidecar.gates)&&sidecar.gates.includes('G-KID1');
 const kit=record.devices.map(d=>{
  const slave=rows(identity.slaves).find(s=>s.serial===d.serial&&s.vendorId===d.vendorId&&s.productCode===d.productCode);
  const profile=obj(optionalJson(parts,`kit/profiles/${d.profileId}.json`));
  const profileValid=profile.id===d.profileId&&validProfile(profile);
  const documented=profileValid&&documentedProfile(profile);
  const measured=!sim&&profileValid&&slave?.identityMatches===true&&record.gates['G-KID1']?.status==='tested'&&!record.closures.some(c=>c.result==='contradicted');
  const level=measured?(signed?'bench_verified':'bench_measured'):documented?'documented':'candidate';
  return {...d,level,match:typeof slave?.identityMatches==='boolean'?slave.identityMatches:null};
 });
 const acceptance=Object.entries(record.cases).sort(([a],[b])=>a.localeCompare(b,undefined,{numeric:true})).map(([id,c])=>({id,...c,measurements:record.measurements.filter(m=>m.caseId===id)}));
 const spec=[
  ['encoder','4096 count/rev','KMS04','countsPerRevConfirmed:'],['delays','1 + 1 substep','KMS01','trackingLagUpperBoundUnloadedMs:'],
  ['watchdog','5 tick','KCF07a','watchdogTrippedAtTick'],['torque','1.0','',''],['disable','6 N·m','','']
 ];
 const base=obj(optionalJson(parts,'compare/base-model.json')),axes=rows(base.axes);
 const nominalSource=typeof base.id==='string'?`${base.id} · ${String(base.digest??'')}`:'R4 · serve-drive-nominal-v1 · cf7b61f6';
 const nominal=(group:string,axis:Record<string,unknown>)=>{
  const numeric=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?String(v):'—';
  switch(group){
   case 'encoder':return numeric(obj(axis.encoder).countsPerRev)+' count/rev';
   case 'delays':return numeric(axis.commandDelaySubsteps)+' + '+numeric(axis.feedbackDelaySubsteps)+' substep';
   case 'watchdog':return numeric(axis.watchdogTicks)+' tick';
   case 'torque':return numeric(obj(axis.torque).scale);
   default:return String(axis.onDisable??'—')+' '+numeric(axis.brakeTorqueNm)+' N·m';
  }
 };
 const parameters=spec.map(([group,assumed,caseId,prefix])=>{
  const measured=record.measurements.filter(m=>m.caseId===caseId&&m.id.startsWith(prefix)&&record.cases[caseId]?.status==='tested');
  return {group,assumed:axes.length?axes.map(a=>String(a.axisId)+' · '+nominal(group,a)).join(' / '):assumed,caseId,measured:measured.length?measured:null,reason:measured.length?null:caseId?(record.cases[caseId]?.reason??'NOT_RECORDED'):group==='torque'?'LOAD_REQUIRED':'VEHICLE_REQUIRED'};
 });
 return {banner:record.host.testLevel,nominalSource,kit,acceptance,parameters,sensors:record.measurements.filter(m=>m.part==='sensors'),parts};
}
export type BenchView=ReturnType<typeof benchView>;
export type {Measure};
export type BenchImport={ok:true;record:BenchRecordV1;view:BenchView}|ReturnType<typeof invalid>;
export async function importBenchRecord(files:readonly BenchFile[]):Promise<BenchImport>{
 try{
  if(files.length>10000||files.reduce((n,f)=>n+f.bytes.byteLength,0)>FILE_LIMIT)return invalid('BENCH_RECORD_INVALID','SIZE_LIMIT');
  const parts=new Map<string,Uint8Array>();
  for(const {path,bytes} of files){if(!safeArtifactPath(path)||parts.has(path))return invalid('BENCH_RECORD_INVALID',path);parts.set(path,bytes);}
  for(const path of ['bench-record.json','manifest.json'])if(!parts.has(path))return invalid('BENCH_RECORD_MISSING',path);
  const record=parse(parts.get('bench-record.json')!),version=obj(record).schemaVersion;
  if(typeof version==='number'&&version!==1)return invalid('BENCH_SCHEMA_UNSUPPORTED',String(version));
  const refs=manifest(parse(parts.get('manifest.json')!)),listed=new Map(refs.map(r=>[r.path,r]));
  if(!listed.has('bench-record.json')||listed.has('manifest.json'))return invalid('BENCH_RECORD_INVALID','manifest.json');
  for(const f of refs){
   const b=parts.get(f.path);if(!b)return invalid('BENCH_FILE_MISSING',f.path);
   if(b.length!==f.bytes||sha256Hex(b)!==f.sha256)return invalid('BENCH_FILE_HASH_MISMATCH',f.path);
  }
  const externalSidecar=parts.has('acceptance.json')&&!listed.has('acceptance.json');
  if(parts.size!==refs.length+1+Number(externalSidecar))return invalid('BENCH_RECORD_INVALID','UNLISTED_FILE');
  if(externalSidecar){
   const sidecar=obj(optionalJson(parts,'acceptance.json'));
   if(sidecar.documentType!=='review-acceptance'||sidecar.record!=='bench-record.json'||sidecar.recordSha256!==listed.get('bench-record.json')?.sha256)return invalid('BENCH_RECORD_INVALID','acceptance.json');
  }
  if(!validate(record))return invalid('BENCH_RECORD_INVALID',validate.errors?.[0]?.instancePath||'bench-record.json');
  if(record.artifacts.length!==refs.length-1||new Set(record.artifacts.map(f=>f.path)).size!==record.artifacts.length||record.artifacts.some(f=>f.path==='bench-record.json'||!equalRef(listed.get(f.path),f)))return invalid('BENCH_RECORD_INVALID','artifacts');
  const kit=obj(optionalJson(parts,'kit/bench-kit.json')),policy=obj(optionalJson(parts,'kit/policy.json'));
  for(const [doc,digest] of [[kit,record.kit.digest],[policy,record.policyDigest]] as const){
   const {digest:own,...rest}=doc;if(own!==digest||hashJson(rest)!==digest)return invalid('BENCH_RECORD_INVALID','KIT_OR_POLICY_DIGEST');
  }
  const sim=record.host.testLevel==='protocol_double';
  if(parts.has('sensors/characterisation.json')&&(sim||record.cases.KSN07?.status!=='tested'))return invalid('BENCH_RECORD_INVALID','sensors/characterisation.json');
  if(parts.has('compare/drive-model.measured.json')&&(sim||record.cases.KCL04?.status!=='tested'))return invalid('BENCH_RECORD_INVALID','compare/drive-model.measured.json');
  if(obj(kit.bus).backend!==record.worker.busBackend||(record.worker.busBackend==='sim')!==sim||sim&&Object.entries(record.gates).some(([id,g])=>!['G-KSW1','G-KREG1'].includes(id)&&g.status!=='blocked_external'))return invalid('BENCH_RECORD_INVALID','testLevel');
  if(!sim&&(!record.host.nicDriver||!record.host.nicMacSha256||!record.host.pysoem||!record.worker.lockSha256))return invalid('BENCH_RECORD_INVALID','hardware identity');
  for(const [part,ref] of Object.entries(record.parts)){
   if(!ref){if(refs.some(f=>f.path.startsWith(part+'/')))return invalid('BENCH_RECORD_INVALID',part);continue;}
   if(ref.kitDigest!==record.kit.digest)return invalid('BENCH_RECORD_INVALID',part);
   const path=part+'/manifest.json';
   if(listed.get(path)?.sha256!==ref.manifestSha256)return invalid('BENCH_RECORD_INVALID',path);
   const nested=manifest(optionalJson(parts,path));
   const actual=refs.filter(f=>f.path.startsWith(part+'/')&&f.path!==path);
   if(nested.length!==actual.length||nested.some(f=>!equalRef(listed.get(part+'/'+f.path),f)))return invalid('BENCH_RECORD_INVALID',path);
  }
  for(const [id,c] of Object.entries(record.cases)){
   if(c.artifacts.some(path=>!listed.has(path)||!(path.split('/').slice(1,3).join('/')==='cases/'+id||c.session==='compare'&&path==='compare/'+compareRefs[id])))return invalid('BENCH_RECORD_INVALID',id);
  }
  return {ok:true,record,view:benchView(record,parts)};
 }catch(e){return invalid('BENCH_RECORD_INVALID',e instanceof Error?e.message:'JSON');}
}
