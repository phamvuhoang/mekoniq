// G-CLOUD5 (A0) supplement reader and the CLD10/CLD11 rules, fixed before any x86-64 measurement (user decision 2026-12-06). The A0 record keeps CLD10/CLD11 not_run; this evidence sits beside
// it (never inside) and binds to the SHA-256 of its exact qualification.json bytes, which must be the full digest index.json names at the candidate row's indexCommit. One Cloud Run run of MJ-ARM-PP01 seed 7 is scored twice:
//   CLD10  the x86-64 image's arm task result against the Mac (the row's macEndTick, the record's own sentinel): four jobs completed, every handoff clause pass, no collision, every place on the tray
//          inside its margin and within giver.placeToleranceM of the handoff interface at the record's source commit, |endTick − 1319| ≤ 2 % of 1319 (1293..1345 pass, 1292 and 1346 fail)
//   CLD11  the serving revision is the CI image of the record's source commit (deployment readback), health names the pin and schema, the arm-only set is ready, and the run really completed
// Layout: native/ (the r6-cld-native.yml artifact at the source commit: image provenance), cloud/ (deployment, service, revision, promotion as read before the run, the same four under
// cloud/after/ as read after it, health, readiness, actions, report, archive: the run's archive receipt), summary.json (binding, toolCommit, the producer's verdicts and, when the smoke
// stopped, failedStep and failure), checksums.json. Whatever the producer collected before a failure is kept. A failed smoke step is charged to CLD11; CLD10 is still
// judged on the report the run left. Binding, provenance and deployment failures (the after-readback included) fail both. Every verdict is recomputed here from the artifacts; a summary that says otherwise is SUMMARY_VERDICT_MISMATCH.
// toolCommit (the producer's tree) must descend from the source commit, change nothing the runtime is built from, and carry the record's Lab pin unchanged.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import {tsImport} from 'tsx/esm/api';
import {boundedEvidenceRead} from './r2b-readback.mjs';
import {checkedSupplementFiles} from './cloud-run-qualification.mjs';
import {checkDeployment} from './r4-cloud-evidence.mjs';
import {readNativeProvenance} from './r6-cloud.mjs';
import {interfaceAt} from './a0-readback.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex'),root0=resolve(dirname(fileURLToPath(import.meta.url)),'..'),ENGINE=join(root0,'packages/lab-runtime/src/');
const must=(ok,code)=>{if(!ok)throw Error(code);},hex=/^[a-f0-9]{64}$/,uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i,empty=x=>Array.isArray(x)&&x.length===0;
/** The candidates this supplement may bind to, one fixed row each: identity, the Mac baseline (sentinels.json, darwin-arm64) and the commit whose index.json names the record by its full
 * SHA-256. A new candidate needs its own row, fixed before it is measured; the caller names the candidate, nothing is chosen by default.
 * A record directory that left the tree (a0-candidate-01) is read at its indexCommit from Git history, which is why a row names a commit. */
const row=(candidateId,sourceCommit,labCommit,indexCommit,dir)=>Object.freeze({candidateId,sourceCommit,labCommit,macPlatform:'darwin-arm64',macEndTick:1319,indexCommit,indexPath:`docs/implementation/evidence/arm-track/${dir}/index.json`});
export const A0_CANDIDATES=Object.freeze({
 'a0-candidate-01':row('a0-candidate-01','1386e5c56b790114a283349c434561799d23eef6','a3dc57cb5373d86bbe3d2298275baba6150ebd05','beeb4e43f9eb576198594dcdea21acb16b56121d','a0-candidate-01-1386e5c5-lab-a3dc57c-2026-12-06'),
 'a0-candidate-02':row('a0-candidate-02','9fba2c53d37a788a4c757a87055119279474d905','91528668af0ec60daa75f179bda465c11aa49c35','3d552dc4129eaeafe10e01e57ae51e4dc9513ea7','a0-candidate-02-9fba2c53-lab-9152866-2026-12-13')});
