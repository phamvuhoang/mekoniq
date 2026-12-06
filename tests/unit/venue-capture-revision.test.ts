// S-SCAN Task 12 (plan 04, P3/P4/P16/P18/P19, SCN05/SCN09, RF1/RF5): the draft is an as_observed revision of the design with nothing traced yet; the final stage takes
// only the traced elements, raises an opening to measured only through one survey line, and blocks occupied cells nobody traced.
import {describe,expect,test} from 'vitest';
import {buildDraft,finalizeObserved,sourceKindOf} from '../../packages/lab-runtime/src/venue/capture/revision';
import {toVenue} from '../../packages/lab-runtime/src/venue/capture/fit';
import {admitVenue,sealVenue,type VenueSpatialModelV1} from '../../packages/lab-runtime/src/venue/contracts';
import {sealCapture,type CaptureSliceV1} from '../../packages/lab-runtime/src/venue/capture/contracts';
import {draftInputs,manifest,survey,traceLike} from '../support/venue-capture';
import {rectP} from '../support/venue';

const blockingOf=(v:VenueSpatialModelV1)=>admitVenue(v).issues.filter(i=>i.severity==='blocking').map(i=>i.code);
const warningsOf=(v:VenueSpatialModelV1)=>v.issues.filter(i=>i.severity==='warning').map(i=>i.code).sort();
const ROOMPLAN={name:'RoomPlan',version:'1',licence:'Apple',weightsLicence:'n/a'};

