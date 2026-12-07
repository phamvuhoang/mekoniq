// The session flow of scripts/bench.mjs (K07b; spec B1 §1, §6; BK-D09, BK-D11): everything between parsing the arguments and printing, here so that each flow
// rule is tested with injected workers and a fakeClock. It adds no way around a gate below it: arming is ttyArming, prompts are the terminal's, order is runCase's
// `requires`. The only exceptions are the two test hooks (testHook), honoured only on the simulated slave. The results are held in memory and the part is written when
// the suite ends: after refusals, aborts, worker loss and handled exceptions too. A CLI process killed outright (kill -9) leaves no part for that session.
// ponytail: one write at the end; write each case durably when it ends before the first hardware session
import {existsSync,readFileSync,realpathSync} from 'node:fs';
import {mkdir,readdir,rename,rm,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {hashJson} from '../../lab-runtime/src/v2/hash';
import {electricalDigest,validateElectricalDesign,type ElectricalDesignV1} from '../../lab-runtime/src/engineering/electrical/contracts';
import {compileDesignFile} from '../../lab-runtime/src/engineering/electrical/offline';
import {ttyArming,type Arming} from './arming';
import {exportCalibration} from './calibration-export';
import {BENCH_CASES,CONFORMANCE_CASES,IDENTITY_CASES,MEASURE_CASES,SENSOR_CASES,identityScan,simDescriptions,verdictOf,type BenchCase,type CaseTrace,type CaseVerdict,
 type ScanSlave} from './cases/index';
import type {Clock} from './clock';
import {sessionAllowsTorque,type BenchKitV1,type BenchPolicy,type BenchSessionV1} from './contracts';
import {checkManifest,readJsonFile,readManifest,readTrace,sha256,writeManifest} from './evidence';
import {partProvenance,provenanceOk,sessionExtra,writeBenchPart,type PartKind,type PartProvenance,type SessionExtra} from './record';
import {runCase,startBenchSession,type Prompter,type RunContext} from './session';
import type {BenchOp,BenchWorker} from './worker';

export type Log=(line:string)=>void;
export type Spawn=(role:'bus'|'sensors',readOnly:boolean)=>Promise<BenchWorker>;
/** `kitSha256`: SHA-256 of the kit file bytes that were validated (P5); every worker must report the same in describe. */
export interface Loaded{kit:BenchKitV1;kitPath:string;kitSha256:string;policy:BenchPolicy;session:BenchSessionV1}
/** P6: the source state at this moment (bench.mjs: repo-identity's path-based commit and porcelain status); read when a part is written. */
export type SourceState={sourceCommit:string|null;sourceDirty:boolean};
export interface FlowIo{spawn:Spawn;clock:Clock;arming:Arming;prompter?:Prompter;abort:AbortSignal;log:Log;source:()=>SourceState}
export interface CaseResult{caseId:string;trace:CaseTrace;verdict:CaseVerdict}
type Tty={isTTY:boolean;question(q:string):Promise<string>};
/** spec B1 §6: the first-motion cases pass in the SAME session before any other torque case, so a measurement session re-runs every one that is registered
 * (looked up by id in the registry, so KCF04 and KCF01 join when they are registered). */
export const FIRST_MOTION=['KCF02','KCF04','KCF01'];
type Suite='conformance'|'measure'|'sensors';
/** `cases` is the registry ids resolve against: the frozen production one unless a test passes its own list (bench.mjs passes none; a test pins it). */
type Registry=readonly BenchCase[];
const suiteOf=(s:Suite,cases:Registry):readonly BenchCase[]=>s==='measure'?[...FIRST_MOTION.flatMap(id=>cases.find(c=>c.id===id)??[]),...MEASURE_CASES]:s==='conformance'?CONFORMANCE_CASES:SENSOR_CASES;
const refused=(code:string,detail:string)=>Object.assign(new Error(`${code}: ${detail}`),{code});
const msg=(e:unknown)=>e instanceof Error?e.message:String(e);
const codeOf=(e:unknown)=>{const c=(e as {code?:unknown}|null)?.code;return typeof c==='string'&&c?c:'CASE_EXCEPTION';};

/** BENCH_TEST_ARMING and BENCH_TEST_ANSWERS: honoured only when the kit's bus is the simulated slave; on any other kit ignored, and said so. */
export function testHook(name:'BENCH_TEST_ARMING'|'BENCH_TEST_ANSWERS',kit:BenchKitV1,env:Record<string,string|undefined>,log:Log):string|undefined{
 const v=env[name];
 if(!v)return undefined;
 if(kit.bus.backend==='sim')return v;
 log(`${name} is ignored: the kit's bus is ${kit.bus.backend}; test hooks work only on the simulated slave`);return undefined;
}
/** BK-D11: the operator types the code ttyArming shows (its own crypto random). Not a terminal: never armed. */
export function armingFor(kit:BenchKitV1,env:Record<string,string|undefined>,tty:Tty,log:Log):Arming{
 return testHook('BENCH_TEST_ARMING',kit,env,log)==='1'?{arm:async()=>true}:ttyArming({isTTY:tty.isTTY,question:q=>tty.question(q)});
}
/** The operator answers at the terminal; not a terminal: no prompter, and a case with prompts is not_run BENCH_PROMPT_UNAVAILABLE. */
export function prompterFor(kit:BenchKitV1,env:Record<string,string|undefined>,tty:Tty,log:Log):Prompter|undefined{
 const file=testHook('BENCH_TEST_ANSWERS',kit,env,log);
 if(file!==undefined){
  let a:Record<string,unknown>;
  try{a=JSON.parse(readFileSync(file,'utf8')) as Record<string,unknown>;if(!a||typeof a!=='object'||Array.isArray(a))throw new Error('not a JSON object');}
  catch(e){throw refused('BENCH_TEST_ANSWERS_INVALID',`${file}: ${msg(e)}`);}
  return {ask:async p=>{const x=a[p.id];if(typeof x!=='string')throw new Error(`BENCH_TEST_ANSWERS has no answer for ${p.id}`);return x;}};
 }
 return tty.isTTY?{ask:p=>tty.question(`${p.text}\n> `)}:undefined;
}
/** The repository holding `p` (the nearest ancestor, by real path, with a `.git` entry), or null. */
function repositoryOf(p:string):string|null{
 let d=resolve(p);
 while(!existsSync(d))d=dirname(d);
 for(d=realpathSync(d);;d=dirname(d)){if(existsSync(join(d,'.git')))return d;if(dirname(d)===d)return null;}
}
export const outProblem=(out:string,mayExist:boolean)=>repositoryOf(out)?'OUTPUT_MUST_BE_OUTSIDE_REPOSITORIES':!mayExist&&existsSync(out)?'OUT_EXISTS':null;
export function describeSession(s:BenchSessionV1):string[]{
 const d=s.declarations,yn=(b:boolean|null)=>b===null?'not applicable':b?'yes':'NO';
 return [`Session: operator ${s.operator}, observer ${s.observer??'none'}, at ${s.location}, started ${s.startedAt}.`,
  `You declare: the emergency stop cuts motor power: ${yn(d.estopCutsMotorPower)}; it was tested today: ${yn(d.estopTestedToday)}; the motors are clamped: ${yn(d.motorsClamped)}; `
  +`shaft: ${d.shaftLoad==='bare'?'bare':'light marker disc'}; motor power wired by: ${d.powerWiredBy.trim()||'(nobody named)'}; mains wired by a qualified person: ${yn(d.mainsQualified)}; `
  +`manual sections read: ${d.readManualSections.join(', ')||'none'}.`,
  'These are your declarations. The software cannot check any of them.'];
}
/** The cases of one run: the suite in its registered order, from `from` on, or `only`. */
export function casesOf(suite:Suite,o:{from?:string;only?:string},cases:Registry=BENCH_CASES):BenchCase[]{
 const all=suiteOf(suite,cases),id=o.from??o.only;
 if(o.from&&o.only)throw refused('INVALID_OPTION','--from and --case together');
 if(id===undefined)return [...all];
 const i=all.findIndex(c=>c.id===id);
 if(i<0)throw refused('INVALID_OPTION',`${id} is not a ${suite} case (${all.map(c=>c.id).join(', ')})`);
 return o.only?[all[i]!]:all.slice(i);
}
/** A verdict the CLI decides itself, stored like runCase's own (trace.meta.runner), so verdictOf gives it back from the stored trace. */
const decided=(c:BenchCase,l:{kit:BenchKitV1;policy:BenchPolicy},status:'not_run'|'failed',reason:string,error?:string,meta:Record<string,unknown>={}):CaseResult=>{
 const trace:CaseTrace={ticks:[],cycles:[],prompts:[],meta:{...meta,runner:{status,reason},...error?{error}:{}}};
 return {caseId:c.id,trace,verdict:verdictOf(c,trace,l.kit,l.policy)};
};
const show=(r:CaseResult)=>`${r.caseId} ${r.verdict.status}${r.verdict.reason?` ${r.verdict.reason}`:''}`;
/** BK-D11: the cases in order on one context. After every case a disarmed context stops the suite, and so does a `failed` verdict when `stopOnFailed`
 * (the torque suites: plan 02, one case fails, the suite stops; not_run and unsupported_by_device do not): no later case starts, each is not_run
 * SUITE_STOPPED_AFTER_<id of the case that stopped it> with that case's reason in trace.meta.stoppedBy, and nothing re-arms. A case that throws (a lost worker) is failed with the error's code and stops the suite the same way. */
export async function runSuite(cases:readonly BenchCase[],ctx:RunContext,log:Log,stopOnFailed:boolean):Promise<{results:CaseResult[];stoppedAfter:CaseResult|null}>{
 const results:CaseResult[]=[];let stoppedAfter:CaseResult|null=null;
 for(const c of cases){
  if(stoppedAfter){results.push(decided(c,ctx,'not_run',`SUITE_STOPPED_AFTER_${stoppedAfter.caseId}`,undefined,{stoppedBy:{caseId:stoppedAfter.caseId,reason:stoppedAfter.verdict.reason??'DISARMED'}}));continue;}
  log(`${c.id} ...`);
  let r:CaseResult;
  try{r={caseId:c.id,...await runCase(c,ctx)};}catch(e){ctx.disarmed=true;r=decided(c,ctx,'failed',codeOf(e),msg(e));}
  results.push(r);log(show(r));
  if(ctx.disarmed||stopOnFailed&&r.verdict.status==='failed')stoppedAfter=r;
 }
 return {results,stoppedAfter};
}
const serialsOf=(s:readonly {position:number;serial:string}[])=>[...s].sort((a,b)=>a.position-b.position).map(v=>`${v.position}:${v.serial}`).join(', ')||'none';
/** BK-D09, before any worker: the identity part intact (manifest first), of this kit; its serials by position, or the problem. */
export async function identityPart(dir:string,kit:BenchKitV1):Promise<{problem:string}|{serials:string}>{
 try{
  const issues=await checkManifest(dir,await readManifest(dir));
  if(issues.length)return {problem:`the identity part does not match its manifest (${issues[0]!.code} ${issues[0]!.path})`};
  const k=await readJsonFile(join(dir,'bench-kit.json')) as {digest?:unknown},x=await readJsonFile(join(dir,'identity.json')) as {slaves?:unknown};
  if(k.digest!==kit.digest)return {problem:`the identity part is of kit digest ${String(k.digest)}, this kit is ${kit.digest}`};
  return {serials:serialsOf(Array.isArray(x.slaves)?x.slaves as ScanSlave[]:[])};
 }catch(e){return {problem:`the identity part cannot be read (${msg(e)})`};}
}
/** The results stored in an existing part (for --from), each verdict recomputed from its reloaded trace, and the serials it ran on; the part must be intact and of
 * this kit and policy. */
async function storedPart(dir:string,l:Loaded,kind:PartKind,cases:Registry):Promise<{results:CaseResult[];serials:string}>{
 const issues=await checkManifest(dir,await readManifest(dir));
 if(issues.length||!existsSync(join(dir,`${kind}.json`)))throw refused('PART_MANIFEST_MISMATCH',`${dir} is not an intact ${kind} part`);
 for(const [file,digest,code] of [['bench-kit.json',l.kit.digest,'KIT_DIGEST_MISMATCH'],['policy.json',l.policy.digest,'POLICY_DIGEST_MISMATCH']] as const)
  if((await readJsonFile(join(dir,file)) as {digest?:unknown}).digest!==digest)throw refused(code,`${dir}/${file}`);
 const x=await readJsonFile(join(dir,`${kind}.json`)) as {slaves?:unknown};
 return {serials:serialsOf(Array.isArray(x.slaves)?x.slaves as ScanSlave[]:[]),results:await Promise.all((await readdir(join(dir,'cases'))).map(async id=>{
  const c=cases.find(x=>x.id===id);if(!c)throw refused('CASE_UNKNOWN',id);
  const trace=await readTrace(join(dir,'cases',id));return {caseId:id,trace,verdict:verdictOf(c,trace,l.kit,l.policy)};
 }))};
}
/** spec B1 §7.5 step 1 (KSW09): the label follows what the part stored of the worker that ran, never a flag (exportCalibration refuses measured on the simulated bus). */
export const calibrationKind=(backend:unknown)=>backend==='sim'?'synthetic' as const:backend==='soem'?'measured' as const:null;
/** The KMS01 trials of a measure part as <part>/calibration/{sidecar.json, <trial>.csv}, when a KMS01 trial was tested. An export that fails is an error (its code):
 * nothing is left under calibration/. The caller rewrites the manifest. */
export async function writeCalibration(dir:string,data:{session:BenchSessionV1;kit:BenchKitV1;policy:BenchPolicy;results:CaseResult[]}):Promise<{line:string;error?:string}>{
 if(data.results.find(r=>r.caseId==='KMS01')?.verdict.status!=='tested')return {line:'no calibration dataset: no KMS01 trial was tested'};
 const d=join(dir,'calibration');
 try{
  const backend=(await readJsonFile(join(dir,'measure.json')) as {describe?:{backend?:unknown}}).describe?.backend,kind=calibrationKind(backend);
  if(!kind)throw refused('CALIBRATION_BACKEND_UNKNOWN',`the part's worker backend is ${String(backend)}`);
  const {sidecar,files}=exportCalibration({...data,backend:backend as 'sim'|'soem'},{sourceKind:kind,configDigest:data.kit.digest});
  await mkdir(d);
  for(const f of files)await writeFile(join(d,f.name),f.csv);
  await writeFile(join(d,'sidecar.json'),JSON.stringify(sidecar,null,1));
  return {line:`calibration dataset (${kind}) in ${d}: ${files.length} files`};
 }catch(e){await rm(d,{recursive:true,force:true});return {line:`calibration dataset export FAILED: ${msg(e)}`,error:codeOf(e)};}
}
/** writeBenchPart (then, for measure, the calibration dataset and the manifest again). With --from the stored part is replaced only once the new one is complete.
 * Returns the calibration error, if any. */
async function writePart(dir:string,kind:PartKind,data:Parameters<typeof writeBenchPart>[2]&{results:CaseResult[]},replace:boolean,log:Log,cases:Registry=BENCH_CASES):Promise<string|undefined>{
 if(existsSync(dir)&&!replace)throw refused('OUT_EXISTS',dir);
 const target=replace&&existsSync(dir)?`${dir}.new-${process.pid}`:dir;
 await writeBenchPart(target,kind,data,cases);
 let error:string|undefined;
 if(kind==='measure'){const c=await writeCalibration(target,data);log(c.line);error=c.error;await writeManifest(target);}
 if(target!==dir){const old=`${dir}.old-${process.pid}`;await rename(dir,old);await rename(target,dir);await rm(old,{recursive:true,force:true});}
 log(`${kind} part written: ${dir}`);
 return error;
}
/** --from (review cbc3b36b): the workers now, role by role, must be the ones the stored cases ran on; else BENCH_PROVENANCE_CHANGED (thrown before scan). */
function sameWorkers(was:PartProvenance['workers'],now:PartProvenance['workers']){
 const diff:string[]=[];
 if(was.map(w=>w.role).join()!==now.map(w=>w.role).join())diff.push(`roles ${was.map(w=>w.role).join()} in the part, ${now.map(w=>w.role).join()} now`);
 for(const w of was){const n=now.find(x=>x.role===w.role);if(!n)continue;
  for(const k of ['protocol','version','backend','python','pysoem','lockSha256','kitSha256'] as const)if(w[k]!==n[k])diff.push(`${w.role} ${k} ${String(w[k])} in the part, ${String(n[k])} now`);}
 if(diff.length)throw refused('BENCH_PROVENANCE_CHANGED',`${diff.join('; ')}. Run a new part.`);
}
/** The describes of the workers that answered (a worker that never described did not run a case). */
const workersRan=(ds:Record<string,unknown>[])=>ds.filter(d=>d.role!==undefined);
const call=async(w:BenchWorker,op:BenchOp)=>{const a=await w.request(op,{},w.tick);if(!a.ok)throw refused(a.error!.code,a.error!.detail);return a.result!;};
const SOURCE=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
/** P7: the lock the bench venv is installed from; both roles report the sha256 of its bytes in describe (null only when it is absent). */
export const BENCH_LOCK=join(SOURCE,'robotics/bench/requirements.lock'),ELECTRICAL_CATALOG=join(SOURCE,'robotics/catalog/electrical');
const lockSha256=()=>existsSync(BENCH_LOCK)?sha256(readFileSync(BENCH_LOCK)):null;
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
/** The worker re-reads the kit file: what it loaded must be the kit the CLI validated. */
const describeOf=async(w:BenchWorker,l:Loaded)=>{
 const d=await call(w,'describe');
 if(d.kitDigest!==l.kit.digest)throw refused('BENCH_KIT_CHANGED',`the worker loaded kit ${String(d.kitDigest)}, the CLI validated ${l.kit.digest}`);
 if(d.kitSha256!==l.kitSha256)throw refused('BENCH_KIT_CHANGED',`the worker read kit bytes ${String(d.kitSha256)}, the CLI validated ${l.kitSha256}`);   // P5: the bytes, not only the digest
 const lock=lockSha256();
 if(d.lockDigest!==lock)throw refused('BENCH_LOCK_CHANGED',`the ${String(d.role)} worker reports lock ${String(d.lockDigest)}, ${BENCH_LOCK} is ${String(lock)}`);   // P7
 return d;
};
/** Closes every worker even when one rejects; prints each worker's final `stopped` line. The close failures, as lines. */
async function closeAll(ws:[string,BenchWorker|undefined][],log:Log):Promise<string[]>{
 const r=await Promise.allSettled(ws.map(([,w])=>w?.close()));
 for(const [name,w] of ws){const last=w?.stderr.trim().split('\n').at(-1)??'';if(w)log(/"event": ?"stopped"/.test(last)?`${name} worker stopped: ${last}`:`${name} worker ended without its stopped line`);}
 return r.flatMap((x,i)=>x.status==='rejected'?[`WORKER_CLOSE_FAILED ${ws[i]![0]}: ${msg(x.reason)}`]:[]);
}
const protocolDouble=(l:Loaded,log:Log)=>{if(l.kit.bus.backend==='sim')log('This ran on the simulated slave (protocol_double). It proves nothing about a drive; every hardware gate of its record stays blocked_external.');};

/** `identify` (BK-D09; spec B1 §6 "read-only first"): a read-only bus worker; describe, open, scan, then KID02-KID05 judged on what scan read. Never configure,
 * start or a step. A refused scan is recorded (identity.json `refusal`) and KID02 is failed with its code. */
export async function identify(l:Loaded,out:string,io:Pick<FlowIo,'spawn'|'log'|'source'>):Promise<number>{
 const deviceIds=electricalDeviceIds(l.kit),checklist=await electricalChecklist(l.kit);   // P7: before any worker; a missing or other design throws
 let w:BenchWorker|undefined,describe:Record<string,unknown>={},scan:{slaves:ScanSlave[]}|null=null,refusal:{code:string;detail:string}|null=null;
 const results:CaseResult[]=[];
 try{
  w=await io.spawn('bus',true);describe=await describeOf(w,l);
  const q=identityScan(l.kit);
  try{scan=(await startBenchSession(w,q.objects,{strings:q.strings,scanOnly:true})).scan as unknown as {slaves:ScanSlave[]};}
  catch(e){refusal={code:codeOf(e),detail:msg(e)};}
  const descriptions=simDescriptions(l.kit,l.kitPath);
  for(const c of IDENTITY_CASES){
   const trace:CaseTrace={ticks:[],cycles:[],prompts:[],...scan?{scan,descriptions}:{},...deviceIds?{deviceIds}:{}};
   results.push(!scan&&c.id==='KID02'?decided(c,l,'failed',refusal!.code,refusal!.detail):{caseId:c.id,trace,verdict:verdictOf(c,trace,l.kit,l.policy)});
  }
 }catch(e){refusal??={code:codeOf(e),detail:msg(e)};}
 const closing=await closeAll([['bus',w]],io.log);
 if(refusal)io.log(`REFUSED ${refusal.detail}`);
 for(const c of IDENTITY_CASES)if(!results.some(r=>r.caseId===c.id))results.push(decided(c,l,'failed',refusal!.code,refusal!.detail));
 for(const r of results)io.log(show(r));
 await writePart(out,'identity',{...l,results,extra:{...sessionExtra(describe,scan??{slaves:[]},checklist?.checks),describe,...refusal?{refusal}:{},...deviceIds?{deviceIds}:{},...checklist?{electrical:checklist.electrical}:{},provenance:partProvenance(io.source(),workersRan([describe]))}},false,io.log);
 for(const c of closing)io.log(c);
 protocolDouble(l,io.log);
 return results.every(r=>r.verdict.status==='tested')&&!closing.length?0:1;
}

/** spec B1 §7.2: torque only after a clean identity: KID02-KID05 all tested in the identity part (each recomputed from its trace). What is not, or []. */
export async function identityNotClean(dir:string,l:{kit:BenchKitV1;policy:BenchPolicy}):Promise<string[]>{
 const out=await Promise.all(IDENTITY_CASES.map(async c=>{
  try{const v=verdictOf(c,await readTrace(join(dir,'cases',c.id)),l.kit,l.policy);return v.status==='tested'?null:`${c.id} ${v.status} ${v.reason}`;}
  catch(e){return `${c.id} unreadable (${msg(e)})`;}
 }));
 return out.filter((x):x is string=>x!==null);
}
/** One case session (run, sensors): spawn, describe (the kit the worker loaded), scan, the serials (run: those of the identity part), configure and start, the suite,
 * close, the part. A continuation (--from) refused before its first case leaves the stored part as it was. */
async function caseSession(kind:Suite,l:Loaded,o:{out:string;cases:BenchCase[];stored:CaseResult[];serials?:string;replace:boolean;registry:Registry;storedWorkers?:PartProvenance['workers']},io:FlowIo):Promise<number>{
 const torque=kind!=='sensors',ctx:RunContext={worker:undefined as unknown as BenchWorker,kit:l.kit,policy:l.policy,clock:io.clock,arming:torque?io.arming:{arm:async()=>false},
  prompter:io.prompter,abort:io.abort,torqueCases:o.cases.filter(c=>c.needsTorque).length,passed:new Set(o.stored.filter(r=>r.verdict.status==='tested').map(r=>r.caseId))};
 let bus:BenchWorker|undefined,sensors:BenchWorker|undefined,describe:Record<string,unknown>={},sensorsDescribe:Record<string,unknown>={},scan:Record<string,unknown>={slaves:[]},refusal:{code:string;detail:string}|null=null;
 let results:CaseResult[]=[],stoppedAfter:CaseResult|null=null;
 try{
  // the bus worker is writable for sensors too: a read-only worker refuses `start`, and `step` needs it (session.py ORDER); no torque because arming always refuses.
  // ponytail: accepted for the simulated backend only; before the first hardware sensors session the sensor cases must run with no bus worker at all (drive power is
  // off in that session and nothing should be written to a drive)
  bus=await io.spawn('bus',false);
  if(!torque)sensors=await io.spawn('sensors',true);
  describe=await describeOf(bus,l);
  if(sensors)sensorsDescribe=await describeOf(sensors,l);   // the sensors worker read the same bytes (P5)
  if(o.storedWorkers)sameWorkers(o.storedWorkers,partProvenance({sourceCommit:null,sourceDirty:false},workersRan([describe,sensorsDescribe])).workers);   // before scan, configure, start
  const s=await startBenchSession(bus,[...new Set(o.cases.flatMap(c=>c.reads??[]))],{scanOnly:true});scan=s.scan;
  if(o.serials!==undefined&&serialsOf(s.scan.slaves as ScanSlave[])!==o.serials)throw refused('BENCH_IDENTITY_CHANGED',`serials on the bus now ${serialsOf(s.scan.slaves as ScanSlave[])}; in the identity part ${o.serials}`);
  await call(bus,'configure');await call(bus,'start');
  if(sensors)await call(sensors,'open');
  Object.assign(ctx,{worker:bus,sensors,objects:s.objects});
  ({results,stoppedAfter}=await runSuite(o.cases,ctx,io.log,torque));
 }catch(e){refusal={code:codeOf(e),detail:msg(e)};io.log(`REFUSED ${refusal.detail}`);}
 const closing=await closeAll([['bus',bus],['sensors',sensors]],io.log);
 if(o.replace&&refusal&&!results.length){for(const c of closing)io.log(c);io.log(`Nothing ran; the stored part ${o.out} is left as it was.`);return 1;}
 for(const c of o.cases)if(!results.some(r=>r.caseId===c.id))results.push(decided(c,l,'not_run',refusal?.code??'NOT_STARTED',refusal?.detail));
 const all=[...o.stored.filter(r=>!o.cases.some(c=>c.id===r.caseId)),...results];
 const calibration=await writePart(o.out,kind,{...l,results:all,extra:{...sessionExtra(describe,scan),describe,provenance:partProvenance(io.source(),workersRan([describe,sensorsDescribe]))}},o.replace,io.log,o.registry);
 for(const c of closing)io.log(c);
 io.log(`${all.filter(r=>r.verdict.status==='tested').length} of ${all.length} cases tested: ${all.map(show).join('; ')}`);
 if(stoppedAfter)io.log(`The suite stopped after ${stoppedAfter.caseId} (${stoppedAfter.verdict.reason}). Nothing was re-armed. Find the cause first; then continue in the same part with `
  +`--from ${stoppedAfter.caseId} --out ${o.out}.`);
 protocolDouble(l,io.log);
 return all.every(r=>r.verdict.status==='tested')&&!closing.length&&!calibration?0:1;
}
/** `run` (BK-D09, D11, D12; spec B1 §7.2): the declarations must allow torque, the identity must be clean; --from needs the stored part's session to be this session and every earlier case of the suite tested in it; then caseSession. */
export async function run(l:Loaded,o:{identity:string;suite:string;out:string;from?:string;only?:string},io:FlowIo,cases:Registry=BENCH_CASES):Promise<number>{
 if(o.suite!=='conformance'&&o.suite!=='measure')throw refused('INVALID_OPTION',`--suite ${o.suite} (conformance or measure)`);
 if(!o.from&&existsSync(o.out))throw refused('OUT_EXISTS',o.out);
 if(o.from&&!existsSync(o.out))throw refused('OUT_MISSING',`--from needs the part to continue; ${o.out} does not exist`);
 const list=casesOf(o.suite,o,cases),problems=sessionAllowsTorque(l.session,l.kit);
 if(problems.length){for(const p of problems)io.log(`REFUSED ${p.code} ${p.path}: ${p.detail}`);return 1;}
 const id=await identityPart(o.identity,l.kit);   // the manifest before anything is read from the part
 if('problem' in id){io.log(`REFUSED BENCH_IDENTITY_CHANGED: ${id.problem}`);return 1;}
 const unclean=await identityNotClean(o.identity,l);
 if(unclean.length){io.log(`REFUSED BENCH_IDENTITY_NOT_CLEAN: ${unclean.join('; ')}. Correct the profile (a new revision) and identify again.`);return 1;}
 const stored=o.from?await storedPart(o.out,l,o.suite,cases):{results:[],serials:id.serials};
 // a new session (another day, operator or shaft load) is a new part: the stored cases ran under the session the part holds, and the part is rewritten with this one
 if(o.from&&hashJson(await readJsonFile(join(o.out,'session.json')).catch(()=>null))!==hashJson(l.session)){
  io.log(`REFUSED BENCH_SESSION_CHANGED: ${o.out}/session.json is not this --session file; --from continues only the session that ran the stored cases. Run a new part.`);return 1;}
 // P6: the stored cases ran on the source, tree state and machine the part keeps; a continuation on anything else is a new part
 let storedWorkers:PartProvenance['workers']|undefined;
 if(o.from){
  const p=(await readJsonFile(join(o.out,`${o.suite}.json`)) as {provenance?:PartProvenance}).provenance,now=partProvenance(io.source(),[]);
  if(!p){io.log(`REFUSED BENCH_PROVENANCE_CHANGED: ${o.out} has no provenance (written before P6); its source cannot be compared. Run a new part.`);return 1;}
  if(!provenanceOk(p)){io.log(`REFUSED BENCH_PROVENANCE_CHANGED: ${o.out} has an incomplete provenance; it cannot be compared. Run a new part.`);return 1;}
  const diff=(['sourceCommit','sourceDirty','machineSha256'] as const).filter(k=>p[k]!==now[k]).map(k=>`${k} ${String(p[k])} in the part, ${String(now[k])} now`);
  // review cbc3b36b: the kit bytes and the lock are known before any worker; the rest of each worker's identity is compared after its describe (caseSession)
  for(const w of p.workers){
   if(w.kitSha256!==l.kitSha256)diff.push(`${w.role} kitSha256 ${w.kitSha256} in the part, ${l.kitSha256} now`);
   if(w.lockSha256!==lockSha256())diff.push(`${w.role} lockSha256 ${String(w.lockSha256)} in the part, ${String(lockSha256())} now`);
  }
  if(diff.length){io.log(`REFUSED BENCH_PROVENANCE_CHANGED: ${diff.join('; ')}. Run a new part.`);return 1;}
  storedWorkers=p.workers;
 }
 if(stored.serials!==id.serials){io.log(`REFUSED BENCH_IDENTITY_CHANGED: serials in the stored part ${stored.serials}; in the identity part ${id.serials}. Run a new part.`);return 1;}
 const all=suiteOf(o.suite,cases),earlier=o.from?all.slice(0,all.indexOf(list[0]!)):[];
 const missing=earlier.filter(c=>stored.results.find(r=>r.caseId===c.id)?.verdict.status!=='tested');
 if(missing.length){io.log(`REFUSED FROM_EARLIER_NOT_TESTED: ${missing.map(c=>c.id).join(', ')} not tested in ${o.out}`);return 1;}
 return caseSession(o.suite,l,{out:o.out,cases:list,stored:stored.results,serials:id.serials,replace:!!o.from,registry:cases,storedWorkers},io);
}
/** `sensors`: the sensors worker read-only, an arming that always refuses (the torque gate of runCase lets no enable leave), the sensor cases. */
export const sensors=(l:Loaded,o:{out:string;only?:string},io:FlowIo,cases:Registry=BENCH_CASES)=>caseSession('sensors',l,{out:o.out,cases:casesOf('sensors',o,cases),stored:[],replace:false,registry:cases},io);
