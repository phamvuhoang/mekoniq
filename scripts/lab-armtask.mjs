#!/usr/bin/env node
// Headless arm task runs on the MuJoCo xArm 6 (A0 spec §6, §7.6 HIF04): no gateway, no Lab. The pinned .venv-mujoco and the source tree's robotics/simulation-mujoco (worker, lock, arm-cell-v1 fixture).
//   node scripts/lab-armtask.mjs run --scenario MJ-ARM-PP01 --seed N --out DIR
//   node scripts/lab-armtask.mjs campaign --id handoff-standin-v1 --out DIR [--only run-01,run-12]
//   node scripts/lab-armtask.mjs sample --run DIR --out DIR
// run: DIR/arm-task-report.json (ArmTaskReportV1), DIR/run-report.json, the run's own files under DIR/run; passes when it conforms as campaign case run-01 does (nominal stand-in).
// campaign: DIR/campaign.json (the result, `only` (null = every case), the campaign document's sha256), one DIR/<case id> per case (the run's files and its arm-task-report.json).
// Both end with DIR/manifest.json: sha256 and size of every other file under DIR. DIR must not exist. Nothing is accepted: accepted:false everywhere.
// sample (A0 WEB19, the Lab's static samples/arm-task): from the directory of one `run` whose every file matches its manifest (none unlisted), completed, at a clean source commit, with an
// arm-task-report.json valid against arm-task-report-v1 and equal to the run report's: DIR/arm-task-report.json (the run's bytes) and DIR/manifest.json (sourceCommit, scenario, seed, its sha256).
// Exit 0 every case passed (sample: written), 1 a case failed or a run broke (sample: the run is refused, nothing written), 2 bad usage, an existing DIR or a missing prerequisite (nothing ran;
// sample: no run manifest), 130/143 on SIGINT/SIGTERM (the running run is closed first).
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,readFileSync,readdirSync} from 'node:fs';
import {mkdir,mkdtemp,readdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tsImport} from 'tsx/esm/api';
import {sourceCommit} from './repo-identity.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),workerRoot=join(root,'robotics/simulation-mujoco'),python=join(root,'.venv-mujoco/bin/python');
const usage=(m)=>{console.error(`${m}\nusage: lab-armtask.mjs run --scenario MJ-ARM-PP01 --seed N --out DIR | campaign --id handoff-standin-v1 --out DIR [--only run-01,run-12] | sample --run DIR --out DIR | replay --record DIR --out DIR [--tolerance FILE]`);process.exit(2);};
const SCHEMA={run:{scenario:true,seed:true,out:true},campaign:{id:true,out:true,only:false},sample:{run:true,out:true},replay:{record:true,out:true,tolerance:false}};
const [command,...argv]=process.argv.slice(2),schema=SCHEMA[command],o={};
if(!schema)usage(`UNKNOWN_COMMAND:${command??''}`);
for(let i=0;i<argv.length;i++){const a=argv[i],k=a.startsWith('--')?a.slice(2):'';if(!Object.hasOwn(schema,k))usage(`UNKNOWN_OPTION:${a}`);if(Object.hasOwn(o,k))usage(`DUPLICATE_OPTION:${a}`);
 const v=argv[++i];if(v===undefined||v.startsWith('--')||/[\0\n\r]/.test(v)||v.length>1024)usage(`MISSING_VALUE:${a}`);o[k]=v;}