test('SCN09 the draft is an as_observed revision of the design with its sources, capture facts and coverage, and nothing traced yet',()=>{
 const i=draftInputs(),d=buildDraft(i);
 expect([d.kind,d.revision,d.basedOn]).toEqual(['as_observed',i.base.revision+1,{id:i.base.id,revision:i.base.revision,digest:i.base.digest}]);
 expect(d.sources.map(s=>[s.id,s.kind])).toEqual([['capture-1','capture'],['survey-1','survey'],...i.base.sources.map(s=>[s.id,s.kind])]);
 expect(d.sources[0]!.importer).toEqual({name:'mekoniq-venue-capture',version:'1',lockDigest:i.lockDigest});expect(d.sources[0]!.fileSha256).toBe(i.manifest.digest);
 expect(d.capture).toEqual({capturedOn:'2026-12-10',errorBandM:0.012,basis:'derived',sliceBandM:[0.03,1.205],generator:null});
 expect(d.coverage).toEqual({declaredBy:'scan_slice',cellM:0.05,regions:i.slice!.coverage!.regions});
 const l=d.levels[0]!;expect([l.walls,l.openings,l.obstacles]).toEqual([[],[],[]]);expect(l.stations).toEqual(i.base.levels[0]!.stations);
 const {digest,...rest}=d;expect(sealVenue(rest).digest).toBe(digest);
 expect(blockingOf(d)).toEqual(['CAPTURE_DRAFT_UNTRACED']);                      // an untraced draft never reaches the clearance check
});
test('the source kind, the licence warning and the generator mark travel into the revision',()=>{
 expect(sourceKindOf(manifest({form:'parametric',tool:{name:'roomplan',version:'1',licence:'Apple',weightsLicence:'n/a'}}))).toBe('roomplan');
 expect(sourceKindOf(manifest({tool:{name:'RoomPlan',version:'1',licence:'Apple',weightsLicence:'n/a'}}))).toBe('capture');   // a point cloud is not RoomPlan's parametric data
 const i=draftInputs({generator:'mekoniq-venue-synth@1 seed=7',basis:'assumed'});
 const d=buildDraft({...i,issues:[{code:'CAPTURE_LICENCE_NONCOMMERCIAL',severity:'warning',subject:'licence',detail:'CC BY-NC 4.0'}]});
 expect(d.capture!.generator).toBe('mekoniq-venue-synth@1 seed=7');expect(d.capture!.basis).toBe('assumed');
 expect(warningsOf(d)).toEqual(['CAPTURE_LICENCE_NONCOMMERCIAL','CAPTURE_SYNTHETIC','SCAN_ERROR_ABOVE_BAND']);
});
test('a parametric capture is converted with the scan basis, and its coverage starts empty until a person declares it',()=>{
 const d=buildDraft(draftInputs({form:'parametric'})),l=d.levels[0]!;
 expect(l.walls[0]!.polygon).toEqual([[2.37,2.31075],[7.11,2.31075],[7.11,2.42925],[2.37,2.42925]]);          // a (1,1), b (3,1) times 2.37; 0.05 x 2.37 thick
 expect(l.openings[0]!.clearWidthM).toEqual({value:1.185,basis:'derived'});
 expect(l.obstacles.map(o=>[o.kind,o.movable])).toEqual([['chair',true],['other',false]]);
 expect(l.walls[0]!.sourceRef).toEqual({sourceId:'capture-1',elementId:'w1',elementClass:'wall',name:null});
 expect(d.coverage).toEqual({declaredBy:'operator',cellM:null,regions:[]});expect(d.capture!.sliceBandM).toBeNull();
 expect(warningsOf(d)).toContain('CAPTURE_COVERAGE_OPERATOR_DECLARED');
});
test('SCN05 nothing is measured until a survey line answers it, and one line changes exactly one element',()=>{
 const i=draftInputs(),d=buildDraft(i),traced=traceLike(d,i.base);
 expect(traced.levels[0]!.openings.every(o=>o.clearWidthM.basis==='derived')).toBe(true);
 const f=finalizeObserved({draft:d,traced,base:i.base,survey:i.survey,slice:i.slice});
 const measured=f.venue.levels[0]!.openings.filter(o=>o.clearWidthM.basis==='measured');
 expect(measured).toHaveLength(1);expect(measured[0]!.clearWidthM.value).toBe(1.2);
 expect(measured[0]!.sourceRef).toEqual({sourceId:'survey-1',elementId:'c02',elementClass:'survey_distance',name:i.survey.distances.find(x=>x.id==='c02')!.label});
 expect(f.answered).toEqual([{distanceId:'c02',key:'opening:D1',elementId:measured[0]!.id}]);
 expect(blockingOf(f.venue)).toEqual([]);expect(f.untraced).toEqual({cells:0,first:null});
});
test('an answer that matches no opening, or is wider than what was traced, changes nothing and says so',()=>{
 const i=draftInputs({answers:'opening:NOPE'}),d=buildDraft(i),f=finalizeObserved({draft:d,traced:traceLike(d,i.base),base:i.base,survey:i.survey,slice:i.slice});
 expect(f.issues.map(x=>x.code)).toEqual(['SURVEY_ANSWER_UNMATCHED']);expect(f.venue.levels[0]!.openings.some(o=>o.clearWidthM.basis==='measured')).toBe(false);
 const j=draftInputs(),e=buildDraft(j),narrow=structuredClone(traceLike(e,j.base));narrow.levels[0]!.openings[0]!.segment=[[3.6,3.2],[3.6,4.0]];narrow.levels[0]!.openings[0]!.clearWidthM.value=0.8;
 expect(finalizeObserved({draft:e,traced:sealVenue(narrow),base:j.base,survey:j.survey,slice:j.slice}).issues.map(x=>x.code)).toEqual(['SURVEY_ANSWER_WIDER_THAN_TRACE']);
});
test('RF1 an occupied cell of the slice that nobody traced blocks the revision',()=>{
 const i=draftInputs(),d=buildDraft(i),traced=structuredClone(traceLike(d,i.base));traced.levels[0]!.obstacles=traced.levels[0]!.obstacles.filter(o=>o.id!=='T1');
 const f=finalizeObserved({draft:d,traced:sealVenue(traced),base:i.base,survey:i.survey,slice:i.slice});
 expect(blockingOf(f.venue)).toEqual(['SCAN_OCCUPIED_UNTRACED']);expect(f.untraced.cells).toBeGreaterThan(100);
 expect(f.untraced.first![0]).toBeGreaterThan(5.1);expect(f.untraced.first![0]).toBeLessThan(5.9);                    // table T1
});
test.each([['coverage',(v:VenueSpatialModelV1)=>{v.coverage!.regions[0]!.holes=[];}],['capture',(v:VenueSpatialModelV1)=>{v.capture!.errorBandM=0.001;}],
 ['stations',(v:VenueSpatialModelV1)=>{v.levels[0]!.stations[0]!.position=[2,2];}],['sources',(v:VenueSpatialModelV1)=>{v.sources[0]!.kind='manual';}]] as const)('RF5 a draft whose %s was edited between the two stages is refused by name',(field,edit)=>{
 const i=draftInputs(),d=buildDraft(i),t=structuredClone(traceLike(d,i.base));edit(t);
 expect(()=>finalizeObserved({draft:d,traced:sealVenue(t),base:i.base,survey:i.survey,slice:i.slice})).toThrow(`CAPTURE_DRAFT_TAMPERED:${field}`);
});
test('RF5 a hand-set measured opening is refused; an operator may only change the regions of a declared coverage',()=>{
 const i=draftInputs(),d=buildDraft(i),t=structuredClone(traceLike(d,i.base));t.levels[0]!.openings[0]!.clearWidthM.basis='measured';
 expect(()=>finalizeObserved({draft:d,traced:sealVenue(t),base:i.base,survey:i.survey,slice:i.slice})).toThrow(/^CAPTURE_TRACED_BASIS:/);
 const p=draftInputs({form:'parametric'}),pd=buildDraft(p),pt=structuredClone(pd);pt.coverage!.regions=[{outer:rectP(0,0,10,7),holes:[]}];
 expect(finalizeObserved({draft:pd,traced:sealVenue(pt),base:p.base,survey:p.survey,slice:null}).venue.coverage!.regions).toHaveLength(1);
 pt.coverage!.declaredBy='scan_slice';expect(()=>finalizeObserved({draft:pd,traced:sealVenue(pt),base:p.base,survey:p.survey,slice:null})).toThrow('CAPTURE_DRAFT_TAMPERED:coverage');
});

