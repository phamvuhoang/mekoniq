// Words and HTML of the engineering studies page (ES-80…92, spec §6.1). A pure string builder: ui/studies-page.ts holds the state and the events.
// Every string is read through tr() when the page is built; text from a file or a design goes through esc(). No in-page anchor: the Lab routes by hash.
import {tr} from '../i18n';
import {LEVEL_WORDS} from '../reports/calibration';
import {reasonText,subjectName} from '../reports/ladder-view';
import {esc,icon} from '../ui/icons';
import {sig} from '../ui/svg-plot';
import type {EngineeringStudyV1,StudyProblem} from './document';
import {LEVEL_OF_KIND,type RequirementReason,type RequirementStatus,type StudyResult} from './evaluate';
import {MODELS,modelOf,type ParamDecl} from './models';
import {SEEK_POINTS,type SeekResult,type Sensitivity} from './sensitivity';
export interface StudyViewState {modelVersion:string;origin:'sample'|'design'|'file';study:EngineeringStudyV1;result:StudyResult;sensitivity:Sensitivity;
 seek:Readonly<Record<string,SeekResult>>;fieldErrors:Readonly<Record<string,string>>;pendingRange:Readonly<Record<string,{min:string;max:string}>>;
 importProblems:readonly StudyProblem[];designProblems:readonly StudyProblem[];ladderHtml:string}

// A name or a note from a file can be any string, 'constructor' too.
const word=(table:Record<string,string>,key:string)=>Object.hasOwn(table,key)?table[key]!:key;
export const alwaysLine=()=>tr('Phép tính trên model giả định. Không phải mô phỏng, không phải số đo.','仮定したモデル上の計算です。シミュレーションでも測定値でもありません。','A calculation on an assumed model. Not a simulation, not a measurement.');
export const requirementWord=(s:RequirementStatus):string=>({tested:tr('đạt trong model này','このモデルでは合格','met in this model'),
 failed:tr('không đạt trong model này','このモデルでは不合格','not met in this model'),not_run:tr('chưa kiểm','未検査','not checked')})[s];
export const reasonWord=(r:RequirementReason|'REQUIREMENT_NOT_MET'):string=>reasonText(r);   // the words of the evidence ladder
const METHOD_LIMIT=()=>tr('Mỗi lần đổi một tham số. Không nói gì về hai tham số cùng đổi.','一度に1つのパラメーターだけを変えます。2つが同時に変わる場合については何も示しません。','One parameter changes at a time. This says nothing about two changing together.');
const NO_RANGE=()=>tr('Chưa khai khoảng','範囲が未宣言','No range declared');
const amount=(v:number,unit:string)=>unit==='1'?sig(v):`${sig(v)} ${unit}`;

export const seekText=(r:SeekResult,range:{min:number;max:number},unit:string):string=>{
 const min=sig(range.min),max=sig(range.max),n=SEEK_POINTS;
 switch(r.status){
  case 'found':{const v=amount(r.value,unit);return tr(`Yêu cầu vừa đạt ở ${v}`,`${v}で要求がちょうど満たされます`,`The requirement is just met at ${v}`);}
  case 'met_at_both_ends':return tr(`Đạt ở cả ${n} điểm đã quét từ ${min} tới ${max}. Không thấy biên trong khoảng`,`${min}から${max}まで走査した${n}点すべてで合格。範囲内に境界は見つかりません`,`Met at all ${n} points scanned from ${min} to ${max}. No boundary seen in the range`);
  case 'not_met_at_both_ends':return tr(`Không đạt ở cả ${n} điểm đã quét từ ${min} tới ${max}. Không thấy biên trong khoảng`,`${min}から${max}まで走査した${n}点すべてで不合格。範囲内に境界は見つかりません`,`Not met at any of the ${n} points scanned from ${min} to ${max}. No boundary seen in the range`);
  case 'multiple_boundaries':{const v=amount(r.first,unit);return tr(`Có ${r.count} biên trong ${n} điểm đã quét. Biên đầu tiên tính từ ${min}: ${v}`,`走査した${n}点の中に境界が${r.count}個あります。${min}から数えて最初の境界: ${v}`,`${r.count} boundaries among the ${n} scanned points. The first one counting from ${min}: ${v}`);}
  case 'outside_domain':return tr('Một điểm quét nằm ngoài miền của model. Không tìm biên','走査点の一つがモデルの適用範囲外です。境界は探しません','A scanned point is outside the domain of the model. No boundary is searched');
  case 'not_available':return r.reason==='NO_RANGE'?NO_RANGE():reasonWord(r.reason);
 }
};

