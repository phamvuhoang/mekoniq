// R6-04..R6-06 / CLR01-CLR04: footprint clearance with analytic references (corridor, door, L corner), the five outcomes, closed doors and source tracing (plan P-09..P-13).
import {describe,expect,test} from 'vitest';
import {projectNavigationModel,robotHeightBandM} from '../../packages/lab-runtime/src/engineering/navigation-model';
import {projectPhysicalModel} from '../../packages/lab-runtime/src/engineering/physical-model';
import {defaultNavigationPolicy,NAVIGATION_SCHEMA_HASH} from '../../packages/lab-runtime/src/v2/navigation2d/contracts';
import {assessClearance,type ClearanceAssessmentV1} from '../../packages/lab-runtime/src/venue/clearance';
import {admitVenue,type VenueSpatialModelV1} from '../../packages/lab-runtime/src/venue/contracts';
import {navigationFixture,type NavigationFixtureName} from '../support/navigation2d';
import {door,rectP,station,twoRoomVenue,venue,wall} from '../support/venue';

type P=[number,number];
const policy=defaultNavigationPolicy(),res=policy.parameters.gridResolutionM,E=Math.SQRT2*res;
const robots=new Map<string,{model:ReturnType<typeof projectNavigationModel>;band:[number,number]}>();
function robot(name:NavigationFixtureName='serve'){
 if(!robots.has(name)){const {input}=navigationFixture(name),ph=projectPhysicalModel(input,'amr-1',NAVIGATION_SCHEMA_HASH);robots.set(name,{model:projectNavigationModel(ph,policy),band:robotHeightBandM(ph)});}
 return robots.get(name)!;
}
const assess=(v:VenueSpatialModelV1,name:NavigationFixtureName='serve'):ClearanceAssessmentV1=>{expect(admitVenue(v).ok).toBe(true);const r=robot(name);return assessClearance(v,r.model,policy,r.band);};
const pair=(a:ClearanceAssessmentV1,to='t-01')=>a.pairs.find(p=>p.toStationId===to)!;

/** A straight corridor of width w along x between two walls (y0 = 1 + shift); stations at both ends, heading along the corridor. */
function corridor(w:number,shift=0){
 const y0=1+shift,cy=y0+w/2,H=y0+w+1;
 return venue({outline:rectP(0,0,8,H),spaces:[{id:'hall',name:'Hall',usage:null,polygon:rectP(0,y0,8,w),sourceRef:{sourceId:'manual-1',elementId:'hall',elementClass:'space',name:'Hall'}}],
  walls:[wall('W-south',rectP(0,0,8,y0)),wall('W-north',rectP(0,y0+w,8,1))],stations:[station('pass','kitchen',[0.6,cy],[0.6,cy],0),station('t-01','table',[7.4,cy],[7.4,cy],0)]});
}
/** An L corridor of width w: east along y in [1, 1+w] to x = 5, then north in x in [5-w, 5] to y = 6. */
function lCorner(w:number){
 return venue({outline:rectP(0,0,6,6),spaces:[{id:'hall',name:'Hall',usage:null,polygon:[[0,1],[5,1],[5,6],[5-w,6],[5-w,1+w],[0,1+w]],sourceRef:{sourceId:'manual-1',elementId:'hall',elementClass:'space',name:'Hall'}}],
  walls:[wall('W-south',rectP(0,0,6,1)),wall('W-inner',rectP(0,1+w,5-w,5-w)),wall('W-east',rectP(5,1,1,5))],
  stations:[station('pass','kitchen',[0.6,1+w/2],[0.6,1+w/2],0),station('t-01','table',[5-w/2,5.4],[5-w/2,5.4],Math.PI/2)]});
}
/** Two rooms joined by D2 (y 0.9-2.1) and D1 (y 3.9-5.1), each 1.2 m with 0.8 m clear width, through a 0.2 m wall at x 3.0-3.2. */
function twoDoors(closed:string[]=[]){
 const st=(id:string)=>closed.includes(id)?'closed' as const:'open' as const;
 return venue({outline:rectP(0,0,8,6),walls:[wall('W-mid-s',rectP(3,0,0.2,0.9)),wall('W-mid-c',rectP(3,2.1,0.2,1.8)),wall('W-mid-n',rectP(3,5.1,0.2,0.9))],
  openings:[door('D2',[3.1,0.9],[3.1,2.1],0.8,'measured',st('D2'),'W-mid-c'),door('D1',[3.1,3.9],[3.1,5.1],0.8,'measured',st('D1'),'W-mid-c')],
  stations:[station('pass','kitchen',[0.6,3],[1.5,3],0),station('t-01','table',[5.5,1],[5.5,2.2],-Math.PI/2)]});
}

