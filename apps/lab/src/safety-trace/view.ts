// SV-10, SV-13…SV-15: the safety trace block, built as a string from the shipped table. Fixed text goes through tr; data through esc.
// No green anywhere; every column is a word label; invalid has its own label and style, never the style of none.
import {locale,tr} from '../i18n';
import {esc} from '../ui/icons';
import {SV10_KEYS,SV10_TEXT,fixedTextAllowed,type Locale} from './text';
import type {Catalog,SafetyTraceV1,Scope} from './types';

/** Every fixed text of the block except SV-10, as [vi, ja, en] (plan P10). The text test runs fixedTextAllowed on each. */
export const LABELS={
 title:['Truy vết yêu cầu an toàn ↔ kịch bản','安全要求とシナリオのトレーサビリティ','Safety requirement ↔ scenario traceability'],
 requirements:['Yêu cầu an toàn','安全要求','Safety requirements'],
 requirement:['Yêu cầu','要求','Requirement'],function:['Chức năng','機能','Function'],stopCategory:['Loại dừng','停止カテゴリ','Stop category'],
 designLinks:['Liên kết thiết kế','設計との関連','Design links'],scenariosCol:['Kịch bản','シナリオ','Scenarios'],
 declaration:['Lời khai','登録','Declaration'],runner:['Có bộ chạy','実行器','Runner'],evidence:['Bằng chứng','証拠','Evidence'],review:['Xem lại','再確認','Review'],
 invariants:['Bất biến của run mô phỏng','シミュレーション実行の不変条件','Invariants of the simulation run'],
 scenarios:['Kịch bản theo danh mục','カタログ別シナリオ','Scenarios by catalog'],filter:['Lọc theo phạm vi','範囲で絞り込み','Filter by scope'],
 catalog:['Danh mục','カタログ','Catalog'],caseId:['Ca','ケース','Case'],digest:['Digest định nghĩa','定義ダイジェスト','Definition digest'],scope:['Phạm vi','範囲','Scope'],
 linkedRequirements:['Yêu cầu đã liên kết','関連付けられた要求','Linked requirements'],
 records:['Record theo danh mục','カタログ別の記録','Records by catalog'],result:['Kết quả','結果','Result'],relation:['Quan hệ với pin','ピンとの関係','Relation to the pin'],
 considered:['Record đã xét','検討した記録','Records considered'],agreeing:['Record trùng nhau','一致する記録','Agreeing records'],
 references:['Tham chiếu (thông tin, không phải lỗi)','参考情報（エラーではありません）','References (information, not errors)'],
 unbound:['Lời khai chưa gắn','未結合の登録','Unbound declarations'],problems:['Vấn đề','問題','Problems'],inputs:['Đầu vào','入力','Inputs'],none:['không có','なし','none'],
 'scope.linked':['đã liên kết','関連付けあり','linked'],'scope.out_of_scope':['ngoài phạm vi','対象外','out of scope'],
 'scope.review_needed':['cần xem lại','要再確認','review needed'],'scope.unclassified':['chưa phân loại','未分類','unclassified'],
 'evidence.current':['hiện hành','現行','current'],'evidence.stale':['cũ','古い','stale'],'evidence.none':['không có kết quả dùng được','使える結果なし','no usable result'],
 'evidence.invalid':['dữ liệu không qua kiểm toàn vẹn','整合性検査を通らないデータ','data that fails the integrity check'],'evidence.not_evaluated':['chưa xét','未評価','not evaluated'],
 'gap.NO_SCENARIO':['chưa có kịch bản','シナリオなし','no scenario'],'gap.LINKS_REVIEW_NEEDED':['liên kết cần xem lại','関連付けの再確認が必要','links need review'],
 'gap.TRACE_LINKS_UNREADABLE':['không đọc được tệp liên kết','関連付けファイルを読めません','links file unreadable'],
 'runner.runner_in_source':['có bộ chạy trong source','ソースに実行器あり','runner in source'],'runner.no_runner':['chưa có bộ chạy','実行器なし','no runner'],
 'review.none':['không cần','不要','not needed'],'review.review_needed':['cần xem lại','要再確認','review needed'],
 'relation.at_pin':['ở pin','ピン上','at the pin'],'relation.ancestor_of_pin':['tổ tiên của pin','ピンの祖先','ancestor of the pin'],
 'result.selected':['đã chọn','選択済み','selected'],'result.NO_RECORD':['không có record','記録なし','no record'],'result.RECORD_AMBIGUOUS':['không chọn được: nhiều record','複数の記録で選べません','ambiguous: several records'],
 'result.RECORD_INVALID':['record không hợp lệ','無効な記録','invalid record'],'result.RECORD_FORMAT_UNSUPPORTED':['định dạng record không hỗ trợ','未対応の記録形式','record format not supported'],
 'result.HISTORY_UNAVAILABLE':['không có lịch sử Git','Git 履歴なし','Git history unavailable'],
 'safetyTrace.evidence.limit.hash':['Hash khớp index.json chỉ cho biết các tệp trong Git nhất quán với nhau. Nó không xác thực ai đã tạo record, và không chứng minh run đã thật sự xảy ra như ghi.',
  'index.json と一致するハッシュは、Git 内のファイルが互いに整合していることだけを示します。誰が記録を作成したかを確かめるものではなく、実行が記録どおりに行われたことを示すものでもありません。',
  'A hash that matches index.json only shows that the files in Git agree with each other. It does not authenticate who made the record, and it does not show that the run happened as written.'],
 'safetyTrace.evidence.limit.swap':['Báo cáo không mang caseId. Hai báo cáo cùng function bị đổi chỗ rồi tính lại hash sẽ không bị phát hiện.',
  'レポートは caseId を持ちません。同じ function の 2 つのレポートを入れ替えてハッシュを再計算しても、検出されません。',
  'Reports do not carry their caseId. Two reports of the same function that are swapped, with their hashes recomputed, are not detected.'],
 DESIGN_HAS_NO_STOP_FUNCTION_FOR_REQUIREMENT:['Thiết kế này chưa có hàm dừng tham chiếu tới yêu cầu này.','この設計には、この要求を参照する停止機能がまだありません。','This design has no stop function that refers to this requirement yet.'],
} satisfies Record<string,[string,string,string]>;
const t=(k:keyof typeof LABELS)=>tr(...LABELS[k]);
const label=(k:string)=>Object.hasOwn(LABELS,k)?t(k as keyof typeof LABELS):'';
const code=(c:string)=>`<code>${esc(c)}</code>`;
const codes=(a:readonly string[])=>a.length?a.map(code).join(' '):'';
export const SCOPES:Scope[]=['linked','out_of_scope','review_needed','unclassified'];
const CATS:Catalog[]=['stop-v1','fault-v1'];
const region=(name:string,table:string)=>`<div class="eng-table-wrap" tabindex="0" role="region" aria-label="${esc(name)}">${table}</div>`;
const head=(cols:string[])=>`<thead><tr>${cols.map(c=>`<th scope="col">${c}</th>`).join('')}</tr></thead>`;

