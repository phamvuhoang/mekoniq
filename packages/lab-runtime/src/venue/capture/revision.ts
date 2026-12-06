// S-SCAN revision in two stages (plan 04 Task 12, P3/P4/P16/P18/P19, spec SC-50..52): the draft is an as_observed revision of the design with the scan's sources,
// capture facts and coverage and a blocking CAPTURE_DRAFT_UNTRACED; the final stage takes only the traced elements from the person, raises an opening to measured
// only through one survey line, and blocks occupied cells nobody traced. A scan is never a measurement. Not imported by any gateway module.
import {hashJson} from '../../v2/hash';
import {pointDistance,pointInPolygon} from '../../v2/navigation2d/geometry';
import {admitVenue,reviseVenue,sealVenue,type VenueSpatialModelV1} from '../contracts';
import {segmentDistance,type P} from '../geometry';
import {validateCaptureSlice,validateSurveySet,type CaptureManifestV1,type CaptureParametricV1,type CaptureSliceV1,type SurveySetV1,type Vec2} from './contracts';
import {toVenue,type CaptureFit,type FrameFit} from './fit';
import type {CaptureIssue} from './intake';

type Venue=VenueSpatialModelV1;type Level=Venue['levels'][number];type Opening=Level['openings'][number];
export const OPENING_MATCH_M=0.5;
const ID=/^[A-Za-z0-9_.:-]+$/,OBSTACLE_KINDS=['table','chair','counter'];
const r6=(v:number)=>{const r=Math.round(v*1e6)/1e6;return r===0?0:r;},r4=(v:number)=>{const r=Math.round(v*1e4)/1e4;return r===0?0:r;};
const W=(code:string,detail:string):CaptureIssue=>({code,severity:'warning',subject:null,detail});
const asIssue=(i:{code:string;severity:'blocking'|'warning';detail:string}):Venue['issues'][number]=>({code:i.code,severity:i.severity,elementId:null,detail:i.detail.slice(0,1000)});
const mid=(o:Opening):Vec2=>[(o.segment[0]![0]!+o.segment[1]![0]!)/2,(o.segment[0]![1]!+o.segment[1]![1]!)/2];
const span=(o:Opening)=>Math.hypot(o.segment[1]![0]!-o.segment[0]![0]!,o.segment[1]![1]!-o.segment[0]![1]!);

export const surveyKey=(s:{openingId:string|null;at:readonly number[]}):string=>s.openingId!==null?`opening:${s.openingId}`:`at:${s.at[0]},${s.at[1]}`;
/** P3: roomplan only for parametric data whose tool says RoomPlan (any case); the label is a claim, not a trust level. */
export const sourceKindOf=(m:CaptureManifestV1):'capture'|'roomplan'=>m.form==='parametric'&&m.tool.name.toLowerCase()==='roomplan'?'roomplan':'capture';

/** Row-major 4x4 from scan coordinates to the venue: the floor frame of the slice (identity without one), then scale, rotation and translation; z is height above the floor in m. */
function fromSource(floor:CaptureSliceV1['floor'],f:FrameFit):number[]{
 const c=Math.cos(f.rotationRad),s=Math.sin(f.rotationRad),k=f.scale;
 const A=[[k*c,-k*s,0,f.translationM[0]],[k*s,k*c,0,f.translationM[1]],[0,0,k,0],[0,0,0,1]];
 const F=floor?[floor.e1,floor.e2,floor.normal].map(r=>[r[0]!,r[1]!,r[2]!,-(r[0]!*floor.point[0]!+r[1]!*floor.point[1]!+r[2]!*floor.point[2]!)]).concat([[0,0,0,1]])
  :[[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]];
 return A.flatMap(row=>[0,1,2,3].map(j=>{const v=row.reduce((sum,a,m)=>sum+a*F[m]![j]!,0);return v===0?0:v;}));
}

