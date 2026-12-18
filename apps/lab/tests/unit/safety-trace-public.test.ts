// SVT13: the public check on the table built from the real inputs (the two shipped files are checked in safety-trace-sample.test.ts, with the sample).
import {beforeAll,describe,expect,test} from 'vitest';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {collectTraceInputs} from '../../scripts/safety-trace-inputs';
import {PUBLIC_KEYS,checkPublicTrace} from '../../src/safety-trace/public-check';
import {canonicalBytes,traceTable} from '../../src/safety-trace/trace';
import type {GitFacts,SafetyTraceV1,TraceInputs} from '../../src/safety-trace/types';

const ROOT=`${__dirname}/../../../..`,FIX=`${__dirname}/../fixtures/safety-trace`;
const FACTS:GitFacts=JSON.parse(readFileSync(`${FIX}/git-facts-9fba2c53.json`,'utf8'));
const EMPTY=JSON.parse(readFileSync(`${__dirname}/../../fixtures/safety-trace/trace-links-v1.json`,'utf8'));
const DIG=new Map((JSON.parse(readFileSync(`${FIX}/reference-digests.json`,'utf8')).digests as [string,string,string][]).map(([c,k,d])=>[`${c}/${k}`,d]));
const A0='docs/implementation/evidence/arm-track/a0-candidate-02-9fba2c53-lab-9152866-2026-12-13';
const MANIFEST={schemaVersion:1,documentType:'safety-trace-sample',accepted:false,calibration:'not_calibrated',files:[{path:'safety-trace.json',sha256:'0'.repeat(64)}],builtFrom:{sourceCommitByPath:'a'.repeat(40),labCommitByPath:'b'.repeat(40)}};
let base:TraceInputs;
beforeAll(()=>{base={...collectTraceInputs(ROOT),git:FACTS};});
const enc=(s:string)=>new TextEncoder().encode(s),dec=(b:Uint8Array)=>new TextDecoder().decode(b);
const T=(over:Partial<TraceInputs>={})=>traceTable({...base,...over});
const link=(basis:string)=>({requirementId:'req-estop',scenario:{catalog:'stop-v1',caseId:'s1-emergency-coast',definitionDigest:DIG.get('stop-v1/s1-emergency-coast')},declarant:'role:safety-owner',declaredOn:'2026-12-20',basis});
/** The a0-02 stop summary edited as JSON, with its index sha256 recomputed. */
function summary(fn:(s:any)=>any):TraceInputs['records']{
 const files={...base.records.files},p=`${A0}/records/stop-v1-summary.json`,b=enc(JSON.stringify(fn(JSON.parse(dec(files[p]!)))));files[p]=b;
 const idx=JSON.parse(dec(files[`${A0}/index.json`]!));idx.campaigns['stop-v1-summary'].sha256=createHash('sha256').update(b).digest('hex');files[`${A0}/index.json`]=enc(JSON.stringify(idx));
 return {files};
}
const limit=(text:string)=>summary(s=>{for(const r of s.reports)if(r.caseId==='s1-normal')r.report.limits=[...r.report.limits,text];return s;});
const clone=(t:SafetyTraceV1)=>JSON.parse(JSON.stringify(t));