/** The row of a candidate id; a missing id and an id without a row are refused by name. */
export function a0Base(candidateId){
 must(typeof candidateId==='string'&&candidateId!=='','A0_CANDIDATE_REQUIRED');must(Object.hasOwn(A0_CANDIDATES,candidateId),'A0_CANDIDATE_UNKNOWN');
 return A0_CANDIDATES[candidateId];
}
export const CLD10=Object.freeze({scenarioId:'MJ-ARM-PP01',scenarioRevision:1,seed:7,backendSetId:'engineering-mujoco-arm-only-v1',jobs:4,handoffs:2,endTickRelative:0.02});
export const SUMMARY_SCHEMA='mekoniq-a0-cloud/1';
/** The producer's smoke steps (scripts/record-a0-cloud.mjs smoke); a failure in one of them is charged to CLD11 only. */
export const RUN_STEPS=Object.freeze(['health','pairing','readiness','create','start','step','report','archive']);
/** Paths a tool commit must not touch: what the runtime, its image and its tool closure are built from. */
const RUNTIME_PATHS=/^(?:packages\/|robotics\/|deploy\/|package\.json$|pnpm-lock\.yaml$|pnpm-workspace\.yaml$|\.node-version$|scripts\/export-lab-runtime\.mjs$)/;
const PIN='apps/lab/config/source-runtime.lock.json',PIN_KEYS=['sourceCommit','schemaHash','artifactSha256','portableToolsDigest'];

/** The fixed endTick rule: within 2 % of the Mac's end tick (1319 for both rows: |Δ| ≤ 26.38). */
export const endTickWithin=(t,mac)=>Number.isSafeInteger(mac)&&Number.isSafeInteger(t)&&Math.abs(t-mac)<=CLD10.endTickRelative*mac;

/** The A0 record this supplement may bind to: the exact tuple of the named candidate, a release record, nothing accepted, CLD10/CLD11 still not_run. */
export function checkA0Candidate(q,candidate){
 const base=a0Base(candidate);
 must(q?.release==='a0'&&q.recordKind==='release'&&q.candidateId===base.candidateId&&q.identity?.before?.sourceCommit===base.sourceCommit&&q.identity.identityStable===true&&
  q.lab?.commit===base.labCommit&&q.lab.pin?.sourceCommit===base.sourceCommit&&hex.test(q.lab.pin.schemaHash??'')&&hex.test(q.lab.pin.artifactSha256??''),'A0_TUPLE_MISMATCH');
 must(q.accepted===false&&q.acceptedBy===null&&['CLD10','CLD11'].every(k=>q.cases?.[k]?.status==='not_run')&&q.gates?.['G-CLOUD5']?.status==='not_run'&&q.gates['G-CLOUD5'].accepted===false,'A0_RECORD_NOT_SUPPLEMENTABLE');
}
/** The record's sentinels.json: the Mac baseline CLD10 compares with (TQ-04: recorded on darwin-arm64). */
export function checkMacBaseline(s,candidate){
 const base=a0Base(candidate);
 must(s?.accepted===false&&s.platform===base.macPlatform&&s.values?.['arm.mujoco.endTick']===base.macEndTick&&s.values['arm.mujoco.jobsCompleted']===CLD10.jobs,'MAC_BASELINE_MISMATCH');
}
/** toolCommit: descends from the source commit, touches no runtime path, and its Lab pin is the record's. Issues ([] = fine). */
export function toolCommitIssues(root,toolCommit,pin,sourceCommit){
 if(!/^[a-f0-9]{40}$/.test(sourceCommit??''))return ['TOOL_SOURCE_COMMIT_INVALID'];
 if(!/^[a-f0-9]{40}$/.test(toolCommit??''))return ['TOOL_COMMIT_INVALID'];
 const git=(...a)=>execFileSync('git',['-C',root,...a],{encoding:'utf8',stdio:['ignore','pipe','ignore'],maxBuffer:64*1024*1024});
 try{git('merge-base','--is-ancestor',sourceCommit,toolCommit);}catch{return ['TOOL_COMMIT_NOT_DESCENDANT'];}
 let changed,lock;try{changed=git('diff','--name-only',sourceCommit,toolCommit).split('\n').filter(Boolean);lock=JSON.parse(git('show',`${toolCommit}:${PIN}`));}catch{return ['TOOL_COMMIT_UNREADABLE'];}
 const r=changed.filter(p=>RUNTIME_PATHS.test(p)).map(p=>'TOOL_COMMIT_CHANGES_RUNTIME:'+p);
 if(!PIN_KEYS.every(k=>lock?.[k]===pin?.[k]))r.push('TOOL_COMMIT_PIN_MISMATCH');
 return r;
}
/** The record bytes are the ones index.json, as committed at `commit`, names in full for this candidate and tuple. Issues ([] = indexed). */
export function indexedQualificationIssues(root,qBytes,candidate,commit,path){
 const base=a0Base(candidate);commit??=base.indexCommit;path??=base.indexPath;
 let x;try{x=JSON.parse(execFileSync('git',['-C',root,'show',`${commit}:${path}`],{encoding:'utf8',stdio:['ignore','pipe','ignore'],maxBuffer:64*1024*1024}));}catch{return ['QUALIFICATION_INDEX_UNREADABLE'];}
 const r=x?.records?.[base.candidateId];
 return x?.accepted===false&&x.candidateId===base.candidateId&&x.sourceCommit===base.sourceCommit&&x.labCommit===base.labCommit&&r?.file==='qualification.json'&&hex.test(r.sha256??'')&&r.sha256===sha(qBytes)?[]:['QUALIFICATION_NOT_INDEXED'];
}
/** What the producer keeps of /health (no credential-bearing field). */
export const projectHealth=(h,allowOrigin)=>({sourceCommit:h.sourceCommit,schemaHash:h.schemaHash,protocolMajor:h.protocolMajor,allowOrigin,features:{bearer:h.features?.bearer},
 deployment:{bind:h.deployment?.bind},scenarioIds:h.scenarioIds,backends:h.backends?.map(({id,installed,reachable,enabled})=>({id,installed,reachable,enabled}))});
