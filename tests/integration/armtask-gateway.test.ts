// A0 Task 11: arm task runs through the HTTP gateway on the mock (no MuJoCo). Health lists the arm sets, ARM-PP01 and the server-side scenario groups; ARM-PP01 on mock-arm runs to completed
// and serves its arm task report; an offset outside the handoff envelope is refused at creation (never clipped, no run left behind); BV01 and FD01 run as before.
import { afterEach, expect, test } from 'vitest';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { startLabGateway, type LabGateway } from '../../packages/lab-runtime/src/gateway';
import { readArmCellFixture } from '../../packages/lab-runtime/src/v2/armtask/fixture';
import { statusOf } from '../../packages/lab-runtime/src/v2/gateway';
import type { ArmTaskReportV1 } from '../../packages/lab-runtime/src/v2/armtask/report';
import { coffeeProject, restaurant } from '../support/lab-v2';
import { completionTick, writeArtifact } from '../support/joint-handoff';
import type { RunReport } from '../../packages/lab-runtime/src/v2/report';

const cell = readArmCellFixture(resolve('robotics/simulation-mujoco')), hash = 'a'.repeat(64), origin = 'http://127.0.0.1:4175';
const gateways: LabGateway[] = [], dirs: string[] = [];
afterEach(async () => { for (const g of gateways.splice(0)) await g.close(); for (const d of dirs.splice(0)) await rm(d, { force: true, recursive: true }); });
const post = (url: string, headers: Record<string, string>, body: unknown) => fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
async function gateway(v2: { armTaskWorkerRoot?: string } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'armtask-gw-')); dirs.push(directory);
  const g = await startLabGateway({ port: 0, directory, sourceCommit: 'test-commit', schemaHash: hash, v2: { enabledBackends: ['mock_amr', 'mock_coffee', 'mock_arm'], ...v2 } }); gateways.push(g);
  const r = await post(g.url + '/lab/v2/sessions', { Origin: origin, 'Content-Type': 'application/json' }, { token: g.issuePairingToken() }); expect(r.status).toBe(201);
  const owner = { Origin: origin, 'Content-Type': 'application/json', Cookie: r.headers.get('set-cookie')!.split(';')[0]!, 'X-CSRF-Token': (await r.json() as { csrfToken: string }).csrfToken };
  return { g, directory, owner };
}
const request = (over: object = {}) => ({ project: cell.project, scenarioId: 'ARM-PP01', scenarioRevision: 1, seed: 42, mode: 'mock', backendSetId: 'mock-arm', access: 'simulated', runtimeIdentity: { sourceCommit: 'test-commit', schemaHash: hash }, ...over });
/** create, start and step (3000-tick actions) until the run leaves running; returns the final view and the served report */
async function runToEnd(g: LabGateway, owner: Record<string, string>, body: object) {
  const created = await post(g.url + '/lab/v2/runs', owner, body); expect(created.status).toBe(201);
  let view = await created.json() as { run: { id: string; status: string; runRevision: number }; tick: number };
  const url = `${g.url}/lab/v2/runs/${view.run.id}`;
  const act = async (kind: string, payload: object) => { const r = await post(url + '/actions', owner, { actionId: `${kind}-${view.run.runRevision}`, expectedRevision: view.run.runRevision, kind, payload }); expect(r.status).toBe(200); view = await r.json() as typeof view; };
  await act('start', {});
  for (let i = 0; i < 40 && view.run.status === 'running'; i++) await act('step', { ticks: 3000 });
  return { view, report: await (await fetch(url + '/report', { headers: owner })).json() as Pick<RunReport, 'outcome' | 'businessEvents'> & { armTask?: ArmTaskReportV1 } };
}

test('health lists the arm sets, the arm scenario and its group', async () => {
  const { g } = await gateway();
  const h = await (await fetch(g.url + '/lab/v2/health')).json() as { scenarioIds: string[]; scenarioGroups: Record<string, string>; backendSets: { id: string }[] };
  expect(h.scenarioIds).toContain('ARM-PP01'); expect(h.scenarioIds).not.toContain('MJ-ARM-PP01');
  expect(h.scenarioGroups['ARM-PP01']).toBe('arm'); expect(h.scenarioGroups.BV01).toBe('joint'); expect(h.scenarioGroups.FD01).toBe('serve');
  expect(h.backendSets.map(s => s.id)).toContain('mock-arm');
  expect(Object.keys(h.scenarioGroups)).toEqual(h.scenarioIds); // one group per offered scenario, nothing else
});

