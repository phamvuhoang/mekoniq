// G-CLOUD5 (A0) rules and supplement reader (scripts/a0-cloud.mjs) on a synthetic supplement: the arm task report is the shipped MJ-ARM-PP01 seed 7 sample (source 1386e5c5), the runner
// artifact and the Cloud Run readback are written here, the handoff interface is the working tree's (the same bytes as at the record's commit), toolCommit is stubbed except in its own test.
import {afterEach,expect,test} from 'vitest';
import {createHash} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
// @ts-expect-error plain ESM script
import {A0_CANDIDATES,a0Base,checkA0Candidate,checkMacBaseline,endTickWithin,checkCld10,scoreCloud,readA0Supplement,toolCommitIssues,indexedQualificationIssues} from '../../scripts/a0-cloud.mjs';
// @ts-expect-error plain ESM script
import {smoke,writeCloudSupplement,toolIdentity,bindCandidate,checkCandidateBytes} from '../../scripts/record-a0-cloud.mjs';
import {createServer} from 'node:http';

type Doc=Record<string,any>;// eslint-disable-line @typescript-eslint/no-explicit-any
const sha=(b:string|Buffer)=>createHash('sha256').update(b).digest('hex'),C1='a0-candidate-01',base1=a0Base(C1),src=base1.sourceCommit,lab=base1.labCommit,imageId='sha256:'+'1'.repeat(64),runUrl='https://github.com/o/r/actions/runs/1/attempts/1';
const iface=JSON.parse(readFileSync('robotics/simulation-mujoco/fixtures/arm-cell-v1/handoff-interface.json','utf8')),armTask=JSON.parse(readFileSync('apps/lab/public/samples/arm-task/arm-task-report.json','utf8'));
const pin={sourceCommit:src,schemaHash:'3'.repeat(64),artifactSha256:'4'.repeat(64),portableToolsDigest:'5'.repeat(64)};
const q={release:'a0',recordKind:'release',candidateId:'a0-candidate-01',accepted:false,acceptedBy:null,identity:{before:{sourceCommit:src},identityStable:true},lab:{commit:lab,pin},
 cases:{CLD10:{status:'not_run'},CLD11:{status:'not_run'}},gates:{'G-CLOUD5':{status:'not_run',accepted:false}}};
const qBytes=Buffer.from(JSON.stringify(q)),sentinels=Buffer.from(JSON.stringify({accepted:false,platform:'darwin-arm64',values:{'arm.mujoco.jobsCompleted':4,'arm.mujoco.endTick':1319}}));
const runId='0f0e0d0c-0b0a-4000-8000-000000000001',url='https://mekoniq-lab-runtime-x-as.a.run.app',origin='https://lab.mekoniq.app',revision='mekoniq-lab-runtime-00011-abc';
const image='asia-southeast1-docker.pkg.dev/mekoniq/lab/mekoniq-lab-runtime@sha256:'+'6'.repeat(64),noTool=()=>[];
const dirs:string[]=[];afterEach(()=>{for(const d of dirs.splice(0))rmSync(d,{recursive:true,force:true});});

const report=(tick=1319,over:Doc={})=>({schemaHash:pin.schemaHash,manifest:{runId,sourceCommit:src,scenario:{id:'MJ-ARM-PP01',revision:1},seed:7,backendSetId:'engineering-mujoco-arm-only-v1',mode:'simulation',access:'simulated'},
 outcome:{status:'completed',tick},armTask:{...structuredClone(armTask),runId},...over});
const actions=(tick:number)=>({created:{runId,runRevision:0,tick:0,status:'ready'},start:{kind:'start',runId,expectedRevision:0,runRevision:1,startTick:0,endTick:0,status:'running'},
 steps:[...Array(Math.ceil(tick/250)).keys()].map(i=>({kind:'step',ticks:250,runId,expectedRevision:i+1,runRevision:i+2,startTick:i*250,endTick:Math.min(tick,(i+1)*250),status:(i+1)*250>=tick?'completed':'running'}))});
