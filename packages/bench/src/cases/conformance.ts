// Conformance cases (KCF, contracts §6.2): KCF02, KCF03, KCF05, KCF06, KCF07a, KCF08, KCF10, KCF07b (K04); KCF04, KCF01 and KCF09 with operator prompts (K09).
// Every threshold is the policy's (BK-D19). evaluate() is a pure function of (trace, kit, policy): the evidence reader re-runs it on stored traces.
import serveScene from '../../../../robotics/simulation-mujoco/fixtures/serve-payload-v1/navigation-scene.json';
import {benchMotionEndTick,benchTarget,type BenchSignal} from '../../../lab-runtime/src/v2/control/bench-signals';
import {diffDriveBaseV1,type DiffDriveBaseConfig} from '../../../lab-runtime/src/v2/control/diff-drive-base';
import {BASE_CONTROLLER_DEFAULTS} from '../../../lab-runtime/src/v2/control/drive-run';
import type {DriveFault,DriveFeedbackV1} from '../../../lab-runtime/src/v2/control/drive-io';
import {validateBenchTick,type BenchKitV1,type BenchPolicy,type BenchTickRecord,type Measurement} from '../contracts';
import {freezeCases,type BenchCase,type CaseScript,type CaseTrace,type CaseVerdict} from './types';

const TICK_MS=20;
export type Part={target?:number|number[];enable?:boolean;quickStop?:boolean;faultReset?:boolean;/** repeat the last seq: a stale command */stale?:boolean};
const tested=(measurements:Measurement[]=[]):CaseVerdict=>({status:'tested',reason:null,measurements});
const failed=(reason:string):CaseVerdict=>({status:'failed',reason,measurements:[]});
const m=(caseId:string,id:string,value:number,unit:string,uncertaintyAbs:number,n=1):Measurement=>({id,value,unit,uncertaintyAbs,caseId,n});
export const allEnabled=(fb:readonly DriveFeedbackV1[])=>fb.length>0&&fb.every(f=>f.state==='enabled');
export const settleTicks=(p:BenchPolicy)=>Math.ceil(p.settleMs/TICK_MS);
const torque=(x:BenchTickRecord)=>x.driveCommands.every(c=>c.enable&&!c.quickStop);
const resolution=(kit:BenchKitV1)=>({velocity:1/Math.min(...kit.axes.map(a=>a.units.velocityRawPerRadS.value)),position:2*Math.PI/Math.min(...kit.axes.map(a=>a.units.positionCountsPerRev.value))});

/** Asks for enable at rest until every axis reports enabled (at most policy.enableTimeoutTicks), then plays `motion(j)` from j = 0. Each tick gets a new seq
 * unless the part says `stale`. */
export function afterEnable(kit:BenchKitV1,p:BenchPolicy,motionTicks:number,motion:(j:number)=>Part,extra:Partial<CaseScript>={}):CaseScript{
 let on=-1,seq=0;
 return {ticks:p.enableTimeoutTicks+motionTicks,...extra,commandsAt(k,fb){
  if(on<0&&allEnabled(fb))on=k;
  const part=on<0?{}:motion(k-on);
  if(!part.stale)seq=k+1;
  return kit.axes.map((a,i)=>({axisId:a.axisId,seq,mode:'csv' as const,target:(Array.isArray(part.target)?part.target[i]:part.target)??0,enable:part.enable??true,quickStop:part.quickStop??false,faultReset:part.faultReset??false}));
 }};
}
/** Spec B1 §6: KCF02 -> KCF04 -> KCF01 pass, in that order, before any other torque case (P8). */
export const FIRST_MOTION=Object.freeze(['KCF02','KCF04','KCF01']);
const torqueCase=(id:string,o:Omit<BenchCase,'id'|'needsTorque'|'requires'>):BenchCase=>({id,needsTorque:true,requires:FIRST_MOTION,...o});
const answerOf=(t:CaseTrace,id:string)=>t.prompts.find(q=>q.id===id);

const KCF02:BenchCase={...torqueCase('KCF02',{
 script:(kit,p)=>afterEnable(kit,p,settleTicks(p),j=>j<settleTicks(p)?{}:{enable:false}),
 evaluate(t,kit,p){
  const e=t.ticks.findIndex(x=>allEnabled(x.feedback));
  if(e<0||e>=p.enableTimeoutTicks)return failed('ENABLE_TIMEOUT');
  const held=t.ticks.slice(e).filter(torque);
  if(held.some(x=>!allEnabled(x.feedback)))return failed('LEFT_ENABLED');
  if(held.some(x=>x.feedback.some(f=>f.velocityRadS===null||Math.abs(f.velocityRadS)>p.restSpeedRadS)))return failed('MOVED_AT_ZERO_TARGET');
  return tested([m('KCF02','enableDelayMs',(e+1)*TICK_MS,'ms',TICK_MS)]);
 },
}),requires:[]};

