// A0 Task 11 (ARS04-ARS07): MJ-ARM-PP01 through the flag-on MuJoCo provider's dispatcher (navigation2d/readiness.ts simulationFactory) on the real MuJoCo 3.17.0 (.venv-mujoco): two contact-grip
// cycles onto the receiver stand-in, every handoff clause passing, repeatable by seed; slippery pads and a killed worker end the run with the job outcomes of T-D28 and no resend; nothing of the AMR
// is created; the grip and release block equals the joint path's; cancel returns the engine slot. Fault variants are runtime options set here in code, never request fields.
import { afterEach, describe, expect, test } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadOracleProfile } from '../../packages/lab-runtime/src/v2/algorithm/checker';
import { readArmCellFixture } from '../../packages/lab-runtime/src/v2/armtask/fixture';
import { armTaskProgramSet } from '../../packages/lab-runtime/src/v2/armtask/plant';
import type { ArmTaskReportV1 } from '../../packages/lab-runtime/src/v2/armtask/report';
import type { ArmTaskView } from '../../packages/lab-runtime/src/v2/armtask/runner';
import { ARM_ONLY_SET_ID } from '../../packages/lab-runtime/src/v2/capabilities';
import type { RunReport } from '../../packages/lab-runtime/src/v2/report';
import type { RunManifestInput, RunView, ScenarioRun } from '../../packages/lab-runtime/src/v2/scenario-runner';
import { spawnMujocoWorker } from '../../packages/lab-runtime/src/v2/simulation3d/worker-client';
import type { SpawnOptions } from '../../packages/lab-runtime/src/v2/navigation2d/worker-client';
import { jointReport, writeArtifact } from '../support/joint-handoff';
import { killMujocoWorkers, mujocoGateway, mujocoProcessScope, mujocoReady, mujocoRoot, mujocoTemp, mujocoWorkers, removeMujocoDirs, type MujocoGateway } from '../support/mujoco-arm';

const cell = readArmCellFixture(mujocoRoot), oracle = loadOracleProfile().profile.mujocoArm!;
type Report = RunReport & { armTask: ArmTaskReportV1 };
const runs: ScenarioRun[] = [];
afterEach(async () => { for (const r of runs.splice(0)) await r.close().catch(() => {}); expect(mujocoWorkers()).toEqual([]); await removeMujocoDirs(); });
const input = (seed: number): RunManifestInput => ({ project: cell.project, scenarioId: 'MJ-ARM-PP01', scenarioRevision: 1, seed, mode: 'simulation', access: 'simulated', backendSetId: ARM_ONLY_SET_ID, sourceCommit: 'test-commit' });
/** A run through the provider's dispatcher with only mujoco_arm enabled; `spawn` is a protocol seam of the runner (never a request field), used here to count the step requests. */
async function open(gw: MujocoGateway, seed = 7, spawn?: (o: SpawnOptions) => ReturnType<typeof spawnMujocoWorker>) {
  const directory = join(await mujocoTemp('mj-armtask-'), 'run');
  const run = mujocoProcessScope.observeRun(await gw.sim.simulationFactory(input(seed), { directory, catalog: gw.sim.catalog, enabledBackends: ['mujoco_arm'], ...spawn ? { spawn } : {} } as never));
  runs.push(run); return { run, directory };
}
const act = (r: ScenarioRun, kind: string, payload: object = {}) => r.snapshot().then((v) => r.action({ actionId: `${kind}-${v.run.runRevision}`, expectedRevision: v.run.runRevision, kind, payload }));
const at = (v: RunView) => v.armTask as ArmTaskView;
async function finish(run: ScenarioRun) { let v = await run.start(); while (v.run.status === 'running') v = await act(run, 'step', { ticks: 3000 }); return { view: v, report: await run.report() as Report }; }
/** The last telemetry position of each cup (map frame): the pose a cup had when it left the cell. */
const finalProps = (r: Report) => Object.fromEntries(r.telemetry.samples.filter((s) => s.entityId.startsWith('cup-')).map((s) => [s.entityId, (s.observed as { positionM: number[] }).positionM]));
async function runArmTask(gw: MujocoGateway, seed: number) {
  const { run } = await open(gw, seed), started = Date.now(), { view, report } = await finish(run);
  const seconds = (Date.now() - started) / 1000; await run.close();
  return { view, armTask: report.armTask, finalPropXyzM: finalProps(report), seconds };
}
/** The runner's spawn seam with a count of the step requests sent to the engine. */
const countingSpawn = () => { let steps = 0; return { steps: () => steps, spawn: async (o: SpawnOptions) => { const w = await spawnMujocoWorker(o); return new Proxy(w, { get: (t, k) => k === 'request' ? (r: { op: string }) => { if (r.op === 'step') steps++; return t.request(r as never); } : Reflect.get(t, k, t) }); } }; };
const table = (a: ArmTaskReportV1) => ({ jobs: a.jobs.map((j) => [j.jobId, j.status, j.reasonCode, j.acceptedTick, j.endedTick, j.grip, j.place]), steps: a.handoffs.map((h) => [h.propId, h.steps]),
  clauses: a.handoffs.flatMap((h) => h.clauses.map((c) => [h.propId, c.clause, c.status, c.measured, c.limit, c.tick, c.reason])), tracking: a.tracking, collisions: a.collisions, receiver: a.receiver });

