// K04: the conformance cases (contracts §6.2) on the real bench worker's simulated slave (protocol_double). Every verdict is re-evaluated from its stored trace.
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterAll,afterEach,describe,expect,it} from 'vitest';
import {sealBench,validateBenchTick,type BenchKitV1,type BenchPolicy,type BenchTickRecord} from '../../packages/bench/src/contracts';
import {fakeClock} from '../../packages/bench/src/clock';
import {spawnBenchWorker,withSimEvents,type BenchWorker} from '../../packages/bench/src/worker';
import {runCase,startBenchSession,type Prompter,type RunContext} from '../../packages/bench/src/session';
import {CONFORMANCE_CASES,trackingCase} from '../../packages/bench/src/cases/conformance';
import type {BenchCase,CaseTrace} from '../../packages/bench/src/cases/types';
import {stopFault,verdictOf} from '../../packages/bench/src/cases/index';
import {readTrace,writeTrace} from '../../packages/bench/src/evidence';

const PY=process.env.BENCH_PYTHON??'python3';
const dir=mkdtempSync(join(tmpdir(),'bench-cases-'));
const fixture=<T>(f:string)=>JSON.parse(readFileSync(new URL(`../../robotics/bench/fixtures/${f}`,import.meta.url),'utf8')) as T;
const KIT=fixture<BenchKitV1>('kit-sim-v1.json'),POLICY=fixture<BenchPolicy>('policy-v1.json');
const SOAK={...POLICY,soakMinutes:0.05};   // 150 ticks; the case derives its length from the policy
let files=0;
const workers:BenchWorker[]=[];
async function open(sim:Record<string,unknown>={},edit:(k:Omit<BenchKitV1,'digest'>)=>void=()=>{}){
 const {digest:_,...k}=structuredClone(KIT);void _;Object.assign(k.simSlave!,sim);edit(k);
 const kit=sealBench<BenchKitV1>(k),kitPath=join(dir,`kit-${++files}.json`);writeFileSync(kitPath,JSON.stringify(kit));
 const w=await spawnBenchWorker({role:'bus',python:PY,kitPath,bus:'sim',readOnly:false,sessionId:'c',deadlinesMs:{step:5000}});workers.push(w);
 return {w,kit};
}
afterEach(async()=>{await Promise.all(workers.splice(0).map(w=>w.close()));});
afterAll(()=>rmSync(dir,{recursive:true,force:true}));
const ctxOf=async(cases:BenchCase[],sim:Record<string,unknown>={},policy=POLICY,edit?:(k:Omit<BenchKitV1,'digest'>)=>void):Promise<RunContext&{worker:BenchWorker}>=>{
 const {w,kit}=await open(sim,edit),{objects}=await startBenchSession(w,[...new Set(cases.flatMap(c=>c.reads??[]))]);
 return {worker:w,kit,policy,clock:fakeClock(),arming:{arm:async()=>true},passed:new Set(['KCF02','KCF04','KCF01']),abort:new AbortController().signal,objects};
};
/** Runs one case on a fresh worker and checks that evaluate is pure: the stored (serialised) trace gives the same verdict. */
async function run(c:BenchCase,sim:Record<string,unknown>={},policy=POLICY){
 const ctx=await ctxOf([c],sim,policy),r=await runCase(c,ctx);
 expect(JSON.stringify(c.evaluate(JSON.parse(JSON.stringify(r.trace)) as CaseTrace,ctx.kit,policy))).toBe(JSON.stringify(r.verdict));
 return {...r,ctx};
}
const byId=(id:string)=>CONFORMANCE_CASES.find(c=>c.id===id)!;
const measured=(r:{verdict:{measurements:{id:string;value:number}[]}},id:string)=>r.verdict.measurements.find(m=>m.id===id)?.value;
const states=(t:CaseTrace,axis=0)=>t.ticks.map(x=>x.feedback[axis]!.state);

