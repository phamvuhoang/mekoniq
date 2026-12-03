#!/usr/bin/env node
// R7.1 manufacturing package, offline, from files (spec MKQ-ENG-R7-01 §7). Inputs: an R5 hardware candidate package (scripts/lab-hardware.mjs package), a CAD tree,
// an MBOM plan, a quote policy and optional configuration options.
//   node scripts/lab-manufacturing.mjs check  --candidate DIR --cad FILE --mbom FILE --policy FILE [--options FILE] --date D [--files DIR]   0 manufacturable, 1 blockers, 2 refused/usage
//   node scripts/lab-manufacturing.mjs build  … --out DIR [--files DIR] [--update]    writes the package (also with blockers); a non-empty DIR needs --update
//   node scripts/lab-manufacturing.mjs quote  … [--option ID]…                          prints quote.md for the configuration to stdout
//   node scripts/lab-manufacturing.mjs verify --package DIR                             0 when the package reads back and regenerates byte for byte
// S-CAD (spec MKQ-ENG-SCAD-01). No command here runs a CAD source script; its bytes are only hashed (T-D22).
//   node scripts/lab-manufacturing.mjs import-cad --base FILE --manifest FILE --files DIR --out FILE    0 written, 2 refused/usage
import {mkdir,readFile,readdir,realpath,rm,stat,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tsImport} from 'tsx/esm/api';
// any crash (unreadable input, malformed tree) is a refusal (2), never confused with 1 = blockers
const crash=(e)=>{console.error(`REFUSED INPUT_UNREADABLE ${e?.message??e}`);process.exit(2);};
process.on('uncaughtException',crash);process.on('unhandledRejection',crash);
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const usage=(m)=>{console.error(`${m}\nusage: lab-manufacturing.mjs check|build|quote|verify --candidate DIR --cad FILE --mbom FILE --policy FILE [--options FILE] --date YYYY-MM-DD [--files DIR] [--out DIR] [--update] [--option ID] [--package DIR]\n       lab-manufacturing.mjs import-cad --base FILE --manifest FILE --files DIR --out FILE`);process.exit(2);};
const refuse=(m)=>{console.error(`REFUSED ${m}`);process.exit(2);};
const [command,...args]=process.argv.slice(2),o={option:[]};
for(let i=0;i<args.length;i++){
 const a=args[i];
 if(a==='--update'){o.update=true;continue;}
 if(!['--candidate','--cad','--mbom','--policy','--options','--date','--files','--out','--option','--package','--base','--manifest'].includes(a)||!args[i+1]||args[i+1].startsWith('--'))usage(`BAD_ARGUMENT:${a}`);
 const v=args[++i];
 if(a==='--option')o.option.push(v);else o[a.slice(2)]=a==='--date'?v:resolve(v);
}
if(!['check','build','quote','verify','import-cad'].includes(command??''))usage(`UNKNOWN_COMMAND:${command??''}`);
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
const readManifest=async(f)=>{
 const {CAD_LIMITS}=await cadModule();
 if((await stat(f)).size>CAD_LIMITS.manifestBytes)refuse(`CAD_LIMIT ${f} is over ${CAD_LIMITS.manifestBytes} bytes`);
 return JSON.parse(await readFile(f,'utf8'));
};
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
const inputs={candidate:await Promise.all((await walk(o.candidate)).map(async p=>({path:posix(p),bytes:await bytes(join(o.candidate,p))}))),
 cadTree,mbom:await bytes(o.mbom),policy:await bytes(o.policy),options:o.options?await bytes(o.options):null,date:o.date,fileDigests};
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
