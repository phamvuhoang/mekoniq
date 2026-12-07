// A0 Task 9: the arm task plants (mock and MuJoCo) behind one interface, and the grip/release configuration of the arm-only run (spec §6.3, T-D03, T-D08, T-D11).
import { afterEach, describe, expect, test } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { CellCommand } from '../../packages/cell-adapters/src/contract';
import type { Sim3DArmStateV1 } from '../../packages/contracts/generated/navigation2d';
import { readArmCellFixture } from '../../packages/lab-runtime/src/v2/armtask/fixture';
import { ArmTaskPlantLost, armProgramHash, armTaskProgramSet, mockArmTaskPlant, mujocoArmTaskPlant, type ArmTaskPlant, type ArmTaskPlantContext } from '../../packages/lab-runtime/src/v2/armtask/plant';
import { loadOracleProfile } from '../../packages/lab-runtime/src/v2/algorithm/checker';
import { buildArmCellScene } from '../../packages/lab-runtime/src/v2/simulation3d/arm-cell-scene';
import { fromStation, jointWorldFiles, toStation } from '../../packages/lab-runtime/src/v2/simulation3d/handoff-interface';
import { readWorldFixture } from '../../packages/lab-runtime/src/v2/simulation3d/world-scene';
import { activeRunCount } from '../../packages/lab-runtime/src/v2/navigation2d/runner';
import { WorkerLostError } from '../../packages/lab-runtime/src/v2/navigation2d/plant';
import type { IRSimWorkerClient, WireRequest } from '../../packages/lab-runtime/src/v2/navigation2d/worker-client';
import { MUJOCO_SLOT, type MujocoRuntimeOptions } from '../../packages/lab-runtime/src/v2/simulation3d/mujoco';

const root = resolve('robotics/simulation-mujoco'), cell = readArmCellFixture(root), oracle = loadOracleProfile().profile.mujocoArm!;
const L = cell.layout, h = L.cup.heightM, M = cell.standin.mount;
const dirs: string[] = [], plants: ArmTaskPlant[] = [];
afterEach(async () => { for (const p of plants.splice(0)) await p.close('test end'); for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true }); });
const ctx = (o: Partial<ArmTaskPlantContext> = {}): ArmTaskPlantContext => ({ runId: 'run-a', armId: 'arm-1', directory: '/nonexistent', seed: 42, receiverPresent: () => true, releaseObservation: () => undefined, ...o });
const command = (id: string, program: 'cup-pick' | 'cup-place', p: ArmTaskPlant): CellCommand => ({ runId: 'run-a', commandId: id, deviceId: 'arm-1', controlEpoch: 1, expiresAt: '2026-11-06T00:00:00Z',
  recipeRevision: 1, programRef: { id: program, hash: armProgramHash(p.programs, program) }, payloadHash: 'a'.repeat(64), capability: 'start_job', payload: { jobId: 'j' } });
/** A cup standing on the nozzle stand, 1 mm above its top (station frame). */
const onStand = () => toStation(M, [L.nozzleStand.centerM[0], L.nozzleStand.centerM[1], L.nozzleStand.centerM[2] + L.nozzleStand.sizeM[2] / 2 + h / 2 + 0.001]);
const mock = (o: Partial<ArmTaskPlantContext> = {}, standin = cell.standin) => { const p = mockArmTaskPlant(cell, standin, ctx(o)); plants.push(p); return p; };
/** Steps until the program is no longer running; the last observation and the state. */
async function until(p: ArmTaskPlant, id: string, max = 4000) {
  let o; for (let i = 0; i < max; i++) { const r = await p.adapter.reconcile(id); if (r.status !== 'running') return { r, o }; o = await p.step([]); }
  throw new Error(`${id} still running after ${max} ticks`);
}

