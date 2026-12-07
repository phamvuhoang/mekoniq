import {locale,setLocale,tr} from '../i18n';
import {FILE_LIMIT,importBenchRecord,obj,optionalJson,type BenchImport,type Measure} from '../reports/bench-record';
import {casePlot,comparison,firstScan,trialSeries,type Scan} from '../reports/bench-plots';
import {esc} from './icons';
import {linePlot,plotTable,sig} from './svg-plot';

type Imported=Extract<BenchImport,{ok:true}>;
const kit=()=>tr('Bộ kit','キット','Kit'),cases=()=>tr('Nghiệm thu','試験結果','Case results'),compare=()=>tr('Thật so với ảo','測定と仮想','Measured and virtual'),sensors=()=>tr('Cảm biến','センサー','Sensors');
const noData=()=>tr('Chưa ghi dữ liệu','記録なし','No recorded data');
const missing=()=>`— ${noData()}`;
const label=(key:string)=>({
 candidate:tr('Ứng viên','候補','Candidate'),bench_verified:tr('Đã duyệt trên bàn','ベンチ審査済み','Bench verified'),documented:tr('Có tài liệu','文書あり','Documented'),bench_measured:tr('Đã đo trên bàn','ベンチ実測','Bench measured'),
 tested:tr('Đã kiểm','試験済み','Tested'),failed:tr('Không đạt','失敗','Failed'),not_run:tr('Chưa chạy','未実行','Not run'),unsupported_by_device:tr('Thiết bị không hỗ trợ','機器非対応','Unsupported by device'),
 encoder:tr('Encoder','エンコーダ','Encoder'),delays:tr('Độ trễ','遅延','Delay'),watchdog:tr('Watchdog','ウォッチドッグ','Watchdog'),torque:tr('Mô-men','トルク','Torque'),disable:tr('Tắt drive','駆動停止','Disable'),
 NOT_RECORDED:noData(),LOAD_REQUIRED:tr('Cần đo có tải','負荷試験が必要','Loaded test required'),VEHICLE_REQUIRED:tr('Cần đo trên xe','車両試験が必要','Vehicle test required')
 } as Record<string,string>)[key]??key;
