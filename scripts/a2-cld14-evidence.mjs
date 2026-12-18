// CLD14 / G-CLOUD7 intake for the A2 track record (E3 order 2026-12-18). The verdict is recomputed from the native artifact of workflow a2-cld14-native.yml, never taken from a flag:
// readCld14Evidence() checks the artifact against itself (SHA256SUMS), against Git at the record's source commit (records, tolerance) and against the lock below, types every JSON it reads (a producer-impossible
// value is refused with a code, never concluded from), recomputes every measure from the per-tick trace, and returns the facts as a `block`. cld14Decision(block) derives the case status from those facts alone. The writer stores the block in qualification.json; the reader recomputes it from the copied evidence and compares.
// What this proves is internal consistency of an archive. It is not an authentication of the run by GitHub: the repository, run id, attempt, ref and runner are read from host.txt/run.txt that the job wrote, and the reader is
// offline. When the artifact is downloaded, check the run by hand: `gh run view <id> --attempt <n> --repo phamvuhoang/mekoniq --json headSha,event,headBranch,conclusion`.
// Producer contracts read here: scripts/a2-cld14-native.sh (host.txt, run.txt, image.json, exit files, records.sha256), scripts/a2-cld14-deviation.mjs (rows and summary.json), `lab-armtask.mjs replay` (ReplayResult of
// packages/lab-runtime/src/v2/armtask/replay.ts: every key always present, firstDivergence null or a Difference, exit 0 iff match, no `accepted` key), scripts/save-r4-native-image.sh (handoff.json).
// Scope: replay of a darwin-arm64 teach record in the linux/amd64 image on a GitHub-hosted x64 runner. It is not Cloud Run (G-CLOUD5), not a device, not a calibration. accepted:false everywhere.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cp,lstat,mkdir,writeFile} from 'node:fs/promises';
import {existsSync,readdirSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {boundedEvidenceRead,evidenceInventory} from './r2b-readback.mjs';
import {parseStrictJson} from './strict-json.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),sha=b=>createHash('sha256').update(b).digest('hex');
/** What the owner locked on 2026-12-10 (tolerance, P1 measure, record C) and on 2026-12-18 (P1 official for this release, C the verdict). A change here is a new owner decision. */
export const CLD14_LOCK=Object.freeze({
 repo:'phamvuhoang/mekoniq',ref:'refs/heads/arm/a2-cld14-native',event:'push',recordsDir:'tests/fixtures/a2-cld14/records',toleranceFile:'tests/fixtures/a2-cld14/tolerance.json',
 tolerance:Object.freeze({qRad:3e-5,dqRadS:5e-4,gripperM:5e-6,propM:1e-3}),toleranceSha256:'0f55f97a3a0ec8d0698ffe2c622f99b5dd99a70ae434f3abef16c572dc438a55',
 mode:'tolerance',dqCompared:'tickMean',scenario:'MJ-ARM-TEACH01',recordPlatform:'darwin-arm64',guestPlatform:'linux-x64',verdictRecord:'c',measuringBound:1e9,
 records:Object.freeze({a:Object.freeze({seed:7,ticks:725}),b:Object.freeze({seed:7,ticks:705}),c:Object.freeze({seed:11,ticks:705,manifestSha256:'fa3247ec0cac95412a20faa2d683020edbb73c4b293dab51cc6f32a0ea3fda43'})}),
});
const NAMES=['a','b','c'],HEX40=/^[0-9a-f]{40}$/,HEX64=/^[0-9a-f]{64}$/,RUN=new RegExp(`^https://github\\.com/${CLD14_LOCK.repo.replace(/[./]/g,'\\$&')}/actions/runs/([1-9]\\d*)/attempts/([1-9]\\d*)$`);
const SCOPE='replay of the darwin-arm64 Mac teach record in the linux/amd64 runtime image on a GitHub-hosted x64 runner; not Cloud Run (G-CLOUD5), not a device, not calibrated';
const PROVENANCE='archive self-consistency (checksums, Git, tuple); not authenticated against GitHub';
const memo=new Map(); // Git objects of a commit never change, so one read per (commit,path) serves every call of a process
const once=(key,f)=>{if(!memo.has(key))memo.set(key,f());return memo.get(key);};
const GIT={ // `git` option of readCld14Evidence is a test seam with this shape
 show:(source,path)=>once('show:'+source+':'+path,()=>{try{return execFileSync('git',['-C',root,'show',`${source}:${path}`],{stdio:['ignore','pipe','ignore'],maxBuffer:1<<28});}catch{return null;}}),
 list:(source,dir)=>once('list:'+source+':'+dir,()=>{try{return execFileSync('git',['-C',root,'ls-tree','-r','--name-only',source,'--',dir],{stdio:['ignore','pipe','ignore'],maxBuffer:1<<26}).toString().split('\n').filter(Boolean).sort();}catch{return null;}}),
};
// ---- type guards: every JSON is checked against what its producer writes before a field is read ----
const hex40=x=>typeof x==='string'&&HEX40.test(x),hex64=x=>typeof x==='string'&&HEX64.test(x); // RegExp.test coerces: an array holding a digest would pass a bare HEX64.test
const isObj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x),str=x=>typeof x==='string'&&x.length>0,posInt=x=>Number.isSafeInteger(x)&&x>=1,nonNegInt=x=>Number.isSafeInteger(x)&&x>=0;
const exactKeys=(o,keys)=>isObj(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const meas=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&!Object.is(x,-0); // a deviation is |a-b| (deviation.mjs): finite, non-negative, never -0
const six=v=>Array.isArray(v)&&v.length===6&&v.every(meas);
const acceptedBad=x=>Array.isArray(x)?x.some(acceptedBad):isObj(x)&&Object.entries(x).some(([k,v])=>k==='accepted'?v!==false:acceptedBad(v));
const kv=text=>{const o={},dup=[];for(const line of text.split('\n')){const i=line.indexOf('='),k=line.slice(0,i);if(i<=0||!/^[a-z_]+$/.test(k))continue;const v=line.slice(i+1).trim();if(!(k in o))o[k]=v;else dup.push(k);}return {o,dup};}; // the producer writes each key once (a2-cld14-native.sh, a2-cld14-native.yml): a repeated key is ambiguous even with the same value
const SAFE=/^[\w.-]+(?:\/[\w.-]+)*$/,QUANTITIES=['q','dq','dqTickMean','gripperOpeningM','heldPropIds','collisionIds','props'];
// a peak is null when there is no number to take it from; there is no sentinel value
const peak=(rows,key,joints)=>{let best=null;for(const r of rows)for(const [j,x] of (joints?r[key]:[r[key]]).entries())if(best===null||x>best.value)best={value:x,tick:r.tick,...joints?{joint:j+1}:{}};return best;};
const peakOk=(p,joints)=>isObj(p)&&meas(p.value)&&posInt(p.tick)&&(!joints||(Number.isInteger(p.joint)&&p.joint>=1&&p.joint<=6));
const ROW_KEYS=['tick','qRad','dqTickMeanRadS','dqRadS','gripperM','propM','dqBasis','heldPropIdsEqual','collisionIdsEqual','propsEqual'],BASIS=['engine','derived'];
const rowOk=r=>exactKeys(r,ROW_KEYS)&&posInt(r.tick)&&six(r.qRad)&&six(r.dqTickMeanRadS)&&six(r.dqRadS)&&meas(r.gripperM)&&(r.propM===null||meas(r.propM))&&
 Array.isArray(r.dqBasis)&&r.dqBasis.length===2&&r.dqBasis.every(x=>BASIS.includes(x))&&['heldPropIdsEqual','collisionIdsEqual','propsEqual'].every(k=>typeof r[k]==='boolean')&&r.propsEqual===(r.propM!==null); // propM is null exactly when the prop sets differ
const rowDiscrete=r=>r.heldPropIdsEqual&&r.collisionIdsEqual&&r.propsEqual&&r.dqBasis[0]===r.dqBasis[1]; // the tool counts a different dq basis as a discrete difference too
const differenceOk=d=>exactKeys(d,['tick','quantity','index','recorded','replayed'])&&posInt(d.tick)&&QUANTITIES.includes(d.quantity)&&(d.index===null||nonNegInt(d.index));
const toleranceOk=t=>exactKeys(t,['qRad','dqRadS','gripperM','propM'])&&Object.values(t).every(meas);
const resultOk=r=>exactKeys(r,['of','mode','tolerance','dqCompared','dqInstantaneousMax','ticks','stateDigest','recordedStateDigest','match','firstDivergence'])&&exactKeys(r.of,['runId','manifestSha256','platform'])&&Object.values(r.of).every(str)&&
 ['exact','tolerance'].includes(r.mode)&&(r.tolerance===null||toleranceOk(r.tolerance))&&['instantaneous','tickMean'].includes(r.dqCompared)&&
 (r.dqInstantaneousMax===null||(exactKeys(r.dqInstantaneousMax,['value','tick','index'])&&meas(r.dqInstantaneousMax.value)&&posInt(r.dqInstantaneousMax.tick)&&Number.isInteger(r.dqInstantaneousMax.index)&&r.dqInstantaneousMax.index>=0&&r.dqInstantaneousMax.index<6))&&
 posInt(r.ticks)&&hex64(r.stateDigest)&&hex64(r.recordedStateDigest)&&typeof r.match==='boolean'&&(r.firstDivergence===null||differenceOk(r.firstDivergence));
const summaryOk=s=>isObj(s)&&s.schemaVersion===1&&s.documentType==='a2-cld14-deviation'&&s.accepted===false&&exactKeys(s.record,['runId','manifestSha256','platform','scenario','seed','engineVersion','ticks'])&&
 [s.record.runId,s.record.manifestSha256,s.record.platform,s.record.scenario,s.record.engineVersion].every(str)&&Number.isSafeInteger(s.record.seed)&&posInt(s.record.ticks)&&
 exactKeys(s.replayedOn,['platform','engineVersion','sourceCommit'])&&Object.values(s.replayedOn).every(str)&&s.measuringBound===CLD14_LOCK.measuringBound&&exactKeys(s.compared,['dq','dqRadS'])&&Object.values(s.compared).every(str)&&
 nonNegInt(s.ticksCompared)&&(s.runError===null||(isObj(s.runError)&&str(s.runError.message)&&nonNegInt(s.runError.lastComparedTick)))&&(s.firstDiscreteDifference===null||(isObj(s.firstDiscreteDifference)&&posInt(s.firstDiscreteDifference.tick)));
const imageOk=i=>exactKeys(i,['Id','Os','Architecture','revision'])&&Object.values(i).every(str);
const guestOk=g=>exactKeys(g,['platform','node','python'])&&Object.values(g).every(str)&&/^\S+ \S+ \d+\.\d+\.\d+$/.test(g.python);
const HANDOFF_KEYS=['schemaVersion','accepted','sourceCommit','imageId','platform','archive','archiveSha256','nativeImageSha256'];
const manifestOk=m=>isObj(m)&&m.documentType==='arm-teach-record'&&m.accepted===false&&isObj(m.identity)&&str(m.identity.runId)&&isObj(m.identity.scenario)&&str(m.identity.scenario.id)&&Number.isSafeInteger(m.identity.seed)&&str(m.identity.platform)&&
 isObj(m.identity.plant)&&str(m.identity.plant.id)&&str(m.identity.plant.engineVersion)&&isObj(m.coverage)&&posInt(m.coverage.lastTick)&&typeof m.coverage.complete==='boolean'&&hex64(m.stateDigest);

/** Read, check and measure one artifact directory for `source`. Returns {issues,block}; block is only returned when issues is empty. `handoff` is the image artifact's handoff.json bytes: `undefined` = not used,
 * anything else must be the bytes of a JSON object. `git` is a test seam. Never throws: an unexpected failure is reported as CLD14_READER_ERROR. */
export async function readCld14Evidence(dir,{source,handoff,git=GIT}={}){
 const issues=[];
 try{return read(dir,source,handoff,git,issues);}
 catch(e){return {issues:[...issues,'CLD14_READER_ERROR:'+String(e?.message??e).slice(0,120)],block:undefined};}
}
function read(dir,source,handoff,git,issues){
 const add=c=>{if(!issues.includes(c))issues.push(c);},fail=(e,p)=>add(/ENOENT/.test(e.message)?'CLD14_EVIDENCE_MISSING:'+p:/^EVIDENCE_(SYMLINK|PATH|FILE_LIMIT)/.test(e.message)?e.message+':'+p:'CLD14_EVIDENCE_UNREADABLE:'+p);
 const rd=p=>{try{return boundedEvidenceRead(dir,p);}catch(e){fail(e,p);return null;}};
 const text=p=>rd(p)?.toString('utf8')??null;
 /** a required JSON object: present, parsed, no `accepted` other than false at any depth, and the producer's shape. null = a code was added. */
 const strict=(text,p)=>{try{return parseStrictJson(text);}catch(e){add(e.message==='JSON_DUPLICATE_KEY'?'CLD14_EVIDENCE_DUPLICATE_KEY:'+p:'CLD14_EVIDENCE_UNREADABLE:'+p);return undefined;}};
 const obj=(p,ok,b=rd(p))=>{if(!b)return null;const x=strict(b.toString('utf8'),p);if(x===undefined)return null;
  if(acceptedBad(x)){add('CLD14_EVIDENCE_ACCEPTED:'+p);return null;}if(!ok(x)){add('CLD14_EVIDENCE_SHAPE:'+p);return null;}return x;};
 const exit=(p,allowed)=>{const t=text(p);if(t===null)return null;if(!/^\d{1,3}\n?$/.test(t)||(allowed&&!allowed.includes(Number(t)))){add('CLD14_EVIDENCE_UNREADABLE:'+p);return null;}return Number(t.trim());};
 const ok40=hex40(source);if(!ok40)add('CLD14_SOURCE_INVALID');
 // 1. the artifact against its own checksum list: every line well formed, no file listed twice, every listed file intact, every present file listed
 const sums=text('SHA256SUMS');
 try{
  const listed=new Map();
  for(const line of (sums??'').split('\n')){if(!line)continue;const m=/^([0-9a-f]{64}) {2}\.\/(.+)$/.exec(line);
   if(!m||!SAFE.test(m[2])||m[2].split('/').some(x=>x==='.'||x==='..')||m[2]==='SHA256SUMS'){add('CLD14_EVIDENCE_UNREADABLE:SHA256SUMS');continue;}
   if(listed.has(m[2])){add('CLD14_EVIDENCE_CHECKSUM_DUPLICATE:'+m[2]);continue;}listed.set(m[2],m[1]);}
  if(sums!==null&&!listed.size)add('CLD14_EVIDENCE_UNREADABLE:SHA256SUMS');
  const present=new Set();for(const f of evidenceInventory(dir)){if(f.file==='SHA256SUMS')continue;present.add(f.file);if(!listed.has(f.file))add('CLD14_EVIDENCE_UNLISTED:'+f.file);else if(listed.get(f.file)!==f.sha256)add('CLD14_EVIDENCE_CHECKSUM:'+f.file);}
  for(const f of listed.keys())if(!present.has(f))add('CLD14_EVIDENCE_MISSING:'+f);
 }catch(e){add(/^EVIDENCE_/.test(e.message)?e.message:'CLD14_EVIDENCE_UNREADABLE:.');}
 // 2. the run
 const hostText=text('host.txt')??'',hk=kv(hostText),host=hk.o,rk=kv(text('run.txt')??''),run=rk.o;
 if(hk.dup.length)add('CLD14_EVIDENCE_AMBIGUOUS:host.txt');if(rk.dup.length)add('CLD14_EVIDENCE_AMBIGUOUS:run.txt');
 if(host.source!==source||run.sha!==source)add('CLD14_SOURCE_MISMATCH');
 if(host.commits_after_source!=='0')add('CLD14_RUN_IDENTITY:commits_after_source');
 if(host.event!==CLD14_LOCK.event)add('CLD14_RUN_IDENTITY:event');
 if(host.ref!==CLD14_LOCK.ref)add('CLD14_RUN_IDENTITY:ref');
 const url=RUN.exec(host.run??'');
 if(!url||!Number.isSafeInteger(Number(url[1]))||!Number.isSafeInteger(Number(url[2]))||run.url!==host.run)add('CLD14_RUN_IDENTITY:run');else if(host.run_attempt!==url[2])add('CLD14_RUN_IDENTITY:attempt');
 if(!str(host.runner)||!str(host.runner_arch)||run.arch!==host.runner_arch||run.runner!==host.runner)add('CLD14_RUN_IDENTITY:runner');
 const uname=hostText.split('\n').find(l=>/^Linux /.test(l))??'';
 const guest=obj('guest-identity.log',guestOk);
 const exits={install:exit('install-exit.txt'),build:exit('build-exit.txt'),guestIdentity:exit('guest-identity-exit.txt'),qualification:exit('qualification-exit.txt')};
 const environment={dryRun:host.dry_run!=='0',runnerArch:host.runner_arch,daemon:/^daemon=(.*)$/m.exec(hostText)?.[1]?.trim()??null,uname:/\bx86_64\b/.test(uname)?'x86_64':'other',guest:guest?.platform??null,exits};
 const mujoco=guest?.python.split(' ').at(-1)??null;
 // 3. the image
 const imageBytes=rd('image.json'),image=obj('image.json',imageOk,imageBytes);
 if(image&&(image.Os!=='linux'||image.Architecture!=='amd64'||image.revision!==source||!/^sha256:[0-9a-f]{64}$/.test(image.Id)))add('CLD14_IMAGE_IDENTITY');
 let handoffBlock=null;
 if(handoff!==undefined){
  let h;
  if(!Buffer.isBuffer(handoff))add('CLD14_IMAGE_HANDOFF:unreadable');else try{h=parseStrictJson(handoff.toString('utf8'));}catch(e){add(e.message==='JSON_DUPLICATE_KEY'?'CLD14_IMAGE_HANDOFF:duplicate':'CLD14_IMAGE_HANDOFF:unreadable');}
  if(h!==undefined){
   if(!exactKeys(h,HANDOFF_KEYS)||!['sourceCommit','imageId','platform','archive','archiveSha256','nativeImageSha256'].every(k=>str(h[k])))add('CLD14_IMAGE_HANDOFF:shape');
   else{
    if(h.accepted!==false)add('CLD14_IMAGE_HANDOFF:accepted');if(h.schemaVersion!==1)add('CLD14_IMAGE_HANDOFF:schemaVersion');if(h.sourceCommit!==source)add('CLD14_IMAGE_HANDOFF:sourceCommit');
    if(image&&h.imageId!==image.Id)add('CLD14_IMAGE_HANDOFF:imageId');if(h.platform!=='linux/amd64')add('CLD14_IMAGE_HANDOFF:platform');if(h.archive!=='image.tar')add('CLD14_IMAGE_HANDOFF:archive');
    if(!HEX64.test(h.archiveSha256))add('CLD14_IMAGE_HANDOFF:archiveSha256');if(imageBytes&&h.nativeImageSha256!==sha(imageBytes))add('CLD14_IMAGE_HANDOFF:nativeImageSha256');
    handoffBlock={archive:h.archive,archiveSha256:h.archiveSha256,nativeImageSha256:h.nativeImageSha256,archiveSha256ReadBack:false};
   }
  }
 }
 // 4. the committed inputs: records and tolerance as they are in Git at the source commit
 const wanted=ok40?git.list(source,CLD14_LOCK.recordsDir):null;
 if(!wanted?.length)add('CLD14_GIT_UNREADABLE');
 const expected=new Map((wanted??[]).map(f=>[f,sha(git.show(source,f)??Buffer.alloc(0))])),inv=text('records.sha256'),got=new Map();
 for(const line of (inv??'').split('\n')){if(!line)continue;const m=/^([0-9a-f]{64}) {2}(tests\/fixtures\/a2-cld14\/records\/.+)$/.exec(line);if(!m)add('CLD14_EVIDENCE_UNREADABLE:records.sha256');else if(got.has(m[2]))add('CLD14_EVIDENCE_AMBIGUOUS:records.sha256');else got.set(m[2],m[1]);}
 if(wanted?.length){for(const [f,h] of expected)if(got.get(f)!==h)add('CLD14_RECORDS_MISMATCH:'+f);for(const f of got.keys())if(!expected.has(f))add('CLD14_RECORDS_MISMATCH:'+f);}
 const tolBytes=rd('tolerance.json'),tolGit=ok40?git.show(source,CLD14_LOCK.toleranceFile):null;const tol=tolBytes?strict(tolBytes.toString('utf8'),'tolerance.json')??null:null;
 if(tolBytes&&(sha(tolBytes)!==CLD14_LOCK.toleranceSha256||!tolGit||sha(tolGit)!==sha(tolBytes)||!isDeepStrictEqual(tol,CLD14_LOCK.tolerance)))add('CLD14_TOLERANCE_MISMATCH');
 const manifests={};
 for(const n of NAMES){const b=ok40?git.show(source,`${CLD14_LOCK.recordsDir}/${n}/manifest.json`):null;let m=null;try{m=b?parseStrictJson(b.toString('utf8')):null;}catch{/* a manifest that is not strict JSON is not a manifest: shape check below */}
  const want=CLD14_LOCK.records[n];
  if(!manifestOk(m))add('CLD14_LOCK_MISMATCH:manifest:'+n);
  else{manifests[n]={sha256:sha(b),m};
   if(m.identity.seed!==want.seed)add('CLD14_LOCK_MISMATCH:seed:'+n);if(m.coverage.lastTick!==want.ticks||m.coverage.complete!==true)add('CLD14_LOCK_MISMATCH:ticks:'+n);
   if(m.identity.scenario.id!==CLD14_LOCK.scenario||m.identity.platform!==CLD14_LOCK.recordPlatform||m.identity.plant.id!=='mujoco_arm')add('CLD14_LOCK_MISMATCH:identity:'+n);
   if(want.manifestSha256&&sha(b)!==want.manifestSha256)add('CLD14_LOCK_MISMATCH:manifestSha256:'+n);}}
 // 5. every record: its replay result, its trace (recomputed) and the tool's summary (cross-checked, never the authority)
 const replays={},deviation={};
 for(const n of NAMES){
  const want=CLD14_LOCK.records[n],mf=manifests[n],rexit=exit(`replay-${n}-exit.txt`,[0,1,2]),dexit=exit(`deviation-${n}-exit.txt`,[0,1,2]),rpath=`replay/replay-${n}/replay-result.json`;
  // `lab-armtask.mjs replay` writes its result only when it ran, and exits 0 iff match; exit 2 refuses before writing anything
  if(rexit===2&&existsSync(join(dir,rpath)))add('CLD14_REPLAY_CONTRADICTION:'+n);
  const result=rexit===null||rexit===2?null:obj(rpath,resultOk);
  if(result){
   if(result.mode!==CLD14_LOCK.mode||result.dqCompared!==CLD14_LOCK.dqCompared)add('CLD14_REPLAY_MODE:'+n);
   if(!isDeepStrictEqual(result.tolerance,CLD14_LOCK.tolerance))add('CLD14_TOLERANCE_MISMATCH');
   if(mf){if(result.of.manifestSha256!==mf.sha256)add('CLD14_LOCK_MISMATCH:manifestSha256:'+n);if(result.of.runId!==mf.m.identity.runId)add('CLD14_LOCK_MISMATCH:runId:'+n);if(result.of.platform!==mf.m.identity.platform)add('CLD14_LOCK_MISMATCH:platform:'+n);
    if(result.recordedStateDigest!==mf.m.stateDigest)add('CLD14_LOCK_MISMATCH:stateDigest:'+n);}
   // match iff no first divergence; exit 0 iff match; a divergence stops the replay at its tick, a match covers the whole record
   if(result.match!==(result.firstDivergence===null)||(rexit===0)!==result.match||(!result.match&&(result.firstDivergence.tick!==result.ticks||result.ticks>want.ticks)))add('CLD14_REPLAY_CONTRADICTION:'+n);
   else if(result.match&&result.ticks!==want.ticks)add('CLD14_LOCK_MISMATCH:ticks:'+n);
   if(result.match&&result.mode==='tolerance'&&result.dqInstantaneousMax===null)add('CLD14_EVIDENCE_SHAPE:'+rpath); // a replay that compared ticks in tolerance mode always has an instantaneous peak
  }
  replays[n]={exit:rexit,match:result?result.match:null,firstDivergence:result?result.firstDivergence:null,mode:result?.mode??null,dqCompared:result?.dqCompared??null,ticks:result?.ticks??null};
  const tracePath=`replay/deviation-${n}/deviation.ndjson`,summaryPath=`replay/deviation-${n}/summary.json`;
  // the measuring tool exits 2 before it writes anything
  if(dexit===2){if(existsSync(join(dir,summaryPath))||existsSync(join(dir,tracePath)))add('CLD14_TRACE_CONTRADICTION:'+n);deviation[n]={refused:true};continue;}
  const tb=rd(tracePath),summary=obj(summaryPath,summaryOk),rows=[];
  let lines=0;for(const line of tb?tb.toString('utf8').split('\n'):[]){if(!line)continue;lines++;const row=strict(line,tracePath);if(row!==undefined)rows.push(row);}
  if(rows.length!==lines){deviation[n]=null;continue;} // a line that is not strict JSON has its code from strict(); the trace is refused without further consequences
  const rowsOk=rows.every(rowOk);if(!rowsOk)add('CLD14_TRACE_ROW:'+n);
  const ordered=rowsOk&&rows.every((r,i)=>r.tick===i+1);if(rowsOk&&!ordered)add('CLD14_TRACE_TICKS:'+n);
  if(summary){
   const rec=summary.record,m=mf?.m;
   if(rec.seed!==want.seed)add('CLD14_LOCK_MISMATCH:seed:'+n);if(rec.ticks!==want.ticks)add('CLD14_LOCK_MISMATCH:ticks:'+n);
   if(mf){if(rec.manifestSha256!==mf.sha256)add('CLD14_LOCK_MISMATCH:manifestSha256:'+n);if(rec.runId!==m.identity.runId)add('CLD14_LOCK_MISMATCH:runId:'+n);if(rec.scenario!==m.identity.scenario.id)add('CLD14_LOCK_MISMATCH:scenario:'+n);
    if(rec.platform!==m.identity.platform)add('CLD14_LOCK_MISMATCH:platform:'+n);if(rec.engineVersion!==m.identity.plant.engineVersion)add('CLD14_LOCK_MISMATCH:engineVersion:'+n);}
   if(summary.replayedOn.sourceCommit!==source)add('CLD14_SOURCE_MISMATCH');
   if(summary.replayedOn.platform!==CLD14_LOCK.guestPlatform||(guest&&summary.replayedOn.platform!==guest.platform))add('CLD14_RUN_IDENTITY:guest');
   if(mf&&(summary.replayedOn.engineVersion!==mf.m.identity.plant.engineVersion||(mujoco&&summary.replayedOn.engineVersion!==mujoco)))add('CLD14_LOCK_MISMATCH:engineVersion:guest');
   if(summary.compared.dq!==CLD14_LOCK.dqCompared)add('CLD14_REPLAY_MODE:'+n);
   if(summary.ticksCompared!==rows.length)add('CLD14_EVIDENCE_SUMMARY_MISMATCH');
  }
  if(!rowsOk||!ordered||!summary){deviation[n]=null;continue;}
  // the tool compares every tick, records the first discrete difference and goes on; only a run error ends the trace early (exit 1, summary.runError)
  const broken=dexit!==0||summary.runError!==null,firstDiscrete=rows.findIndex(r=>!rowDiscrete(r));
  if((dexit===1)!==(summary.runError!==null))add('CLD14_EVIDENCE_SUMMARY_MISMATCH');
  if(summary.runError!==null?rows.length!==summary.runError.lastComparedTick:rows.length!==want.ticks)add('CLD14_TRACE_TICKS:'+n);
  if(!rows.length)add('CLD14_TRACE_TICKS:'+n);
  if((summary.firstDiscreteDifference?.tick??null)!==(firstDiscrete===-1?null:rows[firstDiscrete].tick))add('CLD14_EVIDENCE_SUMMARY_MISMATCH');
  if(!rows.length){deviation[n]=null;continue;}
  const dqInstant=peak(rows,'dqRadS',true);
  // a result that stopped at a divergence covers fewer ticks than the trace: its instantaneous peak is cross-checked only for a full replay
  if(result?.match&&result.dqInstantaneousMax&&(result.dqInstantaneousMax.value!==dqInstant.value||result.dqInstantaneousMax.tick!==dqInstant.tick||result.dqInstantaneousMax.index!==dqInstant.joint-1))add('CLD14_EVIDENCE_SUMMARY_MISMATCH');
  const discreteEqual=firstDiscrete===-1,d={ticks:rows.length,runBroken:broken,q:peak(rows,'qRad',true),dqTickMean:peak(rows,'dqTickMeanRadS',true),dqInstant,gripper:peak(rows,'gripperM',false),prop:peak(rows.filter(r=>r.propM!==null),'propM',false),discreteEqual};
  deviation[n]={...d,...p1Of(d)};
 }
 if(issues.length)return {issues,block:undefined};
 const block={schemaVersion:1,accepted:false,scope:SCOPE,provenance:PROVENANCE,source,
  run:{url:host.run,id:url[1],attempt:Number(url[2]),event:host.event,ref:host.ref,runner:host.runner,runnerArch:host.runner_arch},
  image:{id:image.Id,revision:image.revision,platform:'linux/amd64',handoff:handoffBlock},
  lock:lockBlock(),
  recordsInventorySha256:sha(Buffer.from(inv)),environment,verdictRecord:CLD14_LOCK.verdictRecord,replays,deviation};
 return {issues,block:JSON.parse(JSON.stringify(block))};
}

// ---- the block: what readCld14Evidence returns and cld14Decision / qualifyA2Structure consume ----
const lockBlock=()=>({tolerance:{...CLD14_LOCK.tolerance},toleranceSha256:CLD14_LOCK.toleranceSha256,mode:CLD14_LOCK.mode,dqCompared:CLD14_LOCK.dqCompared,recordC:{seed:CLD14_LOCK.records.c.seed,manifestSha256:CLD14_LOCK.records.c.manifestSha256}});
/** P1 (tick-mean dq) and the old instantaneous measure, from the peaks of a trace. One definition for the reader that writes them and the decision that checks them. */
function p1Of(d){const t=CLD14_LOCK.tolerance,within=d.q.value<=t.qRad&&d.gripper.value<=t.gripperM&&(d.prop===null||d.prop.value<=t.propM)&&d.discreteEqual&&!d.runBroken;
 return {p1:within&&d.dqTickMean.value<=t.dqRadS?'pass':'fail',oldMeasure:within&&d.dqInstant.value<=t.dqRadS?'pass':'fail'};}
const BLOCK_KEYS=['schemaVersion','accepted','scope','provenance','source','run','image','lock','recordsInventorySha256','environment','verdictRecord','replays','deviation'];
const DEVIATION_KEYS=['ticks','runBroken','q','dqTickMean','dqInstant','gripper','prop','discreteEqual','p1','oldMeasure'];
const runOk=(r,source)=>{const u=isObj(r)&&typeof r.url==='string'?RUN.exec(r.url):null;
 return exactKeys(r,['url','id','attempt','event','ref','runner','runnerArch'])&&u!==null&&r.id===u[1]&&Number.isSafeInteger(Number(u[1]))&&posInt(r.attempt)&&r.attempt===Number(u[2])&&r.event===CLD14_LOCK.event&&r.ref===CLD14_LOCK.ref&&str(r.runner)&&str(r.runnerArch)&&hex40(source);};
const imageBlockOk=(i,source)=>exactKeys(i,['id','revision','platform','handoff'])&&typeof i.id==='string'&&/^sha256:[0-9a-f]{64}$/.test(i.id)&&i.revision===source&&i.platform==='linux/amd64'&&
 (i.handoff===null||(exactKeys(i.handoff,['archive','archiveSha256','nativeImageSha256','archiveSha256ReadBack'])&&i.handoff.archive==='image.tar'&&hex64(i.handoff.archiveSha256)&&hex64(i.handoff.nativeImageSha256)&&i.handoff.archiveSha256ReadBack===false));
const environmentOk=e=>isObj(e)&&typeof e.dryRun==='boolean'&&str(e.runnerArch)&&(e.daemon===null||typeof e.daemon==='string')&&['x86_64','other'].includes(e.uname)&&(e.guest===null||typeof e.guest==='string')&&
 exactKeys(e.exits,['install','build','guestIdentity','qualification'])&&Object.values(e.exits).every(nonNegInt)&&Object.keys(e).length===6;
const replayBlockOk=(r,n)=>exactKeys(r,['exit','match','firstDivergence','mode','dqCompared','ticks'])&&[0,1,2].includes(r.exit)&&(r.exit===2?
 r.match===null&&r.firstDivergence===null&&r.mode===null&&r.dqCompared===null&&r.ticks===null:
 r.mode===CLD14_LOCK.mode&&r.dqCompared===CLD14_LOCK.dqCompared&&typeof r.match==='boolean'&&posInt(r.ticks)&&(r.exit===0?
  r.match===true&&r.firstDivergence===null&&r.ticks===CLD14_LOCK.records[n].ticks:
  r.match===false&&differenceOk(r.firstDivergence)&&r.firstDivergence.tick===r.ticks&&r.ticks<=CLD14_LOCK.records[n].ticks));
const deviationBlockOk=(d,n)=>exactKeys(d,['refused'])?d.refused===true:exactKeys(d,DEVIATION_KEYS)&&peakOk(d.q,true)&&peakOk(d.dqTickMean,true)&&peakOk(d.dqInstant,true)&&peakOk(d.gripper,false)&&typeof d.discreteEqual==='boolean'&&typeof d.runBroken==='boolean'&&
 posInt(d.ticks)&&d.ticks<=CLD14_LOCK.records[n].ticks&&(d.runBroken||d.ticks===CLD14_LOCK.records[n].ticks)&&(d.prop===null?d.discreteEqual===false:peakOk(d.prop,false))&&['pass','fail'].includes(d.p1)&&['pass','fail'].includes(d.oldMeasure)&&isDeepStrictEqual({p1:d.p1,oldMeasure:d.oldMeasure},p1Of(d));
/** A block is valid only if every fact of it is of the type and in the domain readCld14Evidence writes, and the facts agree with each other and with the lock. Nothing is derived from a block that fails. */
const blockOk=b=>isObj(b)&&exactKeys(b,BLOCK_KEYS)&&!acceptedBad(b)&&b.schemaVersion===1&&b.accepted===false&&b.scope===SCOPE&&b.provenance===PROVENANCE&&hex40(b.source)&&runOk(b.run,b.source)&&imageBlockOk(b.image,b.source)&&isDeepStrictEqual(b.lock,lockBlock())&&
 hex64(b.recordsInventorySha256)&&environmentOk(b.environment)&&b.verdictRecord===CLD14_LOCK.verdictRecord&&exactKeys(b.replays,NAMES)&&exactKeys(b.deviation,NAMES)&&NAMES.every(n=>replayBlockOk(b.replays[n],n)&&deviationBlockOk(b.deviation[n],n));

/** The case status derived from the facts in `block` alone. Throws CLD14_BLOCK_INVALID (never a TypeError) for anything that is not a block made by readCld14Evidence: a bare flag, a missing or mistyped fact,
 * an out-of-domain number, facts that contradict each other or the lock, `accepted` other than false at any depth. */
export function cld14Decision(block){
 if(!blockOk(block))throw Error('CLD14_BLOCK_INVALID');
 const c=block.replays.c,d=block.deviation.c,e=block.environment;
 const env=[];if(e.dryRun!==false)env.push('dry_run');if(e.runnerArch!=='X64')env.push('runner_arch');if(e.daemon!=='linux/amd64')env.push('daemon');if(e.uname!=='x86_64')env.push('uname');if(e.guest!==CLD14_LOCK.guestPlatform)env.push('guest');
 for(const [k,v] of Object.entries({install:e.exits.install,build:e.exits.build,guest_identity:e.exits.guestIdentity,qualification:e.exits.qualification}))if(v!==0)env.push(k+'_exit');
 if(env.length)return {status:'not_run',reason:env.map(x=>'CLD14_ENVIRONMENT_INVALID:'+x).join('; '),evidence:[]};
 if(c.exit===2)return {status:'not_run',reason:'CLD14_REPLAY_REFUSED: lab-armtask replay of record C exited 2 (refused)',evidence:[]};
 if(d.refused===true)return {status:'not_run',reason:'CLD14_TRACE_REFUSED: the measuring tool refused record C (exit 2)',evidence:[]};
 const t=CLD14_LOCK.tolerance,why=[];
 if(d.runBroken)why.push('CLD14_TRACE_RUN_BROKE');
 if(c.exit!==0||c.match!==true||c.firstDivergence!==null)why.push('CLD14_REPLAY_DIVERGED');
 if(!d.discreteEqual)why.push('CLD14_DISCRETE_DIFFERENCE');
 for(const [code,v,limit] of [['qRad',d.q.value,t.qRad],['dqTickMeanRadS',d.dqTickMean.value,t.dqRadS],['gripperM',d.gripper.value,t.gripperM],['propM',d.prop?.value??0,t.propM]])if(v>limit)why.push('CLD14_P1_EXCEEDED:'+code);
 if(why.length)return {status:'failed',reason:why.join('; '),evidence:[]};
 return {status:'tested',reason:undefined,evidence:[`cld14:source:${block.source}`,`cld14:run:${block.run.id}/${block.run.attempt}`,`cld14:image:${block.image.id}`,`cld14:record-c:${block.lock.recordC.manifestSha256}`,'cld14:measure:P1-tickMean']};
}

/** Reader side for a track record directory: nothing declared and nothing copied reads as before; otherwise the copied evidence is read again for the record's `source` and must equal the stored block. */
export async function checkCld14Record(dir,m,source){
 const p=join(dir,'inputs/cld14'),has=existsSync(p),declared=m!==null&&typeof m==='object'&&m.cld14!==undefined;
 if(!has&&!declared)return {issues:[],block:undefined};
 if(!has)return {issues:['A2_CLD14_EVIDENCE_MISSING'],block:undefined};
 if(!declared)return {issues:['A2_CLD14_UNDECLARED'],block:undefined};
 if(!isObj(m.cld14))return {issues:['A2_CLD14_BLOCK_MISMATCH'],block:undefined};
 const extra=readdirSync(p).filter(x=>!['native','image'].includes(x));if(extra.length||(existsSync(join(p,'image'))&&readdirSync(join(p,'image')).some(x=>x!=='handoff.json')))return {issues:['A2_CLD14_UNEXPECTED_FILE'],block:undefined};
 let handoff;try{handoff=existsSync(join(p,'image/handoff.json'))?boundedEvidenceRead(dir,'inputs/cld14/image/handoff.json'):undefined;}catch{return {issues:['CLD14_IMAGE_HANDOFF:unreadable'],block:undefined};}
 const r=await readCld14Evidence(join(p,'native'),{source,handoff});
 if(r.issues.length)return r;
 return isDeepStrictEqual(r.block,JSON.parse(JSON.stringify(m.cld14)))?r:{issues:['A2_CLD14_BLOCK_MISMATCH'],block:r.block};
}

/** Writer side: check the artifact where it is, then copy it into `out/inputs/cld14/` (the same cp-and-compare as the release baseline) and read the copy, so the block is made from the bytes the record keeps.
 * `image` is the directory of the image artifact; only its handoff.json is kept (image.tar stays in the raw archive). */
export async function bindCld14ForRecord(out,{native,image},source){
 const src=resolve(native);try{if((await lstat(src)).isSymbolicLink())return {issues:['EVIDENCE_SYMLINK'],block:undefined};}catch{return {issues:['CLD14_EVIDENCE_MISSING:.'],block:undefined};}
 let handoff;if(image){try{handoff=boundedEvidenceRead(resolve(image),'handoff.json');}catch{return {issues:['CLD14_IMAGE_HANDOFF:unreadable'],block:undefined};}}
 const before=await readCld14Evidence(src,{source,handoff});if(before.issues.length)return before;
 const dest=join(out,'inputs/cld14');await mkdir(dest,{recursive:true});
 await cp(src,join(dest,'native'),{recursive:true,force:false,errorOnExist:true});
 if(!isDeepStrictEqual(evidenceInventory(src),evidenceInventory(join(dest,'native'))))return {issues:['CLD14_EVIDENCE_CHANGED_DURING_COPY'],block:undefined};
 if(handoff){await mkdir(join(dest,'image'));await writeFile(join(dest,'image/handoff.json'),handoff,{flag:'wx'});}
 return readCld14Evidence(join(dest,'native'),{source,handoff});
}