describe('armTaskProgramSet', () => {
  test('the contact block carries the joint path\'s release configuration', () => { const c = armTaskProgramSet(cell, oracle).contact!;
    expect(c).toMatchObject({ openM: cell.physics.gripper.openingMaxM, closedM: 0, gripSettleTicks: oracle.gripSettleTicks, dropTicks: oracle.dropTicks, liftMinM: oracle.liftMinM, releaseTimeoutTicks: 200, releaseObservationRequired: true, releaseSettleTicks: 25 });
    expect(Object.keys(c).sort()).toEqual(['closedM', 'dropTicks', 'gripSettleTicks', 'liftMinM', 'openM', 'releaseObservationRequired', 'releaseSettleTicks', 'releaseTimeoutTicks']); });
  test('waypoints, choreography and motion are the fixture\'s', () => { const p = armTaskProgramSet(cell, oracle); for (const k of ['modelId', 'waypoints', 'choreography', 'motion'] as const) expect(p[k]).toEqual(cell.programs[k]); });
  test('the swept arm geometry is the joint run\'s, and the allowed pairs are the cell\'s static ones', async () => {
    const { scene, files } = await readWorldFixture(root, 'coffee-delivery-cell-v1'), c = armTaskProgramSet(cell, oracle).collision!;
    expect(c.geometry).toEqual(jointWorldFiles(scene, files).armGeometry);
    expect(c.allowedPairs).toEqual([['gripper', 'nozzle-stand'], ['gripper', 'tray'], ['held-cup', 'nozzle-stand'], ['held-cup', 'tray']]); });
  test('a program hash names the program and changes with its waypoints', () => { const p = armTaskProgramSet(cell, oracle), q = structuredClone(p); q.waypoints.place![0]! += 1e-6;
    expect(armProgramHash(p, 'cup-pick')).not.toBe(armProgramHash(p, 'cup-place')); expect(armProgramHash(q, 'cup-pick')).toBe(armProgramHash(p, 'cup-pick'));
    expect(armProgramHash(q, 'cup-place')).not.toBe(armProgramHash(p, 'cup-place')); expect(() => armProgramHash(p, 'cup-wave')).toThrow(/^PROGRAM_NOT_APPROVED/); });
});

