// S-SCAN scale and frame (plan 04 Tasks 3-4, spec SC-30..35, P1/P11/P12): one least-squares factor from the calibration distances, judged only by the held-out check distances,
// then a rigid placement (rotation and translation, scale kept) into the frame of the design revision. Every threshold is assumed and printed in the report.
// Works on scan coordinates, never on pixels; the Lab has no copy of this. Not imported by any gateway module.
import type {CaptureManifestV1,CaptureMarksV1,SurveySetV1,Vec2} from './contracts';
import type {CaptureIssue} from './intake';

export const SCAN_DERIVED_LIMIT_M=0.05,CAL_MIN_ANGLE_DEG=20,DECLARED_METRIC_TOL=0.02;
export interface FitLine{distanceId:string;label:string;role:'calibration'|'check';measuredM:number;scanUnits:number;scaledM:number;errorM:number;relative:number}
export interface CaptureFit{scale:number;calibration:FitLine[];check:FitLine[];maxCheckErrorM:number;instrumentM:number;errorBandM:number;limitM:number;basis:'derived'|'assumed';
 declared:{scale:'metric_sensor'|'metric_model'|'arbitrary';unitFactor:number|null;offBy:number|null};issues:CaptureIssue[]}
const r6=(v:number)=>{const r=Math.round(v*1e6)/1e6;return r===0?0:r;};
const UNIT={m:1,cm:0.01,mm:0.001,unitless:null} as const;

/** Throws Error(code) when nothing can be fitted: SURVEY_TOO_FEW:calibration|check, MARKS_PAIR_MISSING:<id>, MARKS_PAIR_DEGENERATE:<id>, SURVEY_CALIBRATION_PARALLEL. */
export function fitScale(survey:SurveySetV1,marks:CaptureMarksV1,declared:CaptureManifestV1['declared']):CaptureFit{
 const cal=survey.distances.filter(d=>d.role==='calibration'),chk=survey.distances.filter(d=>d.role==='check');
 if(cal.length<2)throw new Error('SURVEY_TOO_FEW:calibration');
 if(chk.length<3)throw new Error('SURVEY_TOO_FEW:check');
 const vec=new Map<string,Vec2>();
 for(const d of survey.distances){
  const p=marks.pairs.find(x=>x.distanceId===d.id);if(!p)throw new Error(`MARKS_PAIR_MISSING:${d.id}`);
  const v:Vec2=[p.b[0]-p.a[0],p.b[1]-p.a[1]];if(Math.hypot(v[0],v[1])<1e-9)throw new Error(`MARKS_PAIR_DEGENERATE:${d.id}`);vec.set(d.id,v);
 }
 const angle=(a:Vec2,b:Vec2)=>{const c=Math.abs(a[0]*b[0]+a[1]*b[1])/(Math.hypot(...a)*Math.hypot(...b));return Math.acos(Math.min(1,c))*180/Math.PI;};   // unsigned direction, 0..90
 if(!cal.some((a,i)=>cal.slice(i+1).some(b=>angle(vec.get(a.id)!,vec.get(b.id)!)>=CAL_MIN_ANGLE_DEG)))throw new Error('SURVEY_CALIBRATION_PARALLEL');
 const len=(id:string)=>Math.hypot(...vec.get(id)!);
 const scale=cal.reduce((s,d)=>s+len(d.id)*d.valueM,0)/cal.reduce((s,d)=>s+len(d.id)**2,0);
 const line=(d:SurveySetV1['distances'][number]):FitLine=>{const errorM=r6(len(d.id)*scale-d.valueM);
  return {distanceId:d.id,label:d.label,role:d.role,measuredM:d.valueM,scanUnits:r6(len(d.id)),scaledM:r6(len(d.id)*scale),errorM,relative:r6(Math.abs(errorM)/d.valueM)};};
 const check=chk.map(line),maxCheckErrorM=Math.max(...check.map(l=>Math.abs(l.errorM))),instrumentM=r6(survey.instrument.statedAccuracyMm/1000),errorBandM=r6(maxCheckErrorM+instrumentM);
 const basis=errorBandM<=SCAN_DERIVED_LIMIT_M?'derived':'assumed',issues:CaptureIssue[]=[];
 if(basis==='assumed')issues.push({code:'SCAN_ERROR_ABOVE_BAND',severity:'warning',subject:null,detail:`scan error band ${errorBandM} m is above the ${SCAN_DERIVED_LIMIT_M} m limit (assumed): openings from this scan carry basis assumed`});
 const unitFactor=UNIT[declared.unit],offBy=unitFactor===null?null:r6(scale/unitFactor-1);
 if(declared.scale!=='arbitrary'&&offBy!==null&&Math.abs(offBy)>DECLARED_METRIC_TOL)issues.push({code:'CAPTURE_DECLARED_SCALE_OFF',severity:'warning',subject:null,detail:`the scan is declared ${declared.scale} in ${declared.unit} but the fitted factor is off by ${r6(offBy*100)}% (tolerance ${DECLARED_METRIC_TOL*100}%, assumed)`});
 return {scale:r6(scale),calibration:cal.map(line),check,maxCheckErrorM,instrumentM,errorBandM,limitM:SCAN_DERIVED_LIMIT_M,basis,declared:{scale:declared.scale,unitFactor,offBy},issues};
}

