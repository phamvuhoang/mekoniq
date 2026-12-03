import {describe,expect,test} from 'vitest';
import {buildQcTemplate,renderQcCsv,renderQcMarkdown} from '../../packages/lab-runtime/src/engineering/manufacturing/qc';
import {validateQcTemplate} from '../../packages/lab-runtime/src/engineering/manufacturing/contracts';
import {LIMIT} from '../../packages/lab-runtime/src/engineering/electrical/documents';
import {hwbCandidate} from '../support/manufacturing';

const qc=async()=>{const c=await hwbCandidate();return {t:buildQcTemplate({bundle:c.bundle,design:c.context.design,profiles:c.context.profiles,candidateManifestSha256:'e'.repeat(64)}),c};};

describe('QC template',()=>{
 test('one continuity item per wire',async()=>{
  const {t,c}=await qc();
  expect(new Set(t.items.filter(i=>i.templateKey.startsWith('harness/continuity/')).map(i=>i.templateKey.slice(19)))).toEqual(new Set(c.bundle.netlist.wires.map(w=>w.id)));
 });
 test('no limit without a source',async()=>{
  const {t}=await qc();
  for(const i of t.items)if(i.lowLimit!==null||i.highLimit!==null)expect(i.limitSource).not.toBe('missing');
  const rails=t.items.filter(i=>/^power\/.+\/voltage$/.test(i.templateKey));
  expect(rails.length).toBe(1);
  for(const r of rails){expect(r.limitSource).toBe('missing');expect(r.lowLimit).toBeNull();expect(r.reference).toMatch(/^nominal 24 V; ratings: .*V/);}
 });
 test('safety never passes',async()=>{
  const {t,c}=await qc(),safety=t.items.filter(i=>i.safety);
  expect(safety.every(i=>i.status==='blocked_external'&&i.reference==='G-SAFE1')).toBe(true);
  const d=c.context.design;
  expect(safety.map(i=>i.templateKey).sort()).toEqual([...d.stopFunctions.map(s=>`safety/${s.id}`),...d.signals.filter(s=>s.role==='safety').map(s=>`safety/signal/${s.id}`)].sort());
  expect(safety.every(i=>i.group===4)).toBe(true);
  expect(t.items.filter(i=>!i.safety).every(i=>i.status==='open')).toBe(true);
 });
 test('every design element has its item',async()=>{
  const {t,c}=await qc(),keys=new Set(t.items.map(i=>i.templateKey)),d=c.context.design;
  for(const x of d.devices)expect(keys.has(`identity/${x.id}`)).toBe(true);
  for(const a of d.axes){expect(keys.has(`drive/${a.axisId}/direction`)).toBe(true);expect(keys.has(`drive/${a.axisId}/encoder-sign`)).toBe(true);}
  for(const s of d.signals)expect(keys.has(s.role==='safety'?`safety/signal/${s.id}`:`sensor/${s.id}`)).toBe(true);
  expect([...keys].filter(k=>k.startsWith('harness/fuse/')).sort()).toEqual(['harness/fuse/fuse-drive','harness/fuse/fuse-logic']);
  expect(t.items.find(i=>i.templateKey==='harness/fuse/fuse-drive')!.text.en).toContain('20 A');
  for(const k of ['calibration/wheel-radius','calibration/track-width','battery/state-of-health','functional/test-course','burn-in/4h','release/sign-off'])expect(keys.has(k)).toBe(true);
  expect(t.items.map(i=>i.group)).toEqual([...t.items.map(i=>i.group)].sort((a,b)=>a-b));
 });
 test('sealed and rendered',async()=>{
  const {t}=await qc();
  expect(validateQcTemplate(t)).toEqual([]);
  expect(t.id).toBe('qc-serve-hw-b-v1');
  const csv=renderQcCsv(t).split('\n');
  expect(csv[0]).toBe('templateKey,group,measure,unit,lowLimit,highLimit,limitSource,instrument,safety,status,reference,text_vi,text_en');
  expect(csv.filter(Boolean)).toHaveLength(t.items.length+1);
  const mdText=renderQcMarkdown(t);expect(mdText.startsWith(LIMIT)).toBe(true);expect(mdText.endsWith(LIMIT+'\n')).toBe(true);
 });
});
