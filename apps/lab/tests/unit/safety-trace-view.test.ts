// WEB43 (unit part), SV-10, SV-13–SV-15, B4: the safety trace block built from the shipped sample, in three languages.
import {afterEach,describe,expect,test,vi} from 'vitest';
vi.hoisted(()=>{(globalThis as Record<string,unknown>).localStorage={getItem:()=>'vi',setItem:()=>{}};(globalThis as Record<string,unknown>).document={documentElement:{lang:'vi'}};});
import {readFileSync} from 'node:fs';
import {setLocale} from '../../src/i18n';
import {LABELS,SCOPES,safetyTraceHtml} from '../../src/safety-trace/view';
import {SV10_KEYS,SV10_TEXT,fixedTextAllowed} from '../../src/safety-trace/text';
import type {SafetyTraceV1} from '../../src/safety-trace/types';

const SHIPPED:SafetyTraceV1=JSON.parse(readFileSync(`${__dirname}/../../public/samples/safety-trace/safety-trace.json`,'utf8'));
const ALL=new Set(SCOPES),LANGS=['vi','ja','en'] as const;
const html=(lang:(typeof LANGS)[number],t=SHIPPED,filter=ALL,sv10=SV10_TEXT)=>{setLocale(lang);return safetyTraceHtml(t,filter,sv10);};
const count=(h:string,re:RegExp)=>(h.match(re)??[]).length;
const R3_EN3="A component's certification does not replace the robot's certification.";
afterEach(()=>setLocale('vi'));
/** The shipped table with one current link and one invalid link added to req-estop, to show the evidence column. */
const withLinks=(basis='the emergency stop starts this case'):SafetyTraceV1=>{
 const t=structuredClone(SHIPPED),q=t.requirements[0]!;const s=t.scenarios.find(x=>x.catalog==='stop-v1'&&x.caseId==='s1-emergency-coast')!;
 const base={declarant:'role:safety-owner' as const,declaredOn:'2026-12-20',basis,declared:'declared' as const,runnable:'runner_in_source' as const,review:'none' as const};
 q.links=[{...base,scenario:{catalog:'stop-v1',caseId:s.caseId,definitionDigest:s.definitionDigest},evidence:'current',evidenceCodes:[]},
  {...base,scenario:{catalog:'stop-v1',caseId:'s1-normal',definitionDigest:'a'.repeat(64)},evidence:'invalid',evidenceCodes:['REPORT_INVALID:DIGEST']},
  {...base,scenario:{catalog:'fault-v1',caseId:'m01-encoder-dropout-right',definitionDigest:'b'.repeat(64)},evidence:'none',evidenceCodes:['NO_CASE_RESULT_IN_GIT']}];
 return t;
};

