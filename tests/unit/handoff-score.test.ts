// A0 Task 7 (JNT04): the stream-based handoff scorer in the station frame (spec §7.3, §8, T-D29), on synthetic streams, and the world stream reader.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { WorldEvidenceRecord } from '../../packages/contracts/generated/navigation2d';
import type { HandoffInterfaceV1 } from '../../packages/lab-runtime/src/v2/simulation3d/handoff-interface';
import { HANDOFF_CLAUSES, restingInsideMargin, scoreHandoff, worldStreamSamples, type HandoffTickSample } from '../../packages/lab-runtime/src/v2/simulation3d/handoff-score';

const h = JSON.parse(readFileSync('robotics/simulation-mujoco/fixtures/arm-cell-v1/handoff-interface.json', 'utf8')) as HandoffInterfaceV1;
const TOP = h.receiver.topHeightM, Z = TOP + h.payload.heightM / 2, SOURCE: [number, number, number] = [0.5, 0.3, 0.3];
interface Opt { receiverOffsetXyM?: [number, number]; receiverLeavesAtTick?: number; propOffsetXyM?: [number, number] }
/** One cycle per entry, 400 ticks each from `at`: prop at the source, grasped at at+20, open command at at+100, released onto the receiver at at+110, arm back at the withdrawal end at at+300.
 * The receiver stands at its offset, at rest from tick 0; leaving means driving off along x at 0.2 m/s, carrying what rests on it. */
function build(length: number, cycles: { propId: string; at: number }[], o: Opt = {}): HandoffTickSample[] {
  const [ox, oy] = o.receiverOffsetXyM ?? [0, 0], [px, py] = o.propOffsetXyM ?? [0, 0], L = o.receiverLeavesAtTick;
  const drift = (t: number) => L !== undefined && t >= L ? 0.2 * 0.02 * (t - L + 1) : 0;
  return Array.from({ length }, (_, t) => {
    const c = cycles.filter(x => t >= x.at + 20 && t < x.at + 110), live = cycles.filter(x => t >= x.at && t < x.at + 400);
    return {
      tick: t, receiver: { centerXyM: [ox + drift(t), oy], yawRad: 0, topZM: TOP, linearMps: drift(t) > 0 ? 0.2 : 0, angularRadps: 0 },
      gripper: { commandedOpen: !cycles.some(x => t >= x.at + 20 && t < x.at + 100), heldPropIds: c.map(x => x.propId) },
      armAtWithdrawalEnd: !cycles.some(x => t >= x.at + 20 && t < x.at + 300),
      props: live.map(x => t < x.at + 20 ? { propId: x.propId, xyzM: SOURCE, onReceiver: false }
        : { propId: x.propId, xyzM: [px + (t >= x.at + 110 ? drift(t) : 0), py, Z] as [number, number, number], onReceiver: t >= x.at + 110 }),
    };
  });
}
const nominal = (o: Opt = {}) => build(400, [{ propId: 'cup-1', at: 0 }], o);
const twoCycles = () => build(800, [{ propId: 'cup-1', at: 0 }, { propId: 'cup-2', at: 400 }]);

test('a nominal synthetic handoff passes every clause in order', () => {
  const s = scoreHandoff(h, nominal()); expect(s.complete).toBe(true); expect(s.violations).toEqual([]);
  expect(s.handoffs[0]!.clauses.map(c => [c.clause, c.status])).toEqual(HANDOFF_CLAUSES.map(c => [c, 'pass']));
  const t = s.handoffs[0]!.steps; expect([t.receiver_ready, t.place, t.release_observed, t.receipt, t.giver_withdrawn, t.depart_allowed]).toEqual([h.receiver.atRest.holdTicks - 1, 100, 110, 110 + h.transfer.holdTicks - 1, 300, 300]);
});
test.each([
  ['a tray off-centre beyond centerToleranceM', nominal({ receiverOffsetXyM: [h.receiver.centerToleranceM + 0.002, 0] }), 'receiver.center'],
  ['a receiver that leaves before the giver has withdrawn', nominal({ receiverLeavesAtTick: 200 }), 'receiver.stay'],
  ['a prop resting outside the margin', nominal({ propOffsetXyM: [h.receiver.region.halfExtentM[0]! - h.payload.radiusM + 0.001, 0] }), 'giver.insideMargin'],
])('JNT04: %s gives exactly one violation, by its clause', (_, stream, clause) => { expect(scoreHandoff(h, stream).violations).toEqual([{ propId: 'cup-1', clause }]); });
test('two handoffs in one stream are scored separately', () => { expect(scoreHandoff(h, twoCycles()).handoffs.map(x => x.propId)).toEqual(['cup-1', 'cup-2']); });
test('a stream cut before the withdrawal leaves the later clauses not_run, never pass', () => {
  const r = scoreHandoff(h, nominal().slice(0, 150)); expect(r.complete).toBe(false);
  expect(r.handoffs[0]!.clauses.filter(c => c.clause === 'giver.withdrawal' || c.clause === 'receiver.stay').map(c => [c.status, c.reason])).toEqual([['not_run', 'stream_incomplete'], ['not_run', 'stream_incomplete']]);
});
test('a stream with a missing tick, and an empty stream, are incomplete', () => { for (const s of [nominal().filter(x => x.tick !== 120), []]) expect(scoreHandoff(h, s).complete).toBe(false); });