test('ARM-PP01 runs to completed through the HTTP API and serves the arm task report', async () => {
  const { g, owner } = await gateway();
  const readiness = await post(g.url + '/lab/v2/readiness', owner, { scenarioId: 'ARM-PP01', backendSetId: 'mock-arm', project: cell.project });
  expect(readiness.status).toBe(200); expect(await readiness.json()).toMatchObject({ canStart: true });
  const { view, report } = await runToEnd(g, owner, request());
  expect(view.run.status).toBe('completed'); expect(report.outcome.status).toBe('completed');
  expect(report.armTask!.jobs.map(j => [j.jobId, j.status])).toEqual([['pick-1', 'completed'], ['place-1', 'completed'], ['pick-2', 'completed'], ['place-2', 'completed']]);
  expect(report.armTask!.plant).toEqual({ id: 'mock_arm', engineVersion: null, grip: 'commanded_mock' });
  expect(report.armTask!.receiver).toMatchObject({ offsetM: [0, 0, 0], envelope: 'inside' });
  // sentinel arm.mock.jobsCompleted (scripts/track-sentinels.json); the report schema is closed, so the summary sits beside it
  writeArtifact('arm-task-mock.json', { report: report.armTask, completedJobs: report.armTask!.jobs.filter(j => j.status === 'completed').length, endTick: report.outcome.tick });
});

test('an offset inside the envelope reaches the run; one outside the envelope is refused at creation, not clipped', async () => {
  const { g, directory, owner } = await gateway(), before = (await readdir(directory)).sort();
  const outside = await post(g.url + '/lab/v2/runs', owner, request({ armTask: { receiverOffsetM: [cell.handoff.receiver.centerToleranceM * 2, 0, 0] } }));
  expect(outside.status).toBeGreaterThanOrEqual(400); expect(outside.status).toBeLessThan(500);
  expect(await outside.json()).toMatchObject({ error: 'ARM_TASK_RECEIVER_OFFSET_OUT_OF_ENVELOPE' });
  const high = await post(g.url + '/lab/v2/runs', owner, request({ armTask: { receiverOffsetM: [0, 0, cell.handoff.receiver.topHeightToleranceM * 2] } }));
  expect(high.status).toBe(422); expect(await high.json()).toMatchObject({ error: 'ARM_TASK_RECEIVER_OFFSET_OUT_OF_ENVELOPE' });
  expect((await readdir(directory)).sort()).toEqual(before); // no run, no run directory
  const offset = [cell.handoff.receiver.centerToleranceM / 2, 0, 0], inside = await post(g.url + '/lab/v2/runs', owner, request({ armTask: { receiverOffsetM: offset } }));
  expect(inside.status).toBe(201); expect((await inside.json() as { armTask: { receiver: unknown } }).armTask.receiver).toMatchObject({ offsetM: offset, envelope: 'inside' });
});

test('without arm-cell-v1 under the worker root, ARM-PP01 is unsupported in health, blocked in readiness and refused with that code (lab:irsim, lab:webots, offline)', async () => {
  const empty = await mkdtemp(join(tmpdir(), 'armtask-noroot-')); dirs.push(empty);
  const { g, directory, owner } = await gateway({ armTaskWorkerRoot: empty }), before = await readdir(directory);
  const h = await (await fetch(g.url + '/lab/v2/health')).json() as { scenarioIds: string[]; scenarioRequirementsByBackendSet: Record<string, Record<string, unknown>> };
  expect(h.scenarioIds).toContain('ARM-PP01'); expect(h.scenarioRequirementsByBackendSet['ARM-PP01']!['mock-arm']).toEqual({ supported: false, required: ['mock_arm'], reasonCodes: ['ARM_CELL_FIXTURE_UNAVAILABLE'] });
  expect(h.scenarioRequirementsByBackendSet.FD01!['mock-amr']).toMatchObject({ supported: true });
  const readiness = await (await post(g.url + '/lab/v2/readiness', owner, { scenarioId: 'ARM-PP01', backendSetId: 'mock-arm', project: cell.project })).json() as { canStart: boolean; checks: { id: string; reasonCodes: string[] }[] };
  expect(readiness.canStart).toBe(false); expect(readiness.checks.find(c => c.id === 'fixture')!.reasonCodes).toEqual(['ARM_CELL_FIXTURE_UNAVAILABLE']);
  const created = await post(g.url + '/lab/v2/runs', owner, request());
  expect(created.status).toBe(422); expect(await created.json()).toEqual({ error: 'BACKEND_UNAVAILABLE', reasonCodes: ['ARM_CELL_FIXTURE_UNAVAILABLE'] });
  expect(await readdir(directory)).toEqual(before);
});

