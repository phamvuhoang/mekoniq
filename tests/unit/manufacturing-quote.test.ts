import {describe,expect,test} from 'vitest';
import {buildEbom} from '../../packages/lab-runtime/src/engineering/manufacturing/ebom';
import {configureEbom,priceQuote,renderQuoteMarkdown} from '../../packages/lab-runtime/src/engineering/manufacturing/quote';
import {sealMfg,validateConfigOptions,validateQuote,validateQuotePolicy,type ConfigOptionsV1,type EbomLine,type MbomPlanV1} from '../../packages/lab-runtime/src/engineering/manufacturing/contracts';
import {hwbCandidate,refMbom,refOptions,refPolicy,refTree} from '../support/manufacturing';

const C='e'.repeat(64);
const base=async()=>{const {bundle}=await hwbCandidate(),mbom=await refMbom();return {lines:buildEbom(await refTree(),bundle,mbom.realisedBy).lines,mbom};};
const line=(id:string,qty:number,amount:number|null,quotedOn='2026-11-01',currency='VND'):EbomLine=>({ebomLineId:id,origin:'electrical',partNumber:null,componentId:null,componentDigest:null,kind:'device',qty,
 price:amount===null?null:{amount,currency,quotedOn},instanceIds:[],realises:null});
const oneStep=async():Promise<MbomPlanV1>=>{const m=structuredClone(await refMbom());m.subassemblies=[];m.finalAssembly={...m.finalAssembly,steps:[{...m.finalAssembly.steps[0]!,labourMinutes:{value:60,source:{kind:'assumed',locator:'t'}}}]};return m;};
const quote=async(lines:EbomLine[],date='2026-12-03')=>priceQuote({lines,added:[],delta:{added:[],removed:[]},mbom:await oneStep(),policy:await refPolicy(),date,candidateManifestSha256:C,options:[]});

describe('options',()=>{
 test('fixtures are sealed',async()=>{expect(validateQuotePolicy(await refPolicy())).toEqual([]);expect(validateConfigOptions(await refOptions())).toEqual([]);});
 test('tray-2 delta',async()=>{
  const {lines,mbom}=await base(),r=configureEbom(lines,await refOptions(),['tray-2'],mbom);
  expect(r.problems).toEqual([]);expect(r.delta).toEqual({added:[],removed:[{ebomLineId:'cad/tray',qty:1}]});
  expect(r.lines.find(l=>l.ebomLineId==='cad/tray')!.qty).toBe(2);
 });
 test('lidar-none removes the line',async()=>{
  const {lines,mbom}=await base(),r=configureEbom(lines,await refOptions(),['lidar-none'],mbom);
  expect(r.lines.some(l=>l.ebomLineId==='cad/lidar')).toBe(false);expect(r.delta.removed).toEqual([{ebomLineId:'cad/lidar',qty:1}]);
 });
 test('an added component becomes an option line',async()=>{
  const {lines,mbom}=await base(),o=await refOptions();
  const opts=sealMfg<ConfigOptionsV1>({...structuredClone(o),options:[{id:'bumper-plus',label:{vi:'x',en:'x'},remove:[],add:[{componentId:'bumper-strip',componentDigest:'f'.repeat(64),qty:2,mbomSubassembly:'FA',price:{amount:50000,currency:'VND',quotedOn:'2026-11-20',documentId:'q1'}}]}]});
  const r=configureEbom(lines,opts,['bumper-plus'],mbom);
  expect(r.lines.find(l=>l.ebomLineId==='opt/bumper-plus/bumper-strip')).toMatchObject({origin:'option',kind:'buy',qty:2,price:{amount:50000,currency:'VND',quotedOn:'2026-11-20'}});
  expect(r.delta.added).toEqual([{ebomLineId:'opt/bumper-plus/bumper-strip',qty:2}]);expect(r.added).toHaveLength(1);
 });
 test.each([
  ['unknown option',['nope'],(o:ConfigOptionsV1)=>o],
  ['removes more than there is',['tray-2'],(o:ConfigOptionsV1)=>{o.options[0]!.remove[0]!.qty=5;return o;}],
  ['removes an unknown line',['tray-2'],(o:ConfigOptionsV1)=>{o.options[0]!.remove[0]!.ebomLineId='cad/arm';return o;}],
  ['adds into an unknown sub-assembly',['tray-2'],(o:ConfigOptionsV1)=>{o.options[0]!.add.push({componentId:'x',componentDigest:'f'.repeat(64),qty:1,mbomSubassembly:'SA-99',price:null});return o;}],
 ])('invalid: %s',async(_,sel,edit)=>{
  const {lines,mbom}=await base(),r=configureEbom(lines,edit(structuredClone(await refOptions())),sel,mbom);
  expect(r.problems.map(p=>p.code)).toEqual(['OPTION_INVALID']);expect(r.lines).toEqual([]);
 });
});