describe('mockArmTaskPlant', () => {
  test('the mock plant runs cup-pick to completed with the fed cup', async () => { const p = mock();
    expect(p).toMatchObject({ id: 'mock_arm', engineVersion: null, grip: 'commanded_mock', sceneDigest: null }); expect(p.programs.contact).toBeUndefined();
    const o0 = await p.step([{ propId: 'cup-1', xyzStationM: onStand() }]);
    expect(o0.props).toEqual([{ propId: 'cup-1', xyzStationM: onStand(), restingOn: 'nozzle-stand' }]);
    expect(await p.adapter.execute(command('c1', 'cup-pick', p))).toEqual({ accepted: true, unknown: false });
    const { r, o } = await until(p, 'c1');
    expect(r.status).toBe('completed'); expect(r.evidence).toMatchObject({ objectPresent: true, cupId: 'cup-1', liftPoseReached: true, grip: 'commanded_mock' });
    expect(o!.heldPropIds).toEqual(['cup-1']); expect(o!.props[0]).toMatchObject({ propId: 'cup-1', restingOn: null }); expect(o!.gripperOpeningM).toBe(0); });
  test('the mock plant reports objectPresent:false when nothing was fed', async () => { const p = mock();
    await p.adapter.execute(command('c1', 'cup-pick', p)); const { r, o } = await until(p, 'c1');
    expect(r.status).toBe('completed'); expect(r.evidence).toMatchObject({ objectPresent: false, cupId: null }); expect(o!.heldPropIds).toEqual([]); });
  test('a repeated commandId is not executed twice', async () => { const p = mock();
    const a = await p.adapter.execute(command('c1', 'cup-pick', p)), b = await p.adapter.execute(command('c1', 'cup-pick', p));
    expect(b).toEqual(a); expect(p.arm.state.programs.length).toBe(1); });
  test('a full cycle puts the cup at placeInStation on the stand-in, with the nominal motion clear of every swept box', async () => { const p = mock();
    await p.step([{ propId: 'cup-1', xyzStationM: onStand() }]); await p.adapter.execute(command('c1', 'cup-pick', p)); await until(p, 'c1');
    await p.adapter.execute(command('c2', 'cup-place', p)); const { r, o } = await until(p, 'c2');
    expect(p.arm.state.stop).toBeUndefined(); expect(p.arm.state.collision!.evidence!.firstFailure).toBeUndefined(); expect(p.arm.state.collision!.checks).toBeGreaterThan(100);
    expect(p.arm.state.collision!.world.map((b) => b.id)).toEqual(['nozzle-stand', 'tray', 'upper-tray', 'support-left', 'support-right', 'lower-body']);
    expect(r.status).toBe('completed'); expect(r.evidence).toMatchObject({ released: true, cupId: 'cup-1' });
    const s = cell.standin.support, at = cell.handoff.giver.placeInStation.position;
    expect(o!.heldPropIds).toEqual([]); expect(o!.props).toEqual([{ propId: 'cup-1', xyzStationM: [at[0], at[1], s.centerM[2] + s.sizeM[2] / 2 + h / 2], restingOn: 'tray' }]);
    expect(o!.q).toEqual(cell.programs.waypoints.home); });
  test('a moved stand-in moves the swept tray and bodies; the cup still lands at placeInStation', async () => {
    const moved = structuredClone(cell.standin), d = [0.01, -0.005, 0.0005]; for (const b of [moved.support, ...moved.body]) b.centerM = b.centerM.map((v, i) => v + d[i]!) as [number, number, number];
    const p = mock({}, moved), tray = p.arm.state.collision!.world[1]!, c = fromStation(M, moved.support.centerM);
    expect(tray.kind === 'box' && tray.min.map((v, i) => (v + tray.max[i]!) / 2).map((v, i) => v - c[i]!).every((e) => Math.abs(e) < 1e-12)).toBe(true);
    await p.step([{ propId: 'cup-1', xyzStationM: onStand() }]); await p.adapter.execute(command('c1', 'cup-pick', p)); await until(p, 'c1');
    await p.adapter.execute(command('c2', 'cup-place', p)); const { o } = await until(p, 'c2'), at = cell.handoff.giver.placeInStation.position;
    expect(o!.props[0]!.xyzStationM).toEqual([at[0], at[1], moved.support.centerM[2] + moved.support.sizeM[2] / 2 + h / 2]); expect(o!.props[0]!.restingOn).toBe('tray'); });
  test('an absent receiver keeps the cup in the gripper', async () => { let present = false; const p = mock({ receiverPresent: () => present });
    await p.step([{ propId: 'cup-1', xyzStationM: onStand() }]); await p.adapter.execute(command('c1', 'cup-pick', p)); await until(p, 'c1');
    await p.adapter.execute(command('c2', 'cup-place', p)); for (let i = 0; i < 400; i++) await p.step([]);
    expect((await p.adapter.reconcile('c2')).status).toBe('running'); expect(p.arm.state.holding).toBe('cup-1');
    present = true; expect((await until(p, 'c2')).r.status).toBe('completed'); });
  test('placing a held cup is refused like the worker refuses it: the arm latches and nothing moves', async () => { const p = mock();
    await p.step([{ propId: 'cup-1', xyzStationM: onStand() }]); await p.adapter.execute(command('c1', 'cup-pick', p)); await until(p, 'c1');
    await p.adapter.execute(command('c2', 'cup-place', p)); await p.step([]);
    const o = await p.step([{ propId: 'cup-1', xyzStationM: null }, { propId: 'cup-2', xyzStationM: onStand() }]);
    expect(p.arm.state.stop?.reason).toBe('PROP_HELD'); expect((await p.adapter.reconcile('c2')).status).toBe('unknown'); expect(o.props.map((x) => x.propId)).toEqual(['cup-1']); });
  test('close latches the arm with its reason, twice is safe, and a closed plant steps no more', async () => { const p = mock();
    await p.step([{ propId: 'cup-1', xyzStationM: onStand() }]); await p.adapter.execute(command('c1', 'cup-pick', p)); await p.step([]);
    await p.close('RUN_CANCELLED'); await p.close('RUN_CLOSED');
    expect(await p.adapter.reconcile('c1')).toMatchObject({ status: 'unknown', evidence: { stopReason: 'RUN_CANCELLED' } }); expect(p.arm.state.stop?.reason).toBe('RUN_CANCELLED');
    await expect(p.step([])).rejects.toThrow(ArmTaskPlantLost); expect((await p.adapter.execute(command('c2', 'cup-pick', p))).accepted).toBe(false); });
});