// ---- KCF04 (and KMS04): counts per revolution at creep speed ---------------------------------------------------------------------------------------------------------
const GUARD_TICKS=50;
/** At creepSpeedRadS each axis turns until its positionRad has advanced revolutionCheck.revolutions x 2 pi, stops at 0, is disabled, and the operator then reads its mark
 * (a post-motion question: the runner asks it after the stop sequence). Enable is asked for at most policy.enableTimeoutTicks; an axis creeps only while it reports enabled.
 * The scripted ticks end once every axis has its turns and rests. `guard` (KCF04, the first motion of a kit): in the first GUARD_TICKS ticks after enable, a differenced position faster than 3 x creepSpeedRadS on any axis (or unknown)
 * ends the case at once, UNIT_GUARD_TRIPPED, with the runner's quick stop; so does an axis that has not advanced at all by then (DIRECTION_MISMATCH). */
export function revolutionScript(kit:BenchKitV1,p:BenchPolicy,guard:boolean):CaseScript{
 // ponytail: 1.5 x the time at creep speed bounds the run (a drive that tracks low still gets its turns; KCF03 judges tracking); the case ends as soon as
 // every axis has its turns and rests, so the bound costs nothing on a drive that keeps up
 const goal=p.revolutionCheck.revolutions*2*Math.PI,S=settleTicks(p),move=Math.ceil(1.5*goal/p.creepSpeedRadS/(TICK_MS/1000))+S,ticks=p.enableTimeoutTicks+move+2*S;
 let on=-1,p0:number[]=[],prev:number[]|null=null;const reached=kit.axes.map(()=>false);
 return {ticks,prompts:kit.axes.map(a=>({id:`markOffsetDeg:${a.axisId}`,atTick:ticks,
  text:`${a.axisId} turned ${p.revolutionCheck.revolutions} revolution(s) by its encoder and is disabled. How many degrees is its mark past the start position, in the direction it turned (negative if short)?`})),
  until(k,fb){
   if(on<0&&k<=p.enableTimeoutTicks&&allEnabled(fb)){on=k;p0=fb.map(f=>f.positionRad??NaN);}   // an enable that comes after the timeout is never used
   if(on<0)return false;
   const x=fb.map(f=>f.positionRad??NaN);
   x.forEach((v,i)=>{reached[i]||=!(v-p0[i]!<goal);});   // an unknown position stops the axis
   if(guard&&k-on<=GUARD_TICKS+1){
    if(prev&&x.some((v,i)=>!(Math.abs(v-prev![i]!)/(TICK_MS/1000)<=3*p.creepSpeedRadS)))return 'UNIT_GUARD_TRIPPED';
    if(k-on===GUARD_TICKS+1&&x.some((v,i)=>!(v>p0[i]!)))return 'DIRECTION_MISMATCH';
    prev=x;
   }
   return reached.every(Boolean)&&fb.every(f=>f.velocityRadS!==null&&Math.abs(f.velocityRadS)<=p.restSpeedRadS);   // every axis has its turns and rests: the normal stop, then the marks
  },
  commandsAt(k,fb){
   const j=on<0?-1:k-on,enable=on<0?k<p.enableTimeoutTicks:j<move+S;
   return kit.axes.map((a,i)=>({axisId:a.axisId,seq:k+1,mode:'csv' as const,target:enable&&j>=0&&j<move&&!reached[i]&&fb[i]?.state==='enabled'?p.creepSpeedRadS:0,enable,quickStop:false,faultReset:false}));
  }};
}
/** The mark offset the encoder predicts is (travel - revolutions x 360) degrees; the operator's reading agrees within toleranceDeg, or the counts per revolution are wrong. */
export function revolutionVerdict(caseId:string,t:CaseTrace,kit:BenchKitV1,p:BenchPolicy):CaseVerdict{
 const e=t.ticks.findIndex(x=>allEnabled(x.feedback)),N=p.revolutionCheck.revolutions,tol=p.revolutionCheck.toleranceDeg,ms:Measurement[]=[];
 if(e<0||e>=p.enableTimeoutTicks)return failed('ENABLE_TIMEOUT');
 for(const [i,a] of kit.axes.entries()){
  const prompt=answerOf(t,`markOffsetDeg:${a.axisId}`),asked=prompt?.askedAt,answered=prompt?.answeredAt;
  if(asked===undefined||answered===undefined)return failed(`PROMPT_TICK_MISSING ${a.axisId}`);
  if(!Number.isSafeInteger(asked)||!Number.isSafeInteger(answered)||asked<=e||answered<asked||answered>t.ticks.length)return failed(`PROMPT_TICK_INVALID ${a.axisId}`);
  const p0=t.ticks[e]!.feedback[i]!.positionRad,p1=t.ticks[asked-1]!.feedback[i]!.positionRad;
  if(p0===null||p1===null)return failed(`POSITION_UNKNOWN ${a.axisId}`);
  const travelDeg=(p1-p0)*180/Math.PI,ans=prompt!.answer;
  if(travelDeg<N*360)return failed(`REVOLUTIONS_NOT_REACHED ${a.axisId} ${travelDeg.toFixed(1)} deg`);
  const x=/^\s*[+-]?(\d+\.?\d*|\.\d+)\s*$/.test(ans)?Number(ans):NaN;
  if(!Number.isFinite(x))return failed(`PROMPT_ANSWER_INVALID ${a.axisId}`);
  const expected=travelDeg-N*360,diff=((x-expected)%360+540)%360-180;
  if(Math.abs(diff)>tol)return failed(`MARK_OFFSET ${a.axisId} ${x} deg, the encoder says ${expected.toFixed(2)} deg`);
  const cpr=a.units.positionCountsPerRev.value;
  ms.push(m(caseId,`countsPerRevConfirmed:${a.axisId}`,cpr,'count/rev',cpr*tol/(N*360),1));
 }
 return tested(ms);
}
const KCF04:BenchCase={...torqueCase('KCF04',{
 script:(kit,p)=>revolutionScript(kit,p,true),
 /** Besides the mark: the guard again from the stored positions, and the velocity unit, on the steady creep (settleMs at creep before and in the window): the
  * mean differenced position against the mean velocityRadS the drive reports, apart by more than velocityUnitTolerance -> VELOCITY_UNIT_MISMATCH. */
 evaluate(t,kit,p){
  const e=t.ticks.findIndex(x=>allEnabled(x.feedback)),S=settleTicks(p),dt=TICK_MS/1000;
  if(e<0||e>=p.enableTimeoutTicks)return failed('ENABLE_TIMEOUT');
  const pos=(k:number,i:number)=>t.ticks[k]!.feedback[i]!.positionRad??NaN;
  for(let k=e+1;k<=Math.min(e+GUARD_TICKS,t.ticks.length-1);k++)if(kit.axes.some((_,i)=>!(Math.abs(pos(k,i)-pos(k-1,i))/dt<=3*p.creepSpeedRadS)))return failed('UNIT_GUARD_TRIPPED');
  for(const [i,a] of kit.axes.entries()){
   const creep=(k:number)=>torque(t.ticks[k]!)&&t.ticks[k]!.driveCommands[i]!.target===p.creepSpeedRadS;
   const steady=t.ticks.map((_,k)=>k>=S&&Array.from({length:S+1},(_,j)=>creep(k-j)).every(Boolean)),k0=steady.indexOf(true),k1=steady.lastIndexOf(true);
   if(k0<0||k1-k0<S)return failed(`NO_STEADY_CREEP ${a.axisId}`);
   const diff=(pos(k1,i)-pos(k0,i))/((k1-k0)*dt),v=t.ticks.slice(k0+1,k1+1).map(x=>x.feedback[i]!.velocityRadS??NaN),drive=v.reduce((x,y)=>x+y,0)/v.length;
   if(!(Math.abs(diff-drive)<=p.velocityUnitTolerance*Math.abs(diff)))return failed(`VELOCITY_UNIT_MISMATCH ${a.axisId}: differenced position ${diff.toFixed(4)} rad/s, the drive says ${drive.toFixed(4)} rad/s`);
  }
  return revolutionVerdict('KCF04',t,kit,p);
 },
}),requires:['KCF02']};

