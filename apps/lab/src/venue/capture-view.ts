// S-SCAN capture report (plan 04 Task 19, P17, P20): VenueCaptureReportV1 rendered in VI/JA/EN from the CLI's numbers; nothing is recomputed here. The check table
// is drawn from the report, never from the marks (P20). A synthetic report says so first.
import {tr} from '../i18n';
import {esc} from '../ui/icons';

interface FitLine{distanceId:string;label:string;role:'calibration'|'check';measuredM:number;scanUnits:number;scaledM:number;errorM:number;relative:number}
interface Ref{id:string;revision?:number;digest:string}
/** The fields of VenueCaptureReportV1 (source robotics/venue-import/schemas/venue-capture-report-v1) this view reads. */
export interface CaptureReport{
 schemaVersion:1;documentType:'venue-capture-report';accepted:false;synthetic:boolean;generator:string|null;digest:string;
 identity:{manifest:Ref;survey:Ref;marks:Ref|null;previewSlice:string|null;finalSlice:string|null;basedOn:Ref;revision:Ref|null;tool:{name:string;version:string;lockDigest:string}};
 claims:{form:string;capture:{device:string;date:string;operator:string};instrument?:{kind:string;model:string;statedAccuracyMm:number}};
 scale:{factor:number;calibration:FitLine[]}|null;
 check:{lines:FitLine[];maxCheckErrorM:number;instrumentM:number;errorBandM:number;limitM:number;basis:string}|null;
 coverage:{declaredBy:'operator'|'scan_slice';cellM:number|null;observedPct:number;sliceBandM:number[]|null}|null;
 differences:{kind:string;designId:string|null;observedId:string|null;valueM:number|null;at:number[]}[]|null;
 survey:{previousDigest:string|null;lines:{key:string;at:number[];measure:string;state:'measured'|'scan_only'|'none';distanceId:string|null;basis:string|null}[]}|null;
 issues:{code:string;severity:string;subject:string|null;detail:string}[];limits:string[];notRechecked:string[];
}
export const isCaptureReport=(v:unknown):v is CaptureReport=>!!v&&typeof v==='object'&&(v as CaptureReport).documentType==='venue-capture-report'&&(v as CaptureReport).schemaVersion===1&&Array.isArray((v as CaptureReport).limits);

