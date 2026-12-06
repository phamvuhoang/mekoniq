// S-SCAN Task 2: every input is checked before anything reads the scan; nothing throws, everything wrong is an issue.
import {expect,test} from 'vitest';
import {sealCapture,type CaptureManifestV1,type CaptureMarksV1,type CaptureSliceV1,type Ref,type Vec2} from '../../packages/lab-runtime/src/venue/capture/contracts';
import {CAPTURE_LIMITS,NONCOMMERCIAL,checkCaptureInputs,checkMarks,type CaptureIssue} from '../../packages/lab-runtime/src/venue/capture/intake';
import {five,manifest,survey} from '../support/venue-capture';

const disk=(m:CaptureManifestV1)=>Object.fromEntries(m.files.map(f=>[f.path,{sha256:f.sha256,bytes:f.bytes}]));
const codes=(r:{issues:CaptureIssue[]})=>r.issues.map(i=>`${i.severity}:${i.code}:${i.subject??''}`);
test('SCN01 a clean pair of documents has no issue',()=>{const m=manifest();expect(checkCaptureInputs({manifest:m,survey:survey(five),files:disk(m)}).issues).toEqual([]);});
test('SCN01 refusals: changed file, missing file, file above the ceiling, too few check distances, a role changed after sealing',()=>{
 const m=manifest();
 expect(codes(checkCaptureInputs({manifest:m,survey:survey(five),files:{'scan.ply':{sha256:'b'.repeat(64),bytes:1200}}}))).toEqual(['blocking:CAPTURE_FILE_HASH_MISMATCH:scan.ply']);
 expect(codes(checkCaptureInputs({manifest:m,survey:survey(five),files:{'scan.ply':null}}))).toEqual(['blocking:CAPTURE_FILE_MISSING:scan.ply']);
 const big=manifest({files:[{path:'scan.ply',sha256:'a'.repeat(64),bytes:CAPTURE_LIMITS.maxBytes+1}]});
 expect(codes(checkCaptureInputs({manifest:big,survey:survey(five),files:disk(big)}))).toEqual(['blocking:CAPTURE_FILE_TOO_LARGE:scan.ply']);
 expect(codes(checkCaptureInputs({manifest:m,survey:survey(five.slice(0,4)),files:disk(m)}))).toEqual(['blocking:SURVEY_TOO_FEW:check']);
 const s=survey(five),flipped={...s,distances:s.distances.map(d=>d.id==='c01'?{...d,role:'calibration'}:d)};
 expect(codes(checkCaptureInputs({manifest:m,survey:flipped,files:disk(m)}))).toEqual(['blocking:SURVEY_INVALID:/digest']);
});
test.each([['CC BY-NC 4.0','Apache-2.0'],['Apache-2.0','cc-by-nc-sa-4.0'],['Research only','MIT'],['MIT','Non-Commercial']])('SC-11 licence %s / weights %s is a warning, never silent and never blocking',(licence,weightsLicence)=>{
 const m=manifest({tool:{name:'T',version:'2',licence,weightsLicence}});
 expect(codes(checkCaptureInputs({manifest:m,survey:survey(five),files:disk(m)}))).toEqual(['warning:CAPTURE_LICENCE_NONCOMMERCIAL:'+(NONCOMMERCIAL.test(licence)?'licence':'weightsLicence')]);
});
test('a licence that only contains the letters nc inside a word is not flagged',()=>{const m=manifest({tool:{name:'T',version:'2',licence:'Functional Source Licence',weightsLicence:'BSD-3-Clause'}});expect(checkCaptureInputs({manifest:m,survey:survey(five),files:disk(m)}).issues).toEqual([]);});
test('an unknown licence is a warning',()=>{const m=manifest({tool:{name:'T',version:'2',licence:'MIT',weightsLicence:'unknown'}});expect(codes(checkCaptureInputs({manifest:m,survey:survey(five),files:disk(m)}))).toEqual(['warning:CAPTURE_LICENCE_UNKNOWN:weightsLicence']);});
test('a second revision of the survey set is reported',()=>{const m=manifest(),s=survey(five,{revision:2,supersedes:{id:'room-a-tape',revision:1,digest:'c'.repeat(64)}});
 expect(codes(checkCaptureInputs({manifest:m,survey:s,files:disk(m)}))).toEqual(['warning:SURVEY_SUPERSEDES:']);});
