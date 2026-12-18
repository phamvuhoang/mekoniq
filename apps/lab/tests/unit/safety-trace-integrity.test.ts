// SVT17 hardening (review of 2026-12-18): a record file with a duplicate key, and an issue that names two cases.
// Variants are made by editing the raw JSON text of the real a0-02 files read from Git HEAD (never JSON.parse then stringify,
// which would drop the duplicate), in memory only. The index sha256 of an edited summary is replaced as text too.
import {beforeAll,describe,expect,test} from 'vitest';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {collectTraceInputs} from '../../scripts/safety-trace-inputs';
import {inventory,normalizeIssue,placeRecord,selectRecord,verifyRecord} from '../../src/safety-trace/records';
import {traceTable} from '../../src/safety-trace/trace';
import type {GitFacts,RecordFiles,SafetyTraceV1,TraceInputs} from '../../src/safety-trace/types';

const ROOT=`${__dirname}/../../../..`,FIX=`${__dirname}/../fixtures/safety-trace`;
const FACTS:GitFacts=JSON.parse(readFileSync(`${FIX}/git-facts-9fba2c53.json`,'utf8'));
const DIGESTS=new Map((JSON.parse(readFileSync(`${FIX}/reference-digests.json`,'utf8')).digests as [string,string,string][]).map(([c,k,d])=>[`${c}/${k}`,d]));
const EMPTY=JSON.parse(readFileSync(`${__dirname}/../../fixtures/safety-trace/trace-links-v1.json`,'utf8'));
const A0='docs/implementation/evidence/arm-track/a0-candidate-02-9fba2c53-lab-9152866-2026-12-13';
const PIN='9fba2c53d37a788a4c757a87055119279474d905',OTHER='4bd73121bafe8c0c22ec0af7546c9c38946df61a';
const IDX=`${A0}/index.json`,SUM=`${A0}/records/stop-v1-summary.json`;
let base:TraceInputs;
beforeAll(()=>{base={...collectTraceInputs(ROOT),git:FACTS};});
const enc=(s:string)=>new TextEncoder().encode(s),dec=(b:Uint8Array)=>new TextDecoder().decode(b);
const sha=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
/** Replace exactly one occurrence of `from` in the raw text. */
const once=(text:string,from:string,to:string)=>{expect(text.split(from).length,`one "${from}"`).toBe(2);return text.replace(from,to);};
const raw=(p:string)=>dec(base.records.files[p]!);
/** Raw text edits of the index and (optionally) the summary; an edited summary gets its new sha256 in the index, as text. */
function variant(o:{index?:(t:string)=>string;summary?:(t:string)=>string}):RecordFiles{
 const files={...base.records.files};let idx=raw(IDX);
 if(o.summary){const s=enc(o.summary(raw(SUM)));idx=once(idx,sha(base.records.files[SUM]!),sha(s));files[SUM]=s;}
 if(o.index)idx=o.index(idx);
 files[IDX]=enc(idx);return {files};
}
const DUP_ACCEPTED_INDEX=(t:string)=>once(t,'\n "accepted": false,','\n "accepted": true,\n "accepted": false,');
const DUP_SOURCE_INDEX=(t:string)=>once(t,`\n "sourceCommit": "${PIN}",`,`\n "sourceCommit": "${OTHER}",\n "sourceCommit": "${PIN}",`);
const DUP_ACCEPTED_SUMMARY=(t:string)=>once(t,'{\n  "accepted": false,','{\n  "accepted": true,\n  "accepted": false,');
const ISSUE=(i:string)=>(t:string)=>once(t,'"issues": []',`"issues": ${JSON.stringify([i])}`);
const link=(caseId:string)=>({requirementId:'req-estop',scenario:{catalog:'stop-v1',caseId,definitionDigest:DIGESTS.get(`stop-v1/${caseId}`)!},
 declarant:'role:safety-owner',declaredOn:'2026-12-20',basis:'the emergency stop starts this case'});
/** One in-memory link (never written to trace-links-v1.json) to a stop-v1 case with a valid a0-02 report. */
const T=(records:RecordFiles,caseId='s1-emergency-coast')=>traceTable({...base,records,links:{...EMPTY,links:[link(caseId)]}});
const ev=(t:SafetyTraceV1)=>{const l=t.requirements.flatMap(q=>q.links)[0]!;return [l.evidence,l.evidenceCodes];};

