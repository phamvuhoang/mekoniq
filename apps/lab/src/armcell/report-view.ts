// A1 (FEA05): the arm cell feasibility report in VI/JA/EN from the runtime's codes and numbers (ArmCellFeasibilityReportV1; nothing is recomputed here).
// Printable through @media print and exportable as one self-contained HTML file, as the venue readiness report.
import {locale,tr} from '../i18n';
import {esc} from '../ui/icons';
import {noteLabel,reasonLabel,verdictLabel,type ArmCellFeasibilityReportV1} from './model';

type Report=ArmCellFeasibilityReportV1;type Reason=Report['stations'][number]['reasons'][number];
const n=(v:number|null|undefined,d=3,u='')=>v===null||v===undefined?'—':`${v.toFixed(d)}${u}`;
const deg=(rad:number|null)=>rad===null?'—':`${(rad*180/Math.PI).toFixed(1)}°`;
const reasonText=(x:Reason)=>`${reasonLabel(x.code)}${[x.targetId?`<code>${esc(x.targetId)}</code>`:'',x.segment?`<code>${esc(x.segment.join(' → '))}</code>`:'',x.joint?`<code>${esc(x.joint)}</code>`:'',x.pair?`<code>${esc(x.pair)}</code>`:'',
 x.value!==undefined?`${tr('giá trị','値','value')} ${n(x.value,4)}${x.limit!==undefined?` / ${tr('ngưỡng','閾値','limit')} ${n(x.limit,4)}`:''}`:'',x.fraction!==undefined?`${tr('tại','位置','at')} ${(x.fraction*100).toFixed(0)}%`:''].filter(Boolean).map(s=>` · ${s}`).join('')}`;
const sweepLabel=(s:string)=>({clear:tr('thông','干渉なし','clear'),COLLISION:tr('va chạm','干渉','collision'),SWEEP_UNCERTAIN:tr('chưa chắc','不確か','uncertain'),not_run:tr('chưa chạy','未実行','not run')} as Record<string,string>)[s]??s;