// ---- KCF01: the emergency stop at low speed (spec B1 §5: a record of what is observed, never a test of a safety function) ------------------------------------------
const ESTOP_SPEED_RADS=2,ESTOP_WAIT_TICKS=250,RELEASE_WATCH_TICKS=100;   // ponytail: 5 s for the press to show and the wheel to rest, 2 s after the release; policy keys if a bench needs others
const POWER_FAULTS:DriveFault[]=['EXTERNAL_TRIP','FEEDBACK_LOSS'];   // a drive that lost motor power (EXTERNAL_TRIP), or a slave gone from the bus with its logic power
/** Two rising faultReset edges with enable false from local tick `at` (the drive's Fault, then the worker's EXTERNAL_TRIP latch: session.py), then 3 quiet ticks. */
const RESET_TICKS=12,resetAt=(at:number,k:number)=>k-at>=0&&k-at<3||k-at>=6&&k-at<9;
/** Enable at rest; from `run` (or at once) creep `speed` while every axis is enabled, until something takes an axis out of Operation enabled (`cut`), then enable false;
 * from `reset` two faultReset edges. Returns the script's state for its `until`. */
function pressScript(kit:BenchKitV1,p:BenchPolicy,o:{speed:number;release:number;reset:number}){
 const st={on:-1,cut:-1};
 const commandsAt=(k:number,fb:DriveFeedbackV1[])=>{
  if(st.on<0&&k<=p.enableTimeoutTicks&&allEnabled(fb))st.on=k;
  if(st.on>=0&&st.cut<0&&k>st.on&&!allEnabled(fb))st.cut=k;
  const enable=st.on<0?k<p.enableTimeoutTicks:st.cut<0&&k<o.release;
  return kit.axes.map(a=>({axisId:a.axisId,seq:k+1,mode:'csv' as const,target:enable&&st.on>=0?o.speed:0,enable,quickStop:false,faultReset:resetAt(o.reset,k)}));
 };
 return {st,commandsAt};
}
const KCF01:BenchCase={...torqueCase('KCF01',{
 script(kit,p){
  const press=p.enableTimeoutTicks+settleTicks(p),release=press+ESTOP_WAIT_TICKS,reset=release+RELEASE_WATCH_TICKS,ticks=reset+RESET_TICKS;
  const {st,commandsAt}=pressScript(kit,p,{speed:ESTOP_SPEED_RADS,release,reset});
  return {ticks,expectedFaults:POWER_FAULTS,commandsAt,
   prompts:[{id:'estopPress',atTick:press,motion:'running',text:`KCF01: both wheels turn at ${ESTOP_SPEED_RADS} rad/s. Press the emergency stop now, then press Enter.`},
    {id:'estopRelease',atTick:release,motion:'running',text:'KCF01: release the emergency stop, then press Enter. Nothing may turn for the next 2 s; nothing is enabled.'},
    {id:'estopStopped',atTick:ticks,text:'KCF01: when you pressed the button, did both wheels come to a full stop? Answer "đã dừng" if they did.'}],
   until:k=>st.on<0&&k>p.enableTimeoutTicks?'ENABLE_TIMEOUT':k===release&&st.cut<0?'ESTOP_NOT_OBSERVED':false};
 },
 /** The press shows as an axis out of Operation enabled after the press prompt was asked (`cut`); rest = every |velocity| <= restSpeedRadS, estopToRestMs from the
  * cut, one tick of uncertainty. After the tick that showed the cut no enable is sent; from rest on nothing turns (AUTO_RESTART_OBSERVED), and at least
  * RELEASE_WATCH_TICKS follow the release. A slave that left the bus with its logic power (FEEDBACK_LOSS before the release) cannot show rest: tested with reason
  * REST_NOT_OBSERVABLE_LOGIC_POWER_CUT only if the operator saw the wheels stop ("đã dừng"). */
 evaluate(t,kit,p){
  const e=t.ticks.findIndex(x=>allEnabled(x.feedback)),press=answerOf(t,'estopPress'),release=answerOf(t,'estopRelease');
  if(e<0||e>=p.enableTimeoutTicks)return failed('ENABLE_TIMEOUT');
  if(press?.askedAt===undefined||release?.askedAt===undefined||release.answeredAt===undefined)return failed('PROMPT_NOT_ANSWERED');
  if(![press.askedAt,release.askedAt,release.answeredAt].every(Number.isSafeInteger)
   ||press.askedAt<0||release.askedAt<press.askedAt||release.answeredAt<release.askedAt||release.answeredAt>t.ticks.length)return failed('PROMPT_NOT_ANSWERED');
  if(t.ticks.slice(e,press.askedAt).some(x=>!allEnabled(x.feedback)))return failed('LEFT_ENABLED');
  const cut=t.ticks.findIndex((x,k)=>k>=press.askedAt!&&!allEnabled(x.feedback));
  if(cut<0)return failed('ESTOP_NOT_OBSERVED');
  if(t.ticks.slice(cut+1).some(x=>x.driveCommands.some(c=>c.enable)))return failed('ENABLE_SENT_AFTER_ESTOP');   // tick cut's command was decided on the feedback before it
  if(t.ticks.length-release.answeredAt<RELEASE_WATCH_TICKS)return failed('RELEASE_WATCH_SHORT');
  const still=(x:BenchTickRecord)=>x.feedback.every(f=>f.velocityRadS!==null&&Math.abs(f.velocityRadS)<=p.restSpeedRadS);
  if(t.ticks.slice(cut,release.answeredAt).some(x=>x.feedback.some(f=>f.fault==='FEEDBACK_LOSS'))){
   // FEEDBACK_LOSS stays latched until reset. A good bus exchange updates velocity even while that latch is set.
   // Conversely the worker retains the last velocity on a missing exchange, so it cannot establish rest for that tick.
   const cyclesPerTick=TICK_MS/kit.bus.cycleMs;
   let blind=false;
   for(let k=release.askedAt*cyclesPerTick;k<t.ticks.length*cyclesPerTick;k++){
    const row=t.cycles[k],tick=Math.floor(k/cyclesPerTick);
    const watching=tick>=release.answeredAt;
    if(row?.wkc!==kit.axes.length){blind||=watching;continue;}
    for(const [i,a] of kit.axes.entries()){
     const sample=row.axes[i];
     if(sample?.axisId!==a.axisId||sample.velocityRaw===null){blind||=watching;continue;}
     if(Math.abs(sample.velocityRaw)>p.restSpeedRadS*a.units.velocityRawPerRadS.value)return failed('AUTO_RESTART_OBSERVED');
    }
    if((k+1)%cyclesPerTick!==0)continue;
    const x=t.ticks[tick]!;
    if(x.feedback.some(f=>f.velocityRadS!==null&&Math.abs(f.velocityRadS)>p.restSpeedRadS))return failed('AUTO_RESTART_OBSERVED');
    if(!still(x))blind||=watching;
   }
   if(blind)return failed('RELEASE_WATCH_UNOBSERVABLE');
   return answerOf(t,'estopStopped')?.answer.trim()==='đã dừng'?{status:'tested',reason:'REST_NOT_OBSERVABLE_LOGIC_POWER_CUT',measurements:[]}:failed('ESTOP_STOP_NOT_CONFIRMED');
  }
  const rest=t.ticks.findIndex((x,k)=>k>=cut&&still(x));
  if(rest<0||rest>=release.answeredAt)return failed('NOT_AT_REST');
  if(!t.ticks.slice(rest).every(still))return failed('AUTO_RESTART_OBSERVED');
  return tested([m('KCF01','estopToRestMs',(rest-cut)*TICK_MS,'ms',TICK_MS)]);
 },
}),requires:['KCF02','KCF04']};

