// S-SCAN document fixtures (plan 04): a sealed manifest, a survey set and five distances. Every value is an assumed fixture value, not a site survey.
import {sealCapture,type CaptureManifestV1,type CaptureMarksV1,type CaptureParametricV1,type CaptureSliceV1,type SurveySetV1} from '../../packages/lab-runtime/src/venue/capture/contracts';
import type {CaptureFit,FrameFit} from '../../packages/lab-runtime/src/venue/capture/fit';
import type {buildDraft} from '../../packages/lab-runtime/src/venue/capture/revision';
import {sealVenue,type VenueSpatialModelV1} from '../../packages/lab-runtime/src/venue/contracts';
import {readinessVenue,rectP} from './venue';

export const H='a'.repeat(64);
export const manifest=(o:Partial<CaptureManifestV1>={})=>sealCapture<CaptureManifestV1>({schemaVersion:1,documentType:'venue-capture-manifest',id:'room-a',form:'point_cloud',files:[{path:'scan.ply',sha256:H,bytes:1200}],
 tool:{name:'AnyRecon',version:'1.0',licence:'Apache-2.0',weightsLicence:'Apache-2.0'},capture:{device:'phone',date:'2026-12-10',operator:'kỹ sư A'},declared:{scale:'arbitrary',upAxis:'y',unit:'unitless'},...o});
export const survey=(distances:SurveySetV1['distances'],o:Partial<SurveySetV1>={})=>sealCapture<SurveySetV1>({schemaVersion:1,documentType:'survey-measurement-set',id:'room-a-tape',revision:1,supersedes:null,
 instrument:{kind:'laser_distance_meter',model:'X',statedAccuracyMm:2},operator:'kỹ sư A',measuredAt:'2026-12-10',distances,...o});
export const five=[{id:'d01',label:'tường nam',valueM:10,role:'calibration' as const},{id:'d02',label:'tường tây',valueM:7,role:'calibration' as const},
 {id:'c01',label:'tường đông',valueM:7,role:'check' as const},{id:'c02',label:'cửa',valueM:1.2,role:'check' as const,answers:'opening:D1'},{id:'c03',label:'bàn tới bàn',valueM:1.7,role:'check' as const}];

// Task 12: inputs of buildDraft for the sample venue (10 x 7 m) and a stand-in for the person who traces on the slice.

