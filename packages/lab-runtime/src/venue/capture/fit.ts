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
