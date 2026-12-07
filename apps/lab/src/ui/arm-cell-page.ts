// A1 arm cell page (#arm-cell, WEB20): number fields for the arm base, each station and each via of an ArmCellLayoutV1; import and export JSON; the runtime's feasibility
// report (POST /lab/v2/arm-cell/feasibility) with its comparison against one MJ-ARM-PP01 run of this session; print. The runtime seals an edited layout and sends it
// back, so the browser never hashes; JSON export is that sealed layout. The shipped sample opens with no runtime. No 3D frame: twin3d draws the arm only from a run.
import {ArmTeachPanel} from './arm-teach-panel';
import type {TwinRuntime} from '../scenarios/controls';
import {tr} from '../i18n';
import {esc} from './icons';
import {sha256Hex} from '../twin/hash';
import {ARM_CELL_CAPABILITY,editLayout,isArmCellLayout,isFeasibilityReport,verdictLabel,type ArmCellFeasibilityReportV1,type ArmCellLayoutV1} from '../armcell/model';
import {feasibilityReportDocument,feasibilityReportHtml} from '../armcell/report-view';

type Draft=Omit<ArmCellLayoutV1,'digest'>&{digest?:string};
const FIELD='arm-cell-n',idOf=(path:string)=>FIELD+path.replaceAll('/','-'),pathOf=(id:string)=>id.slice(FIELD.length).replaceAll('-','/');
const XYZ=['x','y','z'];

