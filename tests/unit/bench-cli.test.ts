// K07b: scripts/bench.mjs and scripts/record-bench.mjs as child processes (stdin is a pipe, never a TTY), on the simulated slave with the real clock. Kept few and short
// (one torque case, KCF02); every other flow rule is tested through cli-flow.ts in bench-cli-flow.test.ts. Temp directories live under os.tmpdir().
import {spawn,spawnSync} from 'node:child_process';
import {cpSync,existsSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {sealBench,type BenchKitV1,type BenchPolicy,type BenchRecordV1,type BenchSessionV1} from '../../packages/bench/src/contracts';
import {HARDWARE_GATES_BENCH} from '../../scripts/bench-qualification.mjs';
import {CONFORMANCE_CASES,benchCase,verdictOf} from '../../packages/bench/src/cases/index';
import {checkManifest,readManifest,readTrace} from '../../packages/bench/src/evidence';
import {sourceDirty} from '../../scripts/repo-identity.mjs';

const ROOT=fileURLToPath(new URL('../..',import.meta.url)),FIXTURES=join(ROOT,'robotics/bench/fixtures');
const dir=mkdtempSync(join(tmpdir(),'bench-cli-'));
const fixture=<T>(f:string)=>JSON.parse(readFileSync(join(FIXTURES,f),'utf8')) as T;
const reseal=<T extends {digest:string}>(doc:T,edit:(d:T)=>void):T=>{const {digest:_,...k}=structuredClone(doc);void _;edit(k as T);return sealBench<T>(k as Omit<T,'digest'>);};
// the real clock paces every tick: a relaxed lateness bound so a loaded host does not fail the one torque case these tests run
const POLICY=reseal(fixture<BenchPolicy>('policy-v1.json'),p=>{p.tickLatenessMaxMs=200;p.soakMinutes=0.1;p.revolutionCheck.revolutions=1;});
/** K09: the simulated operator (BENCH_TEST_ANSWERS) of every armed run: marks read 0 degrees, the emergency stop and STO pressed / pulled and released by simEvent. */
const PRESS={answer:'ok',sim:[{do:'cut_power',logic:false}]},RELEASE={answer:'ok',sim:[{do:'restore_power'}]};
const ANSWERS={'markOffsetDeg:amr-1/wheel-left':'0','markOffsetDeg:amr-1/wheel-right':'0',estopPress:PRESS,estopRelease:RELEASE,estopStopped:'đã dừng',stoPull:PRESS,stoPlug:RELEASE};
const SOEM=reseal(fixture<BenchKitV1>('kit-sim-v1.json'),k=>{k.bus.backend='soem';k.bus.interface='enx-bench';delete k.simSlave;
 k.sensors.lidar={driver:'ld19',port:'/dev/ttyBENCH-none',baud:230400,profile:k.axes[0]!.profile};});
const SESSION:BenchSessionV1={schemaVersion:1,documentType:'bench-session',operator:'Lan',observer:null,location:'bench',startedAt:'2026-11-27T09:00:00Z',
 declarations:{estopCutsMotorPower:true,estopTestedToday:true,motorsClamped:true,shaftLoad:'bare',powerWiredBy:'An',mainsQualified:null,readManualSections:['3.2']},instruments:[]};
const f=(name:string,x:unknown)=>{const p=join(dir,name);writeFileSync(p,JSON.stringify(x));return p;};
const KIT=join(FIXTURES,'kit-sim-v1.json');
let P:string,S:string,K_SOEM:string,A:string,n=0;
const fresh=(name:string)=>join(dir,`${name}-${++n}`);
/** One CLI run, stdin a pipe; the test hooks only when asked; low CPU priority like the rest of this plan, except an armed run: its torque cases tick on the
 * real clock. Never macOS background QoS (taskpolicy -b): every run that starts a worker waits for its describe ACK on the real clock (5000 ms), and background
 * QoS starved that into WORKER_TIMEOUT whenever another job held the CPU (the beforeAll identify of the full unit run beside a VM integration, 08/12). */
function cli(script:'bench'|'record-bench',args:string[],env:Record<string,string>={}){
 const paced=env.BENCH_TEST_ARMING==='1';
 const base=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('BENCH_TEST_'))) as Record<string,string>;
 const low=paced?['nice','-n','0']:['nice','-n','19'];
 const answers=env.BENCH_TEST_ARMING?{BENCH_TEST_ANSWERS:A}:{};   // an armed run gets the simulated operator unless the test gives its own
 const r=spawnSync(low[0]!,[...low.slice(1),process.execPath,`scripts/${script}.mjs`,...args],{cwd:ROOT,encoding:'utf8',env:{...base,...answers,...env} as NodeJS.ProcessEnv,input:'',timeout:300_000});
 return {status:r.status,out:`${r.stdout}${r.stderr}`};
}
const common=()=>['--kit',KIT,'--policy',P,'--session',S];
let identity:string;
beforeAll(()=>{
 P=f('policy.json',POLICY);S=f('session.json',SESSION);K_SOEM=f('kit-soem.json',SOEM);A=f('answers.json',ANSWERS);
 identity=fresh('identity');
 const r=cli('bench',['identify',...common(),'--out',identity]);
 expect(r.status,r.out).toBe(0);
},120_000);
afterAll(()=>rmSync(dir,{recursive:true,force:true}));

