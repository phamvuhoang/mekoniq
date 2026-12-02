// R6 venue editing in the browser: sealing (RFC 8785 + SHA-256, the same digest the runtime's sealVenue computes), revisions, the drawing operations of the SVG editor,
// image-trace scale and check (browser twin of source venue/trace.ts, plan P-17) and attaching a venue to an engineering project. Admission is the runtime's
// (POST /lab/v2/venue/admit); nothing here decides that a venue is valid.
import type {EngineeringProject,VenueSpatialModelV1} from '../shared/engineering';
import {canonicalJson,sha256Hex} from '../twin/hash';

export type Venue=VenueSpatialModelV1;
export type Level=Venue['levels'][number];
export type P=[number,number];
export type Basis=Level['openings'][number]['clearWidthM']['basis'];
export type StationKind=Level['stations'][number]['kind'];
const r4=(v:number)=>{const r=Math.round(v*1e4)/1e4;return r===0?0:r;};
const rect=(a:P,b:P):P[]=>{const [x0,x1]=[Math.min(a[0],b[0]),Math.max(a[0],b[0])],[y0,y1]=[Math.min(a[1],b[1]),Math.max(a[1],b[1])];return [[x0,y0],[x1,y0],[x1,y1],[x0,y1]].map(([x,y])=>[r4(x!),r4(y!)] as P);};

export function sealVenue(v:Omit<Venue,'digest'>&{digest?:string}):Venue{
 const {digest:_d,...rest}=v;
 return {...rest,digest:sha256Hex(new TextEncoder().encode(canonicalJson(rest)))} as Venue;
}
/** A blank as_designed venue of w x h metres drawn by hand (source `manual-1`). */
export function blankVenue(id:string,name:string,w:number,h:number):Venue{
 return sealVenue({schemaVersion:1,documentType:'venue-spatial-model',id,revision:1,name,kind:'as_designed',basedOn:null,
  frame:{unit:'m',up:'z',originNote:'lower-left corner of the outline',fromSource:null},
  sources:[{id:'manual-1',kind:'manual',fileSha256:null,bytes:null,schema:null,sourceUnit:'m',importer:null}],
  levels:[{id:'L0',name:'Ground',elevationM:0,outline:rect([0,0],[w,h]),spaces:[{id:'space-1',name:name,usage:null,polygon:rect([0,0],[w,h]),sourceRef:{sourceId:'manual-1',elementId:null,elementClass:'space',name}}],
   walls:[],openings:[],obstacles:[],zones:[],stations:[]}],verticals:[],issues:[]});
}
/** The next revision of `draft` after `history` (same id): revision max+1, based on the latest one. */
export function nextRevision(history:readonly Venue[],draft:Venue,kind:Venue['kind']=draft.kind):Venue{
 const same=history.filter(h=>h.id===draft.id),last=same.reduce<Venue|null>((m,h)=>!m||h.revision>m.revision?h:m,null);
 return sealVenue({...draft,kind,revision:(last?.revision??0)+1,basedOn:last?{id:last.id,revision:last.revision,digest:last.digest}:null});
}
/** Edits the single storey and reseals (the revision number is set only when the draft is saved). */
export function editLevel(v:Venue,change:(l:Level)=>Level):Venue{return sealVenue({...v,levels:[change(structuredClone(v.levels[0]!))]});}
const nextId=(l:Level,prefix:string)=>{const used=new Set([...l.walls,...l.openings,...l.obstacles,...l.stations,...l.spaces].map(e=>e.id));let k=1;while(used.has(`${prefix}${k}`))k++;return `${prefix}${k}`;};
const ref=(v:Venue,cls:string,name:string)=>({sourceId:v.sources[0]?.id??'manual-1',elementId:null,elementClass:cls,name});
export const addWall=(v:Venue,a:P,b:P)=>editLevel(v,l=>{const id=nextId(l,'W');l.walls.push({id,polygon:rect(a,b),heightBandM:[0,2.7],sourceRef:ref(v,'wall',id)});return l;});
export const addObstacle=(v:Venue,a:P,b:P,kind:Level['obstacles'][number]['kind']='table')=>editLevel(v,l=>{const id=nextId(l,kind==='table'?'T':'O');l.obstacles.push({id,kind,polygon:rect(a,b),heightBandM:[0,0.75],movable:kind==='chair',sourceRef:ref(v,kind,id)});return l;});
export const addDoor=(v:Venue,a:P,b:P,clear:number,basis:Basis)=>editLevel(v,l=>{const id=nextId(l,'D');l.openings.push({id,kind:'door',segment:[[r4(a[0]),r4(a[1])],[r4(b[0]),r4(b[1])]],clearWidthM:{value:clear,basis},clearHeightM:null,defaultState:'open',connects:null,hostWallId:null,sourceRef:ref(v,'door',id)});return l;});
export const addStation=(v:Venue,kind:StationKind,at:P,handoff:P|null,yawRad=0)=>editLevel(v,l=>{const id=nextId(l,kind==='table'?'t-':kind==='parking'?'bay-':kind==='kitchen'?'pass-':'s-');l.stations.push({id,name:id,kind,position:[r4(at[0]),r4(at[1])],handoff:handoff?{position:[r4(handoff[0]),r4(handoff[1])],yawRad:r4(yawRad)}:null});return l;});
export const removeElement=(v:Venue,id:string)=>editLevel(v,l=>({...l,walls:l.walls.filter(e=>e.id!==id),openings:l.openings.filter(e=>e.id!==id),obstacles:l.obstacles.filter(e=>e.id!==id),stations:l.stations.filter(e=>e.id!==id)}));
export const setOpening=(v:Venue,id:string,change:{clear?:number;basis?:Basis;state?:'open'|'closed'})=>editLevel(v,l=>{const o=l.openings.find(e=>e.id===id);if(o){if(change.clear!==undefined)o.clearWidthM.value=change.clear;if(change.basis)o.clearWidthM.basis=change.basis;if(change.state)o.defaultState=change.state;}return l;});

