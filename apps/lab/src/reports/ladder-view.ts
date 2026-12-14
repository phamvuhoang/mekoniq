// S-LADDER strip (VL-41, VL-44): seven rungs in order, each with its status in words and an icon (never colour alone), its sublabels, and a native <details> that opens
// its evidence and the line of what it does not prove. The summary sentence sits above. Every string is read through tr() when the strip is built; runtime text goes through esc().
// No in-page anchor: the Lab routes by hash.
import {tr} from '../i18n';
import {esc,icon} from '../ui/icons';
import {LEVEL_WORDS,type MaturityLevel} from './calibration';
import type {FactKey,Ladder,LadderRung,LadderSubject,ReasonCode,Rung,RungLabel,RungStatus} from './ladder';

const NAMES=():Record<Rung,string>=>({1:tr('Đã khai','宣言済み','Declared'),2:tr('Đã hiển thị','表示済み','Displayed'),3:tr('Đã kiểm tĩnh','静的検査済み','Statically checked'),
 4:tr('Đã mô phỏng động lực học','動力学シミュレーション済み','Simulated with dynamics'),5:tr('Controller đã làm xong việc','コントローラーが作業を完了','Controller completed the task'),
 6:tr('Đã đo trên thiết bị','実機で測定済み','Measured on the device'),7:tr('Đã có người chấp nhận','人が承認済み','Accepted by a person')});
const NOT_PROVEN=():Record<Exclude<Rung,7>,string>=>({1:tr('Con số trong tài liệu là đúng','文書内の数値が正しいこと','That the numbers in it are right'),
 2:tr('Bất kỳ điều gì về vật lý, tầm với hay va chạm','物理、到達範囲、衝突に関する一切','Anything about physics, reach or collision'),
 3:tr('Chuyển động thực hiện được với mô-men và thời gian thật','実際のトルクと時間で動作できること','That the motion can be done with real torque and timing'),
 4:tr('Model khớp với thiết bị','モデルが実機と一致すること','That the model matches the device'),5:tr('Điều tương tự xảy ra trên thiết bị','実機でも同じ結果になること','That the same happens on the device'),
 6:tr('Thiết bị được phép vận hành','実機の運用が許可されていること','That the device may be operated')});
const STATUS=():Record<RungStatus|'floating'|'stale',string>=>({tested:tr('đạt','合格','tested'),failed:tr('không đạt','不合格','failed'),not_run:tr('chưa chạy','未実行','not run'),
 blocked_external:tr('bị chặn bởi bên ngoài','外部要因で保留','blocked externally'),not_applicable:tr('không áp dụng','対象外','not applicable'),
 floating:tr('đạt nhưng chưa nối xuống','合格(下の段と未接続)','tested, not connected downward'),stale:tr('đạt trên revision khác','別リビジョンで合格','tested on another revision')});