/** Spec 6.5: walls, openings and object boxes of parametric data converted with the fitted scale and frame. */
function convert(pa:CaptureParametricV1,f:FrameFit,basis:'derived'|'assumed'):Pick<Level,'walls'|'openings'|'obstacles'>{
 const v=(p:readonly number[])=>toVenue(f,[p[0]!,p[1]!]) as P,band=(b:readonly number[]):[number,number]=>[r6(b[0]!*f.scale),r6(b[1]!*f.scale)];
 const ref=(elementId:string,elementClass:string)=>({sourceId:'capture-1',elementId,elementClass,name:null});
 return {
  walls:pa.walls.map(w=>{const a=v(w.a),b=v(w.b),L=Math.hypot(b[0]-a[0],b[1]-a[1]),h=w.thickness*f.scale/2,n=[-(b[1]-a[1])/L*h,(b[0]-a[0])/L*h];
   return {id:w.id,polygon:[[a[0]-n[0]!,a[1]-n[1]!],[b[0]-n[0]!,b[1]-n[1]!],[b[0]+n[0]!,b[1]+n[1]!],[a[0]+n[0]!,a[1]+n[1]!]].map(q=>[r6(q[0]!),r6(q[1]!)] as P),heightBandM:band(w.heightBand),sourceRef:ref(w.id,'wall')};}),
  openings:pa.openings.map(o=>{const a=v(o.a),b=v(o.b);
   return {id:o.id,kind:o.kind,segment:[a,b],clearWidthM:{value:r4(Math.hypot(b[0]-a[0],b[1]-a[1])),basis},clearHeightM:null,defaultState:'open' as const,connects:null,hostWallId:null,sourceRef:ref(o.id,'opening')};}),
  obstacles:pa.objects.map(o=>{const c=Math.cos(o.yawRad),s=Math.sin(o.yawRad),label=o.label.toLowerCase(),kind=(OBSTACLE_KINDS.includes(label)?label:'other') as Level['obstacles'][number]['kind'];
   const poly=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([sx,sy])=>{const x=sx!*o.size[0]/2,y=sy!*o.size[1]/2;return v([o.center[0]+c*x-s*y,o.center[1]+s*x+c*y]);});
   return {id:o.id,kind,polygon:poly,heightBandM:band(o.heightBand),movable:kind==='chair',sourceRef:ref(o.id,o.label)};}),
 };
}

/** Throws CAPTURE_BASE_REQUIRED, CAPTURE_SOURCE_ID_TAKEN, CAPTURE_SLICE_REQUIRED (a point cloud without a final slice) or CAPTURE_PARAMETRIC_ID:<id>. */
export function buildDraft(i:{base:Venue;manifest:CaptureManifestV1;survey:SurveySetV1;surveyBytes:number;fit:CaptureFit;frame:FrameFit;
 slice:CaptureSliceV1|null;parametric:CaptureParametricV1|null;lockDigest:string;issues:CaptureIssue[]}):Venue{
 const {base,manifest:m,survey,fit,frame,slice,parametric:pa}=i;
 if(base.kind!=='as_designed')throw new Error('CAPTURE_BASE_REQUIRED');
 if(base.sources.some(s=>s.id==='capture-1'||s.id==='survey-1'))throw new Error('CAPTURE_SOURCE_ID_TAKEN');
 if(m.form==='point_cloud'&&!slice?.coverage)throw new Error('CAPTURE_SLICE_REQUIRED');
 if(pa){const taken=new Set(base.levels[0]!.spaces.map(x=>x.id).concat(base.levels[0]!.zones.map(x=>x.id),base.levels[0]!.stations.map(x=>x.id)));
  for(const id of [...pa.walls,...pa.openings,...pa.objects].map(x=>x.id)){if(!ID.test(id)||taken.has(id))throw new Error(`CAPTURE_PARAMETRIC_ID:${id}`);taken.add(id);}}
 const generator=slice?.generator??m.generator??pa?.generator??null,operator=!slice?.coverage;
 const capture={capturedOn:m.capture.date,errorBandM:fit.errorBandM,basis:fit.basis,sliceBandM:slice?[slice.band.low,slice.band.high] as [number,number]:null,generator};
 const coverage=slice?.coverage?{declaredBy:'scan_slice' as const,cellM:slice.coverage.cellM,regions:slice.coverage.regions}:{declaredBy:'operator' as const,cellM:null,regions:[]};
 const traced=pa?convert(pa,frame,fit.basis):{walls:[],openings:[],obstacles:[]};
 const issues=[{code:'CAPTURE_DRAFT_UNTRACED',severity:'blocking' as const,detail:'a draft from a scan has no traced element yet: trace walls, openings and obstacles on the slice, then run the final stage'},
  ...[...i.issues,...fit.issues].filter(x=>x.severity==='warning'),
  ...generator!==null?[W('CAPTURE_SYNTHETIC',`generated data, not a site: ${generator}`)]:[],
  ...operator?[W('CAPTURE_COVERAGE_OPERATOR_DECLARED','parametric data says nothing about what was observed: coverage is what a person declares, empty until then')]:[]].map(asIssue);
 return reviseVenue([base],{schemaVersion:1,documentType:'venue-spatial-model',id:base.id,name:base.name,kind:'as_observed',basedOn:{id:base.id,revision:base.revision,digest:base.digest},
  frame:{...base.frame,originNote:`scan ${m.id} registered to ${base.id} rev ${base.revision} by ${frame.anchors.length} anchors`,fromSource:fromSource(slice?.floor??null,frame)},
  sources:[{id:'capture-1',kind:sourceKindOf(m),fileSha256:m.digest,bytes:m.files.reduce((s,f)=>s+f.bytes,0),schema:`venue-capture-manifest-v1 ${m.form}`,sourceUnit:m.declared.unit,
   importer:{name:'mekoniq-venue-capture',version:'1',lockDigest:i.lockDigest}},
   {id:'survey-1',kind:'survey',fileSha256:survey.digest,bytes:i.surveyBytes,schema:'survey-measurement-set-v1',sourceUnit:'m',importer:null},...base.sources],
  levels:base.levels.map((l,k)=>({id:l.id,name:l.name,elevationM:l.elevationM,spaces:l.spaces,...k===0?traced:{walls:[],openings:[],obstacles:[]},zones:l.zones,stations:l.stations,outline:l.outline})),
  verticals:base.verticals,issues,capture,coverage});
}

