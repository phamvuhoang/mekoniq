// Writes the generated half of robotics/manufacturing/fixtures/serve-cad-poc-v1 (S-CAD plan 04 Task 6): tree.json, mbom.json and package/, from the committed manifest, measures and CAD files.
// No Python and no CAD script runs here (T-D22). --check compares bytes instead and exits 1 when they differ.
//   pnpm exec tsx scripts/author-serve-cad-poc.mts [--check]
import {createHash} from 'node:crypto';
import {mkdir,readdir,readFile,rm,writeFile} from 'node:fs/promises';
import {dirname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {importCad,type CadExportManifestV1} from '../packages/lab-runtime/src/engineering/manufacturing/cad-import';
import {sealMfg,type CadTreeV1,type MbomPlanV1} from '../packages/lab-runtime/src/engineering/manufacturing/contracts';
import {buildManufacturingPackage} from '../packages/lab-runtime/src/engineering/manufacturing/package';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),fixtures=join(root,'robotics/manufacturing/fixtures'),poc=join(fixtures,'serve-cad-poc-v1'),ref=join(fixtures,'serve-hw-b-ref-package');
const bytes=async(f:string)=>new Uint8Array(await readFile(f)),read=async<T>(f:string)=>JSON.parse(await readFile(f,'utf8')) as T,sha=async(f:string)=>createHash('sha256').update(await readFile(f)).digest('hex');
const text=(v:unknown)=>new TextEncoder().encode(JSON.stringify(v,null,2)+'\n');
const walk=async(d:string,p=''):Promise<string[]>=>(await Promise.all((await readdir(join(d,p),{withFileTypes:true}).catch(()=>[])).map(e=>e.isDirectory()?walk(d,join(p,e.name)):[join(p,e.name)]))).flat();
const digests=async(dir:string,paths:string[])=>Object.fromEntries(await Promise.all([...new Set(paths)].sort().map(async p=>[p,await sha(join(dir,p))] as const)));

const manifest=await read<CadExportManifestV1>(join(poc,'manifest.json'));
const imported=importCad(await read<CadTreeV1>(join(fixtures,'serve-cad-ref-v1.json')),manifest,await digests(poc,manifest.parts.flatMap(p=>[p.file,p.source].flatMap(f=>f?[f.path]:[]))));
if(!imported.ok)throw new Error(JSON.stringify(imported.problems));
const tree=imported.tree;

// the reference plan, for this tree, with the one line the bracket adds and the step that mounts it
const {digest:_,...plan}=await read<MbomPlanV1>(join(fixtures,'serve-mbom-hw-b-ref-v1.json'));void _;
const final=plan.finalAssembly,mount={id:'FA/01A',text:{vi:'Gắn giá đỡ LiDAR LD19 vào khung.',en:'Fix the LD19 LiDAR bracket to the frame.'},labourMinutes:{value:5,source:{kind:'assumed' as const,locator:'S-CAD PoC trial part, not measured'}}};
const mbom=sealMfg<MbomPlanV1>({...plan,id:'serve-mbom-hw-b-poc-v1',cadTree:{id:tree.id,revision:tree.revision},
 finalAssembly:{...final,consumes:[...final.consumes,{ebomLineId:'cad/lidar-bracket'}],steps:[final.steps[0]!,mount,...final.steps.slice(1)]}});

const inputs=join(ref,'inputs'),candidate=join(inputs,'candidate');
const built=await buildManufacturingPackage({
 candidate:await Promise.all((await walk(candidate)).sort().map(async p=>({path:p.split(sep).join('/'),bytes:await bytes(join(candidate,p))}))),
 cadTree:text(tree),mbom:text(mbom),policy:await bytes(join(inputs,'quote-policy.json')),options:await bytes(join(inputs,'config-options.json')),
 date:(await read<{date:string}>(join(ref,'manifest.json'))).date,
 fileDigests:await digests(poc,tree.nodes.flatMap(n=>n.file?[n.file.path]:[])),
 cad:{manifests:[await bytes(join(poc,'manifest.json'))],measures:await Promise.all(manifest.parts.map(p=>bytes(join(poc,'measures',`${p.file!.sha256}.json`)))),
  policy:await bytes(join(fixtures,'cad-intake-policy-v1.json')),sourceDigests:await digests(root,manifest.parts.flatMap(p=>p.parameters.flatMap(x=>x.source?[x.source.path]:[]))),
  toolLockSha256:await sha(join(root,'robotics/cad-intake/requirements.lock'))},
});
if(!built.ok)throw new Error(JSON.stringify(built.problems));
const files=new Map<string,Uint8Array>([['tree.json',text(tree)],['mbom.json',text(mbom)],...built.files.map(f=>[`package/${f.path}`,f.bytes] as [string,Uint8Array])]);

if(process.argv.includes('--check')){
 const different:string[]=[];
 for(const [p,b] of files){const have=await readFile(join(poc,p)).catch(()=>null);if(!have||!have.equals(b))different.push(p);}
 for(const p of await walk(join(poc,'package')))if(!files.has(`package/${p.split(sep).join('/')}`))different.push(`package/${p} (not generated)`);
 if(different.length){console.error(different.map(p=>`DIFFERS ${p}`).join('\n'));process.exit(1);}
 console.log(`the CAD PoC matches its inputs (${files.size} generated files)`);
}else{
 await rm(join(poc,'package'),{recursive:true,force:true});
 for(const [p,b] of files){await mkdir(dirname(join(poc,p)),{recursive:true});await writeFile(join(poc,p),b);}
 console.log(`wrote ${files.size} files; manufacturable=${built.manifest.manufacturable} ${built.manifest.blockers.length} blocker(s)`);
}
