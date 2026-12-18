// SVT01, SVT05, SVT12, SVT13 (file part): the links file is refused as a whole, with each error's JSON pointer.
import {describe,expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {checkTraceLinks} from '../../src/safety-trace/links';

const empty=JSON.parse(readFileSync(`${__dirname}/../../fixtures/safety-trace/trace-links-v1.json`,'utf8'));
const D='a'.repeat(64),D2='b'.repeat(64);
const link=(over:Record<string,unknown>={})=>({requirementId:'req-estop',scenario:{catalog:'stop-v1',caseId:'s1-emergency-coast',definitionDigest:D},declarant:'role:safety-owner',declaredOn:'2026-12-20',basis:'emergency stop through the safety relay',...over});
const scope=(over:Record<string,unknown>={})=>({scenario:{catalog:'stop-v1',caseId:'s1-normal',definitionDigest:D},declarant:'role:project-owner',declaredOn:'2026-12-20',reason:'normal stop is not a safety function',...over});
const file=(links:unknown[]=[],outOfScope:unknown[]=[],top:Record<string,unknown>={})=>({...empty,links,outOfScope,...top});
const codes=(raw:unknown)=>{const r=checkTraceLinks(raw);return {links:r.links,codes:r.problems.map(p=>`${p.code}:${p.path}`)};};
const refused=(raw:unknown,code:string)=>{const r=codes(raw);expect(r.links).toBeNull();expect(r.codes).toContain(code);};

describe('the links file',()=>{
 test('SVT01 the empty first file is valid and unchanged',()=>expect(checkTraceLinks(empty)).toEqual({links:empty,problems:[]}));
 test('SVT01 a declarant outside the role list is refused (a free-form id and an unknown role)',()=>{
  refused(file([link({declarant:'id:abc'})]),'TRACE_FILE_INVALID:/links/0/declarant');refused(file([link({declarant:'role:other'})]),'TRACE_FILE_INVALID:/links/0/declarant');});
 test('SVT01 a date that does not exist is refused',()=>refused(file([link({declaredOn:'2026-02-30'})]),'TRACE_FILE_INVALID:/links/0/declaredOn'));
 test('SVT01 a definition digest of 63 characters is refused',()=>refused(file([link({scenario:{catalog:'stop-v1',caseId:'s1-normal',definitionDigest:D.slice(1)}})]),'TRACE_FILE_INVALID:/links/0/scenario/definitionDigest'));
 test('SVT01 an unknown field is refused',()=>refused(file([link({name:'x'})]),'TRACE_FILE_INVALID:/links/0/name'));
 test('SVT01 an empty basis and a basis of 501 characters are refused',()=>{
  refused(file([link({basis:''})]),'TRACE_FILE_INVALID:/links/0/basis');refused(file([link({basis:'a'.repeat(501)})]),'TRACE_FILE_INVALID:/links/0/basis');});
 test('SVT01 a basis of exactly 500 characters is accepted (Review Focus 5)',()=>expect(codes(file([link({basis:'a'.repeat(500)})])).codes).toEqual([]));
 test('SVT01 schemaVersion 2 is refused',()=>refused(file([],[],{schemaVersion:2}),'TRACE_FILE_INVALID:/schemaVersion'));
 test('SVT01 a control character in basis is refused (Review Focus 5)',()=>refused(file([link({basis:'stop\u0007'})]),'TRACE_FILE_INVALID:/links/0/basis'));
 test('SVT01 a missing field and a non-object are refused, every error reported in pointer order',()=>{
  const {declarant:_,...noDeclarant}=link();const r=codes(file([noDeclarant,7]));
  expect(r.links).toBeNull();expect(r.codes).toEqual(['TRACE_FILE_INVALID:/links/0/declarant','TRACE_FILE_INVALID:/links/1']);
  expect(codes(null).codes).toEqual(['TRACE_FILE_INVALID:']);
 });
});
describe('SVT05 duplicates and conflicts refuse the file',()=>{
 test('SVT05 two links with the same (requirementId, catalog, caseId)',()=>refused(file([link(),link()]),'TRACE_LINK_DUPLICATE:/links/1'));
 test('SVT05 two out-of-scope declarations of one scenario',()=>refused(file([],[scope(),scope()]),'TRACE_SCOPE_DUPLICATE:/outOfScope/1'));
 test('SVT05 a scenario both linked and out of scope',()=>refused(file([link({scenario:{catalog:'stop-v1',caseId:'s1-normal',definitionDigest:D}})],[scope()]),'TRACE_SCOPE_CONFLICT:/outOfScope/0'));
 test('SVT05 two links to one scenario with two digests',()=>refused(file([link(),link({requirementId:'req-estop-contactor',scenario:{catalog:'stop-v1',caseId:'s1-emergency-coast',definitionDigest:D2}})]),'TRACE_DIGEST_CONFLICT:/links/1'));
 test('SVT05 the same caseId in two catalogs is two scenarios, not a duplicate',()=>expect(codes(file([link(),link({scenario:{catalog:'fault-v1',caseId:'s1-emergency-coast',definitionDigest:D2}})])).codes).toEqual([]));
});
describe('SVT12 claims in free text refuse the file, negation included',()=>{
 test('SVT12 basis "PL d"',()=>refused(file([link({basis:'PL d'})]),'TRACE_TEXT_CLAIM:/links/0/basis'));
 test('SVT12 basis "đạt an toàn"',()=>refused(file([link({basis:'đạt an toàn'})]),'TRACE_TEXT_CLAIM:/links/0/basis'));
 test('SVT12 reason "SIL 2"',()=>refused(file([],[scope({reason:'SIL 2'})]),'TRACE_TEXT_CLAIM:/outOfScope/0/reason'));
 test('SVT12 a negated claim "không đạt an toàn" is refused too (SV-23 (a))',()=>refused(file([link({basis:'không đạt an toàn'})]),'TRACE_TEXT_CLAIM:/links/0/basis'));
});
describe('SVT13 private data in free text refuses the file',()=>{
 for(const s of ['a.b@example.com','see https://x.y','host 10.0.0.12','/Users/x/notes'])
  test(`SVT13 basis with ${s}`,()=>refused(file([link({basis:s})]),'TRACE_TEXT_PRIVATE:/links/0/basis'));
 test('SVT13 known limit: a plain personal name in basis is accepted (SV-28 review)',()=>expect(codes(file([link({basis:'Nguyễn Văn An'})])).codes).toEqual([]));
});
