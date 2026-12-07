import {tr} from '../i18n';
import {fetchStatic,validEntry,verifySample,type SampleEntry} from '../reports/samples';
import {presetById} from '../scenarios/catalog';
import {defaultLayers} from '../twin/overlays';
import type {Held} from '../twin/store';
import type {Twin3d} from '../viewer/twin3d';
import {esc} from './icons';

interface Tick {tick:number;command:{actionId:string;kind:string}|null;state:{q:number[];gripperOpeningM:number}}
interface Result {match:boolean;ticks:number;stateDigest:string;of:{manifestSha256:string}}
interface Sample {ticks:Tick[];result:Result;runId:string}
const decode=(bytes:Uint8Array)=>new TextDecoder().decode(bytes);

async function readSample():Promise<Sample>{
 const entries=JSON.parse(decode(await fetchStatic('samples/catalog.json'))) as SampleEntry[];
 const entry=entries.find(e=>e.id==='arm-teach-replay');
 if(!validEntry(entry))throw Error('SAMPLE_UNAVAILABLE');
 const files=new Map<string,Uint8Array>();
 const verified=await verifySample(entry,async path=>{
  const b=await fetchStatic(path);files.set(path,b);return b;
 });
 if(!verified.ok)throw Error('SAMPLE_HASH_MISMATCH: '+verified.mismatched.join(', '));
 const base=entry.manifest.slice(0,entry.manifest.lastIndexOf('/')+1);
 const bytes=(path:string)=>{const b=files.get(base+path);if(!b)throw Error('SAMPLE_HASH_MISMATCH: '+path);return b;};
 const manifest=JSON.parse(decode(bytes('manifest.json'))) as {files:{path:string;sha256:string}[]};
 const record=JSON.parse(decode(bytes('record/manifest.json'))) as {identity:{runId:string};chunks:{path:string}[];stateDigest:string;coverage:{lastTick:number}};
 const result=JSON.parse(decode(bytes('replay-result.json'))) as Result;
 if(result.of.manifestSha256!==manifest.files.find(f=>f.path==='record/manifest.json')?.sha256||result.stateDigest!==record.stateDigest||!result.match)throw Error('SAMPLE_REPLAY_MISMATCH');
 const ticks:Tick[]=[];
 for(const chunk of record.chunks){
  const compressed=new Blob([Uint8Array.from(bytes('record/'+chunk.path))]).stream();
  const text=await new Response(compressed.pipeThrough(new DecompressionStream('gzip'))).text();
  for(const line of text.trimEnd().split('\n'))ticks.push(JSON.parse(line) as Tick);
 }
 if(!ticks.length||ticks.length!==result.ticks||ticks.length!==record.coverage.lastTick||ticks.some((t,i)=>t.tick!==i+1))throw Error('SAMPLE_RECORD_GAP');
 return {ticks,result,runId:record.identity.runId};
}

