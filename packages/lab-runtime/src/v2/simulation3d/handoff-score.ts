// The handoff scorer (A0/X0 spec §7.3, §8, T-D29): scores each handoff of a tick stream in the station frame against HandoffInterfaceV1, after the run (the joint
// world stream) or live (the arm task runner). Pure; it shares no code with the joint path's own dock and receipt decisions, which shaped the run being scored.
import {TICK_MS} from '../clock';
import {HANDOFF_SEQUENCE,toStation,type HandoffInterfaceV1,type StationMount} from './handoff-interface';
import type {WorldEvidenceRecord} from '../../../../contracts/generated/navigation2d';

export type HandoffStep=typeof HANDOFF_SEQUENCE[number];
/** Một tick trong hệ trục trạm. receiver null = bên nhận vắng mặt ở tick này. */
export interface HandoffTickSample {tick:number;receiver:{centerXyM:[number,number];yawRad:number;topZM:number;linearMps:number;angularRadps:number}|null;
 gripper:{commandedOpen:boolean;heldPropIds:readonly string[]};armAtWithdrawalEnd:boolean;props:readonly {propId:string;xyzM:[number,number,number];onReceiver:boolean}[]}
export const HANDOFF_CLAUSES=['receiver.center','receiver.yaw','receiver.topHeight','receiver.atRest','giver.afterReady','giver.insideMargin','giver.relativeSpeed','giver.hold','giver.placeTolerance','giver.withdrawal','receiver.stay'] as const;
type Clause=typeof HANDOFF_CLAUSES[number];
export interface HandoffClauseResult {clause:Clause;promise:'P-R'|'P-G';status:'pass'|'fail'|'not_run';measured:number|null;limit:number|null;tick:number|null;reason:string|null}
export interface HandoffResult {propId:string;steps:Record<HandoffStep,number|null>;clauses:HandoffClauseResult[]}
export interface HandoffScore {handoffs:HandoffResult[];violations:{propId:string;clause:string}[];complete:boolean}
type Receiver=NonNullable<HandoffTickSample['receiver']>;type Verdict=Omit<HandoffClauseResult,'clause'|'promise'>;

const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const INCOMPLETE='stream_incomplete';
const v=(status:Verdict['status'],measured:number|null,limit:number|null,tick:number|null,reason:string|null=null):Verdict=>({status,measured:measured!==null&&Number.isFinite(measured)?measured:null,limit,tick,reason});
/** How far the prop centre lies inside the edge of the region around the receiver centre (station axes; negative outside). */
const inset=(iface:HandoffInterfaceV1,c:readonly number[],p:readonly number[])=>Math.min(iface.receiver.region.halfExtentM[0]!-Math.abs(p[0]!-c[0]!),iface.receiver.region.halfExtentM[1]!-Math.abs(p[1]!-c[1]!));
/** Vật nằm trên bên nhận, trong biên radiusM+comMarginM tính từ mép vùng nhận quanh tâm bên nhận, và kẹp không giữ: cái runner cấp cho plant làm releaseObservation. */
export function restingInsideMargin(iface:HandoffInterfaceV1,receiverCentreXyM:readonly number[],prop:{xyzM:readonly number[];onReceiver:boolean;held:boolean}):boolean{
 return prop.onReceiver&&!prop.held&&inset(iface,receiverCentreXyM,prop.xyzM)>=iface.payload.radiusM+iface.transfer.comMarginM;
}

/** Scores every handoff of `stream` (spec §7.3). A handoff starts at `place`: the first tick of a hold episode of a prop at which the gripper is commanded open while holding it (held at that tick or the one before).
 * complete: a contiguous, non-empty stream with at least one handoff, every one of which reached depart_allowed (a failed handoff that never departs is incomplete too). Scoring stops at the first missing tick; a clause that needs ticks the stream lacks is not_run 'stream_incomplete' (never pass), and the first fail blocks the later clauses (P10). */