// ---- beyond the brief: the rules Task 8 and Task 10 lean on ----
test('the first failing clause blocks the later ones (P10), and a second static-receiver handoff is ready from the start', () => {
  const c = scoreHandoff(h, nominal({ receiverOffsetXyM: [h.receiver.centerToleranceM + 0.002, 0] })).handoffs[0]!.clauses;
  expect(c[0]).toMatchObject({ status: 'fail', limit: h.receiver.centerToleranceM }); expect(c.slice(1).every(x => x.status === 'not_run' && x.reason === 'blocked_by:receiver.center')).toBe(true);
  const two = scoreHandoff(h, twoCycles()); expect(two.complete).toBe(true); expect(two.violations).toEqual([]); expect(two.handoffs[1]!.steps).toMatchObject({ receiver_ready: h.receiver.atRest.holdTicks - 1, place: 500, receipt: 534, depart_allowed: 700 });
});
test('place counts a prop held on the tick before the open command, as in the recorded joint stream', () => {
  const s = scoreHandoff(h, nominal().map(x => x.tick >= 100 ? { ...x, gripper: { ...x.gripper, heldPropIds: [] } } : x));
  expect(s.handoffs.map(x => [x.propId, x.steps.place, x.steps.release_observed])).toEqual([['cup-1', 100, 110]]); expect(s.violations).toEqual([]);
});
test('a prop outside the margin is not_run while its release deadline lies beyond the stream end; decided, it fails and leaves complete false (R15)', () => {
  const s = nominal({ propOffsetXyM: [0.061, 0] }), deadline = 100 + h.transfer.releaseTimeoutTicks;
  const cut = scoreHandoff(h, s.slice(0, deadline)); expect(cut.violations).toEqual([]); expect(cut.complete).toBe(false);
  expect(cut.handoffs[0]!.clauses.find(c => c.clause === 'giver.insideMargin')).toMatchObject({ status: 'not_run', reason: 'stream_incomplete' });
  const full = scoreHandoff(h, s); expect(full.violations).toEqual([{ propId: 'cup-1', clause: 'giver.insideMargin' }]); expect(full.handoffs[0]!.steps.depart_allowed).toBeNull(); expect(full.complete).toBe(false);
  expect(scoreHandoff(h, s.slice(0, deadline + 1)).violations).toEqual([{ propId: 'cup-1', clause: 'giver.insideMargin' }]);
});
// ---- fix round 1: non-finite data never passes, no handoff is incomplete, the release timeout runs from place (R16) ----
type Rx = NonNullable<HandoffTickSample['receiver']>;
const withReceiver = (s: HandoffTickSample[], ticks: number[], f: (r: Rx) => Rx) => s.map(x => ticks.includes(x.tick) ? { ...x, receiver: f(x.receiver!) } : x);
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
test('the review probe: a NaN tray top at tick 9 and 5 cm off until tick 100 fails receiver.topHeight', () => {
  const s = scoreHandoff(h, withReceiver(withReceiver(nominal(), [9], r => ({ ...r, topZM: NaN })), range(10, 100), r => ({ ...r, topZM: TOP + 0.05 })));
  expect(s.violations).toEqual([{ propId: 'cup-1', clause: 'receiver.topHeight' }]); expect(s.handoffs[0]!.clauses[2]).toMatchObject({ status: 'fail', tick: 9, reason: 'non_finite' });
});
test.each([
  ['centre x NaN', 50, (r: Rx): Rx => ({ ...r, centerXyM: [NaN, 0] }), 'receiver.center'],
  ['yaw Infinity', 50, (r: Rx): Rx => ({ ...r, yawRad: Infinity }), 'receiver.yaw'],
  ['top NaN', 50, (r: Rx): Rx => ({ ...r, topZM: NaN }), 'receiver.topHeight'],
  ['linear speed NaN', 50, (r: Rx): Rx => ({ ...r, linearMps: NaN }), 'receiver.atRest'],
  ['angular speed -Infinity', 5, (r: Rx): Rx => ({ ...r, angularRadps: -Infinity }), 'receiver.atRest'],
  ['top NaN after receipt', 200, (r: Rx): Rx => ({ ...r, topZM: NaN }), 'receiver.stay'],
])('a receiver %s at tick %i is a non_finite fail by its clause, never a pass', (_, tick, f, clause) => {
  const s = scoreHandoff(h, withReceiver(nominal(), [tick], f)); expect(s.violations).toEqual([{ propId: 'cup-1', clause }]);
  expect(s.handoffs[0]!.clauses.find(c => c.clause === clause)).toMatchObject({ status: 'fail', tick, reason: 'non_finite' });
});
test('a non-finite prop position is a non_finite fail of giver.insideMargin', () => {
  const s = scoreHandoff(h, nominal().map(x => x.tick === 120 ? { ...x, props: x.props.map(p => ({ ...p, xyzM: [0, NaN, Z] as [number, number, number] })) } : x));
  expect(s.violations).toEqual([{ propId: 'cup-1', clause: 'giver.insideMargin' }]); expect(s.handoffs[0]!.clauses[5]).toMatchObject({ status: 'fail', tick: 120, reason: 'non_finite' });
});
test('restingInsideMargin is false for a non-finite centre or prop', () => {
  expect([restingInsideMargin(h, [NaN, 0], { xyzM: [0, 0, Z], onReceiver: true, held: false }), restingInsideMargin(h, [0, 0], { xyzM: [Infinity, 0, Z], onReceiver: true, held: false }), restingInsideMargin(h, [0, 0], { xyzM: [0, NaN, Z], onReceiver: true, held: false })]).toEqual([false, false, false]);
});
test('a stream in which no handoff was scored is incomplete', () => {
  const s = scoreHandoff(h, nominal().map(x => ({ ...x, gripper: { ...x.gripper, commandedOpen: false } }))); expect(s.handoffs).toEqual([]); expect(s.complete).toBe(false);
});
test('R16: giver.hold counts from place, so a receipt more than releaseTimeoutTicks after the open command fails', () => {
  expect(scoreHandoff(h, nominal()).handoffs[0]!.clauses.find(c => c.clause === 'giver.hold')).toMatchObject({ status: 'pass', measured: 34, limit: h.transfer.releaseTimeoutTicks });
  const landsAt = 100 + h.transfer.releaseTimeoutTicks - h.transfer.holdTicks + 2, s = scoreHandoff(h, nominal().map(x => x.tick < landsAt ? { ...x, props: x.props.map(p => ({ ...p, onReceiver: false })) } : x));
  expect(s.handoffs[0]!.steps).toMatchObject({ release_observed: landsAt, receipt: 100 + h.transfer.releaseTimeoutTicks + 1 }); expect(s.violations).toEqual([{ propId: 'cup-1', clause: 'giver.hold' }]);
});
test('restingInsideMargin: on the receiver, released, and radiusM + comMarginM inside the region edge', () => {
  const edge = h.receiver.region.halfExtentM[0]! - h.payload.radiusM - h.transfer.comMarginM, at = (x: number, o = {}) => restingInsideMargin(h, [0.01, 0], { xyzM: [0.01 + x, 0, Z], onReceiver: true, held: false, ...o });
  expect([at(edge - 1e-6), at(edge + 1e-6), at(0, { held: true }), at(0, { onReceiver: false })]).toEqual([true, false, false, false]);
});

