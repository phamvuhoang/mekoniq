// R6-07: the readiness report rendered in VI/JA/EN from the runtime's codes and numbers (VenueReadinessReportV1; nothing is recomputed here). The only sentence about
// safety is the fixed R6-D10 limitation. Printable through @media print and exportable as one self-contained HTML file.
import {locale,tr} from '../i18n';
import {esc} from '../ui/icons';

type Outcome='blocked'|'aligned_only'|'free_rotation'|'needs_survey'|'no_route';
interface SourceRef{sourceId:string;elementId:string|null;elementClass:string;name:string|null}
interface Survey{at:number[];openingId:string|null;elements:string[];measure:string;decisive:boolean;thresholdsM:number[];reason:string}
interface RunSummary{scenario:{id:string};seed:number;robots:number;outcome:{status:string;served:string;tick:number};attention:{reason:string;robotId:string|null}[];orders:{actor:string;tableId:string;durationS:number|null}[];makespanS:number|null;totalDistanceM:number;resultDigest:string}
/** The fields of VenueReadinessReportV1 (source schema venue-readiness-report-v1) this view reads. */
export interface ReadinessReport{
 schemaVersion:1;documentType:'venue-readiness-report';digest:string;
 venue:{id:string;revision:number;digest:string;kind:'as_designed'|'as_observed';name:string;sources:{id:string;kind:string;fileSha256:string|null}[]};
 bundleDigest:string|null;robot:{robotId:string;navigationModelDigest:string;footprintMinWidthM:number;circumscribedRadiusM:number};
 policy:{id:string;revision:number};thresholds:{straightM:number;rotateM:number;gridErrorM:number};
 reachability:{stationId:string;name:string;fromStationId:string;outcome:Outcome;reason:string;reachable:'yes'|'no'|'survey';routeLengthM:number|null}[];
 restrictions:{at:number[];widthM:number;widthCapped:boolean;requiredStraightM:number;requiredRotateM:number;worstOutcome:Outcome;limitingElements:{id:string;kind:string;name:string|null;sourceRef:SourceRef|null}[];portal:{openingId:string;clearWidthM:number;basis:string;state:string}|null;pairs:{toStationId:string;outcome:Outcome}[]}[];
 survey:Survey[];
 fleet:{seed:number;single:RunSummary;double:RunSummary;repeat:{single:boolean|null;double:boolean|null};notes:string[]}|null;
 assumptions:{code:string;elements:string[]}[];issues:{code:string;elementId:string|null}[];limitations:string[];
}
export const isReadinessReport=(v:unknown):v is ReadinessReport=>!!v&&typeof v==='object'&&(v as ReadinessReport).documentType==='venue-readiness-report'&&(v as ReadinessReport).schemaVersion===1&&Array.isArray((v as ReadinessReport).reachability);

