#!/usr/bin/env node
// R7.1 manufacturing package, offline, from files (spec MKQ-ENG-R7-01 §7). Inputs: an R5 hardware candidate package (scripts/lab-hardware.mjs package), a CAD tree,
// an MBOM plan, a quote policy and optional configuration options.
//   node scripts/lab-manufacturing.mjs check  --candidate DIR --cad FILE --mbom FILE --policy FILE [--options FILE] --date D [--files DIR]   0 manufacturable, 1 blockers, 2 refused/usage
//   node scripts/lab-manufacturing.mjs build  … --out DIR [--files DIR] [--update]    writes the package (also with blockers); a non-empty DIR needs --update
//   node scripts/lab-manufacturing.mjs quote  … [--option ID]…                          prints quote.md for the configuration to stdout
//   node scripts/lab-manufacturing.mjs verify --package DIR                             0 when the package reads back and regenerates byte for byte
//   S-CAD inputs of check, build and quote: [--cad-manifest FILE]… [--cad-measure FILE]… [--cad-policy FILE] [--cad-sources DIR]   (--cad-sources: where the parameter sources are hashed again)
// S-CAD (spec MKQ-ENG-SCAD-01). No command here runs a CAD source script; its bytes are only hashed (T-D22).
//   node scripts/lab-manufacturing.mjs seal-manifest --draft FILE --files DIR [--sources DIR] --out FILE   the author's side: fills every sha256 and the digest; --sources defaults to the repo root
//   node scripts/lab-manufacturing.mjs import-cad --base FILE --manifest FILE --files DIR --out FILE    0 written, 2 refused/usage
//   node scripts/lab-manufacturing.mjs measure --step FILE --out FILE [--policy FILE] [--python PATH]    the one command that starts Python: the repo's measuring tool (.venv-cad), never a file a manifest names
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir,readFile,readdir,realpath,rm,stat,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tsImport} from 'tsx/esm/api';
// any crash (unreadable input, malformed tree) is a refusal (2), never confused with 1 = blockers
const crash=(e)=>{console.error(`REFUSED INPUT_UNREADABLE ${e?.message??e}`);process.exit(2);};
process.on('uncaughtException',crash);process.on('unhandledRejection',crash);
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const usage=(m)=>{console.error(`${m}\nusage: lab-manufacturing.mjs check|build|quote|verify --candidate DIR --cad FILE --mbom FILE --policy FILE [--options FILE] --date YYYY-MM-DD [--files DIR] [--out DIR] [--update] [--option ID] [--package DIR] [--cad-manifest FILE]… [--cad-measure FILE]… [--cad-policy FILE] [--cad-sources DIR]\n       lab-manufacturing.mjs import-cad --base FILE --manifest FILE --files DIR --out FILE\n       lab-manufacturing.mjs seal-manifest --draft FILE --files DIR [--sources DIR] --out FILE | measure --step FILE --out FILE [--policy FILE] [--python PATH]`);process.exit(2);};
const refuse=(m)=>{console.error(`REFUSED ${m}`);process.exit(2);};
const [command,...args]=process.argv.slice(2),o={option:[],'cad-manifest':[],'cad-measure':[]};
for(let i=0;i<args.length;i++){
 const a=args[i];
 if(a==='--update'){o.update=true;continue;}
 if(!['--candidate','--cad','--mbom','--policy','--options','--date','--files','--out','--option','--package','--base','--manifest','--draft','--sources','--step','--python','--cad-manifest','--cad-measure','--cad-policy','--cad-sources'].includes(a)||!args[i+1]||args[i+1].startsWith('--'))usage(`BAD_ARGUMENT:${a}`);
 const v=args[++i];
 if(a==='--option')o.option.push(v);else if(Array.isArray(o[a.slice(2)]))o[a.slice(2)].push(resolve(v));else o[a.slice(2)]=a==='--date'?v:resolve(v);
}
if(!['check','build','quote','verify','import-cad','seal-manifest','measure'].includes(command??''))usage(`UNKNOWN_COMMAND:${command??''}`);
const {buildManufacturingPackage,verifyManufacturingPackage}=await tsImport(join(root,'packages/lab-runtime/src/engineering/manufacturing/package.ts'),import.meta.url);
const walk=async(d,p='')=>(await Promise.all((await readdir(join(d,p),{withFileTypes:true})).map(e=>e.isDirectory()?walk(d,join(p,e.name)):[join(p,e.name)]))).flat();
const posix=(p)=>p.split(sep).join('/');
const sha=(b)=>createHash('sha256').update(b).digest('hex');
const cadModule=()=>tsImport(join(root,'packages/lab-runtime/src/engineering/manufacturing/cad-import.ts'),import.meta.url);
/** sha256 of each named file under dir, keyed by the name; a name that leaves dir (lexically or through a symlink) is refused and never read, a missing file is left out. */
const digestsInside=async(dir,paths)=>{
 const {cadPathInside}=await cadModule(),base=await realpath(dir),out={};
 for(const p of new Set(paths)){
  if(!cadPathInside(p))refuse(`FILE_PATH_OUTSIDE ${p}`);
  const real=await realpath(resolve(base,p)).catch(()=>null);if(real===null)continue;
  if(!real.startsWith(base+sep))refuse(`FILE_PATH_OUTSIDE ${p}`);
  const b=await readFile(real).catch(()=>null);if(b)out[p]=sha(b);
 }
 return out;
};
/** A manifest or draft is untrusted: its size is checked before it is read. */
const manifestBytes=async(f)=>{
 const {CAD_LIMITS}=await cadModule();
 if((await stat(f)).size>CAD_LIMITS.manifestBytes)refuse(`CAD_LIMIT ${f} is over ${CAD_LIMITS.manifestBytes} bytes`);
 return readFile(f);
};
const readManifest=async(f)=>JSON.parse(await manifestBytes(f));
const strings=(a)=>a.filter(p=>typeof p==='string');
const writeNew=async(f,doc)=>{await mkdir(dirname(f),{recursive:true});await writeFile(f,JSON.stringify(doc,null,2)+'\n',{flag:'wx'}).catch(e=>{if(e.code==='EEXIST')refuse(`OUT_EXISTS ${f}`);throw e;});};
const refuseAll=(problems)=>{for(const p of problems)console.error(`REFUSED ${p.code} ${p.path} ${p.detail}`);process.exit(2);};
if(command==='import-cad'){
 for(const k of ['base','manifest','files','out'])if(!o[k])usage(`${k.toUpperCase()}_REQUIRED`);
 const base=JSON.parse(await readFile(o.base,'utf8')),manifest=await readManifest(o.manifest);
 const {importCad}=await cadModule();
 const parts=Array.isArray(manifest?.parts)?manifest.parts:[];
 const r=importCad(base,manifest,await digestsInside(o.files,strings(parts.flatMap(p=>[p?.file?.path,p?.source?.path]))));
 if(!r.ok)refuseAll(r.problems);
 await writeNew(o.out,r.tree);
 for(const l of r.report)console.log(`${l.status} ${l.nodeId}`);
 console.log(`origin.kind=${r.tree.origin.kind}`);process.exit(0);
}
if(command==='seal-manifest'){
 for(const k of ['draft','files','out'])if(!o[k])usage(`${k.toUpperCase()}_REQUIRED`);
 const doc=await readManifest(o.draft),parts=Array.isArray(doc?.parts)?doc.parts:[];
 const drawn=parts.flatMap(p=>[p?.file,p?.source]).filter(f=>typeof f?.path==='string');
 const cited=parts.flatMap(p=>Array.isArray(p?.parameters)?p.parameters:[]).map(x=>x?.source).filter(f=>typeof f?.path==='string');
 const fill=async(dir,refs)=>{const found=await digestsInside(dir,refs.map(f=>f.path));for(const f of refs){if(!found[f.path])refuse(`CAD_FILE_MISSING ${f.path}`);f.sha256=found[f.path];}return found;};
 const files=await fill(o.files,drawn);await fill(o.sources??root,cited);
 const {checkCadManifest}=await cadModule(),{sealMfg}=await tsImport(join(root,'packages/lab-runtime/src/engineering/manufacturing/contracts.ts'),import.meta.url);
 const unsealed={...doc};delete unsealed.digest;
 const sealed=sealMfg(unsealed),problems=checkCadManifest(sealed,files);
 if(problems.length)refuseAll(problems);
 await writeNew(o.out,sealed);console.log(`sealed ${sealed.id} revision ${sealed.revision} ${sealed.digest}`);process.exit(0);
}
if(command==='measure'){
 for(const k of ['step','out'])if(!o[k])usage(`${k.toUpperCase()}_REQUIRED`);
 const {validateCadMeasure,validateCadPolicy,sealMfg}=await tsImport(join(root,'packages/lab-runtime/src/engineering/manufacturing/contracts.ts'),import.meta.url);
 const policy=JSON.parse(await readFile(o.policy??join(root,'robotics/manufacturing/fixtures/cad-intake-policy-v1.json'),'utf8')),invalid=validateCadPolicy(policy);
 if(invalid.length)refuseAll(invalid.map(p=>({...p,code:'CAD_POLICY_INVALID'})));
 if(existsSync(o.out))refuse(`OUT_EXISTS ${o.out}`);
 const python=o.python??join(root,'.venv-cad/bin/python');
 if(!existsSync(python)){console.log(JSON.stringify({status:'blocked',code:'CAD_VENV_MISSING'}));process.exit(2);}
 // a STEP file is untrusted input: bounded in size before anything reads it, and in time by killing the child
 const limit=policy.maxStepBytes.value,size=(await stat(o.step)).size;
 if(size>limit)refuse(`CAD_STEP_TOO_LARGE ${size} bytes; the policy allows ${limit}`);
 const step=await readFile(o.step);
 const r=spawnSync(python,['-B','-E','-s','-m','cad_intake','measure','--step',o.step],{cwd:join(root,'robotics/cad-intake'),encoding:'utf8',timeout:policy.measureTimeoutS.value*1000,killSignal:'SIGKILL',maxBuffer:4<<20});
 if(r.error?.code==='ETIMEDOUT')refuse(`CAD_MEASURE_TIMEOUT after ${policy.measureTimeoutS.value} s`);
 let said=null;try{said=JSON.parse(r.stdout);}catch{/* not one JSON line */}
 if(r.status===1&&said?.status==='refused')refuse(String(said.code));
 if(r.status===2&&said?.status==='blocked'){console.log(JSON.stringify(said));process.exit(2);}
 if(r.status!==0||!said||typeof said!=='object')refuse(`CAD_MEASURE_FAILED exit ${r.status} ${(r.stderr??r.error?.message??'').trim().split('\n').at(-1)}`);
 const lock=await readFile(join(root,'robotics/cad-intake/requirements.lock'));
 const measure=sealMfg({...said,file:{sha256:sha(step),bytes:step.length},tool:{...said.tool,lockSha256:sha(lock)}});
 const problems=validateCadMeasure(measure);
 if(problems.length)refuse(`CAD_MEASURE_FAILED ${problems.map(p=>`${p.path} ${p.detail}`).join('; ')}`);
 // the lock's hash is stamped on the measure, so the interpreter that measured has to be the one the lock pins
 const pins=new Set(lock.toString().match(/^[A-Za-z0-9_.-]+==[^\s;\\]+/gm)),{cadquery,ocp}=measure.tool;
 if(!pins.has(`cadquery==${cadquery}`)||!pins.has(`cadquery-ocp==${ocp}`))refuse(`CAD_TOOL_LOCK_MISMATCH the interpreter has cadquery ${cadquery} and cadquery-ocp ${ocp}, not what requirements.lock pins`);
 await writeNew(o.out,measure);console.log(`measured ${measure.file.sha256} solids=${measure.solids} bboxMm=${measure.bboxMm.join('x')} holes=${measure.holes.length}`);process.exit(0);
}
if(command==='verify'){
 if(!o.package)usage('PACKAGE_REQUIRED');
 const problems=await verifyManufacturingPackage(p=>readFile(join(o.package,p)).catch(()=>null),async()=>(await walk(o.package)).map(posix));
 for(const p of problems)console.error(p);
 console.log(problems.length?`${problems.length} problem(s)`:'package reads back and regenerates without a problem');
 process.exit(problems.length?1:0);
}
for(const k of ['candidate','cad','mbom','policy','date'])if(!o[k])usage(`${k.toUpperCase()}_REQUIRED`);
if(!/^\d{4}-\d{2}-\d{2}$/.test(o.date))usage('DATE_INVALID');
if(command==='build'&&!o.out)usage('OUT_REQUIRED');
const bytes=async(f)=>new Uint8Array(await readFile(f));
const cadTree=await bytes(o.cad);
let fileDigests=null;
if(o.files){
 // a fabrication file path comes from the CAD tree, so it is resolved and must stay inside --files
 fileDigests={};
 let nodes=[];try{nodes=JSON.parse(new TextDecoder().decode(cadTree)).nodes??[];}catch{/* an unparseable tree is refused by the build as INPUT_INVALID */}
 for(const n of nodes){
  if(!n?.file?.path)continue;
  const p=resolve(o.files,n.file.path);
  if(!p.startsWith(o.files+sep)){console.error(`REFUSED FILE_PATH_OUTSIDE ${n.file.path}`);process.exit(2);}
  const b=await readFile(p).catch(()=>null);if(b)fileDigests[n.file.path]=createHash('sha256').update(b).digest('hex');
 }
}
let cad=null;
if(o['cad-manifest'].length||o['cad-measure'].length||o['cad-policy']||o['cad-sources']){
 const manifests=[];for(const f of o['cad-manifest'])manifests.push(new Uint8Array(await manifestBytes(f)));
 let sourceDigests={};
 if(o['cad-sources']){
  // the paths come from the manifests, which are untrusted: digestsInside refuses one that leaves --cad-sources
  const cited=manifests.flatMap(b=>{try{return JSON.parse(new TextDecoder().decode(b)).parts.flatMap(p=>p.parameters.map(x=>x.source?.path));}catch{return [];/* the build refuses the manifest */}});
  sourceDigests=await digestsInside(o['cad-sources'],strings(cited));
 }
 const lock=await readFile(join(root,'robotics/cad-intake/requirements.lock')).catch(()=>null);
 cad={manifests,measures:await Promise.all(o['cad-measure'].map(bytes)),policy:o['cad-policy']?await bytes(o['cad-policy']):null,sourceDigests,toolLockSha256:lock?sha(lock):null};
}
const inputs={candidate:await Promise.all((await walk(o.candidate)).map(async p=>({path:posix(p),bytes:await bytes(join(o.candidate,p))}))),
 cadTree,mbom:await bytes(o.mbom),policy:await bytes(o.policy),options:o.options?await bytes(o.options):null,date:o.date,fileDigests,...cad?{cad}:{}};
