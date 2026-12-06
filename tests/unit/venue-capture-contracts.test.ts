// S-SCAN Task 1: the six capture document schemas, their validators and the seal.
import {expect,test} from 'vitest';
import {sealCapture,validateCaptureManifest,validateCaptureMarks,validateSurveySet,type CaptureMarksV1} from '../../packages/lab-runtime/src/venue/capture/contracts';
import {H,five,manifest,survey} from '../support/venue-capture';

test('SCN01 a sealed manifest and survey set validate, and the digest covers every role',()=>{
 expect(validateCaptureManifest(manifest())).toEqual([]);
 const s=survey(five);expect(validateSurveySet(s)).toEqual([]);
 const flipped={...s,distances:s.distances.map(d=>d.id==='c01'?{...d,role:'calibration'}:d)};
 expect(validateSurveySet(flipped).map(p=>p.code)).toEqual(['DIGEST_MISMATCH']);
});
test('SCN01 a manifest without a licence or with a path that leaves the folder is refused by the schema',()=>{
 const {digest:_,...m}=manifest();void _;
 expect(validateCaptureManifest(sealCapture({...m,tool:{...m.tool,weightsLicence:''}})).map(p=>p.path)).toEqual(['/tool/weightsLicence']);
 expect(validateCaptureManifest(sealCapture({...m,files:[{path:'../scan.ply',sha256:H,bytes:1}]}))[0]!.path).toBe('/files/0/path');
});
test('answers accepts only the two key forms',()=>{
 expect(validateSurveySet(survey([...five,{id:'c04',label:'x',valueM:1,role:'check',answers:'door 1'}]))[0]!.path).toBe('/distances/5/answers');
 expect(validateSurveySet(survey([...five,{id:'c04',label:'x',valueM:1,role:'check',answers:'at:3.25,1.1'}]))).toEqual([]);
});
test('marks name the manifest, the survey set, the preview slice and the design revision they were made on',()=>{
 const m=sealCapture<CaptureMarksV1>({schemaVersion:1,documentType:'venue-capture-marks',id:'room-a-marks',revision:1,supersedes:null,manifest:{id:'room-a',digest:H},survey:{id:'room-a-tape',revision:1,digest:H},
  slice:{digest:H},basedOn:{id:'venue-r6-sample',revision:1,digest:H},pairs:[{distanceId:'d01',a:[0,0],b:[4.2,0]}],anchors:[]});
 expect(validateCaptureMarks(m)).toEqual([]);
 const {basedOn:__,...rest}=m;void __;expect(validateCaptureMarks(rest)[0]!.path).toBe('/basedOn');
});
