// Builds public/samples/ with the product's own tools; no file is edited by hand. Usage:
//   node scripts/build-samples.mjs --stop-archive <stop-v1 campaign dir> --venue-fleet <RDY03 fleet-comparison.json> --arm-run <lab-armtask run dir>
//   node scripts/build-samples.mjs --arm-run <lab-armtask run dir>     (rebuilds only arm-task and its catalog entry; the other samples stay byte for byte)
// hardware-candidate: `lab-hardware.mjs package` on serve-hw-c-v1 (HW-A compiles to blocked, so it has no package). stop-report: the four S1 stop-report.json files of the archive.
// arm-task (A0 WEB19): source scripts/lab-armtask.mjs sample on the directory of a completed `lab-armtask.mjs run --scenario MJ-ARM-PP01` at a clean source commit.
// venue-report (R6, not in catalog.json; the Venue page opens it): source scripts/build-venue-sample.mts with the fleet comparison of a recorded RDY03 run.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const lab=resolve(dirname(fileURLToPath(import.meta.url)),'..'),source=resolve(lab,'../..'),out=join(lab,'public/samples');
const arg=k=>{const i=process.argv.indexOf(k);return i>0?process.argv[i+1]:undefined;},archive=arg('--stop-archive'),venueFleet=arg('--venue-fleet'),armRun=arg('--arm-run'),armOnly=!!armRun&&!archive&&!venueFleet;
if(!armRun||!armOnly&&(!archive||!venueFleet)){console.error('usage: build-samples.mjs --stop-archive DIR --venue-fleet FILE --arm-run DIR | --arm-run DIR');process.exit(2);}
const sha=b=>createHash('sha256').update(b).digest('hex');
const entry=(id,kind,manifest,bytes)=>({id,kind,manifest,sha256:sha(bytes),calibration:'not_calibrated',accepted:false});
async function armTask(){
 await rm(join(out,'arm-task'),{recursive:true,force:true});
 const r=spawnSync(process.execPath,[join(source,'scripts/lab-armtask.mjs'),'sample','--run',resolve(armRun),'--out',join(out,'arm-task')],{stdio:'inherit',cwd:source});if(r.status!==0)process.exit(r.status??1);
 return entry('arm-task','arm_task','samples/arm-task/manifest.json',await readFile(join(out,'arm-task/manifest.json')));
}
if(armOnly){
 const kept=JSON.parse(await readFile(join(out,'catalog.json'),'utf8')).filter(e=>e.id!=='arm-task');
 await writeFile(join(out,'catalog.json'),JSON.stringify([...kept,await armTask()],null,2)+'\n');console.log('wrote public/samples/arm-task');process.exit(0);
}
await rm(out,{recursive:true,force:true});await mkdir(join(out,'stop-report'),{recursive:true});
const pkg=spawnSync(process.execPath,[join(source,'scripts/lab-hardware.mjs'),'package','--design',join(source,'robotics/catalog/electrical/serve-hw-c-v1.json'),'--out',join(out,'hardware-candidate')],{stdio:'inherit'});
if(pkg.status!==0)process.exit(pkg.status??1);
const files=[];
for(const c of ['s1-normal','s1-protective','s1-emergency-coast','s1-emergency-brake']){
 const bytes=await readFile(join(archive,c,'stop-report.json'));await writeFile(join(out,'stop-report',`${c}.json`),bytes);files.push({path:`${c}.json`,sha256:sha(bytes)});
}
const stopManifest=JSON.stringify({schemaVersion:1,documentType:'stop-report-sample',accepted:false,calibration:'not_calibrated',files},null,2)+'\n';
await writeFile(join(out,'stop-report/manifest.json'),stopManifest);
const hw=await readFile(join(out,'hardware-candidate/manifest.json'));
await writeFile(join(out,'catalog.json'),JSON.stringify([entry('hardware-candidate','hardware_candidate','samples/hardware-candidate/manifest.json',hw),entry('stop-report','stop_report','samples/stop-report/manifest.json',Buffer.from(stopManifest)),await armTask()],null,2)+'\n');
const venue=spawnSync(process.execPath,[join(source,'node_modules/tsx/dist/cli.mjs'),join(source,'scripts/build-venue-sample.mts'),'--fleet',resolve(venueFleet),'--out',join(out,'venue-report')],{stdio:'inherit',cwd:source});
if(venue.status!==0)process.exit(venue.status??1);
const venueFiles=await Promise.all(['venue.json','report.json'].map(async p=>({path:p,sha256:sha(await readFile(join(out,'venue-report',p)))})));
await writeFile(join(out,'venue-report/manifest.json'),JSON.stringify({schemaVersion:1,documentType:'venue-report-sample',accepted:false,calibration:'not_calibrated',files:venueFiles},null,2)+'\n');
console.log('wrote public/samples');
