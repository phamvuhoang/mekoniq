import {createHash} from 'node:crypto';
import {canonicalBytes,type JsonValue} from '../../../../contracts/src';
import {hashJson} from '../hash';
import {TICK_MS} from '../clock';
import type {ArmTaskObservation} from './plant';
import {teachState,type TeachState,type TeachTick,type TeachInitial,type TeachRecordIdentity,type readTeachRecord} from './teach-record';
export interface RawPlant {stepRaw(targets:TeachTick['targets'],placements:TeachTick['placements']):Promise<ArmTaskObservation>}
export interface ReplayTolerance {qRad:number;dqRadS:number;gripperM:number;propM:number}
interface Difference{tick:number;quantity:'q'|'dq'|'dqTickMean'|'gripperOpeningM'|'heldPropIds'|'collisionIds'|'props';index:number|null;recorded:unknown;replayed:unknown}
interface Peak{value:number;tick:number;index:number}
/** `dqCompared`: exact mode compares the recorded dq itself (bit for bit); tolerance mode compares the tick-mean velocity (q_t - q_t-1)/tick of recorded and replayed q against
 * `dqRadS`, because the instantaneous dq at a tick's end jumps by a single physics step's contact impulse (CLD14 B, run 48550680001). The instantaneous dq is then only observed:
 * `dqInstantaneousMax` is its largest difference, never a verdict. */
export interface ReplayResult {of:{runId:string;manifestSha256:string;platform:string};mode:'exact'|'tolerance';tolerance:ReplayTolerance|null;dqCompared:'instantaneous'|'tickMean';dqInstantaneousMax:Peak|null;ticks:number;stateDigest:string;recordedStateDigest:string;match:boolean;firstDivergence:Difference|null}
const tickMean=(q:readonly number[],previous:readonly number[])=>q.map((v,i)=>(v-previous[i]!)*1000/TICK_MS);
function firstDifference(tick:number,a:TeachState,b:TeachState,t:ReplayTolerance,mean:{recorded:number[];replayed:number[]}|null):Difference|null{
 const diff=(quantity:Difference['quantity'],index:number|null,recorded:unknown,replayed:unknown)=>({tick,quantity,index,recorded,replayed});
 for(let i=0;i<6;i++)if(Math.abs(a.q[i]!-b.q[i]!)>t.qRad)return diff('q',i,a.q[i],b.q[i]);
 if(mean){for(let i=0;i<6;i++)if(Math.abs(mean.recorded[i]!-mean.replayed[i]!)>t.dqRadS)return diff('dqTickMean',i,mean.recorded[i],mean.replayed[i]);}
 else for(let i=0;i<6;i++)if(Math.abs(a.dq[i]!-b.dq[i]!)>t.dqRadS)return diff('dq',i,a.dq[i],b.dq[i]);
 if(a.dqBasis!==b.dqBasis)return diff('dq',null,a.dqBasis,b.dqBasis);
 if(Math.abs(a.gripperOpeningM-b.gripperOpeningM)>t.gripperM)return diff('gripperOpeningM',null,a.gripperOpeningM,b.gripperOpeningM);
 for(const k of ['heldPropIds','collisionIds'] as const)if(hashJson(a[k])!==hashJson(b[k]))return diff(k,null,a[k],b[k]);
 if(a.props.length!==b.props.length)return diff('props',null,a.props,b.props);
 for(const [i,p] of a.props.entries()){const other=b.props[i]!;if(p.propId!==other.propId||p.restingOn!==other.restingOn||p.xyzStationM.some((v,j)=>Math.abs(v-other.xyzStationM[j]!)>t.propM))return diff('props',i,p,other);}
 return null;
}
export function replayTeachRecord(o:{record:Awaited<ReturnType<typeof readTeachRecord>>;plant:RawPlant;identity:TeachRecordIdentity;initial:TeachInitial;tolerance?:ReplayTolerance;endingAfterTick?:()=>void}){
 const {manifest,ticks,manifestSha256}=o.record,a=manifest.identity,b=o.identity;
 if(!manifest.coverage.complete)throw Error('TEACH_RECORD_INCOMPLETE');
 if(a.seed!==b.seed||a.policyDigest!==b.policyDigest||a.sceneDigest!==b.sceneDigest||hashJson(a.scenario)!==hashJson(b.scenario)||hashJson(a.plant)!==hashJson(b.plant)||hashJson(a.fixture)!==hashJson(b.fixture))throw Error('REPLAY_IDENTITY_MISMATCH');
 if(hashJson(o.initial)!==hashJson(manifest.initial))throw Error('REPLAY_INITIAL_STATE_MISMATCH');
 if(a.platform!==b.platform&&!o.tolerance)throw Error('REPLAY_PLATFORM_DIFFERS');
 const tolerance=o.tolerance??{qRad:0,dqRadS:0,gripperM:0,propM:0};
 if(Object.keys(tolerance).length!==4||(['qRad','dqRadS','gripperM','propM'] as const).some(k=>!Number.isFinite(tolerance[k])||tolerance[k]<0))throw Error('REPLAY_TOLERANCE_INVALID');
 return run();
 async function* run():AsyncGenerator<ArmTaskObservation,ReplayResult>{
  let previous=o.initial.q,recordedPrevious=o.initial.q,divergence:Difference|null=null,n=0,peak:Peak|null=null;const h=createHash('sha256');
  for(const t of ticks){const obs=await o.plant.stepRaw(t.targets,t.placements),s=teachState(obs,previous,t.targets.gripperOpeningM);h.update(canonicalBytes(s as unknown as JsonValue));n++;
   const mean=o.tolerance?{recorded:tickMean(t.state.q,recordedPrevious),replayed:tickMean(s.q,previous)}:null;
   if(o.tolerance)for(let i=0;i<6;i++){const v=Math.abs(t.state.dq[i]!-s.dq[i]!);if(!peak||v>peak.value)peak={value:v,tick:t.tick,index:i};}
   previous=s.q;recordedPrevious=t.state.q;divergence=firstDifference(t.tick,t.state,s,tolerance,mean);if(divergence||n===ticks.length)o.endingAfterTick?.();yield obs;if(divergence)break;}
  return {of:{runId:a.runId,manifestSha256,platform:a.platform},mode:o.tolerance?'tolerance':'exact',tolerance:o.tolerance??null,dqCompared:o.tolerance?'tickMean':'instantaneous',dqInstantaneousMax:peak,ticks:n,stateDigest:h.digest('hex'),recordedStateDigest:manifest.stateDigest,match:divergence===null,firstDivergence:divergence};
 }
}
