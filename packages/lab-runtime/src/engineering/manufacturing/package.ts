// R7.1 manufacturing package (spec 5, 6): reads an R5 hardware candidate package back, checks the CAD tree, MBOM and fabrication files against it, and writes the
// EBOM/MBOM, assembly guide, QC template, base quote and drift report. Drift refuses; what is merely not ready for production becomes a blocker and the package is
// written with manufacturable:false. verify regenerates every file from inputs/ and compares bytes, so an edit that also fixes the checksums is still caught.
import {createHash} from 'node:crypto';
import {LIMIT} from '../electrical/documents';
import {verifyHardwareCandidate} from '../electrical/package';
import {deviceEvidenceLevel} from '../electrical/profiles';
import {cadRules,type CadExportManifestV1,type CadInputs,type CadIntakePolicyV1,type CadMeasureV1,checkCadManifest} from './cad-import';
import type {DeviceProfileV1,ElectricalBundleV1,ElectricalDesignV1,HardwareCandidateV1} from '../electrical/contracts';
import {blocker,cmp,problem,validateCadMeasure,validateCadPolicy,validateCadTree,validateConfigOptions,validateManufacturingPackage,validateMbomPlan,validateQuotePolicy,
 type CadTreeV1,type ConfigOptionsV1,type EbomLine,type ManufacturingPackageV1,type MbomPlanV1,type Problem,type QuotePolicyV1,type QuoteV1} from './contracts';
import {buildEbom} from './ebom';
import {renderAssemblyGuide} from './guide';
import {checkMbom,subassembliesOf} from './mbom';
import {buildQcTemplate,renderQcCsv,renderQcMarkdown} from './qc';
import {configureEbom,priceQuote,renderQuoteMarkdown} from './quote';

export interface ManufacturingInputs{candidate:{path:string;bytes:Uint8Array}[];cadTree:Uint8Array;mbom:Uint8Array;policy:Uint8Array;options:Uint8Array|null;
 date:string;fileDigests:Record<string,string>|null;
 /** S-CAD inputs; absent when no --cad-* flag was given, and then the package has no trace of them */
 cad?:{manifests:Uint8Array[];measures:Uint8Array[];policy:Uint8Array|null;sourceDigests:Record<string,string>;toolLockSha256:string|null}}
type File={path:string;bytes:Uint8Array};
export type BuildResult={ok:true;files:File[];manifest:ManufacturingPackageV1;quote:QuoteV1}|{ok:false;problems:Problem[]};

