// The bench record (K05; contracts §2.3, §2.5, §7): parts written at the end of each session, assembled into one record, read back fail-closed.
// Everything the record says that can be recomputed is recomputed by one function (`derive`) at assembly and again at readback: case verdicts (verdictOf on the
// reloaded traces), gates (gateStatus), measurements, closures, kit, policy, parts, devices, host and worker labels. Only what cannot be recomputed is taken
// as stored: the session's host identity and scan (bound by the part manifests), each part's provenance (P6: checked across the parts and against sourceCommit),
// candidateId, sourceCommit. The directory is read as hostile: readback ends in
// issues, never a throw, and opens only regular files strictly inside it (evidence.ts readers; part, kit and case directories are lstat-checked, never followed).
import {existsSync,readFileSync} from 'node:fs';
import {cp,lstat,mkdir,readdir,readFile,rename,rm} from 'node:fs/promises';
import {arch,cpus,hostname,platform,release,version} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {importCalibrationLog} from '../../lab-runtime/src/engineering/calibration-import';
import {electricalDigest,validateElectricalDesign,type ElectricalDesignV1} from '../../lab-runtime/src/engineering/electrical/contracts';
import {compileDesignFile} from '../../lab-runtime/src/engineering/electrical/offline';
import {READ_LIMITS,writeDurable} from '../../lab-runtime/src/v2/navigation2d/evidence';
import {hashJson} from '../../lab-runtime/src/v2/hash';
import {GATES_BENCH,HARDWARE_GATES_BENCH,gateStatus} from '../../../scripts/bench-qualification.mjs';
import {BENCH_CASES,benchCase,verdictOf,type BenchCase,type CaseTrace,type CaseVerdict} from './cases/index';
import {exportCalibration} from './calibration-export';
import {closuresFor} from './closures';
import {sessionAllowsTorque,validateBenchKit,validateBenchPolicy,validateBenchRecord,validateBenchSession,type BenchKitV1,type BenchPolicy,type BenchRecordV1,type BenchSessionV1,
 type HostIdentity,type PartProvenance,type WorkerIdentity} from './contracts';
export type {PartProvenance} from './contracts';
import {checkManifest,fileRefs,listFiles,readJsonFile,readManifest,readRegular,readTrace,sha256,writeManifest,writeTrace,type FileRef,type Issue} from './evidence';
export type {Issue} from './evidence';

export type PartKind='identity'|'conformance'|'measure'|'sensors';
const PARTS=['identity','conformance','measure','sensors','compare'] as const,TORQUE=['conformance','measure'];
/** A case in several parts (a measurement session re-runs the first-motion cases): the worst occurrence is the record's status. */
const RANK:Record<CaseVerdict['status'],number>={failed:3,not_run:2,unsupported_by_device:1,tested:0};
const refused=(code:string,detail:string)=>Object.assign(new Error(`${code}: ${detail}`),{code});
const json=(x:unknown)=>JSON.stringify(x,null,1);
const same=(a:unknown,b:unknown)=>hashJson(a??null)===hashJson(b??null);
const codeOf=(e:unknown)=>(e as {code?:string}).code;
const isDir=async(p:string)=>(await lstat(p).catch(()=>null))?.isDirectory()===true;   // a symlink to a directory is not one
/** Spec B1 §5.4: what every bench record differs in from the virtual drive, so nobody compares the wrong things. Fixed; readback compares it. */
export const BENCH_DEVIATIONS:BenchRecordV1['deviations']=[
 {id:'clock',text:'Timeouts run on the host monotonic clock, not on simulated time; every tick records its real time and its lateness against the 20 ms grid.'},
 {id:'no_truth',text:'There is no actual* ground truth from an engine: the drive feedback is the only data.'},
 {id:'velocity',text:'Velocity is the drive\'s own estimate (606Ch), not the virtual drive\'s windowed difference; the position is recorded as well.'},
 {id:'command_seq',text:'commandSeq is the last seq the worker wrote to the bus; a real drive does not know seq.'},
 {id:'stop_and_disable',text:'The quick-stop ramp and coasting or braking on disable are set by the drive\'s parameters, not by the model\'s quickStopSubsteps or onDisable.'}];

/** What every part keeps of its session (`<part>/<part>.json`): host and worker identity (node:os and the worker's describe), what `scan` read on every slave
 * (vendorId, productCode, revision, serial, name, axisId, default PDO maps, requested objects), and the R5 checklist rows of the kit for closuresFor. */
