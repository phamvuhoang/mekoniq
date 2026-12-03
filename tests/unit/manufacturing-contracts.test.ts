import {describe,expect,test} from 'vitest';
import {sealMfg,validateCadTree,validateManufacturingPackage,validateQuotePolicy,type CadTreeV1,type ManufacturingPackageV1,type QuotePolicyV1} from '../../packages/lab-runtime/src/engineering/manufacturing/contracts';

const D='a'.repeat(64);
const tree=()=>sealMfg<CadTreeV1>({schemaVersion:1,documentType:'cad-tree',id:'t',revision:1,
 origin:{kind:'reference_from_assembly',tool:'test',project:{id:'p',revision:1},assemblyDigest:D},
 nodes:[{nodeId:'serve',parentNodeId:null,partNumber:'MKQ-SRV',revision:'A',qty:1,kind:'assembly',componentDigest:null,instanceIds:[],file:null,material:null,process:null,supplier:null}]});
const assumed={kind:'assumed' as const,locator:'test'};

describe('manufacturing contracts',()=>{
 test('seal then validate',()=>expect(validateCadTree(tree())).toEqual([]));
 test('digest drift',()=>{const t=tree();t.nodes[0]!.qty=2;expect(validateCadTree(t).map(p=>p.code)).toContain('DIGEST_MISMATCH');});
 test('extra property',()=>{const t=tree() as unknown as {nodes:Record<string,unknown>[]};t.nodes[0]!.colour='red';const p=validateCadTree(t);expect(p.some(x=>x.code==='SCHEMA_INVALID'&&x.path.endsWith('/colour'))).toBe(true);});
 test('package constants',()=>{
  const m:ManufacturingPackageV1={schemaVersion:1,documentType:'manufacturing-package',status:'draft',hardwareValidated:false,controlAuthority:false,manufacturable:false,blockers:[],date:'2026-12-03',
   inputs:{candidateManifestSha256:D,bundleDigest:D,designId:'serve-hw-b-v1',cadTree:{id:'t',revision:1,digest:D},mbom:{id:'m',revision:1,digest:D},policy:{id:'q',revision:1,digest:D},options:null,fileDigests:null},
   files:[{path:'ebom.csv',sha256:D,bytes:1}]};
  expect(validateManufacturingPackage(m)).toEqual([]);
  expect(validateManufacturingPackage({...m,hardwareValidated:true}).map(p=>p.code)).toContain('SCHEMA_INVALID');
 });
 test('quote policy currency',()=>{
  const q=sealMfg<QuotePolicyV1>({schemaVersion:1,documentType:'quote-policy',id:'q',revision:1,currency:'VND',labourPerHour:{value:60000,source:assumed},overheadFraction:{value:0.15,source:assumed},
   marginFraction:{value:0.25,source:assumed},roundTo:10000,maxQuoteAgeDays:90,validityDays:30});
  expect(validateQuotePolicy(q)).toEqual([]);
  expect(validateQuotePolicy(sealMfg({...q,currency:'USD'} as unknown as QuotePolicyV1)).map(p=>p.code)).toContain('SCHEMA_INVALID');
 });
});
