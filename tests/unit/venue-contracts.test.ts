// R6-01 / VEN01: schema and admission of VenueSpatialModelV1, digest and revision rules (plan P-02, P-03).
import {describe,expect,test} from 'vitest';
import {validateEngineeringProject} from '../../packages/lab-runtime/src/engineering/contracts';
import {admitVenue,reviseVenue,sealVenue,type VenueSpatialModelV1} from '../../packages/lab-runtime/src/venue/contracts';
import {door,obstacle,rectP,station,twoRoomVenue,venue,venueCompileInput,wall} from '../support/venue';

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