describe('Task 12 order of 2026-12-06: both input forms, RoomPlan, the source digests, the frame and the answer rules',()=>{
 test('a draft and its final revision are admitted as the plan says, for a point cloud and for parametric data',()=>{
  for(const form of ['point_cloud','parametric'] as const){
   const i=draftInputs({form}),d=buildDraft(i);expect(blockingOf(d)).toEqual(['CAPTURE_DRAFT_UNTRACED']);
   const f=finalizeObserved({draft:d,traced:traceLike(d,i.base),base:i.base,survey:i.survey,slice:i.slice});
   expect(admitVenue(f.venue).ok).toBe(true);expect(f.venue.issues.map(x=>x.code)).not.toContain('CAPTURE_DRAFT_UNTRACED');
   expect([f.venue.kind,f.venue.revision,f.venue.basedOn]).toEqual([d.kind,d.revision,d.basedOn]);
  }
 });
 test('RoomPlan parametric data (any letter case) keeps a roomplan source with capture and coverage in the draft and in the final revision',()=>{
  for(const name of ['RoomPlan','roomplan','ROOMPLAN']){
   const i=draftInputs({form:'parametric',tool:{...ROOMPLAN,name}}),d=buildDraft(i);
   expect(d.sources.map(s=>[s.id,s.kind])).toEqual([['capture-1','roomplan'],['survey-1','survey'],['manual-1','manual']]);
   expect([!!d.capture,!!d.coverage]).toEqual([true,true]);expect(blockingOf(d)).toEqual(['CAPTURE_DRAFT_UNTRACED']);
   const t=structuredClone(traceLike(d,i.base));t.coverage!.regions=[{outer:rectP(0,0,10,7),holes:[]}];
   const f=finalizeObserved({draft:d,traced:sealVenue(t),base:i.base,survey:i.survey,slice:null});
   expect(f.venue.sources[0]!.kind).toBe('roomplan');expect([!!f.venue.capture,!!f.venue.coverage]).toEqual([true,true]);
   expect(admitVenue(f.venue).ok).toBe(true);expect(f.answered[0]!.elementId).toBe('D1');
   for(const v of [d,f.venue]){const {capture:_c,...noCapture}=structuredClone(v);void _c;expect(blockingOf(sealVenue(noCapture))).toContain('VENUE_CAPTURE_REQUIRED');}   // the scan rules still hold
  }
  expect(buildDraft(draftInputs({tool:ROOMPLAN})).sources[0]!.kind).toBe('capture');
 });
 test('the sources carry the digests and sizes of the manifest and the survey set',()=>{
  const i=draftInputs(),[c,s]=buildDraft(i).sources;
  expect(c).toEqual({id:'capture-1',kind:'capture',fileSha256:i.manifest.digest,bytes:1200,schema:'venue-capture-manifest-v1 point_cloud',sourceUnit:'unitless',importer:{name:'mekoniq-venue-capture',version:'1',lockDigest:i.lockDigest}});
  expect(s).toEqual({id:'survey-1',kind:'survey',fileSha256:i.survey.digest,bytes:i.surveyBytes,schema:'survey-measurement-set-v1',sourceUnit:'m',importer:null});
 });
 test('frame.fromSource takes a scan point through the floor frame and the registration into the venue, and the parametric walls follow toVenue',()=>{
  const i=draftInputs(),frame={...i.frame,rotationRad:Math.PI/2,translationM:[1,2] as [number,number]},d=buildDraft({...i,frame});
  expect(d.frame.originNote).toBe(`scan ${i.manifest.id} registered to ${i.base.id} rev ${i.base.revision} by ${i.frame.anchors.length} anchors`);
  const M=d.frame.fromSource!,apply=(p:number[])=>[0,1,2,3].map(r=>M[4*r]!*p[0]!+M[4*r+1]!*p[1]!+M[4*r+2]!*p[2]!+M[4*r+3]!);
  // floor: point (0, 0.1, 0), up y, e1 = x, e2 = -z: the scan point (1, 0.1, -1) is (1, 1) on the floor, and 1 unit above the floor is 2.37 m up
  const [x,y,z,w]=apply([1,0.1,-1,1]),want=toVenue(frame,[1,1]);
  expect(x).toBeCloseTo(want[0],9);expect(y).toBeCloseTo(want[1],9);expect(z).toBeCloseTo(0,9);expect(w).toBe(1);
  expect(apply([1,1.1,-1,1])[2]).toBeCloseTo(2.37,9);
  const p=draftInputs({form:'parametric'}),pd=buildDraft(p),pm=pd.frame.fromSource!;
  expect([pm[0],pm[1],pm[3],pm[4],pm[5],pm[7],pm[10],pm[15]]).toEqual([2.37,0,0,0,2.37,0,2.37,1]);   // no floor frame: the registration alone
  expect(pd.levels[0]!.openings[0]!.segment).toEqual([toVenue(p.frame,[1,2]),toVenue(p.frame,[1.5,2])]);
 });
 test('the generator mark comes from the slice, the manifest or the parametric data, and none means a site',()=>{
  expect(buildDraft(draftInputs()).capture!.generator).toBeNull();expect(warningsOf(buildDraft(draftInputs()))).not.toContain('CAPTURE_SYNTHETIC');
  const i=draftInputs({generator:'synth seed=1'});
  expect(buildDraft({...i,manifest:manifest()}).capture!.generator).toBe('synth seed=1');                          // the slice keeps the mark the manifest lost
  const p=draftInputs({form:'parametric',generator:'synth seed=2'});
  expect(buildDraft({...p,manifest:manifest({form:'parametric'})}).capture!.generator).toBe('synth seed=2');
  const d=buildDraft(i),f=finalizeObserved({draft:d,traced:traceLike(d,i.base),base:i.base,survey:i.survey,slice:i.slice});
  expect(f.venue.capture!.generator).toBe('synth seed=1');expect(warningsOf(f.venue)).toContain('CAPTURE_SYNTHETIC');
 });
 test('an answer that matches two traced openings within 0.5 m changes nothing; an at: answer changes nothing either',()=>{
  const i=draftInputs(),d=buildDraft(i),t=structuredClone(traceLike(d,i.base)),d1=t.levels[0]!.openings[0]!;
  t.levels[0]!.openings=[{...d1,id:'D1a',segment:[[3.6,3],[3.6,3.6]],clearWidthM:{value:0.6,basis:'derived'}},{...d1,id:'D1b',segment:[[3.6,3.6],[3.6,4.2]],clearWidthM:{value:0.6,basis:'derived'}}];
  const f=finalizeObserved({draft:d,traced:sealVenue(t),base:i.base,survey:i.survey,slice:i.slice});
  expect(f.issues.map(x=>x.code)).toEqual(['SURVEY_ANSWER_UNMATCHED']);expect(f.answered).toEqual([{distanceId:'c02',key:'opening:D1',elementId:null}]);
  expect(f.venue.levels[0]!.openings.map(o=>o.clearWidthM.basis)).toEqual(['derived','derived']);
  const a=draftInputs({answers:'at:3.6,3.6'}),ad=buildDraft(a),af=finalizeObserved({draft:ad,traced:traceLike(ad,a.base),base:a.base,survey:a.survey,slice:a.slice});
  expect(af.answered).toEqual([{distanceId:'c02',key:'at:3.6,3.6',elementId:null}]);expect(af.venue.levels[0]!.openings.some(o=>o.clearWidthM.basis==='measured')).toBe(false);
  const n=draftInputs({answers:null}),nd=buildDraft(n),nf=finalizeObserved({draft:nd,traced:traceLike(nd,n.base),base:n.base,survey:n.survey,slice:n.slice});
  expect([nf.answered,nf.issues]).toEqual([[],[]]);
 });
 test('a traced opening derived from an assumed scan is refused, and an assumed scan never yields measured without a survey line',()=>{
  const i=draftInputs({basis:'assumed'}),d=buildDraft(i),t=structuredClone(traceLike(d,i.base));
  expect(t.levels[0]!.openings[0]!.clearWidthM.basis).toBe('assumed');
  t.levels[0]!.openings[0]!.clearWidthM.basis='derived';
  expect(()=>finalizeObserved({draft:d,traced:sealVenue(t),base:i.base,survey:i.survey,slice:i.slice})).toThrow('CAPTURE_TRACED_BASIS:D1');
  const f=finalizeObserved({draft:d,traced:traceLike(d,i.base),base:i.base,survey:i.survey,slice:i.slice});
  expect(f.venue.levels[0]!.openings.map(o=>o.clearWidthM.basis)).toEqual(['measured']);expect(admitVenue(f.venue).ok).toBe(true);
 });
 test('the final revision takes the issues of the draft, not of the traced copy',()=>{
  const i=draftInputs({basis:'assumed'}),d=buildDraft(i),t=structuredClone(traceLike(d,i.base));t.issues=[];
  const f=finalizeObserved({draft:d,traced:sealVenue(t),base:i.base,survey:i.survey,slice:i.slice});
  expect(warningsOf(f.venue)).toContain('SCAN_ERROR_ABOVE_BAND');
 });
 test('the draft refuses a base that is not as_designed, a taken source id and a tool id that does not fit',()=>{
  const i=draftInputs();
  expect(()=>buildDraft({...i,base:sealVenue({...i.base,kind:'as_observed',basedOn:null})})).toThrow('CAPTURE_BASE_REQUIRED');
  expect(()=>buildDraft({...i,base:sealVenue({...i.base,sources:[...i.base.sources,{...i.base.sources[0]!,id:'survey-1'}]})})).toThrow('CAPTURE_SOURCE_ID_TAKEN');
  const p=draftInputs({form:'parametric'});
  expect(()=>buildDraft({...p,parametric:{...p.parametric!,objects:[...p.parametric!.objects,{...p.parametric!.objects[0]!,id:'w1'}]}})).toThrow('CAPTURE_PARAMETRIC_ID:w1');
  expect(()=>buildDraft({...p,parametric:{...p.parametric!,walls:[{...p.parametric!.walls[0]!,id:'pass'}]}})).toThrow('CAPTURE_PARAMETRIC_ID:pass');   // a station of the design
  expect(()=>buildDraft({...p,parametric:{...p.parametric!,walls:[{...p.parametric!.walls[0]!,id:'bad id'}]}})).toThrow('CAPTURE_PARAMETRIC_ID:bad id');
 });
});