// ---- KCF09: STO pulled while enabled at rest (observation only; cuttable) ----------------------------------------------------------------------------------------
const KCF09=torqueCase('KCF09',{
 script(kit,p){
  const pull=p.enableTimeoutTicks+settleTicks(p),plug=pull+ESTOP_WAIT_TICKS,ticks=plug+RESET_TICKS;
  const {st,commandsAt}=pressScript(kit,p,{speed:0,release:plug,reset:plug});
  return {ticks,expectedFaults:POWER_FAULTS,commandsAt,
   prompts:[{id:'stoPull',atTick:pull,motion:'running',text:'KCF09 (observation only): both axes are enabled at rest. Pull the STO connector now, then press Enter; or answer "bỏ qua" to skip this case.'},
    {id:'stoPlug',atTick:plug,motion:'running',text:'KCF09: plug the STO connector back in, then press Enter.'}],
   until:(k,_,a)=>a.some(q=>q.id==='stoPull'&&q.answer.trim()==='bỏ qua')||(st.on<0&&k>p.enableTimeoutTicks?'ENABLE_TIMEOUT':k===plug&&st.cut<0?'STO_NOT_OBSERVED':false)};
 },
 /** What the drive reports once STO is pulled: per axis the first nonzero error code (0 if none) before the plug, as a measurement; nothing is judged beyond that it showed. */
 evaluate(t,kit,p){
  const pull=answerOf(t,'stoPull'),plug=answerOf(t,'stoPlug');
  if(pull?.answer.trim()==='bỏ qua')return {status:'not_run',reason:'operator_skipped',measurements:[]};
  const e=t.ticks.findIndex(x=>allEnabled(x.feedback));
  if(e<0||e>=p.enableTimeoutTicks)return failed('ENABLE_TIMEOUT');
  if(pull?.askedAt===undefined||plug?.askedAt===undefined)return failed('PROMPT_NOT_ANSWERED');
  const cut=t.ticks.findIndex((x,k)=>k>=pull.askedAt!&&!allEnabled(x.feedback));
  if(cut<0||cut>plug.askedAt)return failed('STO_NOT_OBSERVED');
  const seen=t.ticks.slice(cut,plug.askedAt);
  return tested(kit.axes.map((a,i)=>m('KCF09',`stoErrorCode:${a.axisId}`,seen.map(x=>x.vendor[i]!.errorCode??0).find(c=>c!==0)??0,'code',0)));
 },
});