describe('A1 duplicate keys in the record files of a0-02',()=>{
 test('SVT17 H00 baseline: stop-v1 selected at the pin, the link is current',()=>{
  const t=T(base.records);expect([t.records['stop-v1'].result,t.records['stop-v1'].relation]).toEqual(['selected','at_pin']);expect(ev(t)).toEqual(['current',[]]);
 });
 const cases:[string,()=>RecordFiles,string][]=[
  ['H01 A1-1 index: "accepted": true before the real "accepted": false',()=>variant({index:DUP_ACCEPTED_INDEX}),'RECORD_INVALID:INDEX_UNREADABLE'],
  ['H02 A1-2 index: another 40-hex sourceCommit before the real one',()=>variant({index:DUP_SOURCE_INDEX}),'RECORD_INVALID:INDEX_UNREADABLE'],
  ['H03 A1-3 summary: "accepted": true before "accepted": false, index sha256 updated',()=>variant({summary:DUP_ACCEPTED_SUMMARY}),'RECORD_INVALID:SUMMARY_UNPARSEABLE'],
 ];
 for(const [name,files,code] of cases)test(`SVT17 ${name}: refused as ${code}, no fallback, no current evidence`,()=>{
  const r=files(),t=T(r),s=t.records['stop-v1'];
  expect([s.result,s.reasons]).toEqual(['RECORD_INVALID',[code]]);expect(s.selected).toBeUndefined();
  expect(ev(t)).toEqual(['invalid',[code]]);expect(t.counts.linksEvidenceCurrent).toBe(0);
  expect(t.caseEvidence['stop-v1']).toEqual({});
 });
 test('SVT17 H04 A1-1 and A1-2 also refuse fault-v1 (the index is shared); A1-3 leaves fault-v1 selected',()=>{
  expect(T(variant({index:DUP_ACCEPTED_INDEX})).records['fault-v1'].result).toBe('RECORD_INVALID');
  expect(T(variant({index:DUP_SOURCE_INDEX})).records['fault-v1'].result).toBe('RECORD_INVALID');
  expect(T(variant({summary:DUP_ACCEPTED_SUMMARY})).records['fault-v1'].result).toBe('selected');
 });
});

describe('A1 scope: inventory, placeRecord, verifyRecord, selectRecord',()=>{
 test('SVT16 H05 placeRecord: an index with two sourceCommit keys is unreadable, so only the campaign copy places the record',()=>{
  expect(placeRecord(variant({index:DUP_SOURCE_INDEX}),A0,'stop-v1')).toEqual({sourceCommit:PIN,sourceFrom:'campaign-file'});
 });
 test('SVT17 H06 verifyRecord: each duplicate is the unreadable code of its file',()=>{
  expect(verifyRecord(variant({index:DUP_ACCEPTED_INDEX}),A0,'stop-v1',base.campaigns['stop-v1']).status).toBe('RECORD_INVALID:INDEX_UNREADABLE');
  expect(verifyRecord(variant({summary:DUP_ACCEPTED_SUMMARY}),A0,'stop-v1',base.campaigns['stop-v1']).status).toBe('RECORD_INVALID:SUMMARY_UNPARSEABLE');
  const c=variant({});const camp=`${A0}/records/stop-v1-campaign.json`,ct=raw(camp),cb=enc(once(ct,'\n  "accepted": false,','\n  "accepted": true,\n  "accepted": false,'));
  c.files[camp]=cb;c.files[IDX]=enc(once(raw(IDX),sha(base.records.files[camp]!),sha(cb)));
  expect(verifyRecord(c,A0,'stop-v1',base.campaigns['stop-v1']).status).toBe('RECORD_INVALID:CAMPAIGN_UNPARSEABLE');
 });
 test('SVT16 H07 inventory: a dir with only an index that has a duplicate key is an unrelated unreadable index',()=>{
  const files={...base.records.files,'docs/implementation/evidence/zz/dup/index.json':enc('{"campaigns":{},"campaigns":{"stop-v1":{}}}')};
  const i=inventory({files},'stop-v1');expect(i.related).not.toContain('docs/implementation/evidence/zz/dup');expect(i.unrelatedUnreadableIndexes).toContain('docs/implementation/evidence/zz/dup');
 });
 test('SVT16 H08 selectRecord: a good copy at the pin does not hide the refused one',()=>{
  const r=variant({index:DUP_ACCEPTED_INDEX}),COPY='docs/implementation/evidence/zz-test/copy-of-a0-02';
  for(const [p,b] of Object.entries(base.records.files))if(p.startsWith(A0+'/'))r.files[COPY+p.slice(A0.length)]=b;
  const s=selectRecord(r,'stop-v1',{...FACTS,commits:{...FACTS.commits}},base.campaigns['stop-v1']);
  expect([s.result,s.reasons]).toEqual(['RECORD_INVALID',['RECORD_INVALID:INDEX_UNREADABLE']]);
 });
});

