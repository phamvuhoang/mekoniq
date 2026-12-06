// R6-07 RDY01 (G-RDY1): VenueReadinessReportV1 answers Q1-Q3 from the model and the clearance result, Q4 from two comparable runs; schema-valid, sealed, and free of any
// claim about people outside the fixed D10 limitation. compareFleet refuses runs that are not comparable.
import {describe,expect,test} from 'vitest';
import {validateVenueReport} from '../../packages/lab-runtime/src/engineering/contracts';
import {projectNavigationModel,robotHeightBandM} from '../../packages/lab-runtime/src/engineering/navigation-model';
import {projectPhysicalModel} from '../../packages/lab-runtime/src/engineering/physical-model';
import {defaultNavigationPolicy,NAVIGATION_SCHEMA_HASH} from '../../packages/lab-runtime/src/v2/navigation2d/contracts';
import type {RunReport} from '../../packages/lab-runtime/src/v2/report';
import {assessClearance} from '../../packages/lab-runtime/src/venue/clearance';
import type {VenueSpatialModelV1} from '../../packages/lab-runtime/src/venue/contracts';
import {compareFleet,summariseRun} from '../../packages/lab-runtime/src/venue/fleet';
import {buildReadinessReport,REPORT_LIMITATIONS} from '../../packages/lab-runtime/src/venue/report';
import {worldHash} from '../../packages/lab-runtime/src/v2/assets';
import {projectVenueWorld} from '../../packages/lab-runtime/src/venue/projection';
const WORLD=worldHash(projectVenueWorld(readinessVenue()).world as {revision:number});
import {navigationFixture} from '../support/navigation2d';
import {asObserved,readinessVenue,rectP,twoRoomVenue} from '../support/venue';

const policy=defaultNavigationPolicy(),{input}=navigationFixture('serve'),ph=projectPhysicalModel(input,'amr-1',NAVIGATION_SCHEMA_HASH),model=projectNavigationModel(ph,policy);
const report=(v:VenueSpatialModelV1,fleet:Parameters<typeof buildReadinessReport>[2]=null)=>buildReadinessReport(v,assessClearance(v,model,policy,robotHeightBandM(ph)),fleet,'a'.repeat(64));
const valid=(r:unknown)=>validateVenueReport(r as never).problems;

/** A run report reduced to what summariseRun reads (the real ones come from IR-SIM in RDY03). */
function run(o:{worldHash?:string;robots:string[];seed?:number;world?:[string,number];handoff?:Record<string,number|null>;script?:[string,string,number][];status?:string}):RunReport{
 const script=o.script??[['guest-1','t-01',10],['guest-2','t-02',12]],ticks=o.handoff??{};
 const events=script.flatMap(([a,,],i)=>ticks[a]===null?[]:[{type:'DeliveryHandedOff',kind:'allocation',id:`al-${i}`,at:new Date(Date.parse('2026-11-01T00:00:00Z')+20*(ticks[a]??1000+500*i)).toISOString(),state:{lineId:`line-${i}`}}]);
 return {manifest:{runId:'x',seed:o.seed??61,scenario:{id:o.robots.length===1?'IR-VEN01':'IR-VEN02',revision:1,hash:o.robots.length===1?'h1':'h2'},world:{id:o.world?.[0]??'venue-r6-sample',revision:o.world?.[1]??1,hash:o.worldHash??WORLD}},
  outcome:{status:o.status??'completed',served:String(events.length),tick:5000,simTimeNs:'100000000000'},attention:[],
  workload:script.map(([actor,tableId,atTick],i)=>({actor,tableId,quantity:1,atTick,lineId:`line-${i}`})),entities:[],businessEvents:events,effects:[],
  metrics:{maxConcurrentMovers:1,distanceM:Object.fromEntries(o.robots.map((r,i)=>[r,10+i])),collision:{available:false,contacts:null,minSeparationM:null}},
  rejectedObservations:[],confirmations:[],faults:[]} as unknown as RunReport;
}