export const ANCHOR_MIN=3,ANCHOR_MIN_AREA_M2=0.5,ANCHOR_TOL_FLOOR_M=0.10;
export interface FrameFit{scale:number;rotationRad:number;translationM:Vec2;anchors:{id:string;residualM:number}[];maxResidualM:number;toleranceM:number}
/** scale · R(rotationRad) · p + translationM, six decimals. */
export const toVenue=(f:{scale:number;rotationRad:number;translationM:Vec2},p:Vec2):Vec2=>{const c=Math.cos(f.rotationRad),s=Math.sin(f.rotationRad),x=f.scale*p[0],y=f.scale*p[1];return [r6(c*x-s*y+f.translationM[0]),r6(s*x+c*y+f.translationM[1])];};
/** Rotation and translation by least squares with the scale fixed (P11). No mirror branch: three anchors show a mirrored scan as a large residual.
 * Throws MARKS_ANCHORS_TOO_FEW, MARKS_ANCHORS_COLLINEAR, CAPTURE_FRAME_MISFIT:<id of the worst anchor>. */
export function registerFrame(marks:CaptureMarksV1,fit:CaptureFit):FrameFit{
 const an=marks.anchors;if(an.length<ANCHOR_MIN)throw new Error('MARKS_ANCHORS_TOO_FEW');
 let area=0;for(let i=0;i<an.length;i++)for(let j=i+1;j<an.length;j++)for(let k=j+1;k<an.length;k++){const [a,b,c]=[an[i]!.venue,an[j]!.venue,an[k]!.venue];area=Math.max(area,Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/2);}
 if(area<ANCHOR_MIN_AREA_M2)throw new Error('MARKS_ANCHORS_COLLINEAR');
 const a=an.map(x=>[fit.scale*x.scan[0],fit.scale*x.scan[1]] as Vec2),v=an.map(x=>x.venue),mean=(ps:Vec2[]):Vec2=>[ps.reduce((s,p)=>s+p[0],0)/ps.length,ps.reduce((s,p)=>s+p[1],0)/ps.length];
 const am=mean(a),vm=mean(v);let cross=0,dot=0;
 a.forEach((p,i)=>{const [px,py]=[p[0]-am[0],p[1]-am[1]],[qx,qy]=[v[i]![0]-vm[0],v[i]![1]-vm[1]];cross+=px*qy-py*qx;dot+=px*qx+py*qy;});
 const rotationRad=Math.atan2(cross,dot),c=Math.cos(rotationRad),s=Math.sin(rotationRad),translationM:Vec2=[r6(vm[0]-(c*am[0]-s*am[1])),r6(vm[1]-(s*am[0]+c*am[1]))];
 const frame={scale:fit.scale,rotationRad,translationM};
 const anchors=an.map(x=>{const p=toVenue(frame,x.scan);return {id:x.id,residualM:r6(Math.hypot(p[0]-x.venue[0],p[1]-x.venue[1]))};});
 const worst=anchors.reduce((m,x)=>x.residualM>m.residualM?x:m),toleranceM=r6(Math.max(ANCHOR_TOL_FLOOR_M,2*fit.errorBandM));
 if(worst.residualM>toleranceM)throw new Error(`CAPTURE_FRAME_MISFIT:${worst.id}`);
 return {...frame,anchors,maxResidualM:worst.residualM,toleranceM};
}
const bboxArea=(ps:Vec2[])=>ps.length?(Math.max(...ps.map(p=>p[0]))-Math.min(...ps.map(p=>p[0])))*(Math.max(...ps.map(p=>p[1]))-Math.min(...ps.map(p=>p[1]))):0;
/** The two layout warnings of P12 (SC-22); never blocking. */
export function layoutIssues(survey:SurveySetV1,marks:CaptureMarksV1,frame:FrameFit,outline:Vec2[]):CaptureIssue[]{
 const out:CaptureIssue[]=[],ends=survey.distances.filter(d=>d.role==='check').flatMap(d=>{const p=marks.pairs.find(x=>x.distanceId===d.id);return p?[toVenue(frame,p.a),toVenue(frame,p.b)]:[];});
 if(bboxArea(ends)<0.25*bboxArea(outline))out.push({code:'SURVEY_CHECK_CLUSTERED',severity:'warning',subject:null,detail:'the check distances cover less than 25% of the outline bounding box (assumed): a distortion elsewhere in the room would not show'});
 const xs=outline.map(p=>p[0]),ys=outline.map(p=>p[1]),short=Math.min(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));
 const longest=Math.max(0,...survey.distances.filter(d=>d.role==='calibration').map(d=>d.valueM));
 if(longest<0.5*short)out.push({code:'SURVEY_CALIBRATION_SHORT',severity:'warning',subject:null,detail:`the longest calibration distance (${longest} m) is under half the short side of the outline (${r6(short)} m, assumed)`});
 return out;
}