const m=(v:number|null|undefined)=>v===null||v===undefined?'—':`${v.toFixed(2)} m`;
const s=(v:number|null)=>v===null?tr('không có','なし','none'):`${v.toFixed(1)} s`;
const at=(p:number[])=>`(${p[0]!.toFixed(2)}, ${p[1]!.toFixed(2)})`;
export const outcomeLabel=(o:Outcome)=>({
 blocked:tr('Không lọt','通れない','Does not fit'),
 aligned_only:tr('Đi thẳng qua được, không xoay tại chỗ','向きを合わせれば通れる（その場で回転不可）','Passes aligned, cannot turn in place'),
 free_rotation:tr('Đi và xoay thoải mái','自由に回転できる','Passes and turns freely'),
 needs_survey:tr('Cần đo lại','再測定が必要','Needs a survey'),
 no_route:tr('Không có đường','経路なし','No route'),
})[o];
const reachLabel=(r:'yes'|'no'|'survey')=>({yes:tr('Tới được','到達可','Reachable'),no:tr('Không tới được','到達不可','Not reachable'),survey:tr('Chưa kết luận, cần đo lại','未確定（再測定）','Undecided, survey')})[r];
const reasonLabel=(r:string)=>({
 narrower_than_robot:tr('hẹp hơn bề ngang robot cộng biên','ロボット幅＋余裕より狭い','narrower than the robot width plus margin'),
 between_thresholds:tr('đủ đi thẳng, không đủ xoay','直進は可、回転は不可','wide enough to pass, not to turn'),
 rotation_clear:tr('đủ chỗ xoay','回転に十分','room to turn'),
 within_grid_error:tr('sát ngưỡng trong sai số lưới','格子誤差内で閾値に近い','within the grid error of a threshold'),
 weak_basis_near_threshold:tr('kích thước danh nghĩa/giả định sát ngưỡng','公称・仮定寸法が閾値に近い','nominal or assumed width near a threshold'),
 planner_no_path:tr('bộ lập đường không tìm ra đường','経路計画が経路を見つけられない','the planner found no route'),
 planner_budget:tr('bộ lập đường vượt giới hạn tính','経路計画が計算上限を超えた','the planner hit its budget'),
 disconnected:tr('không nối liền (cửa đóng hoặc bị chặn)','つながっていない（扉が閉じている等）','not connected (a closed door or a block)'),
 handoff_missing:tr('thiếu vị trí đứng phục vụ','受け渡し位置がない','no handoff position'),
 route_through_unobserved:tr('Lộ trình đi qua vùng chưa quan sát','未観測の領域を通る経路','Route crosses unobserved floor'),
} as Record<string,string>)[r]??r;
const assumptionLabel=(c:string)=>({
 OPENING_NOMINAL:tr('Cửa lấy độ rộng danh nghĩa (±0,05 m)','開口は公称幅（±0.05 m）','Openings at a nominal width (±0.05 m)'),
 OPENING_ASSUMED:tr('Cửa lấy độ rộng giả định (±0,10 m)','開口は仮定幅（±0.10 m）','Openings at an assumed width (±0.10 m)'),
 OPENING_DERIVED:tr('Cửa lấy độ rộng suy từ hình học','開口幅は形状から導出','Opening widths derived from geometry'),
 OBSTACLE_MOVABLE:tr('Vật di động được giữ ở vị trí đã khai','可動物は宣言位置のまま','Movable obstacles kept where declared'),
 STATION_NO_HANDOFF:tr('Trạm chưa có vị trí phục vụ','受け渡し位置のない地点','Stations without a handoff position'),
} as Record<string,string>)[c]??c;
export const limitationLabel=(c:string)=>({
 REPORT_MODEL_OBSERVATION:tr('Báo cáo là quan sát trong mô hình: không chứng minh robot thật đi được, không thay khảo sát hiện trường, và không nói gì về an toàn với người.','本レポートはモデル内の観察です。実機が通れることを証明せず、現地調査に代わらず、人に対する安全については何も述べません。','This report is an observation in the model: it does not prove the real robot can pass, does not replace a site survey, and says nothing about safety with people.'),
 REPORT_REVISION_KIND:tr('Kết quả chỉ đúng cho revision mô hình này; bản as_designed là bản vẽ, chưa phải mặt bằng thực tế.','結果はこのモデル版にのみ有効です。as_designed は図面であり、施工後の現場ではありません。','The result holds for this model revision only; an as_designed revision is a drawing, not the built venue.'),
 REPORT_FOOTPRINT_HULL:tr('Footprint là bao lồi bảo thủ: "không lọt" không chứng minh robot thật không qua được.','フットプリントは保守的な凸包です。「通れない」は実機が通れないことの証明ではありません。','The footprint is a conservative hull: "does not fit" does not prove the real robot cannot pass.'),
 REPORT_GRID:tr('Độ rộng đo trên lưới của policy; kết quả trong sai số lưới cần đo lại.','幅はポリシー格子で測ります。格子誤差内の結果は再測定が必要です。','Widths are measured on the policy grid; a result within the grid error needs a survey.'),
 REPORT_NO_PEOPLE:tr('Người và ghế di chuyển không có trong mô hình; vật di động đứng nguyên chỗ đã khai.','人や動く椅子はモデルにありません。可動物は宣言位置のままです。','People and moving chairs are not in the model; movable obstacles stand where declared.'),
 REPORT_FLEET_SCENARIO:tr('Số 1 và 2 robot là số đo của kịch bản đơn hàng đã đăng ký trên mô hình và seed này, không phải dự báo công suất.','1台・2台の数値は、このモデルとシードで登録済み注文シナリオを測ったもので、能力予測ではありません。','The one and two robot figures measure the registered order script on this model and seed; they are not a capacity forecast.'),
} as Record<string,string>)[c]??c;
const noteLabel=(c:string)=>({
 FLEET_SCENARIO_MEASURE:tr('Số đo của một kịch bản, không phải dự báo.','1つのシナリオの測定値であり予測ではありません。','A measurement of one scenario, not a forecast.'),
 FLEET_SOURCE_SERIALISES_MOVEMENT:tr('Nền tảng cho từng robot di chuyển lần lượt trong mặt bằng (đặt chỗ __venue_movement__), nên robot thứ hai chờ tới lượt.','プラットフォームは会場内の移動を1台ずつに直列化します（__venue_movement__ 予約）。2台目は順番を待ちます。','The platform moves one robot at a time in the venue (__venue_movement__ reservation), so the second robot waits its turn.'),
} as Record<string,string>)[c]??c;
const surveyText=(x:Survey)=>{
 const where=x.openingId??x.elements.join(', ');
 if(x.reason==='handoff_missing')return tr(`Xác định chỗ robot đứng và hướng khi phục vụ ${where}`,`${where} の受け渡し位置と向きを決める`,`Decide where and facing which way the robot stands to serve ${where}`);
 const th=x.thresholdsM.map(t=>t.toFixed(2)).join(' / ');
 return tr(`Đo độ rộng thông thủy ${where} quanh ${at(x.at)}; ngưỡng quyết định ${th} m`,`${at(x.at)} 付近の ${where} の有効幅を測る。判定閾値 ${th} m`,`Measure the clear width of ${where} near ${at(x.at)}; deciding thresholds ${th} m`);
};
const ref=(r:SourceRef|null)=>r?`${esc(r.elementClass)}${r.elementId?` <code>${esc(r.elementId)}</code>`:''}${r.name?` “${esc(r.name)}”`:''}`:'—';
const statusLabel=(st:string)=>st==='completed'?tr('hoàn tất','完了','completed'):st==='needs_attention'?tr('cần người xử lý','要対応','needs attention'):esc(st);
const runRow=(label:string,r:RunSummary,tables:string[])=>`<tr><th scope="row">${label}</th><td>${statusLabel(r.outcome.status)}</td><td>${esc(r.outcome.served)}/${r.orders.length}</td><td>${s(r.makespanS)}</td><td>${r.totalDistanceM.toFixed(1)} m</td>${tables.map(t=>`<td>${s(r.orders.find(o=>o.tableId===t)?.durationS??null)}</td>`).join('')}<td>${r.attention.length?r.attention.map(a=>`<code>${esc(a.reason)}</code>${a.robotId?` (${esc(a.robotId)})`:''}`).join(', '):'—'}</td></tr>`;

