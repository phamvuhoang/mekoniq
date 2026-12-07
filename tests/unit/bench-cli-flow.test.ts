// K07b: the flow rules of the bench CLI (scripts/bench.mjs), through packages/bench/src/cli-flow.ts with the real bench worker (simulated slave) and a fakeClock.
// Faults are injected by wrapping the worker client: a step that never answers (worker lost), an abort key at a given step. Temp directories live under os.tmpdir().
import {createHash} from 'node:crypto';
import {appendFileSync,cpSync,existsSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {afterAll,afterEach,describe,expect,it,vi} from 'vitest';
import {sealBench,type BenchKitV1,type BenchPolicy,type BenchSessionV1} from '../../packages/bench/src/contracts';
import {fakeClock} from '../../packages/bench/src/clock';
import {BenchWorkerError,spawnBenchWorker,withSimEvents,type BenchWorker} from '../../packages/bench/src/worker';
import {runCase,startBenchSession} from '../../packages/bench/src/session';
import {BENCH_CASES,CONFORMANCE_CASES,FIRST_MOTION,MEASURE_CASES,SENSOR_CASES,benchCase,verdictOf,type BenchCase,type ScanSlave} from '../../packages/bench/src/cases/index';
import {checkManifest,readJsonFile,readManifest,readTrace,writeManifest} from '../../packages/bench/src/evidence';
import {assembleBenchRecord,sessionExtra,verifyBenchRecord,writeBenchPart} from '../../packages/bench/src/record';
import {armingFor,calibrationKind,casesOf,describeSession,identify,identityPart,outProblem,prompterFor,run,sensors,writeCalibration,type Loaded,type Spawn}
 from '../../packages/bench/src/cli-flow';

const PY=process.env.BENCH_PYTHON??'python3',ROOT=fileURLToPath(new URL('../..',import.meta.url));
const FIXTURES=fileURLToPath(new URL('../../robotics/bench/fixtures/',import.meta.url));
const dir=mkdtempSync(join(tmpdir(),'bench-cli-flow-'));
const fixture=<T>(f:string)=>JSON.parse(readFileSync(join(FIXTURES,f),'utf8')) as T;
const reseal=<T extends {digest:string}>(doc:T,edit:(d:T)=>void):T=>{const {digest:_,...k}=structuredClone(doc);void _;edit(k as T);return sealBench<T>(k as Omit<T,'digest'>);};
const KIT=fixture<BenchKitV1>('kit-sim-v1.json'),AC=fixture<BenchKitV1>('kit-sim-ac-v1.json');
const POLICY=reseal(fixture<BenchPolicy>('policy-v1.json'),p=>{p.soakMinutes=0.1;p.lagTrials=4;p.revolutionCheck.revolutions=1;});
/** K09: the simulated operator of every flow (BENCH_TEST_ANSWERS, through prompterFor as bench.mjs uses it): the marks read 0 degrees (within toleranceDeg on the
 * simulated slave), the emergency stop and STO are pressed / pulled and released through simEvent. */
const PRESS={answer:'ok',sim:[{do:'cut_power',logic:false}]},RELEASE={answer:'ok',sim:[{do:'restore_power'}]};
const ANSWERS:Record<string,unknown>={'markOffsetDeg:amr-1/wheel-left':'0','markOffsetDeg:amr-1/wheel-right':'0',estopPress:PRESS,estopRelease:RELEASE,estopStopped:'đã dừng',stoPull:PRESS,stoPlug:RELEASE};
const SOEM=reseal(KIT,k=>{k.bus.backend='soem';k.bus.interface='enx-bench';delete k.simSlave;});
const SESSION:BenchSessionV1={schemaVersion:1,documentType:'bench-session',operator:'Lan',observer:'Minh',location:'bench',startedAt:'2026-11-27T09:00:00Z',
 declarations:{estopCutsMotorPower:true,estopTestedToday:true,motorsClamped:true,shaftLoad:'bare',powerWiredBy:'An',mainsQualified:null,readManualSections:['3.2']},instruments:[]};
const SENSOR_KIT=reseal(KIT,k=>{Object.assign(k.simSlave!,{sensorBytes:{lidar:'bytes/ld19-synth.bin',imu:'bytes/wit-synth.bin'}});});
/** P6: the source state bench.mjs reads from repo-identity (path-based commit, porcelain status); the assembly below uses the same commit. */
const SRC={sourceCommit:'abc1234',sourceDirty:false};
let n=0;
const workers:BenchWorker[]=[];
const fresh=(name:string)=>join(dir,`${name}-${++n}`);
afterEach(async()=>{await Promise.all(workers.splice(0).map(w=>w.close()));});
afterAll(()=>rmSync(dir,{recursive:true,force:true}));

/** A kit file (beside a copy of fixtures/bytes), the spawn the CLI would use, and what the flow did: spawned roles, ops sent, printed lines.
 * `serials` makes the worker's scan report other drives (as on real hardware, where the serials are not in the kit: same kit digest); `kitDigest` makes its describe
 * report another kit; `closeFails` makes close() reject after the worker stopped; `lostAt` / `abortAt` act on the n-th bus step. */
function rig(kit=KIT,o:{answers?:Record<string,unknown>|null;describe?:{bus?:Record<string,unknown>;sensors?:Record<string,unknown>};kitBytes?:(text:string)=>string;lockDigest?:{bus?:string|null;sensors?:string|null};source?:{sourceCommit:string|null;sourceDirty:boolean};serials?:string[];kitDigest?:string;kitSha256?:{bus?:string;sensors?:string};workerBytes?:(k:BenchKitV1)=>string;closeFails?:boolean;lostAt?:number;abortAt?:number;session?:BenchSessionV1;arm?:boolean;spawnFails?:boolean;
 summary?:(s:{objects:{index:string}[]})=>void}={}){
 const d=fresh('rig');mkdirSync(d);cpSync(join(FIXTURES,'bytes'),join(d,'bytes'),{recursive:true});
 const kitPath=join(d,'kit.json'),workerPath=o.workerBytes?join(d,'kit-worker.json'):kitPath;
 writeFileSync(kitPath,o.kitBytes?o.kitBytes(JSON.stringify(kit)):JSON.stringify(kit));if(o.workerBytes)writeFileSync(workerPath,o.workerBytes(kit));
 const kitSha256=createHash('sha256').update(readFileSync(kitPath)).digest('hex');   // what bench.mjs computes from the bytes it validated
 const summary=fixture<{objects:{index:string}[]}>('sim-esi.summary.json');o.summary?.(summary);writeFileSync(join(d,'sim-esi.summary.json'),JSON.stringify(summary));
 const calls:{role:string;readOnly:boolean}[]=[],ops:string[]=[],lines:string[]=[],ac=new AbortController();let steps=0;
 const spawn:Spawn=async(role,readOnly)=>{
  calls.push({role,readOnly});
  if(o.spawnFails)throw new BenchWorkerError('WORKER_LOST','not_sent','test: python is missing');
  const w=await spawnBenchWorker({role,python:PY,kitPath:workerPath,kitSha256,bus:'sim',readOnly,sessionId:'flow',deadlinesMs:{step:5000}});workers.push(w);
  return {get tick(){return w.tick;},get pid(){return w.pid;},get stderr(){return w.stderr;},close:async()=>{ops.push(`${role}:close`);await w.close();if(o.closeFails)throw new Error('test: close failed');},
   request(op,payload,t){
    ops.push(`${role}:${op}`);
    if(op==='step'&&role==='bus'){
     if(++steps===o.abortAt)ac.abort();
     if(o.lostAt!==undefined&&steps>=o.lostAt)return Promise.reject(new BenchWorkerError('WORKER_LOST','unknown','test: the worker is gone'));
    }
    return w.request(op,payload,t).then(a=>{
     if(a.ok&&op==='scan'&&o.serials)a.result={...a.result,slaves:(a.result!.slaves as ScanSlave[]).map((x,i)=>({...x,serial:o.serials![i]!}))};
     if(a.ok&&op==='describe'&&o.kitDigest)a.result={...a.result,kitDigest:o.kitDigest};
     if(a.ok&&op==='describe'&&o.kitSha256?.[role])a.result={...a.result,kitSha256:o.kitSha256[role]};
     if(a.ok&&op==='describe'&&o.lockDigest&&Object.hasOwn(o.lockDigest,role))a.result={...a.result,lockDigest:o.lockDigest[role]};
     if(a.ok&&op==='describe'&&o.describe?.[role])a.result={...a.result,...o.describe[role]};
     return a;
    });
   }};
 };
 const l:Loaded={kit,kitPath,kitSha256,policy:POLICY,session:o.session??SESSION};
 const sourceAsked:number[]=[];   // P6: when the flow asks for the source state (at the time it writes a part)
 const answers=o.answers===null?undefined:join(d,'answers.json');if(answers)writeFileSync(answers,JSON.stringify(o.answers??ANSWERS));
 const prompter=answers?prompterFor(kit,{BENCH_TEST_ANSWERS:answers},{isTTY:false,question:async()=>''},()=>{}):undefined;
 return {l,calls,ops,lines,sourceAsked,io:{spawn,clock:fakeClock(),arming:{arm:async()=>o.arm??true},abort:ac.signal,log:(x:string)=>{lines.push(x);},prompter,
  source:()=>{sourceAsked.push(ops.length);return o.source??SRC;}}};
}
const statuses=async(part:string)=>Object.fromEntries(await Promise.all(readdirSync(join(part,'cases')).map(async id=>{const t=await readTrace(join(part,'cases',id));return [id,t.meta?.runner??'evaluated'];})));
const clean=async(part:string)=>checkManifest(part,await readManifest(part));
async function identityOf(kit=KIT,o:{summary?:(s:{objects:{index:string}[]})=>void;code?:number}={}){const r=rig(kit,o),out=fresh('identity');expect(await identify(r.l,out,r.io)).toBe(o.code??0);return out;}

describe('the two test hooks are honoured only on the simulated slave',()=>{
 it('BENCH_TEST_ARMING=1 arms a sim kit without a question; with a soem kit it is ignored and said so; otherwise ttyArming decides',async()=>{
  const lines:string[]=[],log=(x:string)=>{lines.push(x);},q=vi.fn(async()=>'');
  expect(await armingFor(KIT,{BENCH_TEST_ARMING:'1'},{isTTY:false,question:q},log).arm('x')).toBe(true);
  expect(await armingFor(SOEM,{BENCH_TEST_ARMING:'1'},{isTTY:false,question:q},log).arm('x')).toBe(false);
  expect(lines).toEqual([expect.stringMatching(/^BENCH_TEST_ARMING is ignored: the kit's bus is soem/)]);
  expect(await armingFor(KIT,{BENCH_TEST_ARMING:'yes'},{isTTY:false,question:q},log).arm('x')).toBe(false);
  expect(await armingFor(KIT,{},{isTTY:false,question:q},log).arm('x')).toBe(false);
  expect(q).not.toHaveBeenCalled();
  const wrong=vi.fn(async(_q:string)=>'not the code');   // a terminal: ttyArming shows its own (crypto) code; three wrong answers, no torque
  expect(await armingFor(SOEM,{BENCH_TEST_ARMING:'1'},{isTTY:true,question:wrong},log).arm('KCF02')).toBe(false);
  expect(wrong).toHaveBeenCalledTimes(3);expect(wrong.mock.calls[0]![0]).toMatch(/type \d{4} to arm/);
 });
 it('BENCH_TEST_ANSWERS answers prompts on a sim kit only; without a terminal there is no prompter',async()=>{
  const f=join(dir,'answers.json'),lines:string[]=[];writeFileSync(f,JSON.stringify({'markOffsetDeg:amr-1/wheel-left':'3'}));
  expect(await prompterFor(KIT,{BENCH_TEST_ANSWERS:f},{isTTY:false,question:async()=>''},()=>{})!.ask({id:'markOffsetDeg:amr-1/wheel-left',text:'?'})).toBe('3');
  await expect(prompterFor(KIT,{BENCH_TEST_ANSWERS:f},{isTTY:false,question:async()=>''},()=>{})!.ask({id:'other',text:'?'})).rejects.toThrow(/no answer for other/);
  expect(prompterFor(SOEM,{BENCH_TEST_ANSWERS:f},{isTTY:false,question:async()=>''},x=>{lines.push(x);})).toBeUndefined();
  expect(lines).toEqual([expect.stringMatching(/^BENCH_TEST_ANSWERS is ignored/)]);
  expect(prompterFor(KIT,{},{isTTY:false,question:async()=>''},()=>{})).toBeUndefined();
  const bad=join(dir,'bad-answers.json');writeFileSync(bad,'{not json');
  expect(()=>prompterFor(KIT,{BENCH_TEST_ANSWERS:bad},{isTTY:false,question:async()=>''},()=>{})).toThrow(expect.objectContaining({code:'BENCH_TEST_ANSWERS_INVALID'}) as Error);
  expect(await prompterFor(KIT,{},{isTTY:true,question:async q=>`typed after ${q.trim()}`},()=>{})!.ask({id:'p',text:'Mark?'})).toBe('typed after Mark?\n>');
 });
 it('cli-flow reads the environment only inside testHook',()=>{
  const src=readFileSync(join(ROOT,'packages/bench/src/cli-flow.ts'),'utf8');
  expect([...src.matchAll(/\benv\s*(\[|\.\w)/g)]).toHaveLength(1);
  expect(src).not.toMatch(/process\.env/);
 });
});

describe('arguments and outputs',()=>{
 it('suites run in their registered order; --from starts at a case, --case runs one; together or unknown is refused',()=>{
  expect(casesOf('conformance',{}).map(c=>c.id)).toEqual(CONFORMANCE_CASES.map(c=>c.id));
  expect(casesOf('measure',{}).map(c=>c.id)).toEqual([...FIRST_MOTION,...MEASURE_CASES.map(c=>c.id)]);   // a measurement session re-runs the first-motion cases
  expect(casesOf('conformance',{from:'KCF05'}).map(c=>c.id)).toEqual(CONFORMANCE_CASES.slice(4).map(c=>c.id));
  expect(casesOf('conformance',{only:'KCF05'}).map(c=>c.id)).toEqual(['KCF05']);
  expect(()=>casesOf('conformance',{from:'KCF05',only:'KCF05'})).toThrow(/INVALID_OPTION/);
  expect(()=>casesOf('measure',{only:'KCF05'})).toThrow(/INVALID_OPTION.*not a measure case/);
 });
 it('an output inside any repository is refused, an existing one too unless --from',()=>{
  expect(outProblem(join(ROOT,'not-yet/deep/out'),false)).toBe('OUTPUT_MUST_BE_OUTSIDE_REPOSITORIES');
  expect(outProblem(join(ROOT,'packages'),true)).toBe('OUTPUT_MUST_BE_OUTSIDE_REPOSITORIES');
  expect(outProblem(dir,false)).toBe('OUT_EXISTS');expect(outProblem(dir,true)).toBeNull();expect(outProblem(join(dir,'new/out'),false)).toBeNull();
 });
 it('the session declarations are read back in plain words, said to be unchecked',()=>{
  const text=describeSession(SESSION).join('\n');
  expect(text).toMatch(/Lan/);expect(text).toMatch(/emergency stop cuts motor power: yes/);expect(text).toMatch(/motors are clamped: yes/);expect(text).toMatch(/cannot check/);
 });
});

describe('identify is read-only',()=>{
 it('a read-only worker; describe, open, scan, nothing else; KID02-KID05 judged; the identity part written and intact',async()=>{
  const r=rig(),out=fresh('identity');
  expect(await identify(r.l,out,r.io)).toBe(0);
  expect(r.calls).toEqual([{role:'bus',readOnly:true}]);
  expect(r.ops).toEqual(['bus:describe','bus:open','bus:scan','bus:close']);
  expect(await clean(out)).toEqual([]);
  expect(Object.keys(await statuses(out)).sort()).toEqual(['KID02','KID03','KID04','KID05']);
  const x=await readJsonFile(join(out,'identity.json')) as {slaves:{serial:string}[];describe:{backend:string}};
  expect(x.slaves.map(s=>s.serial)).toEqual(['SIM-0001','SIM-0002']);expect(x.describe.backend).toBe('sim');
  expect(await readJsonFile(join(out,'session.json'))).toEqual(SESSION);
 },60_000);
 it('a refused scan is recorded: KID02 failed with the code, the part still written, exit 1',async()=>{
  const r=rig(reseal(KIT,k=>{Object.assign(k.simSlave!,{serials:['SIM-0001']});})),out=fresh('identity');
  expect(await identify(r.l,out,r.io)).toBe(1);
  expect(r.ops).not.toContain('bus:configure');
  const s=await statuses(out);
  expect(s.KID02).toEqual({status:'failed',reason:'BENCH_SLAVE_COUNT'});expect(s.KID03).toBe('evaluated');
  expect((await readJsonFile(join(out,'identity.json')) as {refusal:{code:string};slaves:unknown[]})).toMatchObject({refusal:{code:'BENCH_SLAVE_COUNT'},slaves:[]});
  expect(await clean(out)).toEqual([]);
 },60_000);
});

describe('run',()=>{
 it('refuses torque on the session declarations before any worker starts',async()=>{
  const bad={...SESSION,declarations:{...SESSION.declarations,motorsClamped:false}},r=rig(KIT,{session:bad}),out=fresh('conformance');
  expect(await run(r.l,{identity:fresh('none'),suite:'conformance',out},r.io)).toBe(1);
  expect(r.calls).toEqual([]);expect(r.lines.join('\n')).toMatch(/SESSION_CLAMP_REQUIRED/);expect(existsSync(out)).toBe(false);
  const ac=rig(AC);
  expect(await run(ac.l,{identity:fresh('none'),suite:'conformance',out},ac.io)).toBe(1);
  expect(ac.calls).toEqual([]);expect(ac.lines.join('\n')).toMatch(/SESSION_MAINS_QUALIFICATION_REQUIRED/);
 });
 it('needs the identity of these very serials, of this kit, intact: otherwise BENCH_IDENTITY_CHANGED and nothing is enabled',async()=>{
  const identity=await identityOf();
  const r=rig(KIT,{serials:['SIM-0002','SIM-0001']}),out=fresh('conformance');
  expect(await run(r.l,{identity,suite:'conformance',out},r.io)).toBe(1);
  expect(r.lines.join('\n')).toMatch(/BENCH_IDENTITY_CHANGED.*serials on the bus now 1:SIM-0002, 2:SIM-0001; in the identity part 1:SIM-0001, 2:SIM-0002/);
  expect(r.ops).toEqual(['bus:describe','bus:open','bus:scan','bus:close']);
  expect(Object.values(await statuses(out)).every(s=>(s as {reason:string}).reason==='BENCH_IDENTITY_CHANGED')).toBe(true);
  expect(await clean(out)).toEqual([]);
  // another kit's identity part, and a tampered one: refused before any worker (G2), the manifest checked before its verdicts are read
  expect(await identityPart(await identityOf(reseal(KIT,k=>{Object.assign(k.simSlave!,{velocityScale:0.9});})),KIT)).toMatchObject({problem:expect.stringMatching(/kit digest/) as string});
  appendFileSync(join(identity,'identity.json'),' ');
  expect(await identityPart(identity,KIT)).toMatchObject({problem:expect.stringMatching(/manifest/) as string});
  const t=rig();
  expect(await run(t.l,{identity,suite:'conformance',out:fresh('conformance')},t.io)).toBe(1);
  expect(t.calls).toEqual([]);expect(t.lines.join('\n')).toMatch(/REFUSED BENCH_IDENTITY_CHANGED: the identity part does not match its manifest/);
 },120_000);
 it('the worker must have loaded the kit the CLI validated: another digest in describe is BENCH_KIT_CHANGED before any scan',async()=>{
  const identity=await identityOf(),r=rig(KIT,{kitDigest:'f'.repeat(64)}),out=fresh('conformance');
  expect(await run(r.l,{identity,suite:'conformance',out,only:'KCF02'},r.io)).toBe(1);
  expect(r.ops).toEqual(['bus:describe','bus:close']);expect(r.lines.join('\n')).toMatch(/BENCH_KIT_CHANGED/);
  expect(await statuses(out)).toEqual({KCF02:{status:'not_run',reason:'BENCH_KIT_CHANGED'}});
  const i=rig(KIT,{kitDigest:'f'.repeat(64)}),io=fresh('identity');
  expect(await identify(i.l,io,i.io)).toBe(1);expect(i.ops).toEqual(['bus:describe','bus:close']);
  expect((await statuses(io)).KID02).toEqual({status:'failed',reason:'BENCH_KIT_CHANGED'});
 },120_000);
 // P5 (plan 02): the CLI passes the SHA-256 of the kit bytes it validated; spawnBenchWorker refuses other bytes before starting python, the worker re-hashes what
 // it reads (tests/hardware: exit 2), and describe must report the same hash on each role: same digest is not enough, the bytes are the subject.
 it('kit bytes other than the validated ones, with the same digest: BENCH_KIT_CHANGED before any worker starts',async()=>{
  const identity=await identityOf(),r=rig(KIT,{workerBytes:k=>JSON.stringify(k,null,4)}),out=fresh('conformance');
  expect(await run(r.l,{identity,suite:'conformance',out,only:'KCF02'},r.io)).toBe(1);
  expect(r.ops).toEqual([]);expect(await statuses(out)).toEqual({KCF02:{status:'not_run',reason:'BENCH_KIT_CHANGED'}});
 },120_000);
 it.each(['bus','sensors'] as const)('a %s worker whose describe reports another kit SHA-256 is BENCH_KIT_CHANGED before open',async role=>{
  const r=rig(SENSOR_KIT,{kitSha256:{[role]:'0'.repeat(64)}}),out=fresh(role);
  const exit=role==='bus'?await identify(r.l,out,r.io):await sensors(r.l,{out,only:SENSOR_CASES[0]!.id},r.io);
  expect(exit).toBe(1);expect(r.ops.filter(x=>!x.endsWith(':close'))).toEqual([`${role}:describe`]);
  expect(r.lines.join('\n')).toMatch(/BENCH_KIT_CHANGED/);
 },120_000);
 it('a worker whose close() rejects: the part is still written, then the close failure is reported, exit 1',async()=>{
  const identity=await identityOf(),r=rig(KIT,{closeFails:true}),out=fresh('conformance');
  expect(await run(r.l,{identity,suite:'conformance',out,only:'KCF02'},r.io)).toBe(1);
  expect(await statuses(out)).toEqual({KCF02:'evaluated'});expect(await clean(out)).toEqual([]);
  expect(r.lines.join('\n')).toMatch(/WORKER_CLOSE_FAILED.*test: close failed/);
 },120_000);
 it('--from with other drives on the bus (same kit digest, as on hardware) is BENCH_IDENTITY_CHANGED; the stored part is left untouched',async()=>{
  const identityA=await identityOf(),out=fresh('conformance'),first=rig();
  expect(await run(first.l,{identity:identityA,suite:'conformance',out,only:'KCF02'},first.io)).toBe(0);
  const before=readFileSync(join(out,'manifest.json'),'utf8'),other=['SIM-0003','SIM-0004'];
  const b=rig(KIT,{serials:other}),identityB=fresh('identity');expect(await identify(b.l,identityB,b.io)).toBe(0);   // a clean identity of the other drives, same kit digest
  const r=rig(KIT,{serials:other});
  expect(await run(r.l,{identity:identityB,suite:'conformance',out,from:'KCF04'},r.io)).toBe(1);
  expect(r.calls).toEqual([]);
  expect(r.lines.join('\n')).toMatch(/BENCH_IDENTITY_CHANGED.*stored part 1:SIM-0001, 2:SIM-0002.*identity part 1:SIM-0003, 2:SIM-0004/);
  expect(readFileSync(join(out,'manifest.json'),'utf8')).toBe(before);
  // the stored part and the identity agree but the bus now shows other drives: refused after the scan, before configure, and still not rewritten
  const s=rig(KIT,{serials:other});
  expect(await run(s.l,{identity:identityA,suite:'conformance',out,from:'KCF04'},s.io)).toBe(1);
  expect(s.ops).toEqual(['bus:describe','bus:open','bus:scan','bus:close']);expect(s.lines.join('\n')).toMatch(/BENCH_IDENTITY_CHANGED/);
  expect(readFileSync(join(out,'manifest.json'),'utf8')).toBe(before);
 },180_000);
 it('one case, armed: configure, start, KCF02 tested, the part intact with the session copied in',async()=>{
  const identity=await identityOf(),r=rig(),out=fresh('conformance');
  expect(await run(r.l,{identity,suite:'conformance',out,only:'KCF02'},r.io)).toBe(0);
  expect(r.ops.slice(0,5)).toEqual(['bus:describe','bus:open','bus:scan','bus:configure','bus:start']);
  expect(await statuses(out)).toEqual({KCF02:'evaluated'});expect(await clean(out)).toEqual([]);
  expect(await readJsonFile(join(out,'session.json'))).toEqual(SESSION);
  expect(r.lines.join('\n')).toMatch(/simulated slave \(protocol_double\).*proves nothing about a drive/);
 },120_000);
 it('not armed: the torque case is not_run BENCH_NOT_ARMED and the exit code is 1',async()=>{
  const identity=await identityOf(),r=rig(KIT,{arm:false}),out=fresh('conformance');
  expect(await run(r.l,{identity,suite:'conformance',out,only:'KCF02'},r.io)).toBe(1);
  expect(await statuses(out)).toEqual({KCF02:{status:'not_run',reason:'BENCH_NOT_ARMED'}});
  expect(r.ops).not.toContain('bus:step');
 },120_000);
 it('a key during a case aborts it; the suite stops there, the rest is recorded not_run, and the operator is told to continue with --from',async()=>{
  const identity=await identityOf(),r=rig(KIT,{abortAt:3}),out=fresh('conformance');
  expect(await run(r.l,{identity,suite:'conformance',out},r.io)).toBe(1);
  const s=await statuses(out);
  expect(s.KCF02).toEqual({status:'failed',reason:'OPERATOR_ABORT'});
  for(const c of CONFORMANCE_CASES.slice(1))expect(s[c.id]).toEqual({status:'not_run',reason:'SUITE_STOPPED_AFTER_KCF02'});
  expect(r.ops).not.toContain('bus:silence');
  expect(r.lines.join('\n')).toMatch(/--from KCF02/);
 },120_000);
 it('a lost worker: the case failed WORKER_LOST, the suite stopped, the part written, the worker closed',async()=>{
  const identity=await identityOf(),r=rig(KIT,{lostAt:4}),out=fresh('conformance');
  expect(await run(r.l,{identity,suite:'conformance',out},r.io)).toBe(1);
  const s=await statuses(out);
  expect(s.KCF02).toEqual({status:'failed',reason:'WORKER_LOST'});expect(s.KCF03).toEqual({status:'not_run',reason:'SUITE_STOPPED_AFTER_KCF02'});
  expect(await clean(out)).toEqual([]);expect(r.ops.at(-1)).toBe('bus:close');
  // no worker at all: still a part, every case not_run with the code
  const none=rig(KIT,{spawnFails:true}),out2=fresh('conformance');
  expect(await run(none.l,{identity,suite:'conformance',out:out2},none.io)).toBe(1);
  expect(Object.values(await statuses(out2)).every(x=>(x as {reason:string}).reason==='WORKER_LOST')).toBe(true);expect(await clean(out2)).toEqual([]);
 },120_000);
 it('--from into an --out that does not exist is a usage error: there is nothing to continue',async()=>{
  const identity=await identityOf(),r=rig();
  await expect(run(r.l,{identity,suite:'conformance',out:fresh('none'),from:'KCF02'},r.io)).rejects.toThrow(/OUT_MISSING/);
  expect(r.calls).toEqual([]);
 },60_000);
 it('--from keeps the stored results and extends them; earlier cases must be tested in the stored part; without --from an existing part is not replaced',async()=>{
  const identity=await identityOf(),out=fresh('conformance'),first=rig();
  expect(await run(first.l,{identity,suite:'conformance',out,only:'KCF02'},first.io)).toBe(0);
  const no=rig();
  expect(await run(no.l,{identity,suite:'conformance',out,from:'KCF05'},no.io)).toBe(1);
  expect(no.calls).toEqual([]);expect(no.lines.join('\n')).toMatch(/FROM_EARLIER_NOT_TESTED.*KCF04/);
  const again=rig();
  await expect(run(again.l,{identity,suite:'conformance',out,only:'KCF02'},again.io)).rejects.toThrow(/OUT_EXISTS/);
  const next=rig(KIT,{abortAt:3});
  expect(await run(next.l,{identity,suite:'conformance',out,from:'KCF04'},next.io)).toBe(1);
  const s=await statuses(out);
  expect(s.KCF02).toBe('evaluated');expect(s.KCF04).toEqual({status:'failed',reason:'OPERATOR_ABORT'});   // not BENCH_ORDER_VIOLATION: KCF02 counted as passed
  expect(s.KCF01).toEqual({status:'not_run',reason:'SUITE_STOPPED_AFTER_KCF04'});
  expect(await clean(out)).toEqual([]);expect(readdirSync(dir).filter(f=>/\.(new|old)-/.test(f))).toEqual([]);
 },180_000);
 it('--from with another session (operator, shaft load or start time) is BENCH_SESSION_CHANGED: nothing spawned, the stored part byte-identical',async()=>{
  const identity=await identityOf(),out=fresh('conformance'),first=rig();
  expect(await run(first.l,{identity,suite:'conformance',out,only:'KCF02'},first.io)).toBe(0);
  const snap=()=>(readdirSync(out,{recursive:true}) as string[]).sort().map(f=>{const p=join(out,f);try{return `${f}:${readFileSync(p,'base64')}`;}catch{return f;}}).join('\n'),before=snap();
  for(const session of [{...SESSION,operator:'Operator B'},{...SESSION,declarations:{...SESSION.declarations,shaftLoad:'marker_disc' as const}},{...SESSION,startedAt:'2026-11-28T09:00:00Z'}]){
   const r=rig(KIT,{session});
   expect(await run(r.l,{identity,suite:'conformance',out,from:'KCF04'},r.io)).toBe(1);
   expect(r.calls).toEqual([]);expect(r.lines.join('\n')).toMatch(/REFUSED BENCH_SESSION_CHANGED/);
   expect(snap()).toBe(before);
  }
 },180_000);
 it('a selected hardware case and a new --from process each require fresh first motion before later torque',async()=>{
  // Drive the hardware flow with a simulated worker and simulated operator throughout, including the E-stop button.
  const identity=await identityOf(),out=fresh('conformance');
  writeFileSync(join(identity,'bench-kit.json'),JSON.stringify(SOEM));await writeManifest(identity);
  const hardwareFlow=()=>{
   const r=rig(KIT,{kitDigest:SOEM.digest});
   const sim=r.io.prompter as {simEvents:Record<string,unknown>[]},asked:string[]=[];
   const io={...r.io,arming:{arm:async(prompt:string)=>{asked.push(prompt.split(':')[0]!);return true;}},
    spawn:async(...args:Parameters<Spawn>)=>withSimEvents(await r.io.spawn(...args),sim.simEvents)};
   return {l:{...r.l,kit:SOEM},io,asked,lines:r.lines};
  };
  const first=hardwareFlow();
  expect(await run(first.l,{identity,suite:'conformance',out,only:'KCF03'},first.io)).toBe(0);
  expect(first.asked).toEqual(['KCF02','KCF04','KCF01','KCF03']);
  const tracking=readFileSync(join(out,'cases/KCF03/case.json'),'utf8');
  const next=hardwareFlow();
  next.io.arming.arm=async prompt=>{
   const id=prompt.split(':')[0]!;next.asked.push(id);
   if(id==='KCF02'){
    expect(existsSync(join(out,'manifest.json'))).toBe(false);
    expect(readdirSync(join(out,'cases'))).toEqual(['KCF03']);
   }
   return id!=='KCF04';
  };
  expect(await run(next.l,{identity,suite:'conformance',out,from:'KCF05'},next.io)).toBe(1);
  expect(next.asked).toEqual(['KCF02','KCF04']);
  expect((await readTrace(join(out,'cases/KCF04'))).meta?.runner).toEqual({status:'not_run',reason:'BENCH_NOT_ARMED'});
  for(const id of ['KCF01','KCF05','KCF07b'])expect((await readTrace(join(out,'cases',id))).ticks).toEqual([]);
  expect(readFileSync(join(out,'cases/KCF03/case.json'),'utf8')).toBe(tracking);expect(await clean(out)).toEqual([]);
  const retry=hardwareFlow();
  expect(await run(retry.l,{identity,suite:'conformance',out,from:'KCF05'},retry.io)).toBe(1);
  expect(retry.asked).toEqual([]);expect(retry.lines.join(' ')).toMatch(/FROM_EARLIER_NOT_TESTED.*KCF04/);
 },180_000);
 it('the arming question says the code arms the whole run and how many torque cases follow without a pause',async()=>{
  const identity=await identityOf(),r=rig(KIT,{abortAt:3}),out=fresh('conformance'),asked:string[]=[];
  const io={...r.io,arming:{arm:async(p:string)=>{asked.push(p);return true;}}};
  expect(await run(r.l,{identity,suite:'conformance',out},io)).toBe(1);
  const n=CONFORMANCE_CASES.filter(c=>c.needsTorque).length;
  expect(asked).toHaveLength(1);expect(n).toBeGreaterThan(1);
  expect(asked[0]).toMatch(/arms the whole run/);expect(asked[0]).toContain(`${n} torque cases follow without a pause`);expect(asked[0]).toMatch(/emergency stop/);
 },120_000);
 it('measure re-runs KCF02, KCF04, KCF01 first in the same session; without an operator KCF04 does not run, the measurement cases stay not_run, no calibration dataset',async()=>{
  const identity=await identityOf(),r=rig(KIT,{answers:null}),out=fresh('measure');
  expect(await run(r.l,{identity,suite:'measure',out},r.io)).toBe(1);
  const s=await statuses(out);
  expect(s.KCF02).toBe('evaluated');expect(s.KCF04).toEqual({status:'not_run',reason:'BENCH_PROMPT_UNAVAILABLE'});expect(s.KCF01).toEqual({status:'not_run',reason:'BENCH_ORDER_VIOLATION'});
  for(const c of MEASURE_CASES)expect(s[c.id]).toEqual({status:'not_run',reason:'BENCH_ORDER_VIOLATION'});
  expect(r.lines.join('\n')).toMatch(/no calibration dataset: no KMS01 trial was tested/);expect(existsSync(join(out,'calibration'))).toBe(false);
 },120_000);
 it('measure with the simulated operator: KCF02, KCF04, KCF01 pass again, the trials run, the dataset is synthetic; the part is clean',async()=>{
  expect(casesOf('measure',{}).map(c=>c.id)).toEqual(['KCF02','KCF04','KCF01',...MEASURE_CASES.map(c=>c.id)]);
  const identity=await identityOf(),r=rig(),out=fresh('measure');
  expect(await run(r.l,{identity,suite:'measure',out},r.io)).toBe(0);
  const s=await statuses(out);
  for(const id of ['KCF02','KCF04','KCF01',...MEASURE_CASES.map(c=>c.id)])expect(s[id],id).toBe('evaluated');
  const sidecar=JSON.parse(readFileSync(join(out,'calibration/sidecar.json'),'utf8')) as {sourceKind:string;generator?:string};
  expect(sidecar.sourceKind).toBe('synthetic');expect(sidecar.generator).toMatch(/simulated slave/);
  expect(await clean(out)).toEqual([]);
 },180_000);
 it('the production case registry and its groups are frozen: no push, splice or assignment',()=>{
  for(const list of [BENCH_CASES,CONFORMANCE_CASES,MEASURE_CASES,SENSOR_CASES]){
   expect(Object.isFrozen(list)).toBe(true);
   expect(()=>{(list as BenchCase[]).push(list[0]!);}).toThrow(TypeError);
   expect(()=>{(list as BenchCase[]).splice(0,1);}).toThrow(TypeError);
   expect(()=>{(list as BenchCase[])[0]=list[1]!;}).toThrow(TypeError);
   expect(()=>{(list[0] as {evaluate:unknown}).evaluate=()=>({status:'tested'});}).toThrow(TypeError);   // the cases themselves too
  }
 });
 it('every case\'s requires and reads are frozen with it; the measurement cases keep their whole first-motion gate',()=>{
  for(const c of BENCH_CASES){
   const req=c.requires as string[],reads=c.reads as string[]|undefined;
   expect(()=>{req.push('X');},c.id).toThrow(TypeError);
   expect(()=>{req.length=0;},c.id).toThrow(TypeError);
   if(reads)expect(()=>{reads.push('X');},c.id).toThrow(TypeError);
  }
  for(const c of MEASURE_CASES)expect(c.requires,c.id).toEqual(['KCF02','KCF04','KCF01']);   // one array is shared by all four: still whole after the attempts
 });
 it('production passes no registry: the scripts call the flow without one, and nothing under scripts or packages/bench mutates BENCH_CASES',()=>{
  const read=(f:string)=>readFileSync(join(ROOT,f),'utf8'),bench=read('scripts/bench.mjs');
  expect([...bench.matchAll(/flow\.(run|sensors|identify|casesOf)\(([^;]*?)\);?$/gm)].map(m=>m[0])).toEqual([
   "flow.identify(l,out,io)","flow.run(l,{identity:resolve(o.identity),suite:o.suite,out,from:o.from,only:o.case},io)","flow.sensors(l,{out,only:o.case},io);"]);
  const files=['scripts/bench.mjs','scripts/record-bench.mjs',...readdirSync(join(ROOT,'packages/bench/src'),{recursive:true}).map(String).filter(f=>f.endsWith('.ts')).map(f=>`packages/bench/src/${f}`)];
  for(const f of files){
   const src=read(f);
   expect(src,f).not.toMatch(/BENCH_CASES\s*(\.\s*(push|splice|pop|shift|unshift|sort|reverse|fill|copyWithin)\b|\[[^\]]*\]\s*=[^=])|as\s+BenchCase\[\]/);
   if(f!=='packages/bench/src/cli-flow.ts')expect(src,f).not.toMatch(/\b(run|sensors|casesOf)\([^)]*\bcases\b/);
  }
 });
 it('a failed torque case stops the suite like a disarmed one, even when evaluate failed it',async()=>{
  const slow=reseal(KIT,k=>{Object.assign(k.simSlave!,{velocityScale:0.8});});   // KCF02, KCF04, KCF01 pass, KCF03 fails on trackingToleranceRadS (evaluate, not the runner)
  const identity=await identityOf(slow),r=rig(slow),out=fresh('conformance');
  expect(await run(r.l,{identity,suite:'conformance',out},r.io)).toBe(1);
  const s=await statuses(out),k3=await readTrace(join(out,'cases/KCF03'));
  for(const id of ['KCF02','KCF04','KCF01','KCF03'])expect(s[id],id).toBe('evaluated');expect(k3.meta?.runner).toBeUndefined();
  for(const c of CONFORMANCE_CASES.slice(4)){
   expect(s[c.id]).toEqual({status:'not_run',reason:'SUITE_STOPPED_AFTER_KCF03'});   // a code without spaces; the free-text reason is beside it
   expect((await readTrace(join(out,'cases',c.id))).meta?.stoppedBy).toEqual({caseId:'KCF03',reason:expect.stringMatching(/^trackingToleranceRadS exceeded/) as string});
  }
  expect(r.lines.join('\n')).toMatch(/The suite stopped after KCF03 \(trackingToleranceRadS exceeded/);expect(r.lines.join('\n')).toMatch(/--from KCF03/);
 },180_000);
 it('a suite whose every case is tested says no stop (review fdfc4f74: "stopped after KCF07b (null)")',async()=>{
  const identity=await identityOf(),r=rig(),out=fresh('conformance');
  expect(await run(r.l,{identity,suite:'conformance',out},r.io)).toBe(0);
  expect(r.lines.join('\n')).toMatch(/cases tested/);expect(r.lines.join('\n')).not.toMatch(/The suite stopped after|null\)/);
 },180_000);
 it('torque needs a clean identity: a KID case failed or not_run refuses the run before any worker, listing them',async()=>{
  const failed=await identityOf(KIT,{summary:x=>{x.objects=x.objects.filter(o=>!/6064/i.test(o.index));},code:1});
  let r=rig();
  expect(await run(r.l,{identity:failed,suite:'conformance',out:fresh('conformance'),only:'KCF02'},r.io)).toBe(1);
  expect(r.calls).toEqual([]);expect(r.lines.join('\n')).toMatch(/BENCH_IDENTITY_NOT_CLEAN: KID03 failed OBJECT_NOT_IN_DESCRIPTION/);
  const blind=reseal(KIT,k=>{Object.assign(k.simSlave!,{strings:{}});});
  const notRun=await identityOf(blind,{code:1});r=rig(blind);
  expect(await run(r.l,{identity:notRun,suite:'conformance',out:fresh('conformance'),only:'KCF02'},r.io)).toBe(1);
  expect(r.calls).toEqual([]);expect(r.lines.join('\n')).toMatch(/BENCH_IDENTITY_NOT_CLEAN: KID02 not_run FIRMWARE_NOT_READ/);
 },120_000);
});

describe('the calibration dataset of a measure part',()=>{
 it('sourceKind follows the stored worker backend: synthetic with a generator on sim, measured only on soem (exportCalibration refuses measured from the simulated bus)',async()=>{
  expect(calibrationKind('sim')).toBe('synthetic');expect(calibrationKind('soem')).toBe('measured');expect(calibrationKind(undefined)).toBeNull();
  const w=await spawnBenchWorker({role:'bus',python:PY,kitPath:join(FIXTURES,'kit-sim-v1.json'),bus:'sim',readOnly:false,sessionId:'c',deadlinesMs:{step:5000}});workers.push(w);
  const describe=(await w.request('describe',{},0)).result!,{scan}=await startBenchSession(w);
  const ctx={worker:w,kit:KIT,policy:POLICY,clock:fakeClock(),arming:{arm:async()=>true},passed:new Set(['KCF02','KCF04','KCF01']),abort:new AbortController().signal};
  const results=[{caseId:'KMS01',...await runCase(MEASURE_CASES[0]!,ctx)}],data={session:SESSION,kit:KIT,policy:POLICY,results};
  expect(results[0]!.verdict.status).toBe('tested');
  const part=fresh('measure');await writeBenchPart(part,'measure',{...data,extra:{...sessionExtra(describe,scan),describe}});
  expect(await writeCalibration(part,data)).toEqual({line:expect.stringMatching(/calibration dataset \(synthetic\)/) as string});
  const sidecar=JSON.parse(readFileSync(join(part,'calibration/sidecar.json'),'utf8')) as {sourceKind:string;generator?:string;attestation?:unknown;configDigest:string};
  expect(sidecar).toMatchObject({sourceKind:'synthetic',configDigest:KIT.digest});expect(sidecar.generator).toMatch(/simulated slave/);expect(sidecar.attestation).toBeUndefined();
  // the stored backend, not the kit, decides: a part that says soem on a sim kit gets no dataset
  const soem=fresh('measure');await writeBenchPart(soem,'measure',{...data,extra:{...sessionExtra(describe,scan),describe:{...describe,backend:'soem'}}});
  // an export that throws is a failure with its code (the session exits 1), and nothing is left under calibration/
  expect(await writeCalibration(soem,data)).toEqual({line:expect.stringMatching(/calibration dataset export FAILED: SYNTHETIC_CANNOT_BE_MEASURED/) as string,error:'SYNTHETIC_CANNOT_BE_MEASURED'});
  expect(existsSync(join(soem,'calibration'))).toBe(false);
 },120_000);
});

describe('sensors',()=>{
 it('the sensors suite keeps going after a failed case (no torque)',async()=>{
  const r=rig(reseal(SENSOR_KIT,k=>{Object.assign(k.simSlave!,{sensorCorruptEvery:10});})),out=fresh('sensors');
  expect(await sensors(r.l,{out},r.io)).toBe(1);
  const s=await statuses(out);
  expect(s.KSN01).toBe('evaluated');expect(Object.keys(s).sort()).toEqual(SENSOR_CASES.map(c=>c.id).sort());
  expect(Object.values(s).some(x=>/SUITE_STOPPED/.test(JSON.stringify(x)))).toBe(false);
  expect((await readTrace(join(out,'cases/KSN05'))).ticks.length).toBeGreaterThan(0);   // ran after KSN01 failed
 },180_000);
 it('the sensors worker read-only, never armed even with an arming that would say yes, no enable sent; the sensors part written',async()=>{
  const r=rig(SENSOR_KIT,{arm:true}),out=fresh('sensors');
  expect(await sensors(r.l,{out,only:SENSOR_CASES[0]!.id},r.io)).toBe(0);
  expect(r.calls).toEqual([{role:'sensors',readOnly:true}]);
  const t=await readTrace(join(out,'cases',SENSOR_CASES[0]!.id));
  expect(t.lidar!.length).toBeGreaterThan(0);expect(t.imu!.length).toBeGreaterThan(0);
  expect(t.ticks.length).toBeGreaterThan(0);expect(t.ticks.every(x=>!x.armed&&!x.driveCommands.length&&!x.feedback.length&&!x.vendor.length)).toBe(true);
  expect(t.cycles).toEqual([]);
  expect(await statuses(out)).toEqual({[SENSOR_CASES[0]!.id]:'evaluated'});expect(await clean(out)).toEqual([]);
 },120_000);
});

// P6 (plan 02): each part keeps the source state, the machine and the workers that ran it, taken when the part is written; a continuation (--from) keeps the
// part's provenance only if nothing changed; the parts the CLI wrote assemble and read back.
describe('part provenance through the CLI flow (P6)',()=>{
 const prov=(d:string,kind:string)=>(JSON.parse(readFileSync(join(d,`${kind}.json`),'utf8')) as {provenance?:{sourceCommit:string;sourceDirty:boolean;machineSha256:string;workers:{role:string;kitSha256:string}[]}}).provenance;
 it('identify, run and sensors write their parts with the source state of that moment and the workers of their roles; the three assemble and read back',async()=>{
  const i=rig(SENSOR_KIT),identity=fresh('identity');expect(await identify(i.l,identity,i.io)).toBe(0);
  expect(i.sourceAsked).toEqual([i.ops.length]);   // asked once, after the worker closed: when the part is written
  expect(prov(identity,'identity')).toMatchObject({sourceCommit:'abc1234',sourceDirty:false,workers:[{role:'bus',kitSha256:i.l.kitSha256}]});
  const r=rig(SENSOR_KIT),conformance=fresh('conformance');expect(await run(r.l,{identity,suite:'conformance',out:conformance,only:'KCF02'},r.io)).toBe(0);
  expect(prov(conformance,'conformance')!.workers.map(w=>w.role)).toEqual(['bus']);
  const s=rig(SENSOR_KIT),sensorsOut=fresh('sensors');expect(await sensors(s.l,{out:sensorsOut,only:SENSOR_CASES[0]!.id},s.io)).toBe(0);
  expect(prov(sensorsOut,'sensors')!.workers.map(w=>w.role)).toEqual(['sensors']);
  const out=fresh('record'),rec=await assembleBenchRecord({identity,conformance,sensors:sensorsOut},out,{candidateId:'flow',sourceCommit:'abc1234'});
  expect(rec.parts.conformance!.provenance!.machineSha256).toBe(prov(identity,'identity')!.machineSha256);
  expect(await verifyBenchRecord(out)).toEqual({ok:true,issues:[]});
 },180_000);
 it('a part written from a dirty tree records it, and does not assemble (PART_SOURCE_DIRTY)',async()=>{
  const i=rig(KIT,{source:{sourceCommit:'abc1234',sourceDirty:true}}),identity=fresh('identity');expect(await identify(i.l,identity,i.io)).toBe(0);
  expect(prov(identity,'identity')!.sourceDirty).toBe(true);
  await expect(assembleBenchRecord({identity},fresh('record'),{candidateId:'x',sourceCommit:'abc1234'})).rejects.toMatchObject({code:'PART_SOURCE_DIRTY'});
 },60_000);
 it('--from after the source changed, or on a part without provenance, is BENCH_PROVENANCE_CHANGED: nothing spawned, the stored part byte-identical',async()=>{
  const identity=await identityOf(),out=fresh('conformance'),first=rig();
  expect(await run(first.l,{identity,suite:'conformance',out,only:'KCF02'},first.io)).toBe(0);
  const snap=()=>(readdirSync(out,{recursive:true}) as string[]).sort().map(f=>{const p=join(out,f);try{return `${f}:${readFileSync(p,'base64')}`;}catch{return f;}}).join('\n'),before=snap();
  for(const source of [{sourceCommit:'def5678',sourceDirty:false},{sourceCommit:'abc1234',sourceDirty:true}]){
   const r=rig(KIT,{source});
   expect(await run(r.l,{identity,suite:'conformance',out,from:'KCF04'},r.io)).toBe(1);
   expect(r.calls).toEqual([]);expect(r.lines.join('\n')).toMatch(/REFUSED BENCH_PROVENANCE_CHANGED/);expect(snap()).toBe(before);
  }
  const legacy=fresh('conformance');cpSync(out,legacy,{recursive:true});
  const x=JSON.parse(readFileSync(join(legacy,'conformance.json'),'utf8')) as Record<string,unknown>;delete x.provenance;writeFileSync(join(legacy,'conformance.json'),JSON.stringify(x,null,1));await writeManifest(legacy);
  const r=rig();expect(await run(r.l,{identity,suite:'conformance',out:legacy,from:'KCF04'},r.io)).toBe(1);
  expect(r.calls).toEqual([]);expect(r.lines.join('\n')).toMatch(/REFUSED BENCH_PROVENANCE_CHANGED.*before P6/);
 },180_000);
});

// P7 (plan 02): the lock the worker reports is the lock file's sha256 (both roles); a kit on an electrical design carries its device ids into KID02 and the record;
// a read the slave aborts keeps the rest of the scan.
describe('lock, electrical design and per-object reads through the CLI flow (P7)',()=>{
 const LOCK=createHash('sha256').update(readFileSync(new URL('../../robotics/bench/requirements.lock',import.meta.url))).digest('hex');
 const HW_A=JSON.parse(readFileSync(new URL('../../robotics/catalog/electrical/serve-hw-a-v1.json',import.meta.url),'utf8')) as {id:string;revision:number;digest:string};
 const reseal=(edit:(k:BenchKitV1)=>void)=>{const {digest:_,...k}=structuredClone(KIT);void _;edit(k as BenchKitV1);return sealBench<BenchKitV1>(k);};
 it('describe reports the lock file\'s sha256; another lock in either role is BENCH_LOCK_CHANGED before the scan',async()=>{
  const ok=rig(),out=fresh('identity');expect(await identify(ok.l,out,ok.io)).toBe(0);
  expect((JSON.parse(readFileSync(join(out,'identity.json'),'utf8')) as {worker:{lockSha256:string}}).worker.lockSha256).toBe(LOCK);
  for(const lockDigest of [{bus:'0'.repeat(64)},{bus:null}]){
   const r=rig(KIT,{lockDigest});expect(await identify(r.l,fresh('identity'),r.io)).toBe(1);
   expect(r.lines.join('\n')).toMatch(/BENCH_LOCK_CHANGED/);expect(r.ops).not.toContain('bus:scan');
  }
  const s=rig(SENSOR_KIT,{lockDigest:{sensors:'1'.repeat(64)}});expect(await sensors(s.l,{out:fresh('sensors'),only:SENSOR_CASES[0]!.id},s.io)).toBe(1);
  expect(s.lines.join('\n')).toMatch(/BENCH_LOCK_CHANGED/);expect(s.ops).not.toContain('bus:start');
 },120_000);
 it('a kit on serve-hw-a-v1: KID02 under the drive ids, the record\'s devices carry them with the firmware; another digest is refused before any worker',async()=>{
  const kit=reseal(k=>{k.electricalDesign={id:HW_A.id,revision:HW_A.revision,digest:HW_A.digest};}),r=rig(kit),identity=fresh('identity');
  expect(await identify(r.l,identity,r.io)).toBe(0);
  expect(r.lines.join('\n')).toMatch(/KID02 tested/);
  const out=fresh('record'),rec=await assembleBenchRecord({identity},out,{candidateId:'p7',sourceCommit:'abc1234'});
  expect(rec.devices.map(d=>[d.deviceId,d.firmware])).toEqual([['drive-left','SIM-FW 1.0.0'],['drive-right','SIM-FW 1.0.0']]);
  expect(await verifyBenchRecord(out)).toEqual({ok:true,issues:[]});
  const bad=rig(reseal(k=>{k.electricalDesign={id:HW_A.id,revision:HW_A.revision,digest:'0'.repeat(64)};}));
  await expect(identify(bad.l,fresh('identity'),bad.io)).rejects.toMatchObject({code:'ELECTRICAL_DESIGN_MISMATCH'});expect(bad.calls).toEqual([]);
  const unknown=rig(reseal(k=>{k.electricalDesign={id:'no-such-design',revision:1,digest:HW_A.digest};}));
  await expect(identify(unknown.l,fresh('identity'),unknown.io)).rejects.toMatchObject({code:'ELECTRICAL_DESIGN_NOT_FOUND'});expect(unknown.calls).toEqual([]);
 },120_000);
 it('a kit without a design: the record\'s devices are the axes with their firmware, never a made-up device id',async()=>{
  const r=rig(),identity=fresh('identity');expect(await identify(r.l,identity,r.io)).toBe(0);
  const rec=await assembleBenchRecord({identity},fresh('record'),{candidateId:'p7',sourceCommit:'abc1234'});
  expect(rec.devices.map(d=>[d.deviceId,d.firmware])).toEqual([['amr-1/wheel-left','SIM-FW 1.0.0'],['amr-1/wheel-right','SIM-FW 1.0.0']]);
 },60_000);
 it('slave 2 aborts two reads: identify writes the part with slave 1 complete and slave 2\'s errors; KID02/KID03 not_run naming them',async()=>{
  const r=rig(reseal(k=>{k.simSlave!.sdoAbort=[{position:2,object:'100A:00'},{position:2,object:'6502:00'}];})),out=fresh('identity');
  expect(await identify(r.l,out,r.io)).toBe(1);
  const x=JSON.parse(readFileSync(join(out,'identity.json'),'utf8')) as {slaves:{readErrors?:Record<string,string>;objects:Record<string,number>}[]};
  expect(x.slaves[0]!.readErrors).toBeUndefined();expect(Object.keys(x.slaves[1]!.readErrors!).sort()).toEqual(['100A:00','6502:00']);
  expect(Object.hasOwn(x.slaves[1]!.objects,'6041:00')).toBe(true);
  expect(r.lines.join('\n')).toMatch(/KID02 not_run FIRMWARE_NOT_READ amr-1\/wheel-right \(BENCH_SDO_ABORT/);
  expect(r.lines.join('\n')).toMatch(/KID03 not_run OBJECT_NOT_READ amr-1\/wheel-right 6502:00 \(BENCH_SDO_ABORT/);
 },60_000);
});

// P6 --from (review cbc3b36b resume/result.json): a stored case is kept only on the identity it ran on. Before any worker: source, tree state, machine, the kit
// bytes and the lock file against the part's provenance; after describe, before scan, configure and start: each role's worker (protocol, version, backend, Python,
// pysoem, lock, kit bytes). A mismatch refuses and leaves every byte of the stored part as it was.
describe('--from keeps a stored case only on the identity it ran on (P6, review cbc3b36b)',()=>{
 const snap=(out:string)=>(readdirSync(out,{recursive:true}) as string[]).sort().map(f=>{const p=join(out,f);try{return `${f}:${readFileSync(p,'base64')}`;}catch{return f;}}).join('\n');
 const stored=async()=>{const identity=await identityOf(),out=fresh('conformance'),first=rig();expect(await run(first.l,{identity,suite:'conformance',out,only:'KCF02'},first.io)).toBe(0);return {identity,out};};
 it('the same kit document in other bytes (the review\'s case): BENCH_PROVENANCE_CHANGED before any worker, the part byte-identical',async()=>{
  const {identity,out}=await stored(),before=snap(out),r=rig(KIT,{kitBytes:t=>`${t}\n`});
  expect(r.l.kitSha256).not.toBe(rig().l.kitSha256);
  expect(await run(r.l,{identity,suite:'conformance',out,from:'KCF04'},r.io)).toBe(1);
  expect(r.calls).toEqual([]);expect(r.lines.join('\n')).toMatch(/REFUSED BENCH_PROVENANCE_CHANGED: .*kitSha256/);expect(snap(out)).toBe(before);
 },120_000);
 it('a part whose recorded lock is not the lock file now: refused before any worker',async()=>{
  const {identity,out}=await stored();
  const f=join(out,'conformance.json'),x=JSON.parse(readFileSync(f,'utf8')) as {provenance:{workers:{lockSha256:string}[]}};
  x.provenance.workers[0]!.lockSha256='0'.repeat(64);writeFileSync(f,JSON.stringify(x,null,1));await writeManifest(out);
  const before=snap(out),r=rig();expect(await run(r.l,{identity,suite:'conformance',out,from:'KCF04'},r.io)).toBe(1);
  expect(r.calls).toEqual([]);expect(r.lines.join('\n')).toMatch(/REFUSED BENCH_PROVENANCE_CHANGED: .*lockSha256/);expect(snap(out)).toBe(before);
 },120_000);
 it.each([['version','9.9.9'],['python','3.0.0'],['pysoem','1.1.14'],['protocol','mekoniq-bench/2'],['backend','soem']] as const)('a bus worker that reports another %s: refused after describe, before scan, configure and start; the part byte-identical',async(field,value)=>{
  const {identity,out}=await stored(),before=snap(out),r=rig(KIT,{describe:{bus:{[field]:value}}});
  expect(await run(r.l,{identity,suite:'conformance',out,from:'KCF04'},r.io)).toBe(1);
  expect(r.ops).toContain('bus:describe');for(const op of ['bus:scan','bus:configure','bus:start','bus:step'])expect(r.ops).not.toContain(op);
  expect(r.lines.join('\n')).toMatch(new RegExp(`BENCH_PROVENANCE_CHANGED.*${field}`));expect(snap(out)).toBe(before);
 },120_000);
 it('the same identity: --from continues, the stored case is kept byte for byte with its provenance; the part assembles and verifies',async()=>{
  const {identity,out}=await stored(),kcf02=snap(join(out,'cases/KCF02')),prov=JSON.parse(readFileSync(join(out,'conformance.json'),'utf8')).provenance as {workers:unknown[];sourceCommit:string};
  const r=rig();expect(await run(r.l,{identity,suite:'conformance',out,from:'KCF04'},r.io)).toBe(0);
  expect(snap(join(out,'cases/KCF02'))).toBe(kcf02);
  const now=JSON.parse(readFileSync(join(out,'conformance.json'),'utf8')).provenance as typeof prov;
  expect(now.workers).toEqual(prov.workers);expect(now.sourceCommit).toBe(prov.sourceCommit);
  const rec=fresh('record');await assembleBenchRecord({identity,conformance:out},rec,{candidateId:'from',sourceCommit:'abc1234'});
  expect(await verifyBenchRecord(rec)).toEqual({ok:true,issues:[]});
 },180_000);
});

// P7 to the checklist (review cbc3b36b pdo.json, r5.json): an unread PDO map stops the run at the identity check; the R5 checklist rows of the kit's electrical design
// (compiled from the digest-checked file) go into the identity part and the record's closures, each row by its own device; nothing for a kit without a design.
describe('PDO maps and R5 checklist rows through the CLI flow (P7, review cbc3b36b)',()=>{
 const HW_A=JSON.parse(readFileSync(new URL('../../robotics/catalog/electrical/serve-hw-a-v1.json',import.meta.url),'utf8')) as {id:string;revision:number;digest:string};
 const reseal=(edit:(k:BenchKitV1)=>void)=>{const {digest:_,...k}=structuredClone(KIT);void _;edit(k as BenchKitV1);return sealBench<BenchKitV1>(k);};
 const hwA=()=>reseal(k=>{k.electricalDesign={id:HW_A.id,revision:HW_A.revision,digest:HW_A.digest};});
 it('slave 2\'s 1600:00 aborts: the identity part keeps slave 2\'s other reads and the error; KID04 failed; run refuses before any worker',async()=>{
  const kit=reseal(k=>{k.simSlave!.sdoAbort=[{position:2,object:'1600:00'}];}),r=rig(kit),identity=fresh('identity');
  expect(await identify(r.l,identity,r.io)).toBe(1);
  const x=JSON.parse(readFileSync(join(identity,'identity.json'),'utf8')) as {slaves:{rxPdo:unknown;txPdo:unknown;readErrors?:Record<string,string>;strings?:Record<string,string>}[]};
  expect(x.slaves[1]!.rxPdo).toBeNull();expect(x.slaves[1]!.txPdo).toEqual(x.slaves[0]!.txPdo);expect(Object.keys(x.slaves[1]!.readErrors!)).toEqual(['1600:00']);
  expect(x.slaves[1]!.strings?.['100A:00']).toBe('SIM-FW 1.0.0');
  expect(r.lines.join('\n')).toMatch(/KID04 failed PDO_SNAPSHOT_MISSING amr-1\/wheel-right 1600:00 \(BENCH_SDO_ABORT/);
  const run2=rig(kit);expect(await run(run2.l,{identity,suite:'conformance',out:fresh('conformance'),only:'KCF02'},run2.io)).toBe(1);
  expect(run2.calls).toEqual([]);expect(run2.lines.join('\n')).toMatch(/REFUSED BENCH_IDENTITY_NOT_CLEAN: KID04 failed PDO_SNAPSHOT_MISSING/);
 },120_000);
 it('serve-hw-a-v1: every unverified row of the compiled design in the identity part and the record; firmware rows by device; the rest not_measured',async()=>{
  const r=rig(hwA()),identity=fresh('identity');expect(await identify(r.l,identity,r.io)).toBe(0);
  const x=JSON.parse(readFileSync(join(identity,'identity.json'),'utf8')) as {checks:{ruleId:string;path:string}[];electrical:{design:unknown;bundleDigest:string}};
  expect(x.electrical.design).toEqual({id:HW_A.id,revision:HW_A.revision,digest:HW_A.digest});expect(x.electrical.bundleDigest).toMatch(/^[0-9a-f]{64}$/);
  expect(x.checks).toHaveLength(48);
  const rec=await assembleBenchRecord({identity},fresh('record'),{candidateId:'r5',sourceCommit:'abc1234'});
  expect(rec.closures).toHaveLength(48);
  const by=(p:string)=>rec.closures.find(c=>c.path===p);
  expect(by('/devices/drive-left')).toEqual({ruleId:'UNVERIFIED_FIRMWARE',path:'/devices/drive-left',result:'confirmed',caseId:'KID02',observed:'SIM-FW 1.0.0'});
  expect(by('/devices/drive-right')).toMatchObject({result:'confirmed',observed:'SIM-FW 1.0.0'});
  expect(by('/devices/controller')).toEqual({ruleId:'UNVERIFIED_FIRMWARE',path:'/devices/controller',result:'not_measured',caseId:'KID02',observed:null});
  expect(rec.closures.filter(c=>c.ruleId!=='UNVERIFIED_FIRMWARE').every(c=>c.result==='not_measured'&&c.caseId===null&&c.observed===null)).toBe(true);
  expect(new Set(rec.closures.map(c=>c.ruleId))).toEqual(new Set(['UNVERIFIED_FIRMWARE','UNVERIFIED_ASSUMED_SOURCE','UNVERIFIED_PRICE']));
  expect(rec.externalGates).toEqual({'G-SAFE1':{status:'blocked_external',accepted:false}});expect(rec.accepted).toBe(false);
 },120_000);
 it('a kit without a design: no checklist rows, no closures',async()=>{
  const r=rig(),identity=fresh('identity');expect(await identify(r.l,identity,r.io)).toBe(0);
  expect((JSON.parse(readFileSync(join(identity,'identity.json'),'utf8')) as {checks:unknown[]}).checks).toEqual([]);
  expect((await assembleBenchRecord({identity},fresh('record'),{candidateId:'none',sourceCommit:'abc1234'})).closures).toEqual([]);
 },60_000);
 it('an identity part whose rows are not of the kit\'s design (or rows on a kit without one): ELECTRICAL_DESIGN_MISMATCH at assembly',async()=>{
  const r=rig(hwA()),identity=fresh('identity');expect(await identify(r.l,identity,r.io)).toBe(0);
  const f=join(identity,'identity.json'),x=JSON.parse(readFileSync(f,'utf8')) as {electrical:{design:{digest:string}}};
  x.electrical.design.digest='0'.repeat(64);writeFileSync(f,JSON.stringify(x,null,1));await writeManifest(identity);
  await expect(assembleBenchRecord({identity},fresh('record'),{candidateId:'x',sourceCommit:'abc1234'})).rejects.toMatchObject({code:'ELECTRICAL_DESIGN_MISMATCH'});
  const n=rig(),plain=fresh('identity');expect(await identify(n.l,plain,n.io)).toBe(0);
  const g=join(plain,'identity.json'),y=JSON.parse(readFileSync(g,'utf8')) as {checks:unknown[]};
  y.checks=[{ruleId:'UNVERIFIED_PRICE',path:'/bom/x',detail:'x'}];writeFileSync(g,JSON.stringify(y,null,1));await writeManifest(plain);
  await expect(assembleBenchRecord({identity:plain},fresh('record'),{candidateId:'x',sourceCommit:'abc1234'})).rejects.toMatchObject({code:'ELECTRICAL_DESIGN_MISMATCH'});
 },120_000);
 // review 0f936134: the design ref alone was checked; a part missing one of the 48 rows, or with another bundle digest, assembled and read back.
 const TAMPERS:[string,(x:{checks:unknown[];electrical:{bundleDigest:string}})=>void][]=[
  ['one of the 48 rows dropped',x=>{x.checks.splice(17,1);}],['another bundle digest',x=>{x.electrical.bundleDigest='0'.repeat(64);}],
  ['a row\'s detail changed',x=>{(x.checks[3] as {detail:string}).detail='edited';}],
  // review fdfc4f74 current-hwa-missing-checklist: a part of worker 1.7.0 without `electrical` and without rows was read as data from before the rows
  ['electrical and all 48 rows removed',x=>{delete (x as {electrical?:unknown}).electrical;x.checks=[];}]];
 it.each(TAMPERS)('%s: ELECTRICAL_DESIGN_MISMATCH at assembly and, in a consistently re-sealed record, at readback',async(_,edit)=>{
  const r=rig(hwA()),identity=fresh('identity');expect(await identify(r.l,identity,r.io)).toBe(0);
  const rec=fresh('record');await assembleBenchRecord({identity},rec,{candidateId:'ok',sourceCommit:'abc1234'});
  const f=join(identity,'identity.json'),x=JSON.parse(readFileSync(f,'utf8'));edit(x);writeFileSync(f,JSON.stringify(x,null,1));await writeManifest(identity);
  await expect(assembleBenchRecord({identity},fresh('record'),{candidateId:'x',sourceCommit:'abc1234'})).rejects.toMatchObject({code:'ELECTRICAL_DESIGN_MISMATCH'});
  // the same edit inside the good record, every manifest, the part's manifest sha, closures and artifacts recomputed: only the design check can see it
  cpSync(f,join(rec,'identity','identity.json'));await writeManifest(join(rec,'identity'));
  const rf=join(rec,'bench-record.json'),doc=JSON.parse(readFileSync(rf,'utf8'));
  doc.parts.identity.manifestSha256=createHash('sha256').update(readFileSync(join(rec,'identity','manifest.json'))).digest('hex');
  if(doc.closures.length!==x.checks.length)doc.closures.splice(x.checks.length?17:0,x.checks.length?1:doc.closures.length);   // closures follow the rows in order
  rmSync(rf);doc.artifacts=(await writeManifest(rec)).filter(a=>a.path!=='manifest.json');writeFileSync(rf,JSON.stringify(doc,null,1));await writeManifest(rec);
  const v=await verifyBenchRecord(rec);expect(v.ok).toBe(false);expect(v.issues).toEqual([{code:'ELECTRICAL_DESIGN_MISMATCH',path:'identity/identity.json'}]);
 },120_000);
});

// P9 (plan 02): a case is on disk, read back, when it ends, and leaves memory; the part's manifest is written when the session closes. A copy of the part taken
// at a case's start line is what a CLI killed at that moment leaves (the next case has written nothing): its finished cases read back, the case running is in
// no form on disk, the part does not assemble, and --from continues it only on the identity it ran on.
describe('each case on disk when it ends; an interrupted part (P9)',()=>{
 const snap=(out:string)=>(readdirSync(out,{recursive:true}) as string[]).sort().map(f=>{const p=join(out,f);try{return `${f}:${readFileSync(p,'base64')}`;}catch{return f;}}).join('\n');
 const caseDirs=(out:string)=>existsSync(join(out,'cases'))?readdirSync(join(out,'cases')).sort():[];
 const PRE5=['KCF01','KCF02','KCF03','KCF04'];   // the cases before KCF05 (K09 order: KCF02, KCF04, KCF01, KCF03), as a sorted directory listing
 /** The conformance suite; at each `<id> ...` line: the case dirs and whether the manifest exists, and a copy of the part as of that line. */
 async function interrupted(){
  const identity=await identityOf(),out=fresh('conformance'),r=rig(),seen:{id:string;dirs:string[];manifest:boolean;copy:string}[]=[];
  const log=r.io.log;r.io.log=x=>{log(x);const m=/^(KCF\w+) \.\.\.$/.exec(x);if(!m)return;const copy=fresh('killed');if(existsSync(out))cpSync(out,copy,{recursive:true});
   seen.push({id:m[1]!,dirs:caseDirs(out),manifest:existsSync(join(out,'manifest.json')),copy});};
  const code=await run(r.l,{identity,suite:'conformance',out},r.io);
  return {identity,out,r,seen,code};
 }
 it('every finished case is on disk before the next one starts, the running one is not, and the manifest only at the end',async()=>{
  const {out,seen}=await interrupted(),ids=CONFORMANCE_CASES.map(c=>c.id);
  expect(seen.length).toBeGreaterThan(2);
  for(const [i,s] of seen.entries()){expect(s.dirs,s.id).toEqual(ids.slice(0,i).sort());expect(s.manifest,s.id).toBe(false);}
  expect(await clean(out)).toEqual([]);expect(caseDirs(out)).toEqual([...ids].sort());
 },180_000);
 it('the part a kill leaves at KCF05\'s start: KCF02, KCF04, KCF01, KCF03 read back tested, nothing of KCF05, no manifest; it does not assemble',async()=>{
  const {identity,seen}=await interrupted(),k=seen.find(s=>s.id==='KCF05')!.copy;
  expect(caseDirs(k)).toEqual(PRE5);expect(existsSync(join(k,'manifest.json'))).toBe(false);
  for(const id of PRE5)expect(verdictOf(benchCase(id)!,await readTrace(join(k,'cases',id)),KIT,POLICY).status,id).toBe('tested');
  await expect(assembleBenchRecord({identity,conformance:k},fresh('record'),{candidateId:'killed',sourceCommit:'abc1234'})).rejects.toMatchObject({code:'PART_MANIFEST_MISMATCH'});
 },180_000);
 it('--from KCF05 on it: the same identity continues (KCF02, KCF04, KCF01, KCF03 kept byte for byte), the part assembles and verifies; another identity is refused, the part byte-identical',async()=>{
  const {identity,seen}=await interrupted(),k=seen.find(s=>s.id==='KCF05')!.copy,before=snap(k),kept=PRE5.map(id=>snap(join(k,'cases',id)));
  for(const o of [{describe:{bus:{version:'9.9.9'}}},{kitBytes:(t:string)=>`${t}\n`},{source:{sourceCommit:'def5678',sourceDirty:false}}]){
   const r=rig(KIT,o);expect(await run(r.l,{identity,suite:'conformance',out:k,from:'KCF05'},r.io)).toBe(1);
   expect(r.lines.join('\n')).toMatch(/REFUSED BENCH_PROVENANCE_CHANGED/);expect(r.ops).not.toContain('bus:scan');expect(snap(k)).toBe(before);
  }
  const r=rig();expect(await run(r.l,{identity,suite:'conformance',out:k,from:'KCF05'},r.io)).toBe(0);
  expect(r.lines.join('\n')).toMatch(/no manifest.*interrupted/);
  expect(PRE5.map(id=>snap(join(k,'cases',id)))).toEqual(kept);
  expect(await clean(k)).toEqual([]);
  const rec=fresh('record');await assembleBenchRecord({identity,conformance:k},rec,{candidateId:'resumed',sourceCommit:'abc1234'});
  expect(await verifyBenchRecord(rec)).toEqual({ok:true,issues:[]});
 },240_000);
 /** A --from run whose output is copied at each `<id> ...` line: what a kill at that moment leaves. */
 async function continued(out:string,from:string,identity:string){
  const r=rig(),seen:Record<string,string>={},log=r.io.log;
  r.io.log=x=>{log(x);const m=/^(KCF\w+) \.\.\.$|^(KCF07b) tested$/.exec(x);if(m){const c=fresh('killed');cpSync(out,c,{recursive:true});seen[m[1]??`${m[2]}-done`]=c;}};
  const code=await run(r.l,{identity,suite:'conformance',out,from},r.io);
  return {code,seen,r};
 }
 const siblings=(out:string)=>readdirSync(join(out,'..')).filter(f=>f.startsWith(`${out.split('/').at(-1)}.`));
 it('killed twice (review fdfc4f74 resume-twice): --from KCF03 killed after KCF03 ended, then --from KCF05 on the same --out continues, every case before it byte for byte',async()=>{
  const {identity,seen}=await interrupted(),k=seen.find(s=>s.id==='KCF03')!.copy,kcf02=snap(join(k,'cases','KCF02'));
  const second=await continued(k,'KCF03',identity),k2=second.seen.KCF05!;   // the part as a kill at KCF05's start leaves it
  expect(siblings(k)).toEqual([]);
  expect(caseDirs(k2)).toEqual(PRE5);expect(existsSync(join(k2,'manifest.json'))).toBe(false);expect(snap(join(k2,'cases','KCF02'))).toBe(kcf02);
  const kcf03=snap(join(k2,'cases','KCF03')),r=rig();
  expect(await run(r.l,{identity,suite:'conformance',out:k2,from:'KCF05'},r.io)).toBe(0);
  expect(r.lines.join('\n')).toMatch(/Its 4 finished case/);
  expect(snap(join(k2,'cases','KCF02'))).toBe(kcf02);expect(snap(join(k2,'cases','KCF03'))).toBe(kcf03);expect(await clean(k2)).toEqual([]);
  const rec=fresh('record');await assembleBenchRecord({identity,conformance:k2},rec,{candidateId:'twice',sourceCommit:'abc1234'});
  expect(await verifyBenchRecord(rec)).toEqual({ok:true,issues:[]});
 },300_000);
 it('a --from on a complete part killed mid-way, or after its last case before the manifest: an interrupted part that --from continues; nothing beside the part',async()=>{
  const {identity,out}=await interrupted(),kcf02=snap(join(out,'cases','KCF02'));
  const {seen,code}=await continued(out,'KCF03',identity);expect(code).toBe(0);expect(siblings(out)).toEqual([]);
  const mid=seen.KCF05!,end=seen['KCF07b-done']!;
  expect(caseDirs(mid)).toEqual(PRE5);expect(existsSync(join(mid,'manifest.json'))).toBe(false);   // the stored KCF05.. went with the continuation
  expect(caseDirs(end)).toEqual(CONFORMANCE_CASES.map(c=>c.id).sort());expect(existsSync(join(end,'manifest.json'))).toBe(false);
  await expect(assembleBenchRecord({identity,conformance:end},fresh('record'),{candidateId:'x',sourceCommit:'abc1234'})).rejects.toMatchObject({code:'PART_MANIFEST_MISMATCH'});
  for(const [k,from] of [[mid,'KCF05'],[end,'KCF07b']] as const){
   const r=rig();expect(await run(r.l,{identity,suite:'conformance',out:k,from},r.io),from).toBe(0);
   expect(snap(join(k,'cases','KCF02'))).toBe(kcf02);expect(await clean(k)).toEqual([]);
  }
 },300_000);
 it('an interrupted part with a .partial case left by the kill: the case is not kept, the directory is gone after the continuation',async()=>{
  const {identity,seen}=await interrupted(),k=seen.find(s=>s.id==='KCF05')!.copy;
  cpSync(join(k,'cases','KCF03'),join(k,'cases','.KCF05.partial'),{recursive:true});
  const before=snap(k),bad=rig(KIT,{describe:{bus:{version:'9.9.9'}}});
  expect(await run(bad.l,{identity,suite:'conformance',out:k,from:'KCF05'},bad.io)).toBe(1);expect(snap(k)).toBe(before);   // refused: not even the .partial is touched
  const r=rig();expect(await run(r.l,{identity,suite:'conformance',out:k,from:'KCF05'},r.io)).toBe(0);
  expect(r.lines.join('\n')).toMatch(/Its 4 finished case/);expect(readdirSync(join(k,'cases')).filter(f=>f.startsWith('.'))).toEqual([]);expect(await clean(k)).toEqual([]);
 },240_000);
 it('a case whose trace does not give its verdict back leaves no case directory, not even a partial one',async()=>{
  const d=fresh('part'),trace={ticks:[],cycles:[],prompts:[],meta:{runner:{status:'not_run',reason:'X'}}};
  await expect(writeBenchPart(d,'conformance',{session:SESSION,kit:KIT,policy:POLICY,results:[{caseId:'KCF02',trace,verdict:{status:'tested',reason:null,measurements:[]}}]}))
   .rejects.toMatchObject({code:'VERDICT_NOT_REPRODUCED'});
  expect(caseDirs(d)).toEqual([]);
 });
});