/** KCF03 on the given registered bench signals (bench-signals.ts), played one after the other. The check is the same for any signal: wherever the commanded
 * speed has not changed for settleMs, |measured - commanded| <= relative x |commanded| + absolute. */
export function trackingCase(signals:BenchSignal[]):BenchCase{
 const lengths=(p:BenchPolicy)=>signals.map(s=>s.kind==='hold'?s.ticks:(s.kind==='step'?s.atTick:benchMotionEndTick(s)+1)+2*settleTicks(p));
 return torqueCase('KCF03',{
  script(kit,p){
   const len=lengths(p),total=len.reduce((a,b)=>a+b,0),steep=signals.find(s=>s.kind==='trapezoid'&&Math.abs(s.acceleration)>kit.limits.maxAccelRadS2);   // P13
   if(steep?.kind==='trapezoid')return {ticks:0,commandsAt:()=>[],refused:`TRAPEZOID_ACCEL_ABOVE_LIMIT ${steep.acceleration} rad/s2 > maxAccelRadS2 ${kit.limits.maxAccelRadS2}`};
   return afterEnable(kit,p,total,j=>{
    if(j>=total)return {enable:false};
    let i=0;for(;j>=len[i]!;i++)j-=len[i]!;
    return {target:benchTarget(signals[i]!,0,j,'csv')};
   });
  },
  evaluate(t,kit,p){
   const S=settleTicks(p);let worst=0,n=0;
   for(let k=S;k<t.ticks.length;k++){
    const x=t.ticks[k]!;
    if(!torque(x))continue;
    for(const [i,c] of x.driveCommands.entries()){
     if(t.ticks.slice(k-S,k).some(y=>!torque(y)||Math.abs(y.driveCommands[i]!.target-c.target)>1e-9)||x.feedback[i]!.state!=='enabled')continue;
     const v=x.feedback[i]!.velocityRadS,tol=p.trackingToleranceRadS.relative*Math.abs(c.target)+p.trackingToleranceRadS.absolute,err=v===null?Infinity:Math.abs(v-c.target);
     if(err>tol)return failed(`trackingToleranceRadS exceeded: ${c.axisId} at tick ${k}, |${v}-${c.target}| > ${tol.toFixed(3)} rad/s`);
     worst=Math.max(worst,err);n++;
    }
   }
   return n?tested([m('KCF03','trackingErrorMaxRadS',worst,'rad/s',resolution(kit).velocity,n)]):failed('NO_SETTLED_SAMPLE');
  },
 });
}
/** Registered sizes (BENCH_AMPLITUDES.wheelRadS) in both directions: reverse exists only on the bench (the simulated wheel bench runs forward only). */
const KCF03_SIGNALS:BenchSignal[]=[...[2,5].flatMap(a=>[1,-1].flatMap(sign=>[
 {kind:'step' as const,amplitude:sign*a,atTick:0},{kind:'trapezoid' as const,distance:sign*a*1.5,peakVelocity:a,acceleration:10,atTick:0}])),{kind:'hold',ticks:2*25}];

