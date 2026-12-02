// R6-02 / VEN03: complexity limits and malformed venues stop with a named reason; nothing is merged or repaired silently (R6-D05, R6-D08).
import {describe,expect,test} from 'vitest';
import {admitVenue,sealVenue,type VenueSpatialModelV1} from '../../packages/lab-runtime/src/venue/contracts';
import {MAX_SCENE_OBSTACLES,MAX_WORLD_OBSTACLES,projectVenueWorld,venueSceneParts} from '../../packages/lab-runtime/src/venue/projection';
import {obstacle,rectP,twoRoomVenue,venue} from '../support/venue';

const edit=(v:VenueSpatialModelV1,f:(v:VenueSpatialModelV1)=>void)=>{const c=structuredClone(v);f(c);return sealVenue(c);};
const chairs=(n:number,band:[number,number]=[0,0.9])=>Array.from({length:n},(_,i)=>obstacle(`c${String(i).padStart(3,'0')}`,rectP(3.4+(i%40)*0.1,0.1+Math.floor(i/40)*0.11,0.05,0.05),'chair',band));

describe('VEN03 limits',()=>{
 test('more than 500 scene polygons is VENUE_TOO_COMPLEX, never merged',()=>{
  const ok=twoRoomVenue({extra:{obstacles:chairs(MAX_SCENE_OBSTACLES-8)}});           // 492 chairs + 2 walls + 2 jambs + 4 outline strips = 500
  expect(venueSceneParts(ok,[0,1.2]).issues).toEqual([]);
  expect(venueSceneParts(ok,[0,1.2]).parts).toHaveLength(MAX_SCENE_OBSTACLES);
  const over=twoRoomVenue({extra:{obstacles:chairs(MAX_SCENE_OBSTACLES-7)}});
  const r=venueSceneParts(over,[0,1.2]);
  expect(r.issues.map(i=>i.code)).toEqual(['VENUE_TOO_COMPLEX']);
  expect(r.issues[0]!.detail).toContain('501 scene polygons');
 });
 test('elements outside the robot band do not count towards the scene limit',()=>{
  const high=twoRoomVenue({extra:{obstacles:chairs(MAX_SCENE_OBSTACLES,[1.8,2.2])}});
  expect(venueSceneParts(high,[0,1.2]).issues).toEqual([]);
 });
 test('more than 200 world rectangles is VENUE_TOO_COMPLEX for the legacy world',()=>{
  expect(projectVenueWorld(twoRoomVenue({extra:{obstacles:chairs(MAX_WORLD_OBSTACLES-2)}})).issues).toEqual([]);
  expect(projectVenueWorld(twoRoomVenue({extra:{obstacles:chairs(MAX_WORLD_OBSTACLES-1)}})).issues.map(i=>i.code)).toEqual(['VENUE_TOO_COMPLEX']);
 });
 test('one storey only; verticals are always not_modelled (R6-D05)',()=>{
  const two=edit(twoRoomVenue(),v=>{v.levels.push({...structuredClone(v.levels[0]!),id:'L1',elevationM:3});});
  expect(admitVenue(two).ok).toBe(false);
  const stair=edit(twoRoomVenue(),v=>{v.verticals.push({id:'S1',kind:'stair',status:'not_modelled'});});
  expect(admitVenue(stair).ok).toBe(true);
  const modelled=structuredClone(stair) as unknown as {verticals:{status:string}[]};modelled.verticals[0]!.status='modelled';
  expect(admitVenue(modelled).issues.map(i=>i.code)).toContain('VENUE_SCHEMA_INVALID');
 });
 test('a polygon above 256 vertices and a unit other than metres are refused by the schema',()=>{
  const ring=Array.from({length:257},(_,i)=>[4+0.2*Math.cos(i*2*Math.PI/257),3+0.2*Math.sin(i*2*Math.PI/257)] as [number,number]);
  const big=structuredClone(twoRoomVenue()) as VenueSpatialModelV1;big.levels[0]!.obstacles.push(obstacle('round',ring));
  expect(admitVenue(sealVenue(big)).issues.map(i=>i.code)).toContain('VENUE_SCHEMA_INVALID');
  const mm=structuredClone(twoRoomVenue()) as unknown as {frame:{unit:string}};mm.frame.unit='mm';
  expect(admitVenue(mm).issues.map(i=>i.code)).toContain('VENUE_SCHEMA_INVALID');
 });
 test('an empty venue (no space, nothing drawn) is not free space',()=>{
  const r=admitVenue(venue({outline:rectP(0,0,4,4),spaces:[]}));
  expect(r.ok).toBe(false);
  expect(r.issues.map(i=>i.code)).toEqual(['VENUE_SPACES_MISSING']);
 });
});
