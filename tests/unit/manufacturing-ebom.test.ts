import {describe,expect,test} from 'vitest';
import {buildEbom} from '../../packages/lab-runtime/src/engineering/manufacturing/ebom';
import {sealMfg,type CadTreeV1} from '../../packages/lab-runtime/src/engineering/manufacturing/contracts';
import {HUB_LINE,hwbCandidate,refTree} from '../support/manufacturing';

const reseal=(t:CadTreeV1,f:(t:CadTreeV1)=>void)=>{const c=structuredClone(t);f(c);const {digest:_,...rest}=c;void _;return sealMfg<CadTreeV1>(rest);};

describe('EBOM',()=>{
 test('hub wheels realise the CAD wheel',async()=>{
  const {bundle}=await hwbCandidate(),r=buildEbom(await refTree(),bundle,[{cadNodeId:'wheel',ebomLineId:HUB_LINE}]);
  expect(r.problems).toEqual([]);
  expect(r.lines.find(l=>l.ebomLineId==='cad/wheel')).toBeUndefined();
  expect(r.lines.find(l=>l.ebomLineId===HUB_LINE)).toMatchObject({realises:'cad/wheel',qty:2,origin:'electrical',kind:'device'});
  const ids=r.lines.map(l=>l.ebomLineId);
  expect(ids.slice(0,5)).toEqual(['cad/caster','cad/chassis','cad/lidar','cad/serve','cad/support'].slice(0,5));
  expect(ids.some(i=>/^serve-/.test(i))).toBe(false);
  expect(r.lines.filter(l=>l.origin==='electrical').every(l=>/^(eld|mate|wire)\//.test(l.ebomLineId))).toBe(true);
 });
 test('no realisation double counts',async()=>{
  const {bundle}=await hwbCandidate(),r=buildEbom(await refTree(),bundle,[]);
  expect(r.lines.some(l=>l.ebomLineId==='cad/wheel')).toBe(true);
  expect(r.lines.some(l=>l.ebomLineId===HUB_LINE)).toBe(true);
 });
 test('drift: quantity differs from the assembly',async()=>{
  const {bundle}=await hwbCandidate(),t=reseal(await refTree(),t=>{t.nodes.find(n=>n.nodeId==='tray')!.qty=2;});
  expect(buildEbom(t,bundle,[]).problems.map(p=>p.code)).toContain('CAD_ASSEMBLY_MISMATCH');
 });
 test('drift: another assembly',async()=>{
  const {bundle}=await hwbCandidate(),t=reseal(await refTree(),t=>{t.origin.assemblyDigest='c'.repeat(64);});
  expect(buildEbom(t,bundle,[]).problems.map(p=>p.code)).toContain('CAD_ASSEMBLY_MISMATCH');
 });
 test('drift: a CAD node the assembly does not have',async()=>{
  const {bundle}=await hwbCandidate(),t=reseal(await refTree(),t=>{t.nodes.push({...t.nodes.find(n=>n.nodeId==='tray')!,nodeId:'tray2',instanceIds:['tray-9']});});
  expect(buildEbom(t,bundle,[]).problems.map(p=>p.code)).toContain('CAD_ASSEMBLY_MISMATCH');
 });
 test('realisation quantity must match',async()=>{
  const {bundle}=await hwbCandidate();
  expect(buildEbom(await refTree(),bundle,[{cadNodeId:'tray',ebomLineId:HUB_LINE}]).problems.map(p=>p.code)).toEqual(['REALISATION_QTY_MISMATCH']);
  expect(buildEbom(await refTree(),bundle,[{cadNodeId:'arm',ebomLineId:HUB_LINE}]).problems.map(p=>p.code)).toEqual(['MBOM_LINE_UNKNOWN']);
 });
 test('an invalid tree stops before the comparison',async()=>{
  const {bundle}=await hwbCandidate(),t=reseal(await refTree(),t=>{t.nodes[1]!.parentNodeId='nope';});
  expect(buildEbom(t,bundle,[]).problems.map(p=>p.code)).toEqual(['CAD_TREE_INVALID']);
 });
});

test('one line cannot realise two nodes, nor one node twice',async()=>{
 const {bundle}=await hwbCandidate(),t=await refTree();
 expect(buildEbom(t,bundle,[{cadNodeId:'wheel',ebomLineId:HUB_LINE},{cadNodeId:'support',ebomLineId:HUB_LINE}]).problems.map(p=>p.code)).toEqual(['MBOM_INVALID']);
 expect(buildEbom(t,bundle,[{cadNodeId:'wheel',ebomLineId:HUB_LINE},{cadNodeId:'wheel',ebomLineId:'eld/drive/zltech-zlac8015d:05595687'}]).problems.map(p=>p.code)).toContain('MBOM_INVALID');
});
