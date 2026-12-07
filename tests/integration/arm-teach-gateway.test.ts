import { afterEach, expect, test } from 'vitest';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startLabGateway, type LabGateway } from '../../packages/lab-runtime/src/gateway';
import { sealProgramSet, type ArmProgramSetV1 } from '../../packages/lab-runtime/src/v2/armtask/taught';

const headers = { Origin: 'http://127.0.0.1:4175', 'Content-Type': 'application/json' };
const draft: Omit<ArmProgramSetV1, 'digest'> = {
  schemaVersion: 1, documentType: 'arm-program-set', id: 'operator-demo', revision: 1,
  modelId: 'test-arm', modelRevision: '1', accepted: false, calibration: 'not_calibrated',
  provenance: 'taught_in_simulation', taughtIn: { runId: 'teach-1', scenarioId: 'ARM-TEACH01', fixture: { id: 'arm-cell-v1', revision: 1 } },
  waypoints: { mark: { q: [0,0,0,0,0,0], measuredQ: [0,0,0,0,0,0], tcp: {position: [0,0,0], quaternionXyzw: [0,0,0,1]}, gripperOpeningM: 0.02 } },
  programs: { demo: { steps: [{ waypoint: 'mark' }] } }, motion: { profile: 'quintic-sync-v1', speedFraction: 0.5 },
};
let gateway: LabGateway;
let directory: string;
afterEach(async () => {
  await gateway?.close();
  await rm(directory, { recursive: true, force: true });
});
async function open(enabledBackends = ['mock_arm']) {
  directory = await mkdtemp(join(tmpdir(), 'teach-seal-'));
  gateway = await startLabGateway({ port: 0, directory, sourceCommit: 'test', schemaHash: 'a'.repeat(64), v2: { enabledBackends } });
  const url = gateway.url + '/lab/v2';
  const session = await fetch(url + '/sessions', { method: 'POST', headers, body: JSON.stringify({ token: gateway.issuePairingToken() }) });
  expect(session.status).toBe(201);
  const owner = { ...headers, Cookie: session.headers.get('set-cookie')!.split(';')[0]!, 'X-CSRF-Token': (await session.json()).csrfToken as string };
  const route = url + '/arm-cell/seal-program-set';
  return { url, route, owner, post: (doc: unknown) => fetch(route, { method: 'POST', headers: owner, body: JSON.stringify(doc) }) };
}

test('teaching runtime seals a draft deterministically without creating runs or files', async () => {
  const {url, post} = await open();
  expect((await (await fetch(url + '/health')).json()).capabilities).toContain('arm_teach_v1');
  const files = await readdir(directory);
  for (let i = 0; i < 2; i++) {
    const response = await post(draft);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(sealProgramSet(draft));
  }
  expect(await readdir(directory)).toEqual(files);
});
test('seal refuses invalid, already sealed and oversized input', async () => {
  const {post} = await open();
  for (const doc of [{...draft, accepted:true}, {...draft, extra:true}, sealProgramSet(draft)]) {
    const response = await post(doc);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({error:'INVALID_SEAL_REQUEST'});
  }
  expect((await post({...draft, id:'x'.repeat(65536)})).status).toBe(413);
});
test('seal requires a paired session, POST and a valid CSRF token', async () => {
  const {route, owner} = await open();
  expect((await fetch(route, {headers:owner})).status).toBe(405);
  expect((await fetch(route, {method:'POST', headers, body:'{}'})).status).toBe(401);
  expect((await fetch(route, {method:'POST', headers:{...owner,'X-CSRF-Token':''}, body:'{}'})).status).toBe(403);
});
test('schema-only runtime omits arm teach and refuses sealing', async () => {
  const {url, post} = await open([]);
  expect((await (await fetch(url + '/health')).json()).capabilities).not.toContain('arm_teach_v1');
  expect((await post(draft)).status).toBe(400);
});