describe('RDY01 the readiness report',()=>{
 test('Q1 every table from the kitchen, Q2 the doorway with its elements and the widths, Q3 empty for a measured door; schema-valid and sealed',()=>{
  const r=report(readinessVenue());
  expect(valid(r)).toEqual([]);
  expect(r.venue).toMatchObject({id:'venue-r6-sample',revision:1,kind:'as_designed'});
  expect(r.reachability.map(x=>[x.fromStationId,x.stationId,x.reachable])).toEqual([['pass','t-01','yes'],['pass','t-02','yes'],['pass','t-03','yes'],['pass','t-04','yes']]);
  const door=r.restrictions.find(x=>x.portal?.openingId==='D1')!;
  expect(door).toMatchObject({widthM:0.9,requiredStraightM:r.thresholds.straightM,requiredRotateM:r.thresholds.rotateM,worstOutcome:'aligned_only'});
  expect(door.limitingElements.map(e=>e.id)).toEqual(['D1','D1']);
  expect(door.pairs.map(p=>p.toStationId)).toEqual(['t-01','t-02','t-03','t-04']);
  expect(r.survey).toEqual([]);
  expect(r.fleet).toBeNull();
  expect(r.limitations).toEqual(['REPORT_MODEL_OBSERVATION','REPORT_REVISION_KIND','REPORT_FOOTPRINT_HULL','REPORT_GRID','REPORT_NO_PEOPLE']);
  expect(report(readinessVenue()).digest).toBe(r.digest);
 });
 test('a nominal door near the threshold becomes a survey item, its assumption is listed, and the digest changes',()=>{
  const base=report(readinessVenue()),r=report(readinessVenue({clear:0.6,basis:'nominal'}));
  expect(r.digest).not.toBe(base.digest);
  expect(new Set(r.reachability.map(x=>x.reachable))).toEqual(new Set(['survey']));
  expect(r.survey).toEqual([expect.objectContaining({openingId:'D1',decisive:true,reason:'weak_basis_near_threshold'})]);
  expect(r.assumptions).toEqual([{code:'OPENING_NOMINAL',elements:['D1']}]);
 });
 test('a closed door: no table is reachable and nothing is offered as a restriction width',()=>{
  const r=report(readinessVenue({state:'closed'}));
  expect(r.reachability.map(x=>[x.reachable,x.reason])).toEqual(Array(4).fill(['no','disconnected']));
  expect(r.restrictions).toEqual([]);
 });
 test('the report never speaks about safety except in the fixed D10 limitation',()=>{
  // every string VALUE of the report (field names such as the policy's safetyMarginM are identifiers, not statements)
  const strings=(v:unknown):string[]=>typeof v==='string'?[v]:Array.isArray(v)?v.flatMap(strings):v&&typeof v==='object'?Object.values(v).flatMap(strings):[];
  for(const v of [twoRoomVenue({clear:0.68,basis:'nominal'}),readinessVenue({state:'closed'}),readinessVenue()])expect(strings(report(v)).filter(s=>/safe|an toàn|安全/i.test(s))).toEqual([]);
  expect(Object.entries(REPORT_LIMITATIONS).filter(([,s])=>/safe/i.test(s)).map(([k])=>k)).toEqual(['REPORT_MODEL_OBSERVATION']);
 });
 test('a report of another venue revision than its clearance result is refused',()=>{
  const a=assessClearance(readinessVenue(),model,policy,robotHeightBandM(ph));
  expect(()=>buildReadinessReport(readinessVenue({clear:0.8}),a)).toThrow('REPORT_VENUE_MISMATCH');
 });
});