const KCF05=torqueCase('KCF05',{
 reads:['605A:00'],
 script:(kit,p)=>{const S=settleTicks(p);return afterEnable(kit,p,3*S,j=>j<S?{target:2}:j<3*S?{quickStop:true}:{enable:false});},
 evaluate(t,kit,p){
  const q=t.ticks.findIndex(x=>x.driveCommands.every(c=>c.quickStop));
  if(q<0)return failed('QUICK_STOP_NOT_SENT');
  const end=t.ticks.findIndex((x,k)=>k>q&&!x.driveCommands.every(c=>c.quickStop)),held=t.ticks.slice(q,end<0?undefined:end);
  let stopMs=0;
  for(const [i,a] of kit.axes.entries()){
   const option=t.objects?.[a.axisId]?.['605A:00'],states=held.map(x=>x.feedback[i]!.state);
   if(option===undefined)return {status:'not_run',reason:'OBJECT_NOT_READ 605A:00',measurements:[]};
   if(states.includes('enabled'))return failed('ENABLED_DURING_QUICK_STOP');
   if(states[0]!=='quick_stop')return failed(`QUICK_STOP_NOT_ENTERED ${a.axisId}:${states[0]}`);
   const want=[1,2,3].includes(option)?'disabled':[5,6,7].includes(option)?'quick_stop':null;
   if(!want)return failed(`QUICK_STOP_OPTION_NOT_COVERED 605Ah=${option}`);
   if(states.at(-1)!==want)return failed(`QUICK_STOP_END_STATE ${a.axisId}: ${states.at(-1)}, 605Ah=${option} gives ${want}`);
   const rest=held.findIndex(x=>Math.abs(x.feedback[i]!.velocityRadS??Infinity)<=p.restSpeedRadS);
   if(rest<0)return failed(`NOT_AT_REST ${a.axisId}`);
   stopMs=Math.max(stopMs,(rest+1)*TICK_MS);
  }
  return tested([m('KCF05','quickStopTimeMs',stopMs,'ms',TICK_MS)]);
 },
});

/** First tick (index) of a rising faultReset edge on a new seq, after `from`. */
const resetEdge=(t:CaseTrace,from:number)=>t.ticks.findIndex((x,k)=>k>from&&x.driveCommands.every(c=>c.faultReset)&&!t.ticks[k-1]!.driveCommands[0]!.faultReset&&x.driveCommands[0]!.seq>t.ticks[k-1]!.driveCommands[0]!.seq);
const tripped=(t:CaseTrace)=>t.ticks.findIndex(x=>x.feedback.every(f=>f.fault==='COMMAND_TIMEOUT'));