function cloudDocs(tick=1319,over:Doc={}){
 const spec={serviceAccountName:'mekoniq-lab-runtime@mekoniq.iam.gserviceaccount.com',timeoutSeconds:3600,containerConcurrency:20,containers:[{image,resources:{limits:{cpu:'1',memory:'2Gi'}},
  env:[{name:'LAB_ALLOW_ORIGIN',value:origin},{name:'LAB_PUBLIC_HOST',value:new URL(url).host},{name:'MEKONIQ_LAB_ACCESS_KEY',valueFrom:{secretKeyRef:{key:'latest',name:'lab-access-key'}}}]}]};
 const ann={'autoscaling.knative.dev/maxScale':'1','autoscaling.knative.dev/minScale':'0','run.googleapis.com/execution-environment':'gen2'},ready=[{type:'Ready',status:'True'}];
 return {deployment:{schema:'mekoniq-cloud-run-deployment/2',accepted:false,project:'mekoniq',region:'asia-southeast1',service:'mekoniq-lab-runtime',url,origin,platform:'linux/amd64',sourceCommit:src,labCommit:lab,
   schemaHash:pin.schemaHash,artifactSha256:pin.artifactSha256,qualification:{sha256:sha(qBytes),candidateId:q.candidateId},revision,image},
  service:{metadata:{name:'mekoniq-lab-runtime',labels:{'cloud.googleapis.com/location':'asia-southeast1'},annotations:{}},spec:{template:{metadata:{name:revision,labels:{},annotations:ann},spec}},
   status:{url,latestReadyRevisionName:revision,traffic:[{revisionName:revision,percent:100}],conditions:ready}},
  revision:{metadata:{name:revision,labels:{'cloud.googleapis.com/location':'asia-southeast1','serving.knative.dev/service':'mekoniq-lab-runtime'},annotations:ann},spec,status:{imageDigest:image,conditions:ready}},
  promotion:{Id:imageId,Os:'linux',Architecture:'amd64',RepoDigests:[image],Config:{Labels:{'org.opencontainers.image.revision':src}}},
  health:{sourceCommit:src,schemaHash:pin.schemaHash,protocolMajor:2,allowOrigin:origin,features:{bearer:true},deployment:{bind:'public'},scenarioIds:['MJ-ARM-PP01'],
   backends:[{id:'mujoco_arm',installed:true,reachable:true,enabled:true}]},
  readiness:{scenarioId:'MJ-ARM-PP01',backendSetId:'engineering-mujoco-arm-only-v1',canStart:true,checks:[{id:'backend:mujoco_arm',status:'ready',reasonCodes:[]}]},
  actions:actions(tick),report:report(tick),archive:{runId,archived:true},...over};
}
/** The deployment as read after the run: by default the same revision, image, traffic and promotion as before. */
const after=(d:Doc)=>Object.fromEntries(['deployment','service','revision','promotion'].map(k=>['after/'+k,structuredClone(d[k])]));
const asFiles=(docs:Doc)=>new Map(Object.entries(docs).map(([k,v])=>[`cloud/${k}.json`,Buffer.from(JSON.stringify(v,null,1)+'\n')]));
/** A whole supplement on disk, its summary's verdicts computed as the producer computes them; `edit` runs before checksums.json is written. */
/** The r6-cld-native.yml artifact as the runner writes it, under `n`; returns its SHA256SUMS. */
function nativeArtifact(n:string,nativeSource=src){
 const f:Record<string,string>={'run.txt':`sha=${nativeSource}\nrunner=r\narch=X64\nurl=${runUrl}\n`,'host.txt':`source=${nativeSource}\nhead=${nativeSource}\nrunner_arch=X64\nrun=${runUrl}\nLinux h 6.8.0 #1 SMP x86_64 GNU/Linux\ndaemon=linux/amd64\n`,
  'image.json':JSON.stringify({Id:imageId,Os:'linux',Architecture:'amd64',revision:nativeSource}),'qualification-exit.txt':'0\n','container/cld07.json':'{}',
  'container/test.json':JSON.stringify({success:true,numFailedTests:0,numPendingTests:0,numPassedTests:1,testResults:[{name:'/w/tests/integration/r6-container.test.ts',assertionResults:[{status:'passed'}]}]})};
 for(const k of ['install','build','container']){f[k+'.log']='ok\n';f[k+'-exit.txt']='0\n';}
 const sums=Object.keys(f).sort().map(k=>`${sha(f[k]!)}  ./${k}`).join('\n')+'\n';
 for(const [k,v] of Object.entries(f)){mkdirSync(dirname(join(n,k)),{recursive:true});writeFileSync(join(n,k),v);}writeFileSync(join(n,'SHA256SUMS'),sums);
 return sums;
}
async function supplement({tick=1319,docs={} as Doc,summary={} as Doc,nativeSource=src,edit=(_d:string)=>{}}={}){
 const dir=mkdtempSync(join(tmpdir(),'a0-cloud-'));dirs.push(dir);
 const put=(p:string,b:string|Buffer)=>{mkdirSync(dirname(join(dir,p)),{recursive:true});writeFileSync(join(dir,p),b);};
 const sums=nativeArtifact(join(dir,'native'),nativeSource);
 const before=cloudDocs(tick),all={...before,...after(before),...docs};for(const [k,v] of Object.entries(all))if(v!==undefined)put(`cloud/${k}.json`,JSON.stringify(v,null,1)+'\n');
 const cases=await scoreCloud(asFiles(Object.fromEntries(Object.entries(all).filter(([,v])=>v!==undefined))),q,qBytes,imageId,iface);
 put('summary.json',JSON.stringify({schema:'mekoniq-a0-cloud/1',accepted:false,qualification:{sha256:sha(qBytes),candidateId:q.candidateId},sourceCommit:src,labCommit:lab,toolCommit:'7'.repeat(40),
  native:{imageId,workflowRun:runUrl,resultSha256:sha(sums)},cases,...summary}));
 edit(dir);
 const files:Record<string,string>={};const walk=(p:string)=>{for(const e of readdirSync(join(dir,p),{withFileTypes:true})){const k=p?p+'/'+e.name:e.name;if(e.isDirectory())walk(k);else files[k]=sha(readFileSync(join(dir,k)));}};walk('');
 writeFileSync(join(dir,'checksums.json'),JSON.stringify({algorithm:'sha256',files}));
 return dir;
}
const read=(dir:string,bytes=qBytes,s=sentinels)=>readA0Supplement(dir,bytes,s,{candidate:C1,iface,tool:noTool,index:noTool});

