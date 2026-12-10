import {createHash} from 'node:crypto';
import {expect,test} from 'vitest';
import {MockArmPlant,PUMA_PROGRAMS,type ArmProgramSet,type ArmTracking} from '../../packages/cell-adapters/src/mock-arm';
import {quinticSegment} from '../../packages/cell-adapters/src/arm-motion';
import type {CellCommand} from '../../packages/cell-adapters/src/contract';
import {PUMA560_SI} from '../../packages/lab-runtime/src/v2/models/arm-kinematics';
const motion={profile:'quintic-sync-v1' as const,maxAccelerationRadS2:Array(6).fill(5),speedFraction:.5};
function plant(programs:ArmProgramSet={...PUMA_PROGRAMS,motion},tracking?:ArmTracking){
 const state=MockArmPlant.initial('arm',undefined,programs);
 return new MockArmPlant(state,()=>state.tick*20,()=>'boot', {take:()=>'cup-1',put:()=>{}},()=>({robotId:'receiver',slot:1}),PUMA560_SI,tracking,programs);
}
function cmd(program:string):CellCommand{return {runId:'r',commandId:program,deviceId:'arm',controlEpoch:1,expiresAt:'2026-11-06T00:00:00Z',recipeRevision:1,programRef:{id:program,hash:'a'.repeat(64)},payloadHash:'a'.repeat(64),capability:'start_job',payload:{jobId:'j'}};}
// The state carries forward kinematics through V8's Math.sin/cos, whose arm64 and x64 builds differ in the last bit (measured: trace[3].tcp[0]
// 0.10200521696218978 on arm64, ...973 on x64, same Node 24.22.2). Each architecture keeps its own measured bytes, compared exactly; an unmeasured one fails.
const NO_JOG_DIGEST:Record<string,string>={arm64:'9e33b3595226bc03417029bdda66b4f113e4e02a2612937bebf1484f337ced13',x64:'ff77601530279bfe45f1bee5e6bd1c08bd0c6718c51f4faaa17e60904e897dbe'};
function noJogDigest(arch:string){if(!Object.hasOwn(NO_JOG_DIGEST,arch))throw new Error(`NO_JOG_DIGEST_NOT_MEASURED: ${arch}`);return NO_JOG_DIGEST[arch]!;}
const goal=(arm:MockArmPlant)=>arm.state.q.map((q,i)=>q+(i===0?.05:0));
test('a run that never jogs keeps its state bytes',()=>{
 const arm=plant(PUMA_PROGRAMS),hashes=[];
 for(const program of ['cup-pick','cup-place']){
  expect(arm.execute(cmd(program)).accepted).toBe(true);
  while(arm.reconcile(program).status==='running'&&arm.state.tick<4000){arm.advance();if(arm.state.tick%50===0)hashes.push(createHash('sha256').update(JSON.stringify(arm.state)).digest('hex'));}
  expect(arm.reconcile(program).status).toBe('completed');
 }
 expect(createHash('sha256').update(hashes.join('\n')).digest('hex')).toBe(noJogDigest(process.arch));
});
test('the no-jog bytes are pinned per architecture; an unmeasured one fails, never passes',()=>{
 expect(noJogDigest('arm64')).toBe('9e33b3595226bc03417029bdda66b4f113e4e02a2612937bebf1484f337ced13');
 expect(noJogDigest('x64')).toBe('ff77601530279bfe45f1bee5e6bd1c08bd0c6718c51f4faaa17e60904e897dbe');
 for(const arch of ['s390x','ia32','constructor','toString'])expect(()=>noJogDigest(arch)).toThrow(`NO_JOG_DIGEST_NOT_MEASURED: ${arch}`);
});
test('one jog owns the arm, follows the quintic clock and clears itself at rest',()=>{
 const arm=plant(),q=goal(arm),ticks=quinticSegment(arm.state.q,q,{dtS:.02,maxAcceleration:motion.maxAccelerationRadS2,maxVelocity:PUMA560_SI.limits.map(x=>x.maxVelocity),speedFraction:.1}).ticks;
 expect(arm.jogTo(q,.1)).toBeNull();expect(arm.jogTo(q,.1)).toBe('ARM_BUSY');expect(arm.execute(cmd('cup-pick')).reason).toBe('ARM_BUSY');
 for(let i=0;i<ticks;i++){expect(arm.jogActive()).toBe(true);arm.advance();}
 expect(arm.state.q).toEqual(q);expect(arm.state.jog).toBeUndefined();
 expect(arm.execute(cmd('cup-pick')).accepted).toBe(true);expect(arm.jogTo(q,.1)).toBe('ARM_BUSY');
});
test('a stop cancels motion and requires a reset and an explicit stationary reconciliation',()=>{
 const arm=plant();expect(arm.jogTo(goal(arm),.1)).toBeNull();arm.advance();arm.fault('arm-stop');
 const q=[...arm.state.q];expect(arm.jogActive()).toBe(false);expect(arm.jogTo(q,.1)).toBe('ARM_STOP_LATCHED');expect(arm.reconcileStop()).toBe(false);
 arm.fault('arm-reset');expect(arm.jogTo(q,.1)).toBe('ARM_RECONCILE_REQUIRED');expect(arm.reconcileStop()).toBe(true);
 for(let i=0;i<50;i++)arm.advance();expect(arm.state.q).toEqual(q);expect(arm.jogTo(goal(arm),.1)).toBeNull();
});
test('a nonfinite jog or opening has no effect and a manual opening claims no object',()=>{
 const arm=plant();expect(arm.jogTo([NaN,0,0,0,0,0],.1)).toBe('ARM_JOG_TARGET_INVALID');expect(arm.setGripperCommand(Infinity)).toBe('ARM_JOG_TARGET_INVALID');
 expect(arm.setGripperCommand(.03)).toBeNull();expect(arm.state.gripperCommandM).toBe(.03);expect(arm.state.holding).toBeNull();
});
test('a tracked jog checks the measured sweep and a collision latches it',()=>{
 const arm=plant({...PUMA_PROGRAMS,motion},{settleTicks:2,reachTolRad:.01,followTicks:10,followTolRad:.1});
 arm.fault('arm-collision');expect(arm.jogTo(goal(arm),.1)).toBeNull();arm.advance();arm.observe(arm.state.commandedQ!,[]);
 expect(arm.state.stop?.reason).toBe('ARM_COLLISION');expect(arm.jogActive()).toBe(false);
});