for(const [k,required] of Object.entries(schema))if(required&&!o[k])usage(`MISSING_OPTION:--${k}`);
const out=resolve(o.out);if((()=>{try{lstatSync(out);return true;}catch{return false;}})())usage(`OUT_EXISTS: ${out}`);
const sha=b=>createHash('sha256').update(b).digest('hex'),json=v=>JSON.stringify(v,null,2)+'\n';
if(command==='replay'){
 let run,temp;
 try{
  const rt=p=>tsImport(join(root,'packages/lab-runtime/src/v2',p),import.meta.url);
  const [{readTeachRecord},{readArmCellFixture},{createArmTaskRun},{defaultCatalog,ARM_ONLY_SET_ID},{mujocoFromOptions}]=await Promise.all(['armtask/teach-record.ts','armtask/fixture.ts','armtask/runner.ts','capabilities.ts','simulation3d/mujoco.ts'].map(rt));
  const record=await readTeachRecord(resolve(o.record)),identity=record.manifest.identity,simulation=identity.plant.id==='mujoco_arm';
  let tolerance;if(o.tolerance){const f=resolve(o.tolerance),st=lstatSync(f);if(!st.isFile()||st.size>1024)throw Error('REPLAY_TOLERANCE_INVALID');tolerance=JSON.parse(readFileSync(f,'utf8'));}
  temp=await mkdtemp(join(tmpdir(),'arm-replay-'));const cell=readArmCellFixture(workerRoot);
  let runtime,catalog=defaultCatalog;if(simulation){const probe=await mujocoFromOptions({enabled:true,python,workerRoot,lockPath:join(workerRoot,'requirements.lock'),directory:join(temp,'probe')});runtime=probe.arm.runtime;catalog={...defaultCatalog,backends:defaultCatalog.backends.map(b=>b.id===probe.arm.capability.id?probe.arm.capability:b)};if(!runtime)throw Error('MUJOCO_PREREQUISITE_MISSING');}
  const input={project:cell.project,scenarioId:identity.scenario.id,scenarioRevision:identity.scenario.revision,seed:identity.seed,mode:simulation?'simulation':'mock',backendSetId:simulation?ARM_ONLY_SET_ID:'mock-arm',access:'simulated',sourceCommit:sourceCommit(root),armTask:{replayOf:{runId:identity.runId}}};
  run=await createArmTaskRun(input,{runtime,catalog,directory:join(temp,'run'),enabledBackends:[identity.plant.id],teachReplay:{record,tolerance}});
  let v=await run.start();while(v.run.status==='running')v=await run.action({kind:'step',actionId:'replay-'+v.run.runRevision,expectedRevision:v.run.runRevision,payload:{ticks:1000}});
  const result=(await run.report()).armTask.replay;if(!result)throw Error('REPLAY_RESULT_MISSING');
  await mkdir(out,{recursive:false});await writeFile(join(out,'replay-result.json'),json(result),{flag:'wx'});console.log(json(result));process.exitCode=result.match?0:1;
 }catch(e){console.error(e.message);process.exitCode=2;}
 finally{await run?.close();if(temp)await rm(temp,{recursive:true,force:true});}
 process.exit(process.exitCode);
}
if(command==='sample'){
 const run=resolve(o.run),refuse=m=>{console.error(m);process.exit(1);};let m;
 try{m=JSON.parse(readFileSync(join(run,'manifest.json'),'utf8'));}catch{usage(`RUN_UNREADABLE: ${run}`);}
 // the files on disk are exactly the listed ones (so every read stays under the run), each with its listed size and sha256
 const listed=new Map((Array.isArray(m.files)?m.files:[]).map(f=>[f?.path,f])),onDisk=readdirSync(run,{recursive:true,withFileTypes:true}).filter(e=>e.isFile()).map(e=>relative(run,join(e.parentPath,e.name))).filter(p=>p!=='manifest.json');
 const bad=[...onDisk.filter(p=>!listed.has(p)).map(p=>'unlisted '+p),...[...listed.keys()].filter(p=>!onDisk.includes(p)).map(p=>'missing '+p),
  ...onDisk.filter(p=>{const f=listed.get(p),b=readFileSync(join(run,p));return f&&(b.length!==f.bytes||sha(b)!==f.sha256);})];
 if(bad.length)refuse(`SAMPLE_RUN_HASH_MISMATCH: ${bad.join(', ')}`);
 let report,armBytes,arm;try{report=JSON.parse(readFileSync(join(run,'run-report.json'),'utf8'));armBytes=readFileSync(join(run,'arm-task-report.json'));arm=JSON.parse(armBytes.toString('utf8'));}catch(e){refuse(`SAMPLE_RUN_UNREADABLE: ${e.message}`);}
 const {validateArmTaskReport}=await tsImport(join(root,'packages/lab-runtime/src/v2/navigation2d/contracts.ts'),import.meta.url),why=[];
 if(m.command!=='run')why.push('SAMPLE_NOT_A_RUN');
 if(!/^[0-9a-f]{40}$/.test(m.sourceCommit??'')||report.manifest?.sourceCommit!==m.sourceCommit)why.push('SAMPLE_RUN_NOT_CLEAN');
 if(report.outcome?.status!=='completed')why.push('SAMPLE_RUN_NOT_COMPLETED');
 if(m.accepted!==false||m.calibration!=='not_calibrated'||report.manifest?.calibration?.status!=='not_calibrated')why.push('SAMPLE_RUN_LABELS');
 if(!validateArmTaskReport(arm).ok)why.push('SAMPLE_REPORT_INVALID');
 if(JSON.stringify(report.armTask)!==JSON.stringify(arm)||arm.scenario?.id!==m.scenarioId||arm.seed!==m.seed)why.push('SAMPLE_REPORT_MISMATCH');
 if(why.length)refuse(why.join(' '));
 await mkdir(out,{recursive:true});await writeFile(join(out,'arm-task-report.json'),armBytes,{flag:'wx'});
 await writeFile(join(out,'manifest.json'),json({schemaVersion:1,documentType:'arm-task-sample',accepted:false,calibration:'not_calibrated',provenance:'assumed',sourceCommit:m.sourceCommit,scenarioId:m.scenarioId,seed:m.seed,
  files:[{path:'arm-task-report.json',sha256:sha(armBytes)}]}),{flag:'wx'});
 await new Promise(r=>process.stdout.write(JSON.stringify({command,sourceCommit:m.sourceCommit,scenarioId:m.scenarioId,seed:m.seed,out})+'\n',r));process.exit(0);
}
const rt=p=>tsImport(join(root,'packages/lab-runtime/src/v2',p),import.meta.url);
const [{runArmTask,runStandinCampaign,standinCases,judgeStandinCase},{readArmCellFixture},{defaultCatalog,ARM_ONLY_SET_ID},{mujocoFromOptions}]=await Promise.all(['armtask/campaign.ts','armtask/fixture.ts','capabilities.ts','simulation3d/mujoco.ts'].map(rt));
const cell=readArmCellFixture(workerRoot);
// everything the request names is checked before anything starts
let campaign,campaignBytes,only;
if(command==='run'){
 if(!defaultCatalog.sets[ARM_ONLY_SET_ID].scenarioIds.includes(o.scenario))usage(`SCENARIO_NOT_ARM_ONLY: ${o.scenario} (${defaultCatalog.sets[ARM_ONLY_SET_ID].scenarioIds.join(', ')})`);
 if(!/^[0-9]{1,10}$/.test(o.seed)||Number(o.seed)>0xffffffff)usage(`INVALID_SEED: ${o.seed}`);
}else{
 if(!/^[A-Za-z0-9_-]{1,64}$/.test(o.id))usage(`INVALID_CAMPAIGN_ID: ${o.id}`);
 try{campaignBytes=readFileSync(join(workerRoot,'campaigns',`${o.id}.json`));campaign=JSON.parse(campaignBytes.toString('utf8'));}catch{usage(`CAMPAIGN_UNREADABLE: ${o.id}`);}
 let ids;try{ids=standinCases(campaign,cell.handoff).map(c=>c.id);}catch(e){usage(e.message);}
 if(o.only!==undefined){only=o.only.split(',');const unknown=only.filter(id=>!ids.includes(id));if(!only.length||unknown.length)usage(`UNKNOWN_CASE: ${unknown.join(',')||o.only}`);}
}
const head=sourceCommit(root),dirty=spawnSync('git',['status','--porcelain','--untracked-files=all'],{cwd:root,encoding:'utf8'}).stdout.trim(),commit=head+(dirty?'-dirty':'');
// a signal stops the run between steps; the run is closed (its worker ended) before the exit
const abort=new globalThis.AbortController();let signalled=0;
for(const [sig,code] of [['SIGINT',130],['SIGTERM',143]])process.on(sig,()=>{if(!signalled){signalled=code;abort.abort();}});
async function files(dir){const all=[];for(const e of await readdir(dir,{withFileTypes:true,recursive:true}))if(e.isFile())all.push(join(e.parentPath,e.name));
 return Promise.all(all.map(async p=>{const b=await readFile(p);return {path:relative(out,p),bytes:b.length,sha256:sha(b)};})).then(f=>f.filter(x=>x.path!=='manifest.json').sort((a,b)=>a.path<b.path?-1:1));}
