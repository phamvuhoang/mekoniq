// R6 venue fixtures: small own venues with analytic answers. Every dimension is an assumed fixture value, not a survey.
import {prepareEngineeringCompileInput,resolveAssembly} from '../../packages/lab-runtime/src/engineering/assembly';
import type {EngineeringCompileInput,EngineeringProject} from '../../packages/lab-runtime/src/engineering/contracts';
import {sealVenue,type VenueSpatialModelV1} from '../../packages/lab-runtime/src/venue/contracts';
import {projectVenueWorld} from '../../packages/lab-runtime/src/venue/projection';
import {navigationFixture,type NavigationFixtureName} from './navigation2d';

type P=[number,number];
type Level=VenueSpatialModelV1['levels'][number];
export const rectP=(x:number,y:number,w:number,h:number):P[]=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const ref=(name:string,cls='manual')=>({sourceId:'manual-1',elementId:null,elementClass:cls,name});
export const wall=(id:string,polygon:P[],band:[number,number]=[0,2.7]):Level['walls'][number]=>({id,polygon,heightBandM:band,sourceRef:ref(id,'wall')});
export const obstacle=(id:string,polygon:P[],kind:Level['obstacles'][number]['kind']='table',band:[number,number]=[0,0.75]):Level['obstacles'][number]=>({id,kind,polygon,heightBandM:band,movable:kind==='chair',sourceRef:ref(id,kind)});
export const door=(id:string,a:P,b:P,clear:number,basis:Level['openings'][number]['clearWidthM']['basis']='measured',state:'open'|'closed'='open',host:string|null=null,connects:[string,string]|null=['kitchen','dining']):Level['openings'][number]=>
 ({id,kind:'door',segment:[a,b],clearWidthM:{value:clear,basis},clearHeightM:2.1,defaultState:state,connects,hostWallId:host,sourceRef:ref(id,'door')});
export const station=(id:string,kind:Level['stations'][number]['kind'],at:P,handoff:P|null,yaw=0):Level['stations'][number]=>({id,name:id,kind,position:at,handoff:handoff?{position:handoff,yawRad:yaw}:null});

/** Base document; `level` overrides any part of the single storey. */
export function venue(level:Partial<Level>&{outline:Level['outline']},o:{id?:string;revision?:number;kind?:VenueSpatialModelV1['kind'];basedOn?:VenueSpatialModelV1['basedOn']}={}):VenueSpatialModelV1{
 return sealVenue({schemaVersion:1,documentType:'venue-spatial-model',id:o.id??'venue-fixture',revision:o.revision??1,name:'Venue fixture',kind:o.kind??'as_designed',basedOn:o.basedOn??null,
  frame:{unit:'m',up:'z',originNote:'lower-left corner of the outline',fromSource:null},
  sources:[{id:'manual-1',kind:'manual',fileSha256:null,bytes:null,schema:null,sourceUnit:'m',importer:null}],
  levels:[{id:'L0',name:'Ground',elevationM:0,spaces:[{id:'kitchen',name:'Kitchen',usage:'kitchen',polygon:rectP(0,0,3,6),sourceRef:ref('Kitchen','space')},{id:'dining',name:'Dining',usage:'dining',polygon:rectP(3.2,0,4.8,6),sourceRef:ref('Dining','space')}],
   walls:[],openings:[],obstacles:[],zones:[],stations:[],...level}],verticals:[],issues:[]});
}

/** Two rooms (8 x 6 m) split by W-mid at x 3.0-3.2 with a doorway y 2.5-3.5 (1.0 m opening, `clear` m clear width). Kitchen pass on the left, tables T1 (lower) and T2 (upper) in the dining room. */
export function twoRoomVenue(o:{clear?:number;basis?:Level['openings'][number]['clearWidthM']['basis'];state?:'open'|'closed';extra?:Partial<Level>;gap?:[number,number]}={}):VenueSpatialModelV1{
 const [g0,g1]=o.gap??[2.5,3.5];
 return venue({outline:rectP(0,0,8,6),
  walls:[wall('W-mid-s',rectP(3,0,0.2,g0)),wall('W-mid-n',rectP(3,g1,0.2,6-g1))],
  openings:[door('D1',[3.1,g0],[3.1,g1],o.clear??0.9,o.basis??'measured',o.state??'open','W-mid-s')],
  obstacles:[obstacle('T1-top',rectP(5.1,0.6,0.8,0.8)),obstacle('T2-top',rectP(5.1,4.6,0.8,0.8))],
  stations:[station('pass','kitchen',[0.6,3],[1.5,3],0),station('bay-1','parking',[1,1],[1,1],0),station('t-01','table',[5.5,1],[5.5,2.2],-Math.PI/2),station('t-02','table',[5.5,5],[5.5,3.8],Math.PI/2)],
  ...o.extra});
}

