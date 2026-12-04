// A0 Task 10 (ARS03, part of ARS05, Review Focus 1 and 2): the arm task runner on the mock plant. Jobs are CellCommands sent once each; their outcome comes from the plant's evidence and the
// receipt the runner scores live against HandoffInterfaceV1; the first failed or unknown job ends the run and the rest are skipped; cancel while holding never releases.
import { afterEach, describe, expect, test } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { readArmCellFixture } from '../../packages/lab-runtime/src/v2/armtask/fixture';
import { mockArmTaskPlant, type ArmTaskPlant } from '../../packages/lab-runtime/src/v2/armtask/plant';
import { createArmTaskRun, type ArmTaskProviders, type ArmTaskView } from '../../packages/lab-runtime/src/v2/armtask/runner';
import type { ArmTaskReportV1 } from '../../packages/lab-runtime/src/v2/armtask/report';
import { validateArmTaskReport } from '../../packages/lab-runtime/src/v2/navigation2d/contracts';
import { createScenarioRun, type RunManifestInput, type RunView, type ScenarioRun } from '../../packages/lab-runtime/src/v2/scenario-runner';
import { scenarioRegistry, type ScenarioDefinition } from '../../packages/lab-runtime/src/v2/scenario-registry';
import { hashJson } from '../../packages/lab-runtime/src/v2/hash';
import type { RunReport } from '../../packages/lab-runtime/src/v2/report';
import type { CellAdapter } from '../../packages/cell-adapters/src/contract';

const cell = readArmCellFixture(resolve('robotics/simulation-mujoco')), PP01 = scenarioRegistry.get('ARM-PP01')!;
const dirs: string[] = [], runs: ScenarioRun[] = [];
afterEach(async () => { for (const r of runs.splice(0)) await r.close().catch(() => {}); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'armtask-')); dirs.push(d); return join(d, 'run'); };
const base: RunManifestInput = { project: cell.project, scenarioId: 'ARM-PP01', scenarioRevision: 1, seed: 42, mode: 'mock', access: 'simulated', backendSetId: 'mock-arm', sourceCommit: 'test' };
const open = async (over: Partial<ArmTaskProviders> = {}, input: Partial<RunManifestInput> = {}) => { const r = await createArmTaskRun({ ...base, ...input }, { directory: tmp(), enabledBackends: ['mock_arm'], ...over }); runs.push(r); return r; };
const variant = (armTask: Partial<NonNullable<ScenarioDefinition['armTask']>>, o: Partial<ScenarioDefinition> = {}): Pick<ArmTaskProviders, 'scenarios'> => ({ scenarios: new Map([['ARM-PP01', { ...PP01, ...o, armTask: { ...PP01.armTask!, ...armTask } }]]) });
const act = (r: ScenarioRun, kind: string, payload: object = {}) => r.snapshot().then((v) => r.action({ actionId: `${kind}-${v.run.runRevision}`, expectedRevision: v.run.runRevision, kind, payload }));
const step = (r: ScenarioRun, ticks: number) => act(r, 'step', { ticks });
type Report = RunReport & { armTask: ArmTaskReportV1 };
async function finish(r: ScenarioRun) { let v = await r.start(); while (v.run.status === 'running') v = await step(r, 500); return { view: v, report: await r.report() as Report }; }
const at = (v: RunView) => v.armTask as ArmTaskView;
const jobs = (x: ArmTaskReportV1) => x.jobs.map((j) => [j.jobId, j.status, j.reasonCode]);
const stripRunId = (x: ArmTaskReportV1) => JSON.parse(JSON.stringify(x).replaceAll(x.runId, 'RUN')) as unknown;
/** The test seam (never set by the gateway): the mock plant, counting the commands it receives; `grip:false` makes a completed pick report objectPresent:false. */
function seam(o: { grip?: false } = {}) {
  let sent = 0, closed = 0, plant: ArmTaskPlant | undefined;
  const mockPlant: typeof mockArmTaskPlant = (c, s, ctx) => {
    const p = mockArmTaskPlant(c, s, ctx), a = p.adapter;
    const adapter: CellAdapter = { describe: () => a.describe(), execute: (cmd) => { sent++; return a.execute(cmd); }, cancel: (id) => a.cancel(id), observe: (l) => a.observe(l),
      reconcile: async (id) => { const r = await a.reconcile(id); return o.grip === false && r.status === 'completed' && 'objectPresent' in r.evidence ? { ...r, evidence: { ...r.evidence, objectPresent: false } } : r; } };
    plant = { ...p, adapter, close: (reason) => { closed++; return p.close(reason); } }; return plant;
  };
  return { mockPlant, sent: () => sent, closed: () => closed, plant: () => plant! };
}