export const generatedLabel=()=>tr('Dữ liệu sinh, không phải hiện trường','生成データ（現場ではありません）','Generated data, not a site');
export const surveyStateLabel=(s:'measured'|'scan_only'|'none')=>({measured:tr('Đã có số đo','実測あり','Measured'),scan_only:tr('Mới có bản quét','スキャンのみ','Scan only'),none:tr('Chưa có gì','未確認','Nothing yet')})[s];
const limitLabel=(c:string)=>({
 LIMIT_HORIZONTAL_ONLY:tr('Chỉ xét mặt phẳng ngang','水平面のみ','Horizontal plane only'),
 LIMIT_ONE_LEVEL:tr('Một tầng','1フロアのみ','One storey'),
 LIMIT_ONE_MOMENT:tr('Một thời điểm quét','スキャン時点のみ','One moment in time'),
 LIMIT_HEIGHT_NOT_CHECKED:tr('Không kiểm chiều cao','高さは未検証','Heights not checked'),
 LIMIT_TOOL_NOT_CHECKED:tr('Không kiểm công cụ quét','スキャン機器は未検証','The scanning tool is not checked'),
 LIMIT_THIN_OBJECTS:tr('Vật mảnh có thể không hiện','細い物体は映らないことがある','Thin objects may not show'),
 LIMIT_ROLES_SELF_DECLARED:tr('Vai của khoảng cách do người đo tự khai','距離の役割は測定者の自己申告','Distance roles are self-declared'),
 LIMIT_NOT_SITE_SURVEY:tr('Không thay khảo sát hiện trường','現地調査の代わりではない','Not a site survey'),
 LIMIT_SYNTHETIC:generatedLabel(),
 LIMIT_COVERAGE_DECLARED:tr('Vùng phủ do người khai, không do bản quét','観測範囲は人が申告（スキャン由来ではない）','Coverage declared by a person, not by the scan'),
} as Record<string,string>)[c]??c;
const diffLabel=(k:string)=>({
 wall_shifted:tr('Tường lệch','壁のずれ','Wall shifted'),wall_missing:tr('Tường không thấy','壁が見当たらない','Wall missing'),wall_added:tr('Tường thêm','追加の壁','Wall added'),
 opening_width_changed:tr('Bề rộng lối mở khác','開口幅の違い','Opening width changed'),opening_missing:tr('Lối mở không thấy','開口が見当たらない','Opening missing'),opening_added:tr('Lối mở thêm','追加の開口','Opening added'),
 obstacle_added:tr('Vật cản thêm','追加の障害物','Obstacle added'),obstacle_missing:tr('Vật cản không thấy','障害物が見当たらない','Obstacle missing'),
} as Record<string,string>)[k]??k;
export const captureIssueLabel=(c:string)=>({
 CAPTURE_SYNTHETIC:generatedLabel(),
 CAPTURE_DRAFT_UNTRACED:tr('Bản nháp chưa được vẽ lại','下書きはまだトレースされていない','The draft is not traced yet'),
 SCAN_OCCUPIED_UNTRACED:tr('Còn ô chiếm chưa vẽ','トレースされていない占有セルがある','Occupied cells nobody traced'),
 SCAN_ERROR_ABOVE_BAND:tr('Sai số kiểm vượt giới hạn: basis giả định','検証誤差が上限超え：仮定','Check error above the limit: assumed basis'),
 CAPTURE_COVERAGE_OPERATOR_DECLARED:tr('Vùng phủ do người khai','観測範囲は人が申告','Coverage declared by a person'),
 SURVEY_ANSWER_UNMATCHED:tr('Câu trả lời của phiếu đo không khớp lối mở nào','測定票の回答に合う開口がない','A survey answer matches no opening'),
 SURVEY_ANSWER_WIDER_THAN_TRACE:tr('Số đo rộng hơn nét vẽ','実測がトレースより広い','The measurement is wider than the trace'),
 CAPTURE_LICENCE_NONCOMMERCIAL:tr('Giấy phép phi thương mại','非商用ライセンス','Non-commercial licence'),
 CAPTURE_LICENCE_UNKNOWN:tr('Giấy phép không rõ','ライセンス不明','Licence unknown'),
} as Record<string,string>)[c]??c;
const n=(v:number)=>String(v);
const pct=(v:number)=>`${(v*100).toFixed(2)} %`;
const at=(p:number[])=>`(${p[0]!.toFixed(2)}, ${p[1]!.toFixed(2)})`;
const table=(label:string,head:string[],rows:string)=>`<div class="table-scroll" role="region" tabindex="0" aria-label="${esc(label)}"><table><thead><tr>${head.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
const lineRow=(l:FitLine)=>`<tr data-role="${l.role}"><th scope="row"><code>${esc(l.distanceId)}</code> ${esc(l.label)}</th><td>${n(l.measuredM)} m</td><td>${n(l.scaledM)} m</td><td>${n(l.errorM)} m</td><td>${pct(l.relative)}</td></tr>`;

export function captureReportHtml(r:CaptureReport):string{
 const id=r.identity,head=[tr('Khoảng cách','距離','Distance'),tr('Đo tay','実測','Measured'),tr('Từ bản quét','スキャンから','From the scan'),tr('Sai số','誤差','Error'),'%'];
 const basis=r.check?.basis==='derived'?tr('suy ra (derived)','導出 (derived)','derived'):tr('giả định (assumed)','仮定 (assumed)','assumed');
 return `<article class="venue-capture-report" data-testid="venue-capture-report" lang="${tr('vi','ja','en')}">
