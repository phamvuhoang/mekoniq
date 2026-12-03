// A0 Task 6: static conformance of both sides of the joint fixture to handoff interface v1 (spec §7.4, HIF02 receiver, HIF03 giver) and the lab-handoff CLI.
import { afterEach, beforeAll, expect, test } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { readArmCellFixture, type ArmCellFixture } from '../../packages/lab-runtime/src/v2/armtask/fixture';
import { checkGiverConformance, checkReceiverConformance, fromStation, jointStationMount, jointWorldFiles, type HandoffInterfaceV1, type HandoffIssue, type JointWorldFiles, type StationMount } from '../../packages/lab-runtime/src/v2/simulation3d/handoff-interface';
import { readWorldFixture } from '../../packages/lab-runtime/src/v2/simulation3d/world-scene';
import { solvePose, XARM6_SI } from '../../packages/lab-runtime/src/v2/models/arm-kinematics';

const root = resolve('robotics/simulation-mujoco'), fx = join(root, 'fixtures'), JOINT = 'coffee-delivery-cell-v1';
let cell: ArmCellFixture, h: HandoffInterfaceV1, mount: StationMount, world: JointWorldFiles;
beforeAll(async () => { cell = readArmCellFixture(root); h = cell.handoff; mount = cell.standin.mount; const w = await readWorldFixture(root, JOINT); world = jointWorldFiles(w.scene, w.files); });
const dirs: string[] = [];
afterEach(async () => { for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true }); });
const codes = (i: HandoffIssue[]) => i.map(x => x.code);
type Policy = { dock: Record<string, unknown> };
const withDock = (patch: Record<string, unknown>) => { const p = structuredClone(world.policy) as Policy; Object.assign(p.dock, patch); return p; };
/** The link's collision shapes moved by `v` in the link frame (the link's children stay where they are). */
const moveLink = (id: string, v: number[]) => { const m = structuredClone(world.mobilePhysical) as { links: { id: string; collision: { pose: { xyzM: number[] } }[] }[] };
  for (const c of m.links.find(l => l.id === id)!.collision) c.pose.xyzM = c.pose.xyzM.map((x, i) => x + v[i]!); return m; };
const withWaypoint = (name: string, f: (q: number[]) => number[]): JointWorldFiles => { const p = structuredClone(world.programs);
  p.programs.waypoints[name] = f([...p.programs.waypoints[name]!]); return { ...world, programs: p }; };
/** The TCP at the centre of a body box (arm base frame), with the place orientation. */
const poseAtCentreOf = (id: string) => { const b = h.receiver.body.find(x => x.id === id)!, c = fromStation(mount, b.minM.map((v, i) => (v + b.maxM[i]!) / 2));
  return { position: c, quaternionXyzw: JSON.parse(Buffer.from(world.programsBytes).toString('utf8')).targets.place.quaternionXyzw as number[] }; };