// P10: the notes the Lab writes are fixed codes; a note a person wrote is shown as it is.
export const noteText=(note:string):string=>word({EXAMPLE_VALUE:tr('số ví dụ','例示の数値','example value'),
 EDITED_ON_PAGE:tr('đã sửa tay trên trang','このページで手動編集','edited by hand on the page'),
 ENTERED_ON_PAGE:tr('đã nhập tay trên trang','このページで手動入力','entered by hand on the page'),
 DESIGN_ASSUMPTION:tr('giả định của thiết kế','設計上の仮定','an assumption of the design'),
 SUM_OF_LINKS:tr('tổng khối lượng các link','リンク質量の合計','sum of the link masses'),
 MIDPOINT_OF_PORT_RANGE:tr('trung điểm khoảng điện áp của cổng','ポートの電圧範囲の中央値','midpoint of the voltage range of the port'),
 SOURCE_UNREADABLE:tr('không đọc được nguồn trong thiết kế','設計の出典を読み取れません','the source in the design cannot be read'),
 'HARDCODED_IN:design/engineering-estimates.ts':tr('đặt cứng trong design/engineering-estimates.ts','design/engineering-estimates.ts に固定値として記述','hard-coded in design/engineering-estimates.ts')},note);
export const assumptionText=(sentence:string):string=>word({
 'Quasi-static wheel traction model':tr('Model lực kéo ở bánh xe, coi như gần tĩnh','準静的な車輪駆動力モデル','Quasi-static wheel traction model'),
 'Peak torque does not establish continuous capability':tr('Mô-men đỉnh không chứng minh được khả năng chạy liên tục','ピークトルクは連続定格の根拠になりません','Peak torque does not establish continuous capability'),
 'No traction, thermal or hardware acceptance claim':tr('Không khẳng định gì về độ bám, nhiệt hay nghiệm thu phần cứng','グリップ、熱、ハードウェア受け入れについては何も主張しません','No traction, thermal or hardware acceptance claim'),
 'Power measured at battery':tr('Công suất đo tại pin','電力はバッテリー端の測定値','Power measured at battery'),
 'Constant duty cycle; no hardware validation':tr('Chu kỳ làm việc không đổi; chưa kiểm chứng trên phần cứng','デューティサイクルは一定。ハードウェアでの検証なし','Constant duty cycle; no hardware validation'),
 'Constant speed during the reaction time':tr('Tốc độ không đổi trong thời gian phản ứng','反応時間中の速度は一定','Constant speed during the reaction time'),
 'Constant deceleration to rest':tr('Hãm với gia tốc không đổi tới khi dừng','停止まで一定の減速度','Constant deceleration to rest'),
 'No slope, load or surface claim':tr('Không khẳng định gì về độ dốc, tải hay mặt sàn','勾配、積載、路面については何も主張しません','No slope, load or surface claim')},sentence);
export const parameterName=(name:string):string=>word({massKg:tr('Khối lượng','質量','Mass'),accelerationMps2:tr('Gia tốc','加速度','Acceleration'),
 rollingResistance:tr('Hệ số cản lăn','転がり抵抗係数','Rolling resistance coefficient'),slopeRadians:tr('Độ dốc','勾配','Slope'),wheelRadiusM:tr('Bán kính bánh','車輪半径','Wheel radius'),
 drivenWheels:tr('Số bánh dẫn động','駆動輪の数','Driven wheels'),gearRatio:tr('Tỉ số truyền','減速比','Gear ratio'),gearEfficiency:tr('Hiệu suất truyền động','伝達効率','Gear efficiency'),
 continuousMotorTorqueNm:tr('Mô-men liên tục của motor','モーターの連続トルク','Continuous motor torque'),
 volts:tr('Điện áp pin','電池電圧','Battery voltage'),ampHours:tr('Dung lượng pin','電池容量','Battery capacity'),usable:tr('Phần dung lượng dùng được','使用可能な容量の割合','Usable fraction'),
 derating:tr('Hệ số suy giảm','ディレーティング係数','Derating factor'),driveDuty:tr('Tỉ lệ thời gian di chuyển','走行時間の割合','Drive duty'),taskDuty:tr('Tỉ lệ thời gian làm việc','作業時間の割合','Task duty'),
 drivePowerW:tr('Công suất khi di chuyển','走行時の電力','Drive power'),taskPowerW:tr('Công suất khi làm việc','作業時の電力','Task power'),idlePowerW:tr('Công suất khi chờ','待機時の電力','Idle power'),
 requiredHours:tr('Số giờ cần chạy','必要な稼働時間','Required runtime'),
 speedMps:tr('Tốc độ','速度','Speed'),reactionSeconds:tr('Thời gian phản ứng','反応時間','Reaction time'),decelerationMps2:tr('Gia tốc hãm','減速度','Deceleration'),
 clearanceM:tr('Khoảng trống cho phép','許容クリアランス','Clearance')},name);