test('a rejected arm task project is a 422 with codes only, never a 500: readiness admits it as the runner does', async () => {
  const { g, owner } = await gateway(), noProfile = { ...cell.project, armCollisionProfile: undefined };
  const readiness = await (await post(g.url + '/lab/v2/readiness', owner, { scenarioId: 'ARM-PP01', backendSetId: 'mock-arm', project: noProfile })).json() as { canStart: boolean; checks: { id: string; reasonCodes: string[] }[] };
  expect(readiness.canStart).toBe(false); expect(readiness.checks.find(c => c.id === 'world')!.reasonCodes).toEqual(['ARM_SCENE_UNAVAILABLE']);
  const created = await post(g.url + '/lab/v2/runs', owner, request({ project: noProfile }));
  expect(created.status).toBe(422); expect(await created.json()).toEqual({ error: 'BACKEND_UNAVAILABLE', reasonCodes: ['ARM_SCENE_UNAVAILABLE'] });
  // the envelope refusal's message is free text: none of it becomes a reason code
  const outside = await post(g.url + '/lab/v2/runs', owner, request({ armTask: { receiverOffsetM: [cell.handoff.receiver.centerToleranceM * 2, 0, 0] } }));
  expect(outside.status).toBe(422); expect(await outside.json()).toEqual({ error: 'ARM_TASK_RECEIVER_OFFSET_OUT_OF_ENVELOPE', reasonCodes: [] });
  // client-caused arm task codes are 422; the runner's own faults stay 500
  for (const code of ['ARM_TASK_SCOPE_INVALID', 'ARM_TASK_ARM_MISSING', 'ARM_TASK_PROJECT_NOT_ARM_ONLY', 'ARM_TASK_RECEIVER_POINT_MISSING', 'ARM_TASK_RECEIVER_OFFSET_OUT_OF_ENVELOPE', 'ARM_SCENE_UNAVAILABLE', 'ARM_SCENE_INVALID']) expect(statusOf(code), code).toBe(422);
  for (const code of ['ARM_TASK_REPORT_INVALID', 'ARM_TASK_RUNNER_REQUIRED', 'ARM_TASK_SUPPORT_UNKNOWN']) expect(statusOf(code), code).toBe(500);
});

test('an arm-only project on a scenario without armTask, and an arm task on another set, are refused', async () => {
  const { g, owner } = await gateway();
  expect((await post(g.url + '/lab/v2/runs', owner, request({ backendSetId: 'mock-default' }))).status).toBe(422);
  expect((await post(g.url + '/lab/v2/runs', owner, request({ scenarioId: 'FD01', backendSetId: 'mock-amr', armTask: { receiverOffsetM: [0, 0, 0] } }))).status).toBe(422);
});

test('BV01 on mock-default and FD01 on mock-amr still run as before', async () => {
  const { g, owner } = await gateway();
  const bv01 = await runToEnd(g, owner, request({ project: coffeeProject(), scenarioId: 'BV01', backendSetId: 'mock-default' }));
  expect(bv01.view.run.status).toBe('completed'); expect(bv01.report.armTask).toBeUndefined();
  const fd01 = await runToEnd(g, owner, request({ project: restaurant(), scenarioId: 'FD01', backendSetId: 'mock-amr' }));
  expect(fd01.view.run.status).toBe('completed'); expect(fd01.report.armTask).toBeUndefined();
  // sentinels serve.mock.fd01Served and serve.mock.fd01EndTick (scripts/track-sentinels.json)
  // the run's own completion tick (robot parked), strictly before the 3000-tick step boundary the driver stopped at
  const endTick = completionTick(fd01.report); expect(endTick).toBeLessThan(fd01.report.outcome.tick);
  writeArtifact('serve-mock.json', { scenarioId: 'FD01', backendSetId: 'mock-amr', status: fd01.report.outcome.status, served: fd01.report.outcome.served, endTick });
});