describe.skipIf(!mujocoReady)('MJ-ARM-PP01 on the real MuJoCo arm', () => {
  test('ARS04: MJ-ARM-PP01 completes two contact-grip cycles onto the stand-in; a second run of the same seed repeats', async () => {
    const gw = await mujocoGateway(), [a, b] = [await runArmTask(gw, 7), await runArmTask(gw, 7)];
    console.log('ARS04', JSON.stringify({ seconds: [a.seconds, b.seconds], tick: [a.view.tick, b.view.tick], final: a.finalPropXyzM, ...table(a.armTask) }));
    expect(a.view.run.status).toBe('completed'); expect(a.armTask.jobs.every((j) => j.status === 'completed')).toBe(true); expect(a.armTask.plant).toEqual({ id: 'mujoco_arm', engineVersion: '3.17.0', grip: 'contact' });
    for (const j of a.armTask.jobs.filter((j) => j.program === 'cup-pick')) expect(j.grip).toMatchObject({ objectPresent: true });
    // every clause of both handoffs passes (none merely not_run), and each handoff reached depart_allowed
    expect(a.armTask.handoffs.map((h) => h.propId)).toEqual(['cup-1', 'cup-2']);
    for (const h of a.armTask.handoffs) { expect(h.clauses.filter((c) => c.status !== 'pass')).toEqual([]); expect(h.steps.depart_allowed).not.toBeNull(); }
    for (const j of a.armTask.jobs.filter((j) => j.program === 'cup-place')) { expect(j.place).toMatchObject({ restingOn: 'tray', insideMargin: true }); expect(j.place!.offsetFromStationM!).toBeLessThanOrEqual(cell.handoff.giver.placeToleranceM); }
    expect(a.armTask.collisions).toEqual({ disallowedContacts: 0, sweepHits: 0 }); expect(a.armTask.jobs.map((j) => [j.jobId, j.status, j.endedTick])).toEqual(b.armTask.jobs.map((j) => [j.jobId, j.status, j.endedTick]));
    expect(a.finalPropXyzM).toEqual(b.finalPropXyzM); expect(Object.keys(a.finalPropXyzM).sort()).toEqual(['cup-1', 'cup-2']);
    expect(at(a.view).props.map((p) => p.at)).toEqual(['collected', 'collected']); expect(a.armTask.tracking).not.toBeNull();
    expect(a.armTask).toMatchObject({ calibration: 'not_calibrated', provenance: 'assumed', accepted: false, receiver: { offsetM: [0, 0, 0], envelope: 'inside' } });
    // R7: the report schema is closed, so the summary sits beside it
    writeArtifact('arm-task-nominal.json', { report: a.armTask, completedJobs: a.armTask.jobs.filter((j) => j.status === 'completed').length, endTick: a.view.tick,
      maxPlaceOffsetM: Math.max(...a.armTask.jobs.filter((j) => j.program === 'cup-place').map((j) => j.place!.offsetFromStationM!)) });
  }, 600_000);

  // SPEC FINDING (A0 ARS05): on the real engine low pad friction never yields GRIP_NOT_FORMED (see docs/implementation/arm-track/status-a0.md); expected red until the spec is decided.
  test('ARS05: slippery pads fail the pick with GRIP_NOT_FORMED although the program completed, and skip the place', async () => {
    const gw = await mujocoGateway({ padFrictionOverride: 0.01 }), { run } = await open(gw), { view, report } = await finish(run);
    console.log('ARS05 slip', JSON.stringify({ tick: view.tick, attention: view.attention, ...table(report.armTask) }));
    expect(view.run.status).toBe('needs_attention');
    expect(report.armTask.jobs.map((j) => [j.jobId, j.status, j.reasonCode])).toEqual([['pick-1', 'failed', 'GRIP_NOT_FORMED'], ['place-1', 'skipped', null], ['pick-2', 'skipped', null], ['place-2', 'skipped', null]]);
    expect(report.armTask.jobs[0]!.grip).toMatchObject({ objectPresent: false }); expect(report.armTask.jobs[1]!.commandId).toBeNull(); // the place was never sent
    expect(view.attention).toEqual([expect.objectContaining({ reason: 'GRIP_NOT_FORMED', subjectId: 'pick-1' })]);
  }, 600_000);

  // What holds with slippery pads whatever the failure code (ruling R17): the pick does not complete, the run waits for a person, no later job is ever sent and nothing reaches the engine after the end.
  test.each([0.01, 0.1])('ARS05 safety: with pad friction %s the pick does not complete, the place is never sent and nothing is resent', async (friction) => {
    const gw = await mujocoGateway({ padFrictionOverride: friction }), counter = countingSpawn(), { run } = await open(gw, 7, counter.spawn), { view, report } = await finish(run);
    console.log('ARS05 safety', friction, JSON.stringify({ tick: view.tick, steps: counter.steps(), attention: view.attention, jobs: report.armTask.jobs.map((j) => [j.jobId, j.status, j.reasonCode, j.commandId !== null]) }));
    expect(view.run.status).toBe('needs_attention'); expect(report.armTask.jobs[0]!.status).not.toBe('completed');
    expect(report.armTask.jobs.slice(1).map((j) => [j.jobId, j.status, j.commandId])).toEqual([['place-1', 'skipped', null], ['pick-2', 'skipped', null], ['place-2', 'skipped', null]]);
    expect(view.attention).toEqual([expect.objectContaining({ subjectId: 'pick-1' })]);
    const sent = counter.steps(); await expect(act(run, 'step', { ticks: 10 })).rejects.toThrow('RUN_FINISHED'); expect(counter.steps()).toBe(sent); expect(mujocoWorkers()).toEqual([]);
  }, 600_000);

  test('ARS05: a killed worker leaves the running job unknown, nothing is resent and no worker replaces it', async () => {
    const gw = await mujocoGateway(), counter = countingSpawn(), steps = counter.steps;
    const { run, directory } = await open(gw, 7, counter.spawn);
    let v = await run.start();
    while (!(at(v).jobs[0]!.status === 'running' && v.tick >= 60)) v = await act(run, 'step', { ticks: 5 });
    expect(mujocoWorkers()).toHaveLength(1); expect(killMujocoWorkers(directory)).toHaveLength(1);
    v = await act(run, 'step', { ticks: 10 }); const sent = steps();
    console.log('ARS05 kill', JSON.stringify({ tick: v.tick, steps: sent, attention: v.attention, jobs: at(v).jobs }));
    expect(v.run.status).toBe('needs_attention'); expect(at(v).jobs.map((j) => [j.jobId, j.status])).toEqual([['pick-1', 'unknown'], ['place-1', 'skipped'], ['pick-2', 'skipped'], ['place-2', 'skipped']]);
    expect(at(v).armLatched).toBe(true); expect(v.attention[0]).toMatchObject({ reason: 'WORKER_LOST', subjectId: 'pick-1' });
    await expect(act(run, 'step', { ticks: 10 })).rejects.toThrow('RUN_FINISHED'); expect(steps()).toBe(sent); expect(mujocoWorkers()).toEqual([]);
    const report = await run.report() as Report; expect(report.armTask.jobs[0]).toMatchObject({ status: 'unknown', reasonCode: 'WORKER_LOST' });
    await run.close();
    // the slot is back: a new run opens and its engine starts
    const next = await open(gw); expect((await next.run.start()).run.status).toBe('running'); expect(mujocoWorkers()).toHaveLength(1);
  }, 600_000);

  test('ARS06: the run starts with only mujoco_arm enabled and creates nothing of the AMR', async () => {
    const gw = await mujocoGateway();
    expect(gw.sim.enabledBackends).toEqual(['mujoco_arm']);
    const ready = await gw.sim.readinessChecks!({ scenarioId: 'MJ-ARM-PP01', backendSetId: ARM_ONLY_SET_ID, project: cell.project }, new AbortController().signal);
    expect(ready.filter((c) => c.status !== 'ready')).toEqual([]);
    const { run, directory } = await open(gw), v = await run.start();
    expect(v.run.backends).toEqual(['mujoco_arm']); expect(v.entities).toEqual([]); expect(mujocoWorkers()).toHaveLength(1);
    const stepped = await act(run, 'step', { ticks: 100 }); expect(stepped.run.status).toBe('running'); expect(mujocoWorkers()).toHaveLength(1);
    const files = readdirSync(directory, { recursive: true }).map(String);
    expect(files.filter((f) => /mobile|navigation/i.test(f))).toEqual([]); expect(files).toContain(join('mujoco-arm', 'bundle', 'arm-cell-scene.json'));
    const report = await run.report() as Report;
    expect(new Set(report.telemetry.samples.map((s) => s.providerId))).toEqual(new Set(['mujoco_arm'])); expect(report.manifest.backends.map((b) => b.id)).toEqual(['mujoco_arm']);
  }, 600_000);

  test('ARS07: the contact block equals the joint path\'s, field by field', async () => {
    const joint = JSON.parse(readFileSync(process.env.LAB_A0_JOINT_REPORT ?? await jointReport(), 'utf8'));
    expect(armTaskProgramSet(cell, oracle).contact).toEqual(joint.manifest.armProgram.programs.contact);
  }, 900_000);

  test('cancel releases the engine slot', async () => {
    const gw = await mujocoGateway(), a = await open(gw);
    await a.run.start(); await act(a.run, 'step', { ticks: 50 });
    expect((await act(a.run, 'cancel')).run.status).toBe('cancelled'); expect(mujocoWorkers()).toEqual([]);
    const b = await open(gw); expect((await b.run.start()).run.status).toBe('running'); expect(mujocoWorkers()).toHaveLength(1);
  }, 600_000);
});
