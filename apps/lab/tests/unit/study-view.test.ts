import {expect,test,vi} from 'vitest';
vi.hoisted(()=>{(globalThis as Record<string,unknown>).localStorage={getItem:()=>'vi',setItem:()=>{}};(globalThis as Record<string,unknown>).document={documentElement:{lang:'vi'}};});
import {setLocale} from '../../src/i18n';
import {evidenceLadder} from '../../src/reports/ladder';
import {ladderStripHtml} from '../../src/reports/ladder-view';
import type {SourceRef} from '../../src/shared/engineering';
import {studyDigest,type EngineeringStudyV1,type StudyProblem} from '../../src/studies/document';
import {evaluateStudy} from '../../src/studies/evaluate';
import {MODELS} from '../../src/studies/models';
import {sampleStudy} from '../../src/studies/samples';
import {sensitivity,type SeekResult} from '../../src/studies/sensitivity';
import {alwaysLine,assumptionText,noteText,outputName,parameterName,reasonWord,requirementWord,seekText,studiesPageHtml,type StudyViewState} from '../../src/studies/study-view';

const ALWAYS='Phép tính trên model giả định. Không phải mô phỏng, không phải số đo.';
const EVIL='"><img src=x onerror=alert(1)>';
const LANGS=['vi','ja','en'] as const;
const CODES=['EXAMPLE_VALUE','EDITED_ON_PAGE','ENTERED_ON_PAGE','DESIGN_ASSUMPTION','SUM_OF_LINKS','MIDPOINT_OF_PORT_RANGE','SOURCE_UNREADABLE','HARDCODED_IN:design/engineering-estimates.ts'];
const SEEKS:SeekResult[]=[{status:'found',value:12.3456,unit:'kg'},{status:'met_at_both_ends'},{status:'not_met_at_both_ends'},{status:'multiple_boundaries',count:2,first:41.2345,unit:'kg'},{status:'outside_domain'}];
const state=(study:EngineeringStudyV1=sampleStudy('drive-v1'),extra:Partial<StudyViewState>={},design:SourceRef[]=[]):StudyViewState=>{
 const result=evaluateStudy(study,design);
 return {modelVersion:study.model.version,origin:'sample',study,result,sensitivity:sensitivity(study,design),seek:{},fieldErrors:{},pendingRange:{},importProblems:[],designProblems:[],
  ladderHtml:ladderStripHtml(evidenceLadder('study',{result}),{testid:'study-ladder'}),...extra};
};
const render=(...a:Parameters<typeof state>)=>studiesPageHtml(state(...a));
/** The inner text of the first element with this testid, up to the first closing tag of its own name. */
const block=(html:string,testid:string)=>{
 const at=html.indexOf(`data-testid="${testid}"`);expect(at,testid).toBeGreaterThan(-1);
 const tag=/^<(\w+)/.exec(html.slice(html.lastIndexOf('<',at)))![1]!;
 return html.slice(html.lastIndexOf('<',at),html.indexOf(`</${tag}>`,at));
};
const rows=(html:string)=>[...block(html,'study-measure-first').matchAll(/<tr data-parameter="(\w+)"/g)].map(m=>m[1]);