test('duplicate distance ids and duplicate answers keys are refused; an invalid manifest skips the file checks',()=>{
 const m=manifest();
 expect(codes(checkCaptureInputs({manifest:m,survey:survey([...five,{...five[4]!,label:'again'}]),files:disk(m)}))).toEqual(['blocking:SURVEY_DISTANCE_ID_DUPLICATE:c03']);
 expect(codes(checkCaptureInputs({manifest:m,survey:survey([...five,{id:'c04',label:'x',valueM:1,role:'check',answers:'opening:D1'}]),files:disk(m)}))).toEqual(['blocking:SURVEY_ANSWERS_DUPLICATE:opening:D1']);
 const r=checkCaptureInputs({manifest:{...m,id:'changed'},survey:survey(five),files:{}});
 expect(codes(r)).toEqual(['blocking:CAPTURE_MANIFEST_INVALID:/digest']);expect(r.manifest).toBeNull();expect(r.survey).not.toBeNull();
});
test('marks made on another slice, survey set or design revision are stale; every distance needs a pair',()=>{
 const m=manifest(),s=survey(five),X='d'.repeat(64),slice={digest:'e'.repeat(64)} as CaptureSliceV1,base={id:'venue-r6-sample',revision:1,digest:'f'.repeat(64),kind:'as_designed'},ctx={manifest:m,survey:s,slice,base};
 const body={schemaVersion:1 as const,documentType:'venue-capture-marks' as const,id:'mk',revision:1,supersedes:null as Ref|null,manifest:{id:m.id,digest:m.digest},survey:{id:s.id,revision:1,digest:s.digest},slice:{digest:slice.digest},
  basedOn:{id:base.id,revision:1,digest:base.digest},pairs:five.map((d,i)=>({distanceId:d.id,a:[0,i] as Vec2,b:[1,i] as Vec2})),anchors:[]};
 const mk=(o:Partial<typeof body>)=>sealCapture<CaptureMarksV1>({...body,...o});
 expect(checkMarks(mk({}),ctx).issues).toEqual([]);
 expect(codes(checkMarks(mk({slice:{digest:X}}),ctx))).toEqual(['blocking:MARKS_STALE:slice']);
 expect(codes(checkMarks(mk({manifest:{...body.manifest,digest:X}}),ctx))).toEqual(['blocking:MARKS_STALE:manifest']);
 expect(codes(checkMarks(mk({survey:{...body.survey,digest:X}}),ctx))).toEqual(['blocking:MARKS_STALE:survey']);
 expect(codes(checkMarks(mk({basedOn:{...body.basedOn,digest:X}}),ctx))).toEqual(['blocking:MARKS_STALE:basedOn']);
 expect(codes(checkMarks(mk({pairs:body.pairs.slice(0,4)}),ctx))).toEqual(['blocking:MARKS_PAIR_MISSING:c03']);
 expect(codes(checkMarks(mk({pairs:[...body.pairs,{distanceId:'zz',a:[0,0],b:[1,1]}]}),ctx))).toEqual(['blocking:MARKS_PAIR_UNKNOWN:zz']);
 expect(codes(checkMarks(mk({}),{...ctx,base:{...base,kind:'as_observed'}}))).toEqual(['blocking:MARKS_BASE_NOT_DESIGN:']);
 expect(codes(checkMarks(mk({revision:2,supersedes:{id:'mk',revision:1,digest:X}}),ctx))).toEqual(['warning:MARKS_SUPERSEDES:']);
 const bad=checkMarks({...mk({}),id:'tampered'},ctx);expect(codes(bad)).toEqual(['blocking:MARKS_INVALID:/digest']);expect(bad.marks).toBeNull();
});
