// A0 ARS05, the spec-literal grip injection (ruling R24): slippery pads (pad friction 0.01) on the real MuJoCo 3.17.0 must fail the pick with GRIP_NOT_FORMED and skip the place. Kept alone in its own
// file and A0 suite (`ars-mujoco-grip`) so this expected-red test fails ARS05 only; the code-independent ARS05 safety, the kill test and ARS04/06/07 stay in mujoco-arm-task.test.ts.
import { afterEach, describe, expect, test } from 'vitest';
import { join } from 'node:path';
import { readArmCellFixture } from '../../packages/lab-runtime/src/v2/armtask/fixture';
import type { ArmTaskReportV1 } from '../../packages/lab-runtime/src/v2/armtask/report';
import { ARM_ONLY_SET_ID } from '../../packages/lab-runtime/src/v2/capabilities';
import type { RunReport } from '../../packages/lab-runtime/src/v2/report';
import type { ScenarioRun } from '../../packages/lab-runtime/src/v2/scenario-runner';
import { mujocoGateway, mujocoProcessScope, mujocoReady, mujocoRoot, mujocoTemp, mujocoWorkers, removeMujocoDirs } from '../support/mujoco-arm';

const cell = readArmCellFixture(mujocoRoot);
type Report = RunReport & { armTask: ArmTaskReportV1 };
const runs: ScenarioRun[] = [];
afterEach(async () => { for (const r of runs.splice(0)) await r.close().catch(() => {}); expect(mujocoWorkers()).toEqual([]); await removeMujocoDirs(); });
const act = (r: ScenarioRun, kind: string, payload: object = {}) => r.snapshot().then((v) => r.action({ actionId: `${kind}-${v.run.runRevision}`, expectedRevision: v.run.runRevision, kind, payload }));
const table = (a: ArmTaskReportV1) => ({ jobs: a.jobs.map((j) => [j.jobId, j.status, j.reasonCode, j.acceptedTick, j.endedTick, j.grip, j.place]), steps: a.handoffs.map((h) => [h.propId, h.steps]),
  clauses: a.handoffs.flatMap((h) => h.clauses.map((c) => [h.propId, c.clause, c.status, c.measured, c.limit, c.tick, c.reason])), tracking: a.tracking, collisions: a.collisions, receiver: a.receiver });

describe.skipIf(!mujocoReady)('MJ-ARM-PP01 grip injection on the real MuJoCo arm', () => {
  // SPEC FINDING (A0 ARS05): on the real engine low pad friction never yields GRIP_NOT_FORMED (see docs/implementation/arm-track/status-a0.md); expected red until the spec is decided.
  test('ARS05: slippery pads fail the pick with GRIP_NOT_FORMED although the program completed, and skip the place', async () => {
    const gw = await mujocoGateway({ padFrictionOverride: 0.01 }), directory = join(await mujocoTemp('mj-armtask-'), 'run');
    const run = mujocoProcessScope.observeRun(await gw.sim.simulationFactory({ project: cell.project, scenarioId: 'MJ-ARM-PP01', scenarioRevision: 1, seed: 7, mode: 'simulation', access: 'simulated', backendSetId: ARM_ONLY_SET_ID, sourceCommit: 'test-commit' },
      { directory, catalog: gw.sim.catalog, enabledBackends: ['mujoco_arm'] } as never)); runs.push(run);
    let view = await run.start(); while (view.run.status === 'running') view = await act(run, 'step', { ticks: 3000 });
    const report = await run.report() as Report;
    console.log('ARS05 slip', JSON.stringify({ tick: view.tick, attention: view.attention, ...table(report.armTask) }));
    expect(view.run.status).toBe('needs_attention');
    expect(report.armTask.jobs.map((j) => [j.jobId, j.status, j.reasonCode])).toEqual([['pick-1', 'failed', 'GRIP_NOT_FORMED'], ['place-1', 'skipped', null], ['pick-2', 'skipped', null], ['place-2', 'skipped', null]]);
    expect(report.armTask.jobs[0]!.grip).toMatchObject({ objectPresent: false }); expect(report.armTask.jobs[1]!.commandId).toBeNull(); // the place was never sent
    expect(view.attention).toEqual([expect.objectContaining({ reason: 'GRIP_NOT_FORMED', subjectId: 'pick-1' })]);
  }, 600_000);
});