describe('kit numbers as written (review 14fa96b8, P4)',()=>{
 it('identify with watchdogTicks written 5.0 or 5e0 runs as with 5; a NaN literal is a usage error (exit 2, BENCH_KIT_INVALID) before any worker',()=>{
  const text=readFileSync(KIT,'utf8'),fx=fresh('fixtures');cpSync(FIXTURES,fx,{recursive:true});   // the kit's relative files (ESI summary, bytes) beside it
  for(const w of ['5.0','5e0']){
   const k=join(fx,`kit-${w}.json`);writeFileSync(k,text.replace('"watchdogTicks": 5\n',`"watchdogTicks": ${w}\n`));
   const r=cli('bench',['identify','--kit',k,'--policy',P,'--session',S,'--out',fresh('identity')]);expect(r.status,r.out).toBe(0);
  }
  const nan=join(fx,'kit-nan.json');writeFileSync(nan,text.replace('"watchdogTicks": 5\n','"watchdogTicks": 5, "quickStopRestRadS": NaN\n'));
  const r=cli('bench',['identify','--kit',nan,'--policy',P,'--session',S,'--out',fresh('identity')]);expect(r.status).toBe(2);expect(r.out).toMatch(/BENCH_KIT_INVALID/);
 },120_000);
});

// P7: the kit's identity fields and the soem interface are checked by the CLI before any worker; a kit on an electrical design files KID02's firmware under its device ids.
describe('kit identity and electrical design through the CLI (P7)',()=>{
 const variantFile=(edit:(k:BenchKitV1)=>void)=>{
  const fx=fresh('fixtures');cpSync(FIXTURES,fx,{recursive:true});
  const {digest:_,...k}=JSON.parse(readFileSync(KIT,'utf8')) as BenchKitV1;void _;edit(k as BenchKitV1);
  const f=join(fx,'kit-p7.json');writeFileSync(f,JSON.stringify(sealBench<BenchKitV1>(k)));return f;
 };
 it('a vendorId not in hex, or soem without an interface: exit 2 BENCH_KIT_INVALID naming the field; soem with one passes the kit and stops at the bus',()=>{
  let r=cli('bench',['identify','--kit',variantFile(k=>{k.axes[0]!.expect.vendorId='53494D00';}),'--policy',P,'--session',S,'--out',fresh('identity')]);
  expect(r.status).toBe(2);expect(r.out).toMatch(/BENCH_KIT_INVALID .*\/axes\/0\/expect\/vendorId/);
  r=cli('bench',['identify','--kit',variantFile(k=>{Object.assign(k.bus,{backend:'soem',interface:null});delete k.simSlave;}),'--policy',P,'--session',S,'--out',fresh('identity')]);
  expect(r.status).toBe(2);expect(r.out).toMatch(/BENCH_KIT_INVALID .*\/bus\/interface/);
  r=cli('bench',['identify','--kit',variantFile(k=>{Object.assign(k.bus,{backend:'soem',interface:'enp3s0'});delete k.simSlave;}),'--policy',P,'--session',S,'--out',fresh('identity')]);
  expect(r.status).toBe(2);expect(r.out).toMatch(/BENCH_BUS_UNAVAILABLE/);expect(r.out).not.toMatch(/BENCH_KIT_INVALID/);
 },120_000);
 it('a kit on serve-hw-a-v1: identify exit 0, KID02 under /devices/drive-left and drive-right; another digest: refused before any worker',()=>{
  const hw=JSON.parse(readFileSync(join(ROOT,'robotics/catalog/electrical/serve-hw-a-v1.json'),'utf8')) as {id:string;revision:number;digest:string},out=fresh('identity');
  let r=cli('bench',['identify','--kit',variantFile(k=>{k.electricalDesign={id:hw.id,revision:hw.revision,digest:hw.digest};}),'--policy',P,'--session',S,'--out',out]);
  expect(r.status,r.out).toBe(0);
  const v=JSON.parse(readFileSync(join(out,'cases/KID02/case.json'),'utf8')) as {deviceIds?:Record<string,string>};
  expect(v.deviceIds).toEqual({'amr-1/wheel-left':'drive-left','amr-1/wheel-right':'drive-right'});
  r=cli('bench',['identify','--kit',variantFile(k=>{k.electricalDesign={id:hw.id,revision:hw.revision,digest:'0'.repeat(64)};}),'--policy',P,'--session',S,'--out',fresh('identity')]);
  expect(r.status).toBe(1);expect(r.out).toMatch(/ELECTRICAL_DESIGN_MISMATCH/);expect(r.out).not.toMatch(/worker stopped/);
 },120_000);
});

