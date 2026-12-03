// A1 Task 1: the vendor joint chain and the static gravity torque of the arm, in TypeScript.
import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {chainFrames,gravityTorque,potentialEnergy,readArmInertialModel,GRAVITY_MPS2} from '../../packages/lab-runtime/src/v2/models/arm-statics';
import {XARM6_SI} from '../../packages/lab-runtime/src/v2/models/arm-kinematics';
import {readXArmFixture} from '../../packages/lab-runtime/src/v2/simulation3d/arm-cell-scene';

const root=resolve('robotics/simulation-mujoco'),f=readXArmFixture(root),m=readArmInertialModel(f.componentText,XARM6_SI.toolM);
const golden=(JSON.parse(readFileSync(join(root,'fixtures/xarm6-g2-v1/fk-golden.json'),'utf8')) as {poses:{q:number[];flangeChainM:number[]}[]}).poses;
const dist=(a:readonly number[],b:readonly number[])=>Math.hypot(...a.map((v,i)=>v-b[i]!)),add=(a:readonly number[],b:readonly number[])=>a.map((v,i)=>v+b[i]!);
const col=(r:readonly number[],j:number)=>[r[j]!,r[3+j]!,r[6+j]!];
type Component={links:{id:string;massKg:{value:number};comM:number[];inertiaKgM2:number[]}[];joints:{id:string;child:string;origin:{xyzM:number[];quaternionXyzw:number[]}}[]};
const edit=(fn:(c:Component)=>void)=>{const c=JSON.parse(f.componentText) as Component;fn(c);return JSON.stringify(c);};
const withFixOffset=()=>edit(c=>{c.joints.find(j=>j.id==='gripper_fix')!.origin.xyzM=[0,0,0.01];});

test('the chain flange is the golden vendor chain',()=>{expect(golden).toHaveLength(20);for(const p of golden)expect(dist(chainFrames(m,p.q).flange.positionM,p.flangeChainM)).toBeLessThanOrEqual(1e-11);});
test('the TCP is the flange moved along its z by 0.172 m',()=>{const {flange,tcp}=chainFrames(m,golden[3]!.q);expect(dist(tcp.positionM,add(flange.positionM,col(flange.rotation,2).map(v=>v*0.172)))).toBeLessThanOrEqual(1e-15);});
test('gravity does no work about the vertical first joint',()=>{for(const p of golden)expect(Math.abs(gravityTorque(m,p.q)[0]!)).toBeLessThanOrEqual(1e-12);});
test('the torque is the gradient of the potential energy',()=>{
 for(const p of golden.slice(0,5))for(let i=0;i<6;i++){const h=1e-6,up=[...p.q],dn=[...p.q];up[i]!+=h;dn[i]!-=h;
  expect(gravityTorque(m,p.q)[i]).toBeCloseTo((potentialEnergy(m,up)-potentialEnergy(m,dn))/(2*h),6);}
});
test('the payload term is linear in the payload mass',()=>{
 const q=golden[1]!.q,t0=gravityTorque(m,q),t1=gravityTorque(m,q,{massKg:0.32,comInToolM:[0,0,0]}),t2=gravityTorque(m,q,{massKg:0.64,comInToolM:[0,0,0]});
 t0.forEach((v,i)=>expect(t2[i]!-v).toBeCloseTo(2*(t1[i]!-v),12));expect(Math.max(...t1.map((v,i)=>Math.abs(v-t0[i]!)))).toBeGreaterThan(0.1);
});
test('the gripper links are merged into the sixth body by the parallel axis theorem',()=>{
 const tiny=1e-12,two=readArmInertialModel(edit(c=>{for(const l of c.links)if(!/^(base|link[1-6])$/.test(l.id)){l.massKg.value=tiny;l.comM=[0,0,0];l.inertiaKgM2=[0,0,0,0,0,0];}
  Object.assign(c.links.find(l=>l.id==='link6')!,{massKg:{value:1},comM:[0,0,0],inertiaKgM2:[0,0,0,0,0,0]});Object.assign(c.links.find(l=>l.id==='xarm_gripper_base_link')!,{massKg:{value:1},comM:[0,0,2],inertiaKgM2:[0,0,0,0,0,0]});}),XARM6_SI.toolM);
 const b=two.bodies[6]!;expect(b.massKg).toBeCloseTo(2,9);expect(b.comM[2]).toBeCloseTo(1,9);[2,0,0,2,0,0].forEach((v,i)=>expect(b.inertiaKgM2[i]).toBeCloseTo(v,9));
 const whole=(JSON.parse(f.componentText) as Component).links.reduce((s,l)=>s+l.massKg.value,0);
 expect(m.bodies).toHaveLength(7);expect(m.bodies.reduce((s,x)=>s+x.massKg,0)).toBeCloseTo(whole,12);expect(m.jointNames).toEqual(['J1','J2','J3','J4','J5','J6']);
});
test('gravity is the value MuJoCo defaults to',()=>{expect(GRAVITY_MPS2).toBe(9.81);});
test.each([['a gripper_fix with an offset',withFixOffset],['a missing link',()=>edit(c=>{c.links=c.links.filter(l=>l.id!=='link3');})],['a mass that is not positive',()=>edit(c=>{c.links.find(l=>l.id==='link2')!.massKg.value=0;})],
 ['a gripper link that is gone',()=>edit(c=>{c.links=c.links.filter(l=>l.id!=='left_finger');})]])('%s is refused',(_,make)=>{expect(()=>readArmInertialModel(make(),XARM6_SI.toolM)).toThrow('ARM_INERTIAL_MODEL_INVALID');});