export const outputName=(name:string):string=>word({forceN:tr('Lực kéo','駆動力','Traction force'),wheelTorqueNm:tr('Mô-men bánh','車輪トルク','Wheel torque'),motorTorqueNm:tr('Mô-men motor','モータートルク','Motor torque'),
 usableWh:tr('Năng lượng dùng được','使用可能エネルギー','Usable energy'),averagePowerW:tr('Công suất trung bình','平均電力','Average power'),runtimeHours:tr('Thời gian chạy','稼働時間','Runtime'),
 distanceM:tr('Quãng đường dừng','停止距離','Stopping distance')},name);
const MODEL_NAMES:Readonly<Record<string,()=>string>>={drive:()=>subjectName('drive'),energy:()=>tr('Năng lượng','エネルギー','Energy'),'stop-distance':()=>tr('Quãng đường dừng','停止距離','Stopping distance')};

const sampleWord=()=>tr('Mẫu','サンプル','Sample'),designWord=()=>tr('Từ thiết kế đang mở','開いている設計から','From the open design');

function parameterHtml(s:StudyViewState,d:ParamDecl):string{
 const n=d.name,p=s.study.parameters[n],real=d.numeric==='real',range=p?.range,seek=s.seek[n],error=s.fieldErrors[n],title=`study-name-${n}`;
 const unit=esc(p?.unit??d.unit),described=error?` aria-describedby="study-err-${n}" aria-invalid="true"`:'';
 const box=(id:string,value:unknown,extra='')=>`<input id="${id}-${n}" type="text" inputmode="decimal" autocomplete="off" value="${esc(value??'')}"${extra}${described}>`;
 const absent=s.origin==='design'&&!p;
 const value=`<div class="study-value"><label id="${title}" for="study-p-${n}">${esc(parameterName(n))}</label>${box('study-p',p?.value,absent?' data-missing="design"':'')}<span class="study-unit">${unit==='1'?'':unit}</span>${absent?`<span class="study-missing">${tr('thiết kế chưa khai','設計に記載なし','not stated by the design')}</span>`:''}</div>`;
 const end=(id:'min'|'max',label:string)=>`<label for="study-${id}-${n}">${label}</label>${box(`study-${id}`,s.pendingRange[n]?.[id]??range?.[id])}`;
 const ranges=!real?'':`${end('min',tr('Khoảng từ','範囲の下限','Range from'))}${end('max',tr('tới','上限','to'))}${range?`<label class="visually-hidden" for="study-slide-${n}">${esc(parameterName(n))}</label><input id="study-slide-${n}" type="range" min="${range.min}" max="${range.max}" step="${(range.max-range.min)/100}" value="${esc(p.value??'')}">`:''}`;
 // ES-83: the level in words, then the documents it cites, or its note when it cites none.
 let source='',note='';
 if(p){
  const {kind,refs=[]}=p.source,effective=s.result.sources.find(x=>x.parameter===n)?.effective??kind;
  const cited=refs.length?`<ul>${refs.map(r=>`<li>${esc(r.documentId)} · ${esc(r.revision)} · ${esc(r.locator)}</li>`).join('')}</ul>`:kind!=='assumed'&&p.source.note?`<span>${esc(noteText(p.source.note))}</span>`:'';
  source=`<b>${esc(LEVEL_WORDS[LEVEL_OF_KIND[effective]]())}</b>${cited}`;
  if(kind==='assumed')note=`<label for="study-note-${n}">${tr('Ghi chú','メモ','Note')}</label><input id="study-note-${n}" type="text" value="${esc(noteText(p.source.note??''))}"${described}>`;
 }
 const button=range&&s.result.requirement.status!=='not_run'?`<button type="button" class="button quiet" data-action="study-seek" data-value="${n}" aria-describedby="${title}">${tr('Tìm biên','境界を探す','Find the boundary')}</button>`:'';
 const found=range&&seek?`<p data-testid="study-seek-${n}" data-status="${seek.status}" role="status">${esc(seekText(seek,range,p.unit))}</p>`:'';
 const fault=error?`<p class="study-err" id="study-err-${n}" data-testid="study-err-${n}"><code>${esc(error)}</code></p>`:'';
 return `<div class="study-param" data-parameter="${n}" role="group" aria-labelledby="${title}">${value}<div class="study-range">${ranges}</div><div class="study-source">${source}</div><div class="study-note">${note}</div><div class="study-seek">${button}${found}${fault}</div></div>`;
}

