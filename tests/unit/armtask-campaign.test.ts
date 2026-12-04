// A0 Task 12 (HIF04): the handoff-standin-v1 campaign as cases (offsets as multiples of the interface's own numbers) and the verdict of one case from its arm task report.
// A conform case needs every job completed, both handoffs reaching depart_allowed with every clause pass (R18: not_run never passes), places inside placeToleranceM and no contact;
// the fail_release case needs the first place failed RELEASE_NOT_ON_RECEIVER, the later jobs skipped and the offset outside the envelope.
import { expect, test } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import campaign from '../../robotics/simulation-mujoco/campaigns/handoff-standin-v1.json';
import { judgeStandinCase, runStandinCampaign, standinCases, type StandinCase } from '../../packages/lab-runtime/src/v2/armtask/campaign';
import { readArmCellFixture } from '../../packages/lab-runtime/src/v2/armtask/fixture';
import type { ArmTaskReportV1 } from '../../packages/lab-runtime/src/v2/armtask/report';
import { HANDOFF_CLAUSES } from '../../packages/lab-runtime/src/v2/simulation3d/handoff-score';

const cell = readArmCellFixture(resolve('robotics/simulation-mujoco')), h = cell.handoff;
const job = (jobId: string, program: 'cup-pick' | 'cup-place', propId: string, status: string, reasonCode: string | null = null, offset = 0.008) => ({ jobId, program, programHash: 'a'.repeat(64), propId,
  commandId: status === 'skipped' ? null : `r:${jobId}`, acceptedTick: 1, endedTick: 2, status, reasonCode, ticks: 1, seconds: 0.02,
  grip: program === 'cup-pick' ? { openingM: 0.079, objectPresent: true, liftM: 0.15, maxSlipM: 0.003 } : null,
  place: program === 'cup-place' && status === 'completed' ? { restingOn: 'tray', insideMargin: true, relativeMps: 0.006, holdTicks: 200, offsetFromStationM: offset } : null });
const handoff = (propId: string) => ({ propId, steps: { receiver_ready: 10, place: 455, release_observed: 460, receipt: 484, giver_withdrawn: 655, depart_allowed: 655 },
  clauses: HANDOFF_CLAUSES.map((clause) => ({ clause, promise: clause.startsWith('giver') ? 'P-G' : 'P-R', status: 'pass', measured: 0, limit: 1, tick: 10, reason: null })) });
/** A report of four completed jobs and two passing handoffs (the fields the judge reads, the rest shaped as the schema). */
const report = (envelope: 'inside' | 'outside_envelope' = 'inside') => ({ schemaVersion: 1, documentType: 'arm-task-report', runId: 'r', scenario: { id: 'MJ-ARM-PP01', revision: 1, hash: 'b'.repeat(64) }, seed: 7,
  plant: { id: 'mujoco_arm', engineVersion: '3.17.0', grip: 'contact' }, identity: { sceneDigest: 'c'.repeat(64), programsDigest: 'd'.repeat(64), handoffInterfaceDigest: h.digest, fixture: { id: 'arm-cell-v1', revision: 1 } },
  receiver: { offsetM: [0, 0, 0], envelope, presentFromTick: 0, readyTick: 10 },
  jobs: [job('pick-1', 'cup-pick', 'cup-1', 'completed'), job('place-1', 'cup-place', 'cup-1', 'completed'), job('pick-2', 'cup-pick', 'cup-2', 'completed'), job('place-2', 'cup-place', 'cup-2', 'completed')],
  cycles: [], tracking: null, collisions: { disallowedContacts: 0, sweepHits: 0 }, handoffs: [handoff('cup-1'), handoff('cup-2')], calibration: 'not_calibrated', provenance: 'assumed', accepted: false }) as unknown as ArmTaskReportV1;
const conform: StandinCase = { id: 'run-01', offsetM: [0, 0, 0], expect: 'conform' }, failRelease: StandinCase = { id: 'run-12', offsetM: [0, 0.12, 0], expect: 'fail_release' };
const released = () => { const r = report('outside_envelope'); r.jobs[1] = job('place-1', 'cup-place', 'cup-1', 'failed', 'RELEASE_NOT_ON_RECEIVER') as never; for (const k of [2, 3]) r.jobs[k] = { ...r.jobs[k]!, status: 'skipped', commandId: null };
  r.handoffs = [{ ...r.handoffs[0]!, steps: { ...r.handoffs[0]!.steps, receipt: null, giver_withdrawn: null, depart_allowed: null } }]; return r; };