export type SessionExtra={host:Omit<HostIdentity,'testLevel'>;worker:Omit<WorkerIdentity,'busBackend'>;checks:{ruleId:string;path:string;detail:string}[];
 slaves:{position:number;axisId:string;vendorId:string;productCode:string;revision:number|string;serial:string;name:string;rxPdo:string[]|null;txPdo:string[]|null;objects:Record<string,number>;
  strings?:Record<string,string>;readErrors?:Record<string,string>}[];
 /** P7, identity part: axisId -> drive device id of the kit's electrical design (cli-flow electricalDeviceIds); absent when the kit names none. */
 deviceIds?:Record<string,string>;
 /** P7 (review cbc3b36b r5.json), identity part: the design `checks` were compiled from (its ref, digest-checked against the catalog file) and the bundle digest. */
 electrical?:{design:{id:string;revision:number;digest:string};bundleDigest:string}};
const str=(x:unknown):x is string=>typeof x==='string';
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
/** The shape derive relies on; anything else in a stored `<part>.json` is RECORD_SCHEMA_INVALID. */
const extraOk=(x:unknown):x is SessionExtra=>obj(x)&&obj(x.host)&&obj(x.worker)&&Array.isArray(x.checks)&&x.checks.every(c=>obj(c)&&str(c.ruleId)&&str(c.path)&&str(c.detail))
 &&Array.isArray(x.slaves)&&x.slaves.every(v=>obj(v)&&str(v.serial)&&str(v.axisId)&&str(v.vendorId)&&str(v.productCode)&&(str(v.revision)||typeof v.revision==='number')
  &&(v.strings===undefined||obj(v.strings)&&Object.values(v.strings).every(str)))&&(x.deviceIds===undefined||obj(x.deviceIds)&&Object.values(x.deviceIds).every(str))
  &&(x.electrical===undefined||obj(x.electrical)&&obj(x.electrical.design)&&str(x.electrical.design.id)&&typeof x.electrical.design.revision==='number'&&str(x.electrical.design.digest)&&str(x.electrical.bundleDigest));
export function sessionExtra(describe:Record<string,unknown>,scan:Record<string,unknown>,checks:SessionExtra['checks']=[]):SessionExtra{
 const s=(x:unknown)=>typeof x==='string'&&x?x:null;   // nicDriver, nicMacSha256, pysoem: null on the simulated bus; lockDigest null until a lock file exists
 return {host:{os:platform(),kernel:`${release()} ${version()}`.slice(0,200),cpu:cpus()[0]?.model||'unknown',nicDriver:s(describe.nicDriver),nicMacSha256:s(describe.nicMacSha256),
  python:String(describe.python),pysoem:s(describe.pysoem),node:process.version},worker:{protocol:'mekoniq-bench/1',version:String(describe.version),lockSha256:s(describe.lockDigest)},
  checks,slaves:scan.slaves as SessionExtra['slaves']};
}
/** P6: the provenance a part keeps, taken when it is written: the source state the caller read (path-based commit, porcelain status), a digest of this machine
 * (hostname, platform, arch, cpu; the hostname itself is not stored) and every worker that ran, as its own describe said. */
export function partProvenance(src:{sourceCommit:string|null;sourceDirty:boolean},describes:Record<string,unknown>[]):PartProvenance{
 const s=(x:unknown)=>typeof x==='string'&&x?x:null;
 return {sourceCommit:src.sourceCommit as string,sourceDirty:src.sourceDirty,machineSha256:sha256(json([hostname(),platform(),arch(),cpus()[0]?.model??''])),writtenAt:new Date().toISOString(),
  workers:describes.map(d=>({role:d.role as 'bus',protocol:d.protocol as 'mekoniq-bench/1',version:String(d.version),backend:d.backend as 'sim',python:String(d.python),pysoem:s(d.pysoem),
   lockSha256:s(d.lockDigest),kitSha256:d.kitSha256 as string}))};
}
const HEX64=/^[0-9a-f]{64}$/,nstr=(x:unknown)=>str(x)&&x.length>0&&x.length<=200;
export const provenanceOk=(p:unknown):p is PartProvenance=>obj(p)&&str(p.sourceCommit)&&/^[0-9a-f]{7,64}$/.test(p.sourceCommit)&&typeof p.sourceDirty==='boolean'&&str(p.machineSha256)
 &&HEX64.test(p.machineSha256)&&nstr(p.writtenAt)&&Array.isArray(p.workers)&&p.workers.length<=4&&p.workers.every(w=>obj(w)&&(w.role==='bus'||w.role==='sensors')
 &&w.protocol==='mekoniq-bench/1'&&nstr(w.version)&&(w.backend==='sim'||w.backend==='soem')&&nstr(w.python)&&(w.pysoem===null||nstr(w.pysoem))
 &&(w.lockSha256===null||str(w.lockSha256)&&HEX64.test(w.lockSha256))&&str(w.kitSha256)&&HEX64.test(w.kitSha256));