export function scoreHandoff(iface:HandoffInterfaceV1,stream:readonly HandoffTickSample[]):HandoffScore{
 let n=0;while(n<stream.length&&stream[n]!.tick===stream[0]!.tick+n)n++;
 if(!n)return {handoffs:[],violations:[],complete:false};
 const S=stream.slice(0,n),t0=S[0]!.tick,last=S[n-1]!.tick,at=(t:number)=>S[t-t0]!,r=iface.receiver,tr=iface.transfer,margin=iface.payload.radiusM+tr.comMarginM;
 const ready=(s:HandoffTickSample)=>{const x=s.receiver;return !!x&&Math.hypot(...x.centerXyM)<=r.centerToleranceM&&Math.abs(wrap(x.yawRad))<=r.yawToleranceRad&&Math.abs(x.linearMps)<=r.atRest.maxLinearMps&&Math.abs(x.angularRadps)<=r.atRest.maxAngularRadps;};
 const places:{propId:string;tick:number}[]=[],open=new Set<string>();
 // held at t-1 or t: a recorded tick carries the command that produced it, so the snapshot of the tick the open command lands may already show the prop let go
 S.forEach((s,i)=>{const held=new Set([...(S[i-1]?.gripper.heldPropIds??[]),...s.gripper.heldPropIds]);for(const id of open)if(!held.has(id))open.delete(id);if(s.gripper.commandedOpen===true)for(const id of held)if(!open.has(id)){open.add(id);places.push({propId:id,tick:s.tick});}});
 const handoffs=places.map(({propId:id,tick:P}):HandoffResult=>{
  const prop=(t:number)=>at(t).props.find(p=>p.propId===id),resting=(t:number)=>{const p=prop(t),c=at(t).receiver;return p&&c&&p.onReceiver===true&&!at(t).gripper.heldPropIds.includes(id)?{p,c}:null;};
  /** prop displacement minus that of the receiver's support point (centre and top), per second; Infinity when either tick lacks the prop or the receiver */
  const relSpeed=(t:number)=>{const p=prop(t),q=t>t0?prop(t-1):undefined,c=at(t).receiver,d=t>t0?at(t-1).receiver:null;if(!p||!q||!c||!d)return Infinity;
   const dc=[c.centerXyM[0]-d.centerXyM[0],c.centerXyM[1]-d.centerXyM[1],c.topZM-d.topZM];const s=Math.hypot(...p.xyzM.map((x,i)=>x-q.xyzM[i]!-dc[i]!))/(TICK_MS/1000);return Number.isFinite(s)?s:Infinity;};
  const insetAt=(t:number)=>{const x=resting(t);return x?inset(iface,x.c.centerXyM,x.p.xyzM):null;};
  const slow=(t:number)=>{const x=resting(t);return !!x&&restingInsideMargin(iface,x.c.centerXyM,{xyzM:x.p.xyzM,onReceiver:true,held:false})&&relSpeed(t)<=tr.maxRelativeMps;};
  // receiver_ready: the latest end of atRest.holdTicks ready ticks at or before place; else the end of the run in progress at place (late)
  let start:number|null=null,readyTick:number|null=null,startAtPlace:number|null=null;
  for(let t=t0;t<=last&&!(t>P&&readyTick!==null);t++){if(!ready(at(t))){start=null;if(t>=P)break;continue;}start??=t;if(t===P)startAtPlace=start;if(t-start+1===r.atRest.holdTicks)readyTick=t;}
  let rel:number|null=null;for(let t=P;t<=last&&rel===null;t++)if(resting(t))rel=t;
  let receipt:number|null=null;for(let t=P,k=0;t<=last&&receipt===null;t++){k=slow(t)?k+1:0;if(k===tr.holdTicks)receipt=t;}
  let withdrawn:number|null=null;if(receipt!==null)for(let t=receipt;t<=last&&withdrawn===null;t++)if(at(t).armAtWithdrawalEnd===true)withdrawn=t;
  const deadline=P+tr.releaseTimeoutTicks,from=readyTick!==null&&readyTick<=P?readyTick:P;
  /** Worst over ticks a..b (b null: open-ended) of the receiver quantities; fail on the first absent tick, on a non-finite quantity anywhere in finiteFrom..b
   * (finiteFrom t0 for the quantities the receiver_ready search reads), or on any quantity over its limit; pass only when b is in the stream.
   * Several quantities: measured and limit are those of the worst ratio to its limit, and reason names it. */
  const windowed=(a:number,b:number|null,qs:(x:Receiver)=>{name:string;value:number;limit:number}[],named=false,finiteFrom=a):Verdict=>{
   let w:{name:string;value:number;limit:number;ratio:number;t:number}|null=null;
   for(let t=Math.min(finiteFrom,a);t<=Math.min(b??last,last);t++){const x=at(t).receiver;if(!x){if(t>=a)return v('fail',null,null,t,'receiver_absent');continue;}
    for(const q of qs(x)){if(!Number.isFinite(q.value))return v('fail',null,q.limit,t,'non_finite');if(t<a)continue;const ratio=q.limit>0?q.value/q.limit:q.value>0?Infinity:0;if(!w||ratio>w.ratio)w={...q,ratio,t};}}
   if(!w||w.ratio<=1&&(b===null||b>last))return v('not_run',w?.value??null,w?.limit??null,w?.t??null,INCOMPLETE);
   return v(w.ratio>1?'fail':'pass',w.value,w.limit,w.t,named?w.name:null);
  };
  const center=(x:Receiver)=>({name:'center',value:Math.hypot(...x.centerXyM),limit:r.centerToleranceM}),yaw=(x:Receiver)=>({name:'yaw',value:Math.abs(wrap(x.yawRad)),limit:r.yawToleranceRad});
  const top=(x:Receiver)=>({name:'topHeight',value:Math.abs(x.topZM-r.topHeightM),limit:r.topHeightToleranceM}),end=receipt??deadline;
  // the receipt run, or (no receipt, deadline inside the stream) the ticks place..deadline: which receipt condition was never met
  const R=receipt!==null?Array.from({length:tr.holdTicks},(_,i)=>receipt-tr.holdTicks+1+i):[],T=Array.from({length:Math.max(0,Math.min(deadline,last)-P+1)},(_,i)=>P+i);
  const restT=T.filter(t=>insetAt(t)!==null),insideT=restT.filter(t=>insetAt(t)!>=margin),slowT=insideT.filter(slow);
  const best=(ts:number[],f:(t:number)=>number,max:boolean)=>ts.reduce<number|null>((b,t)=>b===null||(max?f(t)>f(b):f(t)<f(b))?t:b,null);
  // the first tick from place-1 to the end of the receipt search at which this prop's position is not finite
  let propBad:number|null=null;for(let t=Math.max(t0,P-1);t<=(receipt??last)&&propBad===null;t++){const p=prop(t);if(p&&!p.xyzM.every(Number.isFinite))propBad=t;}
  const noReceipt=receipt===null?deadline>last?v('not_run',null,null,null,INCOMPLETE):null:null;
  const evaluators:[Clause,'P-R'|'P-G',()=>Verdict][]=[
   ['receiver.center','P-R',()=>windowed(from,end,x=>[center(x)],false,t0)],
   ['receiver.yaw','P-R',()=>windowed(from,end,x=>[yaw(x)],false,t0)],
   ['receiver.topHeight','P-R',()=>windowed(from,end,x=>[top(x)])],
   ['receiver.atRest','P-R',()=>windowed(from,end,x=>[{name:'linearMps',value:Math.abs(x.linearMps),limit:r.atRest.maxLinearMps},{name:'angularRadps',value:Math.abs(x.angularRadps),limit:r.atRest.maxAngularRadps}],true,t0)],
   ['giver.afterReady','P-G',()=>(readyTick===null||readyTick>=P)&&t0>0&&startAtPlace===t0?v('not_run',readyTick,P-1,P,INCOMPLETE)
    :v(readyTick!==null&&readyTick<P?'pass':'fail',readyTick,P-1,P,readyTick===null?'receiver_not_ready':null)],
   ['giver.insideMargin','P-G',()=>{if(propBad!==null)return v('fail',null,margin,propBad,'non_finite');if(noReceipt)return noReceipt;if(R.length){const t=best(R,t=>insetAt(t)!,false)!;return v('pass',insetAt(t),margin,t);}
    if(insideT.length){const t=best(insideT,t=>insetAt(t)!,true)!;return v('pass',insetAt(t),margin,t);}const t=best(restT,t=>insetAt(t)!,true);return v('fail',t===null?null:insetAt(t),margin,t,t===null?'not_resting_on_receiver':null);}],
   ['giver.relativeSpeed','P-G',()=>{if(noReceipt)return noReceipt;if(R.length){const t=best(R,relSpeed,true)!;return v('pass',relSpeed(t),tr.maxRelativeMps,t);}
    const t=best(insideT,relSpeed,false);return v(slowT.length?'pass':'fail',t===null?null:relSpeed(t),tr.maxRelativeMps,t);}],
   ['giver.hold','P-G',()=>noReceipt??(receipt===null?v('fail',null,tr.releaseTimeoutTicks,deadline,'no_receipt'):v(receipt-P<=tr.releaseTimeoutTicks?'pass':'fail',receipt-P,tr.releaseTimeoutTicks,receipt))],
   ['giver.placeTolerance','P-G',()=>receipt===null?v('not_run',null,null,null,INCOMPLETE):v(Math.hypot(...prop(receipt)!.xyzM.slice(0,2))<=iface.giver.placeToleranceM?'pass':'fail',Math.hypot(...prop(receipt)!.xyzM.slice(0,2)),iface.giver.placeToleranceM,receipt)],
   ['giver.withdrawal','P-G',()=>withdrawn===null?v('not_run',null,null,null,INCOMPLETE):v('pass',null,null,withdrawn)],
   ['receiver.stay','P-R',()=>receipt===null?v('not_run',null,null,null,INCOMPLETE):windowed(receipt,withdrawn,x=>[center(x),yaw(x),top(x)],true)],
  ];
  let blocked:Clause|null=null;
  const clauses=evaluators.map(([clause,promise,f])=>{const x=blocked?v('not_run',null,null,null,`blocked_by:${blocked}`):f();if(x.status==='fail')blocked??=clause;return {clause,promise,...x};});
  return {propId:id,steps:{receiver_ready:readyTick,place:P,release_observed:rel,receipt,giver_withdrawn:withdrawn,depart_allowed:withdrawn},clauses};
 });
 return {handoffs,violations:handoffs.flatMap(x=>x.clauses.filter(c=>c.status==='fail').map(c=>({propId:x.propId,clause:c.clause}))),
  complete:n===stream.length&&handoffs.length>0&&handoffs.every(x=>x.steps.depart_allowed!==null&&x.clauses.every(c=>c.reason!==INCOMPLETE))};
}

