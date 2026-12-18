// SVT02–SVT09, SVT14 (link part): the two-way table on the real inputs at HEAD, with Git facts fixed at the pin 9fba2c53 (spec F1),
// so a later re-pin of a branch does not change these expectations. Overlays are in memory only.
import {beforeAll,describe,expect,test} from 'vitest';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {collectTraceInputs,gitFacts,placedCommits} from '../../scripts/safety-trace-inputs';
import {canonicalBytes,traceTable} from '../../src/safety-trace/trace';
import type {Catalog,GitFacts,SafetyTraceV1,TraceInputs} from '../../src/safety-trace/types';

const ROOT=`${__dirname}/../../../..`,FIX=`${__dirname}/../fixtures/safety-trace`;
const FACTS:GitFacts=JSON.parse(readFileSync(`${FIX}/git-facts-9fba2c53.json`,'utf8'));
const DIGESTS=new Map((JSON.parse(readFileSync(`${FIX}/reference-digests.json`,'utf8')).digests as [string,string,string][]).map(([c,k,d])=>[`${c}/${k}`,d]));
const EMPTY=JSON.parse(readFileSync(`${__dirname}/../../fixtures/safety-trace/trace-links-v1.json`,'utf8'));
const A0='docs/implementation/evidence/arm-track/a0-candidate-02-9fba2c53-lab-9152866-2026-12-13';
const AFTER='4bd73121bafe8c0c22ec0af7546c9c38946df61a';
const ROOTSHA=execFileSync('git',['-C',ROOT,'rev-list','--max-parents=0','HEAD']).toString().split(/\s+/)[0]!;
let base:TraceInputs;
beforeAll(()=>{base={...collectTraceInputs(ROOT),git:FACTS};});
const enc=(s:string)=>new TextEncoder().encode(s),dec=(b:Uint8Array)=>new TextDecoder().decode(b);
const sha=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
const digest=(c:string,k:string)=>DIGESTS.get(`${c}/${k}`)!;
const link=(requirementId:string,catalog:string,caseId:string,d=digest(catalog,caseId))=>({requirementId,scenario:{catalog,caseId,definitionDigest:d},declarant:'role:safety-owner',declaredOn:'2026-12-20',basis:'the emergency stop starts this case'});
const oos=(catalog:string,caseId:string,d=digest(catalog,caseId))=>({scenario:{catalog,caseId,definitionDigest:d},declarant:'role:project-owner',declaredOn:'2026-12-20',reason:'a normal stop, outside the safety function'});
const file=(links:unknown[]=[],outOfScope:unknown[]=[],top:Record<string,unknown>={})=>({...EMPTY,links,outOfScope,...top});
/** Edit one a0-02 file as JSON and rehash its index entry, replace raw bytes, or copy the record to a new dir. */
function records(edit:{rel?:string;fn?:(o:any)=>any;bytes?:Uint8Array;copyTo?:string}={}):TraceInputs['records']{
 const files={...base.records.files};
 if(edit.copyTo)for(const [p,b] of Object.entries(base.records.files))if(p.startsWith(A0+'/'))files[edit.copyTo+p.slice(A0.length)]=b;
 const dir=edit.copyTo??A0;
 if(edit.rel&&edit.bytes)files[`${dir}/${edit.rel}`]=edit.bytes;
 else if(edit.rel&&edit.fn){const b=enc(JSON.stringify(edit.fn(JSON.parse(dec(files[`${dir}/${edit.rel}`]!)))));files[`${dir}/${edit.rel}`]=b;
  const idx=JSON.parse(dec(files[`${dir}/index.json`]!));for(const v of Object.values(idx.campaigns) as any[])if(v?.file===edit.rel)v.sha256=sha(b);files[`${dir}/index.json`]=enc(JSON.stringify(idx));}
 return {files};
}
const realFacts=(pin:string,r=base.records)=>gitFacts(ROOT,pin,placedCommits(r));
const T=(over:Partial<TraceInputs>={})=>traceTable({...base,...over});
const noted=()=>({...base.campaigns,'stop-v1':{...(base.campaigns['stop-v1'] as object),note:'changed note only'}}) as Record<Catalog,unknown>;
const theLink=(t:SafetyTraceV1)=>t.requirements.flatMap(q=>q.links)[0]!;
const evCounts=(t:SafetyTraceV1)=>[t.counts.linksEvidenceCurrent,t.counts.linksEvidenceStale,t.counts.linksEvidenceNone,t.counts.linksEvidenceInvalid];
const walk=(v:unknown,f:(k:string,v:unknown,path:string)=>void,path=''):void=>{if(Array.isArray(v))v.forEach((x,i)=>walk(x,f,`${path}/${i}`));
 else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){f(k,x,`${path}/${k}`);walk(x,f,`${path}/${k}`);}};