describe('a session on the simulated slave, end to end',()=>{
 it('identify, run one armed case, record-bench, verify: every hardware gate blocked_external, no G-KSW1, and the summary says it proves nothing about a drive',()=>{
  const conformance=fresh('conformance');
  const run=cli('bench',['run',...common(),'--identity',identity,'--suite','conformance','--case','KCF02','--out',conformance],{BENCH_TEST_ARMING:'1'});
  expect(run.status,run.out).toBe(0);
  expect(run.out).toMatch(/KCF02 tested/);expect(run.out).toMatch(/simulated slave \(protocol_double\).*proves nothing about a drive/);
  expect(run.out).toMatch(/cannot check/);expect(run.out).not.toMatch(/no arming/);   // the sim hook is set: no misleading "not armed" line
  const out=fresh('record'),rec=cli('record-bench',['--identity',identity,'--conformance',conformance,'--out',out,'--candidate-id','t-1']);
  if(sourceDirty(ROOT)){expect(rec.status).toBe(1);expect(rec.out).toMatch(/SOURCE_DIRTY/);return;}   // only a clean source tree can be recorded
  expect(rec.status,rec.out).toBe(0);
  const record=JSON.parse(readFileSync(join(out,'bench-record.json'),'utf8')) as BenchRecordV1;
  expect(record.gates['G-KSW1']).toBeUndefined();expect(record.host.testLevel).toBe('protocol_double');expect(record.accepted).toBe(false);
  for(const g of HARDWARE_GATES_BENCH)expect(record.gates[g]).toEqual({status:'blocked_external',accepted:false});
  expect(record.cases.KCF02!.status).toBe('tested');
  const v=cli('bench',['verify','--record',out]);
  expect(v.status,v.out).toBe(0);
  writeFileSync(join(out,'identity/session.json'),'{}');
  const bad=cli('bench',['verify','--record',out]);
  expect(bad.status).toBe(1);expect(bad.out).toMatch(/SIZE_MISMATCH identity\/session.json/);expect(bad.out).toMatch(/SESSION_DECLARATION_MISSING identity\/session.json/);
 },300_000);
 it('two SIGTERMs during a suite: an abort, the second ignored while stopping; exit 1, the part written, the worker stopped',async()=>{
  const out=fresh('conformance'),env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('BENCH_TEST_'))),BENCH_TEST_ARMING:'1',BENCH_TEST_ANSWERS:A} as unknown as NodeJS.ProcessEnv;
  const child=spawn(process.execPath,['scripts/bench.mjs','run',...common(),'--identity',identity,'--suite','conformance','--out',out],{cwd:ROOT,env,stdio:['pipe','pipe','pipe']});
  let text='',sent=false;
  // two signals back to back: the second must not cut the stop sequence
  // the second only once the first one's effect is visible, so the two are never merged into one
  let second=false;
  child.stdout.on('data',(d:Buffer)=>{
   text+=String(d);
   if(!sent&&/KCF0\d \.\.\./.test(text)){sent=true;child.kill('SIGTERM');}
   if(sent&&!second&&/SIGTERM: stopping/.test(text)){second=true;child.kill('SIGTERM');}
  });
  child.stderr.on('data',(d:Buffer)=>{text+=String(d);});
  // a bound of its own: if a line never appears, the child is killed and the test fails instead of leaving a process behind
  let timedOut=false;const bound=setTimeout(()=>{timedOut=true;child.kill('SIGKILL');},60_000);
  const code=await new Promise<number|null>(ok=>child.once('close',ok));clearTimeout(bound);
  expect(timedOut,`no stop within 60 s: ${text}`).toBe(false);
  expect(code,text).toBe(1);expect(text).toMatch(/SIGTERM: stopping/);expect(text).toMatch(/stopping; wait/);expect(text).toMatch(/bus worker stopped: \{"event": ?"stopped"/);expect(text).toMatch(/OPERATOR_ABORT/);expect(text).toMatch(/conformance part written/);
  expect(readFileSync(join(out,'manifest.json'),'utf8')).toMatch(/session\.json/);
 },120_000);
 it('stdin not a terminal and no test hook: the torque case is not_run BENCH_NOT_ARMED, exit 1',()=>{
  const out=fresh('conformance'),r=cli('bench',['run',...common(),'--identity',identity,'--suite','conformance','--case','KCF02','--out',out]);
  expect(r.status,r.out).toBe(1);expect(r.out).toMatch(/KCF02 not_run BENCH_NOT_ARMED/);
 },120_000);
});