<h2>${tr('Báo cáo nhận bản quét','スキャン受入レポート','Capture intake report')}</h2>
${r.synthetic?`<p><span class="pill" data-testid="vc-generated">${generatedLabel()}</span>${r.generator?` <code>${esc(r.generator)}</code>`:''}</p>`:''}
<section data-testid="vc-identity"><h3>${tr('Nguồn','出典','Sources')}</h3><dl class="vr-ident">
<div><dt>${tr('Bản quét','スキャン','Capture')}</dt><dd><code>${esc(id.manifest.id)}</code> <code>${esc(id.manifest.digest.slice(0,12))}</code> · ${esc(r.claims.form)} · ${esc(r.claims.capture.device)} · ${esc(r.claims.capture.date)}</dd></div>
<div><dt>${tr('Phiếu đo','測定票','Survey set')}</dt><dd><code>${esc(id.survey.id)}</code> rev ${id.survey.revision} <code>${esc(id.survey.digest.slice(0,12))}</code></dd></div>
${id.marks?`<div><dt>${tr('Phiếu đánh dấu','マーク','Marks')}</dt><dd><code>${esc(id.marks.id)}</code> <code>${esc(id.marks.digest.slice(0,12))}</code></dd></div>`:''}
<div><dt>${tr('Bản thiết kế','設計','Design')}</dt><dd><code>${esc(id.basedOn.id)}</code> rev ${id.basedOn.revision} <code>${esc(id.basedOn.digest.slice(0,12))}</code></dd></div>
${id.revision?`<div><dt>${tr('Bản quan sát','観測版','Observed revision')}</dt><dd><code>${esc(id.revision.id)}</code> rev ${id.revision.revision} <code>${esc(id.revision.digest.slice(0,12))}</code></dd></div>`:''}
<div><dt>${tr('Công cụ','ツール','Tool')}</dt><dd><code>${esc(id.tool.name)}@${esc(id.tool.version)}</code></dd></div></dl></section>
<section data-testid="vc-scale"><h3>${tr('Tỉ lệ','縮尺','Scale')}</h3>${r.scale?`<p>${tr('Hệ số','係数','Factor')} <b>${n(r.scale.factor)}</b> ${tr('m mỗi đơn vị bản quét','m／スキャン単位','m per scan unit')}</p>${table(tr('Khoảng cách hiệu chỉnh','較正距離','Calibration distances'),head,r.scale.calibration.map(lineRow).join(''))}`:`<p>${tr('Chưa có tỉ lệ: xem các vấn đề.','縮尺なし：問題を参照。','No scale: see the issues.')}</p>`}</section>
<section data-testid="vc-check"><h3>${tr('Kiểm độc lập','独立検証','Independent check')}</h3>${r.check?`${table(tr('Khoảng cách kiểm','検証距離','Check distances'),head,r.check.lines.map(lineRow).join(''))}
<p>${tr('Dải sai số','誤差帯','Error band')} ${n(r.check.errorBandM)} m (${tr('sai số kiểm lớn nhất','最大検証誤差','largest check error')} ${n(r.check.maxCheckErrorM)} m, ${tr('dụng cụ','測定器','instrument')} ${n(r.check.instrumentM)} m); ${tr('ngưỡng','上限','limit')} ${n(r.check.limitM)} m → basis ${basis}.</p>`:`<p>${tr('Chưa kiểm được.','検証できません。','Not checked.')}</p>`}</section>
<section data-testid="vc-coverage"><h3>${tr('Vùng đã quan sát','観測範囲','Observed area')}</h3>${r.coverage?`<p>${n(r.coverage.observedPct)} % ${tr('đường bao','外形','of the outline')} · ${r.coverage.declaredBy==='operator'?tr('do người khai','人が申告','declared by a person'):tr('từ lát cắt','スライスから','from the slice')}${r.coverage.sliceBandM?` · ${tr('dải cắt','切断帯','slice band')} ${r.coverage.sliceBandM.map(n).join('–')} m`:''}${r.coverage.cellM?` · ${tr('ô','セル','cell')} ${n(r.coverage.cellM)} m`:''}</p>`:'<p>—</p>'}</section>
<section data-testid="vc-differences"><h3>${tr('Khác với bản thiết kế','設計との差','Differences from the design')}</h3>${r.differences?.length?table(tr('Khác biệt','差異','Differences'),[tr('Loại','種類','Kind'),tr('Thiết kế','設計','Design'),tr('Quan sát','観測','Observed'),tr('Giá trị','値','Value'),tr('Vị trí','位置','At')],r.differences.map(d=>`<tr><th scope="row">${diffLabel(d.kind)}</th><td>${d.designId?`<code>${esc(d.designId)}</code>`:'—'}</td><td>${d.observedId?`<code>${esc(d.observedId)}</code>`:'—'}</td><td>${d.valueM===null?'—':`${n(d.valueM)} m`}</td><td>${at(d.at)}</td></tr>`).join('')):`<p>${tr('Không có khác biệt vượt dải sai số.','誤差帯を超える差はありません。','No difference beyond the error band.')}</p>`}</section>
<section data-testid="vc-survey"><h3>${tr('Danh sách khảo sát','調査リスト','Survey list')}</h3>${r.survey?.lines.length?`<ul class="vr-list">${r.survey.lines.map(l=>`<li data-state="${l.state}"><b>${surveyStateLabel(l.state)}</b> · ${esc(l.measure)} ${at(l.at)}${l.distanceId?` · <code>${esc(l.distanceId)}</code>`:''}${l.basis?` · ${esc(l.basis)}`:''}</li>`).join('')}</ul>`:`<p>${tr('Không có mục khảo sát.','調査項目はありません。','No survey item.')}</p>`}</section>
<section data-testid="vc-issues"><h3>${tr('Vấn đề','問題','Issues')}</h3>${r.issues.length?`<ul class="venue-issues">${r.issues.map(i=>`<li data-severity="${esc(i.severity)}"><code>${esc(i.code)}</code> ${captureIssueLabel(i.code)===i.code?'':esc(captureIssueLabel(i.code))}${i.subject?` <code>${esc(i.subject)}</code>`:''}: ${esc(i.detail)}</li>`).join('')}</ul>`:`<p>${tr('Không có.','なし。','None.')}</p>`}</section>
<section data-testid="vc-limits"><h3>${tr('Giới hạn','制約','Limits')}</h3><ul class="vr-list">${r.limits.map(c=>`<li><code>${esc(c)}</code> ${limitLabel(c)}</li>`).join('')}</ul>
<p>${tr('Không kiểm lại','再検証しないもの','Not rechecked')}: ${r.notRechecked.map(x=>`<code>${esc(x)}</code>`).join(', ')}. ${tr('Báo cáo không được chấp nhận ở đây; người duyệt ký riêng.','このレポートはここでは受入されません。承認者が別途署名します。','This report is not accepted here; a reviewer signs separately.')}</p></section>
</article>`;
}