const SUBJECT=():Record<LadderSubject,string>=>({arm_task:tr('Việc của tay máy','アームの作業','Arm task'),venue:tr('Mặt bằng','会場','Venue'),drive:tr('Truyền động','駆動','Drive'),study:tr('Nghiên cứu kỹ thuật','技術検討','Engineering study')});
const REASON=():Record<ReasonCode,string>=>({
 NO_EVIDENCE:tr('Chưa có bằng chứng','証拠がまだありません','No evidence yet'),
 LAB_NOT_LOADED:tr('Lab chưa đọc được bằng chứng này trên trang này','このページではLabがこの証拠をまだ読み込んでいません','The Lab has not loaded this evidence on this page'),
 NOT_DRAWN_HERE:tr('Trang này không vẽ model','このページはモデルを描画しません','This page does not draw the model'),
 ILLUSTRATIVE_VIEW:tr('Hình minh họa, không phải model đang kiểm','イラストであり、検査中のモデルではありません','An illustration, not the model under test'),
 MOCK_PLANT:tr('Run chạy trên plant mock động học, không có vật lý','運動学のモックプラントで実行、物理なし','The run used a kinematic mock plant, no physics'),
 OUTSIDE_ENVELOPE:tr('Bên nhận đặt ngoài phong bì của giao diện bàn giao','受け手が受け渡しインターフェースの範囲外に置かれています','The receiver was placed outside the handoff interface envelope'),
 SWEEP_HIT:tr('Có đoạn quét va chạm','スイープ衝突があります','A swept segment collides'),
 JOBS_FAILED:tr('Có việc không xong','完了しなかった作業があります','A job did not complete'),
 CLAUSES_FAILED:tr('Có điều khoản bàn giao không đạt','不合格の受け渡し条項があります','A handoff clause failed'),
 CONTACT_DISALLOWED:tr('Có tiếp xúc ngoài danh sách cho phép','許可リスト外の接触があります','A contact outside the allowed list'),
 NO_REAL_ARM:tr('Chưa có tay máy thật','実機のアームはまだありません','No real arm yet'),
 ADMISSION_FAILED:tr('Mặt bằng không qua kiểm tra của runtime','会場がランタイムの検査に通りませんでした','The venue did not pass the runtime check'),
 ROUTE_BLOCKED:tr('Có trạm không tới được','到達できない地点があります','A station is not reachable'),
 NEEDS_SURVEY:tr('Có trạm cần khảo sát tại chỗ','現地調査が必要な地点があります','A station needs an on-site survey'),
 SITE_GATES_EXTERNAL:tr('G-SITE1 và G-HW-VEN cần hiện trường và phần cứng','G-SITE1とG-HW-VENには現場とハードウェアが必要です','G-SITE1 and G-HW-VEN need the site and hardware'),
 NOTHING_TO_DRAW:tr('Truyền động không có gì để vẽ','駆動には描画するものがありません','A drive has nothing to draw'),
 ERC_BLOCKED:tr('Thiết kế điện bị chặn bởi luật ERC','電気設計がERCルールで停止されています','The electrical design is blocked by an ERC rule'),
 BENCH_NOT_COMPLETED:tr('Bài bench không chạy hết','ベンチが完了しませんでした','The bench did not complete'),
 STOP_NOT_FIRED:tr('Có hàm dừng không kích hoạt','作動しなかった停止機能があります','A stop function did not fire'),
 STOP_INVARIANT_VIOLATED:tr('Có bất biến dừng bị vi phạm','違反した停止の不変条件があります','A stop invariant was violated'),
 STOP_NOT_EVIDENCED:tr('Có bất biến dừng chưa có bằng chứng','証拠のない停止の不変条件があります','A stop invariant has no evidence'),
 STOP_NOT_MATCHED:tr('Chưa xác nhận được báo cáo dừng thuộc drive đang hiển thị.','停止レポートが表示中の駆動のものか確認できていません。','Not confirmed that the stop report belongs to the drive shown.'),
 NOT_HARDWARE_LINK:tr('Mức kết nối không phải hardware','接続レベルがhardwareではありません','The link level is not hardware'),
 NOT_MEASURED:tr('Nguồn số đo không phải measured','測定値の出所がmeasuredではありません','The numbers are not measured'),
 NO_SIDECAR:tr('Không có sidecar chấp nhận','承認サイドカーがありません','No acceptance sidecar'),
 SIDECAR_SHA_MISMATCH:tr('Sidecar gắn với sha256 khác của record','サイドカーが別の記録sha256に紐づいています','The sidecar is bound to another record sha256'),
 SIDECAR_INVALID:tr('Sidecar sai hình','サイドカーの形式が不正です','The sidecar is malformed'),
 STUDY_NOT_DRAWN:tr('Nghiên cứu là phép tính, không có gì để vẽ','検討は計算であり、描画するものがありません','A study is a calculation; there is nothing to draw'),
 NO_REQUIREMENT:tr('Nghiên cứu chưa có yêu cầu, nên chưa có gì để kiểm','検討に要求がないため、検査するものがありません','The study has no requirement yet, so there is nothing to check'),
 MISSING_INPUT:tr('Còn đầu vào thiếu','不足している入力があります','Some inputs are missing'),
 OUTSIDE_MODEL_DOMAIN:tr('Tham số nằm ngoài miền của model','パラメーターがモデルの適用範囲外です','A parameter is outside the domain of the model'),
 REQUIREMENT_NOT_MET:tr('Yêu cầu không đạt trong model này','このモデルでは要求を満たしません','The requirement is not met in this model'),
 NO_LINKED_RUN:tr('Chưa có run nào nối với nghiên cứu này','この検討に紐づく実行はまだありません','No run is linked to this study yet')});