/** P15: sensor-only parts have no EtherCAT observations. Earlier sensor parts ran both roles. */
const ROLES:Record<PartKind,string>={identity:'bus',conformance:'bus',measure:'bus',sensors:'sensors'};
/** What a part written before P6 still proves, for readback notes. */
const LEGACY_NOTE=(kind:string)=>`${kind}: written before P6, no provenance; still verified: its manifest, the kit and policy digests, the serials, its verdicts recomputed from its traces, `
 +`the host and worker it stored; not verifiable: the source commit and tree state it ran on, the machine, the worker that ran (version, lock, kit bytes, role)`;

/** One session's directory: session.json, bench-kit.json, policy.json, `<kind>.json` (extra), cases/<id>/{case.json, ticks-*, cycles-*}, then its own manifest.json.
 * P9: written as the session runs. `openBenchPart` writes the session files and the extra; `add` writes one case when it ends (beside, as cases/.<id>.partial,
 * read back, then renamed into place) and returns it without its trace, so the caller holds no trace; `close` writes the manifest. A part without its manifest is an interrupted session: the cases in it finished and read back, the one running had written nothing.
 * Each stored trace must give the verdict the session saw (an impure evaluate is caught here). Case ids resolve against `cases`, the production registry unless a
 * test passes its own list; a part written with stand-ins is for that test only (readback and assembly know the production registry alone). */
export async function openBenchPart(dir:string,kind:PartKind,data:{session:BenchSessionV1;kit:BenchKitV1;policy:BenchPolicy;extra?:Record<string,unknown>},cases:readonly BenchCase[]=BENCH_CASES){
 await mkdir(dir,{recursive:true,mode:0o700});
 if((await readdir(dir)).length)throw refused('PART_DIRECTORY_NOT_EMPTY',dir);
 await writeDurable(dir,'session.json',json(data.session));await writeDurable(dir,'bench-kit.json',json(data.kit));await writeDurable(dir,'policy.json',json(data.policy));
 if(data.extra)await writeDurable(dir,`${kind}.json`,json(data.extra));
 await mkdir(join(dir,'cases'));
 return partWriter(dir,kind,data,cases,new Set());
}
/** --from (P9, review fdfc4f74): the stored part is continued where it is, so every kill leaves a part that --from continues. The manifest goes first (from here on
 * it is an interrupted part), then the calibration dataset, every case not in `keep` (renamed aside, then removed: a kill never leaves half a case under its id)
 * and every leftover `.`-entry of an earlier kill; `<kind>.json` is rewritten with this session's extra. session.json, bench-kit.json and policy.json stay as they
 * are (the caller checked them equal). Only for a part the caller has checked (storedPart, provenance, session, serials). */
export async function reopenBenchPart(dir:string,kind:PartKind,data:{kit:BenchKitV1;policy:BenchPolicy;extra:Record<string,unknown>},keep:readonly string[],cases:readonly BenchCase[]=BENCH_CASES){
 await rm(join(dir,'manifest.json'),{force:true});await rm(join(dir,'calibration'),{recursive:true,force:true});
 const cd=join(dir,'cases');await mkdir(cd,{recursive:true});
 for(const id of await readdir(cd)){
  if(keep.includes(id))continue;
  const aside=id.startsWith('.')?id:`.${id}.dropped`;
  if(aside!==id)await rename(join(cd,id),join(cd,aside));
  await rm(join(cd,aside),{recursive:true,force:true});
 }
 await writeDurable(dir,`${kind}.json`,json(data.extra));
 return partWriter(dir,kind,data,cases,new Set(keep));
}
function partWriter(dir:string,kind:PartKind,data:{kit:BenchKitV1;policy:BenchPolicy},cases:readonly BenchCase[],done:Set<string>){
 const claim=(id:string)=>{if(done.has(id))throw refused('CASE_DUPLICATE',`${kind} ${id}`);done.add(id);};
 return {
  async add(r:{caseId:string;trace:CaseTrace;verdict:CaseVerdict}):Promise<{caseId:string;verdict:CaseVerdict}>{
   const c=cases.find(x=>x.id===r.caseId);
   if(!c)throw refused('CASE_UNKNOWN',r.caseId);
   claim(r.caseId);
   const tmp=join(dir,'cases',`.${r.caseId}.partial`);
   try{
    await rm(tmp,{recursive:true,force:true});await mkdir(tmp);await writeTrace(tmp,r.trace);
    if(!same(verdictOf(c,await readTrace(tmp),data.kit,data.policy),r.verdict))throw refused('VERDICT_NOT_REPRODUCED',r.caseId);
    await rename(tmp,join(dir,'cases',r.caseId));
   }catch(e){await rm(tmp,{recursive:true,force:true});throw e;}
   return {caseId:r.caseId,verdict:r.verdict};
  },
  close:()=>writeManifest(dir)};
}
export async function writeBenchPart(dir:string,kind:PartKind,data:{session:BenchSessionV1;kit:BenchKitV1;policy:BenchPolicy;
 results:{caseId:string;trace:CaseTrace;verdict:CaseVerdict}[];extra?:Record<string,unknown>},cases:readonly BenchCase[]=BENCH_CASES):Promise<void>{
 const p=await openBenchPart(dir,kind,data,cases);
 for(const r of data.results)await p.add(r);
 await p.close();
}

