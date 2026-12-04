// A0 Task 10 (ARS02): admission of an arm-only project and of the stand-in's run offset, and the run scene with the moved stand-in (spec §6.1, §7.6).
import { describe, expect, test } from 'vitest';
import { resolve } from 'node:path';
import { readArmCellFixture } from '../../packages/lab-runtime/src/v2/armtask/fixture';
import { admitArmTaskProject, admitReceiverOffset, buildArmTaskScene } from '../../packages/lab-runtime/src/v2/armtask/admission';
import { scenarioRegistry } from '../../packages/lab-runtime/src/v2/scenario-registry';
import { PUMA560_SI } from '../../packages/lab-runtime/src/v2/models/arm-kinematics';
import { fromStation } from '../../packages/lab-runtime/src/v2/simulation3d/handoff-interface';
import type { LabProjectV2 } from '../../packages/lab-runtime/src/v2/contracts';

const cell = readArmCellFixture(resolve('robotics/simulation-mujoco')), task = scenarioRegistry.get('ARM-PP01')!.armTask!;
type P = LabProjectV2;
const amr = { ...cell.project.entities[0]!, id: 'amr-1', kind: 'amr' as const };
const puma = { ...cell.project.armCollisionProfile!, modelId: PUMA560_SI.id, modelRevision: PUMA560_SI.revision };
const movePoint = (p: P, d: [number, number]): P => ({ ...p, world: { ...p.world, points: p.world.points.map((x) => ({ ...x, x: x.x + d[0], y: x.y + d[1] })) } });

describe('admitArmTaskProject', () => {
  test('the arm-cell-v1 project is admitted', () => { expect(admitArmTaskProject(cell.project, cell).roles).toEqual({ armId: 'arm-1', receiverPointId: 'receiver' }); });
  test.each([['no arm entity', (p: P) => ({ ...p, entities: [] }), 'ARM_TASK_ARM_MISSING'], ['an AMR beside the arm', (p: P) => ({ ...p, entities: [...p.entities, amr] }), 'ARM_TASK_PROJECT_NOT_ARM_ONLY'],
    ['no collision profile', (p: P) => ({ ...p, armCollisionProfile: undefined }), 'ARM_SCENE_UNAVAILABLE'], ['a PUMA profile', (p: P) => ({ ...p, armCollisionProfile: puma }), 'ARM_MODEL_MISMATCH'],
    ['no receiver point', (p: P) => ({ ...p, world: { ...p.world, points: [] } }), 'ARM_TASK_RECEIVER_POINT_MISSING'], ['a receiver point 0.2 m away', (p: P) => movePoint(p, [0.2, 0]), 'ARM_CELL_LAYOUT_MISMATCH']] as const)(
    'refuses %s with %s', (_, mutate, code) => { expect(() => admitArmTaskProject(mutate(cell.project), cell)).toThrow(new RegExp('^' + code)); });
  test('a project that is not a LabProjectV2 is INVALID_PROJECT', () => { expect(() => admitArmTaskProject({ id: 'x' }, cell)).toThrow(/^INVALID_PROJECT/); });
});

describe('admitReceiverOffset', () => {
  test.each([[[NaN, 0, 0], 'INVALID_RECEIVER_OFFSET'], [[Infinity, 0, 0], 'INVALID_RECEIVER_OFFSET'], [[0, 0], 'INVALID_RECEIVER_OFFSET'], [['0', 0, 0], 'INVALID_RECEIVER_OFFSET'],
    [[0.05, 0, 0], 'ARM_TASK_RECEIVER_OFFSET_OUT_OF_ENVELOPE'], [[0, 0, 0.05], 'ARM_TASK_RECEIVER_OFFSET_OUT_OF_ENVELOPE']])('receiver offset %j is refused', (o, code) => {
    expect(() => admitReceiverOffset(o, cell.handoff, false)).toThrow(code); });
  test('the campaign may leave the envelope and the result says so', () => { expect(admitReceiverOffset([0.12, 0, 0], cell.handoff, true).envelope).toBe('outside_envelope'); });
  test('an offset on the envelope edge is inside', () => { const r = cell.handoff.receiver;
    expect(admitReceiverOffset([r.centerToleranceM, 0, -r.topHeightToleranceM], cell.handoff, false)).toEqual({ offsetM: [r.centerToleranceM, 0, -r.topHeightToleranceM], envelope: 'inside' }); });
});

describe('buildArmTaskScene', () => {
  const roles = { armId: 'arm-1', receiverPointId: 'receiver' };
  test('the offset moves the tray and the body boxes, never the station mount', () => {
    const d = [0.01, -0.005, 0.0005], { scene, standin } = buildArmTaskScene(cell.project, cell, task, 7, roles, d), M = cell.standin.mount;
    expect(standin.mount).toEqual(M); expect(standin.support.centerM).toEqual(cell.standin.support.centerM.map((v, i) => v + d[i]!));
    standin.body.forEach((b, k) => expect(b.centerM).toEqual(cell.standin.body[k]!.centerM.map((v, i) => v + d[i]!)));
    const tray = scene.supports.find((s) => s.id === 'tray')!, want = fromStation(M, standin.support.centerM);
    tray.centerM.forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 12));
    expect(scene.statics.map((s) => s.id)).toEqual(['upper-tray', 'support-left', 'support-right', 'lower-body']);
    expect(scene.props.map((p) => p.propId)).toEqual(['cup-1', 'cup-2']); });
  test('a nominal scene keeps the fixture tray; the digest changes with the offset', () => {
    const a = buildArmTaskScene(cell.project, cell, task, 7, roles, [0, 0, 0]).scene, b = buildArmTaskScene(cell.project, cell, task, 7, roles, [0.001, 0, 0]).scene;
    a.supports.find((s) => s.id === 'tray')!.centerM.forEach((v, i) => expect(v).toBeCloseTo(cell.layout.tray.centerM[i]!, 12)); expect(a.sceneDigest).not.toBe(b.sceneDigest); });
  test('a campaign offset beyond 5 cm still builds (the 5 cm check is on the nominal layout)', () => { expect(() => buildArmTaskScene(cell.project, cell, task, 7, roles, [0.12, 0, 0])).not.toThrow(); });
  test('a feed on a support the scene lacks is ARM_TASK_SUPPORT_UNKNOWN', () => {
    expect(() => buildArmTaskScene(cell.project, cell, { ...task, feeds: [{ propId: 'cup-1', supportId: 'shelf', atTick: 1 }] }, 7, roles, [0, 0, 0])).toThrow(/^ARM_TASK_SUPPORT_UNKNOWN/); });
  test('the pad friction override reaches the scene', () => { expect(buildArmTaskScene(cell.project, cell, task, 7, roles, [0, 0, 0], { padFrictionOverride: 0.01 }).scene.world3d.padFriction).toBe(0.01); });
});