export class ArmCellWorkspace {
  private teaching=false;
  readonly teach:ArmTeachPanel;
  private layout:Draft|null=null;
  private report:ArmCellFeasibilityReportV1|null=null;
  private reportFrom:'runtime'|'sample'|null=null;
  private runId='';
  private message='';
  private busy=false;
  // the runtime's own capabilities, asked once per paired connection: the Assembly page probes only a same-origin runtime, a paired runtime elsewhere is asked here
  private caps:string[]|null=null;
  private asked='';
  constructor(private readonly rerender:()=>void,private readonly rt:TwinRuntime,private readonly download:(name:string,data:string|Blob)=>void,private readonly capabilities:()=>string[]|null) {this.teach=new ArmTeachPanel(rerender,rt,download); }
  private sealed():boolean{return !!this.layout?.digest;}
  private num(path:string,label:string,value:number,unit:string):string{return `<label>${label} (${unit})<input id="${idOf(path)}" type="text" inputmode="decimal" value="${esc(String(value))}" ${this.busy?'disabled':''}></label>`;}
  private fields():string{
    const l=this.layout!,b=l.arm.baseInMap;
    const xyz=(path:string,v:readonly number[])=>v.map((x,i)=>this.num(`${path}/${i}`,XYZ[i]!,x,'m')).join('');
    const row=(id:string,kind:string,body:string,verdict?:string)=>`<fieldset class="arm-cell-row" data-row="${esc(id)}"><legend><code>${esc(id)}</code> · ${kind}${verdict?` · <b data-testid="arm-cell-verdict-${esc(id)}">${verdictLabel(verdict)}</b>`:''}</legend>${body}</fieldset>`;
    const v=(id:string)=>this.reportFrom==='runtime'?this.report?.stations.find(s=>s.stationId===id)?.verdict:undefined;
    return `<form class="arm-cell-fields" data-testid="arm-cell-fields" aria-label="${tr('Vị trí (m) và góc (rad)','位置 (m) と角度 (rad)','Positions (m) and angles (rad)')}" onsubmit="return false">
${row('arm',tr('đế tay máy','アーム台座','arm base'),xyz('/arm/baseInMap/positionM',b.positionM)+this.num('/arm/baseInMap/yawRad',tr('góc quay','ヨー','yaw'),b.yawRad,'rad'))}
${l.stations.map((s,i)=>'mount' in s
 ?row(s.id,tr('trạm giao (khung trạm)','受け渡し（ステーション座標）','handoff (station frame)'),xyz(`/stations/${i}/mount/originM`,s.mount.originM)+this.num(`/stations/${i}/mount/yawRad`,tr('góc quay','ヨー','yaw'),s.mount.yawRad,'rad'),v(s.id))
 :row(s.id,s.role==='pick'?tr('trạm lấy','取り出し','pick'):tr('trạm đặt','置き','place'),xyz(`/stations/${i}/tcp/position`,s.tcp.position),v(s.id))).join('')}
${l.via.map((w,i)=>row(w.id,tr('điểm đi qua','経由点','via'),xyz(`/via/${i}/tcp/position`,w.tcp.position))).join('')}
</form>`;
  }
  html():string{
    const can=!!(this.capabilities()?.includes(ARM_CELL_CAPABILITY)||this.caps?.includes(ARM_CELL_CAPABILITY)),l=this.layout;
    const nav=`<nav class="venue-toolbar" aria-label="${tr('Chức năng cell','セル機能','Arm cell tools')}"><button type="button" class="button quiet" data-action="arm-cell-layout" aria-pressed="${!this.teaching}">${tr('Bố trí','レイアウト','Layout')}</button><button type="button" class="button quiet" data-action="arm-cell-teach" aria-pressed="${this.teaching}">${tr('Dạy','教示','Teach')}</button></nav>`;
    if(this.teaching)return `<div class="venue-page arm-cell-page" data-testid="arm-cell-page">${nav}${this.teach.html()}</div>`;
    return `<div class="venue-page arm-cell-page" data-testid="arm-cell-page">${nav}
<section class="panel" aria-labelledby="arm-cell-source-h"><h2 id="arm-cell-source-h">${tr('1. Bố trí cell','1. セルのレイアウト','1. Cell layout')}</h2>
<div class="venue-toolbar">
<label class="button quiet venue-file">${tr('Mở JSON bố trí…','レイアウトJSONを開く…','Open a layout JSON…')}<input id="arm-cell-import" type="file" accept="application/json,.json"></label>
<button class="button quiet" data-action="arm-cell-sample">${tr('Mẫu','サンプル','Sample')}</button>
${l?`<button class="button quiet" data-action="arm-cell-export-json" ${this.sealed()?'':'disabled'}>${tr('Xuất JSON','JSONを書き出す','Export JSON')}</button>`:''}
</div>
${this.message?`<p class="venue-message" role="status" data-testid="arm-cell-message">${esc(this.message)}</p>`:''}
${l?`<p><code>${esc(l.id)}</code> · rev ${esc(String(l.revision))} · ${l.digest?`<code data-testid="arm-cell-digest">${esc(l.digest.slice(0,12))}</code>`:`<span data-testid="arm-cell-digest">${tr('đã sửa, chưa tính','編集済み・未計算','edited, not computed')}</span>`}</p>${this.fields()}${l.digest?'':`<p class="venue-hint">${tr('Bấm Tính để runtime niêm phong bố trí đã sửa; xuất JSON sau đó.','計算でランタイムが編集済みレイアウトを封印します。その後で書き出せます。','Compute to have the runtime seal the edited layout; export it after.')}</p>`}`
 :`<p class="venue-empty">${tr('Chưa có bố trí. Mở JSON hoặc mở mẫu.','レイアウトがありません。JSONかサンプルを開いてください。','No layout yet. Open a JSON or the sample.')}</p>`}
</section>
<section class="panel" aria-labelledby="arm-cell-run-h"><h2 id="arm-cell-run-h">${tr('2. Tính khả thi','2. 実現性を計算','2. Compute feasibility')}</h2>
<label>${tr('So với mô phỏng: id run MJ-ARM-PP01 của phiên này (tùy chọn)','シミュレーションとの比較：このセッションの MJ-ARM-PP01 のラン ID（任意）','Against the simulation: this session\'s MJ-ARM-PP01 run id (optional)')}<input id="arm-cell-run-id" type="text" value="${esc(this.runId)}"></label>
<div class="venue-toolbar"><button class="button" data-action="arm-cell-run" ${can&&l&&!this.busy?'':'disabled'}>${tr('Tính','計算','Compute')}</button></div>
${can?'':`<p class="venue-hint" data-testid="arm-cell-no-capability">${tr('Runtime này không có dữ liệu tay máy','このランタイムにはアームのデータがありません','This runtime has no arm data')}</p>`}
</section>
${this.report?`<section class="panel venue-report-panel" aria-label="${tr('Báo cáo','レポート','Report')}"><div class="venue-toolbar venue-report-actions">
<span class="pill" data-testid="arm-cell-report-source">${this.reportFrom==='sample'?tr('Báo cáo mẫu (offline)','サンプル（オフライン）','Sample report (offline)'):tr('Từ runtime','ランタイムから','From the runtime')}</span>
<button class="button" data-action="arm-cell-print">${tr('In','印刷','Print')}</button><button class="button quiet" data-action="arm-cell-export-report">${tr('Xuất báo cáo JSON','レポートJSONを書き出す','Export report JSON')}</button><button class="button quiet" data-action="arm-cell-export-html">${tr('Xuất HTML','HTMLを書き出す','Export HTML')}</button></div>
${feasibilityReportHtml(this.report)}</section>`:''}
</div>`;
  }
  leave():void{this.teach.unmounted();}
  mounted():void{
    if(this.teaching)this.teach.mounted();else this.teach.unmounted();
    const c=`${this.rt.target?.base??''}|${this.rt.paired}`;if(!this.rt.paired||this.asked===c)return;
    this.asked=c;void this.rt.health().then(h=>{this.caps=h.capabilities??[];this.rerender();},()=>{this.caps=null;});
  }
  change(id:string,value:string):void{
    if(id==='arm-cell-run-id'){this.runId=value.trim();return;}
    if(!id.startsWith(FIELD)||!this.layout)return;
    const next=editLayout(this.layout as ArmCellLayoutV1,pathOf(id),value);
    if(!next){this.message=tr('Giá trị phải là một số.','値は数値でなければなりません。','The value must be a number.');return this.rerender();}
    this.layout=next;this.message='';this.rerender();
  }
  async file(id:string,file:File):Promise<void>{
    if(id!=='arm-cell-import')return;
    try{const v=JSON.parse(await file.text()) as unknown;if(!isArmCellLayout(v))throw new Error('ARM_CELL_LAYOUT_EXPECTED');this.layout=v;this.report=null;this.reportFrom=null;
      this.message=tr(`Đã mở ${v.id} rev ${v.revision}.`,`${v.id} rev ${v.revision} を開きました。`,`Opened ${v.id} rev ${v.revision}.`);}
    catch(e){this.message=(e as Error).message;}
    this.rerender();
  }
  click(action:string):void{
    if(action==='arm-cell-teach'||action==='arm-cell-layout'){this.teaching=action==='arm-cell-teach';return this.rerender();}
    if(action==='arm-cell-sample')return void this.run(()=>this.sample());
    if(action==='arm-cell-run')return void this.run(()=>this.compute());
    if(action==='arm-cell-print')return window.print();
    if(action==='arm-cell-export-json'&&this.layout?.digest)return this.download(`${this.layout.id}-rev${this.layout.revision}.json`,JSON.stringify(this.layout,null,2)+'\n');
    if(action==='arm-cell-export-report'&&this.report)return this.download(`arm-cell-feasibility-${this.report.identity.layout.id}.json`,JSON.stringify(this.report,null,2)+'\n');
    if(action==='arm-cell-export-html'&&this.report)return this.download(`arm-cell-feasibility-${this.report.identity.layout.id}.html`,new Blob([feasibilityReportDocument(this.report)],{type:'text/html'}));
  }
  private async run(task:()=>Promise<void>):Promise<void>{
    if(this.busy)return;this.busy=true;this.message='';this.rerender();
    try{await task();}catch(e){this.message=e instanceof Error?e.message:String(e);}finally{this.busy=false;this.rerender();}
  }
  private async compute():Promise<void>{
    const r=await this.rt.armCellFeasibility!({layout:this.layout,...this.runId?{simulatedRunId:this.runId}:{}});
    if(!isArmCellLayout(r.layout)||!isFeasibilityReport(r.report))throw new Error('ARM_CELL_REPORT_SCHEMA_UNKNOWN');
    this.layout=r.layout;this.report=r.report;this.reportFrom='runtime';
  }
  /** The shipped sample, read back against its manifest's sha256 before anything is shown. */
  private async sample():Promise<void>{
    const base=`${import.meta.env.BASE_URL}samples/arm-cell-report/`,get=async(p:string)=>{const r=await fetch(base+p,{cache:'no-store'});if(!r.ok)throw new Error(`SAMPLE_MISSING ${p}`);return new Uint8Array(await r.arrayBuffer());};
    const manifest=JSON.parse(new TextDecoder().decode(await get('manifest.json'))) as {files:{path:string;sha256:string}[]};
    const read=async(p:string)=>{const b=await get(p);if(sha256Hex(b)!==manifest.files.find(f=>f.path===p)?.sha256)throw new Error(`SAMPLE_CHECKSUM ${p}`);return JSON.parse(new TextDecoder().decode(b)) as unknown;};
    const l=await read('layout.json'),r=await read('report.json');
    if(!isArmCellLayout(l)||!isFeasibilityReport(r))throw new Error('ARM_CELL_REPORT_SCHEMA_UNKNOWN');
    this.layout=l;this.report=r;this.reportFrom='sample';
  }
}