const SOURCE=resolve(dirname(fileURLToPath(import.meta.url)),'../../..'),msg=(e:unknown)=>e instanceof Error?e.message:String(e);
export const ELECTRICAL_CATALOG=join(SOURCE,'robotics/catalog/electrical');
/** P7: the kit's electrical design (catalog/electrical/<id>.json, valid, of the kit's revision and digest) as axisId -> drive device id; null when the kit names none.
 * Refused before any worker: ELECTRICAL_DESIGN_NOT_FOUND, ELECTRICAL_DESIGN_MISMATCH. */
export function electricalDeviceIds(kit:BenchKitV1,dir=ELECTRICAL_CATALOG):Record<string,string>|null{
 const ref=kit.electricalDesign;
 if(!ref)return null;
 const f=join(dir,`${ref.id}.json`);
 if(!/^[A-Za-z0-9_.-]+$/.test(ref.id)||!existsSync(f))throw refused('ELECTRICAL_DESIGN_NOT_FOUND',`the kit's electrical design ${ref.id} is not in ${dir}`);
 let d:ElectricalDesignV1;try{d=JSON.parse(readFileSync(f,'utf8')) as ElectricalDesignV1;}catch(e){throw refused('ELECTRICAL_DESIGN_MISMATCH',`${f}: ${msg(e)}`);}
 const v=validateElectricalDesign(d);
 if(!v.ok||d.id!==ref.id||d.revision!==ref.revision||d.digest!==ref.digest||electricalDigest(d)!==ref.digest)
  throw refused('ELECTRICAL_DESIGN_MISMATCH',`${f} is not ${ref.id} r${ref.revision} ${ref.digest}${v.ok?'':` (${v.problems.map(p=>`${p.code} ${p.path}`).join('; ')})`}`);
 return Object.fromEntries(d.axes.map(a=>[a.axisId,a.driveDeviceId]));
}
/** P7 (review cbc3b36b r5.json): the R5 checklist rows still `unverified` in the kit's design, compiled from the file electricalDeviceIds checked; null without a design.
 * A compile that does not give that design's bundle refuses ELECTRICAL_DESIGN_MISMATCH. */
export async function electricalChecklist(kit:BenchKitV1,dir=ELECTRICAL_CATALOG):Promise<{checks:{ruleId:string;path:string;detail:string}[];electrical:NonNullable<SessionExtra['electrical']>}|null>{
 const ref=kit.electricalDesign;
 if(!ref)return null;
 const r=await compileDesignFile({design:join(dir,`${ref.id}.json`),catalogRoot:join(SOURCE,'robotics/catalog'),root:SOURCE});
 const got=r.bundle?.inputs.design;
 if(!r.bundle||got?.id!==ref.id||got.revision!==ref.revision||got.digest!==ref.digest)
  throw refused('ELECTRICAL_DESIGN_MISMATCH',`${ref.id} did not compile to its bundle${r.problems.length?` (${r.problems.map(p=>`${p.code} ${p.path}`).join('; ')})`:''}`);
 return {checks:r.bundle.checks.filter(c=>c.level==='unverified').map(c=>({ruleId:c.ruleId,path:c.path,detail:c.detail})),
  electrical:{design:{id:ref.id,revision:ref.revision,digest:ref.digest},bundleDigest:r.bundle.digest}};
}
/** The bus worker version the checklist rows came with (P7, 10a3b310): an identity part on a design written by an older worker is from before the rows. */
export const CHECKLIST_SINCE_WORKER='1.7.0';
/** a < b for x.y.z versions; anything else is not older (so never taken for old data). */
const olderThan=(a:string,b:string)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);if(x.length!==3||x.some(n=>!Number.isInteger(n)))return false;
 for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]!<y[i]!;return false;};