test('the endTick rule is fixed at 2 % of the Mac 1319: 1293 and 1345 pass, 1292 and 1346 fail',()=>{
 expect([1292,1293,1319,1345,1346].map(t=>endTickWithin(t,1319))).toEqual([false,true,true,true,false]);
 expect([1319.5,Number.NaN,undefined].map(t=>endTickWithin(t,1319))).toEqual([false,false,false]);
});
test('CLD10 on the sample run: every rule passes; a slow end, a place beyond the pinned tolerance, a failed clause, a contact and a missing job each fail by name',async()=>{
 const ok=await checkCld10(report(),iface,base1);expect(ok.issues).toEqual([]);
 expect(ok.measured).toMatchObject({endTick:1319,macEndTick:1319,jobsCompleted:4,maxPlaceOffsetM:0.007890283949538963,placeToleranceM:iface.giver.placeToleranceM});
 for(const t of [1292,1346])expect((await checkCld10(report(t),iface,base1)).issues).toEqual(['CLD10_END_TICK:'+t]);
 for(const t of [1293,1345])expect((await checkCld10(report(t),iface,base1)).issues).toEqual([]);
 const far=report();far.armTask.jobs[3].place.offsetFromStationM=iface.giver.placeToleranceM+1e-6;expect((await checkCld10(far,iface,base1)).issues).toEqual(['CLD10_PLACE_OUTSIDE_LIMIT:place-2']);
 const clause=report();clause.armTask.handoffs[0].clauses.find((c:Doc)=>c.clause==='giver.relativeSpeed').status='fail';
 expect((await checkCld10(clause,iface,base1)).issues).toEqual([`CLD10_CLAUSE_NOT_PASS:${clause.armTask.handoffs[0].propId}:giver.relativeSpeed`]);
 const hit=report();hit.armTask.collisions.sweepHits=1;expect((await checkCld10(hit,iface,base1)).issues).toEqual(['CLD10_COLLISIONS']);
 const job=report();job.armTask.jobs[2].status='failed';job.armTask.jobs[2].reasonCode='LIFT_NOT_REACHED';expect((await checkCld10(job,iface,base1)).issues).toContain('CLD10_JOB_NOT_COMPLETED:pick-2');
 expect((await checkCld10(report(),null,base1)).issues).toEqual(['HANDOFF_INTERFACE_UNREADABLE','CLD10_PLACE_OUTSIDE_LIMIT:place-1','CLD10_PLACE_OUTSIDE_LIMIT:place-2']);
});
test('a complete supplement reads back with CLD10 and CLD11 tested',async()=>{
 expect(await read(await supplement())).toEqual({CLD10:[],CLD11:[]});
});
test('CLD11 passes while CLD10 fails: the revision served the pin and completed the run, but the end tick left the 2 % band',async()=>{
 expect(await read(await supplement({tick:1346}))).toEqual({CLD10:['CLD10_END_TICK:1346'],CLD11:[]});
});
test('one run: the arm task report, the manifest and every action receipt name the same runId; the fixture binds them, another ID breaks the binding by case',async()=>{
 const r=report();expect([r.armTask.runId,r.manifest.runId,...cloudDocs().actions.steps.map((x:Doc)=>x.runId)].every(x=>x===runId)).toBe(true);
 const otherArm=report();otherArm.armTask.runId='0f0e0d0c-0b0a-4000-8000-000000000002';
 expect((await checkCld10(otherArm,iface,base1)).issues).toEqual(['CLD10_RUN_MISMATCH']);
 expect(await read(await supplement({docs:{report:otherArm}}))).toEqual({CLD10:['CLD10_RUN_MISMATCH'],CLD11:['RUN_IDENTITY']});
 const a=cloudDocs().actions;a.steps[2].runId='0f0e0d0c-0b0a-4000-8000-000000000003';
 expect(await read(await supplement({docs:{actions:a}}))).toEqual({CLD10:[],CLD11:['ACTION_RECEIPT_INVALID']});
 // the right identity with a slow end: CLD11 tested, CLD10 failed
 expect(await read(await supplement({tick:1300+46}))).toEqual({CLD10:['CLD10_END_TICK:1346'],CLD11:[]});
});
test('CLD11 fails on its own when the run did not complete or health names another commit; CLD10 is still scored from the report',async()=>{
 const stuck=await supplement({docs:{report:{...report(),outcome:{status:'needs_attention',tick:1319}}}});
 expect(await read(stuck)).toEqual({CLD10:[],CLD11:['RUN_NOT_COMPLETED']});
 const other=await supplement({docs:{health:{...cloudDocs().health,sourceCommit:'8'.repeat(40)}}});
 expect(await read(other)).toEqual({CLD10:[],CLD11:['HEALTH_IDENTITY_OR_ORIGIN']});
});
test('a missing artifact: one listed but gone, or never written, fails both cases by name',async()=>{
 const gone=await supplement();rmSync(join(gone,'cloud/report.json'));
 expect(await read(gone)).toEqual({CLD10:['ARTIFACT_MISSING:cloud/report.json'],CLD11:['ARTIFACT_MISSING:cloud/report.json']});
 const never=await supplement({docs:{readiness:undefined}});
 expect(await read(never)).toEqual({CLD10:[],CLD11:['ARTIFACT_MISSING:cloud/readiness.json']});
 const noNative=await supplement({edit:d=>rmSync(join(d,'native/image.json'))});
 expect((await read(noNative)).CLD10[0]).toMatch(/^CLD10_NATIVE_CHECKSUM_INVENTORY$/);
});
test('a wrong digest: a changed file, another record\'s bytes, another image deployed, or a summary that claims another verdict',async()=>{
 const changed=await supplement();writeFileSync(join(changed,'cloud/report.json'),'{}');
 expect((await read(changed)).CLD11).toEqual(['ARTIFACT_HASH_MISMATCH:cloud/report.json']);
 const dir=await supplement();
 expect((await read(dir,Buffer.from(JSON.stringify(q)+' '))).CLD10).toEqual(['CANDIDATE_BINDING']);
 const image2=await supplement({docs:{promotion:{...cloudDocs().promotion,Id:'sha256:'+'9'.repeat(64)}}});
 expect(await read(image2)).toEqual({CLD10:['NATIVE_PROMOTION_MISMATCH'],CLD11:['NATIVE_PROMOTION_MISMATCH']});
 const lies=await supplement({tick:1346,summary:{cases:{CLD10:{issues:[],measured:null},CLD11:{issues:[]}}}});
 expect(await read(lies)).toEqual({CLD10:['CLD10_END_TICK:1346','SUMMARY_VERDICT_MISMATCH'],CLD11:[]});
});
test('a wrong tuple: another candidate, Lab commit or source commit, an image built elsewhere, or a Mac baseline that is not 1319 on darwin-arm64',async()=>{
 const dir=await supplement();
 for(const bad of [{...q,lab:{...q.lab,commit:'b'.repeat(40)}},{...q,identity:{...q.identity,before:{sourceCommit:'b'.repeat(40)}}},{...q,candidateId:'a0-candidate-02'}])
  expect((await read(dir,Buffer.from(JSON.stringify(bad)))).CLD10).toEqual(['A0_TUPLE_MISMATCH']);
 expect((await read(dir,Buffer.from(JSON.stringify({...q,cases:{...q.cases,CLD10:{status:'tested'}}})))).CLD11).toEqual(['A0_RECORD_NOT_SUPPLEMENTABLE']);
 expect((await read(await supplement({nativeSource:'b'.repeat(40)}))).CLD10).toEqual(['CLD10_NATIVE_SOURCE']);
 expect((await read(dir,qBytes,Buffer.from(JSON.stringify({accepted:false,platform:'linux-x64',values:{'arm.mujoco.jobsCompleted':4,'arm.mujoco.endTick':1319}})))).CLD10).toEqual(['MAC_BASELINE_MISMATCH']);
 expect((await readA0Supplement(dir,qBytes,sentinels,{candidate:C1,iface,tool:()=>['TOOL_COMMIT_CHANGES_RUNTIME:packages/x.ts'],index:noTool})).CLD11).toEqual(['TOOL_COMMIT_CHANGES_RUNTIME:packages/x.ts']);
});
test('the archive receipt is the run\'s own: missing, another run\'s or not archived fails CLD11 alone',async()=>{
 expect(await read(await supplement({docs:{archive:undefined}}))).toEqual({CLD10:[],CLD11:['ARTIFACT_MISSING:cloud/archive.json']});
 expect(await read(await supplement({docs:{archive:{runId:'0f0e0d0c-0b0a-4000-8000-000000000009',archived:true}}}))).toEqual({CLD10:[],CLD11:['ARCHIVE_RECEIPT_INVALID']});
 expect(await read(await supplement({docs:{archive:{runId,archived:false}}}))).toEqual({CLD10:[],CLD11:['ARCHIVE_RECEIPT_INVALID']});
});
test('the deployment read before and after the run must be one revision, image, traffic and promotion; a change or a missing readback fails both cases',async()=>{
 const d=cloudDocs(),moved=after(d);moved['after/service'].status.traffic=[{revisionName:'mekoniq-lab-runtime-00010-z2w',percent:100}];
 expect(await read(await supplement({docs:moved}))).toEqual({CLD10:['SERVICE_TRAFFIC_OR_IDENTITY'],CLD11:['SERVICE_TRAFFIC_OR_IDENTITY']});
 const other='mekoniq-lab-runtime-00012-new',next=after(d);next['after/deployment'].revision=other;next['after/service'].status.latestReadyRevisionName=other;
 next['after/service'].status.traffic=[{revisionName:other,percent:100}];next['after/revision'].metadata.name=other;
 expect(await read(await supplement({docs:next}))).toEqual({CLD10:['DEPLOYMENT_CHANGED'],CLD11:['DEPLOYMENT_CHANGED']});
 expect(await read(await supplement({docs:{'after/deployment':undefined}}))).toEqual({CLD10:['ARTIFACT_MISSING:cloud/after/deployment.json'],CLD11:['ARTIFACT_MISSING:cloud/after/deployment.json']});
});
test('a smoke that failed midway is charged to CLD11 with its step; CLD10 is judged on its evidence; a shared failure (after-readback, unknown step) fails both',async()=>{
 const half=await supplement({docs:{report:undefined},summary:{failedStep:'step',failure:'HTTP_503_/runs/id/actions'}});
 expect(await read(half)).toEqual({CLD10:['ARTIFACT_MISSING:cloud/report.json'],CLD11:['PRODUCER_FAILURE:step:HTTP_503_/runs/id/actions','ARTIFACT_MISSING:cloud/report.json']});
 const late=await supplement({docs:{archive:undefined},summary:{failedStep:'archive',failure:'HTTP_500_/runs/id/archive'}});
 expect(await read(late)).toEqual({CLD10:[],CLD11:['PRODUCER_FAILURE:archive:HTTP_500_/runs/id/archive','ARTIFACT_MISSING:cloud/archive.json']});
 const gone=await supplement({docs:{'after/deployment':undefined},summary:{failedStep:'deployment-after',failure:'GCLOUD_READBACK_FAILED'}});
 const shared=['PRODUCER_FAILURE:deployment-after:GCLOUD_READBACK_FAILED','ARTIFACT_MISSING:cloud/after/deployment.json'];
 expect(await read(gone)).toEqual({CLD10:shared,CLD11:shared});
 expect(await read(await supplement({summary:{failure:'RECORDER_OPERATION_FAILED'}}))).toEqual({CLD10:['PRODUCER_FAILURE:RECORDER_OPERATION_FAILED'],CLD11:['PRODUCER_FAILURE:RECORDER_OPERATION_FAILED']});
});
/** A loopback runtime that answers the producer's calls; `stepRun(i)` is the run id the i-th step receipt names, `stepStatus(i, tick)` its status. */
async function fakeRuntime({stepRun=(_i:number):string=>runId,fail=(_i:number)=>false}:{stepRun?:(i:number)=>string;fail?:(i:number)=>boolean}={}){
 const local='http://127.0.0.1:4175',health={...cloudDocs().health,allowOrigin:undefined,deployment:{bind:'loopback'}};let steps=0,tick=0;
 const server=createServer((req,res)=>{let body='';req.on('data',c=>body+=c);req.on('end',()=>{
  const send=(status:number,v:unknown)=>{res.writeHead(status,{'Content-Type':'application/json','Access-Control-Allow-Origin':local});res.end(JSON.stringify(v));},path=req.url!.replace('/lab/v2','');
  if(path==='/health')return send(200,health);if(path==='/sessions')return send(201,{sessionToken:'session-token-1'});if(path==='/readiness')return send(200,cloudDocs().readiness);
  if(path==='/runs')return send(201,{run:{id:runId,runRevision:0,status:'ready'},tick:0});
  if(path===`/runs/${runId}/archive`)return send(200,{runId,archived:true});
  if(path===`/runs/${runId}/report`)return send(200,report(1319));
  if(path===`/runs/${runId}/actions`){const a=JSON.parse(body);if(a.kind==='start')return send(200,{run:{id:runId,runRevision:1,status:'running'},tick:0});
   const i=steps++;if(fail(i))return send(503,{});tick=Math.min(1319,tick+250);return send(200,{run:{id:stepRun(i),runRevision:a.expectedRevision+1,status:tick===1319?'completed':'running'},tick});}
  send(404,{});});});
 await new Promise<void>(ok=>server.listen(0,'127.0.0.1',ok));
 return {endpoint:`http://127.0.0.1:${(server.address() as {port:number}).port}`,origin:local,close:()=>server.close()};
}
test('producer → artifact → reader: one action receipt naming another run, with the arm task report and manifest of the run, fails CLD11 alone; CLD10 keeps its evidence',async()=>{
 const rt=await fakeRuntime({stepRun:i=>i===2?'0f0e0d0c-0b0a-4000-8000-000000000004':runId}),summary:Doc={schema:'mekoniq-a0-cloud/1',accepted:false,qualification:{sha256:sha(qBytes),candidateId:q.candidateId},
  sourceCommit:src,labCommit:lab,toolCommit:'7'.repeat(40)},docs:Doc={};
 process.env.MEKONIQ_LAB_ACCESS_KEY='k'.repeat(40);
 try{await smoke({endpoint:rt.endpoint,origin:rt.origin,pin,cloud:false,summary,docs}).catch((e:Error)=>{summary.failure=e.message;});}finally{delete process.env.MEKONIQ_LAB_ACCESS_KEY;rt.close();}
 expect([summary.failedStep,summary.failure]).toEqual(['report','ACTION_RECEIPT_INVALID']);expect(docs.report.armTask.runId).toBe(runId);expect(docs.archive).toEqual({runId,archived:true});
 // the deployment as the producer reads it before and after (Cloud Run is not called here), the native artifact beside, then the producer's own writer
 const before:Doc=cloudDocs();for(const k of ['deployment','service','revision','promotion'])docs[k]=before[k];Object.assign(docs,after(before));
 docs.health={...before.health};// the producer ran against a loopback fake; the cloud health it would have stored
 const work=mkdtempSync(join(tmpdir(),'a0-producer-'));dirs.push(work);const sums=nativeArtifact(join(work,'native'));
 summary.native={imageId,workflowRun:runUrl,resultSha256:sha(sums)};const out=join(work,'supplement');
 await writeCloudSupplement({out,docs,summary,nativeDir:join(work,'native'),q,qBytes,imageId,iface});
 expect(await read(out)).toEqual({CLD10:[],CLD11:['PRODUCER_FAILURE:report:ACTION_RECEIPT_INVALID','ACTION_RECEIPT_INVALID']});
});
test('the producer smoke keeps what it collected when a step fails, names the step and still archives the run',async()=>{
 const local='http://127.0.0.1:4175',health={...cloudDocs().health,allowOrigin:undefined,deployment:{bind:'loopback'}};let steps=0;
 const server=createServer((req,res)=>{let body='';req.on('data',c=>body+=c);req.on('end',()=>{
  const send=(status:number,v:unknown)=>{res.writeHead(status,{'Content-Type':'application/json','Access-Control-Allow-Origin':local});res.end(JSON.stringify(v));},path=req.url!.replace('/lab/v2','');
  if(path==='/health')return send(200,health);if(path==='/sessions')return send(201,{sessionToken:'session-token-1'});if(path==='/readiness')return send(200,cloudDocs().readiness);
  if(path==='/runs')return send(201,{run:{id:runId,runRevision:0,status:'ready'},tick:0});
  if(path===`/runs/${runId}/archive`)return send(200,{runId,archived:true});
  if(path===`/runs/${runId}/actions`){const a=JSON.parse(body);if(a.kind==='start')return send(200,{run:{id:runId,runRevision:1,status:'running'},tick:0});
   return ++steps===1?send(200,{run:{id:runId,runRevision:2,status:'running'},tick:250}):send(503,{});}
  send(404,{});});});
 await new Promise<void>(ok=>server.listen(0,'127.0.0.1',ok));const port=(server.address() as {port:number}).port;
 process.env.MEKONIQ_LAB_ACCESS_KEY='k'.repeat(40);const summary:Doc={},docs:Doc={};
 try{await expect(smoke({endpoint:`http://127.0.0.1:${port}`,origin:local,pin,cloud:false,summary,docs})).rejects.toThrow('HTTP_503_/runs/id/actions');}
 finally{delete process.env.MEKONIQ_LAB_ACCESS_KEY;server.close();}
 expect(summary.failedStep).toBe('step');expect(Object.keys(docs).sort()).toEqual(['actions','archive','health','readiness']);
 expect(docs.actions.steps.length).toBe(1);expect(docs.archive).toEqual({runId,archived:true});
});
test('the qualification bytes are the ones the committed index.json names in full at beeb4e43; other bytes, a partial digest or an unreadable index fail both cases',async()=>{
 expect(base1.indexCommit).toBe('beeb4e43f9eb576198594dcdea21acb16b56121d');
 expect(base1.indexPath).toBe('docs/implementation/evidence/arm-track/a0-candidate-01-1386e5c5-lab-a3dc57c-2026-12-06/index.json');
 const repo=mkdtempSync(join(tmpdir(),'a0-index-'));dirs.push(repo);
 const git=(...a:string[])=>execFileSync('git',['-C',repo,...a],{encoding:'utf8',env:{...process.env,GIT_AUTHOR_NAME:'t',GIT_AUTHOR_EMAIL:'t@t',GIT_COMMITTER_NAME:'t',GIT_COMMITTER_EMAIL:'t@t'}}).trim();
 const index=(digest:string)=>JSON.stringify({accepted:false,release:'a0',candidateId:'a0-candidate-01',sourceCommit:src,labCommit:lab,records:{'a0-candidate-01':{file:'qualification.json',sha256:digest}}});
 const commit=(digest:string)=>{mkdirSync(dirname(join(repo,base1.indexPath)),{recursive:true});writeFileSync(join(repo,base1.indexPath),index(digest));git('add','-A');git('commit','-qm','i');return git('rev-parse','HEAD');};
 git('init','-q');const full=commit(sha(qBytes)),partial=commit(sha(qBytes).slice(0,12));
 expect(indexedQualificationIssues(repo,qBytes,C1,full)).toEqual([]);
 expect(indexedQualificationIssues(repo,Buffer.from(JSON.stringify(q)+' '),C1,full)).toEqual(['QUALIFICATION_NOT_INDEXED']);
 expect(indexedQualificationIssues(repo,qBytes,C1,partial)).toEqual(['QUALIFICATION_NOT_INDEXED']);
 expect(indexedQualificationIssues(repo,qBytes,C1,'0'.repeat(40))).toEqual(['QUALIFICATION_INDEX_UNREADABLE']);
 const dir=await supplement();
 expect(await readA0Supplement(dir,qBytes,sentinels,{candidate:C1,iface,tool:noTool,index:()=>['QUALIFICATION_NOT_INDEXED']})).toEqual({CLD10:['QUALIFICATION_NOT_INDEXED'],CLD11:['QUALIFICATION_NOT_INDEXED']});
 expect(await readA0Supplement(dir,qBytes,sentinels,{candidate:C1,iface,tool:noTool,index:(_r:string,b:Buffer)=>indexedQualificationIssues(repo,b,C1,full)})).toEqual({CLD10:[],CLD11:[]});
});
test('toolCommit: a descendant that changes only tooling and keeps the pin is fine; a runtime path, another pin or an unrelated commit is not',()=>{
 const repo=mkdtempSync(join(tmpdir(),'a0-tool-'));dirs.push(repo);
 const git=(...a:string[])=>execFileSync('git',['-C',repo,...a],{encoding:'utf8',env:{...process.env,GIT_AUTHOR_NAME:'t',GIT_AUTHOR_EMAIL:'t@t',GIT_COMMITTER_NAME:'t',GIT_COMMITTER_EMAIL:'t@t'}}).trim();
 const put=(p:string,s:string)=>{mkdirSync(dirname(join(repo,p)),{recursive:true});writeFileSync(join(repo,p),s);},commit=(m:string)=>{git('add','-A');git('commit','-qm',m);return git('rev-parse','HEAD');};
 git('init','-q');put('packages/runtime.ts','1');put('scripts/old.mjs','1');const base=commit('source');
 put('apps/lab/config/source-runtime.lock.json',JSON.stringify(pin));commit('pin');put('scripts/a0-cloud.mjs','tool');const tool=commit('tool');
 expect(toolCommitIssues(repo,tool,pin,base)).toEqual([]);
 put('packages/runtime.ts','2');const touched=commit('runtime');expect(toolCommitIssues(repo,touched,pin,base)).toEqual(['TOOL_COMMIT_CHANGES_RUNTIME:packages/runtime.ts']);
 expect(toolCommitIssues(repo,tool,{...pin,schemaHash:'0'.repeat(64)},base)).toEqual(['TOOL_COMMIT_PIN_MISMATCH']);
 git('checkout','-q','--orphan','other');put('x','1');const stray=commit('stray');expect(toolCommitIssues(repo,stray,pin,base)).toEqual(['TOOL_COMMIT_NOT_DESCENDANT']);
 expect(toolCommitIssues(repo,'nope',pin,base)).toEqual(['TOOL_COMMIT_INVALID']);
});

