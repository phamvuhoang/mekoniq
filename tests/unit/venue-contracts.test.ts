// R6-01 / VEN01: schema and admission of VenueSpatialModelV1, digest and revision rules (plan P-02, P-03).
import {readFileSync} from 'node:fs';
import {describe,expect,test} from 'vitest';
import {validateEngineeringProject} from '../../packages/lab-runtime/src/engineering/contracts';
import {admitVenue,reviseVenue,sealVenue,type VenueSpatialModelV1} from '../../packages/lab-runtime/src/venue/contracts';
import {asObserved,door,obstacle,readinessVenue,rectP,station,twoRoomVenue,venue,venueCompileInput,wall} from '../support/venue';

const codes=(v:unknown)=>{const r=admitVenue(v);return r.issues.filter(i=>i.severity==='blocking').map(i=>i.code);};
const reseal=(v:VenueSpatialModelV1,edit:(v:VenueSpatialModelV1)=>void)=>{const c=structuredClone(v);edit(c);return sealVenue(c);};

describe('VEN01 admission',()=>{
 test('the two-room fixture is admitted without any issue',()=>{
  const r=admitVenue(twoRoomVenue());
  expect(r.ok).toBe(true);
  expect(r.issues).toEqual([]);
 });
 test('a tampered document fails its digest',()=>{
  const v=twoRoomVenue();(v.levels[0]!.walls[0]!.polygon[0] as number[])[0]=0.5;
  expect(codes(v)).toEqual(['VENUE_DIGEST_MISMATCH']);
 });
 test('schema violations are refused before any semantic rule',()=>{
  const v=structuredClone(twoRoomVenue()) as unknown as Record<string,unknown>;v.levels=[];
  expect(codes(v)).toContain('VENUE_SCHEMA_INVALID');
  expect(codes({...twoRoomVenue(),extra:1})).toEqual(['UNKNOWN_FIELD']);
 });
 test.each<[string,(v:VenueSpatialModelV1)=>void,string]>([
  ['frame not at origin',v=>{v.levels[0]!.outline=rectP(1,0,8,6);},'VENUE_FRAME_NOT_ORIGIN'],
  ['self-intersecting wall',v=>{v.levels[0]!.walls.push(wall('bow',[[4,4],[5,5],[5,4],[4,5]]));},'VENUE_GEOMETRY_INVALID'],
  ['zero-area obstacle',v=>{v.levels[0]!.obstacles.push(obstacle('flat',[[4,4],[5,4],[6,4]]));},'VENUE_GEOMETRY_INVALID'],
  ['duplicate id',v=>{v.levels[0]!.obstacles.push(obstacle('T1-top',rectP(6.5,2,0.4,0.4)));},'VENUE_ID_DUPLICATE'],
  ['unknown source',v=>{v.levels[0]!.walls[0]!.sourceRef.sourceId='ifc-9';},'VENUE_SOURCE_UNKNOWN'],
  ['inverted height band',v=>{v.levels[0]!.walls[0]!.heightBandM=[2,1];},'VENUE_HEIGHT_BAND_INVALID'],
  ['clear width wider than the opening',v=>{v.levels[0]!.openings[0]!.clearWidthM.value=1.2;},'VENUE_OPENING_INVALID'],
  ['door joins an unknown space',v=>{v.levels[0]!.openings[0]!.connects=['kitchen','bar'];},'VENUE_OPENING_UNCONNECTED'],
  ['station outside the outline',v=>{v.levels[0]!.stations.push(station('t-09','table',[9,1],[8.5,1]));},'VENUE_STATION_OUTSIDE'],
  ['handoff inside a table',v=>{v.levels[0]!.stations[2]!.handoff!.position=[5.5,1];},'VENUE_STATION_IN_OBSTACLE'],
  ['no space',v=>{v.levels[0]!.spaces=[];v.levels[0]!.openings[0]!.connects=null;},'VENUE_SPACES_MISSING'],
  ['as_observed without basedOn',v=>{v.kind='as_observed';},'VENUE_BASED_ON_REQUIRED'],
  ['importer issue',v=>{v.issues.push({code:'IFC_UNITS_UNKNOWN',severity:'blocking',elementId:null,detail:'no length unit'});},'IFC_UNITS_UNKNOWN'],
 ])('%s stops with a reason',(_,edit,code)=>{expect(codes(reseal(twoRoomVenue(),edit))).toContain(code);});
 test('warnings never block: a door without spaces and a table without handoff',()=>{
  const v=reseal(twoRoomVenue(),v=>{v.levels[0]!.openings[0]!.connects=null;v.levels[0]!.stations[3]!.handoff=null;});
  const r=admitVenue(v);
  expect(r.ok).toBe(true);
  expect(r.issues.map(i=>[i.code,i.severity])).toEqual([['VENUE_OPENING_UNCONNECTED','warning'],['VENUE_STATION_HANDOFF_MISSING','warning']]);
 });
 test('the digest is the canonical hash without the digest field and does not depend on key order',()=>{
  const v=twoRoomVenue(),{digest,...rest}=v,shuffled=Object.fromEntries(Object.entries(rest).reverse());
  expect(sealVenue(shuffled as never).digest).toBe(digest);
 });
 test('an engineering project carries a venue; without it the project schema is unchanged',()=>{
  const {project}=venueCompileInput(twoRoomVenue());
  expect(validateEngineeringProject(project).ok).toBe(true);
  expect(validateEngineeringProject({...project,venue:{...project.venue,levels:[]}}).ok).toBe(false);
 });
});

