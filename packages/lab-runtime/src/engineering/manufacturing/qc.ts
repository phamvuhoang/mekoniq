// R7.1 end-of-line QC template (spec 5.4): eleven groups, items generated from the design, never a static list. A limit exists only with a source; a device rating is
// printed as a reference, never turned into an acceptance limit. Safety items are always blocked_external (G-SAFE1): no machine ever marks them passed.
import {LIMIT} from '../electrical/documents';
import type {DeviceProfileV1,ElectricalBundleV1,ElectricalDesignV1} from '../electrical/contracts';
import {cmp,sealMfg,type QcItem,type QcTemplateV1,type Text} from './contracts';

const csvCell=(v:unknown)=>{const s=v===null||v===undefined?'':String(v);return /[",\r\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;};
const md=(s:string)=>s.replace(/\|/g,'\\|').replace(/\r?\n/g,' ');
const item=(templateKey:string,group:number,text:Text,o:Partial<QcItem>={}):QcItem=>({templateKey,templateRevision:1,group,text,measure:'pass_fail',unit:null,lowLimit:null,highLimit:null,
 limitSource:'missing',reference:null,instrument:null,requiresAttachment:false,safety:false,status:'open',...o});

export function buildQcTemplate(input:{bundle:ElectricalBundleV1;design:ElectricalDesignV1;profiles:ReadonlyMap<string,DeviceProfileV1>;candidateManifestSha256:string}):QcTemplateV1{
 const {bundle,design,profiles}=input,items:QcItem[]=[],by=<T>(xs:readonly T[],k:(x:T)=>string)=>[...xs].sort((a,b)=>cmp(k(a),k(b)));
 const rating=new Map<string,[number,number]>();
 for(const l of bundle.bom.lines)if(l.voltageRangeV)for(const id of l.instanceIds)rating.set(id,l.voltageRangeV);
 for(const d of by(design.devices,d=>d.id))items.push(item(`identity/${d.id}`,1,{vi:`Ghi serial và firmware của ${d.id}`,en:`Record the serial number and firmware of ${d.id}`},{requiresAttachment:true}));
 for(const w of by(bundle.netlist.wires,w=>w.id))items.push(item(`harness/continuity/${w.id}`,2,{vi:`Thông mạch ${w.from.deviceId}.${w.from.pin} → ${w.to.deviceId}.${w.to.pin}`,en:`Continuity ${w.from.deviceId}.${w.from.pin} → ${w.to.deviceId}.${w.to.pin}`},{instrument:'multimeter'}));
 for(const d of by(design.devices,d=>d.id)){
  const rated=profiles.get(d.id)?.ioPoints.find(p=>p.pointId==='RATED')?.electrical.maxCurrentA?.value;
  if(rated!==undefined)items.push(item(`harness/fuse/${d.id}`,2,{vi:`Cầu chì ${d.id} đúng định mức ${rated} A của thiết kế`,en:`Fuse ${d.id} matches the design rating of ${rated} A`}));
 }
 for(const r of by(design.power,r=>r.railId)){
  const ids=[r.source.deviceId,...r.feeds.map(f=>f.to.deviceId)],ratings=ids.flatMap(id=>{const v=rating.get(id);return v?[`${id} ${v[0]}–${v[1]} V`]:[];});
  items.push(item(`power/${r.railId}/voltage`,3,{vi:`Điện áp thanh ${r.railId} khi cấp điện lần đầu`,en:`Voltage of ${r.railId} at first power-on`},
   {measure:'value',unit:'V',instrument:'multimeter',reference:`nominal ${r.nominalV} V; ratings: ${ratings.join(', ')||'none'}`}));
 }
 const safety={safety:true,status:'blocked_external' as const,reference:'G-SAFE1',requiresAttachment:true};
 for(const s of by(design.stopFunctions,s=>s.id))items.push(item(`safety/${s.id}`,4,{vi:`Chức năng dừng ${s.id}: do người có chuyên môn thử và ký`,en:`Stop function ${s.id}: tested and signed by a qualified person`},safety));
 for(const s of by(design.signals.filter(s=>s.role==='safety'),s=>s.id))items.push(item(`safety/signal/${s.id}`,4,{vi:`Tín hiệu an toàn ${s.id}: do người có chuyên môn kiểm và ký`,en:`Safety signal ${s.id}: checked and signed by a qualified person`},safety));
 for(const a of by(design.axes,a=>a.axisId)){
  items.push(item(`drive/${a.axisId}/direction`,5,{vi:`Chiều quay của ${a.axisId} đúng với lệnh`,en:`${a.axisId} turns in the commanded direction`}));
  items.push(item(`drive/${a.axisId}/encoder-sign`,5,{vi:`Dấu encoder của ${a.axisId} đúng chiều quay`,en:`${a.axisId} encoder sign matches the rotation`}));
 }
 items.push(item('calibration/track-width',6,{vi:'Bề rộng vết bánh đo từ bài quay tại chỗ',en:'Track width from the rotation run'},{measure:'value',unit:'m'}));
 items.push(item('calibration/wheel-radius',6,{vi:'Bán kính bánh đo từ bài chạy thẳng',en:'Wheel radius from the straight-line run'},{measure:'value',unit:'m'}));
 for(const s of by(design.signals.filter(s=>s.role!=='safety'),s=>s.id))items.push(item(`sensor/${s.id}`,7,{vi:`Tín hiệu ${s.id} (${s.role}) đổi trạng thái đúng`,en:`Signal ${s.id} (${s.role}) changes state correctly`}));
 items.push(item('battery/state-of-health',8,{vi:'Tình trạng pin',en:'Battery state of health'},{measure:'value',unit:'%'}));
 items.push(item('functional/test-course',9,{vi:'Chạy đường thử với tải định mức, có dừng trước vật cản',en:'Test course at rated payload, including an obstacle stop'}));
 items.push(item('burn-in/4h',10,{vi:'Chạy tải 4 giờ; ghi nhiệt độ lớn nhất và số lỗi',en:'Four-hour loaded burn-in; log maximum temperatures and fault count'}));
 items.push(item('release/sign-off',11,{vi:'Mọi mục bắt buộc đạt, sai khác đã ký, người xuất xưởng ký',en:'Every required item passed, deviations signed, released by a named person'},{requiresAttachment:true}));
 return sealMfg<QcTemplateV1>({schemaVersion:1,documentType:'qc-template',id:'qc-'+design.id,revision:1,candidateManifestSha256:input.candidateManifestSha256,items});
}

const HEADER=['templateKey','group','measure','unit','lowLimit','highLimit','limitSource','instrument','safety','status','reference','text_vi','text_en'];
const src=(i:QcItem)=>i.limitSource==='missing'?'missing':`${i.limitSource.kind}: ${i.limitSource.locator}`;
export const renderQcCsv=(t:QcTemplateV1)=>[HEADER.join(','),...t.items.map(i=>[i.templateKey,i.group,i.measure,i.unit,i.lowLimit,i.highLimit,src(i),i.instrument,i.safety,i.status,i.reference,i.text.vi,i.text.en].map(csvCell).join(','))].join('\n')+'\n';
export const renderQcMarkdown=(t:QcTemplateV1)=>[LIMIT,'',`# Checklist QC cuối dây chuyền / End-of-line QC — ${t.id}`,'',
 '| Nhóm / Group | Mục / Item | Đo / Measure | Giới hạn / Limits | Nguồn giới hạn / Limit source | Trạng thái / Status |','|---|---|---|---|---|---|',
 ...t.items.map(i=>`| ${i.group} | \`${md(i.templateKey)}\` ${md(i.text.vi)} / ${md(i.text.en)}${i.reference?` (${md(i.reference)})`:''} | ${i.measure}${i.unit?` [${i.unit}]`:''} | ${i.lowLimit??'—'} … ${i.highLimit??'—'} | ${md(src(i))} | ${i.status}${i.safety?' ⚠':''} |`),
 '',LIMIT,''].join('\n');
