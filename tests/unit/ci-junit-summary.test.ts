// The macos-engines job is red or green on this check: every case of its manifest accounted for by name.
import { expect, test } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Status = 'pass' | 'skip' | 'fail';
const body = { pass: '', skip: '<skipped/>', fail: '<failure/>' };
function check(cases: Record<string, Status>, ...flags: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'ci-junit-'));
  try {
    const xml = Object.entries(cases).map(([name, s]) => `<testcase name="${name}">${body[s]}</testcase>`).join('');
    writeFileSync(join(dir, 'r.xml'), `<testsuites><testsuite name="f" tests="0" failures="0" errors="0" skipped="0">${xml}</testsuite></testsuites>`);
    writeFileSync(join(dir, 'm.json'), JSON.stringify({ required: ['f > a'], physicalMac: ['f > lidar'] }));
    return spawnSync('python3', ['-I', 'scripts/ci-junit-summary.py', join(dir, 'r.xml'), '--expect', join(dir, 'm.json'), ...flags]).status;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('hosted job: green only when required cases pass, physical-Mac cases are skipped and nothing else is there', () => {
  expect(check({ a: 'pass', lidar: 'skip' })).toBe(0);
  const red: Record<string, Status>[] = [{ a: 'skip', lidar: 'skip' }, { a: 'fail', lidar: 'skip' }, { lidar: 'skip' }, { a: 'pass' }, { a: 'pass', lidar: 'pass' }, { a: 'pass', lidar: 'skip', extra: 'pass' }];
  for (const cases of red) expect(check(cases), JSON.stringify(cases)).toBe(1);
});

test('physical Mac: green only when every physical-Mac case passes and nothing failed', () => {
  expect(check({ a: 'skip', lidar: 'pass' }, '--physical-mac')).toBe(0);
  const red: Record<string, Status>[] = [{ lidar: 'skip' }, { lidar: 'fail' }, { a: 'pass' }, { a: 'fail', lidar: 'pass' }];
  for (const cases of red) expect(check(cases, '--physical-mac'), JSON.stringify(cases)).toBe(1);
});

function report(xml: string, manifest?: object) {
  const dir = mkdtempSync(join(tmpdir(), 'ci-junit-'));
  try {
    writeFileSync(join(dir, 'r.xml'), `<testsuites><testsuite name="f" tests="2" failures="2" errors="0" skipped="0" time="48.26">${xml}</testsuite></testsuites>`);
    if (manifest) writeFileSync(join(dir, 'm.json'), JSON.stringify(manifest));
    return spawnSync('python3', ['-I', 'scripts/ci-junit-summary.py', join(dir, 'r.xml'), ...(manifest ? ['--expect', join(dir, 'm.json')] : [])], { encoding: 'utf8' }).stdout;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
// shapes as vitest writes them; the CI log is public, so nothing but kind, place and error codes of a failure may appear
const slow = '<testcase name="slow" time="45.012"><failure message="Test timed out in 45000ms.&#10;If this is a long-running test, pass a timeout value" type="Error">Error: Test timed out in 45000ms.\n \u276f tests/integration/a.test.ts:9:1</failure></testcase>';
const wrong = `<testcase name="wrong" time="3.21"><failure message="TRAY_ORACLE:d-x:STOPPED_FOR_PERSON: expected 'postgres://u:hunter2@db' Bearer eyJh.QQ_ZZ9.sig KEY=AB_CD to be IRSIM_CAPACITY" type="AssertionError">AssertionError: secret-body SECRET_BODY\n \u276f tests/integration/a.test.ts:95:60</failure></testcase>`;

test('a failed case reports its duration and tells a timeout from a failed assertion', () => {
  const out = report(slow + wrong);
  expect(out).toContain("f {'tests': 2, 'failures': 2, 'errors': 0, 'skipped': 0, 'seconds': 48}\n");
  expect(out).toContain('  Failed slow\n    45.0 s, timed out after 45000 ms (test)\n');
  expect(out).toContain('  Failed wrong\n    3.2 s, AssertionError at tests/integration/a.test.ts:95:60 [TRAY_ORACLE, STOPPED_FOR_PERSON, IRSIM_CAPACITY]\n');
  expect(out).not.toMatch(/hunter2|postgres|eyJh|QQ_ZZ9|AB_CD|SECRET_BODY|secret-body|long-running/);
});

test('the manifest check reports the same reason under the case', () => {
  expect(report(slow, { required: ['f > slow'], physicalMac: [] })).toContain('Failed   f > slow\n    45.0 s, timed out after 45000 ms (test)\n');
});
