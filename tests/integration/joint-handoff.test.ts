import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {beforeAll,describe,expect,test} from 'vitest';
import {runJointNominal} from '../support/joint-handoff';
describe.skipIf(!existsSync(resolve('.venv-mujoco/bin/python')))('joint handoff stream (requires .venv-mujoco)',()=>{
 let j:Awaited<ReturnType<typeof runJointNominal>>;
 beforeAll(async()=>{j=await runJointNominal();},900_000);
 test('the recorded stream carries every field the scorer reads, at every tick',()=>{
  expect(j.complete).toBe(true);expect(j.issues).toEqual([]);expect(j.report.outcome).toMatchObject({status:'completed',served:'2'});
  for(const r of j.records){const s=r.snapshot,robot=s.robots[0]!,arm=s.arms?.[0];
   expect(robot.poseDriveMap).toHaveLength(3);expect(robot.bodyVelocity).toHaveLength(2);expect(robot.pose3d).toBeDefined();
   expect(arm?.positionsRad).toHaveLength(6);expect(arm?.gripper?.heldPropIds).toBeInstanceOf(Array);expect(typeof arm?.gripper?.openingM).toBe('number');
   expect(s.props).toBeInstanceOf(Array);for(const p of s.props!){expect(p.position).toHaveLength(3);expect(p.restingOn===null||typeof p.restingOn==='string').toBe(true);}
   if(s.tick>0)expect(r.command?.gripperTargets?.[0]?.openingM).toBeTypeOf('number');}
 });
});