// Q4: the candidate is a parameter. Each candidate has its own fixed row (identity, Mac baseline, the commit whose index.json names its record); a new candidate adds a row before it is measured.
test('a0Base: a candidate id selects its fixed row; a missing or unknown id is refused by name',()=>{
 expect(Object.keys(A0_CANDIDATES)).toEqual(['a0-candidate-01','a0-candidate-02']);
 expect(a0Base('a0-candidate-02')).toMatchObject({candidateId:'a0-candidate-02',sourceCommit:'9fba2c53d37a788a4c757a87055119279474d905',labCommit:'91528668af0ec60daa75f179bda465c11aa49c35',macPlatform:'darwin-arm64',macEndTick:1319});
 for(const x of [undefined,null,'',7])expect(()=>a0Base(x)).toThrow('A0_CANDIDATE_REQUIRED');
 for(const x of ['a0-candidate-03','a0-candidate-1','A0-CANDIDATE-01','__proto__','constructor','toString'])expect(()=>a0Base(x)).toThrow('A0_CANDIDATE_UNKNOWN');
 expect(()=>{(a0Base(C1) as Doc).macEndTick=1;}).toThrow();
});
test('every row matches the record that git holds at its own index commit; another candidate\'s id matches neither the record nor its index',()=>{
 const git=(c:string,path:string)=>execFileSync('git',['show',`${c}:${path}`],{encoding:'buffer',maxBuffer:64*1024*1024}),at=(id:string)=>{const r=a0Base(id),d=dirname(r.indexPath);return {qb:git(r.indexCommit,d+'/qualification.json'),sb:git(r.indexCommit,d+'/sentinels.json')};};
 for(const id of Object.keys(A0_CANDIDATES)){const {qb,sb}=at(id);
  expect(()=>checkA0Candidate(JSON.parse(qb.toString()),id),id).not.toThrow();expect(()=>checkMacBaseline(JSON.parse(sb.toString()),id),id).not.toThrow();
  expect(indexedQualificationIssues(process.cwd(),qb,id),id).toEqual([]);}
 const one=at('a0-candidate-01'),two=at('a0-candidate-02');
 expect(()=>checkA0Candidate(JSON.parse(one.qb.toString()),'a0-candidate-02')).toThrow('A0_TUPLE_MISMATCH');
 expect(()=>checkA0Candidate(JSON.parse(two.qb.toString()),'a0-candidate-01')).toThrow('A0_TUPLE_MISMATCH');
 expect(indexedQualificationIssues(process.cwd(),one.qb,'a0-candidate-02')).toEqual(['QUALIFICATION_NOT_INDEXED']);
 expect(indexedQualificationIssues(process.cwd(),two.qb,'a0-candidate-01')).toEqual(['QUALIFICATION_NOT_INDEXED']);
});
test('the reader binds to the candidate it is given: missing or unknown fails both cases by name, a record of another candidate is a tuple mismatch',async()=>{
 const dir=await supplement(),run=(o:Doc)=>readA0Supplement(dir,qBytes,sentinels,{iface,tool:noTool,index:noTool,...o}),both=(c:string)=>({CLD10:[c],CLD11:[c]});
 expect(await run({candidate:undefined})).toEqual(both('A0_CANDIDATE_REQUIRED'));
 expect(await run({candidate:'a0-candidate-09'})).toEqual(both('A0_CANDIDATE_UNKNOWN'));
 expect(await run({candidate:'a0-candidate-02'})).toEqual(both('A0_TUPLE_MISMATCH'));
 expect(await run({candidate:C1})).toEqual({CLD10:[],CLD11:[]});
});
test('record-a0-cloud takes --candidate-id: missing and unknown stop by name before the record directory is read',()=>{
 const run=(...x:string[])=>spawnSync('node',['scripts/record-a0-cloud.mjs','plan','--candidate','/nonexistent','--endpoint','https://x-y.a.run.app','--origin','https://lab.mekoniq.app',...x],{encoding:'utf8'});
 const a=run(),b=run('--candidate-id','a0-candidate-09');
 expect([a.status,a.stderr.trim()]).toEqual([1,'A0_CANDIDATE_REQUIRED']);expect([b.status,b.stderr.trim()]).toEqual([1,'A0_CANDIDATE_UNKNOWN']);
});

