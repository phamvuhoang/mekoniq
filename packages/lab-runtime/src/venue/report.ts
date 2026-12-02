// R6-07 / plan P-14: VenueReadinessReportV1, built in the runtime from (venue model, clearance assessment, fleet comparison). Codes and numbers only: the Lab renders
// them in VI/JA/EN. Q1 reachability, Q2 restrictions, Q3 what to re-measure, Q4 one vs two robots. The report states its revision kind, assumptions and the fixed
// limitations of R6-D10/D11; it never claims anything about people or the real robot.
import {worldHash} from '../v2/assets';
import {sealDocument} from '../v2/navigation2d/contracts';
import type {ClearanceAssessmentV1,ClearanceOutcome,LimitingElement,PortalInfo,SurveyItem} from './clearance';
import {admitVenue,type VenueIssue,type VenueSpatialModelV1} from './contracts';
import type {FleetComparisonV1} from './fleet';
import {projectVenueWorld} from './projection';

/** R6-D10 and R6-D11 as codes; the English sentences are the reference text the Lab translates. */
export const REPORT_LIMITATIONS={
 REPORT_MODEL_OBSERVATION:'this report is an observation in the model: it does not prove the real robot can pass, does not replace a site survey and says nothing about safety with people',
 REPORT_REVISION_KIND:'the result holds for this model revision only; an as_designed revision is a drawing, not the built venue',
 REPORT_FOOTPRINT_HULL:'the footprint is a conservative hull of primitive bounds: blocked does not prove the real robot cannot pass',
 REPORT_GRID:'widths are measured on the policy grid; a result within the grid error needs a survey',
 REPORT_NO_PEOPLE:'people and moving chairs are not in the model; movable obstacles stand where they were declared',
 REPORT_FLEET_SCENARIO:'the one and two robot figures measure the registered order script on this model and seed; they are not a capacity forecast',
} as const;
export type ReportLimitation=keyof typeof REPORT_LIMITATIONS;
export type Reachable='yes'|'no'|'survey';
export interface Restriction{at:[number,number];widthM:number;widthCapped:boolean;requiredStraightM:number;requiredRotateM:number;worstOutcome:ClearanceOutcome;limitingElements:Omit<LimitingElement,'distanceM'|'partId'>[];portal:PortalInfo|null;pairs:{fromStationId:string;toStationId:string;outcome:ClearanceOutcome}[]}
export interface VenueReadinessReportV1{
 schemaVersion:1;documentType:'venue-readiness-report';digest:string;
 venue:{id:string;revision:number;digest:string;kind:VenueSpatialModelV1['kind'];name:string;basedOn:VenueSpatialModelV1['basedOn'];sources:{id:string;kind:string;fileSha256:string|null}[]};
 bundleDigest:string|null;
 robot:ClearanceAssessmentV1['robot'];policy:ClearanceAssessmentV1['policy'];thresholds:ClearanceAssessmentV1['thresholds'];clearance:{method:string;digest:string};
 /** Q1 */reachability:{stationId:string;name:string;kind:string;fromStationId:string;outcome:ClearanceOutcome;reason:string;reachable:Reachable;routeLengthM:number|null}[];
 /** Q2 */restrictions:Restriction[];
 /** Q3 */survey:SurveyItem[];
 /** Q4 */fleet:FleetComparisonV1|null;
 assumptions:{code:'OPENING_NOMINAL'|'OPENING_ASSUMED'|'OPENING_DERIVED'|'OBSTACLE_MOVABLE'|'STATION_NO_HANDOFF';elements:string[]}[];
 issues:VenueIssue[];limitations:ReportLimitation[];
}
const REACH:Record<ClearanceOutcome,Reachable>={free_rotation:'yes',aligned_only:'yes',blocked:'no',no_route:'no',needs_survey:'survey'};
const RANK:Record<ClearanceOutcome,number>={no_route:0,blocked:1,needs_survey:2,aligned_only:3,free_rotation:4};
const length=(r:[number,number][]|null)=>r&&r.length>1?Math.round(r.slice(1).reduce((s,p,i)=>s+Math.hypot(p[0]-r[i]![0],p[1]-r[i]![1]),0)*1e3)/1e3:null;