describe('review-13c491ad: the final stage takes the survey set and the slice the draft was built from',()=>{
 const fin=(i:ReturnType<typeof draftInputs>,o:Partial<Parameters<typeof finalizeObserved>[0]>={})=>{const d=buildDraft(i);return finalizeObserved({draft:d,traced:traceLike(d,i.base),base:i.base,survey:i.survey,slice:i.slice,...o});};
 test('other_survey: a survey set other than the sealed survey-1 is refused, also when its content changed under the old digest',()=>{
  const i=draftInputs(),other=survey(i.survey.distances.map(x=>x.id==='c02'?{...x,valueM:1.1}:x));
  expect(other.digest).not.toBe(i.survey.digest);
  expect(()=>fin(i,{survey:other})).toThrow('CAPTURE_SURVEY_MISMATCH');
  const forged={...other,digest:i.survey.digest};                                     // content changed, old digest kept
  expect(()=>fin(i,{survey:forged})).toThrow('CAPTURE_SURVEY_MISMATCH');
  expect(fin(i).venue.levels[0]!.openings[0]!.clearWidthM).toEqual({value:1.2,basis:'measured'});   // control
 });
 test('table_omitted_no_slice: a point-cloud draft needs the final slice of its own manifest, with occupied runs',()=>{
  const i=draftInputs(),d=buildDraft(i),t=structuredClone(traceLike(d,i.base));t.levels[0]!.obstacles=t.levels[0]!.obstacles.filter(o=>o.id!=='T1');
  const run=(slice:Parameters<typeof finalizeObserved>[0]['slice'])=>finalizeObserved({draft:d,traced:sealVenue(t),base:i.base,survey:i.survey,slice});
  const f=run(i.slice);expect(f.untraced).toEqual({cells:256,first:[5.125,1.125]});expect(blockingOf(f.venue)).toEqual(['SCAN_OCCUPIED_UNTRACED']);
  expect(()=>run(null)).toThrow('CAPTURE_SLICE_REQUIRED');
  const {digest:_,...s}=i.slice!;void _;
  expect(()=>run(sealCapture<CaptureSliceV1>({...s,occupiedRuns:null}))).toThrow('CAPTURE_SLICE_RUNS_MISSING');            // missing data is not an empty list
  expect(()=>run(sealCapture<CaptureSliceV1>({...s,pass:'preview'}))).toThrow(/^CAPTURE_SLICE_INVALID/);
  expect(()=>run({...i.slice!,occupiedRuns:[]})).toThrow(/^CAPTURE_SLICE_INVALID/);                                       // edited under the old digest
  expect(()=>run(sealCapture<CaptureSliceV1>({...s,manifest:{id:'room-b',digest:'c'.repeat(64)}}))).toThrow('CAPTURE_SLICE_MISMATCH:manifest');
  const holes=structuredClone(s);holes.coverage!.regions[0]!.holes=[];expect(()=>run(sealCapture<CaptureSliceV1>(holes))).toThrow('CAPTURE_SLICE_MISMATCH:coverage');
  const empty=finalizeObserved({draft:d,traced:traceLike(d,i.base),base:i.base,survey:i.survey,slice:sealCapture<CaptureSliceV1>({...s,occupiedRuns:[]})});   // an empty list is valid: nothing occupied
  expect(empty.untraced).toEqual({cells:0,first:null});expect(admitVenue(empty.venue).ok).toBe(true);
 });
 test('parametric data, RoomPlan included, may still finish without a slice',()=>{
  for(const tool of [undefined,ROOMPLAN]){const i=draftInputs({form:'parametric',...tool?{tool}:{}}),d=buildDraft(i),t=structuredClone(traceLike(d,i.base));t.coverage!.regions=[{outer:rectP(0,0,10,7),holes:[]}];
   const f=finalizeObserved({draft:d,traced:sealVenue(t),base:i.base,survey:i.survey,slice:null});expect(admitVenue(f.venue).ok).toBe(true);expect(f.untraced).toEqual({cells:0,first:null});}
 });
});
describe('review-0c2458d7: the final stage takes the design the draft was built from',()=>{
 const i=draftInputs(),d=buildDraft(i),t=traceLike(d,i.base),fin=(base:VenueSpatialModelV1)=>finalizeObserved({draft:d,traced:t,base,survey:i.survey,slice:i.slice});
 test('the same design (revision 1) keeps D1 measured',()=>{
  const f=fin(i.base);expect(f.venue.levels[0]!.openings.find(o=>o.id==='D1')!.clearWidthM).toEqual({value:1.2,basis:'measured'});
 });
 test('a later valid design (revision 2) is refused before any answer is applied',()=>{
  const {digest:_,...b}=structuredClone(i.base);void _;b.revision=i.base.revision+1;b.levels[0]!.openings[0]!.id='D2';const later=sealVenue(b);
  expect(admitVenue(later).ok).toBe(true);expect(()=>fin(later)).toThrow('CAPTURE_BASE_MISMATCH');
 });
 test('a design whose content no longer matches its digest is refused',()=>{
  const forged=structuredClone(i.base);forged.levels[0]!.openings[0]!.clearWidthM.value=1.5;                           // content edited, old digest kept
  expect(()=>fin(forged)).toThrow('CAPTURE_BASE_INVALID');
  expect(()=>fin({...i.base,kind:'as_observed'} as VenueSpatialModelV1)).toThrow(/CAPTURE_BASE_(INVALID|REQUIRED)/);
 });
});