describe('conformance cases on the simulated slave',()=>{
 it('the suite, in order (K09, P8): KCF02 -> KCF04 -> KCF01 first, KCF07b last; every other torque case requires all three',()=>{
  expect(CONFORMANCE_CASES.map(c=>c.id)).toEqual(['KCF02','KCF04','KCF01','KCF03','KCF05','KCF06','KCF07a','KCF08','KCF09','KCF10','KCF07b']);
  expect(byId('KCF02').requires).toEqual([]);expect(byId('KCF04').requires).toEqual(['KCF02']);expect(byId('KCF01').requires).toEqual(['KCF02','KCF04']);
  for(const c of CONFORMANCE_CASES.slice(3))expect(c.requires).toEqual(expect.arrayContaining(['KCF02','KCF04','KCF01']));
  expect(CONFORMANCE_CASES.at(-1)!.id).toBe('KCF07b');expect(CONFORMANCE_CASES.every(c=>c.needsTorque)).toBe(true);
 });
 it('KCF03 without KCF01 passed is not_run BENCH_ORDER_VIOLATION, nothing sent',async()=>{
  const ctx=await ctxOf([]);ctx.passed=new Set(['KCF02','KCF04']);
  expect((await runCase(byId('KCF03'),ctx)).verdict).toEqual({status:'not_run',reason:'BENCH_ORDER_VIOLATION',measurements:[]});expect(ctx.worker.tick).toBe(0);
 },30_000);
 it('KCF02: enabled in time, at rest; enableDelayMs measured',async()=>{
  const r=await run(byId('KCF02'));
  expect(r.verdict).toMatchObject({status:'tested',reason:null});expect(measured(r,'enableDelayMs')).toBeGreaterThan(0);
  expect(r.ctx.passed.has('KCF02')).toBe(true);
 },30_000);
 it('KCF03 step 2 rad/s tracks; 20 % low tracking fails on trackingToleranceRadS',async()=>{
  const step2=trackingCase([{kind:'step',amplitude:2,atTick:0}]);
  const good=await run(step2);
  expect(good.verdict).toMatchObject({status:'tested',reason:null});expect(measured(good,'trackingErrorMaxRadS')).toBeLessThan(0.05);
  const bad=await run(step2,{velocityScale:0.8});
  expect(bad.verdict.status).toBe('failed');expect(bad.verdict.reason).toContain('trackingToleranceRadS');
 },30_000);
 it('KCF03 as registered: step, trapezoid and hold at 2 and 5 rad/s, both directions',async()=>{
  const r=await run(byId('KCF03'));
  expect(r.verdict).toMatchObject({status:'tested',reason:null});
  const targets=r.trace.ticks.map(t=>t.driveCommands[0]!.target);
  expect(Math.max(...targets)).toBeCloseTo(5,9);expect(Math.min(...targets)).toBeCloseTo(-5,9);
 },60_000);
 it.each([[2,'disabled'],[6,'quick_stop']])('KCF05 with 605Ah=%i: quick_stop, then %s; never enabled while quickStop is 1',async(option,after)=>{
  const r=await run(byId('KCF05'),{quickStopOption:option});
  expect(r.verdict).toMatchObject({status:'tested',reason:null});expect(r.trace.objects!['amr-1/wheel-left']).toEqual({'605A:00':option});
  const q=r.trace.ticks.filter(t=>t.driveCommands.every(c=>c.quickStop)).map(t=>t.feedback.map(f=>f.state));
  expect(q[0]).toEqual(['quick_stop','quick_stop']);expect(q.at(-1)).toEqual([after,after]);expect(q.flat()).not.toContain('enabled');
 },30_000);
 it('KCF05: a slave that stays enabled during quick stop fails ENABLED_DURING_QUICK_STOP',async()=>{
  expect((await run(byId('KCF05'),{ignoreQuickStop:true})).verdict).toMatchObject({status:'failed',reason:'ENABLED_DURING_QUICK_STOP'});
 },30_000);
 it('KCF06: the fault latches, a held faultReset does not clear it, a rising edge does',async()=>{
  const r=await run(byId('KCF06'));
  expect(r.verdict).toMatchObject({status:'tested',reason:null});
  expect(states(r.trace)).toContain('fault');expect(r.trace.ticks.at(-1)!.feedback.map(f=>f.fault)).toEqual([null,null]);
 },30_000);
 it('P13: KCF05 is not_run OBJECT_NOT_READ 605A:00 before the first step when scan did not read it',async()=>{
  const ctx=await ctxOf([]);
  expect((await runCase(byId('KCF05'),ctx)).verdict).toEqual({status:'not_run',reason:'OBJECT_NOT_READ 605A:00',measurements:[]});expect(ctx.worker.tick).toBe(0);
 },30_000);
 it('P13: KCF03 with a registered trapezoid above limits.maxAccelRadS2 is not_run before the first step',async()=>{
  const ctx=await ctxOf([],{},POLICY,k=>{k.limits.maxAccelRadS2=5;});
  expect((await runCase(byId('KCF03'),ctx)).verdict).toEqual({status:'not_run',reason:'TRAPEZOID_ACCEL_ABOVE_LIMIT 10 rad/s2 > maxAccelRadS2 5',measurements:[]});
  expect(ctx.worker.tick).toBe(0);
 },30_000);
 it('KCF07a: the worker trips on the 5th tick after the last fresh seq',async()=>{
  const r=await run(byId('KCF07a'));
  expect(r.verdict).toMatchObject({status:'tested',reason:null});expect(measured(r,'watchdogTrippedAtTick')).toBe(5);
 },30_000);
 it.each([[100,'tested',null],[null,'failed','DRIVE_KEPT_RUNNING_WITHOUT_MASTER']])('KCF07b with slave watchdog %s: %s %s; runCase then sends stop itself, the axes end at rest, the run is disarmed',async(watchdogMs,status,reason)=>{
  const r=await run(byId('KCF07b'),{watchdogMs}),s=r.trace.silence as {alState:string;slaves:{errorCode:number}[];axes:{velocityRadS:number}[]};
  expect(r.verdict).toMatchObject({status,reason});
  if(watchdogMs){
   expect(s.alState).not.toBe('OP');expect(s.slaves.every(x=>x.errorCode!==0)).toBe(true);expect(s.axes.map(a=>Math.abs(a.velocityRadS))).toEqual([0,0]);
   expect(measured(r,'travelDuringSilenceRad')).toBeGreaterThan(0);
  }else expect(s.axes.every(a=>a.velocityRadS>0.4)).toBe(true);
  const stop=r.trace.stop as {controlwords:number[];velocityRadS:(number|null)[]};
  // the last word is 0x0000 on every axis; where the bus still reads (no slave watchdog: still in OP), it went out at rest, so the ramp was held, not cut into a coast
  expect(stop.controlwords).toEqual([0,0]);
  if(!watchdogMs)expect(stop.velocityRadS.every(v=>v!==null&&Math.abs(v)<=POLICY.restSpeedRadS)).toBe(true);
  expect(r.ctx.disarmed).toBe(true);
  await expect(r.ctx.worker.request('describe',{},r.ctx.worker.tick)).rejects.toMatchObject({code:'WORKER_LOST',outcome:'not_sent'});   // the session is over: nothing is written after stop
  await r.ctx.worker.close();   // waits for the exit the stop already caused
  expect(JSON.parse(r.ctx.worker.stderr.trim().split('\n').at(-1)!)).toEqual({event:'stopped',controlwords:[0,0]});
 },30_000);
 // review 19c40382 (check-stop.mts, verdict.jsonl): a bus error during the wire stop of KCF07b. The case's own evaluate passes (the slave tripped), so the stop is
 // what decides: an error in the stop sequence, or a last word some axis did not confirm, is failed with its own reason, at run time and when a stored trace is read
 // back (also one stored before the runner said so: no trace.meta.runner); the per-axis evidence stays in trace.stop as the worker sent it, and nothing is passed.
 it.each([[0,'tested',null,null],[1,'failed','BENCH_STOP_UNCONFIRMED',[false,false]],[2,'failed','BENCH_STOP_FINAL_WRITE_FAILED',[false,false]]] as const)(
  'KCF07b with a bus error on %i exchange(s) of the wire stop: %s %s',async(exchanges,status,reason,confirmed)=>{
  const c=byId('KCF07b'),atCycle=c.script(KIT,POLICY).ticks*20/KIT.bus.cycleMs;   // the first exchange after the scripted ticks: the stop (verdict.jsonl)
  const ctx=await ctxOf([c],exchanges?{events:[{atCycle,do:'bus_error',exchanges}]}:{}),r=await runCase(c,ctx);
  expect(r.verdict).toEqual(status==='tested'?c.evaluate(r.trace,ctx.kit,POLICY):{status,reason,measurements:[]});
  expect(r.verdict.status).toBe(status);
  const stored=JSON.parse(JSON.stringify(r.trace)) as CaseTrace,{runner:_,...meta}=stored.meta??{};void _;
  expect(verdictOf(c,stored,ctx.kit,POLICY)).toEqual(r.verdict);                       // read back as stored
  expect(verdictOf(c,{...stored,meta},ctx.kit,POLICY)).toEqual(r.verdict);             // a trace stored without the runner's decision
  const td=join(dir,`trace-${exchanges}`);mkdirSync(td);await writeTrace(td,{...stored,meta});
  expect(verdictOf(c,await readTrace(td),ctx.kit,POLICY)).toEqual(r.verdict);           // ... and read from disk as the record reader does
  expect(ctx.passed.has('KCF07b')).toBe(status==='tested');expect(ctx.disarmed).toBe(true);
  const stop=r.trace.stop as {controlwords:number[];error?:string;finalWrite?:{axes:{axisId:string;controlword:number;confirmed:boolean}[];error:string|null}};
  if(!confirmed){expect(stop).not.toHaveProperty('error');expect(stop.controlwords).toEqual([0,0]);return;}
  expect(stop.error).toMatch(/^BENCH_SYNC_LOST/);                                        // untouched: what the worker reported, axis by axis
  expect(stop.finalWrite!.axes).toEqual(KIT.axes.map((a,i)=>({axisId:a.axisId,controlword:0,confirmed:confirmed[i]})));
  expect(stop.finalWrite!.error===null).toBe(exchanges===1);
 },30_000);
 it('stopFault: the worst part of what the worker reported decides the reason; a stop without a failure, or a refused one, says nothing here',()=>{
  const ax=(...c:boolean[])=>({axes:c.map((x,i)=>({axisId:KIT.axes[i]!.axisId,controlword:0,confirmed:x})),error:null});
  expect(stopFault({controlwords:[0,0],velocityRadS:[0,0]})).toBeNull();
  expect(stopFault({refused:{code:'WORKER_LOST'}})).toBeNull();   // the runner's own reason (stopOp returns the code)
  expect(stopFault(undefined)).toBeNull();
  expect(stopFault({controlwords:[0,0],error:'close: x',finalWrite:null})).toBe('BENCH_STOP_FAILED');
  expect(stopFault({controlwords:[0,0],error:'e',finalWrite:ax(true,true)})).toBe('BENCH_STOP_FAILED');
  expect(stopFault({controlwords:[0,0],error:'e',finalWrite:ax(true,false)})).toBe('BENCH_STOP_UNCONFIRMED');
  expect(stopFault({controlwords:[15,15],error:'e',finalWrite:{...ax(false,false),error:'e'}})).toBe('BENCH_STOP_FINAL_WRITE_FAILED');
  expect(stopFault({controlwords:[0,0],error:'e',finalWrite:{axes:[],error:null}})).toBe('BENCH_STOP_FINAL_WRITE_FAILED');
  expect(stopFault({controlwords:[0,0],finalWrite:ax(true,true)})).toBe('BENCH_STOP_FAILED');   // a finalWrite exists only after a failure
 });
 it('after silence the worker takes only stop (and describe)',async()=>{
  const {worker:w}=await ctxOf([]);
  for(let k=0;k<5;k++)await w.request('step',{commands:KIT.axes.map(a=>({axisId:a.axisId,seq:k+1,mode:'csv',target:0.5,enable:true,quickStop:false,faultReset:false}))},k);
  expect((await w.request('silence',{ms:200},w.tick)).ok).toBe(true);
  for(const op of ['open','scan','configure','start','silence'] as const)expect((await w.request(op,{ms:100},w.tick)).error?.code).toBe('BENCH_ORDER_VIOLATION');
  expect((await w.request('step',{commands:[]},w.tick)).error?.code).toBe('BENCH_ORDER_VIOLATION');
  expect((await w.request('describe',{},w.tick)).ok).toBe(true);
  expect((await w.request('stop',{},w.tick)).result).toMatchObject({controlwords:[0,0]});
 },30_000);
 it('KCF08 (KSW08): diffDriveBaseV1 drives both axes through straight, arc, spin, normal and protective stop',async()=>{
  const r=await run(byId('KCF08'));
  expect(r.verdict).toMatchObject({status:'tested',reason:null});
  expect(r.trace.meta).toMatchObject({controller:{id:'diff-drive-base-v1',config:{wheelRadiusM:0.09,wheelSeparationM:0.36}}});
  expect(r.trace.ticks.flatMap(t=>validateBenchTick(t))).toEqual([]);
  const v=r.trace.ticks.map(t=>t.feedback.map(f=>f.velocityRadS!));
  expect(v.some(([l,rr])=>l!>1&&rr!>1)).toBe(true);expect(v.some(([l,rr])=>l!<-0.5&&rr!>0.5)).toBe(true);   // straight and spin
  expect(r.trace.ticks.some(t=>t.driveCommands.every(c=>c.quickStop))).toBe(true);                           // the protective stop
 },30_000);
 it('KCF10: a soak with the length the policy gives',async()=>{
  const r=await run(byId('KCF10'),{},SOAK);
  expect(r.verdict).toMatchObject({status:'tested',reason:null});
  expect(r.trace.ticks.filter(t=>t.driveCommands[0]!.target===2)).toHaveLength(SOAK.soakMinutes*60*50);
 },30_000);
 it('the whole suite runs in order on one worker with the simulated operator and every case is tested',async()=>{
  const ctx=operated(await ctxOf([...CONFORMANCE_CASES],{},{...SOAK,...REV}),OPERATOR);ctx.passed.clear();
  const out:[string,string,string|null][]=[];
  for(const c of CONFORMANCE_CASES){const r=await runCase(c,ctx);out.push([c.id,r.verdict.status,r.verdict.reason]);}
  expect(out).toEqual(CONFORMANCE_CASES.map(c=>[c.id,'tested',null]));expect(ctx.disarmed).toBe(true);   // only by the silence of KCF07b, the last case
 },120_000);
});

