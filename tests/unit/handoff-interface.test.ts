// A0 Task 4: the HandoffInterfaceV1 document (spec §7.1-7.3): schema, digest, one source per number, the closed envelope and the station frame. The document is built by hand from the spec numbers.
import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { checkHandoffInterface, envelopeSlackM, fromStation, HANDOFF_SEQUENCE, numericFields, sealHandoffInterface, toStation, type HandoffInterfaceV1 } from '../../packages/lab-runtime/src/v2/simulation3d/handoff-interface';

const bytes = new TextEncoder().encode('{"fixture":true}'), sha256 = createHash('sha256').update(bytes).digest('hex');
type Draft = Omit<HandoffInterfaceV1, 'digest'>;
function doc(o: { placeToleranceM?: number } = {}): Draft {
  const d: Draft = {
    schemaVersion: 1, documentType: 'handoff-interface', id: 'coffee-bar-handoff-v1', revision: 1, provenance: 'assumed', calibration: 'not_calibrated', accepted: false, frame: 'station',
    payload: { kind: 'cup', radiusM: 0.04, heightM: 0.1, maxMassKg: 0.32 },
    receiver: { region: { halfExtentM: [0.1, 0.1] }, topHeightM: 0.5, topHeightToleranceM: 0.001, centerToleranceM: 0.0127, yawToleranceRad: 0.02,
      atRest: { maxLinearMps: 0.01, maxAngularRadps: 0.02, holdTicks: 10 }, body: [{ id: 'upper-tray', minM: [-0.2, -0.2, 0.7], maxM: [0.2, 0.2, 0.9] }] },
    giver: { placeInStation: { position: [0.016, 0.016, 0.57], quaternionXyzw: [1, 0, 0, 0] }, placeToleranceM: o.placeToleranceM ?? 0.042, withdrawal: ['placeApproach', 'high', 'home'] },
    transfer: { comMarginM: 0.005, maxRelativeMps: 0.01, holdTicks: 25, releaseTimeoutTicks: 200 },
    sequence: [...HANDOFF_SEQUENCE], sources: [],
  };
  d.sources = numericFields(d as HandoffInterfaceV1).map(field => field === 'transfer.releaseTimeoutTicks'
    ? { field, kind: 'constant', module: 'simulation3d/mujoco-arm-ports', export: 'MUJOCO_ARM_RELEASE_TIMEOUT_TICKS' }
    : field === 'giver.placeToleranceM' ? { field, kind: 'derived', locator: 'min(halfExtentM) - radiusM - comMarginM - centerToleranceM' }
      : { field, kind: 'fixture', path: 'fixtures/handoff-policy.json', sha256, locator: field });
  return d;
}
const seal = (d: Draft) => sealHandoffInterface(d);
const ok = { readFixture: () => bytes as Uint8Array | null, constants: { MUJOCO_ARM_RELEASE_TIMEOUT_TICKS: 200 } };
const codes = (d: unknown, env = ok) => checkHandoffInterface(d, env).map(i => i.code);