export const projectReadiness=v=>({scenarioId:v.scenarioId,backendSetId:v.backendSetId,canStart:v.canStart,checks:v.checks?.map(({id,status,reasonCodes})=>({id,status,reasonCodes}))});
/** Health of the runtime the run went to: the record's pin and schema, the origin, the arm scenario and an installed, enabled mujoco_arm; a cloud service binds publicly with a bearer. */
export function checkArmHealth(h,pin,origin,cloud){
 must(h?.sourceCommit===pin.sourceCommit&&h.schemaHash===pin.schemaHash&&h.protocolMajor===2&&h.allowOrigin===origin,'HEALTH_IDENTITY_OR_ORIGIN');
 must(!cloud||h.deployment?.bind==='public'&&h.features?.bearer===true,'HEALTH_NOT_PUBLIC');
 must(h.scenarioIds?.includes(CLD10.scenarioId)&&h.backends?.some(b=>b.id==='mujoco_arm'&&b.installed===true&&b.enabled===true),'HEALTH_ARM_UNAVAILABLE');
}
export function checkArmReadiness(r){
 must(r?.scenarioId===CLD10.scenarioId&&r.backendSetId===CLD10.backendSetId&&r.canStart===true&&Array.isArray(r.checks)&&r.checks.length>0&&r.checks.every(c=>c.status==='ready'&&empty(c.reasonCodes)),'RUN_NOT_READY');
}
/** The action receipts: start, then steps, each one revision on, ticks only forward, the last one leaving `running`; returns the final tick. */
export function checkActions(a,runId){
 const rows=[a?.start,...(a?.steps??[])];
 must(a?.created?.runId===runId&&a.created.tick===0&&a.created.runRevision===0&&a.created.status==='ready'&&rows.length>1,'ACTION_SEQUENCE_INVALID');
 let rev=0,tick=0;
 for(const [i,x] of rows.entries()){
  must(x?.runId===runId&&x.expectedRevision===rev&&x.runRevision===rev+1&&x.startTick===tick&&Number.isSafeInteger(x.endTick)&&
   (i===0?x.kind==='start'&&x.endTick===0&&x.status==='running':x.kind==='step'&&x.endTick>=tick&&(i===rows.length-1?x.status!=='running':x.status==='running')),'ACTION_RECEIPT_INVALID');
  rev=x.runRevision;tick=x.endTick;
 }
 return tick;
}
/** CLD11 on the run itself: the record's commit and schema, MJ-ARM-PP01 seed 7 on the arm-only set, completed at the tick the last action reported, with an arm task report. */
export function checkRunCompleted(report,actions,pin){
 const m=report?.manifest,o=report?.outcome;
 must(uuid.test(m?.runId??'')&&m.sourceCommit===pin.sourceCommit&&report.schemaHash===pin.schemaHash&&m.scenario?.id===CLD10.scenarioId&&m.scenario.revision===CLD10.scenarioRevision&&
  m.seed===CLD10.seed&&m.backendSetId===CLD10.backendSetId&&m.mode==='simulation'&&m.access==='simulated'&&report.armTask?.runId===m.runId,'RUN_IDENTITY');
 must(o?.status==='completed'&&Number.isSafeInteger(o.tick)&&o.tick===checkActions(actions,m.runId)&&report.armTask&&typeof report.armTask==='object','RUN_NOT_COMPLETED');
}
/** CLD10 on one run report (RunReport with `armTask`, which must be this run's: armTask.runId = manifest.runId) against the handoff interface of the record's source commit. Never throws. */
export async function checkCld10(report,iface,base){
 const a=report?.armTask,tick=report?.outcome?.tick;
 if(!a||typeof a!=='object')return {issues:['CLD10_ARM_TASK_MISSING'],measured:null};
 const {validateArmTaskReport}=await tsImport(ENGINE+'v2/navigation2d/contracts.ts',import.meta.url),{HANDOFF_CLAUSES}=await tsImport(ENGINE+'v2/simulation3d/handoff-score.ts',import.meta.url);
 const v=validateArmTaskReport(a);if(!v.ok)return {issues:['CLD10_SCHEMA'],measured:null};
 const r=[],limit=iface?.giver?.placeToleranceM,places=a.jobs.filter(j=>j.program==='cup-place'),offsets=places.map(j=>j.place?.offsetFromStationM);
 if(a.runId!==report.manifest?.runId)r.push('CLD10_RUN_MISMATCH');
 if(a.scenario.id!==CLD10.scenarioId||a.seed!==CLD10.seed)r.push('CLD10_SCENARIO');
 if(a.plant?.id!=='mujoco_arm'||a.plant.grip!=='contact')r.push('CLD10_PLANT');
 if(!iface||!Number.isFinite(limit))r.push('HANDOFF_INTERFACE_UNREADABLE');else if(a.identity?.handoffInterfaceDigest!==iface.digest)r.push('CLD10_INTERFACE_MISMATCH');
 if(a.jobs.length!==CLD10.jobs)r.push('CLD10_JOB_COUNT');
 for(const j of a.jobs)if(j.status!=='completed')r.push('CLD10_JOB_NOT_COMPLETED:'+j.jobId);
 if(a.handoffs.length!==CLD10.handoffs)r.push('CLD10_HANDOFF_COUNT');
 for(const h of a.handoffs)for(const k of HANDOFF_CLAUSES)if(h.clauses.find(c=>c.clause===k)?.status!=='pass')r.push(`CLD10_CLAUSE_NOT_PASS:${h.propId}:${k}`);
 if(a.collisions?.disallowedContacts!==0||a.collisions?.sweepHits!==0)r.push('CLD10_COLLISIONS');
 if(places.length!==CLD10.handoffs)r.push('CLD10_PLACE_COUNT');
 for(const j of places)if(j.place?.restingOn!=='tray'||j.place.insideMargin!==true||!Number.isFinite(j.place.offsetFromStationM)||!(j.place.offsetFromStationM<=limit))r.push('CLD10_PLACE_OUTSIDE_LIMIT:'+j.jobId);
 if(!endTickWithin(tick,base.macEndTick))r.push('CLD10_END_TICK:'+tick);
 return {issues:r,measured:{endTick:Number.isSafeInteger(tick)?tick:null,macEndTick:base.macEndTick,relativeTolerance:CLD10.endTickRelative,
  endTickDeltaRatio:Number.isSafeInteger(tick)?(tick-base.macEndTick)/base.macEndTick:null,jobsCompleted:a.jobs.filter(j=>j.status==='completed').length,
  maxPlaceOffsetM:offsets.every(Number.isFinite)&&offsets.length?Math.max(...offsets):null,placeToleranceM:Number.isFinite(limit)?limit:null}};
}
/** Both verdicts from the cloud/ documents (a Map of path → bytes); the deployment, its binding and a deployment that changed during the run fail both, the run's completion fails CLD11, the arm task rule fails CLD10. */
export async function scoreCloud(files,q,qBytes,imageId,iface){
 const j=k=>{const b=files.get('cloud/'+k+'.json');must(b,'ARTIFACT_MISSING:cloud/'+k+'.json');return JSON.parse(b);},pin=q.lab.pin;
 let origin,report;
 try{const d=j('deployment');
  must(d.schema==='mekoniq-cloud-run-deployment/2'&&d.accepted===false&&d.qualification?.sha256===sha(qBytes)&&d.qualification.candidateId===q.candidateId&&d.sourceCommit===pin.sourceCommit&&
   d.labCommit===q.lab.commit&&d.schemaHash===pin.schemaHash&&d.artifactSha256===pin.artifactSha256,'DEPLOYMENT_CANDIDATE_BINDING');
  checkDeployment(d,j('service'),j('revision'),j('promotion'),{imageId});
  const a=Object.fromEntries(['deployment','service','revision','promotion'].map(k=>[k,j('after/'+k)]));checkDeployment(a.deployment,a.service,a.revision,a.promotion,{imageId});
  must(same(a.deployment,d)&&same(a.service.status?.traffic,j('service').status?.traffic)&&a.revision.status?.imageDigest===j('revision').status?.imageDigest&&same(a.promotion,j('promotion')),'DEPLOYMENT_CHANGED');
  origin=d.origin;report=j('report');
 }catch(e){return {CLD10:{issues:[e.message],measured:null},CLD11:{issues:[e.message]}};}
 const cld11=[];
 try{checkArmHealth(j('health'),pin,origin,true);checkArmReadiness(j('readiness'));checkRunCompleted(report,j('actions'),pin);
  const ar=j('archive');must(ar.runId===report.manifest.runId&&ar.archived===true,'ARCHIVE_RECEIPT_INVALID');}catch(e){cld11.push(e.message);}
 return {CLD10:await checkCld10(report,iface,a0Base(q.candidateId)),CLD11:{issues:cld11}};
}
/** Reads a whole supplement back. Per-case issues ([] = tested); never throws. `iface`, `tool` and `index` are seams for the tests (defaults: the interface at the record's commit, git). */
export async function readA0Supplement(dir,qBytes,sentinelsBytes,{candidate,iface,tool=toolCommitIssues,index=indexedQualificationIssues,root=root0}={}){
 const fail=code=>({CLD10:[code],CLD11:[code]});
 let base;try{base=a0Base(candidate);}catch(e){return fail(e.message);}
 iface??=interfaceAt(base.sourceCommit);
 const {files,issues,q}=checkedSupplementFiles(p=>boundedEvidenceRead(dir,p),qBytes);
 if(issues.length)return fail(issues.join(';'));
 try{checkA0Candidate(q,candidate);checkMacBaseline(JSON.parse(sentinelsBytes),candidate);}catch(e){return fail(e instanceof SyntaxError?'MAC_BASELINE_MISMATCH':e.message);}
 {const x=index(root,qBytes,candidate);if(x.length)return fail(x.join(';'));}
 let s;try{s=JSON.parse(files.get('summary.json'));}catch{return fail('SUMMARY_MISSING');}
 if(s.schema!==SUMMARY_SCHEMA||s.accepted!==false||s.qualification?.sha256!==sha(qBytes)||s.qualification.candidateId!==q.candidateId||s.sourceCommit!==base.sourceCommit||s.labCommit!==base.labCommit)return fail('CANDIDATE_BINDING');
 const t=tool(root,s.toolCommit,q.lab.pin,base.sourceCommit);if(t.length)return fail(t.join(';'));
 let native;try{const p=readNativeProvenance(join(dir,'native'),base.sourceCommit,'CLD10_NATIVE_');native={imageId:p.image.Id,workflowRun:p.url,resultSha256:sha(p.sums)};}catch(e){return fail(e.message);}
 if(!same(s.native,native))return fail('NATIVE_SUMMARY_MISMATCH');
 const v=await scoreCloud(files,q,qBytes,native.imageId,iface),failed=s.failure===undefined?[]:['PRODUCER_FAILURE:'+(s.failedStep?s.failedStep+':':'')+s.failure];
 // a step of the run is CLD11's evidence (serving and completing it); CLD10 is judged on the report it left, if any. The deployment readback after the run, or a failure without a known
 // step, is shared and fails both.
 const runStep=RUN_STEPS.includes(s.failedStep),own={CLD10:runStep?[]:failed,CLD11:failed};
 return {CLD10:[...own.CLD10,...v.CLD10.issues,...same(s.cases?.CLD10,v.CLD10)?[]:['SUMMARY_VERDICT_MISMATCH']],CLD11:[...own.CLD11,...v.CLD11.issues,...same(s.cases?.CLD11,v.CLD11)?[]:['SUMMARY_VERDICT_MISMATCH']]};
}