describe('refusals of bench.mjs',()=>{
 it('bad usage exits 2 before anything starts; there is no flag around a gate',()=>{
  const conformance=fresh('conformance'),base=['run',...common(),'--suite','conformance','--out',conformance];
  let r=cli('bench',base);expect(r.status).toBe(2);expect(r.out).toMatch(/MISSING_OPTION --identity/);
  for(const flag of ['--yes','--force','--no-arm','--skip-identity']){r=cli('bench',[...base,'--identity',identity,flag,'x']);expect(r.status,flag).toBe(2);expect(r.out).toMatch(`INVALID_OPTION ${flag}`);}
  r=cli('bench',[...base,'--identity',identity,'--bus','soem']);expect(r.status).toBe(2);expect(r.out).toMatch(/BENCH_BUS_MISMATCH/);
  r=cli('bench',['run','--kit',K_SOEM,'--policy',P,'--session',S,'--identity',identity,'--suite','conformance','--out',conformance],{BENCH_TEST_ARMING:'1'});
  expect(r.status).toBe(2);expect(r.out).toMatch(/the soem bus arrives with the first hardware session/);
  r=cli('bench',['identify',...common(),'--out',join(ROOT,'.bench-out')]);expect(r.status).toBe(2);expect(r.out).toMatch(/OUTPUT_MUST_BE_OUTSIDE_REPOSITORIES/);
  r=cli('bench',['identify',...common(),'--out',identity]);expect(r.status).toBe(2);expect(r.out).toMatch(/OUT_EXISTS/);
  const bad=f('bad-answers.json','x');writeFileSync(bad,'{not json');
  r=cli('bench',[...base,'--identity',identity,'--case','KCF02'],{BENCH_TEST_ANSWERS:bad});expect(r.status).toBe(2);expect(r.out).toMatch(/BENCH_TEST_ANSWERS_INVALID/);expect(r.out.match(/BENCH_TEST_ANSWERS_INVALID/g)).toHaveLength(1);expect(r.out).not.toMatch(/\n\s+at /);
 },120_000);
 it('run with the identity part of other serials: exit 1 BENCH_IDENTITY_CHANGED',()=>{
  const d=fresh('kit');mkdirSync(d);cpSync(join(FIXTURES,'sim-esi.summary.json'),join(d,'sim-esi.summary.json'));
  const other=join(d,'kit.json');writeFileSync(other,JSON.stringify(reseal(fixture<BenchKitV1>('kit-sim-v1.json'),k=>{Object.assign(k.simSlave!,{serials:['SIM-0007','SIM-0008']});})));
  const r=cli('bench',['run','--kit',other,'--policy',P,'--session',S,'--identity',identity,'--suite','conformance','--case','KCF02','--out',fresh('conformance')],{BENCH_TEST_ARMING:'1'});
  expect(r.status,r.out).toBe(1);expect(r.out).toMatch(/BENCH_IDENTITY_CHANGED/);
 },120_000);
});

