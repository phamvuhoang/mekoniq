import {expect,test,vi} from 'vitest';
vi.hoisted(()=>{(globalThis as Record<string,unknown>).localStorage={getItem:()=>'vi',setItem:()=>{}};(globalThis as Record<string,unknown>).document={documentElement:{lang:'vi'}};});
import {setLocale} from '../../src/i18n';
import {ladderOf,type RungInput} from '../../src/reports/ladder';
import {ladderStripHtml,ladderSummary,rungName} from '../../src/reports/ladder-view';
const t=(rung:number,extra:Partial<RungInput>={}):RungInput=>({rung:rung as RungInput['rung'],status:'tested',...extra});
const five=ladderOf('arm_task',[t(1),t(2),t(3),t(4,{labels:[{kind:'model',value:'assumed'},{kind:'platform',value:'mac-mock'}]}),t(5,{facts:[{k:'jobs',v:'4/4'}]})]);
const gap=ladderOf('arm_task',[t(1),t(2),t(3),{rung:4,status:'not_run',reason:'MOCK_PLANT'},t(5)]);

test('VL-41 seven cells in rung order, each with its status as text and an icon, summary above',()=>{
 const html=ladderStripHtml(five,{testid:'arm-ladder'});
 expect([...html.matchAll(/<li data-rung="(\d)"/g)].map(m=>m[1])).toEqual(['1','2','3','4','5','6','7']);
 expect(html.indexOf('arm-ladder-summary')).toBeLessThan(html.indexOf('<ol'));
 expect(html).toContain('data-claim="5"');expect(html).toContain('data-subject="arm_task"');
 expect(html.match(/class="ladder-icon" aria-hidden="true"/g)).toHaveLength(7);
 expect(html.match(/class="state-text"/g)).toHaveLength(7);
 expect(html).toMatch(/<li data-rung="6" data-status="not_run"[^>]*>[\s\S]*?chưa chạy/);
});
test('VL-41 every rung opens its evidence and the line of what it does not prove; rung 7 has none',()=>{
 const html=ladderStripHtml(five,{testid:'x'});
 expect(html.match(/<details>/g)).toHaveLength(7);expect(html.match(/class="ladder-not-proven"/g)).toHaveLength(6);
 expect(html).toContain('Không chứng minh: Điều tương tự xảy ra trên thiết bị');expect(html).toContain('4/4');
});
test('VL-11 a floating rung says so in words; its gap shows its reason',()=>{
 const html=ladderStripHtml(gap,{testid:'x'});
 expect(html).toMatch(/<li data-rung="5" data-status="tested" data-note="floating"[^>]*>[\s\S]*?đạt nhưng chưa nối xuống/);
 expect(html).toContain('Run chạy trên plant mock động học, không có vật lý');expect(html).toContain('data-claim="3"');
});
test('VL-15 the summary follows the fixed template',()=>{
 expect(ladderSummary(five)).toBe('Controller đã làm xong việc trong mô phỏng (model giả định, mac-mock). Chưa đo trên thiết bị. Chưa có người chấp nhận.');
 expect(ladderSummary(gap)).toBe('Đã kiểm tĩnh. Chưa đo trên thiết bị. Chưa có người chấp nhận.');
 expect(ladderSummary(ladderOf('venue',[]))).toBe('Chưa có bậc nào đạt từ dưới lên. Chưa đo trên thiết bị. Chưa có người chấp nhận.');
 expect(ladderSummary(ladderOf('venue',[t(1,{digests:{venue:'A'}}),t(2,{digests:{venue:'B'}})]))).toContain('Các bậc đạt nằm trên các revision khác nhau.');
 expect(ladderSummary(ladderOf('venue',[{rung:6,status:'blocked_external',reason:'SITE_GATES_EXTERNAL'}]))).toContain('Đo trên thiết bị đang bị chặn bởi bên ngoài.');
});
test('VL-12 the strip carries no total verdict word and no colour-only state',()=>{
 const html=ladderStripHtml(five,{testid:'x'});
 expect(html).not.toMatch(/passed|verified|data-ok|style="/i);
});
test('Review Focus 1: runtime text is escaped',()=>{
 const l=ladderOf('arm_task',[t(1,{facts:[{k:'run',v:'<img onerror=x>'}],labels:[{kind:'platform',value:'<b>mac</b>'}]})],
  {acceptance:{recordSha256:'a'.repeat(64),sidecar:{schemaVersion:1,documentType:'review-acceptance',recordSha256:'a'.repeat(64),acceptedBy:'<script>x</script>',acceptedAt:'2026-12-02T03:27:04Z',gates:[]}}});
 const html=ladderStripHtml(l,{testid:'x'});
 expect(html).not.toContain('<img');expect(html).not.toContain('<script>');expect(html).not.toContain('<b>mac');
});
test('the strip has no in-page anchor (hash routing)',()=>{expect(ladderStripHtml(five,{testid:'x'})).not.toContain('href="#');});
test.each(['vi','ja','en'] as const)('VL-44 every string exists in %s',lang=>{
 setLocale(lang);
 const all=[five,gap,ladderOf('drive',[{rung:2,status:'not_applicable'}]),ladderOf('venue',[t(1,{digests:{venue:'A'}}),t(2,{digests:{venue:'B'}}),{rung:3,status:'blocked_external',reason:'NEEDS_SURVEY'}])];
 for(const l of all){const html=ladderStripHtml(l,{testid:'x'});expect(html).not.toContain('undefined');expect(html).not.toMatch(/<(b|dt|small|p)(\s[^>]*)?>\s*<\//);}
 expect(rungName(5)).toBe({vi:'Controller đã làm xong việc',ja:'コントローラーが作業を完了',en:'Controller completed the task'}[lang]);
 expect(ladderStripHtml(five,{testid:'x'})).toContain({vi:'chưa chạy',ja:'未実行',en:'not run'}[lang]);
 setLocale('vi');
});
test('Review Focus 3: the language is read when the strip is built, not when the module loads',()=>{
 setLocale('en');const en=ladderStripHtml(five,{testid:'x'});setLocale('vi');const vi_=ladderStripHtml(five,{testid:'x'});
 expect(en).toContain('Declared');expect(vi_).toContain('Đã khai');expect(en).not.toBe(vi_);
});
const sidecar={schemaVersion:1,documentType:'review-acceptance',acceptedBy:'Reviewer',acceptedAt:'2026-12-06T01:02:03Z',recordSha256:'a'.repeat(64)};
const acceptedGap=ladderOf('arm_task',[t(1),t(2),t(3),{rung:4,status:'not_run',reason:'MOCK_PLANT'},t(5)],{acceptance:{recordSha256:'a'.repeat(64),sidecar}});
test('pre-merge: a valid sidecar above a gap is named, never read as acceptance of the claim; the claim stays',()=>{
 expect(acceptedGap.claim).toBe(3);expect(acceptedGap.rungs[6]).toMatchObject({status:'tested',note:'floating'});
 setLocale('vi');expect(ladderSummary(acceptedGap)).toBe('Đã kiểm tĩnh. Chưa đo trên thiết bị. Có sidecar chấp nhận hợp lệ (Reviewer, 2026-12-06T01:02:03Z) nhưng các bậc bên dưới còn khoảng hở, nên không tính.');
 setLocale('ja');expect(ladderSummary(acceptedGap)).toBe('静的検査済み。実機ではまだ測定していません。有効な承認サイドカー（Reviewer、2026-12-06T01:02:03Z）がありますが、下の段に未合格があるため数えません。');
 setLocale('en');expect(ladderSummary(acceptedGap)).toBe('Statically checked. Not measured on the device. A valid acceptance sidecar exists (Reviewer, 2026-12-06T01:02:03Z), but rungs below it have gaps, so it does not count.');
 setLocale('vi');
});
test('pre-merge: Japanese summary at claim 0 and claim 4 reads naturally (no doubled simulation word)',()=>{
 setLocale('ja');
 expect(ladderSummary(ladderOf('venue',[]))).toMatch(/^1段目から連続して合格した段はまだありません。/);
 const four=ladderSummary(ladderOf('arm_task',[t(1),t(2),t(3),t(4,{labels:[{kind:'model',value:'assumed'}]})]));
 expect(four).toMatch(/^動力学シミュレーション済み（モデル /);expect(four).not.toContain('シミュレーションで動力学');
 expect(ladderSummary(five)).toMatch(/^シミュレーション上でコントローラーが作業を完了（/);
 setLocale('vi');
});
test('final wording: claim 4 names the rung once, labels kept; STOP_NOT_MATCHED fits a missing and a different digest',async()=>{
 const four=ladderOf('arm_task',[t(1),t(2),t(3),t(4,{labels:[{kind:'model',value:'assumed'},{kind:'link',value:'in_process'}]})]),bare=ladderOf('arm_task',[t(1),t(2),t(3),t(4)]);
 setLocale('vi');expect(ladderSummary(four)).toMatch(/^Đã mô phỏng động lực học \(model giả định, in_process\)\. /);expect(ladderSummary(bare)).toMatch(/^Đã mô phỏng động lực học\. /);
 expect(ladderSummary(five)).toMatch(/^Controller đã làm xong việc trong mô phỏng \(/);
 setLocale('en');expect(ladderSummary(four)).toMatch(/^Simulated with dynamics \(model assumed, in_process\)\. /);expect(ladderSummary(bare)).toMatch(/^Simulated with dynamics\. /);
 expect(ladderSummary(five)).toMatch(/^Controller completed the task in simulation \(/);
 setLocale('ja');expect(ladderSummary(four)).toMatch(/^動力学シミュレーション済み（モデル /);
 const strip=(lang:'vi'|'ja'|'en')=>{setLocale(lang);return ladderStripHtml(ladderOf('drive',[{rung:2,status:'not_applicable'},{rung:5,status:'not_run',reason:'STOP_NOT_MATCHED'}]),{testid:'d'});};
 expect(strip('vi')).toContain('Chưa xác nhận được báo cáo dừng thuộc drive đang hiển thị.');
 expect(strip('en')).toContain('Not confirmed that the stop report belongs to the drive shown.');
 expect(strip('ja')).toContain('停止レポートが表示中の駆動のものか確認できていません。');
 for(const l of ['vi','ja','en'] as const)expect(strip(l)).not.toMatch(/không ghi|names no|記録がなく/);
 setLocale('vi');
});
