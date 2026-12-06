// S-SCAN Tasks 3-4: one scale factor from the calibration distances, judged by the held-out check distances; then a rigid fit into the design frame.
import {expect,test} from 'vitest';
import {sealCapture,type CaptureMarksV1,type Vec2} from '../../packages/lab-runtime/src/venue/capture/contracts';
import {fitScale,layoutIssues,registerFrame,toVenue,type CaptureFit,type FrameFit} from '../../packages/lab-runtime/src/venue/capture/fit';
import {H,survey} from '../support/venue-capture';

const marksOf=(pairs:CaptureMarksV1['pairs']):CaptureMarksV1=>sealCapture({schemaVersion:1,documentType:'venue-capture-marks',id:'m',revision:1,supersedes:null,manifest:{id:'room-a',digest:H},survey:{id:'s',revision:1,digest:H},slice:{digest:H},basedOn:{id:'v',revision:1,digest:H},pairs,anchors:[]});
const D=(id:string,valueM:number,role:'calibration'|'check')=>({id,label:id,valueM,role});
const ARB={scale:'arbitrary',upAxis:'y',unit:'unitless'} as const;
test('SCN03 the factor is the least-squares fit of the calibration distances only',()=>{
 const s=survey([D('d1',4.02,'calibration'),D('d2',5.97,'calibration'),D('c1',2.00,'check'),D('c2',4.99,'check'),D('c3',0.905,'check')]);
 const f=fitScale(s,marksOf([{distanceId:'d1',a:[0,0],b:[2,0]},{distanceId:'d2',a:[0,0],b:[0,3]},{distanceId:'c1',a:[1,1],b:[2,1]},{distanceId:'c2',a:[0,1],b:[2.5,1]},{distanceId:'c3',a:[0,0],b:[0,0.45]}]),ARB);
 expect(f.scale).toBeCloseTo(25.95/13,6);                                   // (2·4.02 + 3·5.97) / (2² + 3²)
 expect(f.check.map(l=>l.errorM)).toEqual([-0.003846,0.000385,-0.006731]);
 expect(f.maxCheckErrorM).toBe(0.006731);expect(f.instrumentM).toBe(0.002);expect(f.errorBandM).toBe(0.008731);
 expect(f.basis).toBe('derived');expect(f.issues).toEqual([]);
 // a check distance that is plainly wrong does not move the factor: the factor never sees the check set
 const g=fitScale(survey([D('d1',4.02,'calibration'),D('d2',5.97,'calibration'),D('c1',9,'check'),D('c2',4.99,'check'),D('c3',0.905,'check')]),marksOf([{distanceId:'d1',a:[0,0],b:[2,0]},{distanceId:'d2',a:[0,0],b:[0,3]},{distanceId:'c1',a:[1,1],b:[2,1]},{distanceId:'c2',a:[0,1],b:[2.5,1]},{distanceId:'c3',a:[0,0],b:[0,0.45]}]),ARB);
 expect(g.scale).toBe(f.scale);expect(g.basis).toBe('assumed');
});
test('SCN04 a scan stretched 6% along one axis is exposed by the held-out distances and lands in SCAN_ERROR_ABOVE_BAND',()=>{
 // truth: 6 m along x and 6 m along y to fit; scan: x divided by 2, y by 2.12
 const s=survey([D('d1',6,'calibration'),D('d2',6,'calibration'),D('c1',5,'check'),D('c2',5,'check'),D('c3',5,'check')]);
 const f=fitScale(s,marksOf([{distanceId:'d1',a:[0,0],b:[3,0]},{distanceId:'d2',a:[0,0],b:[0,6/2.12]},{distanceId:'c1',a:[0,1],b:[2.5,1]},{distanceId:'c2',a:[1,0],b:[1,5/2.12]},{distanceId:'c3',a:[0,0.5],b:[2.5,0.5]}]),ARB);
 expect(f.errorBandM).toBeGreaterThan(0.14);expect(f.basis).toBe('assumed');
 expect(f.issues.map(i=>`${i.severity}:${i.code}`)).toEqual(['warning:SCAN_ERROR_ABOVE_BAND']);
 expect(Math.sign(f.check[0]!.errorM)).not.toBe(Math.sign(f.check[1]!.errorM));   // no single factor straightens both axes
});
const CAL=[{distanceId:'d1',a:[0,0] as [number,number],b:[2,0] as [number,number]},{distanceId:'d2',a:[0,0] as [number,number],b:[0,3] as [number,number]}];   // measured 4 and 6: the factor is exactly 2
const row=(id:string,len:number,y=1)=>({distanceId:id,a:[0,y] as [number,number],b:[len,y] as [number,number]});
test('SC-32 the band is the largest check error plus the instrument, not the mean',()=>{
 const f=fitScale(survey([D('d1',4,'calibration'),D('d2',6,'calibration'),D('c1',2.001,'check'),D('c2',3.001,'check'),D('c3',0.999,'check'),D('c4',4.96,'check')]),marksOf([...CAL,row('c1',1),row('c2',1.5),row('c3',0.5),row('c4',2.5)]),ARB);
 expect(f.scale).toBe(2);expect(f.check.map(l=>l.errorM)).toEqual([-0.001,-0.001,0.001,0.04]);expect(f.errorBandM).toBe(0.042);
});
test('SC-21 two calibration distances along the same direction cannot expose a stretched axis',()=>{
 const s=survey([D('d1',4,'calibration'),D('d2',6,'calibration'),D('c1',1,'check'),D('c2',1,'check'),D('c3',1,'check')]);
 expect(()=>fitScale(s,marksOf([{distanceId:'d1',a:[0,0],b:[2,0]},{distanceId:'d2',a:[0,1],b:[3,1.5]},{distanceId:'c1',a:[0,0],b:[.5,0]},{distanceId:'c2',a:[0,0],b:[.5,0]},{distanceId:'c3',a:[0,0],b:[.5,0]}]),ARB)).toThrow('SURVEY_CALIBRATION_PARALLEL');
});
test('SC-35 a scan declared metric whose factor is not 1 is a warning about the scan',()=>{
 const s=survey([D('d1',2.1,'calibration'),D('d2',3.15,'calibration'),D('c1',1.05,'check'),D('c2',1.575,'check'),D('c3',0.525,'check')]),m=marksOf([...CAL,row('c1',1),row('c2',1.5),row('c3',0.5)]);
 const f=fitScale(s,m,{scale:'metric_sensor',upAxis:'z',unit:'m'});
 expect(f.declared).toEqual({scale:'metric_sensor',unitFactor:1,offBy:0.05});expect(f.issues.map(i=>i.code)).toEqual(['CAPTURE_DECLARED_SCALE_OFF']);
 expect(fitScale(s,m,ARB).issues).toEqual([]);                              // declared arbitrary: nothing to compare
});
test('a missing or zero-length pair is named; too few distances of a role cannot be fitted',()=>{
 const s=survey([D('d1',4,'calibration'),D('d2',6,'calibration'),D('c1',2,'check'),D('c2',3,'check'),D('c3',1,'check')]);
 expect(()=>fitScale(s,marksOf([...CAL,row('c1',1),row('c2',1.5)]),ARB)).toThrow('MARKS_PAIR_MISSING:c3');
 expect(()=>fitScale(s,marksOf([...CAL,row('c1',0),row('c2',1.5),row('c3',0.5)]),ARB)).toThrow('MARKS_PAIR_DEGENERATE:c1');
 expect(()=>fitScale(survey([D('d1',4,'calibration'),D('c1',2,'check'),D('c2',3,'check'),D('c3',1,'check')]),marksOf([CAL[0]!,row('c1',1),row('c2',1.5),row('c3',0.5)]),ARB)).toThrow('SURVEY_TOO_FEW:calibration');
});
const fitOf=(scale:number,errorBandM=0.01)=>({scale,errorBandM} as CaptureFit);
const anchored=(anchors:CaptureMarksV1['anchors'])=>({...marksOf([]),anchors});
test('three anchors recover the rotation and translation; the scale is taken, never refitted',()=>{
 // design = 2 · R(90°) · scan + (1, 2)
 const f=registerFrame(anchored([{id:'a1',scan:[0,0],venue:[1,2]},{id:'a2',scan:[5,0],venue:[1,12]},{id:'a3',scan:[0,3.5],venue:[-6,2]}]),fitOf(2));
 expect(f.rotationRad).toBeCloseTo(Math.PI/2,9);expect(f.translationM).toEqual([1,2]);expect(f.maxResidualM).toBe(0);expect(f.toleranceM).toBe(0.10);
 expect(toVenue(f,[5,3.5])).toEqual([-6,12]);
 // anchors declared twice as far apart as the truth: the scale does not follow the anchors, so the misfit shows
 expect(()=>registerFrame(anchored([{id:'a1',scan:[0,0],venue:[1,2]},{id:'a2',scan:[5,0],venue:[1,22]},{id:'a3',scan:[0,3.5],venue:[-13,2]}]),fitOf(2))).toThrow(/^CAPTURE_FRAME_MISFIT:/);
});
test('RF2 a mirrored scan fits every distance and is still refused',()=>{
 expect(()=>registerFrame(anchored([{id:'a1',scan:[0,0],venue:[-1,2]},{id:'a2',scan:[5,0],venue:[-1,12]},{id:'a3',scan:[0,3.5],venue:[6,2]}]),fitOf(2))).toThrow(/^CAPTURE_FRAME_MISFIT:/);
});
test('two anchors, or three on one line, cannot tell a mirror from a rotation',()=>{
 expect(()=>registerFrame(anchored([{id:'a1',scan:[0,0],venue:[0,0]},{id:'a2',scan:[5,0],venue:[10,0]}]),fitOf(2))).toThrow('MARKS_ANCHORS_TOO_FEW');
 expect(()=>registerFrame(anchored([{id:'a1',scan:[0,0],venue:[0,0]},{id:'a2',scan:[2,0],venue:[4,0]},{id:'a3',scan:[5,0],venue:[10,0]}]),fitOf(2))).toThrow('MARKS_ANCHORS_COLLINEAR');
});
test('the tolerance grows with the scan band',()=>{expect(registerFrame(anchored([{id:'a1',scan:[0,0],venue:[0,0]},{id:'a2',scan:[5,0],venue:[10,0.3]},{id:'a3',scan:[0,3.5],venue:[0,7]}]),fitOf(2,0.2)).toleranceM).toBe(0.4);});
test('SC-22 check distances bunched in one corner and short calibration distances are warnings, never refusals',()=>{
 const same={scale:1,rotationRad:0,translationM:[0,0],anchors:[],maxResidualM:0,toleranceM:0.1} as FrameFit,outline:Vec2[]=[[0,0],[10,0],[10,7],[0,7]];
 const d=(id:string,valueM:number,role:'calibration'|'check')=>({id,label:id,valueM,role});
 const bunched=marksOf([{distanceId:'c01',a:[0,0],b:[1,0]},{distanceId:'c02',a:[1,0],b:[1,1]},{distanceId:'c03',a:[0,1],b:[1,1]}]);
 expect(layoutIssues(survey([d('d01',3,'calibration'),d('d02',2,'calibration'),d('c01',1,'check'),d('c02',1,'check'),d('c03',1,'check')]),bunched,same,outline).map(i=>[i.code,i.severity])).toEqual([['SURVEY_CHECK_CLUSTERED','warning'],['SURVEY_CALIBRATION_SHORT','warning']]);
 const spread=marksOf([{distanceId:'c01',a:[0,0],b:[10,0]},{distanceId:'c02',a:[10,0],b:[10,7]},{distanceId:'c03',a:[0,7],b:[1,7]}]);
 expect(layoutIssues(survey([d('d01',10,'calibration'),d('d02',7,'calibration'),d('c01',10,'check'),d('c02',7,'check'),d('c03',1,'check')]),spread,same,outline)).toEqual([]);
});