describe('SVT04 the empty first links file on the real data',()=>{
 test('SVT04 counts, design links, records and gaps',()=>{
  const t=T();
  expect(t.counts).toMatchObject({requirements:2,requirementsWithScenario:0,scenarios:39,scenariosUnclassified:39,scenariosLinked:0,links:0,linksReviewNeeded:0});
  expect(t.designLinks.map(l=>`${l.design}/${l.stopFunction}->${l.requirementId}`)).toEqual(['serve-hw-a-v1/emergency->req-estop','serve-hw-b-v1/emergency->req-estop-contactor','serve-hw-c-v1/emergency->req-estop']);
  expect(t.designLinks.every(l=>l.resolves==='resolved')).toBe(true);
  expect([t.records['stop-v1'].result,t.records['stop-v1'].relation,t.records['stop-v1'].candidateId,t.records['stop-v1'].selected]).toEqual(['selected','at_pin','a0-candidate-02',A0]);
  expect(t.records['fault-v1'].considered.some(c=>c.dir.includes('v16-r4-candidate-02')&&c.status==='RECORD_FORMAT_UNSUPPORTED')).toBe(true);
  expect(t.requirements.map(q=>[q.id,q.gap])).toEqual([['req-estop','NO_SCENARIO'],['req-estop-contactor','NO_SCENARIO']]);
  expect(Object.keys(t.caseEvidence['stop-v1'])).toHaveLength(16);expect(Object.keys(t.caseEvidence['fault-v1'])).toHaveLength(0);
 });
 test('SVT04 inputs: exactly five entries, the pin, and no commit by path',()=>{
  const t=T();expect(Object.keys(t.inputs).sort()).toEqual(['campaigns','designs','links','pin','register']);
  expect(t.inputs.pin).toBe(FACTS.pin);expect(Object.values(t.inputs).every(v=>/^[0-9a-f]{40}$|^[0-9a-f]{64}$/.test(String(v)))).toBe(true);
 });
 test('SVT04 record limits are the two keys; the JSON holds no Vietnamese text written by the Lab',()=>{
  const t=T();for(const c of ['stop-v1','fault-v1'] as Catalog[])expect(t.records[c].limits).toEqual(['safetyTrace.evidence.limit.hash','safetyTrace.evidence.limit.swap']);
  expect(t.limits).toEqual(['safetyTrace.limit.1','safetyTrace.limit.2','safetyTrace.limit.3']);
  expect(dec(canonicalBytes(t))).not.toMatch(/[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệịỉĩọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i);
 });
 test('SVT04 the scenarios are sorted by (catalog, caseId), and the same caseId in two catalogs would be two scenarios',()=>{
  const t=T(),keys=t.scenarios.map(s=>JSON.stringify([s.catalog,s.caseId]));expect(keys).toEqual([...keys].sort());
  expect(new Set(keys).size).toBe(39);
 });
});
describe('SVT07 the evidence column',()=>{
 const one=(over:Partial<TraceInputs>={},l=link('req-estop','stop-v1','s1-emergency-coast'))=>T({links:file([l]),...over});
 test('SVT07 a link with the current digest at the pin is current',()=>{const t=one();expect([theLink(t).evidence,theLink(t).evidenceCodes,theLink(t).review]).toEqual(['current',[],'none']);
  expect(evCounts(t)).toEqual([1,0,0,0]);expect(t.counts).toMatchObject({links:1,requirementsWithScenario:1,scenariosLinked:1});
  expect(t.requirements.find(q=>q.id==='req-estop')!.gap).toBeUndefined();});
 test('SVT07 a pin after the record is stale with SOURCE_NOT_PIN',()=>{const t=one({git:realFacts(AFTER)});expect([theLink(t).evidence,theLink(t).evidenceCodes]).toEqual(['stale',['SOURCE_NOT_PIN']]);expect(evCounts(t)).toEqual([0,1,0,0]);});
 test('SVT07 a changed campaign note is stale with CAMPAIGN_CHANGED, and the link review stays none',()=>{
  const t=one({campaigns:noted()});expect([theLink(t).evidence,theLink(t).evidenceCodes,theLink(t).review]).toEqual(['stale',['CAMPAIGN_CHANGED'],'none']);});
 test('SVT07 a link to a fault-v1 case is none with NO_CASE_RESULT_IN_GIT',()=>{
  const t=one({},link('req-estop','fault-v1','m01-encoder-dropout-right'));expect([theLink(t).evidence,theLink(t).evidenceCodes]).toEqual(['none',['NO_CASE_RESULT_IN_GIT']]);expect(evCounts(t)).toEqual([0,0,1,0]);});
 const cases:[string,()=>Partial<TraceInputs>,string,string,string[]][]=[
  ['R01',()=>({records:records({rel:'index.json',bytes:enc('{not json')})}),'s1-emergency-coast','invalid',['RECORD_INVALID:INDEX_UNREADABLE']],
  ['C17',()=>({records:records({rel:'records/stop-v1-summary.json',fn:s=>{for(const r of s.reports)if(r.caseId==='s1-normal')r.report.digest='0'.repeat(64);return s;}})}),'s1-normal','invalid',['REPORT_INVALID:DIGEST']],
  ['S13',()=>({records:records({rel:'index.json',bytes:enc(JSON.stringify((({candidateId:_a,release:_b,identityStable:_c,...i})=>i)(JSON.parse(dec(base.records.files[`${A0}/index.json`]!)))))})}),'s1-emergency-coast','none',['RECORD_FORMAT_UNSUPPORTED']],
  ['A02',()=>({records:records({copyTo:'docs/implementation/evidence/zz-test/copy',rel:'records/stop-v1-summary.json',fn:s=>({...s,issues:['s1-normal:STOP_X']})})}),'s1-emergency-coast','none',['RECORD_AMBIGUOUS']],
  ['H02',()=>({git:{...FACTS,shallow:true}}),'s1-emergency-coast','none',['HISTORY_UNAVAILABLE']],
  ['G02',()=>({git:realFacts(ROOTSHA)}),'s1-emergency-coast','none',['NO_RECORD']],
  ['G01',()=>({git:realFacts(AFTER),campaigns:noted()}),'s1-emergency-coast','stale',['SOURCE_NOT_PIN','CAMPAIGN_CHANGED']],
 ];
 for(const [id,over,caseId,ev,codes] of cases)test(`SVT07 ${id} maps to ${ev} ${codes.join(' ')}`,()=>{
  const t=one(over(),link('req-estop','stop-v1',caseId)),l=theLink(t);
  expect(l.evidence).toBe(ev);for(const c of codes)expect(l.evidenceCodes.some(x=>x.includes(c)),`${id} ${JSON.stringify(l.evidenceCodes)} has ${c}`).toBe(true);
  expect(evCounts(t)).toEqual(['current','stale','none','invalid'].map(x=>x===ev?1:0));
 });
 test('SVT07 caseEvidence holds only status, verdict, invariants {id,result}, limits and issueCodes',()=>{
  for(const e of Object.values(T().caseEvidence['stop-v1'])){expect(Object.keys(e).every(k=>['status','verdict','invariants','limits','issueCodes'].includes(k))).toBe(true);
   for(const i of e.invariants)expect(Object.keys(i).sort()).toEqual(['id','result']);}
 });
});
describe('SVT14 a link or a scope declaration whose case changed',()=>{
 test('SVT14 an old digest needs review: both digests shown, evidence not evaluated, counts move',()=>{
  const old='e'.repeat(64),t=T({links:file([link('req-estop','stop-v1','s1-emergency-coast',old),link('req-estop-contactor','stop-v1','s2-emergency-coast')])}),l=t.requirements.find(q=>q.id==='req-estop')!.links[0]!;
  expect([l.review,l.reviewCode,l.scenario.definitionDigest,l.scenario.currentDigest,l.evidence,l.evidenceCodes]).toEqual(['review_needed','SCENARIO_CHANGED',old,digest('stop-v1','s1-emergency-coast'),'not_evaluated',['LINK_REVIEW_NEEDED']]);
  expect([t.counts.links,t.counts.linksReviewNeeded]).toEqual([1,1]);
  expect(t.requirements.find(q=>q.id==='req-estop')!.gap).toBe('LINKS_REVIEW_NEEDED');
  expect(t.scenarios.find(s=>s.caseId==='s1-emergency-coast')).toMatchObject({scope:'review_needed',reason:'SCENARIO_CHANGED',requirementIds:[]});
 });
 test('SVT14 an out-of-scope declaration with an old digest is review_needed; with the current digest out_of_scope',()=>{
  const t=T({links:file([],[oos('stop-v1','s1-normal','e'.repeat(64)),oos('stop-v1','s2-normal')])});
  expect(t.scenarios.find(s=>s.caseId==='s1-normal')!.scope).toBe('review_needed');
  expect(t.scenarios.find(s=>s.caseId==='s2-normal')).toMatchObject({scope:'out_of_scope',outOfScope:{declarant:'role:project-owner',declaredOn:'2026-12-20'}});
  expect([t.counts.scenariosOutOfScope,t.counts.scenariosReviewNeeded,t.counts.scenariosUnclassified]).toEqual([1,1,37]);
 });
});
describe('SVT02 SVT03 SVT06 SVT05 binding and exact names',()=>{
 test('SVT02 a register digest one character off: every entry unbound, no link counted',()=>{
  const reg={...EMPTY.register,digest:EMPTY.register.digest.slice(0,-1)+'0'},t=T({links:file([link('req-estop','stop-v1','s1-emergency-coast')],[oos('stop-v1','s1-normal')],{register:reg})});
  expect(t.unboundDeclarations).toEqual([{kind:'link',path:'/links/0',code:'TRACE_REGISTER_MISMATCH'},{kind:'outOfScope',path:'/outOfScope/0',code:'TRACE_REGISTER_MISMATCH'}]);
  expect([t.counts.links,t.counts.scenariosLinked,t.counts.scenariosOutOfScope]).toEqual([0,0,0]);
  for(const id of ['s1-emergency-coast','s1-normal'])expect(t.scenarios.find(s=>s.caseId===id)).toMatchObject({scope:'unclassified',reason:'TRACE_REGISTER_MISMATCH'});
 });
 test('SVT02 a design bound to another register revision is a problem and loses its design links',()=>{
  const designs=base.designs.map((d:any)=>d.id==='serve-hw-b-v1'?{...d,safetyRequirementsRef:{...d.safetyRequirementsRef,revision:2}}:d),t=T({designs});
  expect(t.problems).toContainEqual({code:'TRACE_DESIGN_REGISTER_MISMATCH',path:'serve-hw-b-v1'});
  expect(t.designLinks.map(l=>l.design)).toEqual(['serve-hw-a-v1','serve-hw-c-v1']);
 });
 test('SVT03 names match exactly: case, a near requirement id, and a trailing space',()=>{
  const t=T({links:file([link('req-estop','stop-v1','S1-normal','a'.repeat(64)),link('req-estop-contact','stop-v1','s1-normal'),link('req-estop ','stop-v1','s1-normal')])});
  expect(t.problems.map(p=>`${p.code}:${p.path}`).sort()).toEqual(['TRACE_REQUIREMENT_UNKNOWN:/links/1','TRACE_REQUIREMENT_UNKNOWN:/links/2','TRACE_SCENARIO_UNKNOWN:/links/0']);
  expect(t.counts.links).toBe(0);
 });
 test('SVT03 a req-estop link is never counted for req-estop-contactor',()=>{
  const t=T({links:file([link('req-estop','stop-v1','s1-emergency-coast')])});
  expect(t.requirements.find(q=>q.id==='req-estop-contactor')).toMatchObject({gap:'NO_SCENARIO',links:[]});
 });
 test('SVT06 unknown cases in links and in outOfScope are problems with pointers; the valid entries still count',()=>{
  const t=T({links:file([link('req-estop','stop-v1','s9-none','a'.repeat(64)),link('req-estop','stop-v1','s1-emergency-coast')],[oos('fault-v1','m99','a'.repeat(64)),oos('stop-v1','s1-normal')])});
  expect(t.problems.map(p=>`${p.code}:${p.path}`)).toEqual(['TRACE_SCENARIO_UNKNOWN:/links/0','TRACE_SCENARIO_UNKNOWN:/outOfScope/0']);
  expect([t.counts.links,t.counts.scenariosOutOfScope]).toEqual([1,1]);
 });
 test('SVT05 a refused links file: every requirement and scenario says TRACE_LINKS_UNREADABLE and counts say unreadable',()=>{
  for(const links of [file([{...link('req-estop','stop-v1','s1-normal'),declarant:'Nguyen Van A'}]),undefined]){const t=T({links});
   expect(t.requirements.every(q=>q.gap==='TRACE_LINKS_UNREADABLE')).toBe(true);
   expect(t.scenarios.every(s=>s.scope==='unclassified'&&s.reason==='TRACE_LINKS_UNREADABLE')).toBe(true);
   expect(t.counts).toEqual({requirements:2,scenarios:39,linksState:'unreadable'});}
 });
});
describe('SVT08 references are information, not errors',()=>{
 test('SVT08 three shared safety-chain signals and three devices not in a design, each with the note key',()=>{
  const t=T(),shared=t.references.filter(r=>r.code==='TRACE_SIGNAL_SHARED'),missing=t.references.filter(r=>r.code==='TRACE_DEVICE_NOT_IN_DESIGN');
  expect(shared.map(r=>[r.signal,r.requirementIds,r.designs])).toEqual(['estop-chain','sto-left','sto-right'].map(s=>[s,['req-estop','req-estop-contactor'],['serve-hw-a-v1','serve-hw-b-v1','serve-hw-c-v1']]));
  expect(missing.map(r=>[r.design,r.requirementId,r.devices,r.note])).toEqual([
   ['serve-hw-a-v1','req-estop-contactor',['contactor'],'DESIGN_HAS_NO_STOP_FUNCTION_FOR_REQUIREMENT'],
   ['serve-hw-b-v1','req-estop',['drive-left','drive-right'],'DESIGN_HAS_NO_STOP_FUNCTION_FOR_REQUIREMENT'],
   ['serve-hw-c-v1','req-estop-contactor',['contactor'],'DESIGN_HAS_NO_STOP_FUNCTION_FOR_REQUIREMENT']]);
  expect(dec(canonicalBytes(t))).not.toContain('không áp dụng');
 });
});
describe('SVT09 the same inputs give the same bytes',()=>{
 test('SVT09 twice the same bytes; another order of the record files gives the same bytes',()=>{
  const a=canonicalBytes(T());expect(canonicalBytes(T())).toEqual(a);
  const rev={files:Object.fromEntries(Object.entries(base.records.files).reverse())};expect(canonicalBytes(T({records:rev}))).toEqual(a);
 });
 test('SVT09 the only boolean key is accepted, always false; no key named ok, passed, verified, ready or compliant',()=>{
  const t=T({links:file([link('req-estop','stop-v1','s1-emergency-coast')])}),bools:string[]=[],bad:string[]=[];
  walk(t,(k,v,p)=>{if(typeof v==='boolean')bools.push(`${p}=${v}`);if(['ok','passed','verified','ready','compliant'].includes(k))bad.push(p);});
  expect(bools.every(b=>/\/accepted=false$/.test(b))).toBe(true);expect(bools.length).toBe(2);expect(bad).toEqual([]);
 });
});