describe('ARM-PP01 on the mock plant', () => {
  test('ARS03: two cycles complete, and a second run of the same seed gives the same report', async () => {
    const [a, b] = [await finish(await open()), await finish(await open())];
    expect(a.view.run.status).toBe('completed'); expect(jobs(a.report.armTask)).toEqual([['pick-1', 'completed', null], ['place-1', 'completed', null], ['pick-2', 'completed', null], ['place-2', 'completed', null]]);
    expect(a.report.armTask.handoffs).toHaveLength(2); expect(at(a.view).props.map((p) => p.at)).toEqual(['collected', 'collected']); expect(a.view.tick).toBeLessThan(4000);
    expect(hashJson(stripRunId(a.report.armTask))).toBe(hashJson(stripRunId(b.report.armTask)));
    expect(a.report.armTask).toMatchObject({ calibration: 'not_calibrated', provenance: 'assumed', accepted: false, plant: { id: 'mock_arm', engineVersion: null, grip: 'commanded_mock' } });
    // R6: every clause of both nominal handoffs passes (none is not_run), and each place job carries what its receipt measured
    for (const h of a.report.armTask.handoffs) expect(h.clauses.filter((c) => c.status !== 'pass')).toEqual([]);
    for (const j of a.report.armTask.jobs.filter((j) => j.program === 'cup-place')) { expect(j.place).toMatchObject({ restingOn: 'tray', insideMargin: true }); expect(j.place!.offsetFromStationM!).toBeLessThanOrEqual(cell.handoff.giver.placeToleranceM); }
    for (const j of a.report.armTask.jobs.filter((j) => j.program === 'cup-pick')) expect(j.grip).toMatchObject({ objectPresent: true, openingM: 0 });
    expect(a.report.armTask.jobs.map((j) => j.commandId)).toEqual(['pick-1', 'place-1', 'pick-2', 'place-2'].map((id) => `${a.report.armTask.runId}:${id}`));
    expect(a.report.armTask.cycles.map((c) => [c.propId, c.pickJobId, c.placeJobId])).toEqual([['cup-1', 'pick-1', 'place-1'], ['cup-2', 'pick-2', 'place-2']]);
    expect(a.report.armTask.collisions).toEqual({ disallowedContacts: 0, sweepHits: 0 }); expect(a.report.armTask.tracking).toBeNull();
    expect(a.report.armTask.receiver).toEqual({ offsetM: [0, 0, 0], envelope: 'inside', presentFromTick: 0, readyTick: cell.handoff.receiver.atRest.holdTicks });
    for (const h of a.report.armTask.handoffs) expect(h.steps.receiver_ready).toBe(a.report.armTask.receiver.readyTick);
    expect(a.report).toMatchObject({ outcome: { status: 'completed', served: '0' }, workload: [], entities: [] }); expect(a.view.coffee).toBeNull();
    expect(Object.keys(a.report.telemetry.sampleCounts).sort()).toEqual(['arm-1', 'cup-1', 'cup-2']);
  });
  test('the report validates against arm-task-report-v1 and names no order, table or robot', async () => {
    const { report } = await finish(await open()), text = JSON.stringify(report.armTask);
    expect(validateArmTaskReport(report.armTask)).toEqual({ ok: true, value: report.armTask });
    for (const word of ['order', 'table', 'robotId']) expect(text).not.toContain(word);
    expect(validateArmTaskReport({ ...report.armTask, orderId: 'x' }).ok).toBe(false); expect(validateArmTaskReport({ ...report.armTask, accepted: true }).ok).toBe(false);
  });
  test('feed waits for a free support and an idle, empty gripper', async () => {
    const r = await open(); let v = await r.start(), placed1: number | null = null, fed2: number | null = null;
    while (v.run.status === 'running') {
      v = await step(r, 1); const x = at(v);
      expect(x.props.filter((p) => p.at === 'support').length).toBeLessThanOrEqual(1);
      if (placed1 === null && x.jobs[1]!.status === 'completed') placed1 = v.tick;
      if (fed2 === null && x.props[1]!.at === 'support') fed2 = v.tick;
      if (x.props[1]!.at !== 'absent') expect(x.jobs[1]!.status).toBe('completed');
    }
    expect(v.run.status).toBe('completed'); expect(placed1).not.toBeNull(); expect(fed2).toBe(placed1! + 1);
  });
  test('a grip that did not form fails the pick and skips the rest', async () => {
    const s = seam({ grip: false }), { view, report } = await finish(await open({ mockPlant: s.mockPlant }));
    expect(jobs(report.armTask)).toEqual([['pick-1', 'failed', 'GRIP_NOT_FORMED'], ['place-1', 'skipped', null], ['pick-2', 'skipped', null], ['place-2', 'skipped', null]]);
    expect(view.run.status).toBe('needs_attention'); expect(view.attention).toEqual([{ reason: 'GRIP_NOT_FORMED', subjectId: 'pick-1', tick: report.armTask.jobs[0]!.endedTick }]);
    expect(s.sent()).toBe(1); expect(report.armTask.jobs.slice(1).every((j) => j.commandId === null)).toBe(true);
  });
  test('an absent receiver: the place is never sent and fails after waitTicks', async () => {
    const s = seam(), { view, report } = await finish(await open({ mockPlant: s.mockPlant, ...variant({ receiver: { presentFromTick: 8000, waitTicks: 100, collect: true } }) }));
    expect(jobs(report.armTask)).toEqual([['pick-1', 'completed', null], ['place-1', 'failed', 'RECEIVER_NOT_READY'], ['pick-2', 'skipped', null], ['place-2', 'skipped', null]]);
    const place = report.armTask.jobs[1]!; expect(place.commandId).toBeNull(); expect(place.acceptedTick).toBeNull(); expect(place.endedTick! - report.armTask.jobs[0]!.endedTick!).toBe(100);
    expect(at(view).props[0]!.at).toBe('held'); expect(s.sent()).toBe(1); expect(view.run.status).toBe('needs_attention'); expect(report.armTask.receiver.readyTick).toBeNull();
    expect(s.plant().arm.state.gripper).toBe('closed');
  });
  test('a receiver present from a later tick is waited for, and the run still completes with every clause passing', async () => {
    const { view, report } = await finish(await open(variant({ receiver: { presentFromTick: 300, waitTicks: 500, collect: true } })));
    expect(view.run.status).toBe('completed'); expect(report.armTask.receiver.readyTick).toBe(300 + cell.handoff.receiver.atRest.holdTicks - 1);
    expect(report.armTask.jobs[1]!.acceptedTick).toBeGreaterThanOrEqual(report.armTask.receiver.readyTick!);
    for (const h of report.armTask.handoffs) expect(h.steps.receiver_ready).toBe(report.armTask.receiver.readyTick);
    for (const h of report.armTask.handoffs) expect(h.clauses.filter((c) => c.status !== 'pass')).toEqual([]);
  });
  test('cancel while the cup is held sends no release and leaves the job unknown', async () => {
    const s = seam(), r = await open({ mockPlant: s.mockPlant }); let v = await r.start();
    while (at(v).jobs[1]!.status !== 'running') v = await step(r, 1);
    v = await step(r, 20); expect(at(v).props[0]!.at).toBe('held'); const sent = s.sent();
    v = await act(r, 'cancel'); expect(v.run.status).toBe('cancelled'); expect(at(v).armLatched).toBe(true);
    const report = await r.report() as Report;
    expect(jobs(report.armTask)).toEqual([['pick-1', 'completed', null], ['place-1', 'unknown', 'RUN_CANCELLED'], ['pick-2', 'skipped', null], ['place-2', 'skipped', null]]);
    expect(s.plant().arm.state.gripper).toBe('closed'); expect(s.plant().arm.state.holding).toBe('cup-1'); expect(s.sent()).toBe(sent);
    await expect(step(r, 1)).rejects.toThrow('INVALID_STATE:RUN_FINISHED');
  });
  // F6: "no release on close" holds for every way a run ends mid-place, not only cancel: the cup stays held, nothing more is sent, the job is unknown and the plant is closed (its slot freed)
  test.each([['close', 'RUN_CLOSED'], ['holdForReclaim', 'RECLAIMED']] as const)('%s while the cup is held sends no release, leaves the job unknown and closes the plant', async (how, code) => {
    const s = seam(), r = await open({ mockPlant: s.mockPlant }); let v = await r.start();
    while (at(v).jobs[1]!.status !== 'running') v = await step(r, 1);
    v = await step(r, 20); expect(at(v).props[0]!.at).toBe('held'); const sent = s.sent(); expect(s.closed()).toBe(0);
    if (how === 'close') await r.close(); else { v = await r.holdForReclaim!(); expect(v.run.status).toBe('needs_attention'); expect(at(v).armLatched).toBe(true); }
    // a closed run serves no report (RUN_CLOSED), so its settled jobs are read from the runner's own job table
    const settled = how === 'close' ? (r as unknown as { jobs: { jobId: string; status: string; reasonCode: string | null }[] }).jobs.map((j) => [j.jobId, j.status, j.reasonCode]) : jobs((await r.report() as Report).armTask);
    expect(settled).toEqual([['pick-1', 'completed', null], ['place-1', 'unknown', code], ['pick-2', 'skipped', null], ['place-2', 'skipped', null]]);
    expect(s.plant().arm.state.gripper).toBe('closed'); expect(s.plant().arm.state.holding).toBe('cup-1'); expect(s.sent()).toBe(sent); expect(s.closed()).toBe(1);
    if (how === 'holdForReclaim') { await expect(step(r, 1)).rejects.toThrow(); expect(s.sent()).toBe(sent); }
  });
  test('maxTicks ends the run with the running job unknown', async () => {
    const { view, report } = await finish(await open(variant({ receiver: { presentFromTick: 0, waitTicks: 50, collect: true } }, { maxTicks: 100 })));
    expect(jobs(report.armTask)).toEqual([['pick-1', 'unknown', 'ARM_TASK_MAX_TICKS'], ['place-1', 'skipped', null], ['pick-2', 'skipped', null], ['place-2', 'skipped', null]]);
    expect(view.attention).toEqual([{ reason: 'ARM_TASK_MAX_TICKS', subjectId: 'pick-1', tick: 100 }]); expect(view.tick).toBe(100);
  });
  test('a place whose cup was never picked is skipped and never sent', async () => {
    const s = seam(), t = PP01.armTask!, { view, report } = await finish(await open({ mockPlant: s.mockPlant, ...variant({ jobs: [t.jobs[1]!, t.jobs[0]!] }) }));
    expect(jobs(report.armTask)).toEqual([['place-1', 'skipped', 'ARM_TASK_PICK_NOT_COMPLETED'], ['pick-1', 'skipped', null]]); expect(s.sent()).toBe(0);
    expect(view.run.status).toBe('needs_attention'); expect(view.attention[0]).toMatchObject({ reason: 'ARM_TASK_PICK_NOT_COMPLETED', subjectId: 'place-1' });
  });
  test('an action is answered once per actionId and checks the expected revision', async () => {
    const r = await open(); const v0 = await r.start(), a = { actionId: 'once', expectedRevision: v0.run.runRevision, kind: 'step', payload: { ticks: 3 } };
    const v1 = await r.action(a); expect(await r.action(a)).toEqual(v1); expect(v1.tick).toBe(3);
    await expect(r.action({ ...a, payload: { ticks: 4 } })).rejects.toThrow('ACTION_CONFLICT'); await expect(r.action({ ...a, actionId: 'stale' })).rejects.toThrow('REVISION_CONFLICT');
    expect(r.pulse()).toEqual({ tick: 3, paused: false, runRevision: v1.run.runRevision });
  });
});

