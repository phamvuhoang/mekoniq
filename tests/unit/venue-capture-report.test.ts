// S-SCAN Task 13 (plan 04, P17/P21/P24, SC-04/05/21, SCN09/SCN10): differences inside the coverage only, survey states, the capture report and its read-back.
import {expect,test} from 'vitest';
import {sealCapture,validateCaptureReport,type SurveySetV1} from '../../packages/lab-runtime/src/venue/capture/contracts';
import {fitScale} from '../../packages/lab-runtime/src/venue/capture/fit';
import {buildCaptureReport,CAPTURE_REPORT_LIMITS,diffRevisions,surveyStates,verifyCaptureReport,type CaptureReportV1} from '../../packages/lab-runtime/src/venue/capture/report';
import {buildDraft,finalizeObserved} from '../../packages/lab-runtime/src/venue/capture/revision';
import type {SurveyItem} from '../../packages/lab-runtime/src/venue/clearance';
import {sealVenue,type VenueSpatialModelV1} from '../../packages/lab-runtime/src/venue/contracts';
import {draftInputs,marksFor,reband,traceLike} from '../support/venue-capture';
import {asObserved,obstacle,readinessVenue,rectP} from '../support/venue';

const moved=(v:VenueSpatialModelV1,o:Parameters<typeof asObserved>[1]={})=>asObserved(v,{errorBandM:0.01,...o});
test('SCN09 a wall shifted by a known 0.20 m, an added and a missing obstacle are the only differences',()=>{
 const base=readinessVenue(),L=base.levels[0]!;
 const observed=moved(base,{level:{walls:[L.walls[0]!,{...L.walls[1]!,polygon:rectP(3.7,4.2,0.2,2.8)}],obstacles:[...L.obstacles.filter(o=>o.id!=='T3'),obstacle('X1',rectP(1,3,0.4,0.4),'other')]}});
 expect(diffRevisions(base,observed)).toEqual([
  {kind:'obstacle_added',designId:null,observedId:'X1',valueM:null,at:[1.2,3.2]},
  {kind:'obstacle_missing',designId:'T3',observedId:null,valueM:null,at:[5.5,5.5]},
  {kind:'wall_shifted',designId:'W-mid-n',observedId:'W-mid-n',valueM:0.2,at:[3.5,4.2]}]);
 expect(diffRevisions(base,moved(base))).toEqual([]);
});
test('what was not observed is not reported as missing; a shift inside the scan band is not a difference',()=>{
 const base=readinessVenue(),L=base.levels[0]!,west=[{outer:rectP(0,0,4.5,7),holes:[]}];
 expect(diffRevisions(base,moved(base,{regions:west,level:{obstacles:[]}}))).toEqual([]);                                  // the four tables are at x > 5
 const slight=moved(base,{errorBandM:0.08,level:{walls:[L.walls[0]!,{...L.walls[1]!,polygon:rectP(3.56,4.2,0.2,2.8)}]}});
 expect(diffRevisions(base,slight)).toEqual([]);
});
test('an opening that is 0.3 m wider than designed is a difference with its sign',()=>{
 const base=readinessVenue(),o=moved(base),d=structuredClone(o);d.levels[0]!.openings[0]!.clearWidthM.value=1.2;
 expect(diffRevisions(base,sealVenue(d))).toEqual([{kind:'opening_width_changed',designId:'D1',observedId:'D1',valueM:0.3,at:[3.6,3.6]}]);
});
test('missing, added and walls nobody saw: missing only inside the coverage',()=>{
 const base=readinessVenue(),L=base.levels[0]!;
 const gone=moved(base,{level:{walls:[L.walls[0]!],openings:[],obstacles:L.obstacles}});
 expect(diffRevisions(base,gone).map(d=>[d.kind,d.designId])).toEqual([['opening_missing','D1'],['wall_missing','W-mid-n']]);
 const more=moved(base,{level:{walls:[...L.walls,{...L.walls[0]!,id:'W-new',polygon:rectP(6,6.5,2,0.2)}]}});
 expect(diffRevisions(base,more)).toEqual([{kind:'wall_added',designId:null,observedId:'W-new',valueM:null,at:[7,6.6]}]);
 expect(diffRevisions(base,moved(base,{regions:[{outer:rectP(0,0,3.4,7),holes:[]}],level:{walls:[L.walls[0]!],openings:[],obstacles:L.obstacles}}))).toEqual([]);
});
const item=(openingId:string|null,at:[number,number]):SurveyItem=>({at,openingId,elements:[],measure:'m',decisive:true,thresholdsM:[],reason:'weak_basis_near_threshold'});
test('SC-05 a scan moves a survey item from nothing to scan only; only a measurement makes it measured',()=>{
 // the plan built the observed revision from readinessVenue({basis:'nominal'}): asObserved keeps a nominal door nominal, so the scan-only line would say nominal;
 // a scan-born door carries the scan basis (derived here), which is what the plan expects
 const base=readinessVenue(),observed=moved(base,{regions:[{outer:rectP(0,0,10,7),holes:[rectP(7.4,2.3,2,2.4)]}]});
 const prev=[item('D1',[3.6,3.6]),item(null,[8,2.75]),item(null,[2,2])];
 const none=draftInputs({answers:null}).survey,answered=draftInputs().survey;                                               // default: c02 answers opening:D1
 expect(surveyStates(prev,none,null).map(l=>l.state)).toEqual(['none','none','none']);
 expect(surveyStates(prev,none,observed).map(l=>[l.key,l.state,l.basis])).toEqual([['opening:D1','scan_only','derived'],['at:8,2.75','none',null],['at:2,2','scan_only','derived']]);
 expect(surveyStates(prev,answered,observed)[0]).toMatchObject({key:'opening:D1',state:'measured',distanceId:'c02',basis:'measured'});
});
test('SCN10 the report reads back, and a changed measurement is found whether or not the set was resealed',()=>{
 const i=draftInputs(),d=buildDraft(i),f=finalizeObserved({draft:d,traced:traceLike(d,i.base),base:i.base,survey:i.survey,slice:i.slice});
 const marks=marksFor(i.survey),fit=fitScale(i.survey,marks,i.manifest.declared);
 const report=buildCaptureReport({manifest:i.manifest,survey:i.survey,marks,preview:null,final:i.slice,fit,frame:i.frame,base:i.base,observed:reband(f.venue,fit),previous:{digest:'9'.repeat(64),survey:[item('D1',[3.6,3.6])]},issues:[],lockDigest:i.lockDigest});
 expect(validateCaptureReport(report)).toEqual([]);expect(report.accepted).toBe(false);expect(report.synthetic).toBe(false);expect(report.notRechecked).toEqual(['slice','coverage']);
 expect(report.check!.lines).toHaveLength(4);expect(report.survey!.lines[0]!.state).toBe('measured');expect(report.limits).toEqual([...CAPTURE_REPORT_LIMITS]);
 expect(report.coverage!.observedPct).toBe(90.1);
 const files=Object.fromEntries(i.manifest.files.map(x=>[x.path,{sha256:x.sha256,bytes:x.bytes}])),ok={report,manifest:i.manifest,survey:i.survey,marks,observed:report.identity.revision?reband(f.venue,fit):null,files};
 expect(verifyCaptureReport(ok)).toEqual([]);
 const edited={...i.survey,distances:i.survey.distances.map(x=>x.id==='c01'?{...x,valueM:x.valueM+0.05}:x)};
 expect(verifyCaptureReport({...ok,survey:edited})).toContain('SURVEY_INVALID');                                           // edited without resealing
 const {digest:_,...body}=edited;void _;
 expect(verifyCaptureReport({...ok,survey:sealCapture<SurveySetV1>(body)})).toEqual(expect.arrayContaining(['REPORT_IDENTITY_MISMATCH:survey','REPORT_FIT_MISMATCH:line:c01']));
 const {digest:__,...rb}=report;void __;
 expect(verifyCaptureReport({...ok,report:sealCapture<CaptureReportV1>({...rb,check:{...rb.check!,errorBandM:0.001}})})).toContain('REPORT_FIT_MISMATCH:errorBandM');
 expect(verifyCaptureReport({...ok,report:{...report,accepted:true}})).toContain('REPORT_INVALID');
 expect(verifyCaptureReport({...ok,observed:reband(f.venue,{...fit,errorBandM:0.04})})).toEqual(expect.arrayContaining(['REPORT_IDENTITY_MISMATCH:revision','REPORT_REVISION_MISMATCH:errorBandM']));
});
test('SC-21 too few check distances: a report, no fit, no revision',()=>{
 const i=draftInputs(),r=buildCaptureReport({manifest:i.manifest,survey:i.survey,marks:null,preview:null,final:null,fit:null,frame:null,base:i.base,observed:null,previous:null,issues:[{code:'SURVEY_TOO_FEW',severity:'blocking',subject:'check',detail:'2 of 3'}],lockDigest:i.lockDigest});
 expect([r.scale,r.check,r.identity.revision,r.differences]).toEqual([null,null,null,null]);expect(r.issues[0]!.code).toBe('SURVEY_TOO_FEW');expect(validateCaptureReport(r)).toEqual([]);
});
test('a synthetic capture and an operator-declared coverage say so in the limits',()=>{
 const p=draftInputs({form:'parametric',generator:'mekoniq-venue-synth@1 seed=7'}),d=buildDraft(p),t=structuredClone(traceLike(d,p.base));t.coverage!.regions=[{outer:rectP(0,0,10,7),holes:[]}];
 const f=finalizeObserved({draft:d,traced:sealVenue(t),base:p.base,survey:p.survey,slice:null}),marks=marksFor(p.survey,{manifest:p.manifest}),fit=fitScale(p.survey,marks,p.manifest.declared);
 const r=buildCaptureReport({manifest:p.manifest,survey:p.survey,marks,preview:null,final:null,fit,frame:p.frame,base:p.base,observed:reband(f.venue,fit),previous:null,issues:[],lockDigest:p.lockDigest});
 expect([r.synthetic,r.generator]).toEqual([true,'mekoniq-venue-synth@1 seed=7']);expect(r.limits.slice(-2)).toEqual(['LIMIT_SYNTHETIC','LIMIT_COVERAGE_DECLARED']);
 expect(r.coverage).toMatchObject({declaredBy:'operator',observedPct:100,sliceBandM:null,thresholds:null});expect(validateCaptureReport(r)).toEqual([]);
});
test('review-4053fd85 P24: verify recomputes the digest of the marks and the revision and needs every document the report names',()=>{
 const i=draftInputs(),d=buildDraft(i),f=finalizeObserved({draft:d,traced:traceLike(d,i.base),base:i.base,survey:i.survey,slice:i.slice});
 const marks=marksFor(i.survey),fit=fitScale(i.survey,marks,i.manifest.declared),observed=reband(f.venue,fit);
 const report=buildCaptureReport({manifest:i.manifest,survey:i.survey,marks,preview:null,final:i.slice,fit,frame:i.frame,base:i.base,observed,previous:null,issues:[],lockDigest:i.lockDigest});
 const files=Object.fromEntries(i.manifest.files.map(x=>[x.path,{sha256:x.sha256,bytes:x.bytes}])),ok={report,manifest:i.manifest,survey:i.survey,marks,observed,files};
 expect(report.identity.revision).not.toBeNull();expect(report.notRechecked).toEqual(['slice','coverage']);
 expect(verifyCaptureReport(ok)).toEqual([]);
 const forgedMarks={...marks,anchors:marks.anchors.map((a,k)=>k?a:{...a,scan:[a.scan[0]+1,a.scan[1]] as [number,number]})};          // content edited, old digest kept
 expect(verifyCaptureReport({...ok,marks:forgedMarks})).toContain('MARKS_INVALID');
 const fv=structuredClone(observed);fv.levels[0]!.walls[1]!.polygon=rectP(3.9,4.2,0.2,2.8);                                       // content edited, old digest kept
 expect(verifyCaptureReport({...ok,observed:fv})).toContain('REVISION_INVALID');
 expect(verifyCaptureReport({...ok,marks:null})).toContain('REPORT_INPUT_MISSING:marks');
 expect(verifyCaptureReport({...ok,observed:null})).toContain('REPORT_INPUT_MISSING:revision');
});