/** The fault is provoked from the host (the channel watchdog), which works on any drive: hold faultReset at 1, stop sending new seqs, send them again with
 * faultReset still 1 (no edge: the fault stays), then 0, then a rising edge. */
const KCF06=torqueCase('KCF06',{
 script:(kit,p)=>afterEnable(kit,p,48,j=>j<10?{}:j<13?{faultReset:true}:j<21?{faultReset:true,stale:true}:j<36?{faultReset:true,enable:false}:j<37?{enable:false}:j<42?{faultReset:true,enable:false}:{enable:false},{expectedFaults:['COMMAND_TIMEOUT']}),
 evaluate(t){
  const f=tripped(t);
  if(f<0)return failed('FAULT_NOT_LATCHED');
  const r=resetEdge(t,f);
  if(r<0)return failed('NO_RESET_EDGE');
  if(t.ticks.slice(f,r).some(x=>x.feedback.some(y=>y.state!=='fault')))return failed('FAULT_CLEARED_WITHOUT_EDGE');
  if(t.ticks[r]!.feedback.some(y=>y.state==='fault'||y.fault!==null))return failed('FAULT_NOT_CLEARED');
  return tested();
 },
});

const KCF07a=torqueCase('KCF07a',{
 script:(kit,p)=>{const S=settleTicks(p);return afterEnable(kit,p,S+40,j=>j<S?{target:p.creepSpeedRadS}:j<S+10?{target:p.creepSpeedRadS,stale:true}:j<S+35?{enable:false}:j<S+38?{enable:false,faultReset:true}:{enable:false},{expectedFaults:['COMMAND_TIMEOUT']});},
 evaluate(t,kit){
  const f=tripped(t),seq=t.ticks.map(x=>x.driveCommands[0]!.seq);
  if(f<0)return failed('WATCHDOG_DID_NOT_TRIP');
  let last=f;while(last>0&&seq[last]===seq[last-1])last--;
  const after=f-last;
  if(after>kit.channel.watchdogTicks)return failed(`WATCHDOG_LATE ${after} ticks > watchdogTicks ${kit.channel.watchdogTicks}`);
  if(resetEdge(t,f)<0||t.ticks.at(-1)!.feedback.some(y=>y.fault!==null))return failed('FAULT_NOT_CLEARED');
  return tested([m('KCF07a','watchdogTrippedAtTick',after,'tick',0)]);
 },
});

// KCF08: the real controller, unchanged, on both axes. Wheel geometry from the Serve fixture (the AMR whose drive the bench calibrates).
const kinematics=serveScene.robots[0]!.model.kinematics;
const PROFILE:[number,{vMps:number;omegaRadps:number;stopMode?:'normal'|'protective'}][]=[[10,{vMps:0,omegaRadps:0}],[50,{vMps:0.2,omegaRadps:0}],[50,{vMps:0.2,omegaRadps:0.5}],
 [50,{vMps:0,omegaRadps:0.5}],[30,{vMps:0,omegaRadps:0,stopMode:'normal'}],[30,{vMps:0,omegaRadps:0,stopMode:'protective'}]];
const PROFILE_TICKS=PROFILE.reduce((a,[n])=>a+n,0);
const setpointAt=(k:number)=>{let j=k-1;for(const [n,sp] of PROFILE){if(j<n)return sp;j-=n;}return PROFILE.at(-1)![1];};
export const kcf08Controller=(kit:BenchKitV1,p:BenchPolicy):DiffDriveBaseConfig=>({stopAware:true,axisLeft:kit.axes[0]!.axisId,axisRight:kit.axes[1]!.axisId,
 wheelRadiusM:kinematics.wheelRadiusM,wheelSeparationM:kinematics.wheelSeparationM,maxWheelAccelRadS2:kit.limits.maxAccelRadS2,enableTimeoutTicks:p.enableTimeoutTicks,
 trackingDegradedRadS:BASE_CONTROLLER_DEFAULTS.trackingDegradedRadS,trackingDegradedTicks:BASE_CONTROLLER_DEFAULTS.trackingDegradedTicks});
