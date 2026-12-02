// R6-08 / plan P-15: the 1-robot and 2-robot runs of the SAME registered order script on the same venue model and seed, measured from their own run reports.
// Every number is a measurement of that scenario (R6-D11), never a capacity forecast. Nothing here decides which is better.
import {hashJson} from '../v2/hash';
import {sealDocument} from '../v2/navigation2d/contracts';
import {outcomeDigest,type RunReport} from '../v2/report';

const EPOCH_MS=Date.parse('2026-11-01T00:00:00Z');
const r3=(v:number)=>Math.round(v*1e3)/1e3;
export interface FleetRunSummary{
 scenario:{id:string;revision:number;hash:string};seed:number;world:{id:string;revision:number;hash:string};robots:number;
 outcome:{status:string;served:string;tick:number};attention:{reason:string;robotId:string|null}[];
 /** per order of the script: placed at its scripted tick, handed off at the DeliveryHandedOff of its line (null when it was not served) */
 orders:{actor:string;tableId:string;placedTick:number;handedOffTick:number|null;durationS:number|null}[];
 /** seconds from the first order to the last handoff; null unless every order was served */
 makespanS:number|null;distanceM:Record<string,number>;totalDistanceM:number;maxConcurrentMovers:number;
 /** sha256 of the replay comparison form (canonicalOutcome): equal digests = the same result */
 resultDigest:string;
}
export interface FleetComparisonV1{
 schemaVersion:1;documentType:'venue-fleet-comparison';digest:string;
 venue:{id:string;revision:number};orderScriptHash:string;seed:number;
 single:FleetRunSummary;double:FleetRunSummary;
 /** a second run of each scenario: equal when its result digest matches the first; null when it was not repeated */
 repeat:{single:boolean|null;double:boolean|null};
 notes:string[];
}
export const FLEET_NOTES=['FLEET_SCENARIO_MEASURE','FLEET_SOURCE_SERIALISES_MOVEMENT'] as const;

export function summariseRun(r:RunReport):FleetRunSummary{
 const m=r.manifest as unknown as {scenario:FleetRunSummary['scenario'];seed:number;world:FleetRunSummary['world']};
 const dtS=Number(BigInt(r.outcome.simTimeNs))/1e9/Math.max(1,r.outcome.tick);
 const handed=new Map<string,number>();
 for(const e of r.businessEvents)if(e.type==='DeliveryHandedOff'){const line=String(e.state.lineId);if(!handed.has(line))handed.set(line,Math.round((Date.parse(e.at)-EPOCH_MS)/1000/dtS));}
 const orders=(r.workload as unknown as {actor:string;tableId:string;atTick:number;lineId?:string}[]).map(w=>{const h=w.lineId?handed.get(w.lineId)??null:null;return {actor:w.actor,tableId:w.tableId,placedTick:w.atTick,handedOffTick:h,durationS:h===null?null:r3((h-w.atTick)*dtS)};});
 const all=orders.length>0&&orders.every(o=>o.handedOffTick!==null),distanceM=Object.fromEntries(Object.entries(r.metrics.distanceM).sort(([a],[b])=>a<b?-1:1).map(([k,v])=>[k,r3(v)]));
 return {scenario:{id:m.scenario.id,revision:m.scenario.revision,hash:m.scenario.hash},seed:m.seed,world:{id:m.world.id,revision:m.world.revision,hash:m.world.hash},robots:Object.keys(distanceM).length,
  outcome:{status:r.outcome.status,served:r.outcome.served,tick:r.outcome.tick},attention:r.attention.map(a=>({reason:String((a as {reason?:unknown}).reason),robotId:(a as {robotId?:string}).robotId??null})),
  orders,makespanS:all?r3((Math.max(...orders.map(o=>o.handedOffTick!))-Math.min(...orders.map(o=>o.placedTick)))*dtS):null,
  distanceM,totalDistanceM:r3(Object.values(r.metrics.distanceM).reduce((s,v)=>s+v,0)),maxConcurrentMovers:r.metrics.maxConcurrentMovers,resultDigest:outcomeDigest(r)};
}
const script=(s:FleetRunSummary)=>s.orders.map(o=>[o.actor,o.tableId,o.placedTick]);

/** Refuses runs that are not comparable: another venue or revision, another seed, another order script, or not one and two robots. */
export function compareFleet(single:RunReport,double:RunReport,repeat:{single?:RunReport;double?:RunReport}={}):FleetComparisonV1{
 const a=summariseRun(single),b=summariseRun(double);
 if(a.world.id!==b.world.id||a.world.revision!==b.world.revision||a.world.hash!==b.world.hash)throw new Error('FLEET_VENUE_MISMATCH');
 if(a.seed!==b.seed)throw new Error('FLEET_SEED_MISMATCH');
 if(JSON.stringify(script(a))!==JSON.stringify(script(b)))throw new Error('FLEET_ORDERS_MISMATCH');
 if(a.robots!==1||b.robots!==2)throw new Error('FLEET_ROBOT_COUNT');
 const same=(first:FleetRunSummary,again?:RunReport)=>{if(!again)return null;const s=summariseRun(again);if(s.scenario.hash!==first.scenario.hash||s.seed!==first.seed)throw new Error('FLEET_REPEAT_MISMATCH');return s.resultDigest===first.resultDigest;};
 return sealDocument<FleetComparisonV1>({schemaVersion:1,documentType:'venue-fleet-comparison',digest:'',venue:{id:a.world.id,revision:a.world.revision},orderScriptHash:hashJson(script(a)),seed:a.seed,single:a,double:b,
  repeat:{single:same(a,repeat.single),double:same(b,repeat.double)},notes:[...FLEET_NOTES]},'digest');
}