describe('CLR01 analytic widths',()=>{
 test('a passage wider than the decision cap is reported as at least 2 x cap and free_rotation',()=>{
  const p=pair(assess(corridor(1.6)));
  expect(p.widthCapped).toBe(true);expect(p.outcome).toBe('free_rotation');
 });
 test.each([0.8,1.0,0.6])('corridor of %f m: the grid-aligned bottleneck is exact and lies between the two walls',w=>{
  const p=pair(assess(corridor(w)));
  expect(p.bottleneckWidthM).toBeCloseTo(w,9);
  expect(p.limitingElements.map(x=>x.id).sort()).toEqual(['W-north','W-south']);
 });
 test.each([[0.8,0.013],[0.87,0.021],[1.13,0.037]])('corridor of %f m shifted %f off the grid: within the stated grid error',(w,shift)=>{
  const a=assess(corridor(w,shift)),p=pair(a);
  expect(a.thresholds.gridErrorM).toBeCloseTo(E,4);
  expect(p.bottleneckWidthM!).toBeGreaterThanOrEqual(w-res-1e-9);
  expect(p.bottleneckWidthM!).toBeLessThanOrEqual(w+E+1e-9);
 });
 test.each([0.8,1.1])('L corner of %f m: the bottleneck is the corridor width, not the corner',w=>{
  const p=pair(assess(lCorner(w)));
  expect(Math.abs(p.bottleneckWidthM!-w)).toBeLessThanOrEqual(E);
 });
 test.each([0.68,0.8,0.9])('doorway narrowed to a clear width of %f m by its jambs',c=>{
  const p=pair(assess(twoRoomVenue({clear:c})));
  expect(p.bottleneckWidthM).toBeCloseTo(c,9);
  expect(p.portal).toMatchObject({openingId:'D1',clearWidthM:c,basis:'measured'});
  expect(p.limitingElements.map(x=>x.id)).toEqual(['D1','D1']);
 });
 test('the same inputs give the same document digest',()=>{
  expect(assess(twoRoomVenue()).digest).toBe(assess(twoRoomVenue()).digest);
 });
});

describe('CLR02 five outcomes and the robot changes them',()=>{
 test('thresholds of the Serve fixture are W + 2c and 2(R + c)',()=>{
  const a=assess(corridor(1)),{model}=robot('serve');
  const R=Math.max(...(model.footprint.verticesM as P[]).map(v=>Math.hypot(v[0],v[1])));
  expect(a.thresholds.rotateM).toBeCloseTo(2*(R+policy.parameters.safetyMarginM),4);
  expect(a.thresholds.straightM).toBeCloseTo(a.robot.footprintMinWidthM+2*policy.parameters.safetyMarginM,4);
 });
 test.each<[string,VenueSpatialModelV1,string,string]>([
  ['0.4 m corridor',corridor(0.4),'blocked','narrower_than_robot'],
  ['0.8 m corridor',corridor(0.8),'aligned_only','between_thresholds'],
  ['1.4 m corridor',corridor(1.4),'free_rotation','rotation_clear'],
  ['0.6 m corridor',corridor(0.6),'needs_survey','within_grid_error'],
  ['closed door',twoRoomVenue({state:'closed'}),'no_route','disconnected'],
 ])('%s -> %s',(_,v,outcome,reason)=>{
  const p=pair(assess(v));
  expect([p.outcome,p.reason]).toEqual([outcome,reason]);
  if(outcome==='aligned_only'||outcome==='free_rotation'){expect(p.plannerRoute!.length).toBeGreaterThanOrEqual(2);}
  if(outcome==='no_route')expect(p.bottleneckWidthM).toBeNull();
 });
 test('a wider robot turns aligned_only into needs_survey, and needs_survey into blocked, on the same corridors',()=>{
  expect(pair(assess(corridor(0.7),'serve')).outcome).toBe('aligned_only');
  expect(pair(assess(corridor(0.7),'overhang')).outcome).toBe('needs_survey');
  expect(pair(assess(corridor(0.6),'serve')).outcome).toBe('needs_survey');
  expect(pair(assess(corridor(0.6),'overhang')).outcome).toBe('blocked');
 });
});

