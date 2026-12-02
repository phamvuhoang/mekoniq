// R6-10 / plan P-17: tracing a venue over a scaled image. The scale is the real distance between two picked points over their pixel distance; an independent check
// dimension that disagrees by more than max(2%, 0.05 m) stops with TRACE_SCALE_MISMATCH and both numbers. The image never enters the model: only its sha256, byte size
// and pixel size go into sources[], and frame.fromSource maps image pixels (y down) to the venue frame (metres, y up, outline lower-left at 0,0).
import type {P} from './geometry';

type Px=readonly [number,number];
export interface TraceScale{mPerPx:number;a:Px;b:Px;realM:number}
export interface ScaleCheck{ok:boolean;measuredM:number;realM:number;errorM:number;toleranceM:number;code:'TRACE_SCALE_MISMATCH'|null;detail:string}
export interface TraceImage{sha256:string;bytes:number;widthPx:number;heightPx:number;mime:'image/png'|'image/jpeg'}
const px=(a:Px,b:Px)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const r6=(v:number)=>{const r=Math.round(v*1e6)/1e6;return r===0?0:r;};

export function traceScale(a:Px,b:Px,realM:number):TraceScale{
 const d=px(a,b);
 if(!(realM>0)||!Number.isFinite(realM))throw new Error('TRACE_SCALE_INVALID: the real distance must be a positive number of metres');
 if(!(d>=10))throw new Error('TRACE_SCALE_INVALID: pick two points at least 10 px apart');
 return {mPerPx:realM/d,a,b,realM};
}
/** The second, independent dimension: tolerance max(2% of it, 0.05 m). */
export function checkScale(s:TraceScale,p:Px,q:Px,realM:number):ScaleCheck{
 const measuredM=px(p,q)*s.mPerPx,errorM=Math.abs(measuredM-realM),toleranceM=Math.max(0.02*realM,0.05),ok=errorM<=toleranceM;
 return {ok,measuredM:r6(measuredM),realM,errorM:r6(errorM),toleranceM:r6(toleranceM),code:ok?null:'TRACE_SCALE_MISMATCH',
  detail:ok?`check dimension ${r6(measuredM)} m against ${realM} m: within ${r6(toleranceM)} m`:`check dimension reads ${r6(measuredM)} m on the image, measured ${realM} m: off by ${r6(errorM)} m (> ${r6(toleranceM)} m). Re-pick the scale points or re-measure both distances`};
}
/** Image pixels -> venue metres, with the venue origin at the lower-left of `outlinePx`. */
export function traceFrame(s:TraceScale,outlinePx:readonly Px[]){
 const x0=Math.min(...outlinePx.map(p=>p[0])),y1=Math.max(...outlinePx.map(p=>p[1])),k=s.mPerPx;
 const toVenue=(p:Px):P=>[r6((p[0]-x0)*k),r6((y1-p[1])*k)];
 return {toVenue,fromSource:[k,0,0,-x0*k,0,-k,0,y1*k,0,0,k,0,0,0,0,1].map(r6)};
}
export function traceSource(id:string,image:TraceImage){
 return {id,kind:'image_trace' as const,fileSha256:image.sha256,bytes:image.bytes,schema:`${image.mime} ${image.widthPx}x${image.heightPx}px`,sourceUnit:'px',importer:null};
}