const FACT=():Record<FactKey,string>=>({run:tr('Run','実行','Run'),scenario:tr('Kịch bản','シナリオ','Scenario'),seed:tr('Seed','シード','Seed'),scene:tr('Cảnh','シーン','Scene'),
 programs:tr('Chương trình','プログラム','Programs'),handoffInterface:tr('Giao diện bàn giao','受け渡しインターフェース','Handoff interface'),fixture:tr('Fixture','フィクスチャ','Fixture'),
 engine:tr('Engine','エンジン','Engine'),grip:tr('Kiểu kẹp','把持','Grip'),armModel:tr('Hình tay máy','アームの描画','Arm drawing'),sweepHits:tr('Đoạn quét va chạm','スイープ衝突','Swept hits'),
 disallowedContacts:tr('Tiếp xúc không cho phép','許可外の接触','Disallowed contacts'),jobs:tr('Việc xong','完了した作業','Jobs completed'),clauses:tr('Điều khoản đạt','合格した条項','Clauses passed'),
 venue:tr('Mặt bằng','会場','Venue'),venueKind:tr('Loại bản','版の種類','Revision kind'),navigationModel:tr('Model dẫn đường','ナビゲーションモデル','Navigation model'),
 stations:tr('Trạm tới được','到達可能な地点','Reachable stations'),driveModel:tr('Drive model','駆動モデル','Drive model'),controlProfile:tr('Hồ sơ điều khiển','制御プロファイル','Control profile'),
 electricalBundle:tr('Gói điện','電気バンドル','Electrical bundle'),ercState:tr('Trạng thái ERC','ERC状態','ERC state'),benchStatus:tr('Kết quả bench','ベンチ結果','Bench result'),
 stops:tr('Hàm dừng kích hoạt','作動した停止機能','Stops fired'),invariants:tr('Bất biến đạt','合格した不変条件','Invariants passed'),measurementRef:tr('Bản ghi đo','測定記録','Measurement record'),
 recordSha256:tr('sha256 của record','記録のsha256','Record sha256'),acceptedBy:tr('Người chấp nhận','承認者','Accepted by'),acceptedAt:tr('Lúc chấp nhận','承認日時','Accepted at'),gates:tr('Gate','ゲート','Gates'),
 study:tr('Nghiên cứu','検討','Study'),studyModel:tr('Model','モデル','Model'),margin:tr('Biên dư','余裕','Margin')});
const ICON:Record<RungStatus,string>={tested:'check',failed:'cross',blocked_external:'lock',not_run:'circle',not_applicable:'minus'};
const MODEL_ORDER:readonly string[]=['illustrative','assumed','nominal','calibrated'],LINK_ORDER:readonly string[]=['in_process','protocol_double','controller_in_the_loop','hardware'];

export const rungName=(rung:Rung):string=>NAMES()[rung];
export const subjectName=(s:LadderSubject):string=>SUBJECT()[s];
export const reasonText=(r:ReasonCode):string=>REASON()[r];
const modelWord=(v:string)=>`${tr('model','モデル','model')} ${(LEVEL_WORDS[v as MaturityLevel]?.()??v).toLocaleLowerCase()}`;
const labelText=(l:RungLabel)=>l.kind==='model'?modelWord(l.value):l.value;
const lowest=(vs:string[],order:readonly string[])=>vs.length?[...vs].sort((a,b)=>order.indexOf(a)-order.indexOf(b))[0]:undefined;