export const LOCK='b'.repeat(64);
type Rect=[number,number][];
/** Runs [row, first column, length] of the 0.05 m cells whose centre lies inside one of the rectangles, row by row. */
function runsOf(rects:Rect[],cell:number,nx:number,ny:number):[number,number,number][]{
 const out:[number,number,number][]=[];
 for(let j=0;j<ny;j++){let start=-1;const y=(j+0.5)*cell;
  for(let i=0;i<=nx;i++){const x=(i+0.5)*cell,on=i<nx&&rects.some(r=>x>r[0]![0]&&x<r[2]![0]&&y>r[0]![1]&&y<r[2]![1]);
   if(on&&start<0)start=i;else if(!on&&start>=0){out.push([j,start,i-start]);start=-1;}}}
 return out;
}
export function draftInputs(o:{form?:'point_cloud'|'parametric';basis?:'derived'|'assumed';generator?:string;answers?:string|null;tool?:CaptureManifestV1['tool']}={}):Parameters<typeof buildDraft>[0]{
 const form=o.form??'point_cloud',basis=o.basis??'derived',gen=o.generator,base=readinessVenue({basis:'nominal'});
 const m=manifest({form,...form==='parametric'?{files:[{path:'room.json',sha256:H,bytes:900}],declared:{scale:'metric_sensor',upAxis:'z',unit:'m'}}:{},...o.tool?{tool:o.tool}:{},...gen?{generator:gen}:{}});
 const c02={id:'c02',label:'cửa',valueM:1.2,role:'check' as const,...o.answers===null?{}:{answers:o.answers??'opening:D1'}};
 const s=survey([...five.map(d=>d.id==='c02'?c02:d),{id:'c04',label:'tường bắc',valueM:10,role:'check'}]);
 const fit:CaptureFit={scale:2.37,calibration:[],check:[],maxCheckErrorM:0.01,instrumentM:0.002,errorBandM:0.012,limitM:0.05,basis,declared:{scale:'arbitrary',unitFactor:null,offBy:null},
  issues:basis==='assumed'?[{code:'SCAN_ERROR_ABOVE_BAND',severity:'warning',subject:null,detail:'fixture: the error band is above the derived limit'}]:[]};
 const frame:FrameFit={scale:2.37,rotationRad:0,translationM:[0,0],anchors:[],maxResidualM:0,toleranceM:0.1};
 const solid:Rect[]=[rectP(3.5,0,0.2,3),rectP(3.5,4.2,0.2,2.8),rectP(5.1,1.1,0.8,0.8),rectP(7.6,1.1,0.8,0.8),rectP(5.1,5.1,0.8,0.8),rectP(7.6,5.1,0.8,0.8)];
 const runs=runsOf(solid,0.05,200,140),occupied=runs.reduce((n,r)=>n+r[2],0);
 const slice=form==='point_cloud'?sealCapture<CaptureSliceV1>({schemaVersion:1,documentType:'venue-capture-slice',pass:'final',manifest:{id:m.id,digest:m.digest},form,
  image:{path:'slice-final.png',sha256:H,bytes:1000,widthPx:200,heightPx:140},grid:{unitsPerPx:0.05,unit:'m',origin:[0,0]},
  floor:{point:[0,0.1,0],normal:[0,1,0],e1:[1,0,0],e2:[0,0,-1],tiltDeg:0,residualRms:0.001,floorTol:0.01},band:{low:0.03,high:1.205,unit:'m',rule:'robot_band_plus_margin'},
  thresholds:{occupiedMinPoints:3,floorMinPoints:1},counts:{points:100000,floor:50000,inBand:20000,droppedNonFinite:0,outsideGrid:0},cells:{occupied,free:28000-occupied-2100,unknown:2100},
  transform:{scale:2.37,rotationRad:0,translationM:[0,0]},coverage:{cellM:0.05,regions:[{outer:rectP(0.05,0.05,9.9,6.9),holes:[rectP(7.35,2.25,2.1,2.5)]}],observedAreaM2:63.06,outlineAreaM2:70},
  occupiedRuns:runs,generator:gen??null,tool:{name:'mekoniq-venue-capture',version:'1',lockDigest:LOCK}}):null;
 const parametric:CaptureParametricV1|null=form==='parametric'?{schemaVersion:1,documentType:'venue-capture-parametric',...gen?{generator:gen}:{},
  walls:[{id:'w1',a:[1,1],b:[3,1],thickness:0.05,heightBand:[0,1]}],openings:[{id:'o1',a:[1,2],b:[1.5,2],kind:'door'}],
  objects:[{id:'ch1',label:'Chair',center:[2,0.6],size:[0.2,0.2],yawRad:0,heightBand:[0,0.4]},{id:'so1',label:'sofa',center:[3.5,2.6],size:[0.4,0.2],yawRad:Math.PI/6,heightBand:[0,0.4]}]}:null;
 return {base,manifest:m,survey:s,surveyBytes:812,fit,frame,slice,parametric,lockDigest:LOCK,issues:[]};
}
/** "The person who traces": walls, openings and obstacles of `from` copied onto the draft, each pointing at capture-1; an opening takes the scan basis and its segment length as width. */
export function traceLike(draft:VenueSpatialModelV1,from:VenueSpatialModelV1):VenueSpatialModelV1{
 const {digest:_,...d}=structuredClone(draft);void _;const basis=draft.capture!.basis,ref=(name:string,cls:string)=>({sourceId:'capture-1',elementId:null,elementClass:cls,name});
 d.levels=d.levels.map((l,i)=>{const f=structuredClone(from.levels[i]!);
  return {...l,walls:f.walls.map(w=>({...w,sourceRef:ref(w.id,'wall')})),obstacles:f.obstacles.map(x=>({...x,sourceRef:ref(x.id,x.kind)})),
   openings:f.openings.map(x=>{const [a,b]=x.segment;return {...x,clearWidthM:{value:Math.round(Math.hypot(b![0]-a![0],b![1]-a![1])*1e4)/1e4,basis},sourceRef:ref(x.id,'opening')};})};});
 return sealVenue(d);
}

// Task 13: marks whose pairs match the survey set at a factor of 2 (anchors on the sample outline), and an observed revision rebanded to a fit.
export function marksFor(s:SurveySetV1,o:{manifest?:CaptureManifestV1;base?:VenueSpatialModelV1;sliceDigest?:string}={}):CaptureMarksV1{
 const m=o.manifest??manifest(),b=o.base??readinessVenue({basis:'nominal'});let y=0;
 const pairs=s.distances.map(d=>{const h=d.valueM/2;y+=0.5;return d.id==='d02'?{distanceId:d.id,a:[0,0] as [number,number],b:[0,h] as [number,number]}:{distanceId:d.id,a:[0,y] as [number,number],b:[h,y] as [number,number]};});
 return sealCapture<CaptureMarksV1>({schemaVersion:1,documentType:'venue-capture-marks',id:'room-a-marks',revision:1,supersedes:null,manifest:{id:m.id,digest:m.digest},survey:{id:s.id,revision:s.revision,digest:s.digest},
  slice:{digest:o.sliceDigest??H},basedOn:{id:b.id,revision:b.revision,digest:b.digest},pairs,anchors:[{id:'SW',scan:[0,0],venue:[0,0]},{id:'SE',scan:[5,0],venue:[10,0]},{id:'NW',scan:[0,3.5],venue:[0,7]}]});
}
export function reband(v:VenueSpatialModelV1,fit:CaptureFit):VenueSpatialModelV1{const {digest:_,...d}=structuredClone(v);void _;d.capture={...d.capture!,errorBandM:fit.errorBandM,basis:fit.basis};return sealVenue(d);}