// review cbc3b36b resume/result.json, through the CLI: the same kit document in other bytes does not continue a stored part, and nothing of the part changes
describe('--from on another kit file (P6, review cbc3b36b)',()=>{
 it('exit 1 BENCH_PROVENANCE_CHANGED naming kitSha256; no worker; the stored part byte-identical',()=>{
  const out=fresh('conformance');
  expect(cli('bench',['run',...common(),'--identity',identity,'--suite','conformance','--case','KCF02','--out',out],{BENCH_TEST_ARMING:'1'}).status).toBe(0);
  const snap=()=>(readdirSync(out,{recursive:true}) as string[]).sort().map(f=>{try{return `${f}:${readFileSync(join(out,f),'base64')}`;}catch{return f;}}).join('\n'),before=snap();
  const other=join(dir,`kit-other-bytes-${++n}.json`);writeFileSync(other,`${readFileSync(KIT,'utf8')}\n`);cpSync(join(FIXTURES,'sim-esi.summary.json'),join(dir,'sim-esi.summary.json'));
  const r=cli('bench',['run','--kit',other,'--policy',P,'--session',S,'--identity',identity,'--suite','conformance','--from','KCF04','--out',out],{BENCH_TEST_ARMING:'1'});
  expect(r.status).toBe(1);expect(r.out).toMatch(/REFUSED BENCH_PROVENANCE_CHANGED: .*kitSha256/);expect(r.out).not.toMatch(/worker stopped/);expect(snap()).toBe(before);
 },120_000);
});

