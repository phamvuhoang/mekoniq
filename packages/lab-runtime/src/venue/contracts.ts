import {validateVenueShape} from '../engineering/contracts';
import type {VenueSpatialModelV1} from '../engineering/contracts';
import {documentDigest,sealDocument} from '../v2/navigation2d/contracts';
import {bbox,pointInPolygon,polygonDefect} from './geometry';
import type {P} from './geometry';
export type {VenueSpatialModelV1};
export type VenueLevel=VenueSpatialModelV1['levels'][number];
export interface VenueIssue{code:string;severity:'blocking'|'warning';elementId:string|null;path:string;detail:string}
export type VenueCheck={ok:true;value:VenueSpatialModelV1;issues:VenueIssue[]}|{ok:false;issues:VenueIssue[]};

/** digest = SHA-256 of RFC 8785 canonical JSON without the digest field (plan P-02). */
export const sealVenue=(m:Omit<VenueSpatialModelV1,'digest'>&{digest?:string}):VenueSpatialModelV1=>sealDocument({...m,digest:''} as VenueSpatialModelV1,'digest');
export const venueRef=(m:VenueSpatialModelV1)=>({id:m.id,revision:m.revision,digest:m.digest,kind:m.kind});
const FRAME_TOL=1e-9;

/** Shape, digest and the semantic rules of R6-D08: data that is missing or wrong stops with a reason; nothing is inferred to be free space. Warnings never block. */
export function admitVenue(input:unknown):VenueCheck{
 const shape=validateVenueShape(input);
 if(!shape.ok)return {ok:false,issues:shape.problems.map(p=>({code:p.code==='INVALID_FIELD'||p.code==='FIELD_REQUIRED'?'VENUE_SCHEMA_INVALID':p.code,severity:'blocking',elementId:null,path:p.path,detail:p.detail}))};
 const m=input as VenueSpatialModelV1,out:VenueIssue[]=[];
 const add=(code:string,path:string,detail:string,elementId:string|null=null,severity:'blocking'|'warning'='blocking')=>{out.push({code,severity,elementId,path,detail});};
 if(documentDigest(m,'digest')!==m.digest)add('VENUE_DIGEST_MISMATCH','/digest','digest does not match the document content');
 if(m.kind==='as_observed'&&!m.basedOn)add('VENUE_BASED_ON_REQUIRED','/basedOn','an as_observed revision names the as_designed revision it was surveyed against');
 if(m.basedOn&&m.basedOn.id===m.id&&m.basedOn.revision>=m.revision)add('VENUE_REVISION_ORDER','/basedOn','basedOn must be an earlier revision');
 const sources=new Set(m.sources.map(s=>s.id));
 m.issues.forEach((i,n)=>{if(i.severity==='blocking')add(i.code,`/issues/${n}`,i.detail,i.elementId);});
 // S-SCAN (plan 04 Task 10, D1-D3, RoomPlan decision of 2026-12-06): a capture source always takes the scan rules; a roomplan source takes them once the
 // revision declares capture or coverage, and without both fields it keeps the R6 path (R6 admitted roomplan before S-SCAN). Presence is judged after the schema.
 const kinds=new Set(m.sources.map(s=>s.kind)),cap=m.capture,cov=m.coverage,declared=!!(cap||cov),survey=new Set(m.sources.filter(s=>s.kind==='survey').map(s=>s.id));
 const scanBorn=kinds.has('capture')||(kinds.has('roomplan')&&declared);
 const capWhy=scanBorn&&!(cap&&cov)?'a revision born from a scan records both capture and coverage':declared&&!scanBorn?'capture and coverage belong to a revision born from a scan (a capture or roomplan source)'
  :declared&&m.kind!=='as_observed'?'capture and coverage belong to an as_observed revision':null;
 if(capWhy)add('VENUE_CAPTURE_REQUIRED','/capture',capWhy);
 cov?.regions.forEach((r,i)=>{
  const p=`/coverage/regions/${i}`,d=polygonDefect(r.outer as P[]);if(d)add('VENUE_COVERAGE_INVALID',`${p}/outer`,d);
  r.holes.forEach((h,j)=>{const hd=polygonDefect(h as P[]);if(hd||(!d&&h.some(q=>!pointInPolygon(q as P,r.outer as P[]))))add('VENUE_COVERAGE_INVALID',`${p}/holes/${j}`,hd??'a hole has a vertex outside the outer ring of its region');});
 });
 m.levels.forEach((l,li)=>l.openings.forEach((o,i)=>{
  const p=`/levels/${li}/openings/${i}/clearWidthM`;
  if(scanBorn&&o.clearWidthM.basis==='measured'&&(!survey.has(o.sourceRef.sourceId)||o.sourceRef.elementId===null))add('VENUE_MEASURED_WITHOUT_SURVEY',p,`opening ${o.id} is measured only when a survey line of a survey source says so`,o.id);
  if(cap?.basis==='assumed'&&o.clearWidthM.basis==='derived')add('VENUE_BASIS_ABOVE_SCAN',p,`opening ${o.id} is derived from a scan whose error band is above the derived limit`,o.id);
 }));
 m.levels.forEach((l,li)=>{
  const base=`/levels/${li}`,ids=new Set<string>(),spaces=new Set(l.spaces.map(s=>s.id)),walls=new Set(l.walls.map(w=>w.id));
  const geom=(poly:P[],path:string,id:string|null)=>{const d=polygonDefect(poly);if(d)add('VENUE_GEOMETRY_INVALID',path,d,id);return !d;};
  const unique=(id:string,path:string)=>{if(ids.has(id))add('VENUE_ID_DUPLICATE',path,`id ${id} is used twice on this level`,id);ids.add(id);};
  const source=(ref:{sourceId:string},path:string,id:string)=>{if(!sources.has(ref.sourceId))add('VENUE_SOURCE_UNKNOWN',`${path}/sourceRef`,`source ${ref.sourceId} is not declared in /sources`,id);};
  const band=(b:number[],path:string,id:string)=>{if(!(b[0]!<b[1]!))add('VENUE_HEIGHT_BAND_INVALID',`${path}/heightBandM`,'the height band must have low < high',id);};
  if(geom(l.outline as P[],`${base}/outline`,null)){
   const b=bbox([l.outline as P[]]);
   if(Math.abs(b.x0)>FRAME_TOL||Math.abs(b.y0)>FRAME_TOL)add('VENUE_FRAME_NOT_ORIGIN',`${base}/outline`,`the outline's lower-left bound is (${b.x0}, ${b.y0}); the importer moves it to (0, 0) and records frame.fromSource`);
  }
  if(!l.spaces.length)add('VENUE_SPACES_MISSING',`${base}/spaces`,'no space is modelled: free space is never inferred from an empty outline');
  l.spaces.forEach((s,i)=>{const p=`${base}/spaces/${i}`;unique(s.id,p);geom(s.polygon as P[],`${p}/polygon`,s.id);source(s.sourceRef,p,s.id);});
  l.walls.forEach((w,i)=>{const p=`${base}/walls/${i}`;unique(w.id,p);geom(w.polygon as P[],`${p}/polygon`,w.id);source(w.sourceRef,p,w.id);band(w.heightBandM,p,w.id);});
  l.obstacles.forEach((o,i)=>{const p=`${base}/obstacles/${i}`;unique(o.id,p);geom(o.polygon as P[],`${p}/polygon`,o.id);source(o.sourceRef,p,o.id);band(o.heightBandM,p,o.id);});
  l.zones.forEach((z,i)=>{const p=`${base}/zones/${i}`;unique(z.id,p);geom(z.polygon as P[],`${p}/polygon`,z.id);});
  l.openings.forEach((o,i)=>{
   const p=`${base}/openings/${i}`,[a,b]=o.segment as [P,P],len=Math.hypot(b[0]-a[0],b[1]-a[1]);unique(o.id,p);source(o.sourceRef,p,o.id);
   if(!(len>1e-6))add('VENUE_OPENING_INVALID',`${p}/segment`,'the opening segment has no length',o.id);
   else if(o.clearWidthM.value>len+1e-6)add('VENUE_OPENING_INVALID',`${p}/clearWidthM`,`clear width ${o.clearWidthM.value} m exceeds the ${len.toFixed(3)} m opening`,o.id);
   if(o.connects){for(const s of o.connects)if(!spaces.has(s))add('VENUE_OPENING_UNCONNECTED',`${p}/connects`,`space ${s} does not exist`,o.id);if(o.connects[0]===o.connects[1])add('VENUE_OPENING_UNCONNECTED',`${p}/connects`,'an opening connects two different spaces',o.id);}
   else add('VENUE_OPENING_UNCONNECTED',`${p}/connects`,'the opening does not name the two spaces it joins',o.id,'warning');
   if(o.hostWallId&&!walls.has(o.hostWallId))add('VENUE_OPENING_INVALID',`${p}/hostWallId`,`host wall ${o.hostWallId} does not exist`,o.id);
  });
  l.stations.forEach((s,i)=>{
   const p=`${base}/stations/${i}`;unique(s.id,p);
   for(const [what,at] of [['position',s.position],...s.handoff?[['handoff',s.handoff.position]]:[]] as [string,P][]){
    if(!pointInPolygon(at,l.outline as P[]))add('VENUE_STATION_OUTSIDE',`${p}/${what}`,`${what} of station ${s.id} lies outside the outline`,s.id);
   }
   if(s.handoff){
    const at=s.handoff.position as P,inside=[...l.walls.map(w=>[w.id,w.polygon]),...l.obstacles.map(o=>[o.id,o.polygon])].find(([,poly])=>pointInPolygon(at,poly as P[]));
    if(inside)add('VENUE_STATION_IN_OBSTACLE',`${p}/handoff`,`the handoff of ${s.id} lies inside ${inside[0]}`,s.id);
   }else if(s.kind==='table'||s.kind==='kitchen')add('VENUE_STATION_HANDOFF_MISSING',`${p}/handoff`,`${s.kind} station ${s.id} has no handoff: a robot never drives to the centre of a ${s.kind}`,s.id,'warning');
  });
 });
 const blocking=out.filter(i=>i.severity==='blocking');
 return blocking.length?{ok:false,issues:out}:{ok:true,value:m,issues:out};
}

/** Next revision of a venue (plan P-03): revision = max(history of this id) + 1, sealed. History is append-only: an import never replaces an as_observed revision. */
export function reviseVenue(history:readonly VenueSpatialModelV1[],draft:Omit<VenueSpatialModelV1,'digest'|'revision'>):VenueSpatialModelV1{
 const same=history.filter(h=>h.id===draft.id),revision=same.reduce((r,h)=>Math.max(r,h.revision),0)+1;
 if(draft.basedOn){const b=draft.basedOn,base=same.find(h=>h.revision===b.revision);if(!base||base.digest!==b.digest)throw new Error('VENUE_BASED_ON_UNKNOWN');if(draft.kind==='as_observed'&&base.kind!=='as_designed')throw new Error('VENUE_BASED_ON_KIND');}
 else if(draft.kind==='as_observed')throw new Error('VENUE_BASED_ON_REQUIRED');
 return sealVenue({...draft,revision});
}