describe('CLR03 closing a door changes the route and the reason',()=>{
 test('open: through D2; D2 closed: through D1; both closed: no route',()=>{
  const open=pair(assess(twoDoors())),viaD1=pair(assess(twoDoors(['D2']))),none=pair(assess(twoDoors(['D1','D2'])));
  const crossesAt=(route:[number,number][]|null)=>{const pts=route!;for(let i=1;i<pts.length;i++){const [a,b]=[pts[i-1]!,pts[i]!];if((a[0]-3.1)*(b[0]-3.1)<=0&&a[0]!==b[0]){const t=(3.1-a[0])/(b[0]-a[0]);return a[1]+t*(b[1]-a[1]);}}return null;};
  expect(open.portal?.openingId).toBe('D2');
  expect([open.outcome,viaD1.outcome]).toEqual(['aligned_only','aligned_only']);
  expect(crossesAt(open.plannerRoute)).toBeGreaterThan(1.1);expect(crossesAt(open.plannerRoute)).toBeLessThan(1.9);
  expect(viaD1.portal?.openingId).toBe('D1');
  expect(crossesAt(viaD1.plannerRoute)).toBeGreaterThan(4.1);expect(crossesAt(viaD1.plannerRoute)).toBeLessThan(4.9);
  expect(open.bottleneckAt).toEqual([3,1.5]);expect(viaD1.bottleneckAt).toEqual([3,4.5]);
  expect([none.outcome,none.reason]).toEqual(['no_route','disconnected']);
 });
});

describe('CLR04 explanations trace to source elements; weak bases near a threshold need a survey',()=>{
 test('corridor walls carry their sourceRef into the result',()=>{
  const p=pair(assess(corridor(0.4)));
  expect(p.limitingElements.map(x=>[x.id,x.kind,x.sourceRef?.sourceId,x.sourceRef?.name]).sort()).toEqual([['W-north','wall','manual-1','W-north'],['W-south','wall','manual-1','W-south']]);
  expect(p.bottleneckAt![1]).toBeCloseTo(1.2,9);
 });
 // serve: straight threshold 0.58 m, grid error 0.0707 m; nominal band 0.05 m, assumed band 0.10 m (plan P-11)
 test.each<[number,'measured'|'nominal'|'assumed',string,string,boolean|null]>([
  [0.68,'measured','aligned_only','between_thresholds',null],
  [0.68,'nominal','needs_survey','weak_basis_near_threshold',true],
  [0.73,'nominal','aligned_only','between_thresholds',false],
  [0.73,'assumed','needs_survey','weak_basis_near_threshold',true],
  [0.76,'assumed','aligned_only','between_thresholds',false],
 ])('door %f m with basis %s -> %s',(clear,basis,outcome,reason,decisive)=>{
  const a=assess(twoRoomVenue({clear,basis})),p=pair(a);
  expect([p.outcome,p.reason]).toEqual([outcome,reason]);
  expect(p.portal).toMatchObject({openingId:'D1',basis});
  if(decisive===null)expect(p.survey).toEqual([]);
  else{expect(p.survey).toEqual([expect.objectContaining({openingId:'D1',decisive,at:[3,3]})]);expect(a.survey[0]!.measure).toContain(`now ${clear} m, ${basis}`);}
 });
 test('a table without a handoff is a survey item, never a guessed position',()=>{
  const v=twoRoomVenue({extra:{stations:[station('pass','kitchen',[0.6,3],[1.5,3],0),station('t-01','table',[5.5,1],[5.5,2.2],-Math.PI/2),station('t-02','table',[5.5,5],null)]}});
  const p=pair(assess(v),'t-02');
  expect([p.outcome,p.reason]).toEqual(['needs_survey','handoff_missing']);
  expect(p.survey[0]!.elements).toEqual(['t-02']);
 });
 test('every result carries the model limitations',()=>{
  expect(assess(twoRoomVenue()).limitations.join(' ')).toContain('blocked does not prove the real robot cannot pass');
 });
});