const probe=await mkdtemp(join(tmpdir(),'lab-armtask-probe-'));
let p=null;
try{p=existsSync(python)?await mujocoFromOptions({enabled:true,python,workerRoot,lockPath:join(workerRoot,'requirements.lock'),directory:probe}):null;}
finally{await rm(probe,{recursive:true,force:true});}
if(signalled)process.exit(signalled);
if(!p?.arm.runtime){console.error(`MUJOCO_PREREQUISITE_MISSING: ${p?p.arm.capability.reason:`${python} is missing`}`);process.exit(2);}
const runtime=p.arm.runtime;
await mkdir(out,{recursive:true});
try{
 let verdicts,summary;
 if(command==='run'){
  const {view,report}=await runArmTask({runtime,directory:join(out,'run'),cell,scenarioId:o.scenario,seed:Number(o.seed),sourceCommit:commit,signal:abort.signal});
  const v=judgeStandinCase({id:'run',offsetM:[0,0,0],expect:'conform'},report.armTask,cell.handoff);verdicts=[v.verdict];
  await writeFile(join(out,'arm-task-report.json'),json(report.armTask),{flag:'wx'});await writeFile(join(out,'run-report.json'),json(report),{flag:'wx'});
  summary={command,scenarioId:o.scenario,seed:Number(o.seed),status:view.run.status,tick:view.tick,...v};
 }else{
  const r=await runStandinCampaign({runtime,directory:out,campaign,cell,...only?{only}:{},sourceCommit:commit,signal:abort.signal});
  for(const c of r.cases)await writeFile(join(out,c.id,'arm-task-report.json'),json(c.armTask),{flag:'wx'});
  await writeFile(join(out,'campaign.json'),json({...r,only:only??null,campaignSha256:sha(campaignBytes),sourceCommit:commit,calibration:'not_calibrated',provenance:'assumed',accepted:false}),{flag:'wx'});
  verdicts=r.cases.map(c=>c.verdict);summary={command,campaignId:r.campaignId,cases:r.cases.map(c=>({id:c.id,verdict:c.verdict,reasons:c.reasons})),maxPlaceOffsetM:r.maxPlaceOffsetM};
 }
 await writeFile(join(out,'manifest.json'),json({schemaVersion:1,command,sourceCommit:commit,...command==='run'?{scenarioId:o.scenario,seed:Number(o.seed)}:{campaignId:o.id,campaignSha256:sha(campaignBytes),...only?{only}:{}},
  handoffInterfaceDigest:cell.handoff.digest,files:await files(out),calibration:'not_calibrated',provenance:'assumed',accepted:false}),{flag:'wx'});
 console.log(JSON.stringify({...summary,out}));
 process.exitCode=signalled||(verdicts.length&&verdicts.every(v=>v==='pass')?0:1);
}catch(e){console.error(signalled?`ABORTED: ${e.message}`:e.stack??String(e));process.exitCode=signalled||1;}