describe('A1 links file: an unreadable value (strict JSON gave none) follows SV-17',()=>{
 test('SVT05 H09 every requirement has gap TRACE_LINKS_UNREADABLE, every scenario reason TRACE_LINKS_UNREADABLE, linksState unreadable',()=>{
  const t=traceTable({...base,links:undefined});
  expect(new Set(t.requirements.map(q=>q.gap))).toEqual(new Set(['TRACE_LINKS_UNREADABLE']));
  expect(new Set(t.scenarios.map(s=>`${s.scope}/${s.reason}`))).toEqual(new Set(['unclassified/TRACE_LINKS_UNREADABLE']));expect(t.counts.linksState).toBe('unreadable');
 });
});

describe('A2 an issue that names two cases',()=>{
 test('SVT17 H10 A2 "s1-normal:ERROR:s1-emergency-coast" refuses the record with SUMMARY_ISSUES; the link to either case is not current',()=>{
  const r=variant({summary:ISSUE('s1-normal:ERROR:s1-emergency-coast')});
  for(const caseId of ['s1-emergency-coast','s1-normal']){const t=T(r,caseId),s=t.records['stop-v1'];
   expect([s.result,s.reasons]).toEqual(['RECORD_INVALID',['RECORD_INVALID:SUMMARY_ISSUES']]);expect(ev(t)).toEqual(['invalid',['RECORD_INVALID:SUMMARY_ISSUES']]);}
 });
 test('SVT17 H11 A2 nothing of the two-case issue, neither its text nor its ERROR token as a code, reaches the public table',()=>{
  const t=T(variant({summary:ISSUE('s1-normal:ERROR:s1-emergency-coast')}));expect(JSON.stringify(t)).not.toContain('ERROR');
 });
 test('SVT17 H12 SV-18 step 11, five rules: first only, last only, same at both ends, two cases, none',()=>{
  const ids=new Set(['s1-normal','s1-emergency-coast']);
  expect(normalizeIssue('s1-normal:STOP_X',ids)).toEqual({caseId:'s1-normal',code:'STOP_X'});
  expect(normalizeIssue('STOP_X:s1-emergency-coast',ids)).toEqual({caseId:'s1-emergency-coast',code:'STOP_X'});
  expect(normalizeIssue('s1-normal:STOP_X:s1-normal',ids)).toEqual({caseId:'s1-normal',code:'STOP_X'});
  expect(normalizeIssue('s1-normal',ids)).toEqual({caseId:'s1-normal',code:'ISSUE_TEXT_WITHHELD'});
  expect(normalizeIssue('s1-normal:ERROR:s1-emergency-coast',ids)).toBeNull();
  expect(normalizeIssue('s1-emergency-coast:s1-normal',ids)).toBeNull();
  expect(normalizeIssue('STOP_X:s1-normalX',ids)).toBeNull();
 });
 test('SVT17 H13 A2 with one case at both ends stays a RECORD_ISSUE of that case only',()=>{
  const t=T(variant({summary:ISSUE('s1-emergency-coast:STOP_X:s1-emergency-coast')}));
  expect(t.records['stop-v1'].result).toBe('selected');expect(t.caseEvidence['stop-v1']!['s1-emergency-coast']).toMatchObject({status:'REPORT_INVALID:RECORD_ISSUE',issueCodes:['STOP_X']});
  expect(ev(t)).toEqual(['invalid',['REPORT_INVALID:RECORD_ISSUE']]);
 });
});
