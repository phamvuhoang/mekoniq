import {tr} from '../i18n';
import {obj,optionalJson,rows,type BenchView} from './bench-record';
import type {PlotSeries} from '../ui/svg-plot';

const scalar=(x:unknown)=>typeof x==='number'&&Number.isFinite(x)?x:NaN;
type Row=Record<string,unknown>;
type Point=[number,number];
export async function* traceRows(parts:BenchView['parts'],paths:string[],kind:string){
 for(const path of paths.filter(p=>p.split('/').at(-1)?.startsWith(kind+'-')&&p.endsWith('.ndjson.gz')).sort()){
  const bytes=parts.get(path)!;
  const reader=new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream()).getReader();
  let rest='',size=0;
  try{
   for(;;){
    const {value,done}=await reader.read();if(done)break;
    size+=value.length;if(size>64*1024*1024)throw Error('TRACE_CHUNK_SIZE');
    const lines=(rest+value).split('\n');rest=lines.pop()!;
    for(const line of lines)if(line)yield obj(JSON.parse(line));
   }
   if(rest)yield obj(JSON.parse(rest));
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 }
}
export async function casePlot(view:BenchView,id:string){
 const item=view.acceptance.find(c=>c.id===id)!;
 if(item.session==='compare'){
  const data=comparison(view),trial=data.trials.find(t=>data.predictions.has(String(t.trialId)))??data.trials[0];
  return {series:trial?trialSeries(trial,data.predictions.get(String(trial.trialId))??[]):[],unit:'rad/s',limited:false};
 }
 const paths=item.artifacts.filter(p=>!item.session||p.startsWith(item.session+'/'));
 const sensor=id.startsWith('KSN'),gyro=sensor&&Number(id.slice(3))>=4;
 const kind=sensor?(gyro?'imu':'lidar'):'ticks',series=new Map<string,Point[]>();
 const append=(key:string,x:number,y:unknown)=>{let points=series.get(key);if(!points){points=[];series.set(key,points);}points.push([x,scalar(y)]);};
 let origin:number|undefined,count=0;
 for await(const row of traceRows(view.parts,paths,kind)){
  const ns=scalar(row.tMonoNs);if(!Number.isFinite(ns))continue;origin??=ns;const sec=(ns-origin)/1e9;
  if(gyro){const values=Array.isArray(row.gyroRadS)?row.gyroRadS:[];['X','Y','Z'].forEach((k,i)=>append(k,sec,values[i]));}
  else if(sensor){append('LiDAR',sec,row.speedDegS);}
  else{for(const axis of rows(row.feedback))if(typeof axis.axisId==='string')append(axis.axisId,sec,axis.velocityRadS);}
  // Bound interactive SVG size. The complete signed trace remains in the input directory.
  if(++count>=3000)break;
 }
 return {series:Array.from(series,([id,points])=>({id,label:id,points})),unit:gyro?'rad/s':sensor?'°/s':'rad/s',limited:count===3000};
}
export interface Scan {observed:Point[];expected:Point[]}
export async function firstScan(view:BenchView):Promise<Scan>{
 const item=view.acceptance.find(c=>c.id==='KSN02'&&c.status==='tested')??view.acceptance.find(c=>c.id==='KSN01'&&c.status==='tested');
 const observed:Point[]=[],expected:Point[]=[];
 if(!item)return {observed,expected};
 const detail=obj(optionalJson(view.parts,item.artifacts.find(p=>p.endsWith('/case.json'))??''));
 const prompt=rows(detail.prompts)[0],distance=prompt&&typeof prompt.answer==='string'?Number(prompt.answer):NaN;
 let lastAngle:number|undefined,firstAngle=0,total=0;
 for await(const row of traceRows(view.parts,item.artifacts,'lidar')){
  if(prompt&&Number(row.tick)<Number(prompt.answeredAt))continue;
  if(rows(detail.prompts)[1]&&Number(row.tick)>=Number(rows(detail.prompts)[1].askedAt))break;
  const points=row.points;if(!Array.isArray(points)||points.length<2)continue;
  const start=scalar(row.startDeg),end=scalar(row.endDeg);if(!Number.isFinite(start+end))continue;
  for(const [i,p] of points.entries()){
   const deg=(start+((end-start+360)%360)*i/(points.length-1))%360;
   if(lastAngle===undefined)firstAngle=deg;else total+=(deg-lastAngle+360)%360;
   lastAngle=deg;if(total>=360)return {observed,expected};
   const a=(firstAngle+total)*Math.PI/180,mm=Array.isArray(p)?scalar(p[0]):NaN;
   if(mm>0)observed.push([Math.cos(a)*mm/1000,Math.sin(a)*mm/1000]);
   // Only angles for which the forward ray meets the surveyed perpendicular wall.
   if(distance>0&&Math.cos(a)>0.05)expected.push([distance,distance*Math.tan(a)]);
  }
 }
 return {observed,expected};
}
export function comparison(view:BenchView){
 const read=(p:string)=>optionalJson(view.parts,'compare/'+p);
 const trials=rows(obj(read('dataset.json')).trials);
 const predictions=new Map<string,Row[]>();
 for(const p of view.parts.keys())if(/^compare\/channel-prediction-[^/]+\.json$/.test(p)){
  const doc=obj(optionalJson(view.parts,p));if(typeof doc.id==='string')predictions.set(doc.id,rows(doc.prediction));
 }
 return {trials,predictions,residuals:rows(obj(read('residuals.json')).byCondition),distances:rows(read('reaction-distance.json')),status:obj(read('residuals.json')).status};
}
export function trialSeries(trial:Row,prediction:Row[]):PlotSeries[]{
 const times=Array.isArray(trial.timesNs)?trial.timesNs:[],channels=obj(trial.channels);
 const trace=(key:string)=>times.map((t,i):Point=>[scalar(t)/1e9,scalar(Array.isArray(channels[key])?channels[key][i]:null)]);
 const model=(key:string)=>prediction.map((r):Point=>[scalar(r.timeNs)/1e9,scalar(r[key])]);
 return [{id:'command',label:tr('Lệnh','指令','Command'),points:trace('command')},{id:'encoder',label:tr('Phản hồi','応答','Feedback'),points:trace('encoder')},
  {id:'nominal',label:tr('Danh định','公称','Nominal'),points:model('nominalRadS'),dashed:true},{id:'fitted',label:tr('Ước lượng','推定','Fitted'),points:model('fittedRadS'),dashed:true}];
}