// ---- K09: the operator-prompted cases on the simulated slave, with a simulated operator (answers, and the hand on the button through simEvent) ----
type Answer=string|{answer:string;sim:Record<string,unknown>[]}|((ticks:BenchTickRecord[])=>string);
/** The context with a simulated operator: each answer's sim events reach the slave before the next step (withSimEvents); a function reads the trace so far. */
function operated(ctx:RunContext&{worker:BenchWorker},answers:Record<string,Answer>):RunContext&{asked:string[];ticks:BenchTickRecord[]}{
 const queue:Record<string,unknown>[]=[],asked:string[]=[],ticks:BenchTickRecord[]=[];
 const prompter:Prompter={ask:async q=>{asked.push(q.id);const a=answers[q.id];if(a===undefined)throw new Error(`no answer for ${q.id}`);
  if(typeof a==='function')return a(ticks);if(typeof a==='string')return a;queue.push(...a.sim);return a.answer;}};
 return {...ctx,worker:withSimEvents(ctx.worker,queue),prompter,asked,ticks,onTick:t=>ticks.push(t)};
}
const REV={revolutionCheck:{revolutions:1,toleranceDeg:5}};
/** Reads the mark as a person would: the travel since the first enabled tick, past whole revolutions, plus `error` degrees. */
const mark=(i:number,error=0)=>(ticks:BenchTickRecord[])=>{
 const e=ticks.findIndex(t=>t.feedback.every(f=>f.state==='enabled'));
 return String((ticks.at(-1)!.feedback[i]!.positionRad!-ticks[e]!.feedback[i]!.positionRad!)*180/Math.PI-360*REV.revolutionCheck.revolutions+error);
};
const AXES=KIT.axes.map(a=>a.axisId),MARKS=Object.fromEntries(AXES.map((a,i)=>[`markOffsetDeg:${a}`,mark(i)]));
const PRESS={answer:'ok',sim:[{do:'cut_power',logic:false}]},RELEASE={answer:'ok',sim:[{do:'restore_power'}]};
const OPERATOR:Record<string,Answer>={...MARKS,estopPress:PRESS,estopRelease:RELEASE,estopStopped:'đã dừng',stoPull:{answer:'ok',sim:[{do:'cut_power',logic:false}]},stoPlug:RELEASE};
const units=(x:number)=>(k:Omit<BenchKitV1,'digest'>)=>{for(const a of k.axes)a.units.velocityRawPerRadS.value*=x;};
async function prompted(id:string,answers:Record<string,Answer>,o:{sim?:Record<string,unknown>;edit?:(k:Omit<BenchKitV1,'digest'>)=>void}={}){
 const c=byId(id),ctx=operated(await ctxOf([c],o.sim,{...POLICY,...REV},o.edit),answers),r=await runCase(c,ctx);
 expect(verdictOf(c,JSON.parse(JSON.stringify(r.trace)) as CaseTrace,ctx.kit,ctx.policy)).toEqual(r.verdict);
 return {...r,ctx};
}
const enables=(t:CaseTrace,from:number)=>t.ticks.slice(from).filter(x=>x.driveCommands.some(c=>c.enable)).length;

