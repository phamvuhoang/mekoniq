import {convexHull} from '../engineering/navigation-model';
import type {LabProjectV2} from '../v2/contracts';
import {hashJson} from '../v2/hash';
import type {VenueIssue,VenueSpatialModelV1} from './contracts';
import {bbox,ccw,convexParts,stripAlong} from './geometry';
import type {P} from './geometry';

type SourceRef=VenueSpatialModelV1['levels'][number]['walls'][number]['sourceRef'];
export type ElementKind='wall'|'obstacle'|'opening'|'zone'|'outline';
/** Where a scene polygon came from: the venue element it represents (a jamb or a closed leaf belongs to its opening). */
export interface ElementOrigin{id:string;kind:ElementKind;name:string|null;sourceRef:SourceRef|null}
export interface ScenePart{id:string;verticesM:P[];origin:ElementOrigin}
export const MAX_SCENE_OBSTACLES=500,MAX_WORLD_OBSTACLES=200;
/** Thickness of the strip laid outside each outline edge; boundaries of a venue scene are these strips, not the 0.1 m walls inside a legacy world rectangle. */
export const OUTLINE_STRIP_M=0.1;
const r9=(v:number)=>Math.abs(v)<1e-12?0:+v.toFixed(9);
const round=(poly:P[]):P[]=>poly.map(([x,y])=>[r9(x),r9(y)]);
export const bandsIntersect=(a:readonly number[],b:readonly number[])=>a[0]!<b[1]!&&a[1]!>b[0]!;

/** Smallest width of a convex polygon (rotating calipers over its edges). */
export function minWidth(poly:readonly P[]):number{
 const h=convexHull([...poly] as P[]);let best=Infinity;
 for(let i=0;i<h.length;i++){const a=h[i]!,b=h[(i+1)%h.length]!,l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(l===0)continue;best=Math.min(best,Math.max(...h.map(p=>Math.abs((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]))/l)));}
 return best;
}

/** Project world (plan P-05): bounding rectangle of the outline; points and handoffs from stations; bounding rectangles of walls and obstacles, only so the legacy screens can draw them. */
export function projectVenueWorld(m:VenueSpatialModelV1):{world:LabProjectV2['world'];issues:VenueIssue[]}{
 const l=m.levels[0]!,b=bbox([l.outline as P[]]),W=r9(b.x1),H=r9(b.y1),issues:VenueIssue[]=[];
 const stations=[...l.stations].sort((a,c)=>a.id<c.id?-1:1);
 const obstacles=[...l.walls,...l.obstacles].flatMap(e=>{
  const r=bbox([e.polygon as P[]]),x0=Math.max(0,r.x0),y0=Math.max(0,r.y0),x1=Math.min(W,r.x1),y1=Math.min(H,r.y1);
  return x1-x0>1e-9&&y1-y0>1e-9?[{id:e.id,x:r9(x0),y:r9(y0),width:r9(x1-x0),height:r9(y1-y0)}]:[];
 }).sort((a,c)=>a.id<c.id?-1:1);
 if(obstacles.length>MAX_WORLD_OBSTACLES)issues.push({code:'VENUE_TOO_COMPLEX',severity:'blocking',elementId:null,path:'/levels/0',detail:`${obstacles.length} walls and obstacles exceed the ${MAX_WORLD_OBSTACLES} rectangles of the project world; nothing is merged silently`});
 const world:LabProjectV2['world']={id:m.id,revision:m.revision,width:W,height:H,
  points:stations.map(s=>({id:s.id,name:s.name,kind:s.kind,x:s.position[0]!,y:s.position[1]!})),
  handoffPoints:stations.flatMap(s=>s.handoff?[{id:`${s.id}.handoff`,name:s.name,kind:s.kind,position:[s.handoff.position[0]!,s.handoff.position[1]!,0] as [number,number,number],yawRad:s.handoff.yawRad}]:[]),
  obstacles} as LabProjectV2['world'];
 return {world,issues};
}
/** VENUE_WORLD_MISMATCH when a project that carries a venue has a world that is not exactly the projection (canonical JSON). */
export function venueWorldIssues(m:VenueSpatialModelV1,world:unknown):VenueIssue[]{
 const p=projectVenueWorld(m);
 if(p.issues.length)return p.issues;
 return hashJson(world)===hashJson(p.world)?[]:[{code:'VENUE_WORLD_MISMATCH',severity:'blocking',elementId:null,path:'/runtimeProject/world',detail:`the project world is not the projection of venue ${m.id} revision ${m.revision}; regenerate it from the venue, never edit it by hand`}];
}