/** The report as one HTML fragment (sections Q1-Q4, assumptions, limitations), in the current locale. */
export function readinessReportHtml(r:ReadinessReport):string{
 const tables=r.fleet?[...new Set(r.fleet.single.orders.map(o=>o.tableId))]:[];
 return `<article class="venue-report" data-testid="venue-report" lang="${locale}">
<header><h2>${tr('Báo cáo đánh giá mặt bằng','会場評価レポート','Venue readiness report')}: ${esc(r.venue.name)}</h2>
<dl class="vr-ident"><div><dt>${tr('Mô hình','モデル','Model')}</dt><dd><code>${esc(r.venue.id)}</code> · rev ${r.venue.revision} · <span data-testid="vr-kind">${esc(r.venue.kind)}</span> · <code title="${esc(r.venue.digest)}">${esc(r.venue.digest.slice(0,12))}</code></dd></div>
<div><dt>${tr('Robot','ロボット','Robot')}</dt><dd><code>${esc(r.robot.robotId)}</code> · ${tr('bề ngang','幅','width')} ${m(r.robot.footprintMinWidthM)} · ${tr('bán kính bao','外接半径','circumscribed radius')} ${m(r.robot.circumscribedRadiusM)}</dd></div>
<div><dt>${tr('Ngưỡng','閾値','Thresholds')}</dt><dd>${tr('đi thẳng','直進','straight')} ${m(r.thresholds.straightM)} · ${tr('xoay','回転','turn')} ${m(r.thresholds.rotateM)} · ${tr('sai số lưới','格子誤差','grid error')} ${m(r.thresholds.gridErrorM)}</dd></div>
<div><dt>${tr('Nguồn','出典','Sources')}</dt><dd>${r.venue.sources.map(x=>`${esc(x.kind)}${x.fileSha256?` <code>${esc(x.fileSha256.slice(0,12))}</code>`:''}`).join(', ')}${r.bundleDigest?` · bundle <code>${esc(r.bundleDigest.slice(0,12))}</code>`:''} · ${tr('báo cáo','レポート','report')} <code data-testid="vr-digest">${esc(r.digest.slice(0,12))}</code></dd></div></dl></header>
<section data-testid="vr-q1"><h3>1. ${tr('Bàn nào tới được từ bếp?','厨房からどのテーブルに届くか','Which tables are reachable from the kitchen?')}</h3>
<table><thead><tr><th scope="col">${tr('Bàn','テーブル','Table')}</th><th scope="col">${tr('Từ','出発','From')}</th><th scope="col">${tr('Kết luận','結論','Result')}</th><th scope="col">${tr('Lý do','理由','Reason')}</th><th scope="col">${tr('Đường đi','経路長','Route')}</th></tr></thead><tbody>
${r.reachability.map(x=>`<tr data-reachable="${x.reachable}"><th scope="row">${esc(x.name)}</th><td>${esc(x.fromStationId)}</td><td><b>${reachLabel(x.reachable)}</b> · ${outcomeLabel(x.outcome)}</td><td>${reasonLabel(x.reason)}</td><td>${m(x.routeLengthM)}</td></tr>`).join('')}</tbody></table></section>
<section data-testid="vr-q2"><h3>2. ${tr('Chỗ hẹp nằm đâu, rộng bao nhiêu, robot cần bao nhiêu, do phần tử nào?','狭所はどこか、幅、必要幅、原因要素','Where are the restrictions, how wide, how wide the robot needs, and which element causes each?')}</h3>
${r.restrictions.length?`<ol class="vr-list">${r.restrictions.map(x=>`<li><b>${at(x.at)}</b>: ${tr('rộng','幅','width')} ${x.widthCapped?'≥ ':''}${m(x.widthM)}; ${tr('cần','必要','needs')} ${m(x.requiredStraightM)} ${tr('để đi thẳng','（直進）','to pass')}, ${m(x.requiredRotateM)} ${tr('để xoay','（回転）','to turn')} → ${outcomeLabel(x.worstOutcome)}.
 ${tr('Phần tử giới hạn','制約要素','Limiting elements')}: ${x.limitingElements.filter((e,i,a)=>a.findIndex(o=>o.id===e.id)===i).map(e=>`<code>${esc(e.id)}</code> (${ref(e.sourceRef)})${x.limitingElements.filter(o=>o.id===e.id).length>1?` ${tr('cả hai bên','両側','both sides')}`:''}`).join(', ')}${x.portal?`; ${tr('cửa','開口','opening')} <code>${esc(x.portal.openingId)}</code> ${m(x.portal.clearWidthM)} ${esc(x.portal.basis)}`:''}. ${tr('Ảnh hưởng','影響','Affects')}: ${x.pairs.map(p=>esc(p.toStationId)).join(', ')}</li>`).join('')}</ol>`:`<p>${tr('Không có chỗ hẹp hơn ngưỡng xoay trên các đường đã xét.','検討した経路に回転閾値より狭い箇所はありません。','No passage narrower than the turning threshold on the routes checked.')}</p>`}</section>
<section data-testid="vr-q3"><h3>3. ${tr('Chỗ nào cần đo lại, vì sao?','再測定が必要な場所と理由','Which locations need re-measuring, and why?')}</h3>
${r.survey.length?`<ul class="vr-list">${r.survey.map(x=>`<li data-decisive="${x.decisive}">${surveyText(x)} · <i>${reasonLabel(x.reason)}</i> · ${x.decisive?tr('quyết định kết quả','結果を左右する','decides the result'):tr('để tham khảo','参考','advisory')}</li>`).join('')}</ul>`:`<p>${tr('Không có mục cần đo lại.','再測定の項目はありません。','Nothing to re-measure.')}</p>`}</section>
<section data-testid="vr-q4"><h3>4. ${tr('1 robot so với 2 robot trên cùng kịch bản và seed','同じシナリオとシードで1台と2台を比較','One robot against two on the same order script and seed')}</h3>
${r.fleet?`<div class="table-scroll"><table><thead><tr><th scope="col">${tr('Đội','台数','Fleet')}</th><th scope="col">${tr('Trạng thái','状態','Status')}</th><th scope="col">${tr('Đã phục vụ','提供済み','Served')}</th><th scope="col">${tr('Tổng thời gian','メイクスパン','Makespan')}</th><th scope="col">${tr('Quãng đường','走行距離','Distance')}</th>${tables.map(t=>`<th scope="col">${esc(t)}</th>`).join('')}<th scope="col">${tr('Cần chú ý','要対応','Attention')}</th></tr></thead><tbody>
${runRow(tr('1 robot','1台','1 robot'),r.fleet.single,tables)}${runRow(tr('2 robot','2台','2 robots'),r.fleet.double,tables)}</tbody></table></div>
<p>seed ${r.fleet.seed} · ${tr('lặp lại trùng kết quả','再実行で同一','repeat identical')}: ${[r.fleet.repeat.single,r.fleet.repeat.double].map(v=>v===null?tr('chưa chạy','未実行','not run'):v?tr('có','はい','yes'):tr('không','いいえ','no')).join(' / ')}</p>
<ul class="vr-notes">${r.fleet.notes.map(n=>`<li>${noteLabel(n)}</li>`).join('')}</ul>`:`<p data-testid="vr-q4-none">${tr('Chưa có so sánh: chạy IR-VEN01 và IR-VEN02 trên trang Kịch bản rồi chọn hai run ở đây.','比較なし：シナリオページで IR-VEN01 と IR-VEN02 を実行し、ここで2つのランを選んでください。','No comparison yet: run IR-VEN01 and IR-VEN02 on the Scenarios page, then pick both runs here.')}</p>`}</section>
<section data-testid="vr-assumptions"><h3>${tr('Giả định','前提','Assumptions')}</h3>
${r.assumptions.length?`<ul class="vr-list">${r.assumptions.map(a=>`<li>${assumptionLabel(a.code)}: ${a.elements.map(e=>`<code>${esc(e)}</code>`).join(', ')}</li>`).join('')}</ul>`:`<p>${tr('Mọi cửa có độ rộng đo hoặc suy ra; không có vật di động.','すべての開口は実測または導出幅、可動物なし。','Every opening is measured or derived; no movable obstacle.')}</p>`}
${r.issues.length?`<p>${tr('Cảnh báo của mô hình','モデルの警告','Model warnings')}: ${r.issues.map(i=>`<code>${esc(i.code)}</code>${i.elementId?` ${esc(i.elementId)}`:''}`).join(', ')}</p>`:''}</section>
<section data-testid="vr-limitations"><h3>${tr('Giới hạn','制限','Limitations')}</h3><ul class="vr-list">${r.limitations.map(c=>`<li data-code="${esc(c)}">${limitationLabel(c)}</li>`).join('')}</ul></section>
</article>`;
}
/** One self-contained HTML file (no script, no external request) for sharing or printing outside the Lab. */
export function readinessReportDocument(r:ReadinessReport):string{
 return `<!DOCTYPE html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(r.venue.name)} · ${tr('Đánh giá mặt bằng','会場評価','Venue readiness')}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;color:#111;background:#fff;max-width:960px;margin:24px auto;padding:0 16px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top}code{font-family:ui-monospace,monospace}dl div{display:flex;gap:8px}dt{font-weight:600;min-width:7em}@media print{body{margin:0}section{break-inside:avoid}}</style></head><body>${readinessReportHtml(r)}</body></html>`;
}