describe('KCF04 units and direction at creep speed (the first motion of a kit)',()=>{
 it('turns revolutionCheck.revolutions by the encoder at creepSpeedRadS, asks each mark after the stop; within toleranceDeg the counts per revolution are confirmed',async()=>{
  const r=await prompted('KCF04',MARKS);
  expect(r.verdict.status).toBe('tested');expect(r.ctx.asked).toEqual(AXES.map(a=>`markOffsetDeg:${a}`));
  for(const a of AXES)expect(r.verdict.measurements.find(m=>m.id===`countsPerRevConfirmed:${a}`)).toMatchObject({value:131072,unit:'count/rev',caseId:'KCF04'});
  expect(Math.max(...r.trace.ticks.flatMap(t=>t.feedback.map(f=>Math.abs(f.velocityRadS??0))))).toBeLessThan(POLICY.creepSpeedRadS*1.2);
  const off=structuredClone(r.trace);off.prompts[0]!.answer=String(Number(off.prompts[0]!.answer)+6);
  expect(byId('KCF04').evaluate(off,r.ctx.kit,r.ctx.policy)).toMatchObject({status:'failed',reason:expect.stringMatching(/^MARK_OFFSET amr-1\/wheel-left/)});
 },60_000);
 it('UNIT_GUARD_TRIPPED: a velocity factor 4x too large turns the wheel at 4 x creep; within the first 50 ticks a quick stop goes out, no mark is asked, the run is disarmed',async()=>{
  const r=await prompted('KCF04',MARKS,{edit:units(4)});
  expect(r.verdict).toEqual({status:'failed',reason:'UNIT_GUARD_TRIPPED',measurements:[]});expect(r.ctx.asked).toEqual([]);expect(r.ctx.disarmed).toBe(true);
  const e=r.trace.ticks.findIndex(t=>t.feedback.every(f=>f.state==='enabled')),q=r.trace.ticks.findIndex(t=>t.driveCommands.every(c=>c.quickStop));
  expect(q).toBeGreaterThan(e);expect(q-e).toBeLessThanOrEqual(51);
 },60_000);
 it('VELOCITY_UNIT_MISMATCH: a factor 2x too large stays under the guard, but the differenced position and the drive velocity disagree by far more than 2 %',async()=>{
  const r=await prompted('KCF04',{...MARKS},{edit:units(2)});
  expect(r.verdict).toMatchObject({status:'failed',reason:expect.stringMatching(/^VELOCITY_UNIT_MISMATCH amr-1\/wheel-left/)});
 },60_000);
});

