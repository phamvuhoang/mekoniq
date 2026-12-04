// A1 Task 3: what the kinematic oracle is asked (TA-15) and which bytes it is asked about.
import {afterEach,expect,test} from 'vitest';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {oracleConfigurations,writeOracleInput} from '../../packages/lab-runtime/src/v2/armcell/oracle-input';

const root=resolve('robotics/simulation-mujoco'),sha256=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const dirs:string[]=[],tmp=async()=>{const d=await mkdtemp(join(tmpdir(),'arm-oracle-'));dirs.push(d);return d;};
afterEach(async()=>{for(const d of dirs.splice(0))await rm(d,{recursive:true,force:true});});

test('TA-15: twenty seeded configurations plus every waypoint of both program sets',()=>{
 const c=oracleConfigurations(root);expect(c.filter(x=>x.id.startsWith('golden-'))).toHaveLength(20);
 for(const n of ['home','pickApproach','pick','lift','placeApproach','place'])expect(c.some(x=>x.id===`bv01/${n}`)||c.some(x=>x.id===`cell/${n}`)).toBe(true);
 expect(c.some(x=>x.id==='cell/high')).toBe(true);expect(new Set(c.map(x=>x.q.join())).size).toBe(c.length);
 // every waypoint of both sets is in the list, under its own name or as the pose another name already holds
 const poses=new Set(c.map(x=>x.q.join()));
 for(const set of ['xarm6-g2-v1','coffee-delivery-cell-v1'])for(const q of Object.values((JSON.parse(readFileSync(join(root,'fixtures',set,'programs.json'),'utf8')) as {programs:{waypoints:Record<string,number[]>}}).programs.waypoints))expect(poses.has(q.join())).toBe(true);
});
test('the input names the bytes it was built from',async()=>{
 const dir=await tmp(),i=await writeOracleInput(root,dir);
 expect(i.componentSha256).toBe(sha256(readFileSync(join(root,'fixtures/xarm6-g2-v1/component.json'))));
 expect(i.physicsSha256).toBe(sha256(readFileSync(join(root,'fixtures/xarm6-g2-v1/physics.json'))));
 expect(i.payload.massKg).toBeCloseTo(0.32,12);expect(i.payload.comInToolM).toEqual([0,0,0]);expect(i.toleranceAbs).toBe(1e-9);expect(i.dhToleranceM).toBe(1e-5);expect(i.dhToleranceRad).toBe(2e-5);expect(i.gravityMps2).toBe(9.81);
 expect(i.bundleDir).toBe(join(dir,'bundle'));expect(existsSync(join(dir,'bundle','arm-cell-scene.json'))).toBe(true);
 expect(i.sceneDigest).toBe((JSON.parse(readFileSync(join(dir,'bundle','arm-cell-scene.json'),'utf8')) as {sceneDigest:string}).sceneDigest);
});
test('each configuration carries the runtime numbers: the vendor chain, the torques with and without the payload, and the D-H flange pose',async()=>{
 const i=await writeOracleInput(root,await tmp());expect(i.configurations).toHaveLength(oracleConfigurations(root).length);
 for(const c of i.configurations){expect(c.ts.chain.flange.rotation).toHaveLength(9);expect(c.ts.chain.gravityNm).toHaveLength(6);expect(c.ts.chain.gravityPayloadNm).not.toEqual(c.ts.chain.gravityNm);
  expect(Math.hypot(...c.ts.dh.flangePositionM.map((v,k)=>v-c.ts.chain.flange.positionM[k]!))).toBeLessThanOrEqual(i.dhToleranceM);expect(c.ts.dh.tcpPositionM).toHaveLength(3);
  // by rows, like the vendor chain's: the two differ by the vendor's rounding of four right angles, not by a transpose
  expect(c.ts.dh.flangeRotation).toHaveLength(9);expect(Math.max(...c.ts.dh.flangeRotation.map((v,k)=>Math.abs(v-c.ts.chain.flange.rotation[k]!)))).toBeLessThanOrEqual(i.dhToleranceRad);}
});
