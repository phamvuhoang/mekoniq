// R6 Venue page (#venue): build a venue by hand, trace it over a scaled image or open a model JSON (the IFC tool's output); check it on the runtime, save revisions;
// pick the robot of the Assembly page and get the runtime's readiness report (Q1-Q4); print or export it. The shipped sample report opens with no runtime.
// One SVG editor serves both hand-built and traced venues: `frame` maps editor pixels to venue metres. Every conclusion shown comes from the runtime's report.
import type {BundleReceipt,EngineeringProject} from '../shared/engineering';
import type {TwinRuntime} from '../scenarios/controls';
import {tr} from '../i18n';
import {esc} from './icons';
import {canonicalJson,sha256Hex} from '../twin/hash';
import {JSON_LIMIT,PNG_LIMIT,addCoverageRect,addScanDoor,checkMarksDoc,classifyCaptureFile,marksReady,marksStale,stampMarks,venueSealed,pxToScan,scanBorn,scanToPx,sealMarks,unknownPath,type MarkSession,type SliceDoc,type SurveyDoc} from '../venue/capture';
import {captureIssueLabel,captureReportHtml,generatedLabel,isCaptureReport,type CaptureReport} from '../venue/capture-view';
import {addDoor,addObstacle,addStation,addWall,attachVenue,blankVenue,checkScale,nextRevision,removeElement,setOpening,traceScale,tracedVenue,type Basis,type P,type StationKind,type TraceScale,type Venue} from '../venue/model';
import {evidenceLadder,type VenueInputs} from '../reports/ladder';
import {ladderStripHtml} from '../reports/ladder-view';
import {isReadinessReport,readinessReportDocument,readinessReportHtml,type ReadinessReport} from '../venue/report-view';

type Tool='wall'|'obstacle'|'door'|'station'|'scale'|'check'|'outline'|'coverage';
interface Frame{toVenue:(p:P)=>P;toPx:(p:P)=>P;widthPx:number;heightPx:number}
interface Trace{url:string;sha256:string;bytes:number;widthPx:number;heightPx:number;mime:string;scale:TraceScale|null;check:ReturnType<typeof checkScale>|null}
type Active={kind:'pair'|'anchor';id:string}|null;
const digestOk=(d:{digest?:unknown})=>{const {digest,...rest}=d;return typeof digest==='string'&&sha256Hex(new TextEncoder().encode(canonicalJson(rest)))===digest;};
const roleText=(r:string)=>r==='calibration'?tr('Hiệu chỉnh','較正','Calibration'):tr('Kiểm','検証','Check');
const fin=(v:number|undefined)=>v!==undefined&&Number.isFinite(v)?String(v):'';
type Admission={digest:string;ok:boolean;issues:{code:string;severity:string;elementId:string|null;detail:string}[];world:unknown};
const STORE='mekoniq.venue.v1',PX_PER_M=50;
const num=(v:string)=>{const n=Number(v);return Number.isFinite(n)?n:NaN;};
const sel=(id:string,value:string,opts:[string,string][],label:string)=>`<label>${label}<select id="${id}">${opts.map(([v,l])=>`<option value="${v}" ${v===value?'selected':''}>${l}</option>`).join('')}</select></label>`;