// P9: the CLI killed outright (SIGKILL) between two cases and while the next one runs. The finished case reads back from the part, the running one left nothing,
// the part has no manifest; --from continues it on the same identity and refuses another kit file with the part byte-identical.
describe('the CLI killed with SIGKILL (P9)',()=>{
 const snap=(out:string)=>(readdirSync(out,{recursive:true}) as string[]).sort().map(f=>{try{return `${f}:${readFileSync(join(out,f),'base64')}`;}catch{return f;}}).join('\n');
 /** The conformance suite, SIGKILLed once `when` matches the output (after `delayMs`); the output so far. */
 async function killed(out:string,when:RegExp,delayMs:number){
  const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('BENCH_TEST_'))),BENCH_TEST_ARMING:'1',BENCH_TEST_ANSWERS:A} as unknown as NodeJS.ProcessEnv;
  const child=spawn(process.execPath,['scripts/bench.mjs','run',...common(),'--identity',identity,'--suite','conformance','--out',out],{cwd:ROOT,env,stdio:['pipe','pipe','pipe']});
  let text='',sent=false;
  child.stdout.on('data',(d:Buffer)=>{text+=String(d);if(!sent&&when.test(text)){sent=true;setTimeout(()=>child.kill('SIGKILL'),delayMs);}});
  child.stderr.on('data',(d:Buffer)=>{text+=String(d);});
  const bound=setTimeout(()=>child.kill('SIGKILL'),90_000);
  const signal=await new Promise<NodeJS.Signals|null>(ok=>child.once('close',(_c,s)=>ok(s)));clearTimeout(bound);
  expect(sent,text).toBe(true);expect(signal,text).toBe('SIGKILL');
  return text;
 }
 const cases=(out:string)=>readdirSync(join(out,'cases')).sort();
 it('between KCF02 and KCF04: KCF02 on disk and tested, nothing else, no manifest',async()=>{
  const out=fresh('conformance'),text=await killed(out,/KCF02 tested/,0);
  expect(text).not.toMatch(/conformance part written/);
  expect(cases(out)).toEqual(['KCF02']);expect(existsSync(join(out,'manifest.json'))).toBe(false);
  expect(verdictOf(benchCase('KCF02')!,await readTrace(join(out,'cases','KCF02')),fixture<BenchKitV1>('kit-sim-v1.json'),POLICY).status).toBe('tested');
 },120_000);
 it('while KCF04 runs: KCF04 left nothing; --from KCF04 on another kit file is refused (the part byte-identical), on the same identity it continues with KCF02 kept',async()=>{
  const out=fresh('conformance'),text=await killed(out,/KCF04 \.\.\./,400);
  expect(text).not.toMatch(/KCF04 (tested|failed|not_run)/);
  expect(cases(out)).toEqual(['KCF02']);expect(existsSync(join(out,'manifest.json'))).toBe(false);
  const before=snap(out),kcf02=snap(join(out,'cases','KCF02'));
  const other=join(dir,`kit-other-bytes-${++n}.json`);writeFileSync(other,`${readFileSync(KIT,'utf8')}\n`);cpSync(join(FIXTURES,'sim-esi.summary.json'),join(dir,'sim-esi.summary.json'));
  let r=cli('bench',['run','--kit',other,'--policy',P,'--session',S,'--identity',identity,'--suite','conformance','--from','KCF04','--out',out],{BENCH_TEST_ARMING:'1'});
  expect(r.status,r.out).toBe(1);expect(r.out).toMatch(/REFUSED BENCH_PROVENANCE_CHANGED: .*kitSha256/);expect(snap(out)).toBe(before);
  r=cli('bench',['run',...common(),'--identity',identity,'--suite','conformance','--from','KCF04','--out',out],{BENCH_TEST_ARMING:'1'});
  expect(r.out).toMatch(/no manifest: an interrupted session\. Its 1 finished case/);expect(r.out).toMatch(/conformance part written/);
  expect(snap(join(out,'cases','KCF02'))).toBe(kcf02);expect(await checkManifest(out,await readManifest(out))).toEqual([]);
  expect(cases(out)).toEqual(CONFORMANCE_CASES.map(c=>c.id).sort());
 },300_000);
});