test('twelve cases: nominal, eight directions at the centre tolerance, two heights, one lateral miss', () => {
  const c = standinCases(campaign, h); expect(c.map((x) => x.id)).toEqual(Array.from({ length: 12 }, (_, i) => `run-${String(i + 1).padStart(2, '0')}`));
  expect(c[0]!.offsetM).toEqual([0, 0, 0]); for (const x of c.slice(1, 9)) { expect(Math.hypot(x.offsetM[0], x.offsetM[1])).toBeCloseTo(h.receiver.centerToleranceM, 12); expect(x.offsetM[2]).toBe(0); }
  expect(c.slice(9, 11).map((x) => x.offsetM[2])).toEqual([h.receiver.topHeightToleranceM, -h.receiver.topHeightToleranceM]); expect(Math.abs(c[11]!.offsetM[1])).toBeGreaterThan(h.receiver.region.halfExtentM[1]);
  expect(c.map((x) => x.expect)).toEqual([...Array(11).fill('conform'), 'fail_release']);
});

test('the eight radial offsets lie inside the envelope (never past centerToleranceM by rounding) and point in eight distinct directions', () => {
  const c = standinCases(campaign, h).slice(1, 9);
  for (const x of c) expect(Math.hypot(x.offsetM[0], x.offsetM[1])).toBeLessThanOrEqual(h.receiver.centerToleranceM);
  expect(new Set(c.map((x) => Math.round(Math.atan2(x.offsetM[1], x.offsetM[0]) * 180 / Math.PI))).size).toBe(8);
});

test('a campaign document that is not exactly the shape is refused', () => {
  const doc = () => structuredClone(campaign) as Record<string, unknown> & { runs: Record<string, unknown>[] };
  const bad = [(d: ReturnType<typeof doc>) => { d.accepted = true; }, (d: ReturnType<typeof doc>) => { d.extra = 1; }, (d: ReturnType<typeof doc>) => { d.runs[1]!.id = 'run-01'; },
    (d: ReturnType<typeof doc>) => { d.runs[1]!.offset = { kind: 'radial', angleDeg: 30, ofCenterTolerance: 1 }; }, (d: ReturnType<typeof doc>) => { d.runs[0]!.offset = { kind: 'twist' }; },
    (d: ReturnType<typeof doc>) => { d.runs[9]!.offset = { kind: 'height', ofTopHeightTolerance: Number.NaN }; }, (d: ReturnType<typeof doc>) => { d.runs[11]!.expect = 'pass'; }, (d: ReturnType<typeof doc>) => { d.runs = []; }];
  for (const f of bad) { const d = doc(); f(d); expect(() => standinCases(d, h)).toThrow(/^STANDIN_CAMPAIGN_INVALID/); }
});

test('judge: a conform case with one failed clause fails; a fail_release case that completed fails', () => {
  expect(judgeStandinCase(conform, report(), h)).toEqual({ verdict: 'pass', reasons: [] });
  const one = report(); one.handoffs[1]!.clauses[4]!.status = 'fail';
  expect(judgeStandinCase(conform, one, h)).toEqual({ verdict: 'fail', reasons: [`HANDOFF_CLAUSE_NOT_PASS: cup-2 ${HANDOFF_CLAUSES[4]} fail`] });
  expect(judgeStandinCase(failRelease, report('outside_envelope'), h)).toEqual({ verdict: 'fail', reasons: ['PLACE_1_NOT_RELEASE_NOT_ON_RECEIVER: place-1 completed null', 'LATER_JOB_NOT_SKIPPED: pick-2 completed', 'LATER_JOB_NOT_SKIPPED: place-2 completed'] });
  expect(judgeStandinCase(failRelease, released(), h)).toEqual({ verdict: 'pass', reasons: [] });
});