test('ES-84 the line that this is neither a simulation nor a measurement shows once, outside any <details>',()=>{
 const html=render(),at=html.indexOf('data-testid="study-always"'),open=html.lastIndexOf('<details',at);
 expect(html.match(/data-testid="study-always"/g)).toHaveLength(1);expect(block(html,'study-always')).toContain(ALWAYS);
 if(open>=0)expect(html.slice(open,at)).toContain('</details>');
 expect(html.match(/<(?:input|select|button)[^>]*>/)![0]).toContain('id="study-model"');
});
test('results: outputs with units, the requirement in words with an icon, the parameter level',()=>{
 const html=render();
 expect(block(html,'study-out-motorTorqueNm')).toContain('0.0832 N·m');
 const card=block(html,'study-requirement');
 expect(card).toContain('data-status="tested"');expect(card).toContain('data-reason=""');expect(card).toContain('đạt trong model này');expect(card).toContain('<svg');expect(card).toContain('0.237 N·m');
 expect(block(html,'study-level')).toContain('Giả định');
 const low=sampleStudy('drive-v1');low.parameters.continuousMotorTorqueNm!.value=0.05;
 const bad=block(render(low),'study-requirement');expect(bad).toContain('data-status="failed"');expect(bad).toContain('data-reason="REQUIREMENT_NOT_MET"');expect(bad).toContain('Yêu cầu không đạt trong model này');
 expect(block(html,'study-digest')).toContain(`data-digest="${studyDigest(sampleStudy('drive-v1'))}"`);
});
test('ES-85 the measure-first table follows the ranking; unranged parameters and the method limit always show',()=>{
 const s=state(),html=studiesPageHtml(s);
 expect(rows(html)).toEqual(s.sensitivity.ranked.map(x=>x.parameter));
 expect(block(html,'study-measure-first').match(/<meter [^>]*aria-label="/g)).toHaveLength(6);
 for(const n of ['gearRatio','continuousMotorTorqueNm'])expect(block(html,'study-unranged')).toContain(parameterName(n));
 expect(block(html,'study-method-limit')).toContain('Mỗi lần đổi một tham số. Không nói gì về hai tham số cùng đổi.');
});
test('ES-52 a parameter with an effective manufacturer source is not in the measure-first table',()=>{
 const ref:SourceRef={kind:'manufacturer',documentId:'ds',revision:'r3',locator:'4.2',contentSha256:'a'.repeat(64)};
 const d=sampleStudy('drive-v1');d.parameters.massKg!.source={kind:'manufacturer',refs:[ref]};
 const s=state(d,{},[ref]);expect(s.sensitivity.ranked.map(x=>x.parameter)).toContain('massKg');
 expect(rows(studiesPageHtml(s))).toEqual(s.sensitivity.measureFirst);expect(s.sensitivity.measureFirst).not.toContain('massKg');
});
test('the swing is printed in the unit of the basis, never in the unit of the parameter',()=>{
 const s=state(),table=block(studiesPageHtml(s),'study-measure-first');
 expect(s.sensitivity.basis).toMatchObject({kind:'margin',unit:'N·m'});
 for(const r of s.sensitivity.ranked){
  const row=table.slice(table.indexOf(`<tr data-parameter="${r.parameter}"`)).split('</tr>')[0]!;
  expect(row,r.parameter).toContain(`>${Number(r.swing!.toPrecision(3))} N·m<`);
  if(r.unit!=='1'&&r.unit!=='N·m')expect(row,r.parameter).not.toContain(` ${r.unit}<`);
 }
 const energy=state(sampleStudy('energy-v1'));expect(block(studiesPageHtml(energy),'study-measure-first')).toContain(' h</span>');
});
test('a missing input: the measure-first section says why instead of an empty table; a row without a swing says why',()=>{
 const d=sampleStudy('drive-v1');d.parameters.gearRatio!.value=null;
 const html=render(d),at=html.indexOf('data-testid="study-measure-first"');expect(at).toBe(-1);
 const why=block(html,'study-measure-first-none');expect(why).toContain('Còn đầu vào thiếu');expect(why).toContain(parameterName('gearRatio'));
 const e=sampleStudy('energy-v1');e.parameters.driveDuty!.range={min:0.2,max:0.9};
 const table=block(render(e),'study-measure-first'),row=table.slice(table.indexOf('<tr data-parameter="driveDuty"')).split('</tr>')[0]!;
 expect(row).toContain('data-max-status="not_run"');expect(row).not.toContain('<meter');expect(row).toContain('Tham số nằm ngoài miền của model');
});
test('ES-82 sliders for ranged parameters, no range boxes for an integer, a note box for an assumed source',()=>{
 const html=render();
 for(const id of ['study-p-massKg','study-min-massKg','study-max-massKg','study-slide-massKg','study-note-massKg','study-p-drivenWheels','study-min-gearRatio']){
  expect(html).toContain(`id="${id}"`);expect(html).toContain(`for="${id}"`);}
 for(const id of ['study-min-drivenWheels','study-max-drivenWheels','study-slide-drivenWheels','study-slide-gearRatio'])expect(html).not.toContain(`id="${id}"`);
 expect(html).toMatch(/id="study-note-massKg"[^>]*value="số ví dụ"/);
 const pending=render(sampleStudy('drive-v1'),{pendingRange:{gearRatio:{min:'10',max:''}},fieldErrors:{gearRatio:'RANGE_INCOMPLETE:gearRatio'}});
 expect(pending).toMatch(/id="study-min-gearRatio"[^>]*value="10"/);expect(block(pending,'study-err-gearRatio')).toContain('RANGE_INCOMPLETE:gearRatio');
});
test('ES-86, ES-62 the seek words are the approved ones; the button only where there is a range and something to check',()=>{
 const range={min:35,max:60};
 expect(SEEKS.map(r=>seekText(r,range,'kg'))).toEqual(['Yêu cầu vừa đạt ở 12.3 kg','Đạt ở cả 64 điểm đã quét từ 35 tới 60. Không thấy biên trong khoảng',
  'Không đạt ở cả 64 điểm đã quét từ 35 tới 60. Không thấy biên trong khoảng','Có 2 biên trong 64 điểm đã quét. Biên đầu tiên tính từ 35: 41.2 kg','Một điểm quét nằm ngoài miền của model. Không tìm biên']);
 expect(seekText({status:'found',value:0.5,unit:'1'},range,'1')).toBe('Yêu cầu vừa đạt ở 0.5');
 for(const lang of LANGS){setLocale(lang);for(const r of SEEKS)expect(seekText(r,range,'kg')).not.toContain('toàn khoảng');}
 setLocale('vi');
 const s=state(sampleStudy('drive-v1'),{seek:{massKg:{status:'met_at_both_ends'}}}),html=studiesPageHtml(s);
 expect([...html.matchAll(/data-action="study-seek" data-value="(\w+)"/g)].map(m=>m[1]).sort()).toEqual(Object.entries(s.study.parameters).filter(([,p])=>p.range).map(([n])=>n).sort());
 expect(block(html,'study-seek-massKg')).toContain('data-status="met_at_both_ends"');
 const none=sampleStudy('drive-v1');delete none.requirement;expect(render(none)).not.toContain('data-action="study-seek"');
});
test('ES-87 from the design: an absent parameter is labelled, and the design problems show',()=>{
 const d=sampleStudy('drive-v1');delete d.parameters.massKg;
 const html=render(d,{origin:'design',designProblems:[{code:'DESIGN_UNIT_UNUSABLE',path:'/links/l1/massKg',detail:'massKg: unit "lb"'}]});
 expect(html).toMatch(/id="study-p-massKg"[^>]*data-missing="design"/);expect(html).toContain('thiết kế chưa khai');expect(html.match(/data-missing="design"/g)).toHaveLength(1);
 const list=block(html,'study-problems');expect(list).toContain('DESIGN_UNIT_UNUSABLE');expect(list).toContain('/links/l1/massKg');
 expect(render(d)).not.toContain('data-missing');
});
test('ES-88 a tool-drafted study carries its label whatever its origin',()=>{
 const d=sampleStudy('drive-v1');expect(render(d)).not.toContain('study-tool-label');d.draftedBy='tool';
 for(const origin of ['sample','design','file'] as const)expect(block(render(d,{origin}),'study-tool-label')).toContain('do công cụ soạn');
});
test('Review Focus 4: every string of a file is escaped, in text and in attributes',()=>{
 const d=sampleStudy('drive-v1');d.title=EVIL;d.parameters.massKg!.source={kind:'assumed',note:EVIL};
 d.parameters.gearRatio!.source={kind:'manufacturer',refs:[{kind:'manufacturer',documentId:EVIL,revision:'r1',locator:EVIL,contentSha256:'a'.repeat(64)}]};
 const problem=(code:string):StudyProblem=>({code,path:EVIL,detail:EVIL});
 const html=render(d,{importProblems:[problem(`PARAMETER_UNKNOWN:${EVIL}`)],designProblems:[problem(EVIL)],fieldErrors:{massKg:EVIL}});
 expect(html).not.toContain('<img');expect(html).toContain('&quot;&gt;&lt;img');
 expect(html).toContain('value="&quot;&gt;&lt;img');
 expect(block(html,'study-import-problems')).toContain('PARAMETER_UNKNOWN:&quot;&gt;&lt;img');
});
test('routing: no in-page anchor',()=>{
 expect(render(sampleStudy('drive-v1'),{importProblems:[{code:'JSON_INVALID',path:'',detail:'JSON_INVALID'}]})).not.toContain('href="#');
});
test('three languages: every name and sentence of the catalogue has words, on all three models',()=>{
 for(const lang of LANGS){
  setLocale(lang);
  for(const m of MODELS){
   const s=state(sampleStudy(m.version)),first=s.sensitivity.ranked[0]!.parameter;
   for(const seek of SEEKS)expect(studiesPageHtml({...s,seek:{[first]:seek}})).not.toContain('undefined');
   for(const p of [...m.inputs,...m.limits])expect(parameterName(p.name)).toBeTruthy();
   for(const p of [...m.inputs,...m.limits])expect(parameterName(p.name)).not.toBe(p.name);
   for(const o of m.outputs){expect(outputName(o.name)).toBeTruthy();expect(outputName(o.name)).not.toBe(o.name);}
   for(const a of m.assumptions){expect(assumptionText(a)).toBeTruthy();if(lang==='en')expect(assumptionText(a)).toBe(a);else expect(assumptionText(a)).not.toBe(a);}
  }
  for(const c of CODES){expect(noteText(c)).toBeTruthy();expect(noteText(c)).not.toBe(c);}
  expect(noteText('toString')).toBe('toString');expect(assumptionText('constructor')).toBe('constructor');expect(parameterName('constructor')).toBe('constructor');
  for(const s of ['tested','failed','not_run'] as const)expect(requirementWord(s)).toBeTruthy();
  for(const r of ['NO_REQUIREMENT','MISSING_INPUT','OUTSIDE_MODEL_DOMAIN','REQUIREMENT_NOT_MET'] as const)expect(reasonWord(r)).toBeTruthy();
  for(const r of [...SEEKS,{status:'not_available',reason:'NO_RANGE'} as const])expect(seekText(r,{min:1,max:2},'kg')).toBeTruthy();
  expect(alwaysLine()).toBeTruthy();
 }
 setLocale('vi');
});
test('the language is read when the page is built; the document digest does not depend on it',()=>{
 const d=sampleStudy('drive-v1'),html:string[]=[],digests=new Set<string>();
 for(const lang of LANGS){setLocale(lang);html.push(render(d));digests.add(studyDigest(d));}
 setLocale('vi');expect(new Set(html).size).toBe(3);expect(digests.size).toBe(1);expect(render(d)).toBe(html[0]);
 expect(html[1]).toContain('検討');
});
test('the sentence of an empty measure-first list says it is the assumed parameters with a range that are missing, in three languages',()=>{
 const d=sampleStudy('drive-v1');for(const p of Object.values(d.parameters))delete p.range;
 const want={vi:'Không có tham số giả định nào có khoảng để xếp hạng',ja:'順位を付けられる、範囲のある仮定パラメーターがありません',en:'No assumed parameter has a range to rank'};
 for(const lang of LANGS){setLocale(lang);expect(block(render(d),'study-measure-first-none'),lang).toContain(want[lang]);}
 setLocale('vi');
});
test('a parameter without a unit prints no unit label',()=>{
 const html=render();expect(html).not.toContain('<span class="study-unit">1</span>');
 expect(html).toContain('<span class="study-unit">kg</span>');
});
test('the results card names a sample and a study from the design in the page language; only an imported file shows its title',()=>{
 const d=sampleStudy('energy-v1'),digest=studyDigest(d),head=(origin:StudyViewState['origin'])=>/<p class="study-title">([^<]*)<\/p>/.exec(render(d,{origin}))![1];
 const want={vi:['Mẫu · Năng lượng · r1','Từ thiết kế đang mở · Năng lượng · r1'],ja:['サンプル · エネルギー · r1','開いている設計から · エネルギー · r1'],en:['Sample · Energy · r1','From the open design · Energy · r1']};
 for(const lang of LANGS){setLocale(lang);expect([head('sample'),head('design')],lang).toEqual(want[lang]);expect(head('file'),lang).toBe('Energy example · r1');}
 setLocale('vi');expect(studyDigest(d)).toBe(digest);expect(d.title).toBe('Energy example');
});