describe('SVT13 the public check',()=>{
 test('SVT13 the table on the empty links file and a valid manifest pass, and every output key is in PUBLIC_KEYS',()=>{
  expect(checkPublicTrace(T(),MANIFEST)).toEqual([]);
  expect(checkPublicTrace(T({links:{...EMPTY,links:[link('the emergency stop starts this case')]}}),MANIFEST)).toEqual([]);
  expect(Object.keys(PUBLIC_KEYS.trace as object).sort()).toEqual(Object.keys(T()).sort());
 });
 test('SVT13 a key outside the tree is refused at any level: rawArchive, runId, hostArch, metrics',()=>{
  const t=clone(T());t.rawArchive='x';t.records['stop-v1'].runId='r';t.caseEvidence['stop-v1']['s1-normal'].metrics={};t.scenarios[0].hostArch='arm64';
  expect(checkPublicTrace(t,{...MANIFEST,hostArch:'arm64'}).sort()).toEqual(['PUBLIC_KEY_NOT_ALLOWED:/caseEvidence/stop-v1/s1-normal/metrics','PUBLIC_KEY_NOT_ALLOWED:/rawArchive',
   'PUBLIC_KEY_NOT_ALLOWED:/records/stop-v1/runId','PUBLIC_KEY_NOT_ALLOWED:/scenarios/0/hostArch','PUBLIC_KEY_NOT_ALLOWED:manifest:/hostArch'].sort());
 });
 test('SVT13 an email in a basis that went around the file check is PUBLIC_TEXT_PRIVATE',()=>{
  const t=clone(T({links:{...EMPTY,links:[link('the emergency stop starts this case')]}}));t.requirements[0].links[0].basis='ask a.b@example.com';
  expect(checkPublicTrace(t,MANIFEST)).toEqual(['PUBLIC_TEXT_PRIVATE:/requirements/0/links/0/basis']);
 });
 test('SVT13 a declarant outside the roles is PUBLIC_ROLE; an issue code with text is PUBLIC_ISSUE_CODE',()=>{
  const t=clone(T({links:{...EMPTY,links:[link('the emergency stop starts this case')]}}));t.requirements[0].links[0].declarant='role:other';t.caseEvidence['stop-v1']['s1-normal'].issueCodes=['ENOENT /Users/x'];
  expect(checkPublicTrace(t,MANIFEST).sort()).toEqual(['PUBLIC_ISSUE_CODE:/caseEvidence/stop-v1/s1-normal/issueCodes/0','PUBLIC_ROLE:/requirements/0/links/0/declarant','PUBLIC_TEXT_PRIVATE:/caseEvidence/stop-v1/s1-normal/issueCodes/0']);
 });
 test('SVT13 C15: a raw issue message keeps only ISSUE_TEXT_WITHHELD and /Users/ never reaches the bytes',()=>{
  const t=T({records:summary(s=>({...s,issues:['s1-normal:ENOENT /Users/x/raw.json not found']}))});
  expect(t.caseEvidence['stop-v1']['s1-normal']!.issueCodes).toEqual(['ISSUE_TEXT_WITHHELD']);
  expect(dec(canonicalBytes(t))).not.toContain('/Users/');expect(checkPublicTrace(t,MANIFEST)).toEqual([]);
 });
 test('SVT13 an inherited private limit is replaced by its code and listed in problems',()=>{
  const t=T({records:limit('log kept at /home/a/run.log')}),lim=t.caseEvidence['stop-v1']['s1-normal']!.limits,i=lim.length-1,path=`/caseEvidence/stop-v1/s1-normal/limits/${i}`;
  expect(lim[i]).toBe(`TRACE_SOURCE_TEXT_PRIVATE:${path}`);expect(t.problems).toContainEqual({code:'TRACE_SOURCE_TEXT_PRIVATE',path});
  expect(dec(canonicalBytes(t))).not.toContain('/home/a');expect(checkPublicTrace(t,MANIFEST)).toEqual([]);
 });
 test('SVT13 an inherited claim stays visible, is listed as TRACE_SOURCE_TEXT_CLAIM, and is not a public error (SV-23 (c))',()=>{
  const t=T({records:limit('the drive is certified')}),lim=t.caseEvidence['stop-v1']['s1-normal']!.limits,i=lim.length-1,path=`/caseEvidence/stop-v1/s1-normal/limits/${i}`;
  expect(lim[i]).toBe('the drive is certified');expect(t.problems).toContainEqual({code:'TRACE_SOURCE_TEXT_CLAIM',path});
  expect(checkPublicTrace(t,MANIFEST)).toEqual([]);
  const forged=clone(t);forged.requirements[0].function='this function is certified';expect(checkPublicTrace(forged,MANIFEST)).toEqual(['PUBLIC_TEXT_CLAIM:/requirements/0/function']);
 });
 test('SVT13 known limit: plain names are not detected (SV-28 review)',()=>{
  const t=clone(T({links:{...EMPTY,links:[link('the emergency stop starts this case')]}}));t.requirements[0].links[0].basis='Nguyễn Văn An reviewed this';
  expect(checkPublicTrace(t,MANIFEST)).toEqual([]);
 });
});
