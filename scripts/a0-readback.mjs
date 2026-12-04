// A0 directory-level artifact reader. Nothing is taken from a status in qualification.json: the ARS04 report is re-validated against arm-task-report-v1 (every handoff clause pass, no collision),
// each HIF04 case is re-judged (judgeStandinCase) against the campaign and the handoff interface of the recorded source commit (git show, not the working tree), the JNT02 score (no gap, two
// handoffs passed) against that interface's digest, ARS07 needs the joint run report it read, and REG08
// re-reads the nested R6 record through scripts/r6-readback.mjs. Fail-closed: a missing artifact makes its case `not_run`, anything else wrong `failed`, and either one is a readback problem.
// The R6 input must be a release record (never a track record), and sentinels.json must equal the sentinel values re-collected from the artifacts (scripts/track-record.mjs) with the sentinel
// listing as committed at the recorded source commit, so a row added for a later release never stops an existing record from reading back.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join,resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {tsImport} from 'tsx/esm/api';
import {checkA0Structure,CASES_A0,ARTIFACTS_A0} from './sim-extension-a0.mjs';
import {boundedEvidenceRead,evidenceInventory} from './r2b-readback.mjs';
import {verifyR6Directory} from './r6-readback.mjs';
import {checkReleaseInput,collectSentinels,listingAt} from './track-record.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex'),root0=resolve(dirname(fileURLToPath(import.meta.url)),'..'),ENGINE=join(root0,'packages/lab-runtime/src/');
const INTERFACE='robotics/simulation-mujoco/fixtures/arm-cell-v1/handoff-interface.json',CAMPAIGN='robotics/simulation-mujoco/campaigns/handoff-standin-v1.json',STANDIN_CASES=12,NOMINAL_JOBS=4,R6_EXEMPT=['G-CLOUD4'];
export const readJson=(dir,p)=>{let b;try{b=boundedEvidenceRead(dir,p);}catch{return null;}try{return JSON.parse(b);}catch{return undefined;}};
const absent=(x,p)=>x===null?['ARTIFACT_MISSING:'+p]:x===undefined?['ARTIFACT_CORRUPT:'+p]:null;
export const disposition=issues=>({status:!issues.length?'tested':issues.every(x=>/_MISSING(:|$)/.test(x))?'not_run':'failed',issues});
/** A JSON file as committed at `commit` (null when the commit or the file cannot be read). */
/** A file's bytes as committed at `commit` (null when the commit or the file cannot be read). */
export const bytesAt=(commit,path)=>{if(!/^[a-f0-9]{40}$/.test(commit??''))return null;try{return execFileSync('git',['-C',root0,'show',`${commit}:${path}`],{stdio:['ignore','pipe','ignore']});}catch{return null;}};
const jsonAt=(commit,path)=>{const b=bytesAt(commit,path);if(!b)return null;try{return JSON.parse(b.toString('utf8'));}catch{return null;}};
/** The handoff interface as committed at `commit` (null when unreadable or without a digest). */
export function interfaceAt(commit){const d=jsonAt(commit,INTERFACE);return /^[a-f0-9]{64}$/.test(d?.digest??'')?d:null;}
export const interfaceDigestAt=commit=>interfaceAt(commit)?.digest??null;
/** The handoff-standin-v1 campaign as committed at `commit` (null when unreadable). */
export const campaignAt=commit=>jsonAt(commit,CAMPAIGN);
/** JNT02: the joint run scored complete, without a violation or a gap (handoff-score.ts: callers must require no gap), both handoffs passed, served 2, against the committed interface. */
export function checkJointScore(x,digest,p=ARTIFACTS_A0.jointScore){
 const gone=absent(x,p);if(gone)return gone;if(!digest)return ['HANDOFF_INTERFACE_UNREADABLE'];const r=[];
 if(!Array.isArray(x.violations)||x.violations.length)r.push('JOINT_SCORE_VIOLATION');
 if(!Array.isArray(x.gaps)||x.gaps.length)r.push('JOINT_SCORE_GAPS');
 if(x.handoffsPassed!==2)r.push('JOINT_HANDOFFS_NOT_PASSED');
 if(x.complete!==true)r.push('JOINT_SCORE_INCOMPLETE');
 if(x.interfaceDigest!==digest)r.push('JOINT_INTERFACE_MISMATCH');
 if(Number(x.served)!==2)r.push('JOINT_NOT_SERVED_2');
 return r;
}
/** HIF04: the whole handoff-standin-v1 campaign (no `only`), twelve distinct cases each `pass` and each re-judged `pass` here (judgeStandinCase on its own arm task report, the campaign's offset and
 * expectation) against the committed interface and campaign, never accepted. */