type Derived=Pick<BenchRecordV1,'host'|'worker'|'kit'|'parts'|'policyDigest'|'conditions'|'devices'|'deviations'|'cases'|'gates'|'closures'|'measurements'|'externalGates'>;
/** The recomputable part of a record directory (kit/ plus the part directories present), and every way the parts disagree. */
async function derive(root:string,sourceCommit:string):Promise<{fields:Derived|null;issues:Issue[];notes:string[]}>{
 const issues:Issue[]=[],notes:string[]=[],add=(code:string,path:string)=>issues.push({code,path});
 /** Missing: null (the manifest reports it); unreadable, too large or not JSON: an issue and null. */
 const load=async(rel:string):Promise<unknown>=>{try{return await readJsonFile(join(root,rel));}catch(e){const c=codeOf(e);if(c!=='FILE_MISSING')add(c==='SIZE_MISMATCH'?c:'RECORD_SCHEMA_INVALID',rel);return null;}};
 const kitDir=await isDir(join(root,'kit'));
 const k=validateBenchKit(kitDir?await load('kit/bench-kit.json'):null),p=validateBenchPolicy(kitDir?await load('kit/policy.json'):null);
 if(!k.ok)add('KIT_DIGEST_MISMATCH','kit/bench-kit.json');
 if(!p.ok)add('POLICY_DIGEST_MISMATCH','kit/policy.json');
 if(!k.ok||!p.ok)return {fields:null,issues,notes};
 const {kit}=k,{policy}=p,parts={} as BenchRecordV1['parts'],cases:BenchRecordV1['cases']={},verdicts=new Map<string,CaseVerdict>(),measurements:BenchRecordV1['measurements']=[];
 const loads:Partial<Record<string,BenchSessionV1['declarations']['shaftLoad']>>={};let identity:SessionExtra|null=null,first:{kind:string;p:PartProvenance;host:SessionExtra['host']}|null=null;
 let legacy=false,identityBus:string|undefined;   // an identity part written before P6/P7: its devices are derived as then (axis id, firmware null), so readback reports only what is missing
 let calibration:ReturnType<typeof exportCalibration>|null=null;
 const roleRef=new Map<string,PartProvenance['workers'][number]>();   // per role: the worker of the first part that ran one (each role has its own version)
 for(const kind of PARTS){
  const d=join(root,kind);parts[kind]=null;
  if(!await isDir(d))continue;   // absent, or a link the walk reports as FILE_UNEXPECTED: never followed
  let manifestSha='0'.repeat(64),files:FileRef[]=[];
  try{
   files=await readManifest(d);manifestSha=sha256(await readRegular(join(d,'manifest.json'),READ_LIMITS.manifestBytes));
   for(const i of await checkManifest(d,files))add('PART_MANIFEST_MISMATCH',`${kind}/${i.path}`);
  }catch(e){const c=codeOf(e);add(c==='FILE_MISSING'?'PART_MANIFEST_MISMATCH':c==='SIZE_MISMATCH'?c:'RECORD_SCHEMA_INVALID',`${kind}/manifest.json`);}
  if(kind==='compare'){
   // The import is offline. Its input is exactly the measure export reproduced below. It supplies no worker identity or case verdicts.
   parts.compare={manifestSha256:manifestSha,kitDigest:kit.digest};
   if(!calibration)add('COMPARE_MEASURE_REQUIRED','/parts/compare');
   else{
    const csv=new Map(calibration.files.map(f=>[f.name,f.csv]));
    const expected=await importCalibrationLog(calibration.sidecar,async name=>csv.get(name)!);
    if(!expected.ok||!same(await load('compare/dataset.json'),expected.dataset))add('CALIBRATION_DATASET_MISMATCH','compare/dataset.json');
   }
   for(const f of files)if(f.path!=='dataset.json')add('COMPARE_ARTIFACT_UNSUPPORTED',`compare/${f.path}`);   // K10 owns the model and residual evaluators
   continue;
  }
  const pk=await load(`${kind}/bench-kit.json`) as {digest?:unknown}|null,pp=await load(`${kind}/policy.json`) as {digest?:unknown}|null;
  if(pk?.digest!==kit.digest||!same(pk,kit))add('KIT_DIGEST_MISMATCH',`/parts/${kind}`);
  if(pp?.digest!==policy.digest)add('POLICY_DIGEST_MISMATCH',`/parts/${kind}`);
  const s=validateBenchSession(await load(`${kind}/session.json`));
  if(!s.ok||TORQUE.includes(kind)&&sessionAllowsTorque(s.session,kit).length)add('SESSION_DECLARATION_MISSING',`${kind}/session.json`);
  else loads[kind]=s.session.declarations.shaftLoad;
  const raw=await load(`${kind}/${kind}.json`),extra=extraOk(raw)?raw:null,serials=(x:SessionExtra|null)=>x?x.slaves.map(v=>v.serial).sort().join('\n'):null;
  if(raw!==null&&!extra)add('RECORD_SCHEMA_INVALID',`${kind}/${kind}.json`);
  if(kind==='identity')identity=extra;
  // P6: the same rule at assembly and readback; the first part with provenance is the reference for the others
  const prov=extra?(raw as {provenance?:unknown}).provenance:undefined;let provenance:PartProvenance|undefined;
  if(kind==='identity'){legacy=!!extra&&prov===undefined;identityBus=provenanceOk(prov)?prov.workers.find(w=>w.role==='bus')?.version:undefined;}
  const sensorOnly=kind==='sensors'&&provenanceOk(prov)&&prov.workers.length===1&&prov.workers[0]!.role==='sensors';
  if(extra&&prov===undefined){add('PART_PROVENANCE_MISSING',`/parts/${kind}`);notes.push(LEGACY_NOTE(kind));}
  else if(extra&&!provenanceOk(prov))add('PART_PROVENANCE_INCOMPLETE',`${kind}/${kind}.json`);
  else if(extra&&provenanceOk(prov)){
   provenance=prov;
   const primary=prov.workers[0],roles=prov.workers.map(w=>w.role).join(',');
   const legacySensors=kind==='sensors'&&roles==='bus,sensors'&&olderThan(prov.workers[1]!.version,'1.2.0');
   if(prov.sourceDirty)add('PART_SOURCE_DIRTY',`/parts/${kind}`);
   if(prov.sourceCommit!==sourceCommit||first&&first.p.sourceCommit!==prov.sourceCommit)add('PART_SOURCE_MISMATCH',`/parts/${kind}`);
   // A sensor-only part can observe this host and interpreter, but does not inspect an EtherCAT NIC or load pysoem.
   const expectedHost=first&&sensorOnly?{...first.host,nicDriver:null,nicMacSha256:null,pysoem:null}:first?.host;
   if(first&&(first.p.machineSha256!==prov.machineSha256||!same(expectedHost,extra.host)))add('PART_HOST_MISMATCH',`/parts/${kind}`);
   if(!primary||roles!==ROLES[kind as PartKind]&&!legacySensors||sensorOnly&&olderThan(primary.version,'1.2.0'))add('PART_WORKER_ROLE_MISMATCH',`/parts/${kind}`);
   else if(primary.version!==extra.worker.version||primary.lockSha256!==extra.worker.lockSha256||primary.python!==extra.host.python||primary.backend!==kit.bus.backend
    ||prov.workers.some(w=>w.kitSha256!==primary.kitSha256||w.backend!==primary.backend||roleRef.has(w.role)&&!same(roleRef.get(w.role),w))
    ||sensorOnly&&first&&(primary.kitSha256!==first.p.workers[0]?.kitSha256||primary.lockSha256!==first.p.workers[0]?.lockSha256||primary.pysoem!==null))
    add('PART_WORKER_MISMATCH',`/parts/${kind}`);
   for(const w of prov.workers)if(!roleRef.has(w.role))roleRef.set(w.role,w);
   first??={kind,p:prov,host:extra.host};
  }
  if(sensorOnly?extra!.slaves.length!==0:serials(extra)===null||serials(extra)!==serials(identity))add('SERIAL_SET_MISMATCH',`/parts/${kind}`);
  parts[kind]={manifestSha256:manifestSha,kitDigest:kit.digest,...provenance?{provenance}:{}};   // a part on another kit is KIT_DIGEST_MISMATCH above
  const ids=await isDir(join(d,'cases'))?(await readdir(join(d,'cases'))).sort():[];
  for(const id of ids){
   const cd=join(d,'cases',id);
   if(!await isDir(cd))continue;
   let v:CaseVerdict;
   try{const c=benchCase(id);if(!c)throw refused('CASE_UNKNOWN',id);
    const trace=await readTrace(cd);v=verdictOf(c,trace,kit,policy);
    if(kind==='measure'&&id==='KMS01'&&v.status==='tested'&&s.ok){
     const backend=obj(raw)&&obj(raw.describe)?raw.describe.backend:undefined;
     if(backend!=='sim'&&backend!=='soem')add('CALIBRATION_BACKEND_UNKNOWN','measure/measure.json');
     else try{
      calibration=exportCalibration({kit,policy,session:s.session,backend,results:[{caseId:id,trace}]},
       {sourceKind:backend==='sim'?'synthetic':'measured',configDigest:kit.digest});
     }catch(e){add(codeOf(e)??'CALIBRATION_DATASET_MISMATCH','measure/calibration');}
    }
   }
   catch(e){   // spec §7: not recomputable is failed
    const c=codeOf(e);if(c==='RECORD_SCHEMA_INVALID'||c==='SIZE_MISMATCH'||c==='CASE_UNKNOWN')add(c,`${kind}/cases/${id}`);   // an id outside the production registry never assembles or verifies
    v={status:'failed',reason:`VERDICT_NOT_REPRODUCIBLE ${e instanceof Error?e.message:String(e)}`.slice(0,500),measurements:[]};
   }
   // each occurrence recomputed from its own traces; the worst one (the first of equals) gives status, reason and session, the artifacts cover every occurrence
   const artifacts=(await listFiles(cd)).map(f=>`${kind}/cases/${id}/${f}`),had=cases[id];
   measurements.push(...v.measurements.map(m=>({...m,part:kind})));
   if(had&&RANK[had.status]>=RANK[v.status]){had.artifacts.push(...artifacts);continue;}
   verdicts.set(id,v);cases[id]={status:v.status,reason:v.reason,session:kind,artifacts:[...had?.artifacts??[],...artifacts]};
  }
  if(kind==='measure'){
   const stored=new Map(files.filter(f=>f.path.startsWith('calibration/')).map(f=>[f.path,f.sha256]));
   if(calibration)for(const {name,csv} of [...calibration.files,{name:'sidecar.json',csv:json(calibration.sidecar)}]){
    const path=`calibration/${name}`;
    if(stored.get(path)!==sha256(csv))add('CALIBRATION_DATASET_MISMATCH',`measure/${path}`);
    stored.delete(path);
   }
   for(const path of stored.keys())add('CALIBRATION_DATASET_MISMATCH',`measure/${path}`);
  }
 }
 if(!identity){add('SERIAL_SET_MISMATCH','identity/identity.json');return {fields:null,issues,notes};}
 // P7: checklist rows only from the kit's own design, recompiled here from the digest-pinned catalog file (review 0f936134): every row, in order, and the bundle
 // digest must be what the design compiles to, and the device ids its axes; rows without a design are refused. A part written before the rows: a note.
 // Which parts are from before the rows is read from the part's own provenance (review fdfc4f74): no provenance (before P6), or a bus worker older than
 // CHECKLIST_SINCE_WORKER (the rows came with bus worker 1.7.0, 10a3b310). A newer part without its rows is a mismatch, never old data.
 const el=identity.electrical,ref=kit.electricalDesign,bad=()=>add('ELECTRICAL_DESIGN_MISMATCH','identity/identity.json');
 const beforeRows=legacy||identityBus!==undefined&&olderThan(identityBus,CHECKLIST_SINCE_WORKER);
 if(ref&&el){
  const want=await electricalChecklist(kit).then(c=>({...c!,deviceIds:electricalDeviceIds(kit)}),()=>null);
  if(!want||!same(want.electrical,el)||!same(want.checks,identity.checks)||!legacy&&!same(want.deviceIds,identity.deviceIds))bad();
 }else if(el||identity.checks.length>0)bad();
 else if(ref&&!beforeRows)bad();
 else if(ref)notes.push(`identity: written before its checklist rows were recorded; the rows of ${ref.id} r${ref.revision} are not in closures (closures [])`);
 for(const g of HARDWARE_GATES_BENCH)for(const id of GATES_BENCH[g]!)cases[id]??={status:'not_run',reason:'NOT_RECORDED',session:null,artifacts:[]};
 const testLevel=kit.bus.backend==='sim'?'protocol_double' as const:'hardware' as const;   // derived from the sealed kit, never declared
 return {issues,notes,fields:{host:{...identity.host,testLevel},worker:{...identity.worker,busBackend:kit.bus.backend},kit:{id:kit.id,revision:kit.revision,digest:kit.digest},parts,
  policyDigest:policy.digest,conditions:{shaftLoad:loads.conformance??loads.measure??loads.identity??'bare',busMode:kit.bus.mode,cycleMs:kit.bus.cycleMs,sync:kit.bus.sync},
  // P7: the design's device id when the kit names a design (else the axis id), and the firmware string scan read (1 slave per axis on the bench)
  devices:identity.slaves.map(s=>({deviceId:legacy?s.axisId:identity!.deviceIds?.[s.axisId]??s.axisId,profileId:kit.axes.find(a=>a.axisId===s.axisId)?.profile.id??'',vendorId:s.vendorId,productCode:s.productCode,
   revision:String(s.revision),serial:s.serial,firmware:legacy?null:s.strings?.['100A:00']||null})),
  deviations:BENCH_DEVIATIONS,cases,gates:Object.fromEntries(HARDWARE_GATES_BENCH.map(g=>[g,{status:gateStatus(g,cases,{testLevel}),accepted:false as const}])),
  closures:closuresFor(identity.checks,verdicts,kit),measurements,
  externalGates:{'G-SAFE1':{status:'blocked_external',accepted:false}}}};
}