const row=(cells:string[],extra='')=>({cells,extra});
function table(headers:string[],data:ReturnType<typeof row>[]){
 const body=data.length?data.map(({cells,extra})=>`<tr ${extra}>${cells.map((c,i)=>i===0?`<th scope="row">${c}</th>`:`<td><span class="bench-field" aria-hidden="true">${esc(headers[i])}</span><div>${c}</div></td>`).join('')}</tr>`).join(''):`<tr><td colspan="${headers.length}">${missing()}</td></tr>`;
 return `<div class="bench-table-wrap"><table class="eng-table bench-data"><thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
}
const measure=(m:Measure)=>`<span><code>${esc(m.id)}</code> ${sig(m.value)} ± ${sig(m.uncertaintyAbs)} ${esc(m.unit)} · ${esc(m.caseId)}</span>`;
const measurements=(ms:Measure[])=>ms.length?ms.map(measure).join('<br>'):missing();
const code=(s:unknown)=>`<code>${esc(s)}</code>`;
const finite=(v:unknown)=>typeof v==='number'?sig(v):'—';
const keysByCase:Record<string,string[]>={
 KCF01:['restSpeedRadS'],KCF02:['enableTimeoutTicks'],KCF03:['settleMs','trackingToleranceRadS'],KCF04:['revolutionCheck','velocityUnitTolerance','creepSpeedRadS'],KCF05:['restSpeedRadS'],KCF07b:['silenceMs'],KCF10:['soakMinutes'],
 KMS01:['lagLevels','lagTrials'],KMS02:['enableTimeoutTicks'],KMS03:['silenceMs'],KMS04:['revolutionCheck'],KMS05:['settleMs'],KMS06:['restSpeedRadS'],KCL03:['validationTrialsPerCondition'],KCL04:['delaySplit'],
 KSN01:['soakMinutes','badFrameFractionMax'],KSN02:['lidarDistancesM','lidarBiasMaxM'],KSN03:['sensorAnalysis'],KSN04:['soakMinutes'],KSN05:['badFrameFractionMax'],KSN06:['sensorAnalysis'],KSN07:['sensorAnalysis']
};
function scanHtml(scan:Scan){
 const a=scan.observed,b=scan.expected;
 if(!a.length)return missing();
 const span=a.reduce((m,[x,y])=>Math.max(m,Math.abs(x),Math.abs(y)),0.01)*1.1;
 const draw=(title:string,points:Scan['observed'])=>`<figure><figcaption>${title}</figcaption>${points.length?`<svg viewBox="-105 -105 210 210" role="img" aria-label="${title}"><title>${title}</title><path d="M-100 0H100 M0 -100V100" stroke="currentColor" opacity=".3"/>${points.filter(([x,y])=>Math.max(Math.abs(x),Math.abs(y))<=span).map(([x,y])=>`<circle cx="${(100*x/span).toFixed(2)}" cy="${(-100*y/span).toFixed(2)}" r="1.3" fill="currentColor"/>`).join('')}</svg><small>±${sig(span)} m</small>`:missing()}</figure>`;
 return `<div class="bench-scans">${draw(tr('Vòng quét ghi được','記録スキャン','Recorded scan'),a)}${draw(tr('Tường phẳng theo thước đo','実測位置の平面壁','Flat wall at ruler distance'),b)}</div>`;
}
export class BenchWorkspace{
 private data:Imported|null=null;
 private result:ReturnType<typeof comparison>|null=null;
 private scan:Scan={observed:[],expected:[]};
 private selected='';
 private chart:Awaited<ReturnType<typeof casePlot>>|null=null;
 private trial=0;
 private generation=0;
 private chartGeneration=0;
 private loading=false;
 private error='';
 constructor(private readonly host:HTMLElement){
  document.documentElement.lang=locale;
  host.addEventListener('change',e=>{
   const el=e.target as HTMLInputElement;
   if(el.id==='bench-import'&&el.files?.length)void this.open([...el.files]);
   if(el.id==='bench-trial'){this.trial=Number(el.value);this.render();this.host.querySelector<HTMLElement>('#bench-trial')?.focus();}
  });
  host.addEventListener('click',e=>{
   const button=(e.target as Element).closest<HTMLButtonElement>('button');if(!button)return;
   if(button.dataset.lang){setLocale(button.dataset.lang as typeof locale);this.render();this.host.querySelector<HTMLElement>(`button[data-lang="${locale}"]`)?.focus();}
   if(button.dataset.case)void this.select(button.dataset.case);
  });
  this.render();
 }
 private async open(files:File[]){
  const generation=++this.generation;this.chartGeneration++;this.data=null;this.selected='';this.chart=null;this.result=null;this.trial=0;this.scan={observed:[],expected:[]};this.error='';this.loading=true;this.render();
  try{
   if(files.length>10000||files.reduce((s,f)=>s+f.size,0)>FILE_LIMIT)throw Error('BENCH_RECORD_INVALID · SIZE_LIMIT');
   const source=await Promise.all(files.map(async f=>({path:f.webkitRelativePath.split('/').slice(1).join('/'),bytes:new Uint8Array(await f.arrayBuffer())})));
   const result=await importBenchRecord(source);if(!result.ok)throw Error(result.code+' · '+result.detail);
   const comparisonData=comparison(result.view),scan=await firstScan(result.view);
   if(generation===this.generation){this.data=result;this.result=comparisonData;this.scan=scan;}
  }catch(err){if(generation===this.generation)this.error=String(err instanceof Error?err.message:err);}
  finally{if(generation===this.generation){this.loading=false;this.render();}}
 }
 private async select(id:string){
  if(!this.data)return;const token=++this.chartGeneration;this.selected=id;this.chart=null;this.error='';
  try{const result=await casePlot(this.data.view,id);if(token===this.chartGeneration)this.chart=result;}
  catch(err){if(token===this.chartGeneration)this.error=String(err);}
  if(token===this.chartGeneration){this.render();this.host.querySelector<HTMLElement>('#bench-chart-title')?.focus();}
 }
 private render(){
  const name=tr('Bàn thử','試験台','Bench');
  this.host.innerHTML=`<main id="bench-page" class="bench-page"><header><a href="#results">MEKONIQ Robot Lab</a><div class="bench-languages">${(['vi','ja','en'] as const).map(l=>`<button type="button" class="button quiet" data-lang="${l}" aria-pressed="${locale===l}">${l.toUpperCase()}</button>`).join('')}</div></header>
  <h1>${name}</h1><label for="bench-import">${tr('Mở thư mục bản ghi','記録フォルダーを開く','Open a record directory')}</label><input type="file" id="bench-import" webkitdirectory multiple>
  <p role="status">${this.loading?tr('Đang kiểm tra tệp…','ファイルを検証中…','Checking files…'):esc(this.error)}</p>${this.data?this.sections(this.data):''}</main>`;
 }
 private sections({record:r,view:v}:Imported){
  const character=obj(optionalJson(v.parts,'sensors/characterisation.json'));
  const policy=obj(optionalJson(v.parts,'kit/policy.json'));
  const threshold=(id:string)=>(keysByCase[id]??[]).filter(k=>k in policy).map(k=>code(k)+' '+esc(JSON.stringify(policy[k]))).join('<br>')||'—';
  const note=r.host.testLevel==='protocol_double'?tr('Slave giả · dữ liệu mô phỏng','模擬スレーブ · 合成データ','Simulated slave · synthetic data'):tr('Motor không tải, trên bàn thử','ベンチ上の無負荷モーター','Unloaded motor on the bench');
  return `<p class="bench-banner" data-testid="bench-banner">${note} · ${esc(r.candidateId)}</p>
  <section class="panel"><h2>${kit()}</h2>${table([tr('Thiết bị','機器','Device'),tr('Số serial','シリアル','Serial'),'Firmware',tr('Mức bằng chứng','証拠レベル','Evidence level'),tr('Đối chiếu định danh','識別照合','Identity match')],v.kit.map(d=>row([code(d.deviceId)+'<br>'+code(d.profileId),esc(d.serial),esc(d.firmware??'—'),esc(label(d.level)),d.match===null?missing():d.match?tr('Khớp','一致','Match'):tr('Lệch','不一致','Mismatch')])))}
  ${r.closures.map(c=>`<p>${code(c.ruleId)} · ${code(c.path)} · ${esc(c.result)} · ${esc(c.observed??'—')}</p>`).join('')}</section>
  <section class="panel"><h2>${cases()}</h2><p>${note}</p>${table([tr('Phép thử','試験','Case'),tr('Kết quả','結果','Status'),tr('Số đo','測定','Measurements'),tr('Ngưỡng trong policy','規定値','Policy settings'),tr('Lý do','理由','Reason')],v.acceptance.map(c=>row([`<button class="button quiet" data-case="${esc(c.id)}">${esc(c.id)}</button>`,esc(label(c.status)),measurements(c.measurements),threshold(c.id),esc(c.reason?label(c.reason):'—')])))}
  ${this.selected?`<div data-testid="bench-case-chart"><h3 id="bench-chart-title" tabindex="-1">${esc(this.selected)}</h3>${this.chart?.series.length?linePlot(this.chart.series,{width:640,height:230,xLabel:'s',yLabel:this.chart.unit})+plotTable(this.chart.series,8):missing()}${this.chart?.limited?`<p>${tr('Hiển thị 3.000 mẫu đầu.','先頭3,000サンプルを表示。','Showing the first 3,000 samples.')}</p>`:''}</div>`:''}</section>
  <section class="panel"><h2>${compare()}</h2><p>${tr('Đối chiếu kênh lệnh của drive với phản hồi motor không tải trên bàn thử.','ベンチでの無負荷モーター応答と駆動指令チャネルを比較します。','Compares the drive command channel with the unloaded motor response on the bench.')}</p>
  <p>${tr('Mô hình tham chiếu','参照モデル','Reference model')} · ${code(v.nominalSource)}</p>
  ${this.trials()}
  ${table([tr('Nhóm','グループ','Group'),tr('Giả định của mô hình','モデルの仮定','Model assumption'),tr('Đo được','測定値','Measured'),tr('Nguồn hoặc lý do','出典・理由','Source or reason')],v.parameters.map(p=>row([esc(label(p.group)),esc(p.assumed),p.measured?measurements(p.measured):'—',esc([p.caseId,p.reason?label(p.reason):note].filter(Boolean).join(' · '))],`data-testid="bench-parameter-${p.group}"`)))}</section>
  <section class="panel"><h2>${sensors()}</h2><p>${note}</p>${scanHtml(this.scan)}
  ${character.documentType==='sensor-characterisation'?`<details><summary>${tr('Đặc tính có nguồn đo','測定出典付きの特性','Characterisation with measurement sources')}</summary><pre>${esc(JSON.stringify({lidar:character.lidar,imu:character.imu},null,2))}</pre></details>`:''}
  ${table([tr('Đặc tính','特性','Characteristic'),tr('Số đo','測定','Measurement')],v.sensors.map(m=>row([code(m.id),measure(m)])))}</section>`;
 }
 private trials(){
  const v=this.result;if(!v?.trials.length)return `<p>${missing()} · KMS01 / KCL03</p>`;
  const trial=v.trials[this.trial]??v.trials[0],id=String(trial.trialId);
  const predicted=v.predictions.get(id);const series=trialSeries(trial,predicted??[]);
  return `<label for="bench-trial">${tr('Lượt đo','試行','Trial')}</label><select id="bench-trial">${v.trials.map((x,i)=>`<option value="${i}" ${this.trial===i?'selected':''}>${esc(x.trialId)} · ${esc(x.split)}</option>`).join('')}</select>
  ${linePlot(series,{width:640,height:240,xLabel:'s',yLabel:'rad/s'})}${plotTable(series,8)}${predicted?'':`<p>${tr('Chưa ghi dự đoán cho lượt này.','この試行の予測記録はありません。','No prediction recorded for this trial.')}</p>`}
  <h3>${tr('Sai số RMS','RMS残差','RMS residual')}</h3>${table([tr('Trục','軸','Axis'),tr('Điều kiện','条件','Condition'),tr('Danh định','公称','Nominal')+' (rad/s)',tr('Ước lượng','推定','Fitted')+' (rad/s)'],v.residuals.map(r=>row([esc(r.axisId),esc(r.condition),finite(r.nominalRms),finite(r.fittedRms)])))}
  <h3>${tr('Quãng đường phản ứng ước lượng','推定反応距離','Estimated reaction distance')}</h3>${table([tr('Trục','軸','Axis'),tr('Giả định','仮定','Assumed')+' (m)',tr('Từ độ trễ đo','測定遅延から','From recorded lag')+' (m)'],v.distances.map(d=>row([esc(d.axisId),finite(d.assumedM),finite(d.measuredM)+' ± '+finite(d.uncertaintyM)])))}`;
 }
}
