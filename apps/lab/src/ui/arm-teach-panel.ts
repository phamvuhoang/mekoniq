import {tr} from '../i18n';
import {composeProgramSet,isArmProgramSet,jogPayload,refusalLabel,teachKeyAction,type JogMode,type ProgramStep} from '../armcell/teach';
import {backendReasons} from '../scenarios/preflight';
import {presetById} from '../scenarios/catalog';
import {requestForPreset,TwinRuntimeError,type ActionKind,type TwinRuntime,type RunView,type TwinHealth} from '../scenarios/controls';
import type {ArmProgramSetV1,ArmTaskReportV1} from '../shared/navigation2d';
import {esc} from './icons';
import {ArmTeachSample} from './arm-teach-sample';

const simulation=()=>tr('Tay máy mô phỏng. Đây không phải cách dạy một tay máy thật.','シミュレーションのアームです。実機のティーチング方法ではありません。','Simulated arm. This is not how a real arm is taught.');
const text=(id:string,value:string)=>{const node=document.getElementById(id);if(node)node.textContent=value;};
const levels=[.001,.005,.01,.025,.05];
export class ArmTeachPanel{
 private sample:ArmTeachSample;
 private health:TwinHealth|null=null;
 private healthKey='';
 private view:RunView|null=null;
 private replay:ArmTaskReportV1['replay'];
 private replaying=false;
 private preset='arm-teach-mock';
 private mode:JogMode='joint';
 private joint=0;
 private level=0;
 private opening=.03;
 private name='point-1';
 private program='demo';
 private waypoint='';
 private stepAction='';
 private steps:ProgramStep[]=[];
 private previousTeaching:RunView|null=null;
 private holdEpoch=0;
 private heldKey='';
 private projectKey='';
 private projectProgram:ArmProgramSetV1|null=null;
 private importRevision=0;
 private imported:ArmProgramSetV1|null=null;
 private installed=false;
 private suspended=false;
 private activeCommand:string|null=null;
 private stopAfterJog=false;
 private stepping:Promise<void>|null=null;
 private timer:ReturnType<typeof setTimeout>|undefined;
 private hold:ReturnType<typeof setInterval>|undefined;
 private fault={action:'',code:''};
 constructor(private render:()=>void,private rt:TwinRuntime,private download:(name:string,data:string)=>void){this.sample=new ArmTeachSample(render);}
 private get running(){return this.view?.run.status==='running';}
 private get teach(){return this.view?.armTask?.teach;}
 private get available(){return this.rt.paired&&this.health?.capabilities?.includes('arm_teach_v1')&&!backendReasons(presetById(this.preset)!,this.health).length;}
 private button(action:string,label:string,disabled=false){return `<button type="button" class="button quiet" data-action="${action}" ${disabled?'disabled':''}>${esc(label)}</button><span aria-live="polite" data-teach-error="${action}">${this.fault.action===action?esc(refusalLabel(this.fault.code)):''}</span>`;}
 private get draftView(){return this.teach?.waypoints.length?this.view:this.previousTeaching??this.view;}
 private editor(){
  const t=this.teach;if(!t)return '';
  const b=this.button.bind(this),points=this.draftView?.armTask?.teach?.waypoints??[],motion=tr('Di chuyển','移動','Move'),grip=tr('Gắp','把持','Grip'),release=tr('Nhả','解放','Release');
  const btn=(a:string,l:string)=>b(a,l,!this.running||this.replaying);
  const jogs=this.mode==='joint'?['minus','plus']:['x','y','z'].flatMap(k=>[k,'turn-'+k].flatMap(d=>[d+'-minus',d+'-plus']));
  return `<section aria-label="${motion}"><p id="teach-observed"></p><ul id="teach-jobs"></ul>
  <label>${tr('Chế độ','モード','Mode')} <select id="teach-mode"><option value="joint">${tr('Khớp','関節','Joint')}</option><option value="tcp" ${this.mode==='tcp'?'selected':''}>TCP</option></select></label>
  <label>${tr('Khớp','関節','Joint')} <select id="teach-joint">${levels.concat(0).map((_,i)=>`<option value="${i}" ${this.joint===i?'selected':''}>${i+1}</option>`).join('')}</select></label>
  <div>${btn('teach-smaller','[ −')} <output>${levels[this.level]} rad · ${Number((levels[this.level]!/5).toFixed(4))} m</output> ${btn('teach-larger','] +')}</div>
  <p>${jogs.map(j=>btn('teach-jog-'+j,(this.mode==='joint'?'J'+(this.joint+1)+' ':'TCP ')+j.replace('turn-', '↻ ').replace('minus','−').replace('plus','+'))).join(' ')}</p>
  <label>${tr('Độ mở khi kẹp (m)','把持開度 (m)','Grip opening (m)')} <input id="teach-opening" type="range" min="0" max="0.0889" step="0.0001" value="${this.opening}"></label> ${btn('teach-close',grip)} ${btn('teach-open',tr('Mở kẹp','開く','Open gripper'))}
  <p>${btn('teach-stop',tr('Dừng','停止','Stop'))} ${btn('teach-reset',tr('Đặt lại','リセット','Reset'))} ${btn('teach-reconcile',tr('Xác nhận trạng thái','状態を確認','Reconcile'))}</p>
  <details><summary>${tr('Phím điều khiển','キー操作','Keyboard controls')}</summary><p>m · ${tr('đổi chế độ','モード切替','switch mode')} · 1–6 / ← → · TCP x: Q/A, y: W/S, z: E/D · Shift: ↻ · [ ] · O/C · Esc</p></details></section>
  <section><h3>${tr('Điểm dạy','教示点','Waypoints')}</h3>
  <label>${tr('Tên điểm','点の名前','Waypoint name')} <input id="teach-name" maxlength="32" value="${esc(this.name)}"></label>
  ${btn('teach-save',tr('Lưu điểm','点を保存','Save waypoint'))}
  <ul id="teach-points">${points.map(p=>`<li>${esc(p.name)} · ${p.measuredQ.map(x=>x.toFixed(3)).join(' ')} rad</li>`).join('')}</ul>
  </section><section><h3>${tr('Chương trình','プログラム','Program')}</h3><label>${tr('Tên chương trình','プログラム名','Program name')} <input id="teach-program" value="${esc(this.program)}"></label>
  <label>${tr('Điểm','点','Waypoint')} <select id="teach-waypoint">${points.map(p=>`<option ${this.waypoint===p.name?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
  <label>${tr('Hành động','動作','Action')} <select id="teach-step-action">${[['',motion],['grip',grip],['release',release]].map(([id,l])=>`<option value="${id}" ${this.stepAction===id?'selected':''}>${l}</option>`).join('')}</select></label>
  ${b('teach-add',tr('Thêm bước','ステップを追加','Add step'),!points.length||this.steps.length>=32)} ${b('teach-remove',tr('Xóa bước cuối','最後のステップを削除','Remove last step'),!this.steps.length)}
  <ol id="teach-steps">${this.steps.map(s=>`<li>${esc(s.waypoint)} · ${s.action==='grip'?grip:s.action==='release'?release:motion}</li>`).join('')}</ol>
  ${b('teach-run',tr('Chạy thử','試運転','Test run'),!points.length||!this.steps.length||!this.running||this.replaying)}
  ${b('teach-fresh-run',tr('Kết thúc ghi và chạy từ đầu','記録を終了して初期状態から試運転','End recording and test from starting pose'),!points.length||!this.steps.length||!this.running||this.replaying)}
  ${b('teach-export',tr('Xuất JSON','JSONを書き出す','Export JSON'),!this.steps.length)}
  ${b('teach-store',tr('Lưu chương trình vào dự án','プロジェクトに保存','Save program to project'),!this.steps.length)}
  ${this.projectProgram?b('teach-restore',tr('Nạp từ dự án','プロジェクトから読み込む','Load from project')+' · '+this.projectProgram.id):''}
  <label>${tr('Nạp chương trình đã niêm phong','封印済みプログラムを読み込む','Load a sealed program')} <input type="file" id="teach-import" accept="application/json,.json"></label>
  ${b('teach-import-run',tr('Chạy chương trình đã nạp','読込済みのプログラムを実行','Run loaded program')+(this.imported?' · '+this.imported.id:''),!this.imported||!!this.activeCommand||!this.running||this.replaying)}
  </section>`;
 }
 html(){
  const b=this.button.bind(this);
  return `<section class="panel arm-teach" data-testid="arm-teach"><h2>${tr('Dạy','教示','Teach')}</h2><p>${simulation()}</p>
  ${!this.rt.paired?`<label>${tr('Mã ghép nối','ペアリングコード','Pairing code')} <input type="password" id="teach-code" autocomplete="off"></label> ${b('teach-pair',tr('Ghép nối','ペアリング','Pair'))}`:''}
  <label>${tr('Mô phỏng','シミュレータ','Simulator')} <select id="teach-preset" ${this.running?'disabled':''}>${['mock','mujoco'].map(s=>`<option value="arm-teach-${s}" ${this.preset==='arm-teach-'+s?'selected':''}>${s==='mock'?'Mock':'MuJoCo'}</option>`).join('')}</select></label>
  ${b('teach-start',tr('Mở phiên','セッション開始','Start session'),!this.available||!!this.running)} ${this.view?b('teach-end',tr('Kết thúc ghi','記録を終了','End recording'),!this.running||this.replaying):''}
  ${this.view?`<p id="teach-session">${esc(this.view.run.scenarioId)} · ${esc(this.view.run.id)}</p>`:''}
  ${this.editor()}${this.view?b('teach-replay',tr('Phát lại','再生','Replay'),this.replaying):''}
  <p data-testid="teach-replay-result" style="overflow-wrap:anywhere">${this.replay?esc((this.replay.match&&this.replay.mode==='exact'?tr('Trùng digest','ダイジェスト一致','Digest match'):this.replay.match?tr('Trong dung sai','許容範囲内','Within tolerance'):tr('Sai khác','不一致','Mismatch'))+' · '+this.replay.ticks+' · '+this.replay.stateDigest):''}</p>
  <p role="status" id="teach-runtime-error">${this.fault.action==='step'?esc(refusalLabel(this.fault.code)):''}</p>${this.sample.html()}</section>`;
 }
 private paint(){
  if(!this.installed||!this.view)return;
  const t=this.teach;text('teach-observed',`Tick ${this.view.tick} · q (rad): ${t?.measuredQ.map(q=>q.toFixed(4)).join(' · ')??''} · ${t?.jog.active?'…':'✓'}`);
  const list=document.getElementById('teach-jobs');if(list)list.innerHTML=(this.view.armTask?.jobs??[]).map(j=>'<li>'+esc([j.jobId,j.program,j.status,j.reasonCode].filter(Boolean).join(' · '))+'</li>').join('');
 }
 private stopHold=()=>{this.holdEpoch++;this.heldKey='';clearInterval(this.hold);this.hold=undefined;};
 private pause=()=>{this.stopHold();this.suspended=true;clearTimeout(this.timer);};
 private resume=()=>{this.suspended=document.hidden;this.schedule();};
 private visible=()=>document.hidden?this.pause():this.resume();
 private pointer=(e:PointerEvent)=>{
  const a=(e.target as HTMLElement).closest<HTMLButtonElement>('[data-action^="teach-jog-"]');if(!a||a.disabled||e.button!==0)return;
  this.stopHold();const action=a.dataset.action!;const epoch=this.holdEpoch;this.click(action,epoch);this.hold=setInterval(()=>this.click(action,epoch),140);
 };
 private keyboard=(e:KeyboardEvent)=>this.key(e,e.type==='keydown');
 private capture=(e:Event)=>{const input=e.target as HTMLInputElement;if(['teach-name','teach-program','teach-opening'].includes(input.id))this.change(input.id,input.value);};
 mounted(){
  if(!this.installed){this.installed=true;this.suspended=document.hidden;window.addEventListener('keydown',this.keyboard);window.addEventListener('keyup',this.keyboard);window.addEventListener('blur',this.pause);window.addEventListener('focus',this.resume);
   window.addEventListener('pointerdown',this.pointer);window.addEventListener('pointerup',this.stopHold);window.addEventListener('pointercancel',this.stopHold);document.addEventListener('visibilitychange',this.visible);document.addEventListener('input',this.capture);}
  try{const project='mekoniq-arm-teach:'+String(localStorage.getItem('mekoniq-active-project')??'arm-cell-v1');
   if(project!==this.projectKey){this.projectKey=project;const stored:unknown=JSON.parse(localStorage.getItem(project)??'null');this.projectProgram=isArmProgramSet(stored)?stored:null;}
  }catch{this.projectProgram=null;}
  const identity=this.rt.paired?[this.rt.target?.base,this.rt.sessionGeneration].join('|'):'';
  if(this.healthKey!==identity){this.healthKey=identity;this.health=null;if(identity)void this.rt.health().then(h=>{if(this.healthKey===identity){this.health=h;this.render();}},()=>{this.healthKey='';});}
  this.sample.mounted();this.paint();this.schedule();
 }
 unmounted(){
  if(!this.installed)return;this.installed=false;this.pause();this.sample.unmounted();
  window.removeEventListener('keydown',this.keyboard);window.removeEventListener('keyup',this.keyboard);window.removeEventListener('blur',this.pause);window.removeEventListener('focus',this.resume);
  window.removeEventListener('pointerdown',this.pointer);window.removeEventListener('pointerup',this.stopHold);window.removeEventListener('pointercancel',this.stopHold);document.removeEventListener('visibilitychange',this.visible);document.removeEventListener('input',this.capture);
 }
 private schedule(){
  clearTimeout(this.timer);
  if(this.installed&&!this.suspended&&!this.activeCommand&&!this.stepping&&this.running)this.timer=setTimeout(()=>{this.stepping=this.step().finally(()=>{this.stepping=null;this.schedule();});},12);
 }
 private async step(){
  try{await this.act('step',{ticks:5,pace:{factor:1}});this.paint();
   if(!this.running){if(this.replaying)this.replay=(await this.rt.report(this.view!.run.id)).armTask?.replay;this.render();}
  }catch(e){this.suspended=true;this.error('step',e);}
 }
 private async act(kind:ActionKind,payload:Record<string,unknown>={}){this.view=await this.rt.action(this.view!,kind,payload);}
 private error(action:string,e:unknown){const msg=e instanceof TwinRuntimeError?e.reasonCodes.at(-1)??e.code:e instanceof Error?e.message:String(e);
  this.fault={action,code:msg.replace(/^INVALID_STATE:/,'')};this.render();}
 private async command(action:string,task:()=>Promise<void>){
  if(this.activeCommand)return;this.activeCommand=action;clearTimeout(this.timer);
  try{await this.stepping;this.fault={action:'',code:''};await task();}catch(e){this.error(action,e);}finally{
   this.activeCommand=null;
   if(this.stopAfterJog){
    this.stopAfterJog=false;
    this.click('teach-stop');
   }
   if(this.installed)this.render();this.schedule();
  }
 }
 private async start(replayId?:string){
  const h=await this.rt.health(),p=presetById(this.preset)!;
  this.view=await this.rt.create({...requestForPreset(p),...replayId?{armTask:{replayOf:{runId:replayId}}}:{}},{sourceCommit:h.sourceCommit,schemaHash:h.schemaHash});this.replaying=!!replayId;this.replay=undefined;await this.act('start');
 }
 private sealed(){const source=this.draftView!;return this.rt.sealProgramSet!(composeProgramSet(source,source.armTask!.teach!.waypoints,{name:this.program,steps:this.steps},.5));}
 async file(file:File){
  const revision=++this.importRevision;
  this.imported=null;this.fault={action:'',code:''};this.render();
  try{
   if(file.size>65536)throw Error('TAUGHT_LIMIT');
   const doc:unknown=JSON.parse(await file.text());
   if(!isArmProgramSet(doc))throw Error('TAUGHT_SCHEMA_INVALID');
   if(revision===this.importRevision){this.imported=doc;this.render();}
  }catch(e){if(revision===this.importRevision)this.error('teach-import-run',e);}
 }
 key(e:KeyboardEvent,down:boolean){
  if(!down){if(this.heldKey===(e.code||e.key.toLowerCase()))this.stopHold();return;}
  if(!this.running||this.replaying||this.suspended)return;
  const a=teachKeyAction({...e,key:e.key,ctrlKey:e.ctrlKey,metaKey:e.metaKey,altKey:e.altKey,shiftKey:e.shiftKey,target:e.target as HTMLElement},!!document.querySelector('dialog[open]'));
  if(!a||e.repeat&&!a.startsWith('teach-jog-'))return;e.preventDefault();if(a.startsWith('teach-jog-')){if(this.heldKey!==(e.code||e.key.toLowerCase())){this.stopHold();this.heldKey=e.code||e.key.toLowerCase();}this.click(a,this.holdEpoch);}else this.click(a);
 }
 change(id:string,value:string){
  if(id==='teach-sample-tick')return this.sample.seek(Number(value));
  if(id==='teach-mode')this.mode=value as JogMode;else if(id==='teach-joint')this.joint=Number(value);else if(id==='teach-preset')this.preset=value;
  else if(id==='teach-name')this.name=value;else if(id==='teach-program')this.program=value;else if(id==='teach-waypoint')this.waypoint=value;else if(id==='teach-step-action')this.stepAction=value;else if(id==='teach-opening')this.opening=Number(value);
  if(id==='teach-mode'||id==='teach-joint'||id==='teach-preset')this.render();
 }
 click(a:string,holdEpoch?:number){
  if(a==='teach-sample')return void this.sample.open();
  if(a==='teach-pair'){const input=document.getElementById('teach-code') as HTMLInputElement;const code=input.value;input.value='';return void this.command(a,()=>this.rt.pair(code));}
  if(a==='teach-start')return void this.command(a,async()=>{await this.start();this.previousTeaching=null;this.steps=[];this.waypoint='';this.name='point-1';});
  if(!this.view)return;
  if(a==='teach-end')return void this.command(a,()=>this.act('cancel'));
  if(a==='teach-replay')return void this.command(a,async()=>{const id=this.view!.run.id;if(this.running)await this.act('cancel');await this.start(id);});
  if(a==='teach-mode'){this.mode=this.mode==='joint'?'tcp':'joint';return this.render();}
  if(a.startsWith('teach-joint-')){this.joint=Number(a.slice(-1));return this.render();}
  if(a==='teach-smaller'||a==='teach-larger'){this.level=Math.max(0,Math.min(4,this.level+(a==='teach-larger'?1:-1)));return this.render();}
  if(a==='teach-add'){const waypoint=this.waypoint||this.draftView?.armTask?.teach?.waypoints[0]?.name;if(waypoint&&this.steps.length<32)this.steps.push({waypoint,...this.stepAction?{action:this.stepAction as 'grip'|'release'}:{}});return this.render();}
  if(a==='teach-remove'){this.steps.pop();return this.render();}
  if(a==='teach-store')return void this.command(a,async()=>{const doc=await this.sealed();localStorage.setItem(this.projectKey,JSON.stringify(doc));this.projectProgram=doc;});
  if(a==='teach-restore'&&this.projectProgram){this.imported=this.projectProgram;return this.render();}
  if(a==='teach-export')return void this.command(a,async()=>{const doc=await this.sealed();this.download(doc.id+'.json',JSON.stringify(doc,null,2)+'\n');});
  if(!this.running||this.replaying)return;
  if(a==='teach-save')return void this.command(a,async()=>{const name=this.name;await this.act('saveWaypoint',{name});if(this.previousTeaching){this.previousTeaching=null;this.steps=[];}this.waypoint=name;this.name='point-'+(this.teach!.waypoints.length+1);});
  if(a==='teach-run'||a==='teach-fresh-run'||a==='teach-import-run')return void this.command(a,async()=>{const doc=a==='teach-import-run'?this.imported!:await this.sealed();if(a==='teach-fresh-run'){this.previousTeaching=this.draftView;await this.act('cancel');await this.start();
   // A running job blocks the fixture feed. Let the new cell place the cup before starting its pick.
   if(doc.programs[Object.keys(doc.programs)[0]!]!.steps.some(s=>s.action==='grip')){
    while(this.view!.tick<25&&this.installed&&!this.suspended)await this.act('step',{ticks:5,pace:{factor:1}});
    if(!this.installed||this.suspended||!this.view!.armTask?.props.some(p=>p.at==='support'))throw Error('TAUGHT_FEED_NOT_READY');
   }}await this.act('runTaught',{programSet:doc,program:Object.keys(doc.programs)[0]});});
  if(a==='teach-open'||a==='teach-close')return void this.command(a,()=>this.act('gripper',{openingM:a==='teach-open'?.0889:this.opening}));
  if(a==='teach-stop'){
   this.stopHold();
   if(this.activeCommand?.startsWith('teach-jog-')){this.stopAfterJog=true;return;}
  }
  if(a==='teach-stop'||a==='teach-reset')return void this.command(a,()=>this.act('injectFault',{faultId:a==='teach-stop'?'arm-stop':'arm-reset'}));
  if(a==='teach-reconcile')return void this.command(a,()=>this.act('reconcile',{subjectId:'arm-1'}));
  const increment=levels[this.level]!,payload=jogPayload(a,this.mode,this.joint,{jointRad:increment,linearM:increment/5,angularRad:increment});
  if(payload)void this.command(a,async()=>{
   if(!this.stopAfterJog&&this.installed&&!this.suspended&&(holdEpoch===undefined||holdEpoch===this.holdEpoch))await this.act('jog',payload);
  });
 }
}