/** The report as one HTML fragment, in the current locale. */
export function feasibilityReportHtml(r:Report):string{
 const c=r.comparison;
 return `<article class="arm-cell-report venue-report" data-testid="arm-cell-report" lang="${locale}">
<header><h2>${tr('Báo cáo khả thi cell tay máy','アームセル実現性レポート','Arm cell feasibility report')}: <code>${esc(r.identity.layout.id)}</code> rev ${esc(String(r.identity.layout.revision))}</h2>
<p class="pill-row"><span class="pill" data-testid="ac-calibration">${tr('Chưa hiệu chuẩn','未校正','Not calibrated')}</span> <span class="pill" data-testid="ac-accepted">${tr('Chưa nghiệm thu','未受入','Not accepted')}</span></p>
<dl class="vr-ident"><div><dt>${tr('Bố trí','レイアウト','Layout')}</dt><dd><code title="${esc(r.identity.layout.digest)}">${esc(r.identity.layout.digest.slice(0,12))}</code></dd></div>
<div><dt>${tr('Chính sách','ポリシー','Policy')}</dt><dd><code>${esc(r.identity.policy.id)}</code> rev ${esc(String(r.identity.policy.revision))} · <code>${esc(r.identity.policy.digest.slice(0,12))}</code></dd></div>
<div><dt>${tr('Tay máy','アーム','Arm')}</dt><dd><code>${esc(r.identity.armModel.id)}</code> · <code>${esc(r.identity.armModel.componentSha256.slice(0,12))}</code></dd></div>
<div><dt>${tr('Báo cáo','レポート','Report')}</dt><dd><code data-testid="ac-digest">${esc(r.digest.slice(0,12))}</code></dd></div></dl></header>
<section data-testid="ac-stations"><h3>${tr('Trạm','ステーション','Stations')}</h3><div class="table-scroll"><table><thead><tr><th scope="col">${tr('Trạm','ステーション','Station')}</th><th scope="col">${tr('Kết luận','結論','Result')}</th><th scope="col">${tr('Lý do','理由','Reasons')}</th><th scope="col">${tr('Góc dung sai','許容範囲の角','Envelope corners')}</th><th scope="col">${tr('Biên khớp nhỏ nhất','最小関節余裕','Least joint margin')}</th><th scope="col">${tr('Số điều kiện','条件数','Condition')}</th><th scope="col">${tr('Tải tĩnh','静的負荷','Static load')}</th></tr></thead><tbody>
${r.stations.map(s=>`<tr data-verdict="${esc(s.verdict)}" data-station="${esc(s.stationId)}"><th scope="row"><code>${esc(s.stationId)}</code></th><td><b>${verdictLabel(s.verdict)}</b></td><td>${s.reasons.length?`<ul class="vr-list">${s.reasons.map(x=>`<li data-code="${esc(x.code)}">${reasonText(x)}</li>`).join('')}</ul>`:'—'}</td><td>${s.corners.reached}/${s.corners.tested}</td><td>${deg(s.minJointMarginRad)}</td><td>${n(s.maxCondition,1)}</td><td>${s.maxStaticLoadFraction===null?'—':`${(s.maxStaticLoadFraction*100).toFixed(0)}%`}</td></tr>`).join('')}
</tbody></table></div></section>
<section data-testid="ac-cycle"><h3>${tr('Chu kỳ dự đoán','予測サイクル','Predicted cycle')}</h3>
${r.cycle.complete?`<p>${r.cycle.ticks} tick · ${n(r.cycle.seconds,2,' s')} · ${n(r.cycle.perHour,1)} ${tr('chu kỳ/giờ','サイクル/時','cycles/h')} · ${tr('chờ kẹp','把持待ち','grip wait')} ${r.cycle.gripWaitTicks} · ${tr('chờ nhả','解放待ち','release wait')} ${r.cycle.releaseWaitTicks} tick</p>`:`<p>${noteLabel('CYCLE_INCOMPLETE')}</p>`}
<p data-testid="ac-comparison">${tr('So với mô phỏng','シミュレーションとの比較','Against the simulation')}: ${c?`<code>${esc(c.scenarioId)}</code> <code>${esc(c.runId.slice(0,8))}</code> · ${tr('dự đoán','予測','predicted')} ${c.predictedCycleTicks} · ${tr('mô phỏng','シミュレーション','simulated')} ${n(c.simulatedCycleTicks,1)} tick · ${tr('chênh','差','difference')} ${n(c.differenceTicks,1)} tick (${(c.differenceFraction*100).toFixed(1)}%) · ${c.threshold.value===null?tr('Chưa chọn ngưỡng','閾値は未設定','No threshold chosen yet'):`${tr('ngưỡng','閾値','threshold')} ${(c.threshold.value*100).toFixed(1)}% → ${c.within?tr('trong ngưỡng','範囲内','within'):tr('ngoài ngưỡng','範囲外','outside')}`}`:tr('chưa so','未比較','not compared')}</p>
<div class="table-scroll"><table data-testid="ac-segments"><thead><tr><th scope="col">${tr('Đoạn','区間','Segment')}</th><th scope="col">tick</th><th scope="col">${tr('Mang cốc','カップ保持','Holding')}</th><th scope="col">${tr('Quét','掃引','Sweep')}</th><th scope="col">${tr('Khoảng hở nhỏ nhất','最小すき間','Least clearance')}</th></tr></thead><tbody>
${r.segments.map(s=>`<tr data-sweep="${esc(s.sweep)}"><th scope="row"><code>${esc(s.from)}</code> → <code>${esc(s.to)}</code></th><td>${s.ticks}</td><td>${s.held?tr('có','あり','yes'):tr('không','なし','no')}</td><td>${sweepLabel(s.sweep)}${s.pair?` <code>${esc(s.pair)}</code>`:''}</td><td>${n(s.minClearanceM,4,' m')}</td></tr>`).join('')}
</tbody></table></div></section>
<section data-testid="ac-measure"><h3>${tr('Cần đo lại','再測定が必要','Needs measuring')}</h3>
${r.needsMeasurement.length?`<ul class="vr-list">${r.needsMeasurement.map(x=>`<li><code>${esc(x.path)}</code> (${esc(x.basis)}) → ${x.affects.map(a=>`<code>${esc(a)}</code>`).join(', ')}</li>`).join('')}</ul>`:`<p>${tr('Không có mục cần đo lại.','再測定の項目はありません。','Nothing to re-measure.')}</p>`}</section>
<section data-testid="ac-notes"><h3>${tr('Giới hạn','制限','Limitations')}</h3><ul class="vr-list">${r.notes.map(c=>`<li data-code="${esc(c)}">${noteLabel(c)}</li>`).join('')}
<li>${tr('Mọi giá trị chính sách và bố trí là giả định; cell chưa hiệu chuẩn và chưa được nghiệm thu.','ポリシーとレイアウトの値はすべて仮定です。セルは未校正・未受入です。','Every policy and layout value is assumed; the cell is not calibrated and not accepted.')}</li></ul></section>
</article>`;
}
/** One self-contained HTML file (no script, no external request) for sharing or printing outside the Lab. */
export function feasibilityReportDocument(r:Report):string{
 return `<!DOCTYPE html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(r.identity.layout.id)} · ${tr('Khả thi cell tay máy','アームセル実現性','Arm cell feasibility')}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;color:#111;background:#fff;max-width:960px;margin:24px auto;padding:0 16px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top}code{font-family:ui-monospace,monospace}dl div{display:flex;gap:8px}dt{font-weight:600;min-width:7em}.pill{border:1px solid #111;padding:0 6px}@media print{body{margin:0}section{break-inside:avoid}}</style></head>
<body>${feasibilityReportHtml(r)}</body></html>`;
}