export async function checkStandin(x,iface,campaign,p=ARTIFACTS_A0.standin){
 const gone=absent(x,p);if(gone)return gone;if(!iface)return ['HANDOFF_INTERFACE_UNREADABLE'];const r=[],cases=Array.isArray(x.cases)?x.cases:[];
 const {standinCases,judgeStandinCase}=await tsImport(ENGINE+'v2/armtask/campaign.ts',import.meta.url);let expected;try{expected=standinCases(campaign,iface);}catch{return ['STANDIN_CAMPAIGN_UNREADABLE'];}
 if(x.campaignId!=='handoff-standin-v1')r.push('STANDIN_CAMPAIGN_ID');
 if(x.only!=null)r.push('STANDIN_FILTERED');
 if(cases.length!==STANDIN_CASES||new Set(cases.map(c=>c?.id)).size!==STANDIN_CASES||expected.length!==STANDIN_CASES)r.push('STANDIN_PARTIAL');
 for(const c of cases){if(c?.verdict!=='pass')r.push('STANDIN_CASE_NOT_PASS:'+c?.id);const e=expected.find(y=>y.id===c?.id);
  if(!e)r.push('STANDIN_CASE_UNKNOWN:'+c?.id);else if(JSON.stringify(c.offsetM)!==JSON.stringify(e.offsetM))r.push('STANDIN_CASE_OFFSET:'+c.id);
  else{let v;try{v=judgeStandinCase(e,c.armTask,iface).verdict;}catch{v='fail';}if(v!=='pass')r.push('STANDIN_CASE_REJUDGED_FAIL:'+c.id);}}
 if(x.interfaceDigest!==iface.digest)r.push('STANDIN_INTERFACE_MISMATCH');
 if(x.accepted!==false)r.push('STANDIN_ACCEPTED');
 return r;
}
/** ARS04 (ruling R7): the wrapper {report, completedJobs, endTick, maxPlaceOffsetM}; its report valid against arm-task-report-v1, MJ-ARM-PP01, the committed interface, four jobs completed, two
 * handoffs with every clause of HANDOFF_CLAUSES pass, no disallowed contact and no sweep hit. */