test.each([
  ['a clause not_run (R18: missing data never passes)', (r: ArmTaskReportV1) => { r.handoffs[0]!.clauses[10]!.status = 'not_run'; }, `HANDOFF_CLAUSE_NOT_PASS: cup-1 ${HANDOFF_CLAUSES[10]} not_run`],
  ['the second handoff missing', (r: ArmTaskReportV1) => { r.handoffs.pop(); }, 'HANDOFF_MISSING: cup-2'],
  ['a handoff that never reached depart_allowed', (r: ArmTaskReportV1) => { r.handoffs[0]!.steps.depart_allowed = null; }, 'HANDOFF_NOT_DEPARTED: cup-1'],
  ['a job not completed', (r: ArmTaskReportV1) => { r.jobs[3]!.status = 'unknown'; r.jobs[3]!.reasonCode = 'WORKER_LOST'; }, 'JOB_NOT_COMPLETED: place-2 unknown WORKER_LOST'],
  ['a place past placeToleranceM', (r: ArmTaskReportV1) => { r.jobs[1]!.place!.offsetFromStationM = h.giver.placeToleranceM + 1e-6; }, `PLACE_OFFSET_EXCEEDED: place-1 ${h.giver.placeToleranceM + 1e-6} > ${h.giver.placeToleranceM}`],
  ['a place with no offset', (r: ArmTaskReportV1) => { r.jobs[3]!.place = null; }, 'PLACE_OFFSET_MISSING: place-2'],
  ['a disallowed contact', (r: ArmTaskReportV1) => { r.collisions.disallowedContacts = 1; }, 'COLLISIONS: 1 disallowed contacts, 0 sweep hits'],
  ['an offset outside the envelope', (r: ArmTaskReportV1) => { r.receiver.envelope = 'outside_envelope'; }, 'RECEIVER_OUTSIDE_ENVELOPE'],
  ['no jobs', (r: ArmTaskReportV1) => { r.jobs = []; }, 'NO_JOBS'],
  ['another interface', (r: ArmTaskReportV1) => { r.identity.handoffInterfaceDigest = 'e'.repeat(64); }, `HANDOFF_INTERFACE_MISMATCH: ${'e'.repeat(64)}`],
] as const)('judge: a conform case fails on %s', (_, edit, reason) => {
  const r = report(); edit(r); const v = judgeStandinCase(conform, r, h); expect(v.verdict).toBe('fail'); expect(v.reasons).toContain(reason);
});

test('judge: a fail_release case fails when the offset was inside the envelope or the release failed another way', () => {
  const inside = released(); inside.receiver.envelope = 'inside'; expect(judgeStandinCase(failRelease, inside, h)).toEqual({ verdict: 'fail', reasons: ['RECEIVER_INSIDE_ENVELOPE'] });
  const other = released(); other.jobs[1]!.reasonCode = 'ARM_COLLISION'; expect(judgeStandinCase(failRelease, other, h).reasons).toEqual(['PLACE_1_NOT_RELEASE_NOT_ON_RECEIVER: place-1 failed ARM_COLLISION']);
});

test('only the fail_release case gets the outside-envelope seam: a conform case past the envelope is refused by the runner\'s own admission', async () => {
  // a runtime whose python does not exist: admission runs at creation, before any worker; a case that got past it fails later, at start, on the missing interpreter
  const runtime = { python: '/nonexistent/python', workerRoot: resolve('robotics/simulation-mujoco'), schemaDir: resolve('packages/contracts/schemas'), lockDigest: '0'.repeat(64), engineVersion: '3.17.0' } as never;
  const one = (expect: string) => ({ ...structuredClone(campaign), runs: [{ id: 'run-x', offset: { kind: 'radial', angleDeg: 0, ofCenterTolerance: 1.5 }, expect }] });
  const dir = await mkdtemp(join(tmpdir(), 'standin-seam-'));
  try {
    await expect(runStandinCampaign({ runtime, directory: join(dir, 'conform'), campaign: one('conform'), cell })).rejects.toThrow(/^ARM_TASK_RECEIVER_OFFSET_OUT_OF_ENVELOPE/);
    const past = await runStandinCampaign({ runtime, directory: join(dir, 'release'), campaign: one('fail_release'), cell }).then(() => null, (e: Error) => e.message);
    expect(past).not.toBeNull(); expect(past).not.toMatch(/ARM_TASK_RECEIVER_OFFSET_OUT_OF_ENVELOPE/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
