import {describe,expect,test} from 'vitest';
import {LIMIT} from '../../packages/lab-runtime/src/engineering/electrical/documents';
import {buildEbom} from '../../packages/lab-runtime/src/engineering/manufacturing/ebom';
import {checkMbom} from '../../packages/lab-runtime/src/engineering/manufacturing/mbom';
import {renderAssemblyGuide} from '../../packages/lab-runtime/src/engineering/manufacturing/guide';
import {hwbCandidate,refMbom,refTree} from '../support/manufacturing';

const guide=async()=>{
 const {bundle}=await hwbCandidate(),tree=await refTree(),mbom=await refMbom(),ebom=buildEbom(tree,bundle,mbom.realisedBy).lines,{assignment}=checkMbom(mbom,tree,bundle,ebom);
 return {text:renderAssemblyGuide({ebom,mbom,assignment,netlist:bundle.netlist}),bundle};
};

describe('assembly guide',()=>{
 test('one step per wire',async()=>{
  const {text,bundle}=await guide(),rows=text.match(/^\| W-\d{3} \|.*$/gm)??[];
  expect(rows).toHaveLength(bundle.netlist.wires.length);
  for(const w of bundle.netlist.wires)expect(rows.filter(r=>r.includes(`\`${w.id}\``))).toHaveLength(1);
 });
 test('safety wires are flagged',async()=>{
  const {bundle}=await hwbCandidate(),tree=await refTree(),mbom=await refMbom(),ebom=buildEbom(tree,bundle,mbom.realisedBy).lines,{assignment}=checkMbom(mbom,tree,bundle,ebom);
  const w0=bundle.netlist.wires[0]!,netlist={...bundle.netlist,nets:bundle.netlist.nets.map(n=>n.id===w0.netId?{...n,kind:'safety' as const}:n)};
  const text=renderAssemblyGuide({ebom,mbom,assignment,netlist});
  for(const w of bundle.netlist.wires){const row=text.split('\n').find(r=>r.includes(`\`${w.id}\``))!;expect(row.includes('⚠')).toBe(w.netId===w0.netId);}
 });
 test('safety nets the tool does not wire are listed for a qualified person',async()=>{
  const {text,bundle}=await guide(),safety=bundle.netlist.nets.filter(n=>n.kind==='safety');
  expect(safety.map(n=>n.id)).toEqual(['safety/req-estop-contactor']);
  const section=text.slice(text.indexOf('### Chuỗi an toàn / Safety chain'));
  expect(section).toContain('`safety/req-estop-contactor`');expect(section).toContain('⚠');
 });
 test('every sub-assembly in plan order, final assembly last',async()=>{
  const {text}=await guide(),heads=[...text.matchAll(/^## (SA-\d\d-[a-z]+|FA) /gm)].map(m=>m[1]);
  expect(heads).toEqual(['SA-10-frame','SA-20-drive','SA-30-electrical','SA-40-tray','FA']);
  expect(text).toContain('## Chưa có dữ liệu / No data');expect(text).toContain('LiDAR chưa có trong thiết kế điện HW-B');
 });
 test('limit lines',async()=>{const {text}=await guide();expect(text.startsWith(LIMIT+'\n')).toBe(true);expect(text.endsWith(LIMIT+'\n')).toBe(true);});
 test('deterministic',async()=>expect((await guide()).text).toBe((await guide()).text));
});

test('wires split across sub-assemblies still get one step each',async()=>{
 const {bundle}=await hwbCandidate(),tree=await refTree(),mbom=structuredClone(await refMbom());
 const sa30=mbom.subassemblies.find(s=>s.id==='SA-30-electrical')!;sa30.consumes=sa30.consumes.filter(c=>!('ebomLinePrefix' in c));
 sa30.consumes.push({ebomLinePrefix:'wire/0.'});mbom.finalAssembly.consumes.push({ebomLinePrefix:'wire/2.5'});
 const ebom=buildEbom(tree,bundle,mbom.realisedBy).lines,{assignment,problems}=checkMbom(mbom,tree,bundle,ebom);expect(problems).toEqual([]);
 const text=renderAssemblyGuide({ebom,mbom,assignment,netlist:bundle.netlist});
 for(const w of bundle.netlist.wires)expect(text.split('\n').filter(r=>r.includes(`\`${w.id}\``))).toHaveLength(1);
 expect(text.match(/^\| W-001 \|/gm)).toHaveLength(1);expect(text.match(/### Chuỗi an toàn/g)).toHaveLength(1);
 const fa=text.slice(text.indexOf('## FA '));expect(bundle.netlist.wires.filter(w=>w.csaMm2===2.5).every(w=>fa.includes(`\`${w.id}\``))).toBe(true);
});