describe('RDY01 the fleet comparison (Q4)',()=>{
 test('per-order times, makespan and distance from each run; repeat equality from the result digest',()=>{
  const one=run({robots:['amr-1'],handoff:{'guest-1':1500,'guest-2':3000}}),two=run({robots:['robot01','robot02'],handoff:{'guest-1':1500,'guest-2':2000}});
  const f=compareFleet(one,two,{single:one,double:two});
  expect(f.single.orders.map(o=>o.durationS)).toEqual([29.8,59.76]);
  expect([f.single.makespanS,f.double.makespanS]).toEqual([59.8,39.8]);
  expect([f.single.totalDistanceM,f.double.totalDistanceM]).toEqual([10,21]);
  expect(f.repeat).toEqual({single:true,double:true});
  expect(compareFleet(one,two,{double:run({robots:['robot01','robot02'],handoff:{'guest-1':1500,'guest-2':2001}})}).repeat).toEqual({single:null,double:false});
  const r=report(readinessVenue(),f);
  expect(valid(r)).toEqual([]);
  expect(r.limitations).toContain('REPORT_FLEET_SCENARIO');
  // runs on another world of the same id and revision (a hand-edited world) are refused by the report
  const off=compareFleet(run({robots:['amr-1'],worldHash:'f'.repeat(64)}),run({robots:['robot01','robot02'],worldHash:'f'.repeat(64)}));
  expect(()=>report(readinessVenue(),off)).toThrow('REPORT_FLEET_VENUE_MISMATCH');
 });
 test('an order not served leaves its time and the makespan empty, never estimated',()=>{
  const s=summariseRun(run({robots:['robot01','robot02'],handoff:{'guest-1':1500,'guest-2':null},status:'needs_attention'}));
  expect(s.orders[1]).toMatchObject({handedOffTick:null,durationS:null});
  expect(s.makespanS).toBeNull();
 });
 test.each<[string,RunReport,RunReport,string]>([
  ['another venue revision',run({robots:['a']}),run({robots:['b','c'],world:['venue-r6-sample',2]}),'FLEET_VENUE_MISMATCH'],
  ['another seed',run({robots:['a']}),run({robots:['b','c'],seed:62}),'FLEET_SEED_MISMATCH'],
  ['another order script',run({robots:['a']}),run({robots:['b','c'],script:[['guest-1','t-01',10],['guest-2','t-03',12]]}),'FLEET_ORDERS_MISMATCH'],
  ['two single-robot runs',run({robots:['a']}),run({robots:['b']}),'FLEET_ROBOT_COUNT'],
 ])('refuses %s',(_,a,b,code)=>{expect(()=>compareFleet(a,b)).toThrow(code);});
});

test('S-SCAN Task 11: a route through unobserved floor reaches the report as a survey, schema-valid',()=>{
 const r=report(asObserved(readinessVenue(),{errorBandM:0,regions:[{outer:rectP(0,0,6.5,7),holes:[]}]}));
 expect(valid(r)).toEqual([]);
 expect(r.reachability.find(x=>x.stationId==='t-02')).toMatchObject({reachable:'survey',reason:'route_through_unobserved'});
});
test('S-SCAN Task 11 review: a single-point route and a shared unobserved point reach the report as the clearance decided them',()=>{
 const moved=(h:Record<string,[[number,number],number]>,regions:{outer:[number,number][];holes:[number,number][][]}[])=>{const v=readinessVenue({basis:'derived'});
  return asObserved(v,{errorBandM:0,sliceBandM:null,declaredBy:'operator',regions,level:{stations:v.levels[0]!.stations.map(s=>h[s.id]?{...s,handoff:{position:h[s.id]![0],yawRad:h[s.id]![1]}}:s)}});};
 const one=report(moved({pass:[[1.41,3.61],0],'t-01':[[1.41,3.61],0]},[{outer:rectP(0,0,1.405,7),holes:[]}]));
 expect(valid(one)).toEqual([]);
 expect(one.reachability.find(x=>x.stationId==='t-01')).toMatchObject({outcome:'needs_survey',reason:'route_through_unobserved',reachable:'survey'});
 expect(one.survey).toContainEqual(expect.objectContaining({at:[1.41,3.61],decisive:true,reason:'route_through_unobserved'}));
 const shared=report(moved({'t-01':[[0.2,3.6],-Math.PI/2]},[]));
 expect(valid(shared)).toEqual([]);
 expect(shared.reachability.find(x=>x.stationId==='t-01')).toMatchObject({outcome:'blocked',reachable:'no'});
 expect(shared.survey.filter(s=>s.reason==='route_through_unobserved')).toEqual([{at:[1.4,3.6],openingId:null,elements:[],measure:'what stands on the route from pass to t-02 here: this area was not observed',decisive:true,thresholdsM:[],reason:'route_through_unobserved'}]);
});