export class VenueWorkspace {
  private draft:Venue|null=null;
  private history:Venue[]=[];
  private tool:Tool='wall';
  private clicks:P[]=[];
  private trace:Trace|null=null;
  private admission:Admission|null=null;
  /** S-SCAN marking session on a preview slice (in memory only, plan 04 Task 18). */
  private capture:{session:MarkSession;url:string;active:Active}|null=null;
  /** S-SCAN (Task 19): the final slice drawn under an observed draft, the capture report, and the dashed design behind an as_observed draft. */
  private backdrop:{slice:SliceDoc;url:string}|null=null;
  private captureReport:CaptureReport|null=null;
  private showDesign=false;
  /** S-LADDER (P11): the readiness report, the runtime's admission and the draft drawn on this page. */
  ladderInputs():VenueInputs{return {report:this.report,admission:this.admission?{digest:this.admission.digest,ok:this.admission.ok}:null,drawnDigest:this.draft&&this.drawn===this.draft.digest?this.drawn:null};}
  /** The digest this page last drew; a draft restored from localStorage is not drawn until the Venue page renders it. */
  private drawn:string|null=null;
  private report:ReadinessReport|null=null;
  private reportFrom:'runtime'|'sample'|'file'|null=null;
  private receipt:BundleReceipt|null=null;
  private message='';
  private busy=false;
  private v={w:'8',h:'6',clear:'0.9',basis:'measured' as Basis,station:'table' as StationKind,yaw:'0',scaleM:'',checkM:'',kind:'as_designed' as Venue['kind'],single:'',double:'',repeatSingle:'',repeatDouble:'',x0:'',y0:'',x1:'',y1:''};
  constructor(private readonly rerender:()=>void,private readonly rt:TwinRuntime,private readonly robot:()=>EngineeringProject,private readonly download:(name:string,data:string|Blob)=>void,private readonly capabilities:()=>string[]|null) {
    try{const s=JSON.parse(localStorage.getItem(STORE)??'null') as {draft:Venue|null;history:Venue[]}|null;if(s){this.draft=s.draft;this.history=s.history??[];}}catch{/* a damaged store starts empty */}
  }
  private persist(){try{localStorage.setItem(STORE,JSON.stringify({draft:this.draft,history:this.history}));}catch{/* quota: the draft stays in memory */}}
  private set(next:Venue|null,msg=''){this.draft=next;this.admission=null;this.clicks=[];this.message=msg;this.persist();this.rerender();}
  private frame():Frame|null{
    const d=this.draft;
    if(this.trace?.scale&&d&&d.sources[0]?.kind==='image_trace'&&d.frame.fromSource){
      const f=d.frame.fromSource,k=f[0]!,x0=-f[3]!/k,y1=f[7]!/k;
      return {toVenue:p=>[(p[0]-x0)*k,(y1-p[1])*k],toPx:p=>[p[0]/k+x0,y1-p[1]/k],widthPx:this.trace.widthPx,heightPx:this.trace.heightPx};
    }
    if(this.trace)return {toVenue:p=>p,toPx:p=>p,widthPx:this.trace.widthPx,heightPx:this.trace.heightPx};
    if(!d)return null;
    const o=d.levels[0]!.outline,W=Math.max(...o.map(p=>p[0]!)),H=Math.max(...o.map(p=>p[1]!));
    return {toVenue:p=>[Math.round(p[0]/PX_PER_M*100)/100,Math.round((H*PX_PER_M-p[1])/PX_PER_M*100)/100],toPx:p=>[p[0]*PX_PER_M,(H-p[1])*PX_PER_M],widthPx:W*PX_PER_M,heightPx:H*PX_PER_M};
  }
  private saved():boolean{return !!this.draft&&this.history.some(h=>h.digest===this.draft!.digest);}
  html():string{
    const d=this.draft,can=this.capabilities()?.includes('venue_readiness_v1')??false,L=d?.levels[0];
    return `<div class="venue-page" data-testid="venue-page">
<section class="panel venue-source" aria-labelledby="venue-source-h"><h2 id="venue-source-h">${tr('1. Mô hình mặt bằng','1. 会場モデル','1. Venue model')}</h2>
<div class="venue-toolbar">
<span class="venue-new"><label>${tr('Rộng (m)','幅 (m)','Width (m)')}<input id="venue-w" type="number" min="1" max="200" step="0.1" value="${esc(this.v.w)}"></label><label>${tr('Sâu (m)','奥行 (m)','Depth (m)')}<input id="venue-h" type="number" min="1" max="200" step="0.1" value="${esc(this.v.h)}"></label>
<button class="button" data-action="venue-new">${tr('Dựng tay','手作業で作成','Build by hand')}</button></span>
<label class="button quiet venue-file">${tr('Vẽ trên ảnh…','画像からトレース…','Trace over an image…')}<input id="venue-image" type="file" accept="image/png,image/jpeg"></label>
<label class="button quiet venue-file">${tr('Mở JSON mô hình…','モデルJSONを開く…','Open a model JSON…')}<input id="venue-import" type="file" accept="application/json,.json"></label>
<label class="button quiet venue-file">${tr('Mở kết quả quét…','スキャン結果を開く…','Open capture files…')}<input id="venue-capture-open" type="file" multiple accept=".json,.png,application/json,image/png"></label>
<button class="button quiet" data-action="venue-sample-model">${tr('Mô hình mẫu','サンプルモデル','Sample model')}</button>
<button class="button quiet" data-action="venue-sample-report">${tr('Báo cáo mẫu','サンプルレポート','Sample report')}</button>
<button class="button quiet" data-action="venue-sample-capture">${tr('Mẫu bản quét (dữ liệu sinh)','スキャンのサンプル（生成データ）','Capture sample (generated data)')}</button>
</div>
${this.message?`<p class="venue-message" role="status" data-testid="venue-message">${esc(this.message)}</p>`:''}
${d||this.trace?this.editor():`<p class="venue-empty">${tr('Chưa có mô hình. Dựng tay, vẽ trên ảnh có tỉ lệ, mở JSON từ công cụ nhập IFC, hoặc mở mẫu.','モデルがありません。手作業で作成、縮尺付き画像からトレース、IFC取込ツールのJSONを開く、またはサンプルを開いてください。','No model yet. Build one by hand, trace a scaled image, open the IFC tool\'s JSON, or open the sample.')}</p>`}
</section>
${this.capture?this.marking():''}
${d&&L?`<section class="panel venue-elements" aria-labelledby="venue-el-h"><h2 id="venue-el-h">${tr('Phần tử','要素','Elements')}</h2>${this.elements()}</section>
<section class="panel venue-check" aria-labelledby="venue-check-h"><h2 id="venue-check-h">${tr('2. Kiểm tra và lưu revision','2. 検査と版の保存','2. Check and save a revision')}</h2>
<p><code>${esc(d.id)}</code> · rev ${this.saved()?d.revision:`${d.revision} (${tr('bản nháp','下書き','draft')})`} · ${esc(d.kind)} · <code data-testid="venue-digest">${esc(d.digest.slice(0,12))}</code> · ${tr('nguồn','出典','source')} ${esc(d.sources.map(s=>s.kind).join(', '))}</p>
<div class="venue-toolbar">
<button class="button" data-action="venue-admit" ${can&&!this.busy?'':'disabled'}>${tr('Kiểm tra trên runtime','ランタイムで検査','Check on the runtime')}</button>
${sel('venue-kind',this.v.kind,[['as_designed',tr('Theo thiết kế','設計どおり','As designed')],['as_observed',tr('Theo hiện trạng','現況','As observed')]],tr('Loại revision','版の種類','Revision kind'))}
<button class="button" data-action="venue-save" ${this.busy?'disabled':''}>${tr('Lưu revision','版を保存','Save revision')}</button>
<button class="button quiet" data-action="venue-export-model">${tr('Xuất JSON mô hình','モデルJSONを書き出す','Export model JSON')}</button></div>
${can?'':`<p class="venue-hint">${tr('Kết nối runtime có venue_readiness_v1 để kiểm tra và đánh giá.','検査と評価には venue_readiness_v1 を持つランタイムに接続してください。','Connect a runtime with venue_readiness_v1 to check and assess.')}</p>`}
${this.admission?`<div data-testid="venue-admission" data-ok="${this.admission.ok}"><p><b>${this.admission.ok?tr('Runtime nhận mô hình.','ランタイムがモデルを受理しました。','The runtime admits the model.'):tr('Runtime từ chối mô hình:','ランタイムがモデルを拒否しました：','The runtime refuses the model:')}</b></p>
${this.admission.issues.length?`<ul class="venue-issues">${this.admission.issues.map(i=>`<li data-severity="${esc(i.severity)}"><code>${esc(i.code)}</code>${i.elementId?` <code>${esc(i.elementId)}</code>`:''}: ${esc(i.detail)}</li>`).join('')}</ul>`:''}</div>`:''}
${this.history.length?`<p class="venue-history">${tr('Đã lưu','保存済み','Saved')}: ${this.history.filter(h=>h.id===d.id).map(h=>`rev ${h.revision} ${esc(h.kind)} <code>${esc(h.digest.slice(0,8))}</code>`).join(' · ')}</p>`:''}
</section>
<section class="panel venue-assess" aria-labelledby="venue-assess-h"><h2 id="venue-assess-h">${tr('3. Robot và đánh giá','3. ロボットと評価','3. Robot and assessment')}</h2>
<p>${tr('Robot: thiết kế hiện tại của trang Lắp ráp','ロボット：組立ページの現在の設計','Robot: the current design of the Assembly page')} (<code>${esc(this.robot().runtimeProject.entities.filter(e=>e.kind==='amr').map(e=>e.id).join(', ')||'—')}</code>)</p>
<fieldset class="venue-fleet"><legend>${tr('So 1 và 2 robot (tùy chọn): id run IR-VEN01 và IR-VEN02 của phiên này','1台と2台の比較（任意）：このセッションの IR-VEN01 と IR-VEN02 のラン ID','One against two robots (optional): this session\'s IR-VEN01 and IR-VEN02 run ids')}</legend>
${(['single','double','repeatSingle','repeatDouble'] as const).map(k=>`<label>${({single:tr('1 robot','1台','1 robot'),double:tr('2 robot','2台','2 robots'),repeatSingle:tr('1 robot, lặp lại','1台・再実行','1 robot, repeat'),repeatDouble:tr('2 robot, lặp lại','2台・再実行','2 robots, repeat')})[k]}<input id="venue-run-${k}" value="${esc(this.v[k])}" autocomplete="off" spellcheck="false"></label>`).join('')}</fieldset>
<button class="button" data-action="venue-assess" ${can&&this.saved()&&!this.busy?'':'disabled'}>${tr('Đánh giá với robot này','このロボットで評価','Assess with this robot')}</button>
${this.saved()?'':`<p class="venue-hint">${tr('Lưu revision trước khi đánh giá: báo cáo luôn gắn với một revision.','評価の前に版を保存してください。レポートは常に1つの版に結びつきます。','Save a revision before assessing: a report always belongs to one revision.')}</p>`}
${this.receipt&&this.receipt.state!=='compiled'?`<p class="venue-issues">${tr('Biên dịch bị chặn','コンパイル不可','Compile blocked')}: ${this.receipt.problems.map(p=>`<code>${esc(p.code)}</code>`).join(', ')}</p>`:''}
</section>`:''}
${this.report?`<section class="panel venue-report-panel" aria-label="${tr('Báo cáo','レポート','Report')}"><div class="venue-toolbar venue-report-actions">
<span class="pill" data-testid="venue-report-source">${this.reportFrom==='sample'?tr('Báo cáo mẫu (offline)','サンプル（オフライン）','Sample report (offline)'):this.reportFrom==='file'?tr('Mở từ file','ファイルから','Opened from a file'):tr('Từ runtime','ランタイムから','From the runtime')}</span>
<button class="button" data-action="venue-print">${tr('In','印刷','Print')}</button><button class="button quiet" data-action="venue-export-json">${tr('Xuất JSON','JSONを書き出す','Export JSON')}</button><button class="button quiet" data-action="venue-export-html">${tr('Xuất HTML','HTMLを書き出す','Export HTML')}</button></div>
${ladderStripHtml(evidenceLadder('venue',this.ladderInputs()),{testid:'venue-ladder'})}${readinessReportHtml(this.report)}</section>`:''}
${this.captureReport?`<section class="panel venue-capture-report-panel" aria-label="${tr('Báo cáo nhận bản quét','スキャン受入レポート','Capture intake report')}">${captureReportHtml(this.captureReport)}</section>`:''}
</div>`;
  }
  private editor():string{
    const f=this.frame(),d=this.draft,L=d?.levels[0];if(d)this.drawn=d.digest;
    if(!f)return '';
    const poly=(pts:readonly (readonly number[])[])=>pts.map(p=>f.toPx([p[0]!,p[1]!]).map(v=>v.toFixed(1)).join(',')).join(' ');
    const c=(p:readonly number[],r:number,cls:string,title:string)=>{const [x,y]=f.toPx([p[0]!,p[1]!]);return `<circle class="${cls}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"><title>${esc(title)}</title></circle>`;};
    const marks=this.report&&this.reportFrom==='runtime'?this.report.restrictions.map(x=>c(x.at,9,'vz-restriction',`${x.widthM.toFixed(2)} m`)).join(''):'';
    const scan=scanBorn(d),opCoverage=d?.coverage?.declaredBy==='operator';
    const tools:[Tool,string][]=[['wall',tr('Tường','壁','Wall')],['obstacle',tr('Bàn/vật cản','テーブル・障害物','Table/obstacle')],['door',tr('Cửa','扉','Door')],['station',tr('Trạm','ステーション','Station')],...(opCoverage?[['coverage',tr('Vùng đã quan sát','観測範囲','Observed area')]] as [Tool,string][]:[]),...(this.trace?[['scale',tr('Tỉ lệ','縮尺','Scale')],['check',tr('Kích thước kiểm','検証寸法','Check dimension')],['outline',tr('Khung mặt bằng','外形','Outline')]] as [Tool,string][]:[])];
    const hint=({wall:tr('Bấm hai góc đối của tường.','壁の対角2点をクリック。','Click two opposite corners of the wall.'),obstacle:tr('Bấm hai góc đối của bàn hoặc vật cản.','テーブルや障害物の対角2点をクリック。','Click two opposite corners of the table or obstacle.'),door:tr('Bấm hai đầu của cửa (đoạn trên tường).','扉の両端（壁上の線分）をクリック。','Click both ends of the door (a segment on the wall).'),station:tr('Bấm vị trí trạm, rồi chỗ robot đứng phục vụ.','ステーション位置、次にロボットの受け渡し位置をクリック。','Click the station, then where the robot stands to serve it.'),scale:tr('Bấm hai điểm có khoảng cách thật đã biết.','実寸が分かる2点をクリック。','Click two points whose real distance you know.'),check:tr('Bấm hai điểm của một kích thước đo độc lập.','独立に測った寸法の2点をクリック。','Click the two ends of an independently measured dimension.'),outline:tr('Bấm hai góc đối của khung mặt bằng.','外形の対角2点をクリック。','Click two opposite corners of the outline.'),coverage:tr('Bấm hai góc đối của vùng đã quan sát.','観測範囲の対角2点をクリック。','Click two opposite corners of the observed area.')} as Record<Tool,string>)[this.tool];
    const sc=this.trace?.scale,ck=this.trace?.check;
    return `<div class="venue-editor">
<div class="venue-tools" role="radiogroup" aria-label="${tr('Công cụ vẽ','描画ツール','Drawing tool')}">${tools.map(([t,l])=>`<button class="button ${this.tool===t?'':'quiet'}" role="radio" aria-checked="${this.tool===t}" data-action="venue-tool" data-value="${t}">${l}</button>`).join('')}</div>
<div class="venue-params">
${this.tool==='door'&&scan?`<p class="venue-hint" data-testid="venue-scan-door">${tr('Bề rộng và basis lấy từ bản quét','幅と根拠はスキャンから取ります','Width and basis come from the scan')}</p>`:''}
${this.tool==='door'&&!scan?`<label>${tr('Thông thủy (m)','有効幅 (m)','Clear width (m)')}<input id="venue-clear" type="number" min="0.3" max="5" step="0.01" value="${esc(this.v.clear)}"></label>${sel('venue-basis',this.v.basis,[['measured',tr('đo','実測','measured')],['nominal',tr('danh nghĩa','公称','nominal')],['assumed',tr('giả định','仮定','assumed')],['derived',tr('suy ra','導出','derived')]],tr('Cơ sở','根拠','Basis'))}`:''}
${this.tool==='station'?`${sel('venue-station',this.v.station,[['kitchen',tr('bếp','厨房','kitchen')],['table',tr('bàn','テーブル','table')],['parking',tr('đỗ','駐機','parking')],['coffee_pickup',tr('quầy cà phê','コーヒー受取','coffee pickup')],['charging',tr('sạc','充電','charging')]],tr('Loại','種類','Kind'))}<label>${tr('Hướng (độ)','向き (度)','Heading (°)')}<input id="venue-yaw" type="number" step="1" value="${esc(this.v.yaw)}"></label>`:''}
${this.tool==='scale'?`<label>${tr('Khoảng cách thật (m)','実距離 (m)','Real distance (m)')}<input id="venue-scale-m" type="number" min="0.1" step="0.01" value="${esc(this.v.scaleM)}"></label>`:''}
${this.tool==='check'?`<label>${tr('Kích thước đo (m)','測定寸法 (m)','Measured dimension (m)')}<input id="venue-check-m" type="number" min="0.1" step="0.01" value="${esc(this.v.checkM)}"></label>`:''}
<p class="venue-hint">${hint}${this.clicks.length?` · ${this.clicks.length} ${tr('điểm đã chọn','点選択済み','point(s) picked')}`:''}</p>
${sc?`<p data-testid="venue-scale">${tr('Tỉ lệ','縮尺','Scale')}: ${(sc.mPerPx*1000).toFixed(3)} mm/px</p>`:''}
${ck?`<p data-testid="venue-check" data-ok="${ck.ok}">${ck.ok?tr('Kích thước kiểm khớp','検証寸法は一致','Check dimension agrees'):`<code>${ck.code}</code> ${tr('kích thước kiểm lệch','検証寸法の不一致','check dimension off')}`}: ${ck.measuredM} m ${tr('trên ảnh','画像上','on the image')} / ${ck.realM} m ${tr('đo thật','実測','measured')} (${tr('sai','差','off by')} ${ck.errorM} m, ${tr('cho phép','許容','tolerance')} ${ck.toleranceM} m)</p>`:''}
</div>
${this.tool==='wall'||this.tool==='obstacle'||this.tool==='door'||this.tool==='station'||this.tool==='coverage'?`<form class="venue-numeric" data-testid="venue-numeric" aria-label="${tr('Nhập bằng số (m)','数値入力 (m)','Enter in metres')}">${(['x0','y0','x1','y1'] as const).map(k=>`<label>${k}<input id="venue-n-${k}" type="number" step="0.01" value="${esc(this.v[k])}"></label>`).join('')}<button type="button" class="button quiet" data-action="venue-add-numeric">${tr('Thêm','追加','Add')}</button></form>`:''}
<svg id="venue-svg" class="venue-svg" viewBox="0 0 ${f.widthPx.toFixed(0)} ${f.heightPx.toFixed(0)}" role="img" aria-label="${tr('Mặt bằng','平面図','Floor plan')}">
${this.trace?`<image href="${esc(this.trace.url)}" x="0" y="0" width="${this.trace.widthPx}" height="${this.trace.heightPx}" opacity="0.6"/>`:''}
${L?`<polygon class="vz-outline" points="${poly(L.outline)}"/>${this.layersUnder(f)}${L.spaces.map(s=>`<polygon class="vz-space" points="${poly(s.polygon)}"><title>${esc(s.name)}</title></polygon>`).join('')}
${L.walls.map(w=>`<polygon class="vz-wall" points="${poly(w.polygon)}"><title>${esc(w.id)}</title></polygon>`).join('')}
${L.obstacles.map(o=>`<polygon class="vz-obstacle" points="${poly(o.polygon)}"><title>${esc(o.id)}</title></polygon>`).join('')}
${L.openings.map(o=>`<polyline class="vz-door ${o.defaultState}" points="${poly(o.segment)}"><title>${esc(o.id)} ${o.clearWidthM.value} m ${esc(o.clearWidthM.basis)}</title></polyline>`).join('')}
${L.stations.map(s=>c(s.position,6,`vz-station ${s.kind}`,s.id)+(s.handoff?c(s.handoff.position,4,'vz-handoff',`${s.id} handoff`):'')).join('')}`:''}
${this.designLayer(f)}${marks}${this.clicks.map(p=>{const [x,y]=this.trace&&!this.trace.scale?p:f.toPx(p);return `<circle class="vz-click" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5"/>`;}).join('')}
</svg>${d?.coverage?this.legend():''}${d?.capture?this.facts():''}
${d?.issues.length?`<ul class="venue-issues" data-testid="venue-model-issues">${d.issues.map(i=>`<li data-severity="${esc(i.severity)}"><code>${esc(i.code)}</code> ${i.severity==='blocking'?tr('chặn','ブロック','blocking'):tr('cảnh báo','警告','warning')}${captureIssueLabel(i.code)===i.code?'':` · ${captureIssueLabel(i.code)}`}: ${esc(i.detail)}</li>`).join('')}</ul>`:''}
${this.designOf()?`<label class="venue-check-design"><input id="venue-show-design" type="checkbox" ${this.showDesign?'checked':''}> ${tr('So với bản thiết kế (nét đứt)','設計と比較（破線）','Compare with the design (dashed)')}</label>`:''}
</div>`;
  }
  /** Draw order (Task 19): outline, the unknown layer, the final slice, then the existing layers. */
  private layersUnder(f:Frame):string{
    const d=this.draft!,L=d.levels[0]!,out:string[]=[];
    if(d.coverage)out.push(`<defs><pattern id="vz-unknown-hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="10" class="vz-hatch-line"/></pattern></defs><path class="vz-unknown" fill="url(#vz-unknown-hatch)" fill-rule="evenodd" d="${unknownPath(L.outline as P[],d.coverage,p=>f.toPx(p))}"><title>${tr('Chưa quan sát','未観測','Not observed')}</title></path>`);
    const b=this.backdrop;
    if(b&&b.slice.grid.unit==='m'&&d.capture&&!this.trace){const k=b.slice.grid.unitsPerPx,[ox,oy]=b.slice.grid.origin,[x,y]=f.toPx([ox,oy+b.slice.image.heightPx*k]),[x2,y2]=f.toPx([ox+b.slice.image.widthPx*k,oy]);
      out.push(`<image class="vz-slice" href="${esc(b.url)}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(x2-x).toFixed(1)}" height="${(y2-y).toFixed(1)}" preserveAspectRatio="none" style="image-rendering:pixelated"/>`);}
    return out.join('');
  }
  /** The as_designed revision an as_observed draft names in basedOn, when it is in this page's history. */
  private designOf():Venue|null{const b=this.draft?.kind==='as_observed'?this.draft.basedOn:null;return b?this.history.find(h=>h.id===b.id&&h.revision===b.revision&&h.digest===b.digest)??null:null;}
  private designLayer(f:Frame):string{
    const g=this.showDesign?this.designOf():null;if(!g)return '';const L=g.levels[0]!,poly=(pts:readonly (readonly number[])[])=>pts.map(p=>f.toPx([p[0]!,p[1]!]).map(v=>v.toFixed(1)).join(',')).join(' ');
    return [...L.walls,...L.obstacles].map(e=>`<polygon class="vz-design" points="${poly(e.polygon)}"><title>${esc(e.id)} (${tr('thiết kế','設計','design')})</title></polygon>`).join('');
  }
  private legend():string{
    const item=(cls:string,label:string)=>`<li><svg class="venue-swatch" viewBox="0 0 16 16" aria-hidden="true"><rect class="${cls}" x="0" y="0" width="16" height="16"/></svg>${label}</li>`;
    return `<ul class="venue-legend" data-testid="venue-legend">${item('sw-occupied',tr('Chiếm','占有','Occupied'))}${item('sw-free',tr('Trống đã quan sát','観測済みの空き','Observed free'))}${item('sw-unknown',tr('Chưa biết','未観測','Unknown'))}</ul>`;
  }
  private facts():string{
    const c=this.draft!.capture!,cov=this.draft!.coverage;
    return `<p class="venue-capture-facts" data-testid="venue-capture-facts">${tr('Ngày quét','スキャン日','Captured on')} ${esc(c.capturedOn)} · ${tr('dải sai số','誤差帯','error band')} ${c.errorBandM} m · basis ${esc(c.basis)}${c.sliceBandM?` · ${tr('dải cắt','切断帯','slice band')} ${c.sliceBandM.join('–')} m`:''}${cov?` · ${tr('vùng phủ','観測範囲','coverage')} ${cov.declaredBy==='operator'?tr('do người khai','人が申告','declared by a person'):tr('từ lát cắt','スライスから','from the slice')}`:''}${c.generator?` <span class="pill" data-testid="venue-capture-generated">${generatedLabel()}</span>`:''}</p>`;
  }
  /** WEB35: the marking block. No scale, no check error here (P20): the CLI computes them from the exported marks. */
  private marking():string{
    const c=this.capture!,s=c.session,sl=s.slice,W=sl.image.widthPx,H=sl.image.heightPx,missing=marksReady(s,this.draft),dist=s.survey?.distances??[],lock=this.captureLocked()?' disabled':'';
    const px=(p:P)=>scanToPx(sl,p).map(v=>v.toFixed(1));
    const ends=(p:P|null)=>p&&p.every(Number.isFinite)?p:null;
    const lines=dist.map(d=>{const q=s.pairs[d.id],a=ends(q?.a??null),b=ends(q?.b??null);if(!a&&!b)return '';
      const dot=(p:P)=>{const [x,y]=px(p);return `<circle class="vz-click" cx="${x}" cy="${y}" r="5"/>`;};
      if(!a||!b)return dot((a??b)!);const [x1,y1]=px(a),[x2,y2]=px(b);
      return `<line class="vz-mark" data-role="${d.role}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><title>${esc(d.id)} ${esc(d.label)} (${roleText(d.role)})</title></line>`;}).join('');
    const anchors=s.anchors.map(a=>{const p=ends(a.scan);if(!p)return '';const [x,y]=px(p);return `<circle class="vz-anchor" cx="${x}" cy="${y}" r="7"><title>${esc(a.id)}</title></circle>`;}).join('');
    const coord=(id:string,v:number|undefined,label:string)=>`<label>${label}<input id="${id}" type="number" step="any" value="${fin(v)}"${lock}></label>`;
    const active=(k:'pair'|'anchor',id:string)=>c.active?.kind===k&&c.active.id===id;
    return `<section class="panel venue-capture-marking" data-testid="venue-capture-marking" aria-labelledby="venue-capture-h"><h2 id="venue-capture-h">${tr('Đánh dấu khoảng cách trên lát cắt','スライス上で距離をマーク','Mark the distances on the slice')}</h2>
<p class="venue-hint">${tr('Tỉ lệ và sai số kiểm do CLI tính sau khi bạn xuất phiếu đánh dấu.','縮尺と検証誤差は、マークを書き出した後に CLI が計算します。','The CLI computes the scale and the check errors after you export the marks.')}</p>
<p><code>${esc(sl.manifest.id)}</code> · ${tr('lát cắt','スライス','slice')} <code>${esc(sl.digest.slice(0,12))}</code>${s.survey?` · ${tr('phiếu đo','測定票','survey set')} <code>${esc(s.survey.id)}</code> rev ${s.survey.revision}`:''}</p>
${c.active?`<p class="venue-hint" role="status">${c.active.kind==='pair'?tr(`Bấm hai đầu của ${c.active.id} trên ảnh.`,`画像上で ${c.active.id} の両端をクリック。`,`Click both ends of ${c.active.id} on the image.`):tr(`Bấm vị trí neo ${c.active.id} trên ảnh.`,`画像上でアンカー ${c.active.id} をクリック。`,`Click anchor ${c.active.id} on the image.`)}</p>`:''}
${lock?`<p class="venue-hint" role="status" data-testid="venue-capture-locked">${tr('Các điểm cũ đang bị khóa: mở lại phiếu đo và bản thiết kế đã dùng khi đánh dấu, hoặc bỏ các điểm cũ.','古い点はロックされています。マークに使った測定票と設計を開き直すか、古い点を消してください。','The old points are locked: reopen the survey set and design they were marked on, or clear them.')}</p>`:''}
<svg id="venue-capture-svg" class="venue-svg venue-capture-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${tr('Lát cắt xem trước','プレビュースライス','Preview slice')}">
<defs><pattern id="vz-capture-hatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="12" class="vz-hatch-line"/></pattern></defs>
<rect class="vz-hatch" x="0" y="0" width="${W}" height="${H}" fill="url(#vz-capture-hatch)"/>
<image href="${esc(c.url)}" x="0" y="0" width="${W}" height="${H}" style="image-rendering:pixelated"/>${lines}${anchors}</svg>
<div class="table-scroll"><table data-testid="venue-capture-pairs"><thead><tr><th scope="col">Id</th><th scope="col">${tr('Nhãn','ラベル','Label')}</th><th scope="col">${tr('Vai','役割','Role')}</th><th scope="col">${tr('Số đo (m)','実測 (m)','Measured (m)')}</th><th scope="col">${tr('Trạng thái','状態','State')}</th><th scope="col">${tr('Đầu A, đầu B (bản quét)','端点A・B（スキャン）','End A, end B (scan)')}</th></tr></thead><tbody>
${dist.map(d=>{const q=s.pairs[d.id],ok=!!(ends(q?.a??null)&&ends(q?.b??null));return `<tr data-role="${d.role}"><th scope="row"><code>${esc(d.id)}</code></th><td>${esc(d.label)}</td><td>${roleText(d.role)}</td><td>${d.valueM}</td><td id="venue-capture-state-${esc(d.id)}">${ok?tr('Đã đánh dấu','マーク済み','Marked'):tr('Chưa','未','Not yet')}</td>
<td><span class="venue-coords"><button class="button ${active('pair',d.id)?'':'quiet'}" data-action="venue-capture-mark" data-value="${esc(d.id)}" aria-pressed="${active('pair',d.id)}"${lock}>${tr('Đánh dấu','マーク','Mark')} ${esc(d.id)}</button>
${coord(`venue-capture-${d.id}-au`,q?.a?.[0],'A u')}${coord(`venue-capture-${d.id}-av`,q?.a?.[1],'A v')}${coord(`venue-capture-${d.id}-bu`,q?.b?.[0],'B u')}${coord(`venue-capture-${d.id}-bv`,q?.b?.[1],'B v')}</span></td></tr>`;}).join('')}
</tbody></table></div>
<h3>${tr('Điểm neo (bản quét → mặt bằng, m)','アンカー（スキャン → 会場、m）','Anchors (scan → venue, m)')}</h3>
<div class="table-scroll"><table data-testid="venue-capture-anchors"><thead><tr><th scope="col">Id</th><th scope="col">${tr('Bản quét','スキャン','Scan')}</th><th scope="col">${tr('Mặt bằng','会場','Venue')}</th><th scope="col"><span class="visually-hidden">${tr('Thao tác','操作','Actions')}</span></th></tr></thead><tbody>
${s.anchors.map((a,k)=>`<tr><th scope="row"><code>${esc(a.id)}</code></th><td><span class="venue-coords">${coord(`venue-capture-anchor-${k}-su`,a.scan?.[0],'u')}${coord(`venue-capture-anchor-${k}-sv`,a.scan?.[1],'v')}</span></td><td><span class="venue-coords">${coord(`venue-capture-anchor-${k}-vx`,a.venue?.[0],'x')}${coord(`venue-capture-anchor-${k}-vy`,a.venue?.[1],'y')}</span></td>
<td><button class="button ${active('anchor',a.id)?'':'quiet'}" data-action="venue-capture-anchor-pick" data-value="${k}" aria-pressed="${active('anchor',a.id)}"${lock}>${tr('Chọn trên ảnh','画像で選ぶ','Pick on image')} ${esc(a.id)}</button> <button class="button quiet" data-action="venue-capture-anchor-remove" data-value="${k}"${lock}>${tr('Xóa','削除','Remove')} ${esc(a.id)}</button></td></tr>`).join('')}
</tbody></table></div>
<div class="venue-toolbar"><button class="button quiet" data-action="venue-capture-anchor-add"${lock}>${tr('Thêm điểm neo','アンカーを追加','Add an anchor')}</button></div>
<div id="venue-capture-export"><div class="venue-toolbar"><button class="button" data-action="venue-capture-export-marks" ${missing.length?'disabled':''}>${tr('Xuất phiếu đánh dấu','マークを書き出す','Export the marks')}</button>${missing.some(m=>m.startsWith('MARKS_STALE:'))?` <button class="button quiet" data-action="venue-capture-reset">${tr('Bỏ các điểm cũ','古い点を消す','Clear the old points')}</button>`:''}</div>
${missing.length?`<ul class="venue-issues" data-testid="venue-capture-missing">${missing.map(m=>`<li><code>${esc(m)}</code>${m==='MARKS_STALE:survey'?` ${tr('Các điểm được đánh dấu trên phiếu đo khác: mở lại phiếu đó hoặc đánh dấu lại.','点は別の測定票でマークされました。その測定票を開き直すか、マークし直してください。','The points were marked on another survey set: reopen it or mark again.')}`:m==='MARKS_STALE:basedOn'?` ${tr('Các điểm được đánh dấu trên bản thiết kế khác: mở lại bản đó hoặc đánh dấu lại.','点は別の設計でマークされました。その設計を開き直すか、マークし直してください。','The points were marked on another design: reopen it or mark again.')}`:''}</li>`).join('')}</ul>`:''}</div>
</section>`;
  }
  private elements():string{
    const L=this.draft!.levels[0]!,row=(id:string,kind:string,detail:string)=>`<tr><th scope="row"><code>${esc(id)}</code></th><td>${kind}</td><td>${detail}</td><td><button class="button quiet" data-action="venue-remove" data-value="${esc(id)}" aria-label="${tr('Xóa','削除','Remove')} ${esc(id)}">${tr('Xóa','削除','Remove')}</button></td></tr>`;
    const size=(pts:readonly (readonly number[])[])=>{const xs=pts.map(p=>p[0]!),ys=pts.map(p=>p[1]!);return `${(Math.max(...xs)-Math.min(...xs)).toFixed(2)} × ${(Math.max(...ys)-Math.min(...ys)).toFixed(2)} m`;};
    return `<div class="table-scroll"><table data-testid="venue-elements"><thead><tr><th scope="col">Id</th><th scope="col">${tr('Loại','種類','Kind')}</th><th scope="col">${tr('Chi tiết','詳細','Detail')}</th><th scope="col"><span class="visually-hidden">${tr('Thao tác','操作','Actions')}</span></th></tr></thead><tbody>
${L.walls.map(w=>row(w.id,tr('tường','壁','wall'),size(w.polygon))).join('')}
${L.obstacles.map(o=>row(o.id,esc(o.kind),size(o.polygon))).join('')}
${L.openings.map(o=>row(o.id,tr('cửa','扉','door'),`<label>${tr('thông thủy','有効幅','clear')} <input id="venue-op-clear-${esc(o.id)}" type="number" min="0.3" max="5" step="0.01" value="${o.clearWidthM.value}"></label> ${sel(`venue-op-basis-${o.id}`,o.clearWidthM.basis,[['measured',tr('đo','実測','measured')],['nominal',tr('danh nghĩa','公称','nominal')],['assumed',tr('giả định','仮定','assumed')],['derived',tr('suy ra','導出','derived')]],tr('cơ sở','根拠','basis')).replace('<select ',scanBorn(this.draft)?'<select disabled ':'<select ')} ${sel(`venue-op-state-${o.id}`,o.defaultState,[['open',tr('mở','開','open')],['closed',tr('đóng','閉','closed')]],tr('trạng thái','状態','state'))}`)).join('')}
${L.stations.map(s=>row(s.id,esc(s.kind),s.handoff?`(${s.handoff.position[0]}, ${s.handoff.position[1]})`:tr('chưa có chỗ phục vụ','受け渡し位置なし','no handoff'))).join('')}
</tbody></table></div>`;
  }
  /** SVG clicks after each render (the page is re-rendered as a string). */
  mounted():void{
    const svg=document.getElementById('venue-svg') as unknown as SVGSVGElement|null;
    svg?.addEventListener('click',e=>{const m=svg.getScreenCTM();if(!m)return;const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());this.pick([pt.x,pt.y]);});
    this.mountCapture();
  }
  private mountCapture():void{
    const cs=document.getElementById('venue-capture-svg') as unknown as SVGSVGElement|null;
    cs?.addEventListener('click',e=>{const m=cs.getScreenCTM();if(!m)return;const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());this.pickCapture([pt.x,pt.y]);});
  }
  /** A typed coordinate redraws the marks, the states and the export block in place: the inputs stay (focus and the value being typed are kept). */
  private captureLocked():boolean{return !!this.capture&&marksStale(this.capture.session,this.draft).length>0;}
  private digestRefusal(name:string):Error{return new Error(`VENUE_DIGEST_MISMATCH ${name}: ${tr('nội dung không khớp digest, không mở bản thiết kế này','内容がダイジェストと一致しません。この設計は開きません','the content does not match its digest; this design is not opened')}`);}
  private refreshMarking():void{
    const now=document.querySelector('[data-testid="venue-capture-marking"]');if(!now||!this.capture)return this.rerender();
    const t=document.createElement('template');t.innerHTML=this.marking();const next=t.content.firstElementChild!;
    for(const sel of ['#venue-capture-svg','#venue-capture-export',...Object.keys(this.capture.session.pairs).map(id=>`#venue-capture-state-${CSS.escape(id)}`)]){const a=now.querySelector(sel),b=next.querySelector(sel);if(a&&b&&a.outerHTML!==b.outerHTML)a.replaceWith(b);}
    this.mountCapture();
  }
  private pickCapture(px:P):void{
    const c=this.capture;if(!c?.active)return;if(this.captureLocked()){c.active=null;return this.rerender();}const s=c.session,p=pxToScan(s.slice,px);stampMarks(s,this.draft);
    if(c.active.kind==='anchor'){const a=s.anchors.find(x=>x.id===c.active!.id);if(a)a.scan=p;c.active=null;return this.rerender();}
    const q=s.pairs[c.active.id]??{a:null,b:null};
    if(!q.a||q.b){s.pairs[c.active.id]={a:p,b:null};}else{s.pairs[c.active.id]={a:q.a,b:p};c.active=null;}
    this.rerender();
  }
  private pick(px:P):void{
    const f=this.frame();if(!f)return;
    const raw=this.tool==='scale'||this.tool==='check'||this.tool==='outline';
    this.clicks.push(raw?px:f.toVenue(px));
    if(this.clicks.length<2){this.rerender();return;}
    const [a,b]=this.clicks as [P,P];this.clicks=[];this.apply(a,b);
  }
  private apply(a:P,b:P):void{
    const d=this.draft;
    try{
      if(this.tool==='scale'){if(!this.trace)return;this.trace.scale=traceScale(a,b,num(this.v.scaleM));this.trace.check=null;this.message=tr('Tỉ lệ đã đặt. Đo một kích thước kiểm độc lập trước khi vẽ.','縮尺を設定しました。描く前に独立した検証寸法を測ってください。','Scale set. Check an independent dimension before drawing.');return this.rerender();}
      if(this.tool==='check'){if(!this.trace?.scale)throw new Error('TRACE_SCALE_REQUIRED');this.trace.check=checkScale(this.trace.scale,a,b,num(this.v.checkM));return this.rerender();}
      if(this.tool==='outline'){
        if(!this.trace?.scale)throw new Error('TRACE_SCALE_REQUIRED');
        if(!this.trace.check?.ok)throw new Error('TRACE_CHECK_REQUIRED');
        const {venue}=tracedVenue(`venue-${this.trace.sha256.slice(0,8)}`,tr('Mặt bằng vẽ trên ảnh','画像からの会場','Traced venue'),this.trace.scale,[a,[b[0],a[1]],b,[a[0],b[1]]],this.trace);
        this.tool='wall';return this.set(venue,tr('Đã dựng khung từ ảnh.','画像から外形を作成しました。','Outline traced.'));
      }
      if(!d)return;
      if(this.tool==='wall')return this.set(addWall(d,a,b));
      if(this.tool==='obstacle')return this.set(addObstacle(d,a,b));
      if(this.tool==='door')return this.set(scanBorn(d)?addScanDoor(d,a,b):addDoor(d,a,b,num(this.v.clear),this.v.basis));
      if(this.tool==='coverage')return this.set(addCoverageRect(d,a,b));
      if(this.tool==='station')return this.set(addStation(d,this.v.station,a,b,num(this.v.yaw)*Math.PI/180));
    }catch(e){this.message=(e as Error).message;this.rerender();}
  }
  change(id:string,value:string):void{
    if(id==='venue-show-design'){this.showDesign=!this.showDesign;return this.rerender();}
    const pc=/^venue-capture-(.+)-(au|av|bu|bv)$/.exec(id),ac=/^venue-capture-anchor-(\d+)-(su|sv|vx|vy)$/.exec(id);
    if((ac||pc)&&this.capture&&this.captureLocked())return this.rerender();
    if((ac||pc)&&this.capture)stampMarks(this.capture.session,this.draft);
    if(ac&&this.capture){const a=this.capture.session.anchors[Number(ac[1])];if(!a)return;const k=ac[2]!,key=k[0]==='s'?'scan':'venue',i=k[1]==='u'||k[1]==='x'?0:1,cur:P=a[key]?[...a[key]] as P:[NaN,NaN];cur[i]=value.trim()===''?NaN:num(value);a[key]=cur;return this.refreshMarking();}
    if(pc&&this.capture){const s=this.capture.session,q=s.pairs[pc[1]!]??{a:null,b:null},k=pc[2]!,end=k[0] as 'a'|'b',cur:P=q[end]?[...q[end]] as P:[NaN,NaN];cur[k[1]==='u'?0:1]=value.trim()===''?NaN:num(value);s.pairs[pc[1]!]={...q,[end]:cur};return this.refreshMarking();}
    const op=/^venue-op-(clear|basis|state)-(.+)$/.exec(id);
    if(op&&this.draft){const [,k,oid]=op;return this.set(setOpening(this.draft,oid!,k==='clear'?{clear:num(value)}:k==='basis'?{basis:value as Basis}:{state:value as 'open'|'closed'}));}
    const key=({'venue-w':'w','venue-h':'h','venue-clear':'clear','venue-basis':'basis','venue-station':'station','venue-yaw':'yaw','venue-scale-m':'scaleM','venue-check-m':'checkM','venue-kind':'kind','venue-run-single':'single','venue-run-double':'double','venue-run-repeatSingle':'repeatSingle','venue-run-repeatDouble':'repeatDouble','venue-n-x0':'x0','venue-n-y0':'y0','venue-n-x1':'x1','venue-n-y1':'y1'} as Record<string,keyof VenueWorkspace['v']>)[id];
    if(key){(this.v as Record<string,string>)[key]=value;if(['basis','station','kind'].includes(key))this.rerender();}
  }
  /** WEB35/36: several capture files at once. Everything is checked before anything is applied: sizes, kinds, each image against the slice that names its sha256,
   *  the survey set's digest. A preview slice opens a marking session beside the open draft (it does not replace it). */
  async files(list:FileList):Promise<void>{
    try{
      const json:{name:string;doc:unknown}[]=[],png:{name:string;sha:string;file:File}[]=[];
      for(const f of Array.from(list)){
        const isPng=f.type==='image/png'||/\.png$/i.test(f.name);
        if(f.size>(isPng?PNG_LIMIT:JSON_LIMIT))throw new Error(`CAPTURE_FILE_TOO_LARGE ${f.name}`);
        if(isPng)png.push({name:f.name,sha:sha256Hex(new Uint8Array(await f.arrayBuffer())),file:f});
        else{let doc:unknown;try{doc=JSON.parse(await f.text());}catch{throw new Error(`CAPTURE_FILE_UNREADABLE ${f.name}`);}json.push({name:f.name,doc});}
      }
      const docs=json.map(j=>({...j,kind:classifyCaptureFile(j.doc)})),odd=docs.find(d=>!d.kind);if(odd)throw new Error(`CAPTURE_FILE_UNKNOWN ${odd.name}`);
      // Every check runs on the whole batch before anything on the page changes or any image URL is revoked (fix-0cf75f79): a refused batch leaves the session as it was.
      const slices=docs.filter(d=>d.kind==='slice').map(d=>d.doc as SliceDoc);
      for(const sl of slices)if(!digestOk(sl as unknown as {digest:string}))throw new Error(`SLICE_DIGEST_MISMATCH ${sl.image.path}`);
      for(const p of png)if(!slices.some(s=>s.image.sha256===p.sha))throw new Error(`CAPTURE_IMAGE_MISMATCH ${p.name}`);
      for(const s of slices)if(!png.some(p=>p.sha===s.image.sha256))throw new Error(`CAPTURE_IMAGE_MISSING ${s.image.path}`);
      const survey=docs.find(d=>d.kind==='survey')?.doc as SurveyDoc|undefined;if(survey&&!digestOk(survey as unknown as {digest:string}))throw new Error('SURVEY_DIGEST_MISMATCH');
      const capRep=docs.find(d=>d.kind==='capture_report')?.doc;if(capRep&&!isCaptureReport(capRep))throw new Error('CAPTURE_REPORT_SCHEMA_UNKNOWN');
      const readiness=docs.find(d=>d.kind==='readiness_report')?.doc;if(readiness&&!isReadinessReport(readiness))throw new Error('VENUE_REPORT_SCHEMA_UNKNOWN');
      for(const d of docs)if(d.kind==='venue'&&!venueSealed(d.doc as Venue))throw this.digestRefusal(d.name);
      const venues=docs.filter(d=>d.kind==='venue').map(d=>d.doc as Venue),open=venues.find(v=>v.kind==='as_observed')??venues.at(-1);
      const preview=slices.find(s=>s.pass==='preview'),final=slices.find(s=>s.pass==='final'),design=open??this.draft;
      const session:MarkSession|null=preview?{slice:preview,survey:survey??null,pairs:{},anchors:[]}:this.capture?{...this.capture.session,survey:survey??this.capture.session.survey}:null;
      const marks=docs.find(d=>d.kind==='marks')?.doc as {survey:SurveyDoc;basedOn:{id:string;revision:number;digest:string};pairs:{distanceId:string;a:P;b:P}[];anchors:{id:string;scan:P;venue:P}[]}|undefined;
      if(marks){if(!session)throw new Error('MARKS_SLICE_REQUIRED');const issues=checkMarksDoc(marks,{slice:session.slice,survey:session.survey,design});if(issues.length)throw new Error(issues.join(' '));}
      // apply
      const url=(s:SliceDoc)=>URL.createObjectURL(png.find(p=>p.sha===s.image.sha256)!.file);
      if(preview){if(this.capture)URL.revokeObjectURL(this.capture.url);this.capture={session:session!,url:url(preview),active:null};}
      else if(session&&this.capture)this.capture.session=session;
      if(final){if(this.backdrop)URL.revokeObjectURL(this.backdrop.url);this.backdrop={slice:final,url:url(final)};}
      if(capRep)this.captureReport=capRep as CaptureReport;if(readiness){this.report=readiness as ReadinessReport;this.reportFrom='file';}
      for(const v of venues)if(!this.history.some(h=>h.digest===v.digest))this.history.push(v);
      if(open){this.trace=null;this.v.kind=open.kind;this.draft=open;this.admission=null;this.clicks=[];this.persist();}
      if(marks&&this.capture){const s=this.capture.session;s.pairs=Object.fromEntries(marks.pairs.map(q=>[q.distanceId,{a:[...q.a] as P,b:[...q.b] as P}]));s.anchors=marks.anchors.map(a=>({id:a.id,scan:[...a.scan] as P,venue:[...a.venue] as P}));
        s.madeOn={survey:{id:marks.survey.id,revision:marks.survey.revision,digest:marks.survey.digest},design:{...marks.basedOn}};}
      this.message=tr(`Đã mở ${list.length} file bản quét.`,`スキャンのファイルを ${list.length} 件開きました。`,`Opened ${list.length} capture file(s).`);this.rerender();
    }catch(e){this.message=(e as Error).message;this.rerender();}
  }
  async file(id:string,file:File):Promise<void>{
    if(id==='venue-import'){
      try{const v=JSON.parse(await file.text()) as Venue;if(v?.documentType!=='venue-spatial-model')throw new Error('VENUE_JSON_EXPECTED');if(!venueSealed(v))throw this.digestRefusal(file.name);this.trace=null;this.report=null;
        if(!this.history.some(h=>h.digest===v.digest))this.history.push(v);this.v.kind=v.kind;this.set(v,tr(`Đã mở ${v.id} rev ${v.revision}. Kiểm tra trên runtime trước khi dùng.`,`${v.id} rev ${v.revision} を開きました。使用前にランタイムで検査してください。`,`Opened ${v.id} rev ${v.revision}. Check it on the runtime before use.`));}
      catch(e){this.message=(e as Error).message;this.rerender();}
      return;
    }
    if(id==='venue-image'){
      const bytes=new Uint8Array(await file.arrayBuffer()),url=URL.createObjectURL(file),img=new Image();
      await new Promise<void>((ok,fail)=>{img.onload=()=>ok();img.onerror=()=>fail(new Error('IMAGE_UNREADABLE'));img.src=url;}).catch(e=>{this.message=(e as Error).message;});
      if(!img.naturalWidth)return this.rerender();
      if(this.trace)URL.revokeObjectURL(this.trace.url);
      this.trace={url,sha256:sha256Hex(bytes),bytes:bytes.length,widthPx:img.naturalWidth,heightPx:img.naturalHeight,mime:file.type||'image/png',scale:null,check:null};
      this.tool='scale';this.report=null;this.set(null,tr('Ảnh đã mở. Đặt tỉ lệ bằng hai điểm.','画像を開きました。2点で縮尺を設定してください。','Image opened. Set the scale with two points.'));
    }
  }
  click(action:string,value?:string):void{
    const c=this.capture;
    if(action==='venue-capture-mark'&&c&&value){c.active={kind:'pair',id:value};return this.rerender();}
    if(c&&['venue-capture-mark','venue-capture-anchor-add','venue-capture-anchor-pick','venue-capture-anchor-remove'].includes(action)&&this.captureLocked()){c.active=null;return this.rerender();}
    if(action==='venue-capture-reset'&&c){c.session={...c.session,pairs:{},anchors:[],madeOn:null};c.active=null;return this.rerender();}
    if(action==='venue-capture-anchor-add'&&c){const used=new Set(c.session.anchors.map(a=>a.id));let k=1;while(used.has(`a${k}`))k++;c.session.anchors.push({id:`a${k}`,scan:null,venue:null});return this.rerender();}
    if(action==='venue-capture-anchor-pick'&&c){const a=c.session.anchors[Number(value)];if(a)c.active={kind:'anchor',id:a.id};return this.rerender();}
    if(action==='venue-capture-anchor-remove'&&c){c.session.anchors.splice(Number(value),1);c.active=null;return this.rerender();}
    if(action==='venue-capture-export-marks'&&c&&this.draft){const s=c.session,d=this.draft;return void sealMarks(s,d,`${s.slice.manifest.id}-marks`).then(m=>this.download(`marks-${s.slice.manifest.id}.json`,JSON.stringify(m,null,1)),e=>{this.message=(e as Error).message;this.rerender();});}
    if(action==='venue-tool'){this.tool=value as Tool;this.clicks=[];return this.rerender();}
    if(action==='venue-new'){this.trace=null;this.report=null;return this.set(blankVenue(`venue-${Date.now().toString(36)}`,tr('Mặt bằng mới','新しい会場','New venue'),num(this.v.w),num(this.v.h)));}
    if(action==='venue-remove'&&this.draft&&value)return this.set(removeElement(this.draft,value));
    if(action==='venue-add-numeric'){const p=(k:'x0'|'y0'|'x1'|'y1')=>num(this.v[k]);if([p('x0'),p('y0'),p('x1'),p('y1')].some(Number.isNaN))return;return this.apply([p('x0'),p('y0')],[p('x1'),p('y1')]);}
    if(action==='venue-save'&&this.draft){const next=nextRevision(this.history,this.draft,this.v.kind);this.history.push(next);return this.set(next,tr(`Đã lưu rev ${next.revision}.`,`rev ${next.revision} を保存しました。`,`Saved rev ${next.revision}.`));}
    if(action==='venue-export-model'&&this.draft)return this.download(`${this.draft.id}-rev${this.draft.revision}.json`,JSON.stringify(this.draft,null,1));
    if(action==='venue-admit')return void this.run(async()=>{const d=this.draft!,r=await this.rt.admitVenue!(d);this.admission={digest:d.digest,...r};});
    if(action==='venue-assess')return void this.run(()=>this.assess());
    if(action==='venue-sample-model'||action==='venue-sample-report'||action==='venue-sample-capture')return void this.run(()=>this.sample(action==='venue-sample-model'?'model':action==='venue-sample-report'?'report':'capture'));
    if(action==='venue-print')return window.print();
    if(action==='venue-export-json'&&this.report)return this.download(`venue-readiness-${this.report.venue.id}-rev${this.report.venue.revision}.json`,JSON.stringify(this.report,null,1));
    if(action==='venue-export-html'&&this.report)return this.download(`venue-readiness-${this.report.venue.id}-rev${this.report.venue.revision}.html`,new Blob([readinessReportDocument(this.report)],{type:'text/html'}));
  }
  private async run(task:()=>Promise<void>):Promise<void>{
    if(this.busy)return;this.busy=true;this.message='';this.rerender();
    try{await task();}catch(e){this.message=e instanceof Error?e.message:String(e);}finally{this.busy=false;this.rerender();}
  }
  private async assess():Promise<void>{
    const d=this.draft!,admitted=await this.rt.admitVenue!(d);this.admission={digest:d.digest,...admitted};
    if(!admitted.ok)throw new Error(tr('Runtime từ chối mô hình; xem mục Kiểm tra.','ランタイムがモデルを拒否しました。検査欄を見てください。','The runtime refuses the model; see Check.'));
    const project=attachVenue(this.robot(),d,admitted.world),receipt=await this.rt.compileEngineering!(project);this.receipt=receipt;
    if(receipt.state!=='compiled')throw new Error(tr('Biên dịch bị chặn.','コンパイル不可。','Compile blocked.'));
    const robotId=project.runtimeProject.entities.filter(e=>e.kind==='amr').map(e=>e.id).sort()[0]!;
    const ids={single:this.v.single.trim(),double:this.v.double.trim(),repeatSingle:this.v.repeatSingle.trim(),repeatDouble:this.v.repeatDouble.trim()};
    const fleet=ids.single&&ids.double?{single:ids.single,double:ids.double,...ids.repeatSingle?{repeatSingle:ids.repeatSingle}:{},...ids.repeatDouble?{repeatDouble:ids.repeatDouble}:{}}:undefined;
    const r=await this.rt.venueReport!({bundleDigest:receipt.bundleDigest,projectDigest:receipt.projectDigest},robotId,fleet);
    if(!isReadinessReport(r))throw new Error('VENUE_REPORT_SCHEMA_UNKNOWN');
    this.report=r;this.reportFrom='runtime';
  }
  /** The shipped samples, read back against their manifest's sha256 before anything is shown. The capture sample (WEB37) checks all eleven files first, then puts
   *  the design and the observed revision in the history, the observed one as the draft, the final slice under it, and both reports beside it. */
  private async sample(which:'model'|'report'|'capture'):Promise<void>{
    const model=which==='model',base=`${import.meta.env.BASE_URL}samples/${which==='capture'?'venue-capture':'venue-report'}/`,get=async(p:string)=>{const r=await fetch(base+p,{cache:'no-store'});if(!r.ok)throw new Error(`SAMPLE_MISSING ${p}`);return new Uint8Array(await r.arrayBuffer());};
    const manifest=JSON.parse(new TextDecoder().decode(await get('manifest.json'))) as {files:{path:string;sha256:string}[]};
    const bytes=async(p:string)=>{const b=await get(p);if(sha256Hex(b)!==manifest.files.find(f=>f.path===p)?.sha256)throw new Error(`SAMPLE_CHECKSUM ${p}`);return b;};
    const read=async(p:string)=>JSON.parse(new TextDecoder().decode(await bytes(p))) as unknown;
    if(which==='capture'){
      const files=new Map<string,Uint8Array>();for(const f of manifest.files)files.set(f.path,await bytes(f.path));
      const doc=(p:string)=>JSON.parse(new TextDecoder().decode(files.get(p)))as unknown;
      const design=doc('design.json') as Venue,observed=doc('observed.json') as Venue,final=doc('slice-final.json') as SliceDoc,capRep=doc('report.json'),readiness=doc('readiness.json');
      if(!isCaptureReport(capRep))throw new Error('CAPTURE_REPORT_SCHEMA_UNKNOWN');if(!isReadinessReport(readiness))throw new Error('VENUE_REPORT_SCHEMA_UNKNOWN');
      const png=files.get(final.image.path);if(!png)throw new Error(`SAMPLE_MISSING ${final.image.path}`);
      for(const v of [design,observed])if(!this.history.some(h=>h.digest===v.digest))this.history.push(v);
      if(this.backdrop)URL.revokeObjectURL(this.backdrop.url);this.backdrop={slice:final,url:URL.createObjectURL(new Blob([png as BlobPart],{type:'image/png'}))};
      this.trace=null;this.captureReport=capRep;this.report=readiness;this.reportFrom='sample';this.v.kind=observed.kind;this.set(observed);return;
    }
    if(model){const v=await read('venue.json') as Venue;this.trace=null;if(!this.history.some(h=>h.digest===v.digest))this.history.push(v);this.report=null;this.set(v);return;}
    const r=await read('report.json');if(!isReadinessReport(r))throw new Error('VENUE_REPORT_SCHEMA_UNKNOWN');this.report=r;this.reportFrom='sample';
  }
}