const opts = { mount: { originM: [1, 2, 0] as [number, number, number], yawRad: Math.PI / 2 }, trayInDrive: { xyM: [0.1, 0] as [number, number], topZM: 0.4 }, supportId: 'tray', openM: 0.085, withdrawalEndRad: [0, 0, 0, 0, 0, 0], reachTolRad: 0.01 };
const recordsFixture: WorldEvidenceRecord[] = [0, 1, 2, 3, 4].map(tick => ({
  snapshot: { tick, robots: [{ robotId: 'amr-1', poseDriveMap: [1, 1.9, Math.PI / 2], bodyVelocity: [0.003, -0.01], pose3d: { z: 0.1, roll: 0, pitch: 0 } }],
    arms: [{ armId: 'arm-1', positionsRad: [0, 0, 0, 0, 0.005, tick ? 0 : 0.5], velocitiesRadS: [0, 0, 0, 0, 0, 0], collisionIds: [], gripper: { openingM: 0.08, heldPropIds: tick ? [] : ['cup-1'] } }],
    props: [{ propId: 'cup-1', position: [1.01, 2, 0.55], quaternionXyzw: [0, 0, 0, 1], restingOn: tick ? 'tray' : null }] },
  command: tick ? { targetTick: tick, velocities: [], actorUpdates: [], gripperTargets: [{ armId: 'arm-1', openingM: 0.085 }] } : undefined,
  interactions: [],
}) as unknown as WorldEvidenceRecord);
const withoutArmsAt = (rs: WorldEvidenceRecord[], tick: number) => rs.map(r => r.snapshot.tick === tick ? { ...r, snapshot: { ...r.snapshot, arms: undefined } } : r) as WorldEvidenceRecord[];
test('worldStreamSamples reports the tick and field it could not read', () => { expect(worldStreamSamples(withoutArmsAt(recordsFixture, 3), opts).gaps).toEqual([{ tick: 3, field: 'arms' }]); });
test('worldStreamSamples maps the robot, gripper, arm and props into the station frame', () => {
  const { samples, gaps } = worldStreamSamples(recordsFixture, opts), [a, b] = samples;
  expect(gaps).toEqual([]); expect(samples.map(s => s.tick)).toEqual([0, 1, 2, 3, 4]);
  expect(a!.gripper).toEqual({ commandedOpen: false, heldPropIds: ['cup-1'] }); expect(a!.armAtWithdrawalEnd).toBe(false); expect(a!.props[0]!.onReceiver).toBe(false);
  const r = b!.receiver!; expect([r.centerXyM[0], r.centerXyM[1], r.yawRad, r.topZM, r.linearMps, r.angularRadps].map(v => +v.toFixed(9))).toEqual([0, 0, 0, 0.5, 0.003, 0.01]);
  expect(b!.gripper.commandedOpen).toBe(true); expect(b!.armAtWithdrawalEnd).toBe(true);
  expect(b!.props.map(p => [p.propId, ...p.xyzM.map(v => +v.toFixed(9)), p.onReceiver])).toEqual([['cup-1', 0, -0.01, 0.55, true]]);
});
/** A deep copy of a fixture record whose numbers the test may null out, as JSON does with NaN. */
type Spoilable = { snapshot: { robots: { bodyVelocity: unknown[]; poseDriveMap: unknown[]; pose3d: unknown }[]; arms: { positionsRad: unknown[] }[]; props: { position: unknown[] }[] }; command: { gripperTargets: { openingM: unknown }[] } };
test.each([
  ['bodyVelocity', (r: Spoilable) => { r.snapshot.robots[0].bodyVelocity = [null, null]; }, 'robots'],
  ['poseDriveMap', (r: Spoilable) => { r.snapshot.robots[0].poseDriveMap = [1, null, 0]; }, 'robots'],
  ['pose3d.z', (r: Spoilable) => { r.snapshot.robots[0].pose3d = { z: null, roll: 0, pitch: 0 }; }, 'robots'],
  ['positionsRad', (r: Spoilable) => { r.snapshot.arms[0].positionsRad = [0, 0, null, 0, 0, 0]; }, 'arms'],
  ['a prop position', (r: Spoilable) => { r.snapshot.props[0].position = [null, 2, 0.55]; }, 'props'],
  ['the gripper target', (r: Spoilable) => { r.command.gripperTargets[0].openingM = null; }, 'command.gripperTargets'],
])('worldStreamSamples: a null (serialised NaN) %s is a gap, never 0', (_, spoil, field) => {
  const rs = recordsFixture.map(r => r.snapshot.tick === 2 ? JSON.parse(JSON.stringify(r)) as WorldEvidenceRecord : r); spoil(rs[2] as unknown as Spoilable);
  const { samples, gaps } = worldStreamSamples(rs, opts); expect(gaps).toEqual([{ tick: 2, field }]); expect(samples.map(x => x.tick)).toEqual([0, 1, 3, 4]);
});