// ---- image trace (plan P-17): scale from two points, check dimension within max(2%, 0.05 m) ----
export interface TraceScale{mPerPx:number;a:P;b:P;realM:number}
export function traceScale(a:P,b:P,realM:number):TraceScale{
 const d=Math.hypot(b[0]-a[0],b[1]-a[1]);
 if(!(realM>0)||!Number.isFinite(realM))throw new Error('TRACE_SCALE_INVALID');
 if(!(d>=10))throw new Error('TRACE_SCALE_INVALID');
 return {mPerPx:realM/d,a,b,realM};
}
export function checkScale(s:TraceScale,p:P,q:P,realM:number){
 const measuredM=Math.hypot(q[0]-p[0],q[1]-p[1])*s.mPerPx,errorM=Math.abs(measuredM-realM),toleranceM=Math.max(0.02*realM,0.05);
 return {ok:errorM<=toleranceM,measuredM:r4(measuredM),realM,errorM:r4(errorM),toleranceM:r4(toleranceM),code:errorM<=toleranceM?null:'TRACE_SCALE_MISMATCH' as const};
}
/** A traced venue: the image's outline corners give the frame; the image is provenance only (sha256, bytes, pixel size). */
export function tracedVenue(id:string,name:string,s:TraceScale,outlinePx:readonly P[],image:{sha256:string;bytes:number;widthPx:number;heightPx:number;mime:string}):{venue:Venue;toVenue:(p:P)=>P}{
 const x0=Math.min(...outlinePx.map(p=>p[0])),y1=Math.max(...outlinePx.map(p=>p[1])),k=s.mPerPx,toVenue=(p:P):P=>[r4((p[0]-x0)*k),r4((y1-p[1])*k)];
 const pts=outlinePx.map(toVenue),w=Math.max(...pts.map(p=>p[0])),h=Math.max(...pts.map(p=>p[1]));
 const base=blankVenue(id,name,w,h),src={id:'trace-1',kind:'image_trace' as const,fileSha256:image.sha256,bytes:image.bytes,schema:`${image.mime} ${image.widthPx}x${image.heightPx}px`,sourceUnit:'px',importer:null};
 const L=base.levels[0]!;
 return {toVenue,venue:sealVenue({...base,sources:[src],frame:{...base.frame,fromSource:[k,0,0,-x0*k,0,-k,0,y1*k,0,0,k,0,0,0,0,1].map(r4)},
  levels:[{...L,spaces:L.spaces.map(s0=>({...s0,sourceRef:{...s0.sourceRef,sourceId:'trace-1'}}))}]})};
}

/** The engineering project of the chosen robot with this venue: the venue, its projected world (from the runtime's admission) and the chassis placed on the parking
 * handoffs in id order (else the kitchen handoff), as the source's fixtures do. */
export function attachVenue(project:EngineeringProject,venue:Venue,world:unknown):EngineeringProject{
 const p=structuredClone(project) as EngineeringProject&{venue?:Venue};
 const st=[...venue.levels[0]!.stations].sort((a,b)=>a.id<b.id?-1:1),spots=[...st.filter(s=>s.kind==='parking'),...st.filter(s=>s.kind==='kitchen')].filter(s=>s.handoff);
 const chassis=p.assembly.instances.filter(i=>i.id.endsWith('chassis')).sort((a,b)=>a.id<b.id?-1:1);
 chassis.forEach((c,i)=>{const s=spots[i];if(!s)return;const yaw=s.handoff!.yawRad;c.pose={xyzM:[s.handoff!.position[0]!,s.handoff!.position[1]!,c.pose.xyzM[2]!],quaternionXyzw:[0,0,Math.sin(yaw/2),Math.cos(yaw/2)]};});
 p.venue=venue;(p.runtimeProject as {world:unknown}).world=world;
 return p;
}