describe('quote',()=>{
 test('reference quote is incomplete',async()=>{
  const {lines,mbom}=await base(),q=priceQuote({lines,added:[],delta:{added:[],removed:[]},mbom,policy:await refPolicy(),date:'2026-12-03',candidateManifestSha256:C,options:[]});
  expect(q).toMatchObject({status:'incomplete',materials:null,cost:null,price:null,validUntil:null,labour:235000});
  expect(q.missingLineIds).toHaveLength(lines.length);expect(validateQuote(q)).toEqual([]);
 });
 test('firm arithmetic',async()=>{
  const q=await quote([line('a',2,1_000_000,'2026-11-01'),line('b',1,500_000,'2026-11-20')]);
  expect(q).toMatchObject({status:'firm',materials:2_500_000,labour:60_000,cost:2_944_000,price:3_680_000,validUntil:'2027-01-02',missingLineIds:[]});
 });
 test('stale',async()=>{
  const q=await quote([line('a',1,1_000_000,'2026-08-01')]);
  expect(q.status).toBe('stale');expect(q.price).not.toBeNull();expect(q.lines[0]!.problem).toBe('QUOTE_STALE');
 });
 test('currency mismatch',async()=>{
  const q=await quote([line('a',1,1_000_000),line('b',1,20,'2026-11-01','USD')]);
  expect(q.status).toBe('incomplete');expect(q.lines.find(l=>l.ebomLineId==='b')!.problem).toBe('CURRENCY_MISMATCH');expect(q.missingLineIds).toEqual(['b']);
 });
 test('a fractional VND amount is refused',async()=>{
  const q=await quote([line('a',1,1000.5)]);
  expect(q.lines[0]!.problem).toBe('CURRENCY_MISMATCH');expect(q.price).toBeNull();
 });
 test('markdown names the status and every missing line',async()=>{
  const {lines,mbom}=await base(),q=priceQuote({lines,added:[],delta:{added:[],removed:[{ebomLineId:'cad/tray',qty:1}]},mbom,policy:await refPolicy(),date:'2026-12-03',candidateManifestSha256:C,options:['tray-2']});
  const text=renderQuoteMarkdown(q);
  expect(text).toContain('incomplete');for(const id of q.missingLineIds)expect(text).toContain(id);expect(text).toContain('cad/tray');
 });
});

describe('review fixes',()=>{
 test('rounding up is not pushed a step by float noise',async()=>{
  const p=structuredClone(await refPolicy());p.marginFraction.value=0.1;p.overheadFraction.value=0;
  const q=priceQuote({lines:[line('a',1,40_000)],added:[],delta:{added:[],removed:[]},mbom:await oneStep(),policy:p,date:'2026-12-03',candidateManifestSha256:C,options:[]});
  expect(q).toMatchObject({cost:100_000,price:110_000});
 });
 test('a repeated option is refused',async()=>{
  const {lines,mbom}=await base(),r=configureEbom(lines,await refOptions(),['tray-2','tray-2'],mbom);
  expect(r.problems.map(p=>p.code)).toEqual(['OPTION_INVALID']);
 });
});