const enc=new TextEncoder(),dec=new TextDecoder(),sha=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
const json=(v:unknown)=>enc.encode(JSON.stringify(v,null,2)+'\n');
const csvCell=(v:unknown)=>{const s=v===null||v===undefined?'':String(v);return /[",\r\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;};
const csv=(head:string[],rows:unknown[][])=>[head.join(','),...rows.map(r=>r.map(csvCell).join(','))].join('\n')+'\n';
const md=(s:string)=>s.replace(/\|/g,'\\|').replace(/\r?\n/g,' ');
const parse=<T>(bytes:Uint8Array,path:string,validate:(d:unknown)=>Problem[]):{doc:T}|{problems:Problem[]}=>{
 let doc:unknown;
 try{doc=JSON.parse(dec.decode(bytes));}catch{return {problems:[problem('INPUT_INVALID',path,'not JSON')]};}
 const p=validate(doc);return p.length?{problems:p.map(x=>({...x,path:path+x.path}))}:{doc:doc as T};
};
/** The checks drift.md reports as passed: every one of them refuses the build when it fails. */
const DRIFT_CHECKS=['CAD_TREE_INVALID','CAD_ASSEMBLY_MISMATCH','REALISATION_QTY_MISMATCH','MBOM_DESIGN_MISMATCH','MBOM_INVALID','MBOM_LINE_UNCONSUMED','MBOM_LINE_DUPLICATED','MBOM_LINE_UNKNOWN','FABRICATION_FILE_MISMATCH','CAD_MEASURE_MISMATCH'];
/** Every CAD input is a sealed document; each keeps its bytes for inputs/cad/. A document given twice is kept once. */
function readCad(i:NonNullable<ManufacturingInputs['cad']>):{cad:CadInputs;manifests:{doc:CadExportManifestV1;bytes:Uint8Array}[];measures:{doc:CadMeasureV1;bytes:Uint8Array}[];problems:Problem[]}{
 const problems:Problem[]=[];
 const read=<T>(bytes:Uint8Array,path:string,code:string,validate:(d:unknown)=>Problem[])=>{
  const r=parse<T>(bytes,path,validate);
  if('doc' in r)return [{doc:r.doc,bytes}];
  problems.push(...r.problems.map(p=>({...p,code,detail:`${p.code}: ${p.detail}`})));return [];
 };
 const once=<T extends {digest:string}>(list:{doc:T;bytes:Uint8Array}[])=>[...new Map(list.map(x=>[x.doc.digest,x])).values()];
 const manifests=once(i.manifests.flatMap((b,k)=>read<CadExportManifestV1>(b,`/cad/manifests/${k}`,'CAD_MANIFEST_INVALID',d=>checkCadManifest(d,null))))
  .sort((a,b)=>cmp(a.doc.id,b.doc.id)||a.doc.revision-b.doc.revision);
 const measures=once(i.measures.flatMap((b,k)=>read<CadMeasureV1>(b,`/cad/measures/${k}`,'CAD_MEASURE_INVALID',validateCadMeasure))).sort((a,b)=>cmp(a.doc.file.sha256,b.doc.file.sha256));
 const policy=i.policy?read<CadIntakePolicyV1>(i.policy,'/cad/policy','CAD_POLICY_INVALID',validateCadPolicy)[0]?.doc??null:null;
 const sourceDigests=Object.fromEntries(Object.entries(i.sourceDigests).sort((a,b)=>cmp(a[0],b[0])));
 return {cad:{manifests:manifests.map(x=>x.doc),measures:measures.map(x=>x.doc),policy,sourceDigests,toolLockSha256:i.toolLockSha256},manifests,measures,problems};
}

export async function buildManufacturingPackage(i:ManufacturingInputs,selectedOptions:readonly string[]=[]):Promise<BuildResult>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(i.date)||new Date(Date.parse(i.date+'T00:00:00Z')||0).toISOString().slice(0,10)!==i.date)return {ok:false,problems:[problem('INPUT_INVALID','/date',`${i.date} is not a calendar date`)]};
 const cand=new Map(i.candidate.map(f=>[f.path,f.bytes]));
 const bad=await verifyHardwareCandidate(async p=>cand.get(p)??null,async()=>[...cand.keys()]);
 if(bad.length)return {ok:false,problems:[problem('CANDIDATE_INVALID','/candidate',bad.slice(0,5).join('; '))]};
 const cj=<T>(p:string)=>JSON.parse(dec.decode(cand.get(p)!)) as T;
 const candManifestBytes=cand.get('manifest.json')!,candManifest=cj<HardwareCandidateV1>('manifest.json'),bundle=cj<ElectricalBundleV1>('electrical-bundle.json'),design=cj<ElectricalDesignV1>('electrical-design.json');
 const t=parse<CadTreeV1>(i.cadTree,'/cadTree',validateCadTree),m=parse<MbomPlanV1>(i.mbom,'/mbom',validateMbomPlan),q=parse<QuotePolicyV1>(i.policy,'/policy',validateQuotePolicy);
 const o=i.options?parse<ConfigOptionsV1>(i.options,'/options',validateConfigOptions):null;
 const given=i.cad?readCad(i.cad):null;
 const inputProblems=[...[t,m,q,o].flatMap(x=>x&&'problems' in x?x.problems:[]),...given?.problems??[]];
 if(inputProblems.length)return {ok:false,problems:inputProblems};
 const tree=(t as {doc:CadTreeV1}).doc,mbom=(m as {doc:MbomPlanV1}).doc,policy=(q as {doc:QuotePolicyV1}).doc,options=o?(o as {doc:ConfigOptionsV1}).doc:null;
 const ebom=buildEbom(tree,bundle,mbom.realisedBy);
 const cov=ebom.problems.length?{assignment:new Map<string,string>(),problems:[]}:checkMbom(mbom,tree,bundle,ebom.lines);
 const fileProblems:Problem[]=[];
 tree.nodes.forEach((n,k)=>{const have=n.file?i.fileDigests?.[n.file.path]:undefined;
  if(n.kind==='make'&&n.file&&have!==undefined&&have!==n.file.sha256)fileProblems.push(problem('FABRICATION_FILE_MISMATCH',`/cadTree/nodes/${k}/file`,`${n.nodeId}: ${n.file.path} is ${have.slice(0,8)}, the tree says ${n.file.sha256.slice(0,8)}`));});
 // the CAD rules read a tree that passed checkCadTree (inside buildEbom)
 const cad=ebom.problems.length?{blockers:[],refusals:[],compared:0}:cadRules(tree,given?.cad??null);
 const refused=[...ebom.problems,...cov.problems,...fileProblems,...cad.refusals];
 if(refused.length)return {ok:false,problems:refused};
 const configured=configureEbom(ebom.lines,options,selectedOptions,mbom);
 if(configured.problems.length)return {ok:false,problems:configured.problems};
 // blockers, in the spec's order
 const blockers:Problem[]=[];
 if(tree.origin.kind==='reference_from_assembly')blockers.push(blocker('CAD_TREE_REFERENCE','/cadTree/origin',`${tree.id} is generated from the Lab assembly, not exported from CAD`));
 const profiles=[...cand.keys()].filter(p=>/^profiles\/[^/]+\.json$/.test(p)).sort(cmp).map(p=>cj<DeviceProfileV1>(p));
 for(const p of profiles){const e=deviceEvidenceLevel(p);if(e.level!=='documented')blockers.push(blocker('NO_DOCUMENTED_OPTION',`/profiles/${p.id}`,`${p.id}: ${e.missing.join(',')}`));}
 tree.nodes.forEach((n,k)=>{if(n.kind!=='make')return;
  if(n.file===null)blockers.push(blocker('FABRICATION_FILE_MISSING',`/cadTree/nodes/${k}`,`${n.nodeId}: no fabrication file`));
  else if(i.fileDigests?.[n.file.path]===undefined)blockers.push(blocker('FABRICATION_FILE_UNCHECKED',`/cadTree/nodes/${k}/file`,`${n.nodeId}: ${n.file.path} was not read`));});
 blockers.push(...cad.blockers);
 mbom.knownGaps.forEach((g,k)=>blockers.push(blocker('KNOWN_GAP',`/mbom/knownGaps/${k}`,`${g.ebomLineId}: ${g.text.en}`)));
 candManifest.readiness.forEach((r,k)=>blockers.push(blocker('CANDIDATE_READINESS_OPEN',`/candidate/readiness/${k}`,`${r.id} ${r.status}: ${r.reason}`)));
 // files
 const candidateManifestSha256=sha(candManifestBytes),profileById=new Map(profiles.map(p=>[p.id,p]));
 const byDevice=new Map(design.devices.flatMap(d=>{const p=profileById.get(d.profile.id);return p?[[d.id,p] as const]:[];}));
 const qc=buildQcTemplate({bundle,design,profiles:byDevice,candidateManifestSha256});
 const baseQuote=priceQuote({lines:ebom.lines,added:[],delta:{added:[],removed:[]},mbom,policy,date:i.date,candidateManifestSha256,options:[]});
 const quote=selectedOptions.length?priceQuote({lines:configured.lines,added:configured.added,delta:configured.delta,mbom,policy,date:i.date,candidateManifestSha256,options:[...selectedOptions]}):baseQuote;
 const order=new Map(subassembliesOf(mbom).map((s,k)=>[s.id,k]));
 const files:File[]=[
  {path:'ebom.csv',bytes:enc.encode(csv(['ebomLineId','origin','kind','partNumber','componentId','qty','price','currency','quotedOn','realises','instanceIds'],
   ebom.lines.map((l:EbomLine)=>[l.ebomLineId,l.origin,l.kind,l.partNumber,l.componentId,l.qty,l.price?.amount,l.price?.currency,l.price?.quotedOn,l.realises,l.instanceIds.join(' ')])))},
  {path:'mbom.csv',bytes:enc.encode(csv(['subassembly','ebomLineId','qty'],
   ebom.lines.map(l=>({l,s:cov.assignment.get(l.ebomLineId)!})).sort((a,b)=>order.get(a.s)!-order.get(b.s)!).map(({l,s})=>[s,l.ebomLineId,l.qty])))},
  {path:'assembly-guide.md',bytes:enc.encode(renderAssemblyGuide({ebom:ebom.lines,mbom,assignment:cov.assignment,netlist:bundle.netlist}))},
  {path:'qc-template.json',bytes:json(qc)},{path:'qc-checklist.csv',bytes:enc.encode(renderQcCsv(qc))},{path:'qc-checklist.md',bytes:enc.encode(renderQcMarkdown(qc))},
  {path:'quote.json',bytes:json(baseQuote)},{path:'quote.md',bytes:enc.encode(renderQuoteMarkdown(baseQuote))},
  {path:'drift.md',bytes:enc.encode([LIMIT,'','# Kiểm lệch / Drift checks','','| Kiểm / Check | Kết quả / Result |','|---|---|',...DRIFT_CHECKS.map(c=>`| ${c} | ${c==='FABRICATION_FILE_MISMATCH'&&i.fileDigests===null?'không chạy / not run (no --files)':c==='CAD_MEASURE_MISMATCH'&&!cad.compared?'không chạy / not run (no usable --cad-measure)':'đạt / pass'} |`),'',
   '## Blocker','','| Mã / Code | Đường dẫn / Path | Chi tiết / Detail |','|---|---|---|',...blockers.map(b=>`| ${b.code} | \`${md(b.path)}\` | ${md(b.detail)} |`),'',
   `manufacturable: ${blockers.length===0}`,'',LIMIT,''].join('\n'))},
  {path:'inputs/cad-tree.json',bytes:i.cadTree},{path:'inputs/mbom.json',bytes:i.mbom},{path:'inputs/quote-policy.json',bytes:i.policy},
  ...(i.options?[{path:'inputs/config-options.json',bytes:i.options}]:[]),
  ...i.candidate.map(f=>({path:'inputs/candidate/'+f.path,bytes:f.bytes})),
  ...given?[...given.manifests.map(x=>({path:`inputs/cad/manifests/${x.doc.id}-r${x.doc.revision}.json`,bytes:x.bytes})),...given.measures.map(x=>({path:`inputs/cad/measures/${x.doc.file.sha256}.json`,bytes:x.bytes})),
   ...i.cad!.policy?[{path:'inputs/cad/policy.json',bytes:i.cad!.policy}]:[],{path:'inputs/cad/context.json',bytes:json({sourceDigests:given.cad.sourceDigests,toolLockSha256:given.cad.toolLockSha256})}]:[],
 ].sort((a,b)=>cmp(a.path,b.path));
 const manifest:ManufacturingPackageV1={schemaVersion:1,documentType:'manufacturing-package',status:'draft',hardwareValidated:false,controlAuthority:false,
  manufacturable:blockers.length===0,blockers,date:i.date,
  inputs:{candidateManifestSha256,bundleDigest:bundle.digest,designId:design.id,cadTree:{id:tree.id,revision:tree.revision,digest:tree.digest},mbom:{id:mbom.id,revision:mbom.revision,digest:mbom.digest},
   policy:{id:policy.id,revision:policy.revision,digest:policy.digest},options:options?{id:options.id,revision:options.revision,digest:options.digest}:null,fileDigests:i.fileDigests,
   ...given?{cad:{manifests:given.cad.manifests.map(x=>({id:x.id,revision:x.revision,digest:x.digest})),measures:given.cad.measures.map(x=>({fileSha256:x.file.sha256,digest:x.digest})),
    policy:given.cad.policy?{id:given.cad.policy.id,revision:given.cad.policy.revision,digest:given.cad.policy.digest}:null,toolLockSha256:given.cad.toolLockSha256,sourceDigests:given.cad.sourceDigests}}:{}},
  files:files.map(f=>({path:f.path,sha256:sha(f.bytes),bytes:f.bytes.length}))};
 const mp=validateManufacturingPackage(manifest);if(mp.length)throw new Error('MANUFACTURING_PACKAGE_INVALID '+mp.map(p=>`${p.path} ${p.detail}`).join('; '));
 const manifestBytes=json(manifest),all=[...files,{path:'manifest.json',bytes:manifestBytes}].sort((a,b)=>cmp(a.path,b.path));
 const checksums=json({algorithm:'sha256',files:Object.fromEntries(all.map(f=>[f.path,sha(f.bytes)]))});
 return {ok:true,files:[...all,{path:'checksums.json',bytes:checksums}].sort((a,b)=>cmp(a.path,b.path)),manifest,quote};
}

