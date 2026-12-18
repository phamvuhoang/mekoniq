// Build a portable copy from the pinned HTTP runtime. Give the copy a stable public run identifier
// and use gzip’s portable OS header value. Both original and portable copies must replay exactly.
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import {once} from 'node:events';
import {access,mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {checkedRuntime} from './runtime-artifact.mjs';
import {armTaskWorker} from './start-mock.mjs';
import {SOURCE_PATHSPEC} from '../../../scripts/repo-identity.mjs';
import {assertTeachReplay,portableExactReceipt} from './teach-replay-expectation';

const lab=resolve(dirname(fileURLToPath(import.meta.url)),'..'),source=resolve(lab,'../..');
const id='arm-teach-replay',publicId='mock-arm-teach-sample-v1',out=join(lab,'public/samples',id);
const tmp=await mkdtemp(join(tmpdir(),'arm-teach-sample-'));
const lock=JSON.parse(await readFile(join(lab,'config/source-runtime.lock.json'),'utf8'));
let install=lab;
// CI starts from a clean clone. Rebuild the exact pinned artifact into the temporary
// directory when it is absent: export from a detached worktree at the pinned source commit
// (deps from the local pnpm store, --offline), never from HEAD. checkedRuntime verifies its identity and bytes.
try{await access(join(lab,'.runtime',lock.artifactSha256,lock.entrypoint));}
catch{
 install=tmp;await mkdir(join(install,'config'));await writeFile(join(install,'config/source-runtime.lock.json'),JSON.stringify(lock));
 const pinned=join(tmp,'pinned-source');let added=false;
 try{
  execFileSync('git',['worktree','add','--detach',pinned,lock.sourceCommit],{cwd:source,stdio:'ignore'});added=true;
  execFileSync('pnpm',['install','--frozen-lockfile','--offline'],{cwd:pinned,stdio:'ignore',timeout:120000});
  execFileSync(process.execPath,[join(pinned,'scripts/export-lab-runtime.mjs'),join(install,'.runtime',lock.artifactSha256)],{cwd:pinned,stdio:'ignore',timeout:60000});
 }finally{if(added)execFileSync('git',['worktree','remove','--force',pinned],{cwd:source,stdio:'ignore'});}
}
const {file}=await checkedRuntime(install),worker=await armTaskWorker(install,lock,source);
// The replay CLI and its tracked source dependencies must be the pinned bytes.
 // Operator-created Python environments are outside this comparison. docs/ holds no runtime or replay dependency.
execFileSync('git',['diff','--quiet',lock.sourceCommit,'--',...SOURCE_PATHSPEC,':(exclude)docs'],{cwd:source});
if(worker.note)throw Error(worker.note);
const json=(v:unknown)=>Buffer.from(JSON.stringify(v,null,2)+'\n');
const sha=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
const check=process.argv.includes('--check');
const reservation=createServer().listen(0,'127.0.0.1');await once(reservation,'listening');
const port=(reservation.address() as {port:number}).port;
await new Promise<void>((ok,fail)=>reservation.close(e=>e?fail(e):ok()));
const accessKey=randomBytes(32).toString('hex'),data=join(tmp,'runs'),base='http://127.0.0.1:'+port+'/lab/v2/';
const child=spawn(process.execPath,[file,'--port',String(port),'--data-dir',data,...worker.args],{
 cwd:source,env:{PATH:process.env.PATH,MEKONIQ_LAB_ACCESS_KEY:accessKey},stdio:'ignore'
});
const stopped=once(child,'exit');
try{
 let ready=false;
 for(let i=0;i<100&&!ready;i++){
  if(child.exitCode!==null)throw Error('SAMPLE_RUNTIME_EXITED');
  try{ready=(await fetch(base+'health')).ok;}catch{/* starting */}
  if(!ready)await delay(50);
 }
 assert.ok(ready,'SAMPLE_RUNTIME_NOT_READY');
 const headers:Record<string,string>={'content-type':'application/json',Origin:'http://127.0.0.1:4175'};
 async function api(path:string,body?:unknown){
  const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers,...body===undefined?{}:{body:JSON.stringify(body)}});
  const v=await r.json();if(!r.ok)throw Error(`SAMPLE_GATEWAY ${path} ${r.status} ${v.code??v.error??''}`);
  return {v,r};
 }
 const {r,v:session}=await api('sessions',{token:accessKey});
 headers.Cookie=r.headers.get('set-cookie')!.split(';')[0]!;headers['X-CSRF-Token']=session.csrfToken;
 const project=JSON.parse(await readFile(join(lab,'fixtures/engineering/arm-cell-v1/project.json'),'utf8'));
 const input={project,scenarioId:'ARM-TEACH01',scenarioRevision:1,seed:42,mode:'mock',backendSetId:'mock-arm',access:'simulated',runtimeIdentity:{sourceCommit:lock.sourceCommit,schemaHash:lock.schemaHash}};
 let view=(await api('runs',input)).v;
 const runId=view.run.id;
 async function act(kind:string,payload:unknown={}){
  view=(await api('runs/'+view.run.id+'/actions',{kind,actionId:kind+'-'+view.run.runRevision,expectedRevision:view.run.runRevision,payload})).v;
 }
 await act('start');await act('saveWaypoint',{name:'initial'});await act('step',{ticks:5});
 await act('jog',{mode:'joint',joint:0,deltaRad:.025});await act('step',{ticks:50});
 await act('saveWaypoint',{name:'shifted'});await act('gripper',{openingM:.035});await act('step',{ticks:5});
 const draft={schemaVersion:1,documentType:'arm-program-set',id:'two-points',revision:1,modelId:project.armCollisionProfile.modelId,modelRevision:project.armCollisionProfile.modelRevision,
  taughtIn:{runId:publicId,scenarioId:input.scenarioId,fixture:{id:project.id,revision:1}},provenance:'taught_in_simulation',accepted:false,calibration:'not_calibrated',
  waypoints:Object.fromEntries(view.armTask.teach.waypoints.map(({name,...point}:{name:string})=>[name,point])),programs:{demo:{steps:[{waypoint:'initial'},{waypoint:'shifted'}]}},motion:{profile:'quintic-sync-v1',speedFraction:.5}};
 const program=(await api('arm-cell/seal-program-set',draft)).v;
 await act('runTaught',{program:'demo',programSet:program});await act('step',{ticks:100});
 assert.equal(view.armTask.jobs[0].status,'completed');await act('cancel');
 const record=(await api('runs/'+runId+'/trace')).v;
 view=(await api('runs',{...input,armTask:{replayOf:{runId}}})).v;await act('start');await act('step',{ticks:1000});
 const original=(await api('runs/'+view.run.id+'/report')).v.armTask.replay;
 assert.equal(original.match,true);assert.equal(original.of.manifestSha256,record.manifestSha256);
 const built=new Map<string,Buffer>(),archive=join(tmp,'record');
 await mkdir(archive);
 const dirs=await readdir(data,{withFileTypes:true});
 let rawDir='';
 for(const d of dirs.filter(d=>d.isDirectory())){
  const path=join(data,d.name,'teach-record');
  const b=await readFile(join(path,'manifest.json')).catch(()=>null);
  if(b&&sha(b)===original.of.manifestSha256)rawDir=path;
 }
 assert.ok(rawDir,'SAMPLE_ORIGINAL_RECORD_MISSING');
 const portableChunks=[];
 for(const c of record.manifest.chunks){
  const b=await readFile(join(rawDir,c.path));assert.equal(sha(b),c.sha256);
  // RFC 1952 OS=255 (unknown). The deflate stream, CRC and uncompressed bytes stay intact.
  assert.equal(b.readUInt16LE(0),0x8b1f);assert.equal(b[3],0);b[9]=255;
  portableChunks.push({...c,sha256:sha(b)});
  built.set('record/'+c.path,b);built.set('record/'+c.path+'.bin',b);await writeFile(join(archive,c.path),b);
 }
 // A stable public name allows a byte comparison across independent mock sessions.
 const publishedPlatform=check?JSON.parse(await readFile(join(out,'record/manifest.json'),'utf8')).identity.platform:record.manifest.identity.platform;
 const otherPlatform=publishedPlatform!==record.manifest.identity.platform;
 const manifest={...record.manifest,chunks:portableChunks,identity:{...record.manifest.identity,runId:publicId,platform:publishedPlatform}};
 const bytes=Buffer.from(JSON.stringify(manifest));
 assert.ok([...built.values()].reduce((sum,b)=>sum+b.length,bytes.length)<=256*1024);
 built.set('record/manifest.json',bytes);await writeFile(join(archive,'manifest.json'),bytes);
 const replay=join(tmp,'replay');
 const args=[join(source,'scripts/lab-armtask.mjs'),'replay','--record',archive,'--out',replay];
 const zero={qRad:0,dqRadS:0,gripperM:0,propM:0};
 if(otherPlatform){const tol=join(tmp,'tolerance.json');await writeFile(tol,json(zero));args.push('--tolerance',tol);}
 execFileSync(process.execPath,args,{cwd:source,timeout:60000});
 const localResult=JSON.parse(await readFile(join(replay,'replay-result.json'),'utf8'));
 const ids={publicId,manifestSha256:sha(bytes),platform:publishedPlatform},portableExact=portableExactReceipt(original,ids);
 assertTeachReplay(localResult,original,{...ids,otherPlatform,firstTick:record.manifest.coverage.firstTick});
 // On another host compare the published exact receipt against the exact local
 // run and the zero-tolerance replay of the original platform's record. Build
 // mode always ships the receipt written by the CLI on the recording host.
 const resultBytes=otherPlatform?json(portableExact):await readFile(join(replay,'replay-result.json'));
 if(otherPlatform)console.log('Cross-platform check: '+record.manifest.identity.platform+' against '+publishedPlatform+'; zero-tolerance replay and same state digest');
 built.set('program-set.json',json(program));built.set('replay-result.json',resultBytes);
 const summary=json({schemaVersion:1,documentType:'arm-teach-replay-sample',accepted:false,calibration:'not_calibrated',provenance:'taught_in_simulation',sourceCommit:lock.sourceCommit,files:[...built].map(([path,b])=>({path,sha256:sha(b)}))});
 built.set('manifest.json',summary);
 const catalogPath=join(lab,'public/samples/catalog.json'),catalog=JSON.parse(await readFile(catalogPath,'utf8'));
 const entry={id,kind:'arm_teach_replay',manifest:'samples/'+id+'/manifest.json',sha256:sha(summary),calibration:'not_calibrated',accepted:false};
 if(check){
  for(const [path,b] of built)assert.ok((await readFile(join(out,path))).equals(b),'SAMPLE_STALE: '+path);
  assert.deepEqual(catalog.find((e:{id:string})=>e.id===id),entry);
 }else{
  await mkdir(join(out,'record'),{recursive:true});
  for(const [path,b] of built)await writeFile(join(out,path),b);
  await writeFile(catalogPath,json([...catalog.filter((e:{id:string})=>e.id!==id),entry]));
 }
 console.log(`${check?'Verified':'Built'} ${built.size} files, ${original.ticks} mock ticks, digest ${original.stateDigest}, source ${lock.sourceCommit}`);
}finally{child.kill('SIGTERM');await stopped;await rm(tmp,{recursive:true,force:true});}