export class ArmTeachSample {
 private sample?:Sample;
 private index=0;
 private error='';
 private pending=false;
 private epoch=0;
 private viewer:Twin3d|null=null;
 private mounting=false;
 private noWebGL=false;
 constructor(private rerender:()=>void){}
 async open(){
  if(this.pending)return;
  const epoch=++this.epoch;
  this.pending=true;this.error='';this.sample=undefined;this.index=0;this.noWebGL=false;
  this.viewer?.dispose();this.viewer=null;this.rerender();
  try{const sample=await readSample();if(epoch===this.epoch)this.sample=sample;}
  catch(e){if(epoch===this.epoch)this.error=(e as Error).message;}
  finally{if(epoch===this.epoch){this.pending=false;this.rerender();this.mounted();}}
 }
 seek(tick:number){
  if(!this.sample||!Number.isInteger(tick))return;
  this.index=Math.max(0,Math.min(this.sample.ticks.length-1,tick-1));
  const state=this.sample.ticks[this.index]!;
  document.querySelectorAll<HTMLElement>('[data-testid="teach-sample-joints"] td').forEach((td,i)=>{td.textContent=String(state.state.q[i]);});
  const label=document.querySelector('#teach-recorded-tick');if(label)label.textContent=String(state.tick);
  this.paint();
 }
 private paint(){
  if(!this.viewer||!this.sample)return;
  const preset=presetById('arm-mock')!,id=preset.project.entities.find(e=>e.kind==='arm')!.id;
  const tick=this.sample.ticks[this.index]!,pose={jointsRad:tick.state.q,gripperOpeningM:tick.state.gripperOpeningM};
  const observed:Held={schemaVersion:2,runId:this.sample.runId,entityId:id,providerId:'mock_arm',bootId:this.sample.runId,seq:String(tick.tick),simTimeNs:null,receivedMonotonicNs:'0',receivedAtMs:0,epochResetAtMs:null,observedAt:null,frameId:'arm_base',origin:'mock',quality:'valid',reasonCodes:[],commanded:null,observed:pose,estimated:null,causationId:null};
  this.viewer.update({preset,view:null,report:null,samples:{[id]:observed},nowMs:0},{view:'3d',layers:defaultLayers(),selected:null},{arms:{[id]:pose},bodies:{}});
 }
 mounted(){
  const host=document.querySelector<HTMLElement>('[data-testid="teach-sample-stage"]');
  if(!host||!this.sample)return;
  const slider=document.querySelector<HTMLInputElement>('#teach-sample-tick');
  if(slider)slider.oninput=()=>this.seek(Number(slider.value));
  if(this.viewer){this.viewer.attach(host);this.paint();return;}
  if(this.mounting||this.noWebGL)return;
  this.mounting=true;const epoch=this.epoch;
  void import('../viewer/twin3d').then(({mountTwin3d})=>{
   if(epoch!==this.epoch)return;
   const node=document.querySelector<HTMLElement>('[data-testid="teach-sample-stage"]');if(!node)return;
   const fallback=()=>{this.noWebGL=true;this.viewer?.dispose();this.viewer=null;this.rerender();};
   this.viewer=mountTwin3d(node,()=>{},fallback);
   if(!this.viewer){fallback();return;}
   this.paint();this.viewer.fit('arm-1');
  }).finally(()=>{this.mounting=false;});
 }
 unmounted(){this.epoch++;this.pending=false;this.viewer?.dispose();this.viewer=null;}
 html(){
  const button=`<button class="button quiet" data-action="teach-sample" ${this.pending?'disabled':''}>${tr('Mở mẫu dạy offline','オフライン教示サンプルを開く','Open offline teaching sample')}</button>`;
  if(this.error)return button+`<p role="alert" data-testid="teach-sample-error">${esc(this.error)}</p>`;
  if(!this.sample)return button;
  const {ticks,result}=this.sample,t=ticks[this.index]!;
  const commands:{first:number;last:number;actionId:string;kind:string}[]=[];
  for(const row of ticks){
   if(!row.command)continue;
   const previous=commands.at(-1);
   if(previous?.actionId===row.command.actionId&&previous.last===row.tick-1)previous.last=row.tick;
   else commands.push({first:row.tick,last:row.tick,...row.command});
  }
  return button+`<section data-testid="teach-sample-view"><h3>${tr('Bản ghi tay máy mock','モックアーム記録','Mock arm recording')}</h3>
   <p data-testid="teach-sample-result">${tr('Kết quả phát lại (áp lại đích) do runtime tính','再生結果（目標の再適用）はランタイムが計算','Replay result (targets re-applied), computed by the runtime')} · match · ${result.ticks} ticks · <code style="overflow-wrap:anywhere">${esc(result.stateDigest)}</code></p>
   <label for="teach-sample-tick">${tr('Xem lại trạng thái đã ghi','記録済み状態の表示','Viewing recorded states')}</label>
   <input id="teach-sample-tick" type="range" min="1" max="${ticks.length}" value="${t.tick}"> tick <output id="teach-recorded-tick" for="teach-sample-tick">${t.tick}</output>
   <div data-testid="teach-sample-stage" style="height:clamp(12rem,32vh,22rem)">${this.noWebGL?tr('3D không khả dụng','3D表示は利用できません','3D unavailable'):''}</div>
   <div style="overflow-x:auto"><table data-testid="teach-sample-joints"><caption>${tr('Góc khớp (rad)','関節角度 (rad)','Joint angles (rad)')}</caption><thead><tr>${t.state.q.map((_,i)=>`<th>J${i+1}</th>`).join('')}</tr></thead><tbody><tr>${t.state.q.map(q=>`<td>${q}</td>`).join('')}</tr></tbody></table></div>
   <table data-testid="teach-sample-commands"><caption>${tr('Lệnh đã ghi','記録されたコマンド','Recorded commands')}</caption><thead><tr><th>Tick</th><th>${tr('Lệnh','コマンド','Command')}</th></tr></thead><tbody>${commands.map(t=>`<tr><td>${t.first===t.last?t.first:t.first+'–'+t.last}</td><td>${esc(t.kind)} · ${esc(t.actionId)}</td></tr>`).join('')}</tbody></table></section>`;
 }
}
