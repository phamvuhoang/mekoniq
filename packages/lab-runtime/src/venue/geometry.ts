import {isConvex,pointInPolygon} from '../v2/navigation2d/geometry';
import type {P} from '../v2/navigation2d/geometry';
export type {P};

const EPS=1e-9;
export const signedArea=(poly:readonly P[])=>poly.reduce((s,a,i)=>{const b=poly[(i+1)%poly.length]!;return s+a[0]*b[1]-b[0]*a[1];},0)/2;
export const ccw=(poly:readonly P[]):P[]=>signedArea(poly)<0?[...poly].reverse():[...poly];
export const bbox=(polys:readonly (readonly P[])[])=>{let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const p of polys)for(const [x,y] of p){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}return {x0,y0,x1,y1};};
const cross=(o:P,a:P,b:P)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
const segmentsCross=(p:P,q:P,r:P,s:P)=>{
 const d1=cross(r,s,p),d2=cross(r,s,q),d3=cross(p,q,r),d4=cross(p,q,s);
 if(((d1>EPS&&d2<-EPS)||(d1<-EPS&&d2>EPS))&&((d3>EPS&&d4<-EPS)||(d3<-EPS&&d4>EPS)))return true;
 const on=(a:P,b:P,c:P)=>Math.abs(cross(a,b,c))<=EPS&&Math.min(a[0],b[0])-EPS<=c[0]&&c[0]<=Math.max(a[0],b[0])+EPS&&Math.min(a[1],b[1])-EPS<=c[1]&&c[1]<=Math.max(a[1],b[1])+EPS;
 return on(r,s,p)||on(r,s,q)||on(p,q,r)||on(p,q,s);
};
/** Why a polygon cannot be used, or null: non-finite, repeated vertex, zero area or self-intersecting (non-adjacent edges touch or cross). */
export function polygonDefect(poly:readonly P[]):string|null{
 if(poly.length<3)return 'fewer than 3 vertices';
 if(poly.some(p=>!Number.isFinite(p[0])||!Number.isFinite(p[1])))return 'non-finite coordinate';
 for(let i=0;i<poly.length;i++){const a=poly[i]!,b=poly[(i+1)%poly.length]!;if(Math.hypot(a[0]-b[0],a[1]-b[1])<=EPS)return `repeated vertex ${i}`;}
 if(Math.abs(signedArea(poly))<=1e-9)return 'zero area';
 const n=poly.length;
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
  if(j===i+1||(i===0&&j===n-1))continue;
  if(segmentsCross(poly[i]!,poly[(i+1)%n]!,poly[j]!,poly[(j+1)%n]!))return `edges ${i} and ${j} intersect`;
 }
 return null;
}
/** Ear-clipping triangulation of a simple polygon (counter-clockwise), then Hertel–Mehlhorn: drop each diagonal whose removal keeps both sides convex.
 * At most 4x the minimum number of convex parts; deterministic for a given vertex order. */
export function convexParts(input:readonly P[]):P[][]{
 const poly=ccw(input);
 if(isConvex(poly))return [poly];
 const idx=poly.map((_,i)=>i),tris:[number,number,number][]=[];
 let guard=0;
 while(idx.length>3&&guard++<10_000){
  let clipped=false;
  for(let k=0;k<idx.length;k++){
   const i=idx[(k+idx.length-1)%idx.length]!,j=idx[k]!,l=idx[(k+1)%idx.length]!,a=poly[i]!,b=poly[j]!,c=poly[l]!;
   if(cross(a,b,c)<=EPS)continue;
   const tri=[a,b,c];
   if(idx.some(m=>m!==i&&m!==j&&m!==l&&pointInTriangle(poly[m]!,tri as [P,P,P])))continue;
   tris.push([i,j,l]);idx.splice(k,1);clipped=true;break;
  }
  if(!clipped)throw new Error('VENUE_TRIANGULATION_FAILED');
 }
 if(idx.length===3)tris.push([idx[0]!,idx[1]!,idx[2]!]);
 // parts as vertex-index cycles; merge two parts across a shared edge when the union stays convex
 const parts=tris.map(t=>[...t]);
 for(let merged=true;merged;){
  merged=false;
  outer:for(let a=0;a<parts.length;a++)for(let b=a+1;b<parts.length;b++){
   const u=mergeAcross(parts[a]!,parts[b]!);
   if(u&&isConvex(u.map(i=>poly[i]!))&&Math.abs(signedArea(u.map(i=>poly[i]!)))>EPS){parts[a]=u;parts.splice(b,1);merged=true;break outer;}
  }
 }
 return parts.map(p=>dropCollinear(p.map(i=>poly[i]!)));
}
const pointInTriangle=(p:P,[a,b,c]:[P,P,P])=>cross(a,b,p)>=-EPS&&cross(b,c,p)>=-EPS&&cross(c,a,p)>=-EPS;
/** Union of two index cycles sharing exactly one edge (u,v) in opposite directions, or null. */
function mergeAcross(a:number[],b:number[]):number[]|null{
 for(let i=0;i<a.length;i++){
  const u=a[i]!,v=a[(i+1)%a.length]!,j=b.indexOf(v);
  if(j<0||b[(j+1)%b.length]!==u)continue;
  // walk a from v to u (skipping the shared edge), then b from u to v
  const out:number[]=[];
  for(let k=1;k<=a.length;k++)out.push(a[(i+k)%a.length]!);
  out.pop(); // u is added by b's walk
  for(let k=1;k<b.length;k++)out.push(b[(j+k)%b.length]!);
  return out;
 }
 return null;
}
const dropCollinear=(poly:P[])=>poly.filter((p,i)=>Math.abs(cross(poly[(i+poly.length-1)%poly.length]!,p,poly[(i+1)%poly.length]!))>EPS);
export {pointInPolygon};
/** Closest point on a polygon's boundary (or the point itself when inside). */
export function closestPoint(p:P,poly:readonly P[]):P{
 if(pointInPolygon(p,poly))return [p[0],p[1]];
 let best:P=poly[0]!,d=Infinity;
 for(let i=0;i<poly.length;i++){
  const a=poly[i]!,b=poly[(i+1)%poly.length]!,dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy,t=l===0?0:Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l)),q:P=[a[0]+t*dx,a[1]+t*dy],e=Math.hypot(p[0]-q[0],p[1]-q[1]);
  if(e<d){d=e;best=q;}
 }
 return best;
}
/** A rectangle of `thickness` on the left of the directed segment a→b (outside a counter-clockwise outline when the outline edge is a→b reversed). */
export function stripAlong(a:P,b:P,thickness:number,side:1|-1):P[]{
 const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy),nx=-dy/l*thickness*side,ny=dx/l*thickness*side;
 return ccw([a,b,[b[0]+nx,b[1]+ny],[a[0]+nx,a[1]+ny]]);
}
export const segmentDistance=(p:P,a:P,b:P)=>{const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy,t=l===0?0:Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);};
