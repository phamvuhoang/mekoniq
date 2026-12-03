import {describe,expect,test} from 'vitest';
import {buildEbom} from '../../packages/lab-runtime/src/engineering/manufacturing/ebom';
import {checkMbom} from '../../packages/lab-runtime/src/engineering/manufacturing/mbom';
import {validateMbomPlan,type MbomPlanV1} from '../../packages/lab-runtime/src/engineering/manufacturing/contracts';
import {HUB_LINE,hwbCandidate,refMbom,refTree} from '../support/manufacturing';

const setup=async(edit:(m:MbomPlanV1)=>void=()=>{})=>{
 const {bundle}=await hwbCandidate(),tree=await refTree(),mbom=structuredClone(await refMbom());edit(mbom);
 const ebom=buildEbom(tree,bundle,mbom.realisedBy);
 return {r:checkMbom(mbom,tree,bundle,ebom.lines),ebom};
};
const codes=(r:{problems:{code:string}[]})=>r.problems.map(p=>p.code);
const sub=(m:MbomPlanV1,id:string)=>m.subassemblies.find(s=>s.id===id)!;

describe('MBOM',()=>{
 test('fixture is sealed',async()=>expect(validateMbomPlan(await refMbom())).toEqual([]));
 test('fixture covers every line once',async()=>{
  const {r,ebom}=await setup();
  expect(ebom.problems).toEqual([]);expect(r.problems).toEqual([]);
  expect(r.assignment.size).toBe(ebom.lines.length);
  expect(r.assignment.get('cad/lidar')).toBe('FA');
  expect(r.assignment.get(HUB_LINE)).toBe('SA-20-drive');
  expect([...r.assignment].filter(([k])=>k.startsWith('wire/')).every(([,v])=>v==='SA-30-electrical')).toBe(true);
 });
 test('unconsumed',async()=>{const {r}=await setup(m=>{const s=sub(m,'SA-10-frame');s.consumes=s.consumes.filter(c=>!('ebomLineId' in c&&c.ebomLineId==='cad/caster'));});expect(codes(r)).toEqual(['MBOM_LINE_UNCONSUMED']);});
 test('duplicated through a prefix',async()=>{const {r}=await setup(m=>{sub(m,'SA-30-electrical').consumes.push({ebomLinePrefix:'eld/part/'});});expect(codes(r)).toContain('MBOM_LINE_DUPLICATED');expect(r.problems.find(p=>p.code==='MBOM_LINE_DUPLICATED'&&p.detail.includes(HUB_LINE))).toBeTruthy();});
 test('unknown line',async()=>{const {r}=await setup(m=>{sub(m,'SA-10-frame').consumes.push({ebomLineId:'cad/arm'});});expect(codes(r)).toEqual(['MBOM_LINE_UNKNOWN']);});
 test('unknown prefix',async()=>{const {r}=await setup(m=>{sub(m,'SA-10-frame').consumes.push({ebomLinePrefix:'mate/'});});expect(codes(r)).toEqual(['MBOM_LINE_UNKNOWN']);});
 test('unknown gap',async()=>{const {r}=await setup(m=>{m.knownGaps.push({ebomLineId:'cad/arm',text:{vi:'x',en:'x'}});});expect(codes(r)).toEqual(['MBOM_LINE_UNKNOWN']);});
 test('design mismatch',async()=>{const {r}=await setup(m=>{m.design.id='serve-hw-c-v1';});expect(codes(r)).toContain('MBOM_DESIGN_MISMATCH');});
 test('tree mismatch',async()=>{const {r}=await setup(m=>{m.cadTree.revision=2;});expect(codes(r)).toContain('MBOM_DESIGN_MISMATCH');});
 test('duplicate step ids',async()=>{const {r}=await setup(m=>{const s=sub(m,'SA-10-frame');s.steps.push(s.steps[0]!);});expect(codes(r)).toEqual(['MBOM_INVALID']);});
});
