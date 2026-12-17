// G-CLOUD5 (A0) producer: CLD10 and CLD11 scored separately from ONE run of MJ-ARM-PP01 seed 7 on the Cloud Run service, written as a supplement beside (never inside) the immutable A0 record;
// reader and rules scripts/a0-cloud.mjs (A0_CANDIDATES, CLD10). Every mode names the candidate it binds to with --candidate-id (a row of A0_CANDIDATES); the record directory must be that candidate's.
//   plan      --candidate-id ID --candidate A0_DIR --native CI_ARTIFACT_DIR --endpoint https://…run.app --origin https://lab.mekoniq.app        reads everything back; prints what execute would bind to
//   reference --candidate-id ID --candidate A0_DIR --endpoint http://127.0.0.1:PORT --origin http://127.0.0.1:4175 --out FRESH_DIR             the same HTTP flow against the pinned runtime on this Mac
//             (loopback, MEKONIQ_LAB_ACCESS_KEY): a smoke of the producer; the CLD10 rule applied and the end tick compared with the record's sentinel (1 tick, TQ-04). Not part of the supplement.
//   execute   --candidate-id ID --candidate A0_DIR --native CI_ARTIFACT_DIR --endpoint … --origin … --release-approved --out FRESH_DIR
//             after ONE Cloud Run deploy of that CI image (the artifact of .github/workflows/r6-cld-native.yml pushed at the record's source commit) the user ordered and traffic moved to it:
//             gcloud/docker readback of the deployment before and after, health, readiness, the run, its report; both verdicts recomputed from disk by the reader. A failing CLD10 is recorded too.
// A0_DIR is the extracted record (robot/evidence-archive/a0-chain-1386e5c5/a0-candidate-01): verifyA0Directory must read it back clean. The producer's own tree must be clean; its path-based source
// commit is the toolCommit the reader checks. MEKONIQ_LAB_ACCESS_KEY comes from the environment and never reaches the evidence. It never deploys, never moves traffic, never edits the record, never accepts.
// Guard: LAB_SIMEXT_EVIDENCE_DIR=<A0 dir> LAB_CLOUD_EVIDENCE_DIR=<supplement> pnpm test:acceptance -- cloud-run
import {parseArgs} from 'node:util';
import {cpSync,existsSync,mkdirSync,realpathSync,writeFileSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {tsImport} from 'tsx/esm/api';
import {boundedEvidenceRead,evidenceInventory} from './r2b-readback.mjs';
import {verifyA0Directory,interfaceAt} from './a0-readback.mjs';
import {a0Base,CLD10,SUMMARY_SCHEMA,indexedQualificationIssues,checkA0Candidate,checkMacBaseline,toolCommitIssues,projectHealth,projectReadiness,checkArmHealth,checkArmReadiness,checkRunCompleted,checkCld10,scoreCloud,readA0Supplement} from './a0-cloud.mjs';
import {readNativeProvenance} from './r6-cloud.mjs';
import {sha,must,project,region,service} from './r4-cloud-evidence.mjs';
import {secrets,safeBytes,endpointCheck,deploymentReadback,readDeployment} from './record-r4-cloud.mjs';
import {sourceCommit,sourceDirty,labDirty} from './repo-identity.mjs';

const source=fileURLToPath(new URL('../',import.meta.url));
/** 250-tick steps as stop-v1 and CLD06; MJ-ARM-PP01 ends near tick 1319, the cap only stops a run that never leaves `running`. */
const STEP=250,MAX_STEPS=40;
const failure=e=>{const m=e?.message??'';return /^[A-Z][A-Z0-9_]*(?::[A-Za-z0-9_./-]+)*$/.test(m)&&m.length<=200?m:'RECORDER_OPERATION_FAILED';};

/** The candidate's record and sentinels are the named row's: tuple, Mac baseline, and the bytes index.json (at the row's commit) names in full. Throws by name. */
export function checkCandidateBytes(qBytes,sentinelsBytes,id,root=source){
 checkA0Candidate(JSON.parse(qBytes),id);checkMacBaseline(JSON.parse(sentinelsBytes),id);{const x=indexedQualificationIssues(root,qBytes,id);must(!x.length,x[0]);}
}
async function readCandidate(dir,id){
 const read=p=>boundedEvidenceRead(dir,p),qBytes=read('qualification.json'),q=JSON.parse(qBytes),sentinelsBytes=read('sentinels.json');
 checkCandidateBytes(qBytes,sentinelsBytes,id);
 const problems=await verifyA0Directory(dir);must(!problems.length,'CANDIDATE_INVALID:'+String(problems[0]).replace(/[^A-Za-z0-9_./:-]/g,'_').slice(0,120));
 return {q,qBytes,sentinelsBytes};
}
/** toolCommit is the path-based source commit of this clean tree (repo-identity), the commit whose scripts produce the evidence. It must descend from `candidateSource`, the source commit of the
 * candidate's row, which the caller always names (a missing one is TOOL_SOURCE_COMMIT_INVALID). `clean` and `head` are seams for the tests. */
export function toolIdentity(pin,candidateSource,{root=source,clean=()=>!sourceDirty(root)&&!labDirty(root),head=()=>sourceCommit(root)}={}){
 must(clean(),'CLEAN_TOOL_TREE_REQUIRED');
 const toolCommit=head(),issues=toolCommitIssues(root,toolCommit,pin,candidateSource);must(!issues.length,issues[0]);
 return toolCommit;
}
/** health → pairing → readiness → create → start → steps → report → archive, filling `docs` as it goes so a failure keeps what was collected; `summary.failedStep` names the step that
 * threw. The archive runs again in `finally`, so a failure never leaves the run holding the MuJoCo slot; its receipt is docs.archive. */
export async function smoke({endpoint,origin,pin,cloud,summary,docs}){
 const key=process.env.MEKONIQ_LAB_ACCESS_KEY;must(typeof key==='string'&&key.length>0,'ACCESS_KEY_REQUIRED');secrets.add(key);
 const {readArmCellFixture}=await tsImport(join(source,'packages/lab-runtime/src/v2/armtask/fixture.ts'),import.meta.url),cell=readArmCellFixture(join(source,'robotics/simulation-mujoco'));
 let step='health';const context={scenarioId:CLD10.scenarioId,backendSetId:CLD10.backendSetId};let bearer,id=null,archived=false;
 const api=async(path,body,status=200)=>{
  const r=await fetch(endpoint+'/lab/v2'+path,{method:body===undefined?'GET':'POST',redirect:'error',signal:AbortSignal.timeout(180000),
   headers:{Origin:origin,...body===undefined?{}:{'Content-Type':'application/json'},...bearer?{Authorization:'Bearer '+bearer}:{}},...body===undefined?{}:{body:JSON.stringify(body)}});
  must(r.status===status,'HTTP_'+r.status+'_'+path.split('?')[0].replace(/[0-9a-f-]{36}/g,'id'));return {value:await r.json(),allowOrigin:r.headers.get('access-control-allow-origin')};};
 const archive=async()=>{const {value}=await api('/runs/'+id+'/archive',{});docs.archive={runId:value.runId,archived:value.archived};archived=value.runId===id&&value.archived===true;};
 try{
  const h=await api('/health');docs.health=projectHealth(h.value,h.allowOrigin);checkArmHealth(docs.health,pin,origin,cloud);
  step='pairing';const paired=(await api('/sessions',{token:key},201)).value;
  must(typeof paired.sessionToken==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(paired.sessionToken),'SESSION_RECEIPT_INVALID');
  bearer=paired.sessionToken;secrets.add(bearer);if(typeof paired.csrfToken==='string')secrets.add(paired.csrfToken);
  step='readiness';docs.readiness=projectReadiness((await api('/readiness',{...context,project:cell.project})).value);checkArmReadiness(docs.readiness);
  step='create';const created=(await api('/runs',{...context,project:cell.project,scenarioRevision:CLD10.scenarioRevision,seed:CLD10.seed,mode:'simulation',access:'simulated',
   runtimeIdentity:{sourceCommit:pin.sourceCommit,schemaHash:pin.schemaHash}},201)).value;
  id=created.run?.id;must(typeof id==='string'&&/^[0-9a-f-]{36}$/i.test(id),'CREATE_RUN_ID_INVALID');if(typeof created.reclaimToken==='string')secrets.add(created.reclaimToken);
  const actions={created:{runId:id,runRevision:created.run.runRevision,tick:created.tick,status:created.run.status},start:null,steps:[]};docs.actions=actions;
  let cur=actions.created;
  const act=async(kind,payload)=>{const actionId=randomUUID(),startNs=process.hrtime.bigint().toString(),{value}=await api('/runs/'+id+'/actions',{actionId,expectedRevision:cur.runRevision,kind,payload});
   const row={actionId,kind,...payload,runId:value.run?.id,expectedRevision:cur.runRevision,runRevision:value.run?.runRevision,startTick:cur.tick,endTick:value.tick,status:value.run?.status,startNs,endNs:process.hrtime.bigint().toString()};
   if(kind==='start')actions.start=row;else actions.steps.push(row);cur={runRevision:row.runRevision,tick:row.endTick,status:row.status};};
  step='start';await act('start',{});
  step='step';while(cur.status==='running'){must(actions.steps.length<MAX_STEPS,'STEP_LIMIT');await act('step',{ticks:STEP});}
  step='report';docs.report=(await api('/runs/'+id+'/report')).value;
  checkRunCompleted(docs.report,actions,pin);
  step='archive';await archive();must(archived,'ARCHIVE_RECEIPT_INVALID');
 }catch(e){summary.failedStep=step;throw e;}
 finally{if(id&&!archived)try{await archive();}catch{/* the receipt stays missing; the reader names it */}}
 return docs;
}
const writeJson=(path,doc)=>writeFileSync(path,safeBytes(JSON.stringify(doc,null,1)+'\n'),{flag:'wx',mode:0o600});
/** summary.json, then checksums.json over every file under `out`. */
function sealDirectory(out,summary){
 writeJson(join(out,'summary.json'),summary);
 const files=Object.fromEntries(evidenceInventory(dirname(out),basename(out)).map(f=>[f.file.slice(basename(out).length+1),f.sha256]));
 writeFileSync(join(out,'checksums.json'),JSON.stringify({algorithm:'sha256',files},null,1)+'\n',{flag:'wx',mode:0o600});
}
/** The execute output, exactly as the reader reads it: cloud/ (every collected document, cloud/after/ included), native/ (the CI artifact), the producer's verdicts recomputed from those
 * very bytes into summary.cases, then summary.json and checksums.json. `out` must not exist. */
export async function writeCloudSupplement({out,docs,summary,nativeDir,q,qBytes,imageId,iface}){
 mkdirSync(join(out,'cloud','after'),{recursive:true,mode:0o700});
 for(const [k,doc] of Object.entries(docs))writeJson(join(out,'cloud',k+'.json'),doc);
 cpSync(nativeDir,join(out,'native'),{recursive:true});
 summary.cases=await scoreCloud(new Map(Object.keys(docs).map(k=>[`cloud/${k}.json`,boundedEvidenceRead(out,`cloud/${k}.json`)])),q,qBytes,imageId,iface);
 sealDirectory(out,summary);
}
/** What plan, reference and execute all do before they touch a run or the cloud: the candidate's row from --candidate-id (no default), its record and Mac baseline, the tool commit against the row's
 * source commit, the handoff interface at that commit, and, off the Mac, the native artifact against the pin. The readers and the host are seams for the tests; main passes none. */
export async function bindCandidate(mode,v,{read=readCandidate,tool=toolIdentity,iface:ifaceAt=interfaceAt,provenance=readNativeProvenance,host=process}={}){
 const cr=a0Base(v['candidate-id']),local=mode==='reference';
 must(v.candidate&&v.endpoint&&v.origin,'CANDIDATE_ENDPOINT_AND_ORIGIN_REQUIRED');endpointCheck(v.endpoint,v.origin,local);
 const cand=realpathSync(resolve(v.candidate)),{q,qBytes,sentinelsBytes}=await read(cand,cr.candidateId),pin=q.lab.pin,toolCommit=tool(pin,cr.sourceCommit);
 const iface=ifaceAt(cr.sourceCommit);must(iface,'HANDOFF_INTERFACE_UNREADABLE');
 let native=null;
 if(!local){must(v.native,'NATIVE_ARTIFACT_REQUIRED');const p=provenance(resolve(v.native),pin.sourceCommit,'CLD10_NATIVE_');native={imageId:p.image.Id,workflowRun:p.url,resultSha256:sha(p.sums)};}
 else must(host.platform==='darwin'&&host.arch==='arm64'&&!v.native&&!v['release-approved'],'MAC_REFERENCE_HOST');
 return {cr,cand,q,qBytes,sentinelsBytes,pin,toolCommit,iface,native};
}
async function main(){
 const {positionals,values:v}=parseArgs({allowPositionals:true,options:Object.fromEntries([...['candidate','candidate-id','native','endpoint','origin','out'].map(k=>[k,{type:'string'}]),['release-approved',{type:'boolean'}]])});
 const [mode]=positionals;must(positionals.length===1&&['plan','reference','execute'].includes(mode),'MODE_REQUIRED');
 const {cr,cand,q,qBytes,sentinelsBytes,pin,toolCommit,iface,native}=await bindCandidate(mode,v);
 if(mode==='plan'){console.log(JSON.stringify({mode,candidateId:q.candidateId,qualificationSha256:sha(qBytes),sourceCommit:pin.sourceCommit,labCommit:q.lab.commit,schemaHash:pin.schemaHash,
  artifactSha256:pin.artifactSha256,toolCommit,native,service,project,region,endpoint:v.endpoint,origin:v.origin,cld10:{...CLD10,macEndTick:cr.macEndTick,placeToleranceM:iface.giver.placeToleranceM},accepted:false}));return;}
 must(mode==='reference'||v['release-approved']===true,'RELEASE_APPROVAL_REQUIRED');
 must(v.out&&!existsSync(v.out),'FRESH_OUT_REQUIRED');const out=join(realpathSync(dirname(resolve(v.out))),basename(resolve(v.out)));must(out!==cand&&!out.startsWith(cand+'/'),'OUTPUT_IN_CANDIDATE');
 const base={accepted:false,project,region,service,url:v.endpoint,origin:v.origin,platform:'linux/amd64',sourceCommit:pin.sourceCommit,labCommit:q.lab.commit,schemaHash:pin.schemaHash,artifactSha256:pin.artifactSha256,
  qualification:{sha256:sha(qBytes),candidateId:q.candidateId}};
 // before the run: must match, or nothing runs; after it: stored as read (cloud/after/), the reader judges it
 const metadata=mode==='execute'?deploymentReadback({schema:'mekoniq-cloud-run-deployment/2',...base},{imageId:native.imageId}):null;
 const summary={schema:mode==='execute'?SUMMARY_SCHEMA:'mekoniq-a0-mac-reference/1',accepted:false,qualification:{sha256:sha(qBytes),candidateId:q.candidateId},sourceCommit:cr.sourceCommit,labCommit:cr.labCommit,
  toolCommit,endpoint:v.endpoint,origin:v.origin,...native?{native}:{hostArch:process.arch}};
 const docs={};
 try{await smoke({endpoint:v.endpoint,origin:v.origin,pin,cloud:mode==='execute',summary,docs});}catch(e){summary.failure=failure(e);}
 if(mode==='execute'){
  for(const [k,doc] of Object.entries(metadata))docs[k]=doc;
  try{for(const [k,doc] of Object.entries(readDeployment(metadata.deployment)))docs['after/'+k]=doc;}catch(e){if(!summary.failure){summary.failedStep='deployment-after';summary.failure=failure(e);}}
  await writeCloudSupplement({out,docs,summary,nativeDir:resolve(v.native),q,qBytes,imageId:native.imageId,iface});
  const back=await readA0Supplement(out,qBytes,sentinelsBytes,{candidate:cr.candidateId,iface});
  console.log(JSON.stringify({mode,out,accepted:false,cases:back,measured:summary.cases.CLD10.measured,failedStep:summary.failedStep??null,failure:summary.failure??null}));
  must(!back.CLD10.length&&!back.CLD11.length,'G_CLOUD5_NOT_TESTED');return;
 }
 mkdirSync(out,{mode:0o700});for(const [k,doc] of Object.entries(docs))writeJson(join(out,k+'.json'),doc);
 summary.cld10=docs.report?await checkCld10(docs.report,iface,cr):{issues:[summary.failure??'RUN_MISSING'],measured:null};
 summary.sameAsRecord=Number.isSafeInteger(docs.report?.outcome?.tick)&&Math.abs(docs.report.outcome.tick-cr.macEndTick)<=1;
 summary.status=!summary.failure&&!summary.cld10.issues.length&&summary.sameAsRecord?'recorded':'failed';
 sealDirectory(out,summary);
 console.log(JSON.stringify({mode,out,accepted:false,status:summary.status,failure:summary.failure??null,cld10:summary.cld10,sameAsRecord:summary.sameAsRecord}));must(summary.status==='recorded','REFERENCE_FAILED');
}
if(import.meta.main)main().catch(e=>{console.error(failure(e));process.exitCode=1;});