describe('createArmTaskRun refusals', () => {
  test('refuses a wrong set, mode or revision', async () => {
    await expect(open({}, { mode: 'simulation' })).rejects.toThrow('MODE_BACKEND_MISMATCH');
    await expect(open({ enabledBackends: [] })).rejects.toThrow('BACKEND_EXECUTION_DISABLED');
    await expect(open({}, { scenarioRevision: 2 })).rejects.toThrow('SCENARIO_REVISION_MISMATCH');
    await expect(open({}, { seed: -1 })).rejects.toThrow('INVALID_SEED');
    await expect(open({}, { backendSetId: 'mock-default' })).rejects.toThrow('SCENARIO_UNSUPPORTED_BY_SET');
  });
  test('refuses a scenario without armTask, a request field of another runner, a reclaim and an offset outside the envelope', async () => {
    await expect(open({}, { scenarioId: 'FD01' })).rejects.toThrow('ARM_TASK_SCOPE_INVALID');
    await expect(open({}, { worldExperimentId: 'cup-nudge-v1' as never })).rejects.toThrow('ARM_TASK_SCOPE_INVALID');
    await expect(open({ reclaimOnly: true })).rejects.toThrow('RECOVERY_CHECKPOINT_MISSING');
    await expect(open({}, { armTask: { receiverOffsetM: [0.05, 0, 0] } })).rejects.toThrow('ARM_TASK_RECEIVER_OFFSET_OUT_OF_ENVELOPE');
    await expect(open({}, { project: { ...cell.project, entities: [] } })).rejects.toThrow('ARM_TASK_ARM_MISSING');
  });
  test('only a campaign may run outside the envelope, and the report says so', async () => {
    const r = await open({ outsideEnvelope: true }, { armTask: { receiverOffsetM: [0.12, 0, 0] } }); await r.start();
    expect(at(await r.snapshot()).receiver).toEqual({ present: true, ready: false, offsetM: [0.12, 0, 0], envelope: 'outside_envelope' });
    expect((await r.report() as Report).armTask.receiver.envelope).toBe('outside_envelope');
  });
  test('the business runner refuses an armTask scenario instead of completing it at tick 0', async () => {
    await expect(createScenarioRun(base, { directory: tmp(), enabledBackends: ['mock_arm'] })).rejects.toThrow('ARM_TASK_RUNNER_REQUIRED');
  });
});