test('only the writer can move a mock teach session through the Lab gateway',async()=>{
 const {g,owner}=await gateway(),created=await post(g.url+'/lab/v2/runs',owner,request({scenarioId:'ARM-TEACH01'}));
 expect(created.status).toBe(201);const {run}=await created.json() as {run:{id:string}},url=g.url+'/lab/v2/runs/'+run.id+'/actions';
 const start=await post(url,owner,{actionId:'start',expectedRevision:0,kind:'start',payload:{}});
 expect(start.status).toBe(200);
 const other=await post(g.url+'/lab/v2/sessions',{Origin:origin,'Content-Type':'application/json'},{token:g.issuePairingToken()});
 const headers={...owner,Cookie:other.headers.get('set-cookie')!.split(';')[0]!,'X-CSRF-Token':(await other.json() as {csrfToken:string}).csrfToken};
 const jog={actionId:'jog-one',expectedRevision:1,kind:'jog',payload:{mode:'joint',joint:0,deltaRad:.002}};
 expect([404,409]).toContain((await post(url,headers,jog)).status);const admitted=await post(url,owner,jog);
 expect(admitted.status).toBe(200);expect(await admitted.json()).toMatchObject({armTask:{teach:{jog:{active:true,pending:false}}}});
});

test('a sealed teach record is replayable by the owning session; another session cannot discover it',async()=>{
 const {g,owner}=await gateway(),base=g.url+'/lab/v2/runs',open=async(payload:object,headers=owner)=>post(base,headers,request({scenarioId:'ARM-TEACH01',...payload}));
 const created=await open({}),first=(await created.json()).run.id,source=base+'/'+first,body={armTask:{replayOf:{runId:first}}};
 const action=(url:string,revision:number,kind:string,payload:object={})=>post(url+'/actions',owner,{actionId:kind+'-'+revision,expectedRevision:revision,kind,payload});
 expect((await action(source,0,'start')).status).toBe(200);expect((await open(body)).status).toBe(409);
 expect((await action(source,1,'jog',{mode:'joint',joint:0,deltaRad:.005})).status).toBe(200);expect((await action(source,2,'step',{ticks:70})).status).toBe(200);expect((await action(source,3,'cancel')).status).toBe(200);
 const trace=await (await fetch(source+'/trace',{headers:owner})).json();expect(trace.manifest.coverage).toEqual({firstTick:1,lastTick:70,complete:true});expect(trace.ticks[0].command).toMatchObject({kind:'jog'});
 const second=await post(g.url+'/lab/v2/sessions',{Origin:origin,'Content-Type':'application/json'},{token:g.issuePairingToken()});
 const stranger={...owner,Cookie:second.headers.get('set-cookie')!.split(';')[0]!,'X-CSRF-Token':(await second.json()).csrfToken};
 expect((await open(body,stranger)).status).toBe(404);
 const replay=await open(body);expect(replay.status).toBe(201);const url=base+'/'+(await replay.json()).run.id;
 expect((await action(url,0,'start')).status).toBe(200);const denied=await action(url,1,'jog',{mode:'joint',joint:0,deltaRad:.005});
 expect(denied.status).toBeGreaterThanOrEqual(400);expect(JSON.stringify(await denied.json())).toContain('TEACH_REPLAY_READ_ONLY');
 expect((await action(url,1,'step',{ticks:70})).status).toBe(200);const report=await (await fetch(url+'/report',{headers:owner})).json();
 expect(report.armTask.replay).toMatchObject({match:true,mode:'exact',ticks:70,stateDigest:trace.manifest.stateDigest});expect(report.outcome.status).toBe('completed');
});