// Q4 follow-up: the producer's own call of the toolCommit check. The row's source commit used to be a default of toolCommitIssues; once it became a parameter, record-a0-cloud.mjs
// called the check without it and every mode was refused as TOOL_COMMIT_NOT_DESCENDANT.
test('the producer passes the candidate\'s source commit to the toolCommit check; a missing one is refused by name, never read as "no commit"',()=>{
 const repo=mkdtempSync(join(tmpdir(),'a0-tool-id-'));dirs.push(repo);
 const git=(...a:string[])=>execFileSync('git',['-C',repo,...a],{encoding:'utf8',env:{...process.env,GIT_AUTHOR_NAME:'t',GIT_AUTHOR_EMAIL:'t@t',GIT_COMMITTER_NAME:'t',GIT_COMMITTER_EMAIL:'t@t'}}).trim();
 const put=(p:string,s:string)=>{mkdirSync(dirname(join(repo,p)),{recursive:true});writeFileSync(join(repo,p),s);},commit=(m:string)=>{git('add','-A');git('commit','-qm',m);return git('rev-parse','HEAD');};
 git('init','-q');put('packages/runtime.ts','1');const row=commit('source');put('apps/lab/config/source-runtime.lock.json',JSON.stringify(pin));put('scripts/a0-cloud.mjs','tool');const tool=commit('tool');
 put('packages/runtime.ts','2');const touched=commit('runtime');
 const at=(head:string,clean=true)=>({root:repo,clean:()=>clean,head:()=>head});
 expect(toolIdentity(pin,row,at(tool))).toBe(tool);
 expect(()=>toolIdentity(pin,row,at(touched))).toThrow('TOOL_COMMIT_CHANGES_RUNTIME:packages/runtime.ts');
 expect(()=>toolIdentity(pin,row,at(tool,false))).toThrow('CLEAN_TOOL_TREE_REQUIRED');
 for(const none of [undefined,'','nope'])expect(()=>toolIdentity(pin,none,at(tool))).toThrow('TOOL_SOURCE_COMMIT_INVALID');
 expect(toolCommitIssues(repo,tool,pin)).toEqual(['TOOL_SOURCE_COMMIT_INVALID']);
});