/** Luồng world của run ghép thành mẫu trạm. Trả reason khi một tick thiếu trường.
 * `mount` is the station in the map frame; `trayInDrive.xyM` the receiving centre in the drive frame, `topZM` its top above the chassis base (snapshot pose3d.z).
 * A tick with a missing or non-finite field (JSON writes NaN as null) is left out of `samples` and named in `gaps`. Callers must require `gaps` to be empty: scoreHandoff stops at an
 * interior missing tick but cannot see a leading or trailing one. Tick 0 carries no command: not commanded open. */
const fin=(a:unknown,n:number)=>Array.isArray(a)&&a.length===n&&a.every(x=>Number.isFinite(x));
export function worldStreamSamples(records:readonly WorldEvidenceRecord[],o:{mount:StationMount;trayInDrive:{xyM:[number,number];topZM:number};supportId:string;openM:number;withdrawalEndRad:readonly number[];reachTolRad:number}):{samples:HandoffTickSample[];gaps:{tick:number;field:string}[]}{
 const samples:HandoffTickSample[]=[],gaps:{tick:number;field:string}[]=[];
 for(const rec of records){
  const s=rec.snapshot,t=s.tick,rb=s.robots?.[0],arm=s.arms?.[0],target=rec.command?.gripperTargets?.[0]?.openingM,miss:string[]=[];
  if(!rb||!fin(rb.poseDriveMap,3)||!fin(rb.bodyVelocity,2)||!Number.isFinite(rb.pose3d?.z))miss.push('robots');
  if(!arm||!fin(arm.positionsRad,o.withdrawalEndRad.length))miss.push('arms');else if(!Array.isArray(arm.gripper?.heldPropIds))miss.push('arms.gripper');
  if(!Array.isArray(s.props)||!s.props.every(p=>fin(p.position,3)))miss.push('props');
  if(t>0&&!Number.isFinite(target))miss.push('command.gripperTargets');
  if(miss.length){gaps.push(...miss.map(field=>({tick:t,field})));continue;}
  // ponytail: pose3d roll and pitch are ignored (tray top and centre from the planar drive pose); add the tilt lever if a receiver ever tilts measurably
  const [x,y,h]=rb!.poseDriveMap as [number,number,number],[tx,ty]=o.trayInDrive.xyM,c=toStation(o.mount,[x+Math.cos(h)*tx-Math.sin(h)*ty,y+Math.sin(h)*tx+Math.cos(h)*ty,0]);
  samples.push({tick:t,receiver:{centerXyM:[c[0],c[1]],yawRad:wrap(h-o.mount.yawRad),topZM:rb!.pose3d.z+o.trayInDrive.topZM-o.mount.originM[2],linearMps:Math.abs(rb!.bodyVelocity[0]!),angularRadps:Math.abs(rb!.bodyVelocity[1]!)},
   gripper:{commandedOpen:typeof target==='number'&&target>=o.openM-1e-9,heldPropIds:[...arm!.gripper!.heldPropIds]},
   armAtWithdrawalEnd:arm!.positionsRad.every((q,i)=>Math.abs(q-o.withdrawalEndRad[i]!)<=o.reachTolRad),
   props:s.props!.map(p=>({propId:p.propId,xyzM:toStation(o.mount,p.position),onReceiver:p.restingOn===o.supportId}))});
 }
 return {samples,gaps};
}