describe('VEN01 revisions (R6-D02)',()=>{
 const draft=(v:VenueSpatialModelV1)=>{const {digest:_d,revision:_r,...rest}=v;void _d;void _r;return rest;};
 test('re-importing the design creates a new revision and never replaces the survey',()=>{
  const d1=reviseVenue([],draft(twoRoomVenue()));
  const o2=reviseVenue([d1],{...draft(twoRoomVenue({clear:0.82,basis:'measured'})),kind:'as_observed',basedOn:{id:d1.id,revision:d1.revision,digest:d1.digest}});
  const history=[d1,o2],snapshot=structuredClone(history);
  const d3=reviseVenue(history,draft(twoRoomVenue({clear:0.95})));
  expect([d1.revision,o2.revision,d3.revision]).toEqual([1,2,3]);
  expect(d3.kind).toBe('as_designed');
  expect(history).toEqual(snapshot);
  expect(o2.basedOn).toEqual({id:d1.id,revision:1,digest:d1.digest});
  for(const v of [d1,o2,d3])expect(admitVenue(v).ok).toBe(true);
 });
 test('a survey must name an existing design revision with its digest',()=>{
  const d1=reviseVenue([],draft(twoRoomVenue()));
  expect(()=>reviseVenue([d1],{...draft(d1),kind:'as_observed',basedOn:null})).toThrow('VENUE_BASED_ON_REQUIRED');
  expect(()=>reviseVenue([d1],{...draft(d1),kind:'as_observed',basedOn:{id:d1.id,revision:1,digest:'0'.repeat(64)}})).toThrow('VENUE_BASED_ON_UNKNOWN');
 });
 test('door and wall builders are exercised by the fixture',()=>{expect(door('D9',[0,0],[1,0],0.8).clearWidthM.basis).toBe('measured');expect(venue({outline:rectP(0,0,2,2)}).levels[0]!.stations).toEqual([]);});
});

