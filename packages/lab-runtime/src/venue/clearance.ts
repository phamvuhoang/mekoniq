import {createNavigationController} from '../v2/navigation2d/controller';
import type {NavigationModel2DV1,NavigationPolicyV1,NavigationSceneV1} from '../v2/navigation2d/contracts';
import {sealDocument} from '../v2/navigation2d/contracts';
import {pointDistance} from '../v2/navigation2d/geometry';
import type {VenueSpatialModelV1} from './contracts';
import {closestPoint,pointInPolygon,segmentDistance} from './geometry';
import type {P} from './geometry';
import {minWidth,venueSceneParts,type ElementOrigin} from './projection';

export const CLEARANCE_METHOD='widest-path-grid-v1';
export type ClearanceOutcome='blocked'|'aligned_only'|'free_rotation'|'needs_survey'|'no_route';
export type ClearanceReason='narrower_than_robot'|'between_thresholds'|'rotation_clear'|'within_grid_error'|'weak_basis_near_threshold'|'planner_no_path'|'planner_budget'|'disconnected'|'handoff_missing'|'route_through_unobserved';
/** D04 bands of a clear width by basis (plan P-11): how far a nominal or assumed value may be from the truth. */
export const BASIS_BAND_M={measured:0,derived:0,nominal:0.05,assumed:0.10} as const;
const r4=(v:number)=>Math.round(v*1e4)/1e4;

export interface LimitingElement{id:string;kind:ElementOrigin['kind'];name:string|null;sourceRef:ElementOrigin['sourceRef'];partId:string;distanceM:number}
export interface PortalInfo{openingId:string;name:string|null;clearWidthM:number;basis:keyof typeof BASIS_BAND_M;bandM:number;state:'open'|'closed'}
export interface SurveyItem{at:[number,number];openingId:string|null;elements:string[];measure:string;decisive:boolean;thresholdsM:number[];reason:ClearanceReason}
export interface PairResult{
 fromStationId:string;toStationId:string;outcome:ClearanceOutcome;reason:ClearanceReason;
 /** 2 x the largest smallest clearance of any grid path; null when no path exists even for a point */
 bottleneckWidthM:number|null;bottleneckAt:[number,number]|null;widthCapped:boolean;
 limitingElements:LimitingElement[];portal:PortalInfo|null;
 /** widest grid path (cells where direction changes) and the footprint-aware planner route when it was asked */
 widestPath:[number,number][];plannerRoute:[number,number][]|null;
 survey:SurveyItem[];
}
export interface ClearanceAssessmentV1{
 schemaVersion:1;documentType:'venue-clearance-assessment';digest:string;method:typeof CLEARANCE_METHOD;
 venue:{id:string;revision:number;digest:string;kind:VenueSpatialModelV1['kind']};
 robot:{robotId:string;navigationModelDigest:string;heightBandM:[number,number];footprintMinWidthM:number;circumscribedRadiusM:number};
 policy:{id:string;revision:number;hash:string;gridResolutionM:number;safetyMarginM:number};
 thresholds:{straightM:number;rotateM:number;gridErrorM:number};
 pairs:PairResult[];
 survey:SurveyItem[];
 limitations:string[];
}
export const CLEARANCE_LIMITATIONS=['the footprint is a conservative hull of primitive bounds: blocked does not prove the real robot cannot pass','movable obstacles are taken where they were declared','people are not in the model','widths are measured on the policy grid; a result within the grid error is needs_survey','the planner is an 8-heading lattice: aligned_only needs a route it can find','a result is an observation in the model, not a site survey and not a statement about safety with people'];

/** Pairs of plan P-13: every kitchen (else parking) handoff to every table and coffee pickup. */
export function stationPairs(v:VenueSpatialModelV1){
 const s=[...v.levels[0]!.stations].sort((a,b)=>a.id<b.id?-1:1),kitchens=s.filter(x=>x.kind==='kitchen'),from=kitchens.length?kitchens:s.filter(x=>x.kind==='parking');
 return from.flatMap(a=>s.filter(b=>b.kind==='table'||b.kind==='coffee_pickup').map(b=>({from:a,to:b})));
}