describe('the CLI killed twice (P9, review fdfc4f74 resume-twice)',()=>{
 const snap=(out:string)=>(readdirSync(out,{recursive:true}) as string[]).sort().map(f=>{try{return `${f}:${readFileSync(join(out,f),'base64')}`;}catch{return f;}}).join('\n');
 it('killed after KCF01 (KCF02, KCF04, KCF01 on disk), then --from KCF03 killed right after "KCF03 tested": --from KCF05 on the same --out continues, the four kept byte for byte',async()=>{
  const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('BENCH_TEST_'))),BENCH_TEST_ARMING:'1',BENCH_TEST_ANSWERS:A} as unknown as NodeJS.ProcessEnv;
  const kill=async(out:string,when:RegExp,from?:string)=>{
   const child=spawn(process.execPath,['scripts/bench.mjs','run',...common(),'--identity',identity,'--suite','conformance','--out',out,...from?['--from',from]:[]],{cwd:ROOT,env,stdio:['pipe','pipe','pipe']});
   let text='';child.stdout.on('data',(d:Buffer)=>{text+=String(d);if(when.test(text))child.kill('SIGKILL');});child.stderr.on('data',(d:Buffer)=>{text+=String(d);});
   const bound=setTimeout(()=>child.kill('SIGKILL'),90_000);await new Promise(ok=>child.once('close',ok));clearTimeout(bound);
   expect(text).toMatch(when);return text;
  };
  const out=fresh('conformance');await kill(out,/KCF01 tested/);
  const first=['KCF02','KCF04','KCF01'].map(id=>snap(join(out,'cases',id)));
  await kill(out,/KCF03 tested/,'KCF03');
  expect(['KCF02','KCF04','KCF01'].map(id=>snap(join(out,'cases',id)))).toEqual(first);
  expect(readdirSync(join(out,'..')).filter(f=>f.startsWith(`${out.split('/').at(-1)}.`))).toEqual([]);
  expect(readdirSync(join(out,'cases')).filter(f=>!f.startsWith('.')).sort()).toEqual(['KCF01','KCF02','KCF03','KCF04']);expect(existsSync(join(out,'manifest.json'))).toBe(false);
  const kept=['KCF02','KCF04','KCF01','KCF03'].map(id=>snap(join(out,'cases',id)));
  const r=cli('bench',['run',...common(),'--identity',identity,'--suite','conformance','--from','KCF05','--out',out],{BENCH_TEST_ARMING:'1'});
  expect(r.status,r.out).toBe(0);expect(r.out).toMatch(/Its 4 finished case/);expect(r.out).toMatch(/conformance part written/);
  expect(['KCF02','KCF04','KCF01','KCF03'].map(id=>snap(join(out,'cases',id)))).toEqual(kept);expect(await checkManifest(out,await readManifest(out))).toEqual([]);
 },300_000);
});

describe('refusals of record-bench.mjs',()=>{
 it('an existing output, an output inside a repository, a missing or unknown option',()=>{
  let r=cli('record-bench',['--identity',identity,'--out',dir,'--candidate-id','t']);expect(r.status).toBe(1);expect(r.out).toMatch(/OUT_EXISTS/);
  r=cli('record-bench',['--identity',identity,'--out',join(ROOT,'.bench-record'),'--candidate-id','t']);expect(r.status).toBe(1);expect(r.out).toMatch(/OUTPUT_MUST_BE_OUTSIDE_REPOSITORIES/);
  r=cli('record-bench',['--identity',identity,'--out',fresh('record')]);expect(r.status).toBe(2);expect(r.out).toMatch(/MISSING_OPTION --candidate-id/);
  r=cli('record-bench',['--identity',identity,'--compare',identity,'--out',fresh('record'),'--candidate-id','t']);expect(r.status).toBe(2);expect(r.out).toMatch(/MISSING_OPTION --compare requires --measure/);
  r=cli('record-bench',['--identity',identity,'--unknown',identity]);expect(r.status).toBe(2);expect(r.out).toMatch(/INVALID_OPTION --unknown/);
 },60_000);
 // P16: the candidate id names a directory and a record; it is checked before anything is read
 it('a candidate-id that is not a plain name: exit 2 INVALID_OPTION --candidate-id, nothing written',()=>{
  for(const id of ['../x','a/b','.x','with space']){
   const o=fresh('record'),r=cli('record-bench',['--identity',identity,'--out',o,'--candidate-id',id]);
   expect(r.status,r.out).toBe(2);expect(r.out).toMatch(/INVALID_OPTION --candidate-id/);expect(readdirSync(dir)).not.toContain(o.split('/').at(-1));
  }
 },60_000);
 // P16: a dirty tree, made on purpose in a throwaway checkout of this commit (scripts, packages, robotics; node_modules linked), so the test does not depend on this tree
 it('in a checkout of this commit with one untracked file: exit 1 SOURCE_DIRTY, nothing written; clean, the same parts record',()=>{
  const wt=fresh('checkout'),git=(...a:string[])=>{const r=spawnSync('git',a,{cwd:ROOT,encoding:'utf8'});expect(r.status,r.stderr).toBe(0);return r.stdout;};
  git('worktree','add','--no-checkout','--detach',wt,'HEAD');
  try{
   git('-C',wt,'sparse-checkout','set','--no-cone','/scripts/','/packages/','/robotics/','/package.json','/tsconfig.json');git('-C',wt,'checkout');
   symlinkSync(join(ROOT,'node_modules'),join(wt,'node_modules'));
   for(const p of readdirSync(join(ROOT,'packages')))if(existsSync(join(ROOT,'packages',p,'node_modules')))symlinkSync(join(ROOT,'packages',p,'node_modules'),join(wt,'packages',p,'node_modules'));
   writeFileSync(join(wt,'packages/bench/src/untracked.ts'),'export {};\n');
   const run=(o:string)=>{const x=spawnSync(process.execPath,[join(wt,'scripts/record-bench.mjs'),'--identity',identity,'--out',o,'--candidate-id','dirty'],{cwd:wt,encoding:'utf8',input:''});return {status:x.status,out:`${x.stdout}${x.stderr}`};};
   const o=fresh('record'),r=run(o);
   expect(r.status,r.out).toBe(1);expect(r.out).toMatch(/REFUSED SOURCE_DIRTY/);expect(existsSync(o)).toBe(false);
   rmSync(join(wt,'packages/bench/src/untracked.ts'));
   const c=fresh('record'),k=run(c);
   if(sourceDirty(ROOT))expect(k.out).toMatch(/PART_SOURCE_DIRTY/);   // the identity part was written from this tree
   else{expect(k.status,k.out).toBe(0);expect(existsSync(join(c,'bench-record.json'))).toBe(true);}
  }finally{spawnSync('git',['worktree','remove','--force',wt],{cwd:ROOT});}
 },180_000);
});