// Producer path: bindCandidate is what plan, reference and execute all run before they touch a run or the cloud (record-a0-cloud.mjs main). Its readers are seams; nothing here
// reads a record directory, calls gcloud or opens a network connection.
const gitBytes=(c:string,path:string)=>execFileSync('git',['show',`${c}:${path}`],{encoding:'buffer',maxBuffer:64*1024*1024});
const rowBytes=(id:string)=>{const r=a0Base(id),d=dirname(r.indexPath);return {qBytes:gitBytes(r.indexCommit,d+'/qualification.json'),sentinelsBytes:gitBytes(r.indexCommit,d+'/sentinels.json')};};
const bindFor=(id:string)=>{const r=a0Base(id),p={...pin,sourceCommit:r.sourceCommit},calls:Doc[]=[];
 const seams={read:async(dir:string,i:string)=>{calls.push({read:[dir,i]});return {q:{candidateId:i,lab:{commit:r.labCommit,pin:p}},qBytes:Buffer.from('q'),sentinelsBytes:Buffer.from('s')};},
  tool:(pn:Doc,cs:string)=>{calls.push({tool:[pn.sourceCommit,cs]});return 'e'.repeat(40);},iface:(cs:string)=>{calls.push({iface:cs});return iface;},
  provenance:(dir:string,cs:string)=>{calls.push({provenance:[dir,cs]});return {image:{Id:imageId},url:runUrl,sums:Buffer.from('x')};}};
 return {r,calls,seams};};