describe('S-SCAN Task 10: a revision born from a scan (D1-D3)',()=>{
 test('SCN07 the committed R6 sample is admitted with the digest it already has, and has neither new field',()=>{
  const v=JSON.parse(readFileSync(new URL('../../apps/lab/public/samples/venue-report/venue.json',import.meta.url),'utf8')) as VenueSpatialModelV1;
  const {digest,...rest}=v;expect(sealVenue(rest).digest).toBe(digest);expect(admitVenue(v).ok).toBe(true);expect('coverage' in v||'capture' in v).toBe(false);
 });
 test('a scan-born as_observed revision with capture and coverage is admitted',()=>{expect(codes(asObserved(readinessVenue()))).toEqual([]);});
 test('capture and coverage come together, with a scan source, on an as_observed revision only',()=>{
  const o=asObserved(readinessVenue());
  expect(codes(reseal(o,d=>{delete d.coverage;}))).toEqual(['VENUE_CAPTURE_REQUIRED']);
  expect(codes(reseal(o,d=>{delete d.capture;}))).toEqual(['VENUE_CAPTURE_REQUIRED']);
  expect(codes(reseal(o,d=>{d.sources=d.sources.filter(s=>s.kind!=='capture');}))).toContain('VENUE_CAPTURE_REQUIRED');
  expect(codes(reseal(readinessVenue(),d=>{d.coverage=o.coverage;d.capture=o.capture;}))).toEqual(['VENUE_CAPTURE_REQUIRED']);
 });
 test('coverage rings are checked like every other polygon',()=>{
  expect(codes(asObserved(readinessVenue(),{regions:[{outer:[[0,0],[10,7],[10,0],[0,7]],holes:[]}]}))).toEqual(['VENUE_COVERAGE_INVALID']);  // bow tie
  expect(codes(asObserved(readinessVenue(),{regions:[{outer:rectP(0,0,5,7),holes:[rectP(6,1,1,1)]}]}))).toEqual(['VENUE_COVERAGE_INVALID']);  // hole outside its region
  expect(codes(asObserved(readinessVenue(),{regions:[]}))).toEqual([]);                                                                  // nothing observed is still valid
 });
 test('RF5 SC-34 nothing born from a scan is measured unless a survey line says so',()=>{
  const o=asObserved(readinessVenue());
  expect(codes(reseal(o,d=>{d.levels[0]!.openings[0]!.clearWidthM.basis='measured';}))).toEqual(['VENUE_MEASURED_WITHOUT_SURVEY']);
  expect(codes(reseal(o,d=>{const op=d.levels[0]!.openings[0]!;op.clearWidthM={value:0.905,basis:'measured'};op.sourceRef={sourceId:'survey-1',elementId:'c02',elementClass:'survey_distance',name:'cửa chính'};}))).toEqual([]);
  expect(codes(reseal(o,d=>{const op=d.levels[0]!.openings[0]!;op.clearWidthM.basis='measured';op.sourceRef={sourceId:'capture-1',elementId:'c02',elementClass:'door',name:null};}))).toEqual(['VENUE_MEASURED_WITHOUT_SURVEY']);
 });
 test('RF5 a scan above the band cannot carry a derived opening',()=>{
  const o=asObserved(readinessVenue(),{errorBandM:0.2,basis:'assumed'});expect(codes(o)).toEqual([]);
  expect(codes(reseal(o,d=>{d.levels[0]!.openings[0]!.clearWidthM.basis='derived';}))).toEqual(['VENUE_BASIS_ABOVE_SCAN']);
 });
});

