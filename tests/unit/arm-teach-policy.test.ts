import {expect,test} from 'vitest';
import {join} from 'node:path';
import {readTeachPolicy} from '../../packages/lab-runtime/src/v2/armtask/teach';
import {defaultCatalog} from '../../packages/lab-runtime/src/v2/capabilities';
import {scenarioRegistry,checkScenario,scenarioHash} from '../../packages/lab-runtime/src/v2/scenario-registry';
import {hashJson} from '../../packages/lab-runtime/src/v2/hash';
import {XARM6_SI} from '../../packages/lab-runtime/src/v2/models/arm-kinematics';
import {quinticSegment} from '../../packages/cell-adapters/src/arm-motion';
import physics from '../../robotics/simulation-mujoco/fixtures/xarm6-g2-v1/physics.json';
test('every largest joint jog fits the declared segment duration',()=>{
 const p=readTeachPolicy(join(process.cwd(),'robotics/simulation-mujoco')),zero=[0,0,0,0,0,0];
 expect(p.jog.maxJointStepRad).toMatchObject({value:.05,basis:'assumed'});expect(p.jog.stopWithinTicks.value).toBe(2*p.jog.maxSegmentTicks.value);
 for(let i=0;i<6;i++)expect(quinticSegment(zero,zero.map((_,j)=>j===i?p.jog.maxJointStepRad.value:0),{maxVelocity:XARM6_SI.limits.map(l=>l.maxVelocity),maxAcceleration:physics.maxAccelerationRadS2,speedFraction:p.jog.speedFraction.value,dtS:.02}).ticks).toBeLessThanOrEqual(p.jog.maxSegmentTicks.value);
});
test('teach scenarios are arm-only and all earlier scenario bytes keep their hash',()=>{
 for(const [id,set] of [['ARM-TEACH01','mock-arm'],['MJ-ARM-TEACH01','engineering-mujoco-arm-only-v1']]){
  const d=scenarioRegistry.get(id!)!;expect(d.armTask?.teach).toBe(true);expect(d.armTask?.jobs).toEqual([]);checkScenario(d);
  expect(Object.entries(defaultCatalog.sets).filter(([,s])=>s.scenarioIds?.includes(id!)).map(([k])=>k)).toEqual([set]);
 }
 expect(hashJson([...scenarioRegistry].filter(([id])=>!['ARM-TEACH01','MJ-ARM-TEACH01'].includes(id)).map(([id,s])=>[id,scenarioHash(s)]))).toBe('8313cce7d1633da5568d44f337f0d13e8e6d15ab31589657f780dba44c05ded6');
});

test('teach policies validate both linked bytes and their two-segment stop bound',async()=>{
 const {mkdtemp,mkdir,readFile,writeFile,rm}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {createHash}=await import('node:crypto');
 const root=await mkdtemp(join(tmpdir(),'teach-policy-')),dir=join(root,'fixtures','arm-teach-v1');await mkdir(dir,{recursive:true});
 try{
  const original=readTeachPolicy(join(process.cwd(),'robotics/simulation-mujoco')),p={...original,jog:{...original.jog,stopWithinTicks:{...original.jog.stopWithinTicks,value:1}}};
  const {digest,...fields}=p;p.digest=hashJson(fields);expect(p.digest).not.toBe(digest);const f='arm-teach-policy-v1.json',bytes=JSON.stringify(p);
  const m=JSON.parse(await readFile(join(process.cwd(),'robotics/simulation-mujoco/fixtures/arm-teach-v1/manifest.json'),'utf8'));
  m.files[f]=createHash('sha256').update(bytes).digest('hex');await writeFile(join(dir,'manifest.json'),JSON.stringify(m));await writeFile(join(dir,f),bytes);
  expect(()=>readTeachPolicy(root)).toThrow('ARM_TEACH_POLICY_INVALID');await writeFile(join(dir,f),JSON.stringify(original));expect(()=>readTeachPolicy(root)).toThrow('ARM_TEACH_POLICY_INVALID');
 }finally{await rm(root,{recursive:true,force:true});}
});