/** Reads a package back from its bytes, then rebuilds it from its own inputs/ and compares every file. Returns the problems; an empty list is a pass. */
export async function verifyManufacturingPackage(read:(p:string)=>Promise<Uint8Array|null>,list:()=>Promise<string[]>):Promise<string[]>{
 const problems:string[]=[],manifestBytes=await read('manifest.json'),sumBytes=await read('checksums.json');
 if(!manifestBytes)return ['FILE_MISSING manifest.json'];
 let manifest:ManufacturingPackageV1;
 try{manifest=JSON.parse(dec.decode(manifestBytes)) as ManufacturingPackageV1;}catch{return ['MANIFEST_INVALID'];}
 if(validateManufacturingPackage(manifest).length)return ['MANIFEST_INVALID'];
 if(!sumBytes)return ['FILE_MISSING checksums.json'];
 let sums:Record<string,string>;
 try{sums=(JSON.parse(dec.decode(sumBytes)) as {files?:Record<string,string>}).files??{};}catch{return ['CHECKSUMS_INVALID'];}
 // keys come from an untrusted file: a path that could leave the package is never read
 if(Object.keys(sums).some(p=>p.startsWith('/')||p.includes('\\')||p.split('/').includes('..')))return ['CHECKSUMS_INVALID'];
 const declared=new Map(manifest.files.map(f=>[f.path,f])),present=new Set(await list()),have=new Map<string,Uint8Array>();
 for(const f of manifest.files)if(sums[f.path]!==f.sha256)problems.push(`CHECKSUM_DISAGREES_WITH_MANIFEST ${f.path}`);
 for(const p of Object.keys(sums).sort(cmp))if(p!=='manifest.json'&&!declared.has(p))problems.push(`MANIFEST_DOES_NOT_LIST ${p}`);
 for(const [p,digest] of Object.entries(sums).sort((a,b)=>cmp(a[0],b[0]))){
  const b=await read(p);
  if(!b){problems.push(`FILE_MISSING ${p}`);continue;}
  have.set(p,b);
  if(sha(b)!==digest)problems.push(`CHECKSUM_MISMATCH ${p}`);
 }
 for(const p of [...present].sort(cmp))if(p!=='checksums.json'&&sums[p]===undefined)problems.push(`FILE_EXTRA ${p}`);
 // without its inputs a package cannot be regenerated, so their absence is a problem in itself, never a skipped check
 const listed=manifest.inputs.cad,cadPaths=listed?{manifests:listed.manifests.map(m=>`inputs/cad/manifests/${m.id}-r${m.revision}.json`),measures:listed.measures.map(m=>`inputs/cad/measures/${m.fileSha256}.json`),policy:listed.policy?'inputs/cad/policy.json':null}:null;
 const required=['inputs/cad-tree.json','inputs/mbom.json','inputs/quote-policy.json','inputs/candidate/manifest.json',...(manifest.inputs.options?['inputs/config-options.json']:[]),
  ...cadPaths?['inputs/cad/context.json',...cadPaths.manifests,...cadPaths.measures,...cadPaths.policy?[cadPaths.policy]:[]]:[]];
 for(const p of required)if(sums[p]===undefined)problems.push(`FILE_MISSING ${p}`);
 const input=(p:string)=>have.get('inputs/'+p)??null,cadTree=input('cad-tree.json'),mbom=input('mbom.json'),policy=input('quote-policy.json');
 if(!cadTree||!mbom||!policy||!have.has('inputs/candidate/manifest.json')){if(!problems.length)problems.push('FILE_MISSING inputs');return problems;}
 const candidate=[...have].filter(([p])=>p.startsWith('inputs/candidate/')).map(([p,bytes])=>({path:p.slice('inputs/candidate/'.length),bytes}));
 let cad:ManufacturingInputs['cad'];
 if(cadPaths){
  const at=(p:string)=>have.get(p);
  if([...cadPaths.manifests,...cadPaths.measures,'inputs/cad/context.json',...cadPaths.policy?[cadPaths.policy]:[]].some(p=>!at(p)))return problems;
  // context.json comes from an untrusted package: only the shape the build writes is read back
  let context:Partial<Record<'sourceDigests'|'toolLockSha256',unknown>>|null=null;
  try{context=JSON.parse(dec.decode(at('inputs/cad/context.json')!)) as Partial<Record<'sourceDigests'|'toolLockSha256',unknown>>;}catch{/* refused below */}
  const digests=context?.sourceDigests,lock=context?.toolLockSha256;
  if(!digests||typeof digests!=='object'||Object.values(digests).some(v=>typeof v!=='string'||!/^[0-9a-f]{64}$/.test(v))||!(lock===null||typeof lock==='string'&&/^[0-9a-f]{64}$/.test(lock)))return [...problems,'CAD_CONTEXT_INVALID'];
  cad={manifests:cadPaths.manifests.map(p=>at(p)!),measures:cadPaths.measures.map(p=>at(p)!),policy:cadPaths.policy?at(cadPaths.policy)!:null,sourceDigests:digests as Record<string,string>,toolLockSha256:lock};
 }
 const r=await buildManufacturingPackage({candidate,cadTree,mbom,policy,options:input('config-options.json'),date:manifest.date,fileDigests:manifest.inputs.fileDigests,...cad?{cad}:{}});
 if(!r.ok)return [...problems,...r.problems.map(p=>`REGENERATION_REFUSED ${p.code} ${p.path}`)];
 const rebuilt=new Map(r.files.map(f=>[f.path,f.bytes]));
 for(const p of [...new Set([...rebuilt.keys(),...have.keys(),'checksums.json'])].sort(cmp)){
  const a=rebuilt.get(p),b=p==='checksums.json'?sumBytes:have.get(p);
  if(!a||!b||sha(a)!==sha(b))problems.push(`REGENERATION_MISMATCH ${p}`);
 }
 return problems;
}
