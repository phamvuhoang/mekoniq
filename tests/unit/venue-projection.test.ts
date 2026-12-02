// R6-02 / VEN02: deterministic projection of a venue to the project world and to the polygon navigation scene (plan P-05, P-06, P-07).
import {describe,expect,test} from 'vitest';
import {robotHeightBandM} from '../../packages/lab-runtime/src/engineering/navigation-model';
import {projectPhysicalModel} from '../../packages/lab-runtime/src/engineering/physical-model';
import {compileNavigationScene} from '../../packages/lab-runtime/src/engineering/navigation-compiler';
import {projectNavigationModel} from '../../packages/lab-runtime/src/engineering/navigation-model';
import {defaultNavigationPolicy,NAVIGATION_SCHEMA_HASH} from '../../packages/lab-runtime/src/v2/navigation2d/contracts';
import {isConvex} from '../../packages/lab-runtime/src/v2/navigation2d/geometry';
import {convexParts,signedArea} from '../../packages/lab-runtime/src/venue/geometry';
import {projectVenueWorld,venueSceneParts,venueWorldIssues} from '../../packages/lab-runtime/src/venue/projection';
import {sealVenue,type VenueSpatialModelV1} from '../../packages/lab-runtime/src/venue/contracts';
import {obstacle,rectP,twoRoomVenue,venueCompileInput,wall} from '../support/venue';

type P=[number,number];
const policy=defaultNavigationPolicy();
export function sceneOf(v:VenueSpatialModelV1,poses?:[number,number,number][]){
 const {input}=venueCompileInput(v,poses);
 const models=input.project.runtimeProject.entities.map(e=>e.id).sort().map(id=>projectNavigationModel(projectPhysicalModel(input,id,NAVIGATION_SCHEMA_HASH),policy));
 return compileNavigationScene(input,models,policy);
}
const ids=(v:VenueSpatialModelV1)=>sceneOf(v).world.obstacles.map(o=>o.id);
const area=(polys:P[][])=>polys.reduce((s,p)=>s+Math.abs(signedArea(p)),0);
const edit=(v:VenueSpatialModelV1,f:(v:VenueSpatialModelV1)=>void)=>{const c=structuredClone(v);f(c);return sealVenue(c);};

describe('VEN02 world projection',()=>{
 test('world = bounding rectangle, stations, handoffs and bounding boxes, identity of the venue',()=>{
  const v=twoRoomVenue(),{world,issues}=projectVenueWorld(v);
  expect(issues).toEqual([]);
  expect(world).toMatchObject({id:v.id,revision:v.revision,width:8,height:6});
  expect(world.points.map(p=>[p.id,p.kind])).toEqual([['bay-1','parking'],['pass','kitchen'],['t-01','table'],['t-02','table']]);
  expect(world.handoffPoints!.find(h=>h.id==='t-01.handoff')).toEqual({id:'t-01.handoff',name:'t-01',kind:'table',position:[5.5,2.2,0],yawRad:-Math.PI/2});
  expect(world.obstacles).toEqual([{id:'T1-top',x:5.1,y:0.6,width:0.8,height:0.8},{id:'T2-top',x:5.1,y:4.6,width:0.8,height:0.8},{id:'W-mid-n',x:3,y:3.5,width:0.2,height:2.5},{id:'W-mid-s',x:3,y:0,width:0.2,height:2.5}]);
  expect(projectVenueWorld(structuredClone(v)).world).toEqual(world);
 });
 test('a project whose world differs from the projection is refused with VENUE_WORLD_MISMATCH',()=>{
  const v=twoRoomVenue(),{world}=projectVenueWorld(v);
  expect(venueWorldIssues(v,world)).toEqual([]);
  const moved=structuredClone(world);moved.obstacles[0]!.x=5;
  expect(venueWorldIssues(v,moved).map(i=>i.code)).toEqual(['VENUE_WORLD_MISMATCH']);
  const {input}=venueCompileInput(v);input.project.runtimeProject.world=moved;
  const models=['amr-1'].map(id=>projectNavigationModel(projectPhysicalModel(input,id,NAVIGATION_SCHEMA_HASH),policy));
  expect(()=>compileNavigationScene(input,models,policy)).toThrow(expect.objectContaining({problems:[expect.objectContaining({code:'VENUE_WORLD_MISMATCH'})]}));
 });
});