const candDir=()=>{const d=mkdtempSync(join(tmpdir(),'a0-cand-'));dirs.push(d);return d;};
const cloudArgs=(id:string)=>({'candidate-id':id,candidate:candDir(),native:'/x/native',endpoint:'https://mekoniq-lab-runtime-x-as.a.run.app',origin:'https://lab.mekoniq.app'});
const macHost={platform:'darwin',arch:'arm64'};

test('plan, reference and execute each bind the candidate\'s own row: its id to the record read, its source commit to the tool check and the handoff interface, its pin to the native artifact',async()=>{
 for(const id of Object.keys(A0_CANDIDATES))for(const mode of ['plan','reference','execute']){
  const {r,calls,seams}=bindFor(id),v:Doc=mode==='reference'?{'candidate-id':id,candidate:candDir(),endpoint:'http://127.0.0.1:4176',origin:'http://127.0.0.1:4175'}:cloudArgs(id);
  const b=await bindCandidate(mode,v,{...seams,host:macHost});
  expect(b.cr,id+mode).toBe(r);expect(b.toolCommit).toBe('e'.repeat(40));
  expect(calls[0],id+mode).toEqual({read:[realpathSync(v.candidate),id]});
  expect(calls.find(c=>c.tool)?.tool,id+mode).toEqual([r.sourceCommit,r.sourceCommit]);
  expect(calls.find(c=>c.iface)?.iface,id+mode).toBe(r.sourceCommit);
  const prov=calls.find(c=>c.provenance);
  if(mode==='reference'){expect(prov,id).toBeUndefined();expect(b.native).toBeNull();}
  else{expect(prov?.provenance[1],id+mode).toBe(r.sourceCommit);expect(b.native).toEqual({imageId,workflowRun:runUrl,resultSha256:sha('x')});}
 }
});
test('the producer binds nothing for a missing or unknown candidate id, and never falls back to a row',async()=>{
 for(const [id,code] of [[undefined,'A0_CANDIDATE_REQUIRED'],['','A0_CANDIDATE_REQUIRED'],['a0-candidate-03','A0_CANDIDATE_UNKNOWN'],['__proto__','A0_CANDIDATE_UNKNOWN'],['constructor','A0_CANDIDATE_UNKNOWN']] as const){
  const {calls,seams}=bindFor('a0-candidate-02');
  await expect(bindCandidate('plan',{...cloudArgs('a0-candidate-02'),'candidate-id':id},{...seams,host:macHost}),String(id)).rejects.toThrow(code);expect(calls,String(id)).toEqual([]);}
});
test('the producer\'s record check refuses a record that is not the named candidate\'s, and the named one passes, for both rows',()=>{
 const one=rowBytes('a0-candidate-01'),two=rowBytes('a0-candidate-02');
 for(const [id,own,other] of [['a0-candidate-01',one,two],['a0-candidate-02',two,one]] as const){
  expect(()=>checkCandidateBytes(own.qBytes,own.sentinelsBytes,id,process.cwd()),id).not.toThrow();
  expect(()=>checkCandidateBytes(other.qBytes,other.sentinelsBytes,id,process.cwd()),id).toThrow('A0_TUPLE_MISMATCH');
  expect(()=>checkCandidateBytes(Buffer.from(JSON.stringify({...JSON.parse(own.qBytes.toString()),accepted:true})),own.sentinelsBytes,id,process.cwd()),id).toThrow('A0_RECORD_NOT_SUPPLEMENTABLE');
  const changed=Buffer.from(own.qBytes.toString().replace('"accepted": false','"accepted": false ').replace(/\n/,'\n '));
  expect(()=>checkCandidateBytes(changed,own.sentinelsBytes,id,process.cwd()),id).toThrow('QUALIFICATION_NOT_INDEXED');}
});
test('the tool check on the real history: the reviewer\'s case for candidate-02, the same for candidate-01, and what each refusal is called',()=>{
 const rev=(c:string)=>execFileSync('git',['rev-parse',c],{encoding:'utf8'}).trim(),lock=(c:string)=>JSON.parse(gitBytes(c,'apps/lab/config/source-runtime.lock.json').toString());
 const t2=rev('4bd73121'),t1=rev('fcb16dbf'),r1=a0Base('a0-candidate-01'),r2=a0Base('a0-candidate-02'),root=process.cwd();
 expect(toolCommitIssues(root,t2,lock(t2),r2.sourceCommit)).toEqual([]);                       // candidate-02 recorded at 4bd73121
 expect(toolCommitIssues(root,t1,lock(t1),r1.sourceCommit)).toEqual([]);                       // candidate-01 supplement was produced at fcb16dbf
 expect(toolCommitIssues(root,t2,lock(t2))).toEqual(['TOOL_SOURCE_COMMIT_INVALID']);         // the producer's old three-argument call
 expect(toolCommitIssues(root,t1,lock(t1),r2.sourceCommit)).toEqual(['TOOL_COMMIT_NOT_DESCENDANT']);   // a tool older than the row's source
 expect(toolCommitIssues(root,t2,{...lock(t2),artifactSha256:'0'.repeat(64)},r2.sourceCommit)).toEqual(['TOOL_COMMIT_PIN_MISMATCH']);
 expect(toolCommitIssues(root,t2,lock(t2),r1.sourceCommit).some((i:string)=>i.startsWith('TOOL_COMMIT_CHANGES_RUNTIME:'))).toBe(true);   // 1386e5c5 → 4bd73121 changed runtime paths
});