/** Runs the controller over ticks 1..PROFILE_TICKS; feedback(k) is what it sees at tick k (the feedback of tick k - 1). */
function drive(cfg:DiffDriveBaseConfig,feedback:(k:number)=>DriveFeedbackV1[]|undefined,onStep:(k:number,r:ReturnType<typeof diffDriveBaseV1.step>)=>void){
 let state=diffDriveBaseV1.init(cfg);
 return (k:number)=>{const fb=feedback(k);if(!fb)return;const r=diffDriveBaseV1.step(state,{tick:k,setpoint:setpointAt(k),feedback:fb});state=r.state;onStep(k,r);};
}
const KCF08=torqueCase('KCF08',{
 script(kit,p){
  const cfg=kcf08Controller(kit,p);let out:ReturnType<typeof diffDriveBaseV1.step>['commands']=[],last:DriveFeedbackV1[]=[];
  const tick=drive(cfg,()=>last,(_,r)=>{out=r.commands;});
  return {ticks:1+PROFILE_TICKS,meta:{controller:{id:diffDriveBaseV1.id,revision:diffDriveBaseV1.revision,config:cfg}},commandsAt(k,fb){
   // tick 0 asks for enable at rest: the controller needs a feedback for both axes before its first step; its seq n is sent as local seq n + 1
   if(k===0)return kit.axes.map(a=>({axisId:a.axisId,seq:1,mode:'csv' as const,target:0,enable:true,quickStop:false,faultReset:false}));
   last=fb;tick(k);return out.map(c=>({...c,seq:c.seq+1}));
  }};
 },
 evaluate(t,kit,p){
  const bad=t.ticks.flatMap(x=>validateBenchTick(x))[0];
  if(bad)return failed(`FEEDBACK_INVALID ${bad.path} ${bad.detail}`);
  const events:string[]=[],tick=drive(kcf08Controller(kit,p),k=>t.ticks[k-1]?.feedback,(_,r)=>events.push(...r.events.map(e=>e.code)));
  for(let k=1;k<=PROFILE_TICKS;k++)tick(k);
  const ev=events.find(e=>e==='DRIVE_FAULT'||e==='DRIVE_NOT_READY');
  if(ev)return failed(ev);
  if(t.ticks.length<=PROFILE_TICKS||t.ticks[PROFILE_TICKS]!.feedback.some(f=>f.state==='enabled'))return failed('PROTECTIVE_STOP_NOT_HELD');
  return tested();
 },
});

const soakTicks=(p:BenchPolicy)=>Math.round(p.soakMinutes*60*1000/TICK_MS);
const SOAK:BenchSignal={kind:'step',amplitude:2,atTick:0};
const KCF10=torqueCase('KCF10',{
 script:(kit,p)=>afterEnable(kit,p,soakTicks(p),j=>j<soakTicks(p)?{target:benchTarget(SOAK,0,j,'csv')}:{enable:false}),
 evaluate(t,kit,p){
  const run=t.ticks.filter(x=>torque(x)&&x.driveCommands.every(c=>c.target!==0));
  if(run.length!==soakTicks(p))return failed(`SOAK_SHORT ${run.length} of ${soakTicks(p)} ticks`);
  const wkc=t.cycles.filter(c=>c.wkc!==kit.axes.length).length;
  if(wkc)return failed(`WKC_ERRORS ${wkc} cycles`);
  if(run.slice(settleTicks(p)).some(x=>!allEnabled(x.feedback)))return failed('LEFT_ENABLED');
  return tested([m('KCF10','tickLatenessMaxMs',Math.max(...run.map(x=>x.latenessNs))/1e6,'ms',0,run.length),m('KCF10','wkcErrorCycles',0,'cycle',0,t.cycles.length)]);
 },
});

/** Last of a session: the silence ends it (only stop follows). */
const KCF07b=torqueCase('KCF07b',{
 script:(kit,p)=>{const s=afterEnable(kit,p,settleTicks(p),()=>({target:p.creepSpeedRadS}));return {...s,silence:{atTick:s.ticks,ms:p.silenceMs}};},
 evaluate(t,kit,p){
  const s=t.silence as {alState:string;slaves:{errorCode:number}[];axes:{positionRad:number;velocityRadS:number|null}[]}|undefined,before=t.ticks.at(-1)?.feedback;
  if(!s||!before)return failed('SILENCE_NOT_SENT');
  if(s.axes.some(a=>a.velocityRadS===null||Math.abs(a.velocityRadS)>p.restSpeedRadS))return failed('DRIVE_KEPT_RUNNING_WITHOUT_MASTER');
  if(s.alState==='OP'||s.slaves.some(x=>!x.errorCode))return failed('DRIVE_DID_NOT_LATCH');
  const travel=Math.max(...s.axes.map((a,i)=>Math.abs(a.positionRad-(before[i]!.positionRad??NaN))));
  return Number.isFinite(travel)?tested([m('KCF07b','travelDuringSilenceRad',travel,'rad',resolution(kit).position)]):failed('POSITION_UNKNOWN');
 },
});

/** The order (spec B1 §6): KCF02 -> KCF04 -> KCF01 first, KCF07b last because its silence ends the session. */
export const CONFORMANCE_CASES:readonly BenchCase[]=freezeCases([KCF02,KCF04,KCF01,trackingCase(KCF03_SIGNALS),KCF05,KCF06,KCF07a,KCF08,KCF09,KCF10,KCF07b]);   // frozen with its requires and reads: no code can add, drop or edit a case