describe('VEN02 scene projection',()=>{
 test('polygons of the venue replace the rectangles; the doorway is narrowed to its clear width by two jambs',()=>{
  const v=twoRoomVenue({clear:0.9}),scene=sceneOf(v);
  expect(scene.world).toMatchObject({id:v.id,revision:v.revision,widthM:8,heightM:6,boundaries:[]});
  expect(scene.world.obstacles.map(o=>o.id)).toEqual(['D1/jamb-a','D1/jamb-b','T1-top','T2-top','W-mid-n','W-mid-s','outline/e0','outline/e1','outline/e2','outline/e3']);
  const jamb=scene.world.obstacles.find(o=>o.id==='D1/jamb-a')!.verticesM as P[],ys=jamb.map(p=>p[1]);
  expect([Math.min(...ys),Math.max(...ys)]).toEqual([2.5,2.55]);
  expect(scene.limitations[0]).toBe(`venue ${v.id} revision ${v.revision} (as_designed) digest ${v.digest}: the scene is a projection of this model, not a survey of the venue`);
  expect(sceneOf(structuredClone(v)).sceneDigest).toBe(scene.sceneDigest);
 });
 test('a closed opening is one leaf across the whole segment, and no jamb',()=>{
  expect(ids(twoRoomVenue({state:'closed'})).filter(i=>i.startsWith('D1'))).toEqual(['D1/closed']);
  const r=venueSceneParts(twoRoomVenue(),[0,1.2],new Set(['D1']));
  expect(r.parts.filter(p=>p.id.startsWith('D1')).map(p=>p.id)).toEqual(['D1/closed']);
 });
 test('a slanted wall stays one exact convex polygon; a concave counter is split into convex parts of the same area',()=>{
  const c=Math.cos(Math.PI/6),s=Math.sin(Math.PI/6),slant:P[]=[[6.5,2],[6.5+1.2*c,2+1.2*s],[6.5+1.2*c-0.1*s,2+1.2*s+0.1*c],[6.5-0.1*s,2+0.1*c]];
  const L:P[]=[[0.2,4.6],[2.6,4.6],[2.6,5.2],[0.8,5.2],[0.8,5.8],[0.2,5.8]];
  const v=twoRoomVenue({extra:{walls:[wall('W-mid-s',rectP(3,0,0.2,2.5)),wall('W-mid-n',rectP(3,3.5,0.2,2.5)),wall('W-slant',slant)],obstacles:[obstacle('T1-top',rectP(5.1,0.6,0.8,0.8)),obstacle('T2-top',rectP(5.1,4.6,0.8,0.8)),obstacle('counter-L',L,'counter',[0,0.9])]}});
  const scene=sceneOf(v),of=(prefix:string)=>scene.world.obstacles.filter(o=>o.id===prefix||o.id.startsWith(prefix+'/')).map(o=>o.verticesM as P[]);
  expect(of('W-slant')).toHaveLength(1);
  expect(Math.abs(signedArea(of('W-slant')[0]!))).toBeCloseTo(0.12,9);
  const parts=of('counter-L');
  expect(parts.length).toBeGreaterThan(1);
  expect(parts.every(p=>isConvex(p))).toBe(true);
  expect(area(parts)).toBeCloseTo(Math.abs(signedArea(L)),9);
 });
 test.each<[string,P[]]>([
  ['U shape',[[0,0],[3,0],[3,2],[2,2],[2,1],[1,1],[1,2],[0,2]]],
  ['comb',[[0,0],[5,0],[5,1],[4,1],[4,0.5],[3,0.5],[3,1],[2,1],[2,0.5],[1,0.5],[1,1],[0,1]]],
  ['clockwise L',[[0,0],[0,2],[1,2],[1,1],[2,1],[2,0]]],
 ])('convex decomposition of a %s covers exactly its area with convex parts',(_,poly)=>{
  const parts=convexParts(poly);
  expect(parts.every(p=>isConvex(p))).toBe(true);
  expect(area(parts)).toBeCloseTo(Math.abs(signedArea(poly)),9);
  expect(convexParts(poly)).toEqual(parts);
 });
 test('only obstacles whose height band meets the robot\'s are obstacles of the scene',()=>{
  const {input}=venueCompileInput(twoRoomVenue()),[,top]=robotHeightBandM(projectPhysicalModel(input,'amr-1',NAVIGATION_SCHEMA_HASH));
  expect(top).toBeGreaterThan(0.5);expect(top).toBeLessThan(1.6);
  const v=edit(twoRoomVenue(),v=>{v.levels[0]!.obstacles.push(obstacle('shelf',rectP(6.5,2.5,0.5,0.4),'fixture',[1.6,2.2]),obstacle('bench',rectP(6.5,3.5,0.5,0.4),'fixture',[0,0.45]));});
  const got=ids(v);
  expect(got).toContain('bench');
  expect(got).not.toContain('shelf');
 });
 test('blocked zones become obstacles; speed limits and directed zones do not',()=>{
  const v=edit(twoRoomVenue(),v=>{v.levels[0]!.zones.push({id:'no-go',kind:'blocked',polygon:rectP(6.5,2.6,0.6,0.6),params:{}},{id:'slow',kind:'speed_limit',polygon:rectP(4,2,1,1),params:{maxMps:0.3}});});
  const got=ids(v);
  expect(got).toContain('no-go');
  expect(got).not.toContain('slow');
 });
});