describe('doctor',()=>{
 it('never throws: one {id, ok, detail} line per check, exit 1 while a check fails; the soem checks are linux only on this host',()=>{
  let r=cli('bench',['doctor']);
  const lines=(o:string)=>o.split('\n').filter(x=>x.startsWith('{')).map(x=>JSON.parse(x) as {id:string;ok:boolean;detail:string});
  let checks=lines(r.out);
  expect(checks.map(c=>c.id)).toEqual(['node','python','worker','venv']);
  expect(checks.find(c=>c.id==='node')!.ok).toBe(true);expect(checks.find(c=>c.id==='worker')!.ok).toBe(true);
  const venv=checks.find(c=>c.id==='venv')!;
  if(!venv.ok)expect(venv.detail).toMatch(/expected before the first hardware session/);
  expect(r.status).toBe(checks.every(c=>c.ok)?0:1);expect(r.out).not.toMatch(/\n\s+at /);
  r=cli('bench',['doctor','--kit',K_SOEM]);checks=lines(r.out);
  expect(checks.map(c=>c.id)).toEqual(['node','python','worker','venv','kit','nic','cap_net_raw','serial_ports','ftdi_latency','kernel']);
  expect(r.status).toBe(1);expect(r.out).not.toMatch(/\n\s+at /);
  if(process.platform!=='linux')for(const id of ['nic','cap_net_raw','ftdi_latency','kernel'])expect(checks.find(c=>c.id===id)).toMatchObject({ok:false,detail:'linux only'});
  expect(checks.find(c=>c.id==='serial_ports')).toMatchObject({ok:false,detail:expect.stringMatching(/ttyBENCH-none/)});
 },120_000);
 it('a relative BENCH_PYTHON is a usage error before any check: the worker runs with another cwd, where that path does not exist',()=>{
  for(const args of [['doctor'],['run',...common(),'--identity',identity,'--suite','conformance','--case','KCF02','--out',fresh('conformance')]]){
   const r=cli('bench',args,{BENCH_PYTHON:'.venv-bench/bin/python'});
   expect(r.status,r.out).toBe(2);expect(r.out).toMatch(/REFUSED BENCH_PYTHON_NOT_ABSOLUTE/);expect(r.out).not.toMatch(/^\{/m);
  }
 },60_000);
});