describe('mujocoArmTaskPlant (fake worker)', () => {
  const scene = buildArmCellScene(cell.project, cell, 42, { armId: 'arm-1', propIds: ['cup-1', 'cup-2'] });
  const runtime = { python: '/nonexistent', workerRoot: root, schemaDir: resolve('packages/contracts/schemas'), lockDigest: 'x', engineVersion: '3.17.0' } as MujocoRuntimeOptions;
  /** A worker that tracks perfectly: joints = targets, opening = target, held = nothing; `fail` answers or throws on the n-th step. */
  function fake(fail?: { at: number; with: 'lost' | { code: string } }) {
    const sent: WireRequest[] = []; let tick = 0, steps = 0, closed = 0; const props = new Map<string, number[]>();
    const snap = (q: number[], opening: number) => ({ bootId: 'b', tick, arms: [{ armId: 'arm-1', positionsRad: q, velocitiesRadS: q.map(() => 0),
      collisionIds: [], gripper: { openingM: opening, heldPropIds: [] } } satisfies Sim3DArmStateV1],
      props: [...props].map(([propId, position]) => ({ propId, position, quaternionXyzw: [0, 0, 0, 1], restingOn: 'nozzle-stand' })), robots: [] });
    const client = { state: 'ready', pid: 1, bootId: 'b', stderrTail: '', async close() { closed++; },
      async request(r: WireRequest) { sent.push(structuredClone(r)); const ok = (result: unknown) => ({ ok: true, result });
        if (r.op !== 'step') return ok(snap(scene.arm.homeRad, cell.physics.gripper.openingMaxM));
        const p = r.payload as { jointTargets: { positionsRad: number[] }[]; gripperTargets: { openingM: number }[]; propPlacements?: { propId: string; pose: { position: number[] } | null }[] };
        if (fail && ++steps === fail.at) { if (fail.with === 'lost') throw new WorkerLostError('WORKER_EXITED', 'unknown', 'worker exited (SIGKILL)'); return { ok: false, error: fail.with }; }
        for (const pl of p.propPlacements ?? []) { if (pl.pose) props.set(pl.propId, pl.pose.position); else props.delete(pl.propId); }
        tick++; return ok(snap(p.jointTargets[0]!.positionsRad, p.gripperTargets[0]!.openingM)); } };
    return { sent, closed: () => closed, spawn: async () => client as unknown as IRSimWorkerClient };
  }
  async function open(f: ReturnType<typeof fake>, o: Partial<ArmTaskPlantContext> = {}) {
    const directory = await mkdtemp(join(tmpdir(), 'armtask-plant-')); dirs.push(directory);
    const p = await mujocoArmTaskPlant(cell, scene, cell.standin, runtime, ctx({ directory, ...o }), f.spawn); plants.push(p); return p;
  }
  test('create, start, then one step per tick: targets from the arm, placements in the map frame, the observation in the station frame', async () => {
    const f = fake(), seen: number[] = [], p = await open(f, { releaseObservation: (o) => { seen.push(o.tick); return undefined; } });
    expect(p).toMatchObject({ id: 'mujoco_arm', engineVersion: '3.17.0', grip: 'contact', sceneDigest: scene.sceneDigest }); expect(activeRunCount(MUJOCO_SLOT)).toBe(1);
    expect(f.sent.map((r) => r.op)).toEqual(['create', 'start']); expect(f.sent[0]!.payload).toEqual({ sceneRef: 'arm-cell-scene.json', seed: 42, arms: [{ armId: 'arm-1', sceneRef: 'arm-cell-scene.json' }] });
    const o = await p.step([{ propId: 'cup-1', xyzStationM: onStand() }]), s = f.sent[2]!;
    expect(s.payload).toMatchObject({ targetTick: 1, jointTargets: [{ armId: 'arm-1', positionsRad: cell.programs.waypoints.home }], gripperTargets: [{ armId: 'arm-1', openingM: cell.physics.gripper.openingMaxM }],
      propPlacements: [{ propId: 'cup-1', pose: { quaternionXyzw: [0, 0, 0, 1] } }] });
    const placed = (s.payload as { propPlacements: { pose: { position: number[] } }[] }).propPlacements[0]!.pose.position, want = fromStation(M, onStand());
    expect(placed.every((v, i) => Math.abs(v - want[i]!) < 1e-12)).toBe(true);
    expect(o).toMatchObject({ tick: 1, dq: [0, 0, 0, 0, 0, 0], dqBasis: 'engine', gripperOpeningM: cell.physics.gripper.openingMaxM, heldPropIds: [], collisionIds: [], props: [{ propId: 'cup-1', restingOn: 'nozzle-stand' }] });
    expect(o.props[0]!.xyzStationM.every((v, i) => Math.abs(v - onStand()[i]!) < 1e-12)).toBe(true); expect(seen).toEqual([1]);
    await p.adapter.execute(command('c1', 'cup-pick', p)); await p.step([]); expect((f.sent.at(-1)!.payload as { propPlacements?: unknown }).propPlacements).toBeUndefined();
    await p.close('RUN_CLOSED'); await p.close('again'); expect(f.closed()).toBe(1); expect(activeRunCount(MUJOCO_SLOT)).toBe(0);
    expect((await p.adapter.reconcile('c1')).status).toBe('unknown'); await expect(p.step([])).rejects.toThrow(ArmTaskPlantLost); });
  test('a lost worker: the running program is unknown, the arm latched, nothing is sent again', async () => {
    const f = fake({ at: 3, with: 'lost' }), p = await open(f);
    await p.adapter.execute(command('c1', 'cup-pick', p)); await p.step([]); await p.step([]);
    const e = await p.step([]).catch((x: unknown) => x); expect(e).toBeInstanceOf(ArmTaskPlantLost); expect((e as ArmTaskPlantLost).code).toBe('WORKER_LOST');
    expect(await p.adapter.reconcile('c1')).toMatchObject({ status: 'unknown', evidence: { stopReason: 'WORKER_LOST' } });
    const n = f.sent.length; await expect(p.step([])).rejects.toThrow(/^WORKER_LOST/); expect(f.sent.length).toBe(n); });
  test('a refused placement latches the arm with the worker\'s code and the tick is held without it', async () => {
    const f = fake({ at: 2, with: { code: 'PROP_PLACEMENT_OCCUPIED' } }), p = await open(f);
    await p.adapter.execute(command('c1', 'cup-pick', p)); await p.step([]);
    const o = await p.step([{ propId: 'cup-2', xyzStationM: onStand() }]);
    expect(o.tick).toBe(2); expect(p.arm.state.stop?.reason).toBe('PROP_PLACEMENT_OCCUPIED'); expect((await p.adapter.reconcile('c1')).status).toBe('unknown');
    expect((f.sent.at(-1)!.payload as { propPlacements?: unknown }).propPlacements).toBeUndefined();
    await p.step([{ propId: 'cup-2', xyzStationM: onStand() }]); expect((f.sent.at(-1)!.payload as { propPlacements?: unknown }).propPlacements).toBeUndefined(); });
  test('a failed create returns the engine slot and closes the worker', async () => {
    const f = fake(); const spawn = async () => { const c = await f.spawn(); return { ...c, request: async (r: WireRequest) => r.op === 'create' ? { ok: false, error: { code: 'SCENE_INVALID' } } : c.request(r), close: c.close } as unknown as IRSimWorkerClient; };
    const directory = await mkdtemp(join(tmpdir(), 'armtask-plant-')); dirs.push(directory);
    await expect(mujocoArmTaskPlant(cell, scene, cell.standin, runtime, ctx({ directory }), spawn)).rejects.toThrow(/^MUJOCO_ARM_CREATE_FAILED: SCENE_INVALID/);
    expect(f.closed()).toBe(1); expect(activeRunCount(MUJOCO_SLOT)).toBe(0); });
});