function requirementHtml(s:StudyViewState):string{
 const q=s.result.requirement,r=s.study.requirement,reason=q.reason??(q.status==='failed'?'REQUIREMENT_NOT_MET' as const:null);
 const limit=r&&s.study.parameters[r.limit];
 const rule=r?`<p>${esc(outputName(r.output))} ${r.op==='<='?'≤':'≥'} ${esc(parameterName(r.limit))} (${limit&&limit.value!==null?esc(amount(limit.value,limit.unit)):'—'})</p>`:'';
 const why=reason?`<p>${esc(reasonWord(reason))}${q.missing.length?`: ${esc(q.missing.map(parameterName).join(', '))}`:''}</p>`:'';
 return `<section class="study-requirement" data-testid="study-requirement" data-status="${q.status}" data-reason="${reason??''}"><h3>${tr('Yêu cầu','要求','Requirement')}</h3>${rule}<p class="study-verdict">${icon({tested:'check',failed:'cross',not_run:'circle'}[q.status],16)} <b>${requirementWord(q.status)}</b></p>${why}${q.margin?`<p>${tr('Biên dư','余裕','Margin')} ${esc(amount(q.margin.value,q.margin.unit))}</p>`:''}</section>`;
}

// ES-51…54, ES-85. The table is both the bars and their text form; the swing is in the unit of the basis, not of the parameter.
function measureHtml(s:StudyViewState):string{
 const {basis,ranked,measureFirst,unranged}=s.sensitivity,rows=ranked.filter(r=>measureFirst.includes(r.parameter));
 const max=Math.max(0,...rows.map(r=>r.swing??0))||1;
 let body:string;
 if(basis&&rows.length){
  const by=basis.kind==='margin'?tr('Biên dư','余裕','Margin'):outputName(basis.name);
  body=`<div class="study-scroll" role="region" aria-labelledby="study-measure-h" tabindex="0"><table data-testid="study-measure-first"><thead><tr><th scope="col">${tr('Tham số','パラメーター','Parameter')}</th><th scope="col">${tr('Độ lệch','変動幅','Swing')}: ${esc(by)}</th><th scope="col">${tr('Yêu cầu ở hai đầu khoảng','範囲の両端での要求','Requirement at the two ends')}</th></tr></thead><tbody>${rows.map(r=>{
   const name=esc(parameterName(r.parameter));
   const swing=r.swing===null?esc(reasonWord('OUTSIDE_MODEL_DOMAIN'))
    :`<meter min="0" max="${max}" value="${r.swing}" aria-label="${name}: ${esc(amount(r.swing,basis.unit))}"></meter> <span>${esc(amount(r.swing,basis.unit))}</span>`;
   return `<tr data-parameter="${esc(r.parameter)}" data-group="${r.group}" data-min-status="${r.atMin.status}" data-max-status="${r.atMax.status}"><th scope="row">${name}</th><td>${swing}</td><td>${requirementWord(r.atMin.status)} … ${requirementWord(r.atMax.status)}</td></tr>`;
  }).join('')}</tbody></table></div>`;
 }else{
  // Without a basis a function input has no value: nothing can be ranked, ranged or not.
  const missing=basis?[]:modelOf(s.modelVersion)!.inputs.filter(p=>(s.study.parameters[p.name]?.value??null)===null).map(p=>parameterName(p.name));
  body=`<p data-testid="study-measure-first-none">${missing.length?`${esc(reasonWord('MISSING_INPUT'))}: ${esc(missing.join(', '))}`:tr('Không có tham số giả định nào có khoảng để xếp hạng','順位を付けられる、範囲のある仮定パラメーターがありません','No assumed parameter has a range to rank')}</p>`;
 }
 return `<section class="study-measure"><h2 id="study-measure-h">${tr('Cần đo trước','先に測定する項目','Measure first')}</h2>${body}<p data-testid="study-unranged">${NO_RANGE()}: ${esc(unranged.map(parameterName).join(', '))||'—'}</p><p data-testid="study-method-limit">${METHOD_LIMIT()}</p></section>`;
}