/** Copies the parts into `out` (which must not exist), refuses parts that do not belong together (the first issue's code is thrown), writes bench-record.json and
 * the record manifest. On any refusal `out` is removed. */
/** P16: a candidate id names a record and its directory: a plain name (letters, digits, . _ -, not starting with . _ -), at most 200 characters. */
export const CANDIDATE_ID=/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
export async function assembleBenchRecord(parts:Partial<Record<PartKind|'compare',string>>&{identity:string},out:string,o:{candidateId:string;sourceCommit:string}):Promise<BenchRecordV1>{
 if(!CANDIDATE_ID.test(o.candidateId))throw refused('CANDIDATE_ID_INVALID',JSON.stringify(o.candidateId).slice(0,220));
 if(existsSync(out))throw refused('OUTPUT_EXISTS',out);
 await mkdir(out,{recursive:true,mode:0o700});
 try{
  for(const kind of PARTS)if(parts[kind])await cp(parts[kind],join(out,kind),{recursive:true,errorOnExist:true,force:false});
  await mkdir(join(out,'kit'));
  for(const f of ['bench-kit.json','policy.json'])await writeDurable(join(out,'kit'),f,await readFile(join(out,'identity',f)));
  const {fields,issues}=await derive(out,o.sourceCommit);
  if(!fields||issues.length)throw refused(issues[0]?.code??'RECORD_SCHEMA_INVALID',issues[0]?.path??out);
  const record:BenchRecordV1={schemaVersion:1,documentType:'bench-record',accepted:false,hardwareValidated:false,controlAuthority:false,candidateId:o.candidateId,sourceCommit:o.sourceCommit,
   ...fields,artifacts:await fileRefs(out)};
  const v=validateBenchRecord(record);
  if(!v.ok)throw refused('RECORD_SCHEMA_INVALID',v.problems.map(x=>`${x.code} ${x.path}`).join('; '));
  await writeDurable(out,'bench-record.json',json(record));await writeManifest(out);
  return record;
 }catch(e){await rm(out,{recursive:true,force:true});throw e;}
}