describe('KCF01 emergency stop at low speed',()=>{
 it('pressed while turning at 2 rad/s: the drive leaves Operation enabled, rests, estopToRestMs measured; after the release nothing turns and no enable is sent; faults cleared',async()=>{
  const r=await prompted('KCF01',OPERATOR);
  expect(r.verdict).toMatchObject({status:'tested',reason:null});expect(r.ctx.asked).toEqual(['estopPress','estopRelease','estopStopped']);
  const ms=r.verdict.measurements.find(m=>m.id==='estopToRestMs')!;expect(ms).toMatchObject({unit:'ms',caseId:'KCF01'});expect(ms.value).toBeGreaterThan(0);
  const press=r.trace.prompts.find(p=>p.id==='estopPress')!,release=r.trace.prompts.find(p=>p.id==='estopRelease')!;
  expect(r.trace.ticks[press.askedAt!-1]!.feedback.map(f=>Math.abs(f.velocityRadS!-2)<0.1)).toEqual([true,true]);   // turning at 2 rad/s when asked
  expect(enables(r.trace,press.answeredAt!+1)).toBe(0);expect(r.trace.ticks.length-release.answeredAt!).toBeGreaterThanOrEqual(100);
  expect(r.trace.ticks.at(-1)!.feedback.map(f=>f.fault)).toEqual([null,null]);
 },60_000);
 it('AUTO_RESTART_OBSERVED: a wheel that turns again after the release fails',async()=>{
  const r=await prompted('KCF01',{...OPERATOR,estopRelease:{answer:'ok',sim:[{do:'restore_power'},{do:'force_velocity',position:1,rawVelocity:20000}]}});
  expect(r.verdict).toEqual({status:'failed',reason:'AUTO_RESTART_OBSERVED',measurements:[]});
 },60_000);
 it('logic power cut: returned velocity overrides the operator confirmation in the live and stored verdict',async()=>{
  const r=await prompted('KCF01',{...OPERATOR,estopPress:{answer:'ok',sim:[{do:'cut_power',logic:true}]},
   estopRelease:{answer:'ok',sim:[{do:'restore_power',logic:true},{do:'force_velocity',position:2,rawVelocity:20000}]}});
  const expected={status:'failed',reason:'AUTO_RESTART_OBSERVED',measurements:[]};
  expect(r.verdict).toEqual(expected);expect(r.ctx.disarmed).toBe(true);
  const out=join(dir,`logic-cut-${++files}`);mkdirSync(out);await writeTrace(out,r.trace);
  expect(verdictOf(byId('KCF01'),await readTrace(out),r.ctx.kit,r.ctx.policy)).toEqual(expected);
 },60_000);
 it('logic power cut: an operator confirmation cannot replace a complete post-release watch',async()=>{
  const r=await prompted('KCF01',{...OPERATOR,estopPress:{answer:'ok',sim:[{do:'cut_power',logic:true}]},
   estopRelease:{answer:'ok',sim:[{do:'restore_power',logic:true}]}});
  const release=r.trace.prompts.find(q=>q.id==='estopRelease')!.answeredAt!;
  const replay=(t:CaseTrace)=>verdictOf(byId('KCF01'),t,r.ctx.kit,r.ctx.policy);
  const invalidPrompts=r.trace.prompts.map(q=>q.id==='estopRelease'?{...q,askedAt:release+1}:q);
  expect(replay({...r.trace,prompts:invalidPrompts})).toEqual({status:'failed',reason:'PROMPT_NOT_ANSWERED',measurements:[]});
  const short={...r.trace,ticks:r.trace.ticks.slice(0,release+99)};
  expect(replay(short)).toEqual({status:'failed',reason:'RELEASE_WATCH_SHORT',measurements:[]});
  const restored=r.trace.cycles[release*20/r.ctx.kit.bus.cycleMs]!;
  restored.axes[1]!.velocityRaw=20000; // a brief movement between two host tick samples
  expect(replay(r.trace)).toEqual({status:'failed',reason:'AUTO_RESTART_OBSERVED',measurements:[]});
  restored.axes[1]!.velocityRaw=0;
  r.trace.cycles[(release+100)*20/r.ctx.kit.bus.cycleMs-1]!.wkc=0;
  expect(replay(r.trace)).toEqual({status:'failed',reason:'RELEASE_WATCH_UNOBSERVABLE',measurements:[]});
 },60_000);
 it('ESTOP_NOT_OBSERVED: an answer without a press ends the case with a quick stop before the release is asked',async()=>{
  const r=await prompted('KCF01',{...OPERATOR,estopPress:'ok'});
  expect(r.verdict).toEqual({status:'failed',reason:'ESTOP_NOT_OBSERVED',measurements:[]});expect(r.ctx.asked).toEqual(['estopPress']);expect(r.ctx.disarmed).toBe(true);
 },60_000);
 it.each([['đã dừng','tested','REST_NOT_OBSERVABLE_LOGIC_POWER_CUT'],['không rõ','failed','ESTOP_STOP_NOT_CONFIRMED']])(
  'logic power cut with the button (the slave leaves the bus): answered %s -> %s %s, no estopToRestMs',async(answer,status,reason)=>{
  const r=await prompted('KCF01',{...OPERATOR,estopPress:{answer:'ok',sim:[{do:'cut_power',logic:true}]},estopRelease:{answer:'ok',sim:[{do:'restore_power',logic:true}]},estopStopped:answer});
  expect(r.verdict).toEqual({status,reason,measurements:[]});
 },60_000);
});

