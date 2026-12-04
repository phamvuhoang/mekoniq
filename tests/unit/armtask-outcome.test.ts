// A0 Task 10 (T-D28, T-D08): a job's outcome comes from the plant's evidence and the observed receipt, never from "the program completed".
import { expect, test } from 'vitest';
import { jobOutcome } from '../../packages/lab-runtime/src/v2/armtask/report';
import { HANDOFF_CLAUSES, type HandoffResult } from '../../packages/lab-runtime/src/v2/simulation3d/handoff-score';
import type { CellExecutionState } from '../../packages/cell-adapters/src/contract';

const done = (evidence: Record<string, unknown>): CellExecutionState => ({ status: 'completed', evidence: evidence as CellExecutionState['evidence'] });
const receipt = (o: { receipt?: number | null; fail?: boolean; propId?: string } = {}): HandoffResult => ({ propId: o.propId ?? 'cup-1',
  steps: { receiver_ready: 9, place: 300, release_observed: 300, receipt: o.receipt === undefined ? 325 : o.receipt, giver_withdrawn: 500, depart_allowed: 500 },
  clauses: HANDOFF_CLAUSES.map((clause, i) => ({ clause, promise: clause.startsWith('giver') ? 'P-G' as const : 'P-R' as const, status: o.fail && i === 5 ? 'fail' as const : 'pass' as const, measured: null, limit: null, tick: null, reason: null })) });
const released = { released: true, cupId: 'cup-1', receiverId: 'receiver-standin', slot: 1 };

test.each([
  ['cup-pick completed with the cup held and lifted', 'cup-pick', done({ objectPresent: true, liftPoseReached: true, cupId: 'cup-1' }), [], null, { status: 'completed', reasonCode: null }],
  ['cup-pick completed without the cup between the pads', 'cup-pick', done({ objectPresent: false, liftPoseReached: false, cupId: null }), [], null, { status: 'failed', reasonCode: 'GRIP_NOT_FORMED' }],
  ['cup-pick completed with the cup held but not lifted', 'cup-pick', done({ objectPresent: true, liftPoseReached: false, cupId: 'cup-1' }), [], null, { status: 'failed', reasonCode: 'LIFT_NOT_REACHED' }],
  ['cup-place completed, released the job\'s cup and the receipt was observed', 'cup-place', done(released), [], receipt(), { status: 'completed', reasonCode: null }],
  ['cup-place completed without an observed receipt', 'cup-place', done(released), [], null, { status: 'failed', reasonCode: 'RECEIPT_NOT_OBSERVED' }],
  ['a job the plant failed', 'cup-place', { status: 'failed', evidence: {} } as CellExecutionState, ['RELEASE_NOT_ON_RECEIVER'], null, { status: 'failed', reasonCode: 'RELEASE_NOT_ON_RECEIVER' }],
  ['a job whose outcome is unknown', 'cup-pick', { status: 'unknown', evidence: { stopReason: 'WORKER_LOST' } } as CellExecutionState, ['WORKER_LOST'], null, { status: 'unknown', reasonCode: 'WORKER_LOST' }],
  ['a cup-place whose receipt has a failed clause', 'cup-place', done(released), [], receipt({ fail: true }), { status: 'failed', reasonCode: 'RECEIPT_NOT_OBSERVED' }],
] as const)('%s', (_, program, state, codes, r, want) => { expect(jobOutcome(program, state, codes, r)).toEqual(want); });

test.each([
  ['the place released another cup', done({ ...released, cupId: 'cup-2' }), receipt()],
  ['the place never released', done({ ...released, released: false }), receipt()],
  ['the handoff has no receipt step', done(released), receipt({ receipt: null })],
  ['the receipt is for another prop', done(released), receipt({ propId: 'cup-2' })],
])('a completed cup-place is not completed when %s', (_, state, r) => { expect(jobOutcome('cup-place', state, [], r)).toEqual({ status: 'failed', reasonCode: 'RECEIPT_NOT_OBSERVED' }); });

test('not_found and a stop reason without observation codes are unknown with the plant\'s code', () => {
  expect(jobOutcome('cup-pick', { status: 'not_found', evidence: {} }, [], null)).toEqual({ status: 'unknown', reasonCode: 'COMMAND_NOT_FOUND' });
  expect(jobOutcome('cup-place', { status: 'unknown', evidence: { stopReason: 'RUN_CANCELLED' } } as CellExecutionState, [], null)).toEqual({ status: 'unknown', reasonCode: 'RUN_CANCELLED' }); });