/** The navigation fixture `name` with its world replaced by the venue's projection and its robots placed at `poses` (chassis pose), resolved through the source resolver. */
export function venueCompileInput(v:VenueSpatialModelV1,poses:[number,number,number][]=[[1.5,3,0]],name:NavigationFixtureName='serve'):{input:EngineeringCompileInput;project:EngineeringProject}{
 const {fixture}=navigationFixture(name),project=structuredClone(fixture.project) as EngineeringProject;
 project.venue=v;project.runtimeProject.world=projectVenueWorld(v).world;
 const chassis=project.assembly.instances.filter(i=>i.id.endsWith('chassis')).sort((a,b)=>a.id<b.id?-1:1);
 chassis.forEach((c,i)=>{const [x,y,yaw]=poses[i]!;c.pose={xyzM:[x,y,c.pose.xyzM[2]],quaternionXyzw:[0,0,Math.sin(yaw/2),Math.cos(yaw/2)]};});
 const {problems,resolved}=resolveAssembly(project,fixture.components,{models:fixture.models as never});
 if(!resolved)throw new Error(`VENUE_FIXTURE_UNRESOLVED ${problems.map(p=>p.code).join(',')}`);
 return {input:prepareEngineeringCompileInput(project,resolved,[]),project};
}

/** The R6 readiness venue (10 x 7 m): kitchen x 0-3.5 with the pass and two parking bays, W-mid at x 3.5-3.7 with door D1 (y 3.0-4.2, 0.9 m clear, measured),
 * dining x 3.7-10 with four 0.8 m tables either side of a 1.8 m aisle; handoffs face the tables from the aisle. Also the source of the offline sample report. */
export function readinessVenue(o:{clear?:number;basis?:Level['openings'][number]['clearWidthM']['basis'];state?:'open'|'closed'}={}):VenueSpatialModelV1{
 return venue({outline:rectP(0,0,10,7),
  spaces:[{id:'kitchen',name:'Kitchen',usage:'kitchen',polygon:rectP(0,0,3.5,7),sourceRef:ref('Kitchen','space')},{id:'dining',name:'Dining',usage:'dining',polygon:rectP(3.7,0,6.3,7),sourceRef:ref('Dining','space')}],
  walls:[wall('W-mid-s',rectP(3.5,0,0.2,3)),wall('W-mid-n',rectP(3.5,4.2,0.2,2.8))],
  openings:[door('D1',[3.6,3],[3.6,4.2],o.clear??0.9,o.basis??'measured',o.state??'open','W-mid-s')],
  obstacles:[obstacle('T1',rectP(5.1,1.1,0.8,0.8)),obstacle('T2',rectP(7.6,1.1,0.8,0.8)),obstacle('T3',rectP(5.1,5.1,0.8,0.8)),obstacle('T4',rectP(7.6,5.1,0.8,0.8))],
  stations:[station('bay-1','parking',[1,1],[1,1],0),station('bay-2','parking',[1,6],[1,6],0),station('pass','kitchen',[0.4,3.6],[1.4,3.6],0),
   station('t-01','table',[5.5,1.5],[5.5,2.75],-Math.PI/2),station('t-02','table',[8,1.5],[8,2.75],-Math.PI/2),station('t-03','table',[5.5,5.5],[5.5,4.25],Math.PI/2),station('t-04','table',[8,5.5],[8,4.25],Math.PI/2)]},{id:'venue-r6-sample'});
}

/** A scan-born as_observed revision of `v`: sources [capture-1, survey-1, …of v], coverage of the whole outline unless given. Measured openings of `v` drop to the scan's basis. */
export function asObserved(v:VenueSpatialModelV1,o:{errorBandM?:number;basis?:'derived'|'assumed';sliceBandM?:[number,number]|null;regions?:{outer:P[];holes:P[][]}[];declaredBy?:'scan_slice'|'operator';generator?:string|null;level?:Partial<Level>}={}):VenueSpatialModelV1{
 const {digest:_,...d}=structuredClone(v);void _;const basis=o.basis??'derived',l=d.levels[0]!;
 const src=(id:string,kind:'capture'|'survey')=>({id,kind,fileSha256:null,bytes:null,schema:null,sourceUnit:'m',importer:null});
 l.openings.forEach(op=>{if(op.clearWidthM.basis==='measured')op.clearWidthM.basis=basis;});
 d.levels[0]={...l,...o.level};
 return sealVenue({...d,revision:v.revision+1,kind:'as_observed',basedOn:{id:v.id,revision:v.revision,digest:v.digest},sources:[src('capture-1','capture'),src('survey-1','survey'),...d.sources],
  capture:{capturedOn:'2026-12-10',errorBandM:o.errorBandM??0.01,basis,sliceBandM:o.sliceBandM===undefined?[0.03,1.3]:o.sliceBandM,generator:o.generator??null},
  coverage:{declaredBy:o.declaredBy??'scan_slice',cellM:0.05,regions:o.regions??[{outer:d.levels[0].outline as P[],holes:[]}]}});
}