const r=await buildManufacturingPackage(inputs,command==='quote'?o.option:[]);
if(!r.ok){for(const p of r.problems)console.error(`REFUSED ${p.code} ${p.path} ${p.detail}`);process.exit(2);}
if(command==='quote'){const {renderQuoteMarkdown}=await tsImport(join(root,'packages/lab-runtime/src/engineering/manufacturing/quote.ts'),import.meta.url);process.stdout.write(renderQuoteMarkdown(r.quote));process.exit(0);}
const show=()=>{console.log(`manufacturable=${r.manifest.manufacturable} quote=${r.quote.status} ${r.manifest.blockers.length} blocker(s)`);for(const b of r.manifest.blockers)console.log(`BLOCKER ${b.code} ${b.path} ${b.detail}`);};
if(command==='check'){show();process.exit(r.manifest.manufacturable?0:1);}
const existing=await readdir(o.out).catch(()=>[]);
if(existing.length&&!o.update)usage(`OUT_NOT_EMPTY:${o.out} (use --update to replace it)`);
await rm(o.out,{recursive:true,force:true});
for(const f of r.files){await mkdir(dirname(join(o.out,f.path)),{recursive:true});await writeFile(join(o.out,f.path),f.bytes);}
console.log(`wrote ${r.files.length} files to ${o.out}`);show();process.exit(0);