describe('WEB43 the safety trace block',()=>{
 for(const lang of LANGS)test(`WEB43 SVT10 the three SV-10 sentences open the block in ${lang}, approved, each with its key`,()=>{
  const h=html(lang),first=h.indexOf('data-key="safetyTrace.limit.1"');
  expect(first).toBeGreaterThan(0);expect(first).toBeLessThan(h.indexOf('data-testid="safety-trace-requirements"'));
  SV10_KEYS.forEach((k,i)=>{expect(h).toContain(`data-key="${k}"`);expect(h).toContain(SV10_TEXT[lang][i]);expect(fixedTextAllowed(k,lang,SV10_TEXT[lang][i]!)).toBe('allowed');});
  expect(h).not.toContain('SV10_TRANSLATION_PENDING');expect(h).not.toContain(R3_EN3);
 });
 test('WEB43 SVT10 B4 regression (fixture): an unapproved translation is blocked and the approved Vietnamese sentence of the same key is shown',()=>{
  const sv10={vi:SV10_TEXT.vi,ja:[SV10_TEXT.ja[0],SV10_TEXT.ja[1].replace('証明','保証'),SV10_TEXT.ja[2]],en:[SV10_TEXT.en[0],SV10_TEXT.en[1],R3_EN3]} as typeof SV10_TEXT;
  const en=html('en',SHIPPED,ALL,sv10),ja=html('ja',SHIPPED,ALL,sv10);
  expect(en).not.toContain(R3_EN3);expect(en).toContain(`<p data-key="safetyTrace.limit.3" lang="vi" data-code="SV10_TRANSLATION_PENDING"><strong>${SV10_TEXT.vi[2]}</strong>`);
  expect(en).toContain(SV10_TEXT.en[0]);expect(en).toContain(SV10_TEXT.en[1]);expect(count(en,/data-code="SV10_TRANSLATION_PENDING"/g)).toBe(1);
  expect(ja).not.toContain(sv10.ja[1]);expect(ja).toContain(`<p data-key="safetyTrace.limit.2" lang="vi" data-code="SV10_TRANSLATION_PENDING"><strong>${SV10_TEXT.vi[1]}</strong>`);
  expect(ja).toContain(SV10_TEXT.ja[0]);expect(ja).toContain(SV10_TEXT.ja[2]);
  // a locale never inherits another locale's approval: the approved EN sentence given as JA is blocked too
  expect(html('ja',SHIPPED,ALL,{...SV10_TEXT,ja:[SV10_TEXT.en[0],SV10_TEXT.ja[1],SV10_TEXT.ja[2]]})).toContain('data-key="safetyTrace.limit.1" lang="vi" data-code="SV10_TRANSLATION_PENDING"');
 });
 test('WEB43 two requirements with NO_SCENARIO, 39 unclassified scenarios, and the record read from the shipped sample',()=>{
  const h=html('en');
  expect(count(h,/data-gap="NO_SCENARIO"/g)).toBe(2);expect(count(h,/<tr data-scope="unclassified">/g)).toBe(39);
  for(const c of ['stop-v1','fault-v1'] as const){const r=SHIPPED.records[c];
   expect(h).toContain(`data-catalog="${c}" data-result="${r.result}"`);if(r.candidateId)expect(h).toContain(`<span data-testid="safety-trace-candidate">${r.candidateId}</span>`);
   if(r.relation)expect(h).toContain(`<code>${r.relation}</code>`);}
 });
 test('WEB43 the scope filter: unticking unclassified leaves no scenario row',()=>{
  const h=html('en',SHIPPED,new Set(SCOPES.filter(s=>s!=='unclassified')));
  expect(count(h,/<tr data-scope=/g)).toBe(0);expect(h).toContain('id="asm-st-scope-unclassified" >');expect(h).toContain('id="asm-st-scope-linked" checked>');
 });
 test('WEB43 references and the two SV-22 limits are text from their keys, in each language',()=>{
  for(const lang of LANGS){const h=html(lang),i=LANGS.indexOf(lang);
   expect(count(h,new RegExp(LABELS.DESIGN_HAS_NO_STOP_FUNCTION_FOR_REQUIREMENT[i]!.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'))).toBe(3);
   expect(h).toContain(LABELS['safetyTrace.evidence.limit.hash'][i]);expect(h).toContain(LABELS['safetyTrace.evidence.limit.swap'][i]);}
  expect(html('vi')).toContain('Thiết kế này chưa có hàm dừng tham chiếu tới yêu cầu này.');
 });
 test('WEB43 the inputs line shows five short sha256 values',()=>{
  const line=html('en').split('data-testid="safety-trace-inputs"')[1]!.split('</p>')[0]!;
  expect(count(line,/<code>[0-9a-f]{12}<\/code>/g)).toBe(5);
 });
 test('WEB43 Review Focus 5: a basis with markup is shown as escaped text',()=>{
  const h=html('en',withLinks('<img src=x onerror=alert(1)>'));
  expect(h).not.toContain('<img');expect(h).toContain('&lt;img src=x onerror=alert(1)&gt;');
 });
 test('WEB43 SV-15 invalid and none have different labels and classes; nothing is green',()=>{
  for(const lang of LANGS){const h=html(lang,withLinks());
   expect(h).toContain('class="chip ev-invalid" data-evidence="invalid"');expect(h).toContain('class="chip ev-none" data-evidence="none"');
   const i=LANGS.indexOf(lang);expect(LABELS['evidence.invalid'][i]).not.toBe(LABELS['evidence.none'][i]);
   expect(h).toContain(LABELS['evidence.invalid'][i]);expect(h).toContain(LABELS['evidence.none'][i]);
   expect(h).not.toMatch(/green|#0f0|--ok\b|\bok\b"|success/i);}
 });
 test('WEB43 accessibility: every th has scope=col; every scroll region is focusable, a region and labelled',()=>{
  const h=html('ja',withLinks());
  expect(count(h,/<th(?=[\s>])(?![^>]*scope="col")/g)).toBe(0);expect(count(h,/<th scope="col">/g)).toBeGreaterThan(10);
  const wraps=h.match(/<div class="eng-table-wrap"[^>]*>/g)!;expect(wraps.length).toBe(3);
  for(const w of wraps)expect(w).toMatch(/tabindex="0" role="region" aria-label="[^"]+"/);
  expect(h).toContain('<fieldset class="safety-trace-filter"><legend>');
 });
 test('SVT10 every fixed text of the block, in all three languages, is not rejected by the text check',()=>{
  for(const [k,texts] of Object.entries(LABELS))LANGS.forEach((lang,i)=>expect(fixedTextAllowed(`safetyTrace.label.${k}`,lang,texts[i]!),`${k} ${lang}`).not.toBe('rejected'));
 });
});