test('numericFields: a vector is one path, object arrays are indexed, document metadata is not physical', () => {
  expect(numericFields(seal(doc()))).toEqual(['payload.radiusM', 'payload.heightM', 'payload.maxMassKg', 'receiver.region.halfExtentM', 'receiver.topHeightM', 'receiver.topHeightToleranceM',
    'receiver.centerToleranceM', 'receiver.yawToleranceRad', 'receiver.atRest.maxLinearMps', 'receiver.atRest.maxAngularRadps', 'receiver.atRest.holdTicks', 'receiver.body.0.minM', 'receiver.body.0.maxM',
    'giver.placeInStation.position', 'giver.placeInStation.quaternionXyzw', 'giver.placeToleranceM', 'transfer.comMarginM', 'transfer.maxRelativeMps', 'transfer.holdTicks', 'transfer.releaseTimeoutTicks']);
});
test('the envelope closes at placeToleranceM 0.042 and opens at 0.043', () => {
  expect(envelopeSlackM(seal(doc({ placeToleranceM: 0.042 })))).toBeLessThan(0); expect(checkHandoffInterface(seal(doc({ placeToleranceM: 0.042 })), ok)).toEqual([]);
  expect(codes(seal(doc({ placeToleranceM: 0.043 })))).toEqual(['HANDOFF_ENVELOPE_OPEN']);
});
test('a valid document has no issue', () => { expect(checkHandoffInterface(seal(doc()), ok)).toEqual([]); });
test.each<[string, (d: HandoffInterfaceV1) => unknown, string]>([
  ['a changed number without a new digest', d => ({ ...d, transfer: { ...d.transfer, holdTicks: 26 } }), 'HANDOFF_DIGEST_MISMATCH'],
  ['a number without a source', d => seal({ ...d, sources: d.sources.slice(1) }), 'HANDOFF_SOURCE_MISSING'],
  ['a number with two sources', d => seal({ ...d, sources: [...d.sources, d.sources[0]!] }), 'HANDOFF_SOURCE_DUPLICATE'],
  ['an accepted document', d => seal({ ...d, accepted: true } as never), 'HANDOFF_SCHEMA_INVALID'],
  ['an unknown property', d => seal({ ...d, extra: 1 } as never), 'HANDOFF_SCHEMA_INVALID'],
  ['an unknown nested property', d => seal({ ...d, receiver: { ...d.receiver, region: { ...d.receiver.region, extra: 1 } } } as never), 'HANDOFF_SCHEMA_INVALID'],
  ['a reordered sequence', d => seal({ ...d, sequence: [...d.sequence].reverse() } as never), 'HANDOFF_SCHEMA_INVALID'],
  ['a source without its kind\'s fields', d => seal({ ...d, sources: [{ field: 'payload.radiusM', kind: 'fixture', locator: 'x' }, ...d.sources.slice(1)] } as never), 'HANDOFF_SCHEMA_INVALID'],
  ['a non-finite number', d => ({ ...d, receiver: { ...d.receiver, topHeightM: Number.NaN } }), 'HANDOFF_SCHEMA_INVALID'],
  ['a non-positive place tolerance', d => seal({ ...d, giver: { ...d.giver, placeToleranceM: -0.001 } }), 'HANDOFF_SCHEMA_INVALID'],
  ['a degenerate body box', d => seal({ ...d, receiver: { ...d.receiver, body: [{ id: 'b', minM: [0, 0, 1], maxM: [1, 1, 1] }] } }), 'HANDOFF_SCHEMA_INVALID'],
  ['an unnormalized place quaternion', d => seal({ ...d, giver: { ...d.giver, placeInStation: { ...d.giver.placeInStation, quaternionXyzw: [1, 1, 0, 0] } } }), 'HANDOFF_SCHEMA_INVALID'],
])('refuses %s', (_, mutate, code) => { expect(codes(mutate(seal(doc())))).toContain(code); });
test('refuses a fixture source whose file changed or is gone, naming the field', () => {
  for (const readFixture of [() => new Uint8Array([1]), () => null]) {
    const issues = checkHandoffInterface(seal(doc()), { ...ok, readFixture });
    expect(issues.map(i => i.code)).toContain('HANDOFF_SOURCE_HASH_MISMATCH'); expect(issues[0]!.clause).toBe('payload.radiusM');
  }
});
test('refuses a constant that moved or that the caller does not know', () => {
  for (const constants of [{ MUJOCO_ARM_RELEASE_TIMEOUT_TICKS: 201 }, {}] as Record<string, number>[])
    expect(checkHandoffInterface(seal(doc()), { ...ok, constants })).toMatchObject([{ code: 'HANDOFF_CONSTANT_MISMATCH', clause: 'transfer.releaseTimeoutTicks' }]);
});
test('station frame round trip', () => {
  const m = { originM: [0.35, 0.35, 0] as [number, number, number], yawRad: Math.PI / 2 };
  expect(toStation(m, [0.35, 0.45, 0.5])).toEqual([expect.closeTo(0.1, 12), expect.closeTo(0, 12), 0.5]);
  expect(fromStation(m, toStation(m, [0.2, 0.3, 0.4]))).toEqual([expect.closeTo(0.2, 12), expect.closeTo(0.3, 12), expect.closeTo(0.4, 12)]);
});