/** Throws CAPTURE_DRAFT_TAMPERED:<field> (RF5), CAPTURE_TRACED_BASIS:<opening id>, CAPTURE_SURVEY_MISMATCH (not the survey set sealed in survey-1, or its content no longer
 * hashes to its digest), and for a point-cloud draft CAPTURE_SLICE_REQUIRED, CAPTURE_SLICE_INVALID:<path> (schema, seal or not the final pass), CAPTURE_SLICE_MISMATCH:<field>
 * (another manifest, coverage or band than the draft's) or CAPTURE_SLICE_RUNS_MISSING (occupiedRuns null; an empty list means nothing occupied). Parametric drafts may omit the slice. */
export function finalizeObserved(i:{draft:Venue;traced:Venue;base:Venue;survey:SurveySetV1;slice:CaptureSliceV1|null}):
 {venue:Venue;answered:{distanceId:string;key:string;elementId:string|null}[];untraced:{cells:number;first:Vec2|null};issues:CaptureIssue[]}{
 const {draft:d,traced:t,base,survey,slice}=i,same=(a:unknown,b:unknown)=>hashJson(a??null)===hashJson(b??null),tampered=(f:string)=>new Error(`CAPTURE_DRAFT_TAMPERED:${f}`);
 // 1. nothing but the elements changed; an operator-declared coverage may change its regions only
 for(const f of ['id','revision','kind','basedOn','name','frame','sources','verticals','capture'] as const)if(!same(d[f],t[f]))throw tampered(f);
 if(t.levels.length!==d.levels.length)throw tampered('levels');
 for(const f of ['id','name','elevationM','outline','spaces','zones','stations'] as const)if(d.levels.some((l,k)=>!same(l[f],t.levels[k]![f])))throw tampered(f);
 const op=d.coverage?.declaredBy==='operator';
 if(!(op?!!t.coverage&&same({...d.coverage,regions:null},{...t.coverage,regions:null}):same(d.coverage,t.coverage)))throw tampered('coverage');
 // 1b. the survey set and the slice are the ones the draft was built from (review-13c491ad)
 const src=d.sources.find(x=>x.id==='capture-1'),sur=d.sources.find(x=>x.id==='survey-1');
 if(validateSurveySet(survey).length||survey.digest!==sur?.fileSha256)throw new Error('CAPTURE_SURVEY_MISMATCH');
 if(src?.schema==='venue-capture-manifest-v1 point_cloud'&&!slice)throw new Error('CAPTURE_SLICE_REQUIRED');
 if(slice){
  const bad=validateCaptureSlice(slice)[0]??(slice.pass!=='final'?{path:'/pass'}:null);if(bad)throw new Error(`CAPTURE_SLICE_INVALID:${bad.path}`);
  if(slice.manifest.digest!==src?.fileSha256)throw new Error('CAPTURE_SLICE_MISMATCH:manifest');
  if(d.coverage?.declaredBy==='scan_slice'&&!same({cellM:d.coverage.cellM,regions:d.coverage.regions},slice.coverage&&{cellM:slice.coverage.cellM,regions:slice.coverage.regions}))throw new Error('CAPTURE_SLICE_MISMATCH:coverage');
  if(!same(d.capture?.sliceBandM,[slice.band.low,slice.band.high]))throw new Error('CAPTURE_SLICE_MISMATCH:band');
  if(slice.occupiedRuns===null)throw new Error('CAPTURE_SLICE_RUNS_MISSING');
 }
 // 1c. the design is the one the draft was built from (review-0c2458d7): a valid sealed as_designed document (schema, digest recomputed from its content) with the
 //     id, revision and digest of draft.basedOn, checked before any survey answer is matched to its openings
 const badBase=admitVenue(base).issues.find(x=>x.code==='VENUE_SCHEMA_INVALID'||x.code==='VENUE_DIGEST_MISMATCH');if(badBase)throw new Error(`CAPTURE_BASE_INVALID:${badBase.path}`);
 if(base.kind!=='as_designed')throw new Error('CAPTURE_BASE_REQUIRED');
 if(!same({id:base.id,revision:base.revision,digest:base.digest},d.basedOn))throw new Error('CAPTURE_BASE_MISMATCH');
 // 2. only a survey line makes an opening measured, and an assumed scan cannot trace a derived width
 for(const o of t.levels.flatMap(l=>l.openings))if(o.clearWidthM.basis==='measured'||(o.clearWidthM.basis==='derived'&&d.capture?.basis==='assumed'))throw new Error(`CAPTURE_TRACED_BASIS:${o.id}`);
 const levels:Level[]=d.levels.map((l,k)=>({...l,walls:t.levels[k]!.walls,openings:structuredClone(t.levels[k]!.openings),obstacles:t.levels[k]!.obstacles}));
 // 3. answers (P16): one traced opening within OPENING_MATCH_M of the design opening's midpoint, no wider than what was traced
 const issues:CaptureIssue[]=[],answered:{distanceId:string;key:string;elementId:string|null}[]=[];
 for(const s of survey.distances){
  if(!s.answers)continue;let elementId:string|null=null;const id=/^opening:(.+)$/.exec(s.answers)?.[1];
  if(id!==undefined){
   const li=base.levels.findIndex(l=>l.openings.some(o=>o.id===id)),want=li<0?null:base.levels[li]!.openings.find(o=>o.id===id)!;
   const hits=want?levels[li]!.openings.filter(o=>{const a=mid(o),b=mid(want);return Math.hypot(a[0]-b[0],a[1]-b[1])<=OPENING_MATCH_M;}):[];
   if(hits.length!==1)issues.push(W('SURVEY_ANSWER_UNMATCHED',`${s.id} (${s.label}) answers ${s.answers}, which matches ${hits.length} traced openings within ${OPENING_MATCH_M} m (assumed): nothing changed`));
   else if(s.valueM>span(hits[0]!)+1e-6)issues.push(W('SURVEY_ANSWER_WIDER_THAN_TRACE',`${s.id} (${s.label}) measures ${s.valueM} m but opening ${hits[0]!.id} was traced ${r4(span(hits[0]!))} m wide: trace it again, then run the final stage`));
   else{const o=hits[0]!;o.clearWidthM={value:s.valueM,basis:'measured'};o.sourceRef={sourceId:'survey-1',elementId:s.id,elementClass:'survey_distance',name:s.label};elementId=o.id;}
  }
  answered.push({distanceId:s.id,key:s.answers,elementId});
 }
 // 4. occupied cells of the slice that no traced wall or obstacle explains (P19)
 let cells=0,first:Vec2|null=null;
 if(slice?.occupiedRuns){                                                    // checked above: present for a point cloud
  const cell=slice.coverage?.cellM??slice.grid.unitsPerPx,[ox,oy]=slice.grid.origin,l=levels[0]!,out=l.outline as P[],solid=[...l.walls,...l.obstacles].map(x=>x.polygon as P[]);
  for(const [row,c0,n] of slice.occupiedRuns)for(let c=c0;c<c0+n;c++){
   const q:P=[ox+(c+0.5)*cell,oy+(row+0.5)*cell];
   if(!pointInPolygon(q,out)||out.some((a,k)=>segmentDistance(q,a,out[(k+1)%out.length]!)<=2*cell)||solid.some(p=>pointDistance(q,p)<=cell))continue;
   cells++;first??=[r6(q[0]),r6(q[1])];
  }
 }
 if(cells)issues.push({code:'SCAN_OCCUPIED_UNTRACED',severity:'blocking',subject:null,detail:`${cells} occupied cells of the slice lie more than one cell from every traced wall and obstacle; the first is centred at (${first![0]}, ${first![1]})`});
 // 5. the draft's own issues without CAPTURE_DRAFT_UNTRACED, then the new ones
 const {digest:_,...rest}=d;void _;
 const venue=sealVenue({...rest,levels,coverage:op?t.coverage:d.coverage,issues:[...d.issues.filter(x=>x.code!=='CAPTURE_DRAFT_UNTRACED'),...issues.map(asIssue)]});
 return {venue,answered,untraced:{cells,first},issues};
}