/** Both fleet runs ran on exactly this venue's projected world (the run manifest's world hash is worldHash of the project world). */
export const fleetMatchesVenue=(fleet:FleetComparisonV1,venue:VenueSpatialModelV1)=>{const h=worldHash(projectVenueWorld(venue).world as {revision:number});return fleet.single.world.hash===h&&fleet.double.world.hash===h;};
export function buildReadinessReport(venue:VenueSpatialModelV1,a:ClearanceAssessmentV1,fleet:FleetComparisonV1|null=null,bundleDigest:string|null=null):VenueReadinessReportV1{
 if(a.venue.digest!==venue.digest)throw new Error('REPORT_VENUE_MISMATCH');
 if(fleet&&(fleet.venue.id!==venue.id||fleet.venue.revision!==venue.revision||!fleetMatchesVenue(fleet,venue)))throw new Error('REPORT_FLEET_VENUE_MISMATCH');
 const check=admitVenue(venue);if(!check.ok)throw new Error(`REPORT_VENUE_NOT_ADMITTED ${check.issues.filter(i=>i.severity==='blocking').map(i=>i.code).join(',')}`);
 const l=venue.levels[0]!,byId=new Map(l.stations.map(s=>[s.id,s]));
 const reachability=a.pairs.map(p=>{const s=byId.get(p.toStationId)!;return {stationId:s.id,name:s.name,kind:s.kind,fromStationId:p.fromStationId,outcome:p.outcome,reason:p.reason,reachable:REACH[p.outcome],routeLengthM:length(p.plannerRoute)};});
 // Q2: one entry per bottleneck spot (the same doorway on several routes is one restriction), every pair that is not free_rotation
 const groups=new Map<string,Restriction>();
 for(const p of a.pairs){
  if(p.outcome==='free_rotation'||p.bottleneckWidthM===null||!p.bottleneckAt)continue;
  const lim=p.limitingElements.map(({distanceM:_d,partId:_p,...e})=>e),key=`${p.bottleneckAt.join(',')}|${lim.map(e=>e.id).join(',')}`;
  const g=groups.get(key)??{at:p.bottleneckAt,widthM:p.bottleneckWidthM,widthCapped:p.widthCapped,requiredStraightM:a.thresholds.straightM,requiredRotateM:a.thresholds.rotateM,worstOutcome:p.outcome,limitingElements:lim,portal:p.portal,pairs:[]};
  g.pairs.push({fromStationId:p.fromStationId,toStationId:p.toStationId,outcome:p.outcome});
  if(RANK[p.outcome]<RANK[g.worstOutcome])g.worstOutcome=p.outcome;
  groups.set(key,g);
 }
 const restrictions=[...groups.values()].sort((x,y)=>RANK[x.worstOutcome]-RANK[y.worstOutcome]||x.widthM-y.widthM||(x.at[0]-y.at[0])||(x.at[1]-y.at[1]));
 const ids=(xs:{id:string}[])=>xs.map(x=>x.id).sort();
 const assumptions=([['OPENING_NOMINAL',ids(l.openings.filter(o=>o.clearWidthM.basis==='nominal'))],['OPENING_ASSUMED',ids(l.openings.filter(o=>o.clearWidthM.basis==='assumed'))],['OPENING_DERIVED',ids(l.openings.filter(o=>o.clearWidthM.basis==='derived'))],
  ['OBSTACLE_MOVABLE',ids(l.obstacles.filter(o=>o.movable))],['STATION_NO_HANDOFF',ids(l.stations.filter(s=>!s.handoff))]] as const).filter(([,e])=>e.length).map(([code,elements])=>({code,elements:[...elements]}));
 return sealDocument<VenueReadinessReportV1>({schemaVersion:1,documentType:'venue-readiness-report',digest:'',
  venue:{id:venue.id,revision:venue.revision,digest:venue.digest,kind:venue.kind,name:venue.name,basedOn:venue.basedOn,sources:venue.sources.map(s=>({id:s.id,kind:s.kind,fileSha256:s.fileSha256}))},
  bundleDigest,robot:a.robot,policy:a.policy,thresholds:a.thresholds,clearance:{method:a.method,digest:a.digest},
  reachability,restrictions,survey:a.survey,fleet,assumptions,issues:check.issues,
  limitations:['REPORT_MODEL_OBSERVATION','REPORT_REVISION_KIND','REPORT_FOOTPRINT_HULL','REPORT_GRID','REPORT_NO_PEOPLE',...fleet?['REPORT_FLEET_SCENARIO' as const]:[]]},'digest');
}