/** VL-15: the summary from the claim and the weakest sublabels of the rungs it stands on. Plain text, not escaped. */
export function ladderSummary(l:Ladder):string{
 const on=l.rungs.filter(r=>r.status==='tested'&&r.note===null&&r.rung<=l.claim),labels=on.flatMap(r=>r.labels),of=(k:RungLabel['kind'])=>labels.filter(x=>x.kind===k).map(x=>x.value);
 const model=lowest(of('model'),MODEL_ORDER),link=lowest(of('link'),LINK_ORDER),parts=[...model?[modelWord(model)]:[],...link?[link]:[],...new Set(of('measurement')),...new Set(of('platform'))];
 const L=parts.length?` (${parts.join(', ')})`:'',jL=parts.length?`（${parts.join('、')}）`:'',r6=l.rungs[5]!,r7=l.rungs[6]!,out:string[]=[];
 const fact=(k:FactKey)=>r7.facts.find(f=>f.k===k)?.v??'';
 if(l.claim===0)out.push(tr('Chưa có bậc nào đạt từ dưới lên.','1段目から連続して合格した段はまだありません。','No rung is tested from the bottom up.'));
 else if(l.claim<=3)out.push(tr(`${rungName(l.claim)}.`,`${rungName(l.claim)}。`,`${rungName(l.claim)}.`));
 else if(l.claim===4)out.push(tr(`${rungName(4)}${L}.`,`${rungName(4)}${jL}。`,`${rungName(4)}${L}.`));
 else if(l.claim===5)out.push(tr(`${rungName(5)} trong mô phỏng${L}.`,`シミュレーション上で${rungName(5)}${jL}。`,`${rungName(5)} in simulation${L}.`));
 else if(l.claim===6)out.push(tr(`Đã đo trên thiết bị${L}.`,`実機で測定済み${jL}。`,`Measured on the device${L}.`));
 else out.push(tr(`Đã có người chấp nhận: ${fact('acceptedBy')}, ${fact('acceptedAt')}.`,`人が承認済み:${fact('acceptedBy')}、${fact('acceptedAt')}。`,`Accepted by a person: ${fact('acceptedBy')}, ${fact('acceptedAt')}.`));
 if(l.claim<6)out.push(r6.status==='blocked_external'?tr('Đo trên thiết bị đang bị chặn bởi bên ngoài.','実機での測定は外部要因で保留中です。','Measurement on the device is blocked externally.')
  :r6.status==='failed'?tr('Phép đo trên thiết bị không đạt.','実機での測定は不合格です。','The measurement on the device failed.')
  :r6.status==='tested'?tr('Đã đo trên thiết bị nhưng chưa nối xuống.','実機で測定済みですが、下の段と未接続です。','Measured on the device, not connected downward.')
  :tr('Chưa đo trên thiết bị.','実機ではまだ測定していません。','Not measured on the device.'));
 if(l.claim<7)out.push(r7.status==='tested'?tr(`Có sidecar chấp nhận hợp lệ (${fact('acceptedBy')}, ${fact('acceptedAt')}) nhưng các bậc bên dưới còn khoảng hở, nên không tính.`,`有効な承認サイドカー（${fact('acceptedBy')}、${fact('acceptedAt')}）がありますが、下の段に未合格があるため数えません。`,`A valid acceptance sidecar exists (${fact('acceptedBy')}, ${fact('acceptedAt')}), but rungs below it have gaps, so it does not count.`)
  :r7.status==='failed'?tr('Sidecar chấp nhận không hợp lệ.','承認サイドカーが無効です。','The acceptance sidecar is not valid.'):tr('Chưa có người chấp nhận.','人による承認はまだありません。','Not accepted by a person.'));
 if(l.split.length)out.push(tr('Các bậc đạt nằm trên các revision khác nhau.','合格した段が異なるリビジョンにあります。','Tested rungs sit on different revisions.'));
 return out.join(tr(' ','',' '));
}

function rungHtml(r:LadderRung):string{
 const st=STATUS(),facts=r.facts.length?`<dl class="ladder-facts">${r.facts.map(f=>`<dt>${esc(FACT()[f.k])}</dt><dd><code>${esc(f.v)}</code></dd>`).join('')}</dl>`:'';
 const labels=r.labels.length?`<small class="ladder-labels">${esc(r.labels.map(labelText).join(' · '))}</small>`:'';
 const reason=r.reason?`<p class="ladder-reason">${esc(REASON()[r.reason])}</p>`:'';
 const notProven=r.rung===7?'':`<p class="ladder-not-proven">${esc(tr('Không chứng minh:','証明しないこと:','Does not prove:'))} ${esc(NOT_PROVEN()[r.rung as Exclude<Rung,7>])}</p>`;
 return `<li data-rung="${r.rung}" data-status="${r.status}" data-note="${r.note??''}"><details><summary><span class="ladder-icon" aria-hidden="true">${icon(ICON[r.status],16)}</span><b>${r.rung} · ${esc(rungName(r.rung))}</b> <span class="state-text">${esc(st[r.note??r.status])}</span>${labels}</summary>${facts}${reason}${notProven}</details></li>`;
}

/** The strip; `testid` names it on its page. */
export function ladderStripHtml(l:Ladder,o:{testid:string}):string{
 const id=esc(o.testid),f=FACT();
 const split=l.split.length?`<p class="ladder-split" data-testid="${id}-split">${esc(tr('Các bậc đạt nằm trên các revision khác nhau.','合格した段が異なるリビジョンにあります。','Tested rungs sit on different revisions.'))} ${l.split.map(s=>`${esc(f[s.object as FactKey]??s.object)}: ${s.rungs.join(', ')}`).join('; ')}</p>`:'';
 return `<section class="ladder" data-testid="${id}" data-subject="${l.subject}" data-claim="${l.claim}" aria-label="${esc(`${tr('Thang kiểm chứng','検証ラダー','Evidence ladder')}: ${SUBJECT()[l.subject]}`)}"><p class="ladder-summary" data-testid="${id}-summary">${esc(ladderSummary(l))}</p><ol class="ladder-rungs">${l.rungs.map(rungHtml).join('')}</ol>${split}</section>`;
}
