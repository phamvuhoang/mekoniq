/* eslint-disable @typescript-eslint/no-explicit-any -- tests edit documents into shapes the types forbid */
// A1 Task 5 (FEA01): the arm cell layout, its admission, its digest and the coffee-bar-cell-v1 fixture generated from arm-cell-v1.
import {expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {readArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import {admitArmCellLayout,ARM_CELL_LIMITS,expandSequence,parseArmCellLayout,readArmAnalysisModel,sealArmCellLayout,sealFeasibilityPolicy,toleranceCorners} from '../../packages/lab-runtime/src/v2/armcell/layout';
import {admitReceiverOffset} from '../../packages/lab-runtime/src/v2/armtask/admission';
import {toStation} from '../../packages/lab-runtime/src/v2/simulation3d/handoff-interface';

const repo=resolve('.'),root=join(repo,'robotics/simulation-mujoco'),dir=join(root,'fixtures/coffee-bar-cell-v1');
const cell=readArmCellFixture(root),model=readArmAnalysisModel(root),ctx={model,handoff:cell.handoff};
const fx=JSON.parse(readFileSync(join(dir,'layout.json'),'utf8')),policy=JSON.parse(readFileSync(join(dir,'arm-feasibility-policy-v1.json'),'utf8'));
const reseal=(d:any)=>{const rest={...d};delete rest.digest;return sealArmCellLayout(rest);};

test('FEA01: the fixture is admitted and its digest is the hash of the document',()=>{
 const r=admitArmCellLayout(fx,ctx);expect(r).toMatchObject({ok:true});const {digest,...rest}=fx;expect(sealArmCellLayout(rest).digest).toBe(digest);
});
test('FEA01: the generator reproduces the committed bytes',()=>{
 const r=spawnSync('pnpm',['exec','tsx','scripts/generate-arm-cell-layout.mts','--check'],{cwd:repo,encoding:'utf8'});expect(r.status,r.stderr+r.stdout).toBe(0);
});
test('FEA01: the policy is sealed, every threshold assumed with a reason',()=>{
 const {digest,...rest}=policy;expect(sealFeasibilityPolicy(rest).digest).toBe(digest);
 for(const [k,v] of Object.entries({...policy.ik,...policy.marginal}))expect(v,k).toMatchObject({basis:'assumed',value:expect.any(Number),reason:expect.any(String)});
});
test('the fixture is derived from arm-cell-v1 and carries its labels',()=>{
 expect(fx.derivedFrom.fixture).toMatchObject({id:'arm-cell-v1',revision:cell.cell.revision,manifestSha256:cell.cell.manifestSha256});
 expect(fx.arm.homeJointsRad).toEqual(cell.programs.waypoints.home);expect(fx.stations[1].interfaceRef).toEqual({id:cell.handoff.id,digest:cell.handoff.digest});
 expect(fx.stations[1].mount).toMatchObject({originM:cell.standin.mount.originM,yawRad:cell.standin.mount.yawRad});expect(fx.payload.massKg).toBeCloseTo(0.32,12);
 expect(JSON.stringify(fx)).not.toMatch(/"basis":"(measured|derived)"/);
});
test('the expanded sequence is the fixture choreography, with the retreat above the place',()=>{
 const t=expandSequence(fx,cell.handoff);
 expect(t.map(x=>x.kind)).toEqual(['home','approach','station','lift','via','approach','station','retreat','via','home']);
 expect(t.filter(x=>x.action).map(x=>x.action)).toEqual(['grip','release']);
 expect(t.map(x=>x.held)).toEqual([false,false,false,true,true,true,true,false,false,false]);
 expect(t[0]!.homeQ).toEqual(fx.arm.homeJointsRad);expect(t.every(x=>x.kind==='home'?x.pose===null:x.pose!==null)).toBe(true);
});
test('the handoff station sits on the interface: its nominal TCP is the giver place pose of the interface',()=>{
 const s=fx.stations[1],g=cell.handoff.giver.placeInStation;
 expect(Math.hypot(...s.tcp.position.map((v:number,i:number)=>v-g.position[i]!))).toBeLessThan(1e-9);
 const dot=s.tcp.quaternionXyzw.reduce((a:number,v:number,i:number)=>a+v*g.quaternionXyzw[i]!,0);expect(Math.abs(dot)).toBeCloseTo(1,9);
});
test('P10: the eight handoff envelope points are inside the envelope the run admits',()=>{
 const c=toleranceCorners(fx,'handoff',cell.handoff),nominal=expandSequence(fx,cell.handoff).find(x=>x.stationId==='handoff'&&x.kind==='station')!.pose!;
 expect(c).toHaveLength(8);
 for(const p of c){const d=p.position.map((v,i)=>v-nominal.position[i]!);
  // the arm base yaw is zero here, so a station-frame offset rotated by the mount yaw is the base-frame displacement
  const back=toStation({originM:[0,0,0],yawRad:fx.stations[1].mount.yawRad},d),r=cell.handoff.receiver;
  // on the boundary up to the rounding of two rotations; the exact offset is what admitReceiverOffset admits
  expect(Math.hypot(back[0],back[1])).toBeCloseTo(r.centerToleranceM,12);expect(Math.abs(back[2])).toBeCloseTo(r.topHeightToleranceM,12);
  expect(admitReceiverOffset(back.map(v=>Math.abs(v)<1e-12?0:Math.sign(v)*(Math.abs(v)<0.005?r.topHeightToleranceM:r.centerToleranceM)),cell.handoff,false).envelope).toBe('inside');}
 expect(toleranceCorners(fx,'nozzle-stand',cell.handoff)).toHaveLength(8);
});
test('the torque limits are the drive model limits',()=>{expect(model.torqueLimitNm[0]).toBeCloseTo(179.4445,4);expect(model.torqueLimitNm).toHaveLength(6);});
test.each([
 ['quaternion not unit',(d:any)=>{d.stations[0].tcp.quaternionXyzw=[0,0,0,2];},'ARM_CELL_QUATERNION_INVALID','/stations/0/tcp/quaternionXyzw'],
 ['duplicate id',(d:any)=>{d.via.push({...d.via[0]});},'ARM_CELL_ID_DUPLICATE','/via/1/id'],
 ['reserved id',(d:any)=>{d.via[0].id='home';d.sequence=d.sequence.map((x:string)=>x==='high'?'home':x);},'ARM_CELL_ID_RESERVED','/via/0/id'],
 ['unknown sequence item',(d:any)=>{d.sequence[1]='nowhere';},'ARM_CELL_SEQUENCE_UNKNOWN','/sequence/1'],
 ['too many stations',(d:any)=>{d.stations=Array.from({length:17},(_,i)=>({...d.stations[0],id:`s${i}`}));},'ARM_CELL_LIMIT','/stations'],
 ['ten thousand stations',(d:any)=>{d.stations=Array.from({length:10000},(_,i)=>({...d.stations[0],id:`s${i}`}));},'ARM_CELL_LIMIT','/stations'],
 ['empty static box',(d:any)=>{d.statics[0].max=[...d.statics[0].min];},'ARM_CELL_STATIC_EMPTY','/statics/0'],
 ['older handoff interface',(d:any)=>{d.stations[1].interfaceRef.digest='0'.repeat(64);},'HANDOFF_INTERFACE_MISMATCH','/stations/1/interfaceRef/digest'],
 ['non-finite number',(d:any)=>{d.arm.baseInMap.positionM[0]=Number.NaN;},'ARM_CELL_SCHEMA_INVALID','/arm/baseInMap/positionM/0'],
 ['infinite number',(d:any)=>{d.stations[0].approachM=Number.POSITIVE_INFINITY;},'ARM_CELL_SCHEMA_INVALID','/stations/0/approachM'],
 ['unknown field',(d:any)=>{d.arm.extra=1;},'ARM_CELL_SCHEMA_INVALID','/arm'],
 ['another arm model',(d:any)=>{d.arm.modelId='ur5e';},'ARM_CELL_MODEL_UNKNOWN','/arm/modelId'],
 ['another model revision',(d:any)=>{d.arm.modelRevision='0'.repeat(64);},'ARM_CELL_MODEL_REVISION_MISMATCH','/arm/modelRevision'],
 ['home out of limits',(d:any)=>{d.arm.homeJointsRad[2]=1;},'ARM_CELL_HOME_OUT_OF_LIMITS','/arm/homeJointsRad/2'],
 ['support that is no static',(d:any)=>{d.stations[0].supportId='nowhere';},'ARM_CELL_SUPPORT_UNKNOWN','/stations/0/supportId'],
])('review focus 1 and 2: %s is refused with its path',(_,mutate,code,path)=>{
 const d=structuredClone(fx);mutate(d);const r=admitArmCellLayout(code==='ARM_CELL_SCHEMA_INVALID'||code==='ARM_CELL_LIMIT'?d:reseal(d),ctx);
 expect(r.ok).toBe(false);expect((r as {problems:unknown[]}).problems).toContainEqual(expect.objectContaining({code,path}));
});
test('a digest that is not the hash of the document is refused',()=>{const d=structuredClone(fx);d.stations[0].approachM=0.1;
 expect(admitArmCellLayout(d,ctx)).toMatchObject({ok:false,problems:[expect.objectContaining({code:'ARM_CELL_DIGEST_MISMATCH',path:'/digest'})]});});
test('a document over the byte limit is refused before parsing',()=>{
 const big='{"layout":"'+'x'.repeat(300*1024)+'"}',parse=JSON.parse;let parsed=0;JSON.parse=((...a:Parameters<typeof JSON.parse>)=>{parsed++;return parse(...a);}) as typeof JSON.parse;
 try{expect(parseArmCellLayout(big)).toEqual({ok:false,problems:[{code:'ARM_CELL_LIMIT',path:'',detail:expect.stringContaining(String(ARM_CELL_LIMITS.bytes))}]});expect(parsed).toBe(0);}finally{JSON.parse=parse;}
 expect(parseArmCellLayout('{')).toMatchObject({ok:false,problems:[{code:'ARM_CELL_SCHEMA_INVALID',path:''}]});
 expect(parseArmCellLayout(JSON.stringify(fx))).toEqual({ok:true,value:fx});
});