/** Scene polygons (plan P-06): convex parts of walls and of obstacles whose height band meets the robot's, a leaf across every closed opening, two jambs narrowing every opening to its
 * clear width, blocked zones, and a strip outside every outline edge. More than 500 parts is refused, never merged. */
export function venueSceneParts(m:VenueSpatialModelV1,robotBandM:readonly number[],closed:ReadonlySet<string>=new Set()):{parts:ScenePart[];issues:VenueIssue[]}{
 const l=m.levels[0]!,parts:ScenePart[]=[],issues:VenueIssue[]=[];
 const split=(id:string,poly:P[],origin:ElementOrigin)=>{const cs=convexParts(poly);cs.forEach((c,k)=>parts.push({id:cs.length===1?id:`${id}/p${k}`,verticesM:round(c),origin}));};
 for(const w of l.walls)if(bandsIntersect(w.heightBandM,robotBandM))split(w.id,w.polygon as P[],{id:w.id,kind:'wall',name:w.sourceRef.name,sourceRef:w.sourceRef});
 for(const o of l.obstacles)if(bandsIntersect(o.heightBandM,robotBandM))split(o.id,o.polygon as P[],{id:o.id,kind:'obstacle',name:o.sourceRef.name,sourceRef:o.sourceRef});
 const walls=new Map(l.walls.map(w=>[w.id,w]));
 for(const o of l.openings){
  const [a,b]=o.segment as [P,P],L=Math.hypot(b[0]-a[0],b[1]-a[1]),ux=(b[0]-a[0])/L,uy=(b[1]-a[1])/L,host=o.hostWallId?walls.get(o.hostWallId):undefined;
  const depth=host?Math.max(0.05,minWidth(host.polygon as P[])):0.1,nx=-uy*depth/2,ny=ux*depth/2,origin:ElementOrigin={id:o.id,kind:'opening',name:o.sourceRef.name,sourceRef:o.sourceRef};
  const box=(s:number,e:number):P[]=>ccw([[a[0]+ux*s+nx,a[1]+uy*s+ny],[a[0]+ux*e+nx,a[1]+uy*e+ny],[a[0]+ux*e-nx,a[1]+uy*e-ny],[a[0]+ux*s-nx,a[1]+uy*s-ny]]);
  const state=closed.has(o.id)?'closed':o.defaultState;
  if(state==='closed'){parts.push({id:`${o.id}/closed`,verticesM:round(box(0,L)),origin});continue;}
  const jamb=(L-o.clearWidthM.value)/2;
  if(jamb>1e-6){parts.push({id:`${o.id}/jamb-a`,verticesM:round(box(0,jamb)),origin},{id:`${o.id}/jamb-b`,verticesM:round(box(L-jamb,L)),origin});}
 }
 for(const z of l.zones)if(z.kind==='blocked')split(z.id,z.polygon as P[],{id:z.id,kind:'zone',name:null,sourceRef:null});
 const outline=ccw(l.outline as P[]);
 outline.forEach((p,k)=>parts.push({id:`outline/e${k}`,verticesM:round(stripAlong(p,outline[(k+1)%outline.length]!,OUTLINE_STRIP_M,-1)),origin:{id:'outline',kind:'outline',name:null,sourceRef:null}}));
 parts.sort((x,y)=>x.id<y.id?-1:x.id>y.id?1:0);
 if(parts.length>MAX_SCENE_OBSTACLES)issues.push({code:'VENUE_TOO_COMPLEX',severity:'blocking',elementId:null,path:'/levels/0',detail:`${parts.length} scene polygons exceed the ${MAX_SCENE_OBSTACLES} obstacles of a navigation scene; nothing is merged silently`});
 return {parts,issues};
}