describe('KCF09 STO pulled (observation only, cuttable)',()=>{
 it('answered "bỏ qua": not_run operator_skipped, nothing more asked',async()=>{
  const r=await prompted('KCF09',{...OPERATOR,stoPull:'bỏ qua'});
  expect(r.verdict).toEqual({status:'not_run',reason:'operator_skipped',measurements:[]});expect(r.ctx.asked).toEqual(['stoPull']);
 },60_000);
 it('pulled: the state and code the drive reports are recorded; plugged back, the faults are cleared',async()=>{
  const r=await prompted('KCF09',OPERATOR);
  expect(r.verdict.status).toBe('tested');
  for(const a of AXES)expect(r.verdict.measurements.find(m=>m.id===`stoErrorCode:${a}`)).toMatchObject({value:0x3220,unit:'code',caseId:'KCF09'});
  expect(r.trace.ticks.at(-1)!.feedback.map(f=>f.fault)).toEqual([null,null]);
 },60_000);
 it('STO_NOT_OBSERVED: an answer without a pull fails before the plug prompt',async()=>{
  const r=await prompted('KCF09',{...OPERATOR,stoPull:'ok'});
  expect(r.verdict).toEqual({status:'failed',reason:'STO_NOT_OBSERVED',measurements:[]});expect(r.ctx.asked).toEqual(['stoPull']);
 },60_000);
});
