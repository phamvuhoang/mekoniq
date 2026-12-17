// A1 WEB22: the offline arm cell report sample, built by the product itself: source `scripts/lab-arm.mjs feasibility` on the coffee-bar-cell-v1 fixture (no engine, no
// simulated run). Writes public/samples/arm-cell-report/{layout.json,report.json,manifest.json} and the catalog entry; the page checks each file's sha256 before it shows.
//   pnpm exec tsx scripts/build-arm-cell-sample.mts           write (needs a clean source tree: the manifest names the source commit)
//   pnpm exec tsx scripts/build-arm-cell-sample.mts --check   0 when layout.json and report.json are what the product builds now, 1 otherwise
//   pnpm exec tsx scripts/build-arm-cell-sample.mts --check --digests   writes nothing, prints {file: sha256} of what the product builds here (the report differs per architecture)
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
// @ts-expect-error plain ESM helper without types
import {sourceCommit,sourceDirty} from '../../../scripts/repo-identity.mjs';
const lab=resolve(dirname(fileURLToPath(import.meta.url)),'..'),source=resolve(lab,'../..'),out=join(lab,'public/samples/arm-cell-report'),FILES=['layout.json','report.json'];
const sha=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex'),check=process.argv.includes('--check');
const tmp=await mkdtemp(join(tmpdir(),'arm-cell-sample-'));
try{
 const r=spawnSync(process.execPath,[join(source,'scripts/lab-arm.mjs'),'feasibility','--layout',join(source,'robotics/simulation-mujoco/fixtures/coffee-bar-cell-v1/layout.json'),'--out',join(tmp,'r')],{cwd:source,encoding:'utf8'});
 // 1: written, a station not reachable (the fixture's handoff under the plan policy); anything else wrote no report
 if(r.status!==0&&r.status!==1){console.error(`ARM_CELL_SAMPLE_BUILD_FAILED: ${r.stdout}${r.stderr}`);process.exit(1);}
 const built:Record<string,Buffer>={'layout.json':await readFile(join(tmp,'r/inputs/layout.json')),'report.json':await readFile(join(tmp,'r/report.json'))};
 if(check&&process.argv.includes('--digests')){console.log(JSON.stringify(Object.fromEntries(FILES.map(f=>[f,sha(built[f]!)]))));process.exit(0);}
 if(check){
  const stale=[];for(const f of FILES){const have=await readFile(join(out,f)).catch(()=>null);if(!have||!have.equals(built[f]!))stale.push(f);}
  const m=JSON.parse(await readFile(join(out,'manifest.json'),'utf8').catch(()=>'{}'));for(const f of FILES)if(m.files?.find((x:{path:string})=>x.path===f)?.sha256!==sha(built[f]!))stale.push(`manifest:${f}`);
  if(stale.length){console.log(`ARM_CELL_SAMPLE_STALE ${stale.join(' ')}`);process.exit(1);}
  console.log('arm cell sample matches');process.exit(0);
 }
 if(sourceDirty(source).trim()){console.error('SOURCE_DIRTY: commit the source before building the sample');process.exit(1);}
 await mkdir(out,{recursive:true});for(const f of FILES)await writeFile(join(out,f),built[f]!);
 const manifest=JSON.stringify({schemaVersion:1,documentType:'arm-cell-report-sample',accepted:false,calibration:'not_calibrated',provenance:'assumed',sourceCommit:sourceCommit(source).trim(),
  files:FILES.map(path=>({path,sha256:sha(built[path]!)}))},null,2)+'\n';
 await writeFile(join(out,'manifest.json'),manifest);
 const catalogPath=join(lab,'public/samples/catalog.json'),kept=JSON.parse(await readFile(catalogPath,'utf8')).filter((e:{id:string})=>e.id!=='arm-cell-report');
 await writeFile(catalogPath,JSON.stringify([...kept,{id:'arm-cell-report',kind:'arm_cell_report',manifest:'samples/arm-cell-report/manifest.json',sha256:sha(Buffer.from(manifest)),calibration:'not_calibrated',accepted:false}],null,2)+'\n');
 console.log('wrote public/samples/arm-cell-report');
}finally{await rm(tmp,{recursive:true,force:true});}