/** SV-10/SV-23 (b): a sentence is shown only when its (key, locale, sha256) is approved; otherwise the approved Vietnamese one with SV10_TRANSLATION_PENDING. */
function limitsHtml(sv10:Record<Locale,readonly string[]>):string{
 const l=(['vi','ja','en'] as const).includes(locale as Locale)?locale as Locale:'vi';
 return `<div class="safety-trace-limits" data-testid="safety-trace-limits">${SV10_KEYS.map((key,i)=>{const text=sv10[l][i]??'';
  return fixedTextAllowed(key,l,text)==='allowed'?`<p data-key="${key}"><strong>${esc(text)}</strong></p>`
   :`<p data-key="${key}" lang="vi" data-code="SV10_TRANSLATION_PENDING"><strong>${esc(SV10_TEXT.vi[i])}</strong> ${code('SV10_TRANSLATION_PENDING')}</p>`;}).join('')}</div>`;
}
const evidenceCell=(e:string,cs:string[])=>`<span class="chip ev-${esc(e)}" data-evidence="${esc(e)}">${label('evidence.'+e)}</span> ${codes(cs)}`;

export function safetyTraceHtml(trace:SafetyTraceV1,filter:ReadonlySet<Scope>,sv10:Record<Locale,readonly string[]>=SV10_TEXT):string{
 const reqRows=trace.requirements.map(q=>{
  const links=q.links.map(l=>{const ce=l.evidence==='current'||l.evidence==='stale'||l.evidence==='invalid'?trace.caseEvidence[l.scenario.catalog]?.[l.scenario.caseId]:undefined;
   return `<tr class="safety-trace-link" data-scenario="${esc(l.scenario.catalog+'/'+l.scenario.caseId)}"><td>${esc(l.scenario.catalog)} / ${esc(l.scenario.caseId)}<br><small>${esc(l.declarant)} · ${esc(l.declaredOn)}</small><br>${esc(l.basis)}</td>
<td>${label('runner.'+l.runnable)} ${l.runnableCode?code(l.runnableCode):''}</td>
<td data-testid="safety-trace-evidence">${evidenceCell(l.evidence,l.evidenceCodes)}${ce?`<br><small>${t('invariants')}: ${ce.verdict?esc(ce.verdict)+'; ':''}${ce.invariants.map(i=>`${esc(i.id)} ${esc(i.result)}`).join(', ')}</small>${ce.issueCodes.length?`<br>${codes(ce.issueCodes)}`:''}${ce.limits.map(x=>`<br><small>${esc(x)}</small>`).join('')}`:''}</td>
<td>${label('review.'+l.review)} ${l.reviewCode?code(l.reviewCode):''}${l.scenario.currentDigest?`<br><small>${esc(l.scenario.definitionDigest.slice(0,12))} → ${esc(l.scenario.currentDigest.slice(0,12))}</small>`:''}</td></tr>`;}).join('');
  return `<tr data-requirement="${esc(q.id)}"><td>${esc(q.id)}</td><td>${esc(q.function)}</td><td>${esc(q.stopCategory??'')}</td><td>${q.designLinks.map(d=>`${esc(d.design)}/${esc(d.stopFunction)}`).join('<br>')||label('none')}</td>
<td${q.gap?` data-gap="${q.gap}"`:''}>${q.gap?`${label('gap.'+q.gap)} ${code(q.gap)}`:q.links.length}</td></tr>${links?`<tr><td colspan="5"><table class="eng-table">${head([t('declaration'),t('runner'),t('evidence'),t('review')])}<tbody>${links}</tbody></table></td></tr>`:''}`;
 }).join('');
 const scen=CATS.map(c=>{const rows=trace.scenarios.filter(s=>s.catalog===c&&filter.has(s.scope));
  return `<h5>${esc(c)}</h5>${region(`${t('scenarios')}: ${c}`,`<table class="eng-table" data-testid="safety-trace-scenarios" data-catalog="${c}">${head([t('caseId'),t('digest'),t('scope'),t('linkedRequirements')])}<tbody>${rows.map(s=>
   `<tr data-scope="${s.scope}"><td>${esc(s.caseId)}</td><td><small>${esc(s.definitionDigest.slice(0,12))}</small></td><td>${label('scope.'+s.scope)} ${s.reason?code(s.reason):''}${s.outOfScope?`<br><small>${esc(s.outOfScope.declarant)} · ${esc(s.outOfScope.declaredOn)}: ${esc(s.outOfScope.reason)}</small>`:''}</td><td>${s.requirementIds.map(esc).join(', ')}</td></tr>`).join('')}</tbody></table>`)}`;}).join('');
 const filters=`<fieldset class="safety-trace-filter"><legend>${t('filter')}</legend>${SCOPES.map(s=>`<label><input type="checkbox" id="asm-st-scope-${s}" ${filter.has(s)?'checked':''}> ${label('scope.'+s)}</label>`).join(' ')}</fieldset>`;
 const recs=CATS.map(c=>{const r=trace.records[c];
  return `<div data-testid="safety-trace-record" data-catalog="${c}" data-result="${esc(r.result)}"><p><strong>${esc(c)}</strong>: ${label('result.'+r.result)} ${code(r.result)} ${codes(r.reasons)}${r.result==='selected'?` · <span data-testid="safety-trace-candidate">${esc(r.candidateId)}</span> · <span data-testid="safety-trace-relation">${label('relation.'+r.relation)} ${code(r.relation!)}</span> · ${esc(r.sourceCommit!.slice(0,12))} · accepted: false`:''}</p>
${r.agreeing.length?`<p><small>${t('agreeing')}: ${r.agreeing.map(esc).join(', ')}</small></p>`:''}
<details><summary>${t('considered')} (${r.considered.length})</summary><ul>${r.considered.map(x=>`<li>${esc(x.candidateId??'—')} · ${esc(x.sourceCommit?.slice(0,12)??'—')} (${esc(x.sourceFrom??'—')}) · ${code(x.status)} ${x.note?code(x.note):''}<br><small>${esc(x.dir)}</small></li>`).join('')}</ul></details></div>`;}).join('');
 const evLimits=`<ul>${(trace.records['stop-v1']?.limits??[]).map(k=>`<li data-key="${esc(k)}">${label(k)}</li>`).join('')}</ul>`;
 const refs=trace.references.map(r=>`<li data-code="${esc(r.code)}">${code(r.code)} ${r.signal?esc(r.signal)+': ':''}${r.design?esc(r.design)+' / ':''}${r.requirementIds.map(esc).join(', ')}${r.devices?` — ${r.devices.map(esc).join(', ')}`:''}${r.signal?` (${r.designs.map(esc).join(', ')})`:''}${r.note?`<br><small data-note="${r.note}">${label(r.note)}</small>`:''}</li>`).join('');
 const list=(title:string,items:string[],id:string)=>`<h4>${title}</h4>${items.length?`<ul data-testid="${id}">${items.join('')}</ul>`:`<p data-testid="${id}">${t('none')}</p>`}`;
 const inputs=Object.entries(trace.inputs).map(([k,v])=>`${esc(k)} <code>${esc(String(v).slice(0,12))}</code>`).join(' · ');
 return `<section class="safety-trace" data-testid="safety-trace" aria-labelledby="safety-trace-title"><h4 id="safety-trace-title">${t('title')}</h4>${limitsHtml(sv10)}
${trace.problems.length?`<p role="alert" data-testid="safety-trace-problem-head">${codes(trace.problems.map(p=>`${p.code}:${p.path}`))}</p>`:''}
<h4>${t('requirements')}</h4>${region(t('requirements'),`<table class="eng-table" data-testid="safety-trace-requirements">${head([t('requirement'),t('function'),t('stopCategory'),t('designLinks'),t('scenariosCol')])}<tbody>${reqRows}</tbody></table>`)}
<h4>${t('scenarios')}</h4>${filters}${scen}
<h4>${t('records')}</h4>${recs}${evLimits}
${list(t('references'),refs?[refs]:[],'safety-trace-references')}
${list(t('unbound'),trace.unboundDeclarations.map(u=>`<li>${code(u.code)} ${esc(u.kind)} ${esc(u.path)}</li>`),'safety-trace-unbound')}
${list(t('problems'),trace.problems.map(p=>`<li>${code(p.code)} ${esc(p.path)}</li>`),'safety-trace-problems')}
<p data-testid="safety-trace-inputs"><small>${t('inputs')}: ${inputs}</small></p></section>`;
}
