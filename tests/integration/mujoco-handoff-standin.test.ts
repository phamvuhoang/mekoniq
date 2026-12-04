// A0 Task 12 (HIF04): campaign handoff-standin-v1 on the real MuJoCo 3.17.0 (.venv-mujoco). Runs 1-11 (nominal, eight directions at centerToleranceM, ±topHeightToleranceM) conform to the
// handoff interface; run 12 (a lateral miss past the region's half width) fails its first place with RELEASE_NOT_ON_RECEIVER and skips the rest. No tolerance is set here: all come from the interface.
import { afterEach, describe, expect, test } from 'vitest';
import campaign from '../../robotics/simulation-mujoco/campaigns/handoff-standin-v1.json';
import { runStandinCampaign } from '../../packages/lab-runtime/src/v2/armtask/campaign';
import { readArmCellFixture } from '../../packages/lab-runtime/src/v2/armtask/fixture';
import { writeArtifact } from '../support/joint-handoff';
import { mujocoGateway, mujocoReady, mujocoRoot, mujocoTemp, mujocoWorkers, removeMujocoDirs } from '../support/mujoco-arm';

const cell = readArmCellFixture(mujocoRoot);
afterEach(async () => { expect(mujocoWorkers()).toEqual([]); await removeMujocoDirs(); });

describe.skipIf(!mujocoReady)('handoff-standin-v1 on the real MuJoCo arm', () => {
  test('HIF04: runs 1 to 11 conform, run 12 fails the way it must', async () => {
    const { runtime } = await mujocoGateway(), started = Date.now(), r = await runStandinCampaign({ runtime, directory: await mujocoTemp('standin-'), campaign, cell });
    console.log('HIF04', JSON.stringify({ seconds: (Date.now() - started) / 1000, maxPlaceOffsetM: r.maxPlaceOffsetM, cases: r.cases.map((c) => ({ id: c.id, offsetM: c.offsetM, envelope: c.envelope, verdict: c.verdict, reasons: c.reasons,
      jobs: c.armTask.jobs.map((j) => [j.jobId, j.status, j.reasonCode, j.endedTick, j.place?.offsetFromStationM ?? null]), collisions: c.armTask.collisions,
      clauses: c.armTask.handoffs.map((h) => [h.propId, h.steps, h.clauses.map((x) => [x.clause, x.status, x.measured, x.limit])]) })) }));
    expect(r.cases.map((c) => [c.id, c.verdict, c.reasons])).toEqual(r.cases.map((c) => [c.id, 'pass', []]));
    expect(r.cases[11]!.armTask.jobs.map((j) => [j.jobId, j.status, j.reasonCode])).toEqual([['pick-1', 'completed', null], ['place-1', 'failed', 'RELEASE_NOT_ON_RECEIVER'], ['pick-2', 'skipped', null], ['place-2', 'skipped', null]]);
    expect(r.maxPlaceOffsetM).toBeLessThanOrEqual(cell.handoff.giver.placeToleranceM); writeArtifact('handoff-standin-v1.json', r);
  }, 3_600_000);
});
