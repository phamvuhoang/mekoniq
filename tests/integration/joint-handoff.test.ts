import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {beforeAll,describe,expect,test} from 'vitest';
import {ARM_CELL_JOINT_FIXTURE_ID,readArmCellFixture,type ArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import {jointWorldFiles} from '../../packages/lab-runtime/src/v2/simulation3d/handoff-interface';
import {scoreHandoff,worldStreamSamples,type HandoffScore} from '../../packages/lab-runtime/src/v2/simulation3d/handoff-score';
import {readWorldFixture} from '../../packages/lab-runtime/src/v2/simulation3d/world-scene';
import {completionTick,jointHandoffOptions,runJointNominal,writeArtifact} from '../support/joint-handoff';
import {cellRoot} from '../support/mujoco-cell';
describe.skipIf(!existsSync(resolve('.venv-mujoco/bin/python')))('joint handoff stream (requires .venv-mujoco)',()=>{
 let j:Awaited<ReturnType<typeof runJointNominal>>,cell:ArmCellFixture,score:HandoffScore,sampled:ReturnType<typeof worldStreamSamples>;
 beforeAll(async()=>{
  j=await runJointNominal();writeArtifact('joint-run-report.json',j.report);
  // JNT02 (spec §8): the options come from the fixtures only; the run's scene must name the same model files and arm base
  const f=await readWorldFixture(cellRoot,ARM_CELL_JOINT_FIXTURE_ID);cell=readArmCellFixture(cellRoot);
  expect(j.scene.models).toEqual(f.scene.models);expect(j.scene.handoffPolicyRef).toEqual(f.scene.handoffPolicyRef);expect(j.scene.armCell.arm.baseInMap).toEqual(f.scene.armCell.arm.baseInMap);
  sampled=worldStreamSamples(j.records,jointHandoffOptions(cell,jointWorldFiles(f.scene,f.files)));score=scoreHandoff(cell.handoff,sampled.samples);
  writeArtifact('joint-handoff-score.json',{interfaceDigest:cell.handoff.digest,seed:j.report.manifest.seed,served:j.report.outcome.served,endTick:completionTick(j.report),handoffsPassed:score.handoffs.filter(h=>h.clauses.length>0&&h.clauses.every(c=>c.status==='pass')).length,handoffs:score.handoffs,violations:score.violations,complete:score.complete,gaps:sampled.gaps});
 },900_000);
 test('the recorded stream carries every field the scorer reads, at every tick',()=>{
  expect(j.complete).toBe(true);expect(j.issues).toEqual([]);expect(j.report.outcome).toMatchObject({status:'completed',served:'2'});
  expect(j.records).toHaveLength(j.report.outcome.tick+1);expect(j.records.map(r=>r.snapshot.tick)).toEqual(j.records.map((_,i)=>i));
  expect(j.records.some(r=>r.snapshot.props!.length>0)).toBe(true);expect(j.records.some(r=>r.snapshot.arms![0]!.gripper!.heldPropIds.length>0)).toBe(true);
  for(const r of j.records){const s=r.snapshot,robot=s.robots[0]!,arm=s.arms?.[0];
   expect(robot.poseDriveMap).toHaveLength(3);expect(robot.bodyVelocity).toHaveLength(2);expect(robot.pose3d).toBeDefined();
   expect(arm?.positionsRad).toHaveLength(6);expect(arm?.gripper?.heldPropIds).toBeInstanceOf(Array);expect(typeof arm?.gripper?.openingM).toBe('number');
   expect(s.props).toBeInstanceOf(Array);for(const p of s.props!){expect(p.position).toHaveLength(3);expect(p.restingOn===null||typeof p.restingOn==='string').toBe(true);}
   if(s.tick>0)expect(r.command?.gripperTargets?.[0]?.openingM).toBeTypeOf('number');}
 });
 test('both handoffs of the joint run satisfy HandoffInterfaceV1',()=>{
  expect(sampled.gaps).toEqual([]);expect(sampled.samples).toHaveLength(j.records.length);
  expect(score.complete).toBe(true);expect(score.handoffs.map(h=>h.propId)).toEqual(['cup-1','cup-2']);expect(score.violations).toEqual([]);
  for(const h of score.handoffs)expect(h.clauses.filter(c=>c.status!=='pass').map(c=>[c.clause,c.status,c.reason])).toEqual([]);
 });
 test('the interface tray height is where the engine lets a received cup rest',()=>{
  for(const h of score.handoffs){const t=h.steps.receipt!,z=j.records[t]!.snapshot.props!.find(p=>p.propId===h.propId)!.position[2]!-cell.handoff.payload.heightM/2;
   expect(Math.abs(z-cell.handoff.receiver.topHeightM),h.propId).toBeLessThanOrEqual(cell.handoff.receiver.topHeightToleranceM);}
 });
});
