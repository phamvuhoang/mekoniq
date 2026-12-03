// R7.1 assembly guide (spec 5.3): sub-assemblies in MBOM order, the final assembly last; a sub-assembly that consumes wire lines gets one numbered step per netlist wire.
// What has no source (tightening torque, thread locker, tools) is listed as missing, never left silently blank.
import {LIMIT} from '../electrical/documents';
import type {NetlistV1} from '../electrical/contracts';
import {cmp,type EbomLine,type MbomPlanV1} from './contracts';
import {subassembliesOf} from './mbom';

const md=(s:string)=>s.replace(/\|/g,'\\|').replace(/\r?\n/g,' ');
const SAFETY='⚠ người có chuyên môn kiểm trước khi cấp điện / checked by a qualified person before power-on';

export function renderAssemblyGuide(input:{ebom:readonly EbomLine[];mbom:MbomPlanV1;assignment:ReadonlyMap<string,string>;netlist:NetlistV1}):string{
 const {ebom,mbom,assignment,netlist}=input,nets=new Map(netlist.nets.map(n=>[n.id,n]));
 // each netlist wire is one numbered step, under the sub-assembly that consumes its EBOM wire line (bom.ts groups wires as wire/<csa>mm2:<colour>)
 const numbered=[...netlist.wires].sort((a,b)=>cmp(a.id,b.id)).map((w,i)=>({w,line:`wire/${w.csaMm2}mm2:${w.colour}`,step:`W-${String(i+1).padStart(3,'0')}`}));
 const out=[LIMIT,'',`# Hướng dẫn lắp / Assembly guide — ${mbom.id}@${mbom.revision}`,''];
 for(const s of subassembliesOf(mbom)){
  const lines=ebom.filter(l=>assignment.get(l.ebomLineId)===s.id);
  out.push(`## ${s.id} — ${md(s.label.vi)} / ${md(s.label.en)}`,'','| EBOM | Mã / Part | SL / Qty |','|---|---|---|',...lines.map(l=>`| \`${l.ebomLineId}\` | ${md(l.partNumber??'—')} | ${l.qty} |`),'');
  for(const st of s.steps)out.push(`### ${st.id}`,'',md(st.text.vi),'',md(st.text.en),'',`_${st.labourMinutes.value} min (${st.labourMinutes.source.kind}: ${md(st.labourMinutes.source.locator)})_`,'');
  const wires=numbered.filter(x=>assignment.get(x.line)===s.id);
  if(wires.length){
   out.push('### Dây / Wires','','| Bước / Step | Dây / Wire | Từ / From | Tới / To | mm² | Màu / Colour | Dài / Length | |','|---|---|---|---|---|---|---|---|');
   for(const {w,step} of wires){
    const n=nets.get(w.netId),flag=n&&(n.kind==='safety'||n.reviewRequired)?SAFETY:'';
    out.push(`| ${step} | \`${md(w.id)}\` | ${md(`${w.from.deviceId}.${w.from.pin}`)} | ${md(`${w.to.deviceId}.${w.to.pin}`)} | ${w.csaMm2} | ${md(w.colour)} | ${w.lengthM?`${w.lengthM.value} m`:'chưa xác định / unknown'} | ${flag} |`);
   }
   out.push('');
  }
 }
 const safety=netlist.nets.filter(n=>n.kind==='safety').sort((a,b)=>cmp(a.id,b.id));
 if(safety.length)out.push('### Chuỗi an toàn / Safety chain','','Công cụ không phân bổ hay tự đấu chuỗi an toàn; đấu theo thiết kế an toàn đã được người có chuyên môn duyệt. / The tool never allocates or wires the safety chain; wire it from a safety design reviewed by a qualified person.','',
  ...safety.map(n=>`- \`${md(n.id)}\`: ${n.nodes.map(x=>md(`${x.deviceId}.${x.pin}`)).join(', ')} ${SAFETY}`),'');
 out.push('## Chưa có dữ liệu / No data','','- Mô-men siết / Tightening torque','- Keo khóa ren / Thread locker','- Dụng cụ / Tools','');
 out.push('## Khoảng trống đã biết / Known gaps','',...(mbom.knownGaps.length?mbom.knownGaps.map(g=>`- \`${g.ebomLineId}\`: ${md(g.text.vi)} / ${md(g.text.en)}`):['- none']),'',LIMIT,'');
 return out.join('\n');
}