test('the joint fixture conforms on both sides', () => {
  expect(checkReceiverConformance(h, mount, world)).toEqual([]);
  expect(checkGiverConformance(h, mount, world, cell.programsBytes)).toEqual([]);
});
test('the station mount derived from the joint world is the arm cell\'s', () => {
  const m = jointStationMount(world);
  expect(m.yawRad).toBeCloseTo(mount.yawRad, 12); m.originM.forEach((v, i) => expect(v).toBeCloseTo(mount.originM[i]!, 12));
});
test('HIF02: a wider yaw tolerance in the policy exceeds the centre tolerance', () => {
  // The brief expects the centre code alone; at yaw 0.05 rad the upper tray and the lower body also leave their boxes (widened for 0.02 rad), so the body code is reported too.
  const i = checkReceiverConformance(h, mount, { ...world, policy: withDock({ yawToleranceRad: 0.05 }) });
  expect([...new Set(codes(i))]).toEqual(['RECEIVER_CENTER_TOLERANCE_EXCEEDED', 'RECEIVER_BODY_OUTSIDE']);
  expect(codes(checkReceiverConformance(h, mount, { ...world, policy: withDock({ xyToleranceM: 0.011 }) }))).toEqual(['RECEIVER_CENTER_TOLERANCE_EXCEEDED']);
});
test('HIF02: a rod pushed 0.2 m outwards leaves its body box', () => {
  const i = checkReceiverConformance(h, mount, { ...world, mobilePhysical: moveLink('support-left/rod', [0, 0.2, 0]) });
  expect(i.map(x => [x.code, x.detail])).toEqual([['RECEIVER_BODY_OUTSIDE', 'support-left/rod']]);
});
test('HIF02: the other receiver codes', () => {
  const one = (w: Partial<JointWorldFiles>, ih = h) => codes(checkReceiverConformance(ih, mount, { ...world, ...w }));
  expect(one({ policy: { ...(world.policy as object), supportId: 'amr-1/tray-9' } })).toEqual(['RECEIVER_SUPPORT_MISSING']);
  expect(one({ policy: withDock({ holdTicks: 9 }) })).toEqual(['RECEIVER_REST_LOOSER']);
  expect(one({ policy: withDock({ maxLinearMps: 0.02 }) })).toEqual(['RECEIVER_REST_LOOSER']);
  expect(one({}, { ...h, receiver: { ...h.receiver, topHeightM: h.receiver.topHeightM + 0.002 } })).toEqual(['RECEIVER_TOP_HEIGHT_OUT']);
  expect(one({}, { ...h, receiver: { ...h.receiver, region: { halfExtentM: [0.21, 0.1] } } })).toEqual(['RECEIVER_REGION_NOT_CONTAINED']);
  const p = structuredClone(world.policy) as { dock: { poseDriveMap: number[] } }; p.dock.poseDriveMap[0] += 0.001;
  expect(one({ policy: p })).toContain('RECEIVER_DOCK_POSE_MISMATCH');
});
test('HIF03: a shifted place waypoint', () => {
  expect(codes(checkGiverConformance(h, mount, withWaypoint('place', q => q.map((v, k) => k === 0 ? v + 0.05 : v)), cell.programsBytes))).toContain('GIVER_PLACE_MISMATCH');
});
test('HIF03: a withdrawal waypoint inside the upper tray', () => {
  const r = solvePose(XARM6_SI, poseAtCentreOf('upper-tray'), { q: world.programs.programs.waypoints.placeApproach! }); expect(r.ok).toBe(true); const q = (r as { q: number[] }).q;
  const i = checkGiverConformance(h, mount, withWaypoint('placeApproach', () => q), cell.programsBytes);
  expect(i.map(x => [x.code, x.detail])).toContainEqual(['GIVER_SWEEP_HITS_BODY', 'upper-tray']);
  // the gripper sits inside the box at the waypoint itself (the box is in the right place in the arm base frame)
  expect(i).toContainEqual({ code: 'GIVER_SWEEP_HITS_BODY', detail: 'upper-tray', clause: expect.stringContaining('high -> placeApproach: gripper COLLISION at 1,') });
});
test('HIF03: the other giver codes', () => {
  expect(codes(checkGiverConformance({ ...h, giver: { ...h.giver, withdrawal: ['high', 'home'] } }, mount, world, cell.programsBytes))).toEqual(['GIVER_WITHDRAWAL_MISMATCH']);
  expect(codes(checkGiverConformance(h, mount, { ...world, policy: { ...(world.policy as object), receiver: { maxRelativeMps: 0.02, holdTicks: 25, comMarginM: 0.005 } } }, cell.programsBytes))).toEqual(['GIVER_RECEIPT_LOOSER']);
  expect(codes(checkGiverConformance(h, mount, world, Buffer.concat([cell.programsBytes, Buffer.from(' ')])))).toEqual(['GIVER_PROGRAMS_DIFFER']);
});
test('the CLI exits 0 on the committed fixtures and 1 on a tampered policy', async () => {
  const cli = (...a: string[]) => spawnSync(process.execPath, ['scripts/lab-handoff.mjs', ...a], { encoding: 'utf8', timeout: 120_000 });
  const iface = join(fx, 'arm-cell-v1', 'handoff-interface.json'), ok = cli('check', '--interface', iface, '--world', join(fx, JOINT));
  expect(ok.status, ok.stderr).toBe(0); expect(JSON.parse(ok.stdout)).toEqual({ ok: true, issues: [], interfaceDigest: h.digest });
  const r = await mkdtemp(join(tmpdir(), 'lab-handoff-')); dirs.push(r);
  for (const id of [JOINT, 'xarm6-g2-v1']) await cp(join(fx, id), join(r, 'fixtures', id), { recursive: true });
  const pf = join(r, 'fixtures', JOINT, 'handoff-policy.json'), p = JSON.parse(readFileSync(pf, 'utf8')); p.dock.yawToleranceRad = 0.05; writeFileSync(pf, JSON.stringify(p, null, 2) + '\n');
  const bad = cli('check', '--interface', iface, '--world', join(r, 'fixtures', JOINT)), out = JSON.parse(bad.stdout);
  expect(bad.status).toBe(1); expect(out.ok).toBe(false);
  expect(out.issues.map((i: HandoffIssue) => i.code)).toEqual(expect.arrayContaining(['HANDOFF_SOURCE_HASH_MISMATCH', 'RECEIVER_CENTER_TOLERANCE_EXCEEDED']));
  expect(cli('check', '--interface', iface).status).toBe(2);
  expect(cli('check', '--interface', join(r, 'missing.json'), '--world', join(fx, JOINT)).status).toBe(2);
});