describe('S-SCAN Task 10: RoomPlan compatibility (plan 04 decision of 2026-12-06)',()=>{
 const strip=(v:VenueSpatialModelV1)=>{const {digest:_,...r}=structuredClone(v);void _;return r;};
 const rp={id:'roomplan-1',kind:'roomplan' as const,fileSha256:'a'.repeat(64),bytes:1234,schema:null,sourceUnit:'m',importer:null};
 /** The three schema-valid v1 documents with a roomplan source admitted by R6 at d0a96022 (evidence-archive/s-scan-phase-c/compat): digest, ok and issues must not change. */
 const legacy=():[string,VenueSpatialModelV1,string][]=>{const d1=readinessVenue();return [
  ['designed-roomplan-extra-source',sealVenue({...strip(d1),sources:[...d1.sources,rp]}),'8a78dc22ca930ed6ec97e3f06fe9e969feeb5918b9cb94a3bcd167d3ec84c2b5'],
  ['designed-roomplan-only-source',sealVenue({...strip(d1),sources:[{...rp,id:'manual-1'}]}),'3736277addcff3a9f318f8f4ab785344483127c99e86c79bee658ab4a899dc7d'],
  ['observed-roomplan-measured-door',sealVenue({...strip(d1),revision:2,kind:'as_observed',basedOn:{id:d1.id,revision:1,digest:d1.digest},sources:[...d1.sources,rp]}),'a4042b296cbde5bc6b271f7fc86f332f1cc542a8fec80cb996024695587af7f4'],
 ];};
 test.each(legacy())('R6 document %s keeps its digest and is admitted without any issue',(_,v,digest)=>{
  expect(v.digest).toBe(digest);const r=admitVenue(JSON.parse(JSON.stringify(v)));expect(r.ok).toBe(true);expect(r.issues).toEqual([]);
 });
 /** asObserved with its capture source relabelled roomplan: a parametric RoomPlan revision made by S-SCAN. */
 const roomplan=(o:Parameters<typeof asObserved>[1]={})=>reseal(asObserved(readinessVenue(),o),d=>{d.sources[0]={...d.sources[0]!,id:'roomplan-1',kind:'roomplan'};});
 test('a RoomPlan revision that declares capture and coverage gets every T10 rule',()=>{
  const o=roomplan();
  expect(codes(o)).toEqual([]);
  expect(codes(reseal(o,d=>{delete d.coverage;}))).toEqual(['VENUE_CAPTURE_REQUIRED']);
  expect(codes(reseal(o,d=>{delete d.capture;}))).toEqual(['VENUE_CAPTURE_REQUIRED']);
  expect(codes(reseal(o,d=>{d.kind='as_designed';}))).toEqual(['VENUE_CAPTURE_REQUIRED']);
  expect(codes(roomplan({regions:[{outer:rectP(0,0,5,7),holes:[rectP(6,1,1,1)]}]}))).toEqual(['VENUE_COVERAGE_INVALID']);
  expect(codes(reseal(o,d=>{d.levels[0]!.openings[0]!.clearWidthM.basis='measured';}))).toEqual(['VENUE_MEASURED_WITHOUT_SURVEY']);
  expect(codes(reseal(roomplan({errorBandM:0.2,basis:'assumed'}),d=>{d.levels[0]!.openings[0]!.clearWidthM.basis='derived';}))).toEqual(['VENUE_BASIS_ABOVE_SCAN']);
 });
 test('a roomplan source next to a capture source does not switch the capture rules off',()=>{
  const o=reseal(asObserved(readinessVenue()),d=>{d.sources.push(rp);});
  expect(codes(o)).toEqual([]);
  expect(codes(reseal(o,d=>{delete d.coverage;delete d.capture;}))).toEqual(['VENUE_CAPTURE_REQUIRED']);                                  // R6 path is for roomplan alone
  expect(codes(reseal(o,d=>{d.levels[0]!.openings[0]!.clearWidthM.basis='measured';}))).toEqual(['VENUE_MEASURED_WITHOUT_SURVEY']);
 });
 test('capture or coverage without a capture or roomplan source is refused',()=>{
  const o=asObserved(readinessVenue());
  expect(codes(reseal(o,d=>{d.sources=d.sources.filter(s=>s.kind!=='capture');}))).toEqual(['VENUE_CAPTURE_REQUIRED']);
  expect(codes(reseal(o,d=>{d.sources=d.sources.filter(s=>s.kind!=='capture');delete d.capture;}))).toEqual(['VENUE_CAPTURE_REQUIRED']);
 });
});