const problemWord=()=>tr('Vấn đề','問題','Problems');
const problemsHtml=(testid:string,title:string,list:readonly StudyProblem[])=>list.length?`<section class="study-problems" data-testid="${testid}"><h2>${title}</h2><ul>${list.map(p=>`<li><code>${esc(p.code)}</code> <code>${esc(p.path)}</code>${p.detail===p.code?'':` ${esc(p.detail)}`}</li>`).join('')}</ul></section>`:'';

export function studiesPageHtml(s:StudyViewState):string{
 const model=modelOf(s.modelVersion)!,{result,study}=s,importWord=tr('Nhập tệp','ファイルを読み込む','Import file');
 const button=(action:string,label:string)=>`<button type="button" class="button quiet" data-action="${action}">${label}</button>`;
 const bar=`<div class="study-bar"><label for="study-model">${tr('Model','モデル','Model')}</label><select id="study-model">${MODELS.map(m=>`<option value="${m.version}"${m.version===s.modelVersion?' selected':''}>${esc(MODEL_NAMES[m.id]!())}</option>`).join('')}</select>${button('study-sample',sampleWord())}${button('study-from-design',designWord())}<label for="study-import">${importWord}</label><input id="study-import" type="file" accept="application/json,.json">${button('study-export',tr('Xuất tệp','ファイルを書き出す','Export file'))}</div>`;
 // The Lab writes its titles in English only, so a title shows as it is only for a file.
 const title=s.origin==='file'?study.title:`${s.origin==='sample'?sampleWord():designWord()} · ${MODEL_NAMES[model.id]!()}`;
 const head=`<p class="study-title">${esc(title)} · r${esc(study.revision)}</p>${study.draftedBy==='tool'?`<p data-testid="study-tool-label">${tr('do công cụ soạn','ツールが作成','drafted by a tool')}</p>`:''}`;
 const outputs=`<dl class="study-outputs">${model.outputs.map(o=>{const v=result.outputs?.find(x=>x.name===o.name);return `<dt>${esc(outputName(o.name))}</dt><dd data-testid="study-out-${o.name}">${v?esc(amount(v.value,v.unit)):'—'}</dd>`;}).join('')}</dl>`;
 const level=`<p data-testid="study-level" data-level="${result.level??''}">${tr('Mức tham số','パラメーターのレベル','Parameter level')}: ${result.level?LEVEL_WORDS[result.level]():'—'}</p>`;
 const assumptions=`<details class="study-assumptions"><summary>${tr('Giả định của model','モデルの前提','Model assumptions')}: ${result.assumptions.length}</summary><ul>${result.assumptions.map(a=>`<li>${esc(assumptionText(a))}</li>`).join('')}${result.model.constants.map(c=>`<li><code>${esc(c.name)}</code> = ${esc(c.value)} ${esc(c.unit)}</li>`).join('')}</ul></details>`;
 const digest=`<p data-testid="study-digest" data-digest="${esc(result.documentDigest)}">SHA-256 <code>${esc(result.documentDigest.slice(0,12))}</code></p>`;
 return `<div class="study" data-testid="studies">${bar}<p class="study-always" data-testid="study-always">${alwaysLine()}</p><div class="study-notices">${problemsHtml('study-import-problems',`${importWord} · ${problemWord()}`,s.importProblems)}</div>`
  +`<div class="study-columns"><section class="study-params"><h2>${tr('Tham số','パラメーター','Parameters')}</h2>${[...model.inputs,...model.limits].map(d=>parameterHtml(s,d)).join('')}</section>`
  +`<section class="study-results"><h2>${tr('Kết quả','結果','Results')}</h2>${head}${outputs}${requirementHtml(s)}${level}${assumptions}${digest}</section></div>`
  +`${measureHtml(s)}${problemsHtml('study-problems',problemWord(),[...result.problems,...s.designProblems])}${s.ladderHtml}</div>`;
}