/** Clearance check of R6-D07 / spec §6 (plan P-09..P-13): a pure function of the venue, the robot's navigation model, the policy and the robot's height band. */
export function assessClearance(venue:VenueSpatialModelV1,model:NavigationModel2DV1,policy:NavigationPolicyV1,robotBandM:[number,number]):ClearanceAssessmentV1{
 const l=venue.levels[0]!,p=policy.parameters,res=p.gridResolutionM,c=p.safetyMarginM,hull=model.footprint.verticesM as P[];
 const W=minWidth(hull),R=Math.max(...hull.map(v=>Math.hypot(v[0],v[1]))),e=Math.SQRT2*res,straight=W+2*c,rotate=2*(R+c),cap=R+c+2*res;
 const {parts,issues}=venueSceneParts(venue,robotBandM);
 if(issues.length)throw new Error(issues.map(i=>i.code).join(','));
 const b=l.outline.reduce((m,q)=>({x:Math.max(m.x,q[0]!),y:Math.max(m.y,q[1]!)}),{x:0,y:0}),nx=Math.round(b.x/res)+1,ny=Math.round(b.y/res)+1,N=nx*ny;
 const at=(k:number):P=>[(k%nx)*res,Math.floor(k/nx)*res],cell=(q:readonly number[])=>Math.min(ny-1,Math.max(0,Math.round(q[1]!/res)))*nx+Math.min(nx-1,Math.max(0,Math.round(q[0]!/res)));

 // 1. distance field with the nearest part of every cell, capped at `cap` (beyond it no threshold decision changes), quantised to 1 nm so floating noise never decides between equal passages
 const dist=new Float64Array(N).fill(cap),near=new Int32Array(N).fill(-1);
 parts.forEach((part,pi)=>{
  const xs=part.verticesM.map(v=>v[0]),ys=part.verticesM.map(v=>v[1]);
  const i0=Math.max(0,Math.floor((Math.min(...xs)-cap)/res)),i1=Math.min(nx-1,Math.ceil((Math.max(...xs)+cap)/res)),j0=Math.max(0,Math.floor((Math.min(...ys)-cap)/res)),j1=Math.min(ny-1,Math.ceil((Math.max(...ys)+cap)/res));
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const k=j*nx+i,d=Math.round(pointDistance([i*res,j*res],part.verticesM)*1e9)/1e9;if(d<dist[k]!||(d===dist[k]&&near[k]!>pi)){dist[k]=d;near[k]=pi;}}
 });
 const nbrs=(k:number)=>{const i=k%nx,out:number[]=[];if(i>0)out.push(k-1);if(i<nx-1)out.push(k+1);if(k>=nx)out.push(k-nx);if(k<N-nx)out.push(k+nx);return out;};

 // 2. point connectivity: segments between neighbour centres are free when both ends clear res/2 (endpoints are always seeds)
 const reach=(s:number,g:number)=>{const seen=new Uint8Array(N),stack=[s];seen[s]=1;while(stack.length){const k=stack.pop()!;if(k===g)return true;for(const n of nbrs(k))if(!seen[n]&&(dist[n]!>res/2||n===g)){seen[n]=1;stack.push(n);}}return false;};

 // 3. widest path (maximin), deterministic: larger bottleneck first, then lower cell index
 const widest=(s:number,g:number)=>{
  const best=new Float64Array(N).fill(-1),prev=new Int32Array(N).fill(-1),done=new Uint8Array(N),heap:[number,number][]=[];
  const push=(v:number,k:number)=>{heap.push([v,k]);let i=heap.length-1;while(i>0){const q=(i-1)>>1;if(!better(heap[i]!,heap[q]!))break;[heap[i],heap[q]]=[heap[q]!,heap[i]!];i=q;}};
  const better=(a:[number,number],b:[number,number])=>a[0]>b[0]||(a[0]===b[0]&&a[1]<b[1]);
  const pop=()=>{const top=heap[0]!,last=heap.pop()!;if(heap.length){heap[0]=last;let i=0;for(;;){const L=2*i+1,Rr=L+1;let m=i;if(L<heap.length&&better(heap[L]!,heap[m]!))m=L;if(Rr<heap.length&&better(heap[Rr]!,heap[m]!))m=Rr;if(m===i)break;[heap[i],heap[m]]=[heap[m]!,heap[i]!];i=m;}}return top;};
  best[s]=dist[s]!;push(best[s]!,s);
  while(heap.length){const [v,k]=pop();if(done[k])continue;done[k]=1;if(k===g)break;for(const n of nbrs(k)){const w=Math.min(v,dist[n]!);if(!done[n]&&w>best[n]!){best[n]=w;prev[n]=k;push(w,n);}}}
  // many paths share the best bottleneck; the reported one is the shortest (4-neighbour BFS) through cells at least that clear, so the bottleneck is the real constriction
  const v=best[g]!,from=new Int32Array(N).fill(-2),queue=[s];from[s]=-1;
  for(let h=0;h<queue.length&&from[g]===-2;h++)for(const n of nbrs(queue[h]!))if(from[n]===-2&&(dist[n]!>=v||n===g)){from[n]=queue[h]!;queue.push(n);}
  const path:number[]=[];for(let k=g;k>=0;k=from[k]!)path.push(k);
  void prev;return path.reverse();
 };

 const origins=parts.map(q=>q.origin);
 const limiting=(q:P):LimitingElement[]=>{
  const cands=parts.map((part,pi)=>{const cp=closestPoint(q,part.verticesM);return {pi,cp,d:Math.hypot(cp[0]-q[0],cp[1]-q[1])};}).filter(x=>x.d<=cap+res).sort((a,b)=>a.d-b.d||a.pi-b.pi);
  if(!cands.length)return [];
  const first=cands[0]!,dir=[first.cp[0]-q[0],first.cp[1]-q[1]];
  // the other side: the nearest part whose closest point lies more than 90 degrees away from the first one's (two jambs of one door are both its limits)
  const second=cands.find(x=>x.pi!==first.pi&&(x.cp[0]-q[0])*dir[0]!+(x.cp[1]-q[1])*dir[1]!<0);
  return [first,...second?[second]:[]].map(x=>{const o=origins[x.pi]!;return {id:o.id,kind:o.kind,name:o.name,sourceRef:o.sourceRef,partId:parts[x.pi]!.id,distanceM:r4(x.d)};});
 };
 const portalAt=(q:P):PortalInfo|null=>{
  const hit=l.openings.map(o=>({o,d:segmentDistance(q,o.segment[0] as P,o.segment[1] as P)})).filter(x=>x.d<=x.o.clearWidthM.value/2+res).sort((a,b)=>a.d-b.d||(a.o.id<b.o.id?-1:1))[0];
  if(!hit)return null;
  const basis=hit.o.clearWidthM.basis;
  return {openingId:hit.o.id,name:hit.o.sourceRef.name,clearWidthM:hit.o.clearWidthM.value,basis,bandM:BASIS_BAND_M[basis],state:hit.o.defaultState};
 };
 const simplify=(path:number[]):[number,number][]=>{const pts=path.map(at);return pts.filter((q,i)=>i===0||i===pts.length-1||((pts[i+1]![0]-q[0])*(q[1]-pts[i-1]![1])!==(pts[i+1]![1]-q[1])*(q[0]-pts[i-1]![0])));};

 // S-SCAN (plan 04 Task 11, D1, P6/P7): only for a revision with coverage. The scan band widens every threshold (max with the opening's band); floor outside the
 // observed regions, inside a hole, or everywhere when the robot is taller than the sliced band, was never looked at, so a route through it is not "reachable".
 const cov=venue.coverage,scanBand=cov?venue.capture?.errorBandM??0:0,slice=venue.capture?.sliceBandM??null,blind=!!cov&&!!slice&&robotBandM[1]>slice[1]!+1e-9;
 const observed=(q:P)=>!cov||(!blind&&cov.regions.some(r=>pointInPolygon(q,r.outer as P[])&&!r.holes.some(h=>pointInPolygon(q,h as P[]))));
 const firstUnobserved=(path:number[],route:[number,number][]|null):P|null=>{
  if(!cov)return null;
  for(const k of path){const q=at(k);if(!observed(q))return q;}
  if(route?.length&&!observed(route[0]!))return route[0]!;                     // a route of one point (handoffs in one cell) is that point
  for(let i=1;route&&i<route.length;i++){const [a,b]=[route[i-1]!,route[i]!],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/(res/2)));
   for(let t=1;t<=n;t++){const q:P=[a[0]+(b[0]-a[0])*t/n,a[1]+(b[1]-a[1])*t/n];if(!observed(q))return q;}}
  return null;
 };

 const robotId=model.robotId;
 // a planner scene of this venue only: same polygons as the compiled scene, the robot alone, no targets (a handoff in collision is a result, not a compile error)
 const planScene={schemaVersion:1,documentType:'navigation-scene',sceneDigest:'',world:{id:venue.id,revision:venue.revision,hash:venue.digest,widthM:b.x,heightM:b.y,obstacles:parts.map(q=>({id:q.id,verticesM:q.verticesM})),boundaries:[]},
  robots:[{robotId,model,initialPoseMap:[0,0,0],targetBindings:[]}],actors:[],zones:[],clock:{tickMs:20},engine:{id:'irsim_2d',version:'2.12.0',collisionMode:'stop'},policy,files:[],limitations:[]} as unknown as NavigationSceneV1;
 const plannerRoute=(from:[number,number,number],to:[number,number,number]):{route:[number,number][]|null;failure:'no_path'|'PLANNER_BUDGET_EXCEEDED'|null}=>{
  const ctl=createNavigationController(planScene);ctl.setGoal({robotId,commandId:'clearance',target:to});
  const route=ctl.route(robotId,from);return {route:route?route.map(([x,y])=>[r4(x),r4(y)] as [number,number]):null,failure:route?null:ctl.staticFailure!(robotId)};
 };

 const pairs:PairResult[]=stationPairs(venue).map(({from,to})=>{
  const base={fromStationId:from.id,toStationId:to.id,bottleneckWidthM:null,bottleneckAt:null,widthCapped:false,limitingElements:[],portal:null,widestPath:[],plannerRoute:null};
  if(!from.handoff||!to.handoff){const s=(from.handoff?to:from);return {...base,outcome:'needs_survey',reason:'handoff_missing',survey:[{at:[s.position[0]!,s.position[1]!],openingId:null,elements:[s.id],measure:`where the robot stands to serve ${s.id} (handoff position and heading)`,decisive:true,thresholdsM:[],reason:'handoff_missing'}]};}
  const a=from.handoff,z=to.handoff,s=cell(a.position),g=cell(z.position);
  if(!reach(s,g))return {...base,outcome:'no_route',reason:'disconnected',survey:[]};
  const path=widest(s,g);
  // the bottleneck value is the path minimum; among cells that tie, the reported spot is the one with the narrowest two-sided passage (a doorway, not a wall one side)
  const low=Math.min(...path.map(k=>dist[k]!)),ties=path.filter(k=>dist[k]===low).map(k=>{const lim=limiting(at(k));return {k,lim,two:lim.length===2?lim[0]!.distanceM+lim[1]!.distanceM:Infinity};}).sort((x,y)=>x.two-y.two||x.k-y.k);
  const bi=ties[0]!.k,lim=ties[0]!.lim,width=2*low,capped=low===cap,q=at(bi),portal=portalAt(q);
  const near=(t:number,band=0)=>Math.abs(width-t)<=e+band,band=Math.max(portal?.bandM??0,scanBand);
  let outcome:ClearanceOutcome,reason:ClearanceReason;
  if(band>0&&(near(straight,band)||near(rotate,band))){outcome='needs_survey';reason='weak_basis_near_threshold';}
  else if(!capped&&(near(straight)||near(rotate))){outcome='needs_survey';reason='within_grid_error';}
  else if(width<straight){outcome='blocked';reason='narrower_than_robot';}
  else if(capped||width>=rotate){outcome='free_rotation';reason='rotation_clear';}
  else{outcome='aligned_only';reason='between_thresholds';}
  let route:[number,number][]|null=null;
  if(outcome!=='blocked'){
   const r=plannerRoute([a.position[0]!,a.position[1]!,a.yawRad],[z.position[0]!,z.position[1]!,z.yawRad]);route=r.route;
   if(!route&&outcome!=='needs_survey'){if(r.failure==='PLANNER_BUDGET_EXCEEDED'){outcome='needs_survey';reason='planner_budget';}else{outcome='blocked';reason='planner_no_path';}}
  }
  const thresholds=[straight,rotate].filter(t=>near(t,band)).map(r4);
  const survey:SurveyItem[]=outcome==='needs_survey'?[{at:[r4(q[0]),r4(q[1])],openingId:portal?.openingId??null,elements:[...new Set(lim.map(x=>x.id))],
   measure:portal?`clear width of opening ${portal.name??portal.openingId} (now ${portal.clearWidthM} m, ${portal.basis})`:`free width between ${[...new Set(lim.map(x=>x.name??x.id))].join(' and ')}`,decisive:true,thresholdsM:thresholds,reason}]
   :portal&&portal.bandM>0?[{at:[r4(q[0]),r4(q[1])],openingId:portal.openingId,elements:[portal.openingId],measure:`clear width of opening ${portal.name??portal.openingId} (now ${portal.clearWidthM} m, ${portal.basis})`,decisive:false,thresholdsM:[],reason}]:[];
  const u=firstUnobserved(path,route);
  if(u){
   const decisive=outcome==='free_rotation'||outcome==='aligned_only';if(decisive){outcome='needs_survey';reason='route_through_unobserved';}
   survey.push({at:[r4(u[0]),r4(u[1])],openingId:null,elements:[],measure:`what stands on the route from ${from.id} to ${to.id} here: this area was not observed`,decisive,thresholdsM:[],reason:'route_through_unobserved'});
  }
  return {...base,outcome,reason,bottleneckWidthM:r4(width),bottleneckAt:[r4(q[0]),r4(q[1])],widthCapped:capped,limitingElements:lim,portal,widestPath:simplify(path),plannerRoute:route,survey};
 });
 // one item per place; at an unobserved point a decisive item (with its own route) wins over the note of a pair already blocked there, in the first one's place
 const kept=new Map<string,SurveyItem>();
 for(const s of pairs.flatMap(x=>x.survey)){const k=`${s.openingId??s.elements.join('+')}@${s.at.join(',')}`,o=kept.get(k);if(!o||(s.reason==='route_through_unobserved'&&s.decisive&&!o.decisive))kept.set(k,s);}
 const survey=[...kept.values()].sort((x,y)=>Number(y.decisive)-Number(x.decisive));
 return sealDocument<ClearanceAssessmentV1>({schemaVersion:1,documentType:'venue-clearance-assessment',digest:'',method:CLEARANCE_METHOD,
  venue:{id:venue.id,revision:venue.revision,digest:venue.digest,kind:venue.kind},
  robot:{robotId,navigationModelDigest:model.modelDigest,heightBandM:robotBandM,footprintMinWidthM:r4(W),circumscribedRadiusM:r4(R)},
  policy:{id:policy.id,revision:policy.revision,hash:policy.hash,gridResolutionM:res,safetyMarginM:c},
  thresholds:{straightM:r4(straight),rotateM:r4(rotate),gridErrorM:r4(e)},pairs,survey,limitations:CLEARANCE_LIMITATIONS},'digest');
}
