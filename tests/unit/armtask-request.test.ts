// A0 Task 11 (Review Focus 3): the run request of an arm task. armTask (the stand-in's offset) is valid only on a scenario with armTask; an arm task carries a project and none of the
// engineering, bench, world, drive, stop or grasp fields of the other run kinds. The envelope itself is checked by the runner (admitReceiverOffset) on the gateway's create.
import { expect, test } from 'vitest';
import { resolve } from 'node:path';
import { validateRunRequestV2 } from '../../packages/lab-runtime/src/v2/contracts';
import { readArmCellFixture } from '../../packages/lab-runtime/src/v2/armtask/fixture';
import { restaurant } from '../support/lab-v2';

const cell = readArmCellFixture(resolve('robotics/simulation-mujoco'));
const identity = { sourceCommit: 'a'.repeat(40), schemaHash: 'b'.repeat(64) }, ref = { bundleDigest: 'c'.repeat(64), projectDigest: 'd'.repeat(64) };
const fd01Request = { project: restaurant(), scenarioId: 'FD01', scenarioRevision: 1, seed: 42, mode: 'mock', backendSetId: 'mock-amr', access: 'simulated', runtimeIdentity: identity };
const armRequest = { project: cell.project, scenarioId: 'ARM-PP01', scenarioRevision: 1, seed: 42, mode: 'mock', backendSetId: 'mock-arm', access: 'simulated', runtimeIdentity: identity, armTask: { receiverOffsetM: [0, 0, 0] } };
const omit = <T extends object>(o: T, k: keyof T) => { const c = { ...o }; delete c[k]; return c; };

test.each([['an offset on a scenario without armTask', { ...fd01Request, armTask: { receiverOffsetM: [0, 0, 0] } }, 'ARM_TASK_SCOPE_INVALID'],
  ['an engineering ref on an arm task', { ...armRequest, engineeringRef: ref }, 'ARM_TASK_SCOPE_INVALID'], ['an arm task without a project', omit(armRequest, 'project'), 'FIELD_REQUIRED'],
  ['a two-number offset', { ...armRequest, armTask: { receiverOffsetM: [0, 0] } }, undefined], ['a string offset', { ...armRequest, armTask: { receiverOffsetM: ['0', '0', '0'] } }, undefined],
  // the other fields an arm task forbids (the brief's list), and an offset on another kind of run
  ['a bench on an arm task', { ...armRequest, bench: { scenarioId: 'ARM-PP01' } }, 'ARM_TASK_SCOPE_INVALID'],
  ['a world experiment on an arm task', { ...armRequest, worldExperimentId: 'world-nominal-v1' }, 'ARM_TASK_SCOPE_INVALID'],
  ['a drive experiment on an arm task', { ...armRequest, driveExperimentId: 'drive-nominal-v1' }, 'ARM_TASK_SCOPE_INVALID'],
  ['a drive fault schedule on an arm task', { ...armRequest, driveFaultSchedule: [] }, 'ARM_TASK_SCOPE_INVALID'],
  ['a stop schedule on an arm task', { ...armRequest, stopSchedule: [] }, 'ARM_TASK_SCOPE_INVALID'],
  ['a grasp program on an arm task', { ...armRequest, graspProgramId: 'grasp-x-v1' }, 'ARM_TASK_SCOPE_INVALID'],
  ['a grasp mode on an arm task', { ...armRequest, graspMode: 'fixed_program' }, 'ARM_TASK_SCOPE_INVALID'],
  // beyond the brief: the belief-grasp profile and recovery policy are grasp choices too (refused before this branch existed, and the runner would ignore them)
  ['a perception profile on an arm task', { ...armRequest, perceptionProfileId: 'perception-nominal-v1' }, 'ARM_TASK_SCOPE_INVALID'],
  ['a recovery policy on an arm task', { ...armRequest, recoveryPolicyId: 'pick-recovery-v1' }, 'ARM_TASK_SCOPE_INVALID'],
  ['an offset on the MuJoCo cell', { scenarioId: 'MJ-BV01', scenarioRevision: 1, seed: 42, mode: 'simulation', backendSetId: 'engineering-mujoco-arm-v1', access: 'simulated', runtimeIdentity: identity, project: cell.project, armTask: { receiverOffsetM: [0, 0, 0] } }, 'ARM_TASK_SCOPE_INVALID'],
  ['an extra field in armTask', { ...armRequest, armTask: { receiverOffsetM: [0, 0, 0], yawRad: 0 } }, undefined]])('refuses %s', (_, req, code) => { const r = validateRunRequestV2(req); expect(r.ok).toBe(false); if (code) expect(r.ok ? [] : r.issues.map(i => i.code)).toContain(code); });
test('accepts a nominal arm task request', () => { expect(validateRunRequestV2(armRequest).ok).toBe(true); });
test('accepts an arm task without an offset, on both arm sets, and leaves other runs as they were', () => {
  expect(validateRunRequestV2(omit(armRequest, 'armTask')).ok).toBe(true);
  expect(validateRunRequestV2({ ...armRequest, scenarioId: 'MJ-ARM-PP01', mode: 'simulation', backendSetId: 'engineering-mujoco-arm-only-v1', armTask: { receiverOffsetM: [0.01, -0.005, 0.0005] } }).ok).toBe(true);
  expect(validateRunRequestV2(fd01Request).ok).toBe(true);
});