const FIELD_CODES:[keyof Derived,string][]=[['kit','KIT_DIGEST_MISMATCH'],['policyDigest','POLICY_DIGEST_MISMATCH'],['parts','PART_MANIFEST_MISMATCH'],['devices','SERIAL_SET_MISMATCH'],
 ['gates','GATE_TABLE_MISMATCH'],['measurements','GATE_TABLE_MISMATCH'],['closures','GATE_TABLE_MISMATCH'],['deviations','GATE_TABLE_MISMATCH'],['externalGates','EXTERNAL_GATES_MISMATCH'],
 ['host','RECORD_SCHEMA_INVALID'],['worker','RECORD_SCHEMA_INVALID'],['conditions','RECORD_SCHEMA_INVALID']];
/** Readback: the manifest against the files, the record against its schema, then every recomputable field against `derive`. Nothing is trusted because it is stored.
 * It never throws about the directory's contents: anything unforeseen is RECORD_SCHEMA_INVALID at '/'. */
/** record-bench.mjs: assemble, then read the record back; any readback issue removes the output and refuses RECORD_READBACK_FAILED (the issues in the message). */
export async function recordBench(parts:Parameters<typeof assembleBenchRecord>[0],out:string,o:{candidateId:string;sourceCommit:string},verify=verifyBenchRecord):Promise<BenchRecordV1>{
 const record=await assembleBenchRecord(parts,out,o),v=await verify(out);
 if(v.ok)return record;
 await rm(out,{recursive:true,force:true});
 throw refused('RECORD_READBACK_FAILED',`${v.issues.map(i=>`${i.code} ${i.path}`).join('; ')}; the output was removed`);
}
export async function verifyBenchRecord(dir:string):Promise<{ok:boolean;issues:Issue[];notes?:string[]}>{
 try{return await verify(dir);}catch{return {ok:false,issues:[{code:'RECORD_SCHEMA_INVALID',path:'/'}]};}
}
async function verify(dir:string):Promise<{ok:boolean;issues:Issue[];notes?:string[]}>{
 let files:FileRef[];
 try{files=await readManifest(dir);}
 catch(e){const c=codeOf(e);return {ok:false,issues:[{code:c==='FILE_MISSING'||c==='SIZE_MISMATCH'?c:'RECORD_SCHEMA_INVALID',path:'manifest.json'}]};}
 const issues=await checkManifest(dir,files),v=validateBenchRecord(await readJsonFile(join(dir,'bench-record.json')).catch(()=>null));
 if(!v.ok)return {ok:false,issues:[...issues,...v.problems.map(p=>({code:p.path.startsWith('/externalGates')?'EXTERNAL_GATES_MISMATCH':'RECORD_SCHEMA_INVALID',path:p.path}))]};
 const r=v.record,{fields,issues:more,notes}=await derive(dir,r.sourceCommit);
 issues.push(...more);
 if(fields){
  for(const id of new Set([...Object.keys(r.cases),...Object.keys(fields.cases)]))if(!same(r.cases[id],fields.cases[id]))issues.push({code:'VERDICT_NOT_REPRODUCED',path:`/cases/${id}`});
  for(const [k,code] of FIELD_CODES)if(!same(r[k],fields[k]))issues.push({code,path:`/${k}`});
 }
 if(!same(r.artifacts,files.filter(f=>f.path!=='bench-record.json')))issues.push({code:'CHECKSUM_MISMATCH',path:'/artifacts'});
 return {ok:!issues.length,issues,...notes.length?{notes}:{}};
}