export async function checkNominal(x,digest,p=ARTIFACTS_A0.nominal){
 const gone=absent(x,p);if(gone)return gone;if(!x.report||typeof x.report!=='object')return ['NOMINAL_NOT_A_WRAPPER'];if(!digest)return ['HANDOFF_INTERFACE_UNREADABLE'];
 const {validateArmTaskReport}=await tsImport(ENGINE+'v2/navigation2d/contracts.ts',import.meta.url),v=validateArmTaskReport(x.report);
 if(!v.ok)return ['NOMINAL_SCHEMA:'+v.issues.slice(0,3).map(i=>i.code??i.path??String(i)).join(',')];
 const r=[],jobs=x.report.jobs;
 if(x.report.scenario.id!=='MJ-ARM-PP01')r.push('NOMINAL_SCENARIO');
 if(x.report.identity.handoffInterfaceDigest!==digest)r.push('NOMINAL_INTERFACE_MISMATCH');
 if(jobs.length!==NOMINAL_JOBS)r.push('NOMINAL_JOB_COUNT');
 for(const j of jobs)if(j.status!=='completed')r.push('NOMINAL_JOB_NOT_COMPLETED:'+j.jobId);
 const {HANDOFF_CLAUSES}=await tsImport(ENGINE+'v2/simulation3d/handoff-score.ts',import.meta.url),handoffs=x.report.handoffs;
 if(handoffs.length!==NOMINAL_JOBS/2)r.push('NOMINAL_HANDOFF_COUNT');
 for(const h of handoffs)for(const k of HANDOFF_CLAUSES)if(h.clauses.find(c=>c.clause===k)?.status!=='pass')r.push(`NOMINAL_CLAUSE_NOT_PASS:${h.propId}:${k}`);
 if(x.report.collisions.disallowedContacts!==0||x.report.collisions.sweepHits!==0)r.push('NOMINAL_COLLISIONS');
 if(x.completedJobs!==jobs.filter(j=>j.status==='completed').length||!Number.isInteger(x.endTick)||!Number.isFinite(x.maxPlaceOffsetM))r.push('NOMINAL_SUMMARY_MISMATCH');
 return r;
}
/** ARS07: the joint run report the MuJoCo suite compared its contact block with (LAB_A0_JOINT_REPORT). */
export function checkJointReport(x,p=ARTIFACTS_A0.jointReport){
 const gone=absent(x,p);if(gone)return gone;
 return x.manifest?.armProgram?.programs?.contact&&typeof x.manifest.armProgram.programs.contact==='object'?[]:['JOINT_REPORT_NO_CONTACT_BLOCK'];
}
/** REG08: the R6 record of this exact tuple re-read without an issue; every R6 gate tested except G-CLOUD4 (its cases are not_run by the R6 table), every exception with a reason. */
export async function checkR6Input(dir,m){
 const x=m.inputs?.r6Record,path='inputs/r6/qualification.json';let b=null;try{b=boundedEvidenceRead(dir,path);}catch{/* below */}
 if(!x||x.file!==path||!b)return ['R6_RECORD_MISSING'];
 if(sha(b)!==x.sha256)return ['R6_RECORD_CORRUPT'];
 let r6;try{r6=JSON.parse(b);}catch{return ['R6_RECORD_CORRUPT'];}
 const r=[];
 if(r6.release!=='r6'||r6.accepted!==false||r6.acceptedBy!==null)r.push('R6_RECORD_NOT_A_CANDIDATE');
 if(r6.identity?.before?.sourceCommit!==m.identity?.before?.sourceCommit||r6.lab?.commit!==m.lab?.commit)r.push('R6_RECORD_TUPLE_MISMATCH');
 for(const [g,y] of Object.entries(r6.gates??{}))if(!R6_EXEMPT.includes(g)&&y.status!=='tested')r.push('R6_GATE_NOT_TESTED:'+g);
 for(const [id,c] of Object.entries(r6.cases??{}))if(c.status==='failed')r.push('R6_CASE_FAILED:'+id);else if(c.status!=='tested'&&!/\S/.test(c.reason??''))r.push('R6_EXCEPTION_WITHOUT_REASON:'+id);
 try{r.push(...(await verifyR6Directory(join(dir,'inputs/r6'))).map(i=>'R6_READBACK:'+i));}catch(e){r.push('R6_READBACK:'+e.message);}
 return r;
}
/** Per-case dispositions from the artifacts alone (the recorder writes them into the record; the reader recomputes and compares). */
export async function collectA0ArtifactDispositions(dir,m){
 const commit=m.identity?.before?.sourceCommit,iface=interfaceAt(commit),digest=iface?.digest??null;
 const by={ARS04:await checkNominal(readJson(dir,ARTIFACTS_A0.nominal),digest),ARS07:checkJointReport(readJson(dir,ARTIFACTS_A0.jointReport)),HIF04:await checkStandin(readJson(dir,ARTIFACTS_A0.standin),iface,campaignAt(commit)),
  JNT02:checkJointScore(readJson(dir,ARTIFACTS_A0.jointScore),digest),REG08:await checkR6Input(dir,m)};
 return {artifactDispositions:Object.fromEntries(Object.keys(CASES_A0).map(id=>[id,CASES_A0[id].notRun?{status:'not_run',issues:[CASES_A0[id].notRun.split(':')[0].toUpperCase()]}:disposition(by[id]??[])]))};
}
/** Everything at once: structure, recomputed dispositions equal to the recorded ones, every artifact issue, the inventory complete. Returns issues ([] = reads back). */
export async function verifyA0Directory(dir){
 let m;try{m=JSON.parse(readFileSync(join(dir,'qualification.json'),'utf8'));}catch{return ['QUALIFICATION_UNREADABLE'];}
 const read=p=>{try{return boundedEvidenceRead(dir,p);}catch{return null;}},issues=[...checkA0Structure(m,read)];
 if(m.release!=='a0')issues.push('NOT_A0');
 const again=await collectA0ArtifactDispositions(dir,m);
 for(const id of Object.keys(CASES_A0)){const d=again.artifactDispositions[id];if(JSON.stringify(d)!==JSON.stringify(m.artifactDispositions?.[id]))issues.push('ARTIFACT_DISPOSITION_MISMATCH:'+id);
  if(!CASES_A0[id].notRun)issues.push(...d.issues);} // fail-closed: a missing or failed artifact is a problem even when the record states it honestly
 issues.push(...checkReleaseInput(join(dir,'inputs/r6')));
 {const recorded=readJson(dir,'sentinels.json'),at=listingAt(m.identity?.before?.sourceCommit);if(!recorded)issues.push('SENTINELS_MISSING');else if(!at)issues.push('SENTINEL_LISTING_UNREADABLE');
  else try{if(typeof recorded.platform!=='string'||!recorded.platform)issues.push('SENTINEL_PLATFORM_MISSING'); // TQ-04: a baseline must say where its values were made; never compared with the reader's host
   if(JSON.stringify(collectSentinels(dir,at.listing,recorded.platform??null))!==JSON.stringify(recorded))issues.push('SENTINELS_MISMATCH');}catch(e){issues.push(e.message);}}
 const listed=new Set((m.artifacts??[]).map(a=>a.file));for(const f of evidenceInventory(dir))if(f.file!=='qualification.json'&&!listed.has(f.file))issues.push('ARTIFACT_UNLISTED:'+f.file);
 return [...new Set(issues)];
}
if(process.argv[1]===fileURLToPath(import.meta.url)){const dir=process.argv[2];if(!dir){console.error('usage: node scripts/a0-readback.mjs <record dir>');process.exit(2);}
 verifyA0Directory(resolve(dir)).then(p=>{console.log(JSON.stringify({problems:p}));process.exitCode=p.length?1:0;},e=>{console.error(e.message);process.exitCode=2;});}
