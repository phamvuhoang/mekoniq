// CLD14 / G-CLOUD7 intake for the A2 track record (E3 order 2026-12-18). The verdict is recomputed from the native artifact of workflow a2-cld14-native.yml, never taken from a flag:
// readCld14Evidence() checks the artifact against itself (SHA256SUMS), against Git at the record's source commit (records, tolerance) and against the lock below, recomputes every measure from the per-tick trace,
// and returns the facts as a `block`. cld14Decision(block) derives the case status from those facts alone. The writer stores the block in qualification.json; the reader recomputes it from the copied evidence and compares.
// What this proves is internal consistency of an archive. It is not an authentication of the run by GitHub: the run id, attempt, ref and runner are read from host.txt/run.txt that the job wrote.
// Scope: replay of a darwin-arm64 teach record in the linux/amd64 image on a GitHub-hosted x64 runner. It is not Cloud Run (G-CLOUD5), not a device, not a calibration. accepted:false everywhere.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cp,lstat,mkdir} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {boundedEvidenceRead,evidenceInventory} from './r2b-readback.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),sha=b=>createHash('sha256').update(b).digest('hex');
/** What the owner locked on 2026-12-10 (tolerance, P1 measure, record C) and on 2026-12-18 (P1 official for this release, C the verdict). A change here is a new owner decision. */
export const CLD14_LOCK=Object.freeze({
 ref:'refs/heads/arm/a2-cld14-native',event:'push',recordsDir:'tests/fixtures/a2-cld14/records',toleranceFile:'tests/fixtures/a2-cld14/tolerance.json',
 tolerance:Object.freeze({qRad:3e-5,dqRadS:5e-4,gripperM:5e-6,propM:1e-3}),toleranceSha256:'0f55f97a3a0ec8d0698ffe2c622f99b5dd99a70ae434f3abef16c572dc438a55',
 mode:'tolerance',dqCompared:'tickMean',scenario:'MJ-ARM-TEACH01',recordPlatform:'darwin-arm64',verdictRecord:'c',
 records:Object.freeze({a:Object.freeze({seed:7,ticks:725}),b:Object.freeze({seed:7,ticks:705}),c:Object.freeze({seed:11,ticks:705,manifestSha256:'fa3247ec0cac95412a20faa2d683020edbb73c4b293dab51cc6f32a0ea3fda43'})}),
});
const NAMES=['a','b','c'],HEX40=/^[0-9a-f]{40}$/,HEX64=/^[0-9a-f]{64}$/,RUN=/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/(\d+)\/attempts\/(\d+)$/;
const SCOPE='replay of the darwin-arm64 Mac teach record in the linux/amd64 runtime image on a GitHub-hosted x64 runner; not Cloud Run (G-CLOUD5), not a device, not calibrated';
const PROVENANCE='archive self-consistency (checksums, Git, tuple); not authenticated against GitHub';
const memo=new Map(); // Git objects of a commit never change, so one read per (commit,path) serves every call of a process
const once=(key,f)=>{if(!memo.has(key))memo.set(key,f());return memo.get(key);};
const show=(source,path)=>once('show:'+source+':'+path,()=>{try{return execFileSync('git',['-C',root,'show',`${source}:${path}`],{stdio:['ignore','pipe','ignore'],maxBuffer:1<<28});}catch{return null;}});
const list=(source,dir)=>once('list:'+source+':'+dir,()=>{try{return execFileSync('git',['-C',root,'ls-tree','-r','--name-only',source,'--',dir],{stdio:['ignore','pipe','ignore'],maxBuffer:1<<26}).toString().split('\n').filter(Boolean).sort();}catch{return null;}});
const kv=text=>{const o={};for(const line of text.split('\n')){const i=line.indexOf('=');if(i>0&&/^[a-z_]+$/.test(line.slice(0,i))&&!(line.slice(0,i) in o))o[line.slice(0,i)]=line.slice(i+1).trim();}return o;};
const peak=(rows,key,joints)=>{let best={value:-1,tick:0};for(const r of rows){const v=joints?r[key]:[r[key]];for(const [j,x] of v.entries())if(x>best.value)best={value:x,tick:r.tick,...joints?{joint:j+1}:{}};}return best;};

/** Read, check and measure one artifact directory for `source`. Returns {issues,block}; block is only returned when issues is empty. `handoff` is the image artifact's handoff.json bytes, when used. */
export async function readCld14Evidence(dir,{source,handoff}={}){
 const issues=[],add=c=>{if(!issues.includes(c))issues.push(c);},fail=(e,p)=>add(/ENOENT/.test(e.message)?'CLD14_EVIDENCE_MISSING:'+p:/^EVIDENCE_(SYMLINK|PATH|FILE_LIMIT)/.test(e.message)?e.message+':'+p:'CLD14_EVIDENCE_UNREADABLE:'+p);
 const rd=p=>{try{return boundedEvidenceRead(dir,p);}catch(e){fail(e,p);return null;}};
 const text=p=>rd(p)?.toString('utf8')??null,parse=(p,b=rd(p))=>{if(!b)return null;try{return JSON.parse(b.toString('utf8'));}catch{add('CLD14_EVIDENCE_UNREADABLE:'+p);return null;}};
 const exit=p=>{const t=text(p);if(t===null)return null;if(!/^[012]\n?$/.test(t)){add('CLD14_EVIDENCE_UNREADABLE:'+p);return null;}return Number(t.trim());};
 if(!HEX40.test(source??''))add('CLD14_SOURCE_INVALID');
 // 1. the artifact against its own checksum list: every listed file intact, every present file listed
 const sums=text('SHA256SUMS');
 try{
  const listed=new Map();for(const line of (sums??'').split('\n')){const m=/^([0-9a-f]{64}) {2}\.\/(.+)$/.exec(line);if(m)listed.set(m[2],m[1]);else if(line)add('CLD14_EVIDENCE_UNREADABLE:SHA256SUMS');}
  if(sums!==null&&!listed.size)add('CLD14_EVIDENCE_UNREADABLE:SHA256SUMS');
  const present=new Set();for(const f of evidenceInventory(dir)){if(f.file==='SHA256SUMS')continue;present.add(f.file);if(!listed.has(f.file))add('CLD14_EVIDENCE_UNLISTED:'+f.file);else if(listed.get(f.file)!==f.sha256)add('CLD14_EVIDENCE_CHECKSUM:'+f.file);}
  for(const f of listed.keys())if(!present.has(f))add('CLD14_EVIDENCE_MISSING:'+f);
 }catch(e){add(/^EVIDENCE_/.test(e.message)?e.message:'CLD14_EVIDENCE_UNREADABLE:.');}
 // 2. the run
 const hostText=text('host.txt')??'',host=kv(hostText),run=kv(text('run.txt')??'');
 if(host.source!==source||run.sha!==source)add('CLD14_SOURCE_MISMATCH');
 if(host.commits_after_source!=='0')add('CLD14_RUN_IDENTITY:commits_after_source');
 if(host.event!==CLD14_LOCK.event)add('CLD14_RUN_IDENTITY:event');
 if(host.ref!==CLD14_LOCK.ref)add('CLD14_RUN_IDENTITY:ref');
 const url=RUN.exec(host.run??'');if(!url||run.url!==host.run)add('CLD14_RUN_IDENTITY:run');else if(host.run_attempt!==url[2])add('CLD14_RUN_IDENTITY:attempt');
 if(run.arch!==host.runner_arch||run.runner!==host.runner)add('CLD14_RUN_IDENTITY:runner');
 const uname=hostText.split('\n').find(l=>/^Linux /.test(l))??'';
 const guest=parse('guest-identity.log');
 const exits={install:exit('install-exit.txt'),build:exit('build-exit.txt'),guestIdentity:exit('guest-identity-exit.txt'),qualification:exit('qualification-exit.txt')};
 const environment={dryRun:host.dry_run!=='0',runnerArch:host.runner_arch,daemon:/^daemon=(.*)$/m.exec(hostText)?.[1]?.trim()??null,uname:/\bx86_64\b/.test(uname)?'x86_64':'other',guest:guest?.platform??null,exits};
 // 3. the image
 const imageBytes=rd('image.json'),image=parse('image.json',imageBytes);
 if(image&&(image.Os!=='linux'||image.Architecture!=='amd64'||image.revision!==source||!HEX64.test((image.Id??'').replace(/^sha256:/,''))||!/^sha256:/.test(image.Id??'')))add('CLD14_IMAGE_IDENTITY');
 let handoffBlock=null;
 if(handoff){let h=null;try{h=JSON.parse(handoff.toString('utf8'));}catch{add('CLD14_IMAGE_HANDOFF:unreadable');}
  if(h&&image){
   if(h.schemaVersion!==1)add('CLD14_IMAGE_HANDOFF:schemaVersion');if(h.accepted!==false)add('CLD14_IMAGE_HANDOFF:accepted');if(h.sourceCommit!==source)add('CLD14_IMAGE_HANDOFF:sourceCommit');
   if(h.imageId!==image.Id)add('CLD14_IMAGE_HANDOFF:imageId');if(h.platform!=='linux/amd64')add('CLD14_IMAGE_HANDOFF:platform');if(h.archive!=='image.tar')add('CLD14_IMAGE_HANDOFF:archive');
   if(!HEX64.test(h.archiveSha256??''))add('CLD14_IMAGE_HANDOFF:archiveSha256');if(imageBytes&&h.nativeImageSha256!==sha(imageBytes))add('CLD14_IMAGE_HANDOFF:nativeImageSha256');
   handoffBlock={archive:h.archive,archiveSha256:h.archiveSha256,nativeImageSha256:h.nativeImageSha256,archiveSha256ReadBack:false};
  }}
 // 4. the committed inputs: records and tolerance as they are in Git at the source commit
 const wanted=HEX40.test(source??'')?list(source,CLD14_LOCK.recordsDir):null;
 if(!wanted?.length)add('CLD14_GIT_UNREADABLE');
 const expected=new Map((wanted??[]).map(f=>[f,sha(show(source,f)??Buffer.alloc(0))])),inv=text('records.sha256'),got=new Map();
 for(const line of (inv??'').split('\n')){const m=/^([0-9a-f]{64}) {2}(tests\/fixtures\/a2-cld14\/records\/.+)$/.exec(line);if(m)got.set(m[2],m[1]);else if(line)add('CLD14_EVIDENCE_UNREADABLE:records.sha256');}
 if(wanted?.length){for(const [f,h] of expected)if(got.get(f)!==h)add('CLD14_RECORDS_MISMATCH:'+f);for(const f of got.keys())if(!expected.has(f))add('CLD14_RECORDS_MISMATCH:'+f);}
 const tolBytes=rd('tolerance.json'),tolGit=HEX40.test(source??'')?show(source,CLD14_LOCK.toleranceFile):null;let tol=null;try{tol=tolBytes&&JSON.parse(tolBytes.toString('utf8'));}catch{add('CLD14_EVIDENCE_UNREADABLE:tolerance.json');}
 if(tolBytes&&(sha(tolBytes)!==CLD14_LOCK.toleranceSha256||!tolGit||sha(tolGit)!==sha(tolBytes)||!isDeepStrictEqual(tol,CLD14_LOCK.tolerance)))add('CLD14_TOLERANCE_MISMATCH');
 const manifests={};
 for(const n of NAMES){const b=HEX40.test(source??'')?show(source,`${CLD14_LOCK.recordsDir}/${n}/manifest.json`):null;let m=null;try{m=b&&JSON.parse(b.toString('utf8'));}catch{/* below */}
  const want=CLD14_LOCK.records[n];
  if(!m||m.documentType!=='arm-teach-record'||m.accepted!==false)add('CLD14_LOCK_MISMATCH:manifest:'+n);
  else{manifests[n]={sha256:sha(b),m};
   if(m.identity?.seed!==want.seed)add('CLD14_LOCK_MISMATCH:seed:'+n);if(m.coverage?.lastTick!==want.ticks||m.coverage?.complete!==true)add('CLD14_LOCK_MISMATCH:ticks:'+n);
   if(m.identity?.scenario?.id!==CLD14_LOCK.scenario||m.identity?.platform!==CLD14_LOCK.recordPlatform||m.identity?.plant?.id!=='mujoco_arm')add('CLD14_LOCK_MISMATCH:identity:'+n);
   if(want.manifestSha256&&sha(b)!==want.manifestSha256)add('CLD14_LOCK_MISMATCH:manifestSha256:'+n);}}
 // 5. every record: its replay result, its trace (recomputed) and the tool's summary (cross-checked, never the authority)
 const replays={},deviation={};
 for(const n of NAMES){
  const want=CLD14_LOCK.records[n],mf=manifests[n],rexit=exit(`replay-${n}-exit.txt`),dexit=exit(`deviation-${n}-exit.txt`);
  const result=rexit===2?null:parse(`replay/replay-${n}/replay-result.json`);
  if(result){
   if(result.mode!==CLD14_LOCK.mode||result.dqCompared!==CLD14_LOCK.dqCompared)add('CLD14_REPLAY_MODE:'+n);
   if(!isDeepStrictEqual(result.tolerance,CLD14_LOCK.tolerance))add('CLD14_TOLERANCE_MISMATCH');
   if(mf&&(result.of?.manifestSha256!==mf.sha256||result.of?.runId!==mf.m.identity.runId||result.of?.platform!==CLD14_LOCK.recordPlatform))add('CLD14_LOCK_MISMATCH:manifestSha256:'+n);
   if(mf&&result.recordedStateDigest!==mf.m.stateDigest)add('CLD14_LOCK_MISMATCH:stateDigest:'+n);
   if(result.ticks!==want.ticks)add('CLD14_LOCK_MISMATCH:ticks:'+n);
  }
  replays[n]={exit:rexit,match:result?result.match??null:null,firstDivergence:result?result.firstDivergence??null:null,mode:result?.mode??null,dqCompared:result?.dqCompared??null,ticks:result?.ticks??null};
  const tracePath=`replay/deviation-${n}/deviation.ndjson`,tb=rd(tracePath),summary=parse(`replay/deviation-${n}/summary.json`),rows=[];let bad=false;
  for(const line of tb?tb.toString('utf8').split('\n'):[]){if(!line)continue;try{rows.push(JSON.parse(line));}catch{bad=true;}}
  if(bad)add('CLD14_EVIDENCE_UNREADABLE:'+tracePath);
  const broken=dexit!==0||summary?.runError!=null;let ordered=true,rowsOk=true;
  rows.forEach((r,i)=>{if(r?.tick!==i+1)ordered=false;
   const six=v=>Array.isArray(v)&&v.length===6&&v.every(x=>Number.isFinite(x)&&x>=0);
   if(!six(r?.qRad)||!six(r?.dqTickMeanRadS)||!six(r?.dqRadS)||!Number.isFinite(r?.gripperM)||!(r?.propM===null||Number.isFinite(r?.propM))||typeof r?.heldPropIdsEqual!=='boolean'||typeof r?.collisionIdsEqual!=='boolean'||typeof r?.propsEqual!=='boolean')rowsOk=false;});
  if(!rowsOk)add('CLD14_TRACE_ROW:'+n);
  if(!ordered||(!broken&&rows.length!==want.ticks)||!rows.length)add('CLD14_TRACE_TICKS:'+n);
  if(summary){
   if(summary.documentType!=='a2-cld14-deviation'||summary.accepted!==false)add('CLD14_EVIDENCE_SUMMARY_MISMATCH');
   if(summary.record?.seed!==want.seed)add('CLD14_LOCK_MISMATCH:seed:'+n);
   if(mf&&summary.record?.manifestSha256!==mf.sha256)add('CLD14_LOCK_MISMATCH:manifestSha256:'+n);
   if(summary.replayedOn?.sourceCommit!==source)add('CLD14_SOURCE_MISMATCH');
   if(summary.replayedOn?.platform!=='linux-x64')add('CLD14_RUN_IDENTITY:guest');
   if(summary.compared?.dq!==CLD14_LOCK.dqCompared)add('CLD14_REPLAY_MODE:'+n);
   if(summary.ticksCompared!==rows.length)add('CLD14_EVIDENCE_SUMMARY_MISMATCH');
  }
  if(!rowsOk||!rows.length){deviation[n]=null;continue;}
  const dqInstant=peak(rows,'dqRadS',true),discreteEqual=rows.every(r=>r.heldPropIdsEqual&&r.collisionIdsEqual&&r.propsEqual&&r.propM!==null);
  if(result?.dqInstantaneousMax&&(result.dqInstantaneousMax.value!==dqInstant.value||result.dqInstantaneousMax.tick!==dqInstant.tick))add('CLD14_EVIDENCE_SUMMARY_MISMATCH');
  const d={ticks:rows.length,runBroken:broken,q:peak(rows,'qRad',true),dqTickMean:peak(rows,'dqTickMeanRadS',true),dqInstant,gripper:peak(rows,'gripperM',false),prop:peak(rows.filter(r=>r.propM!==null),'propM',false),discreteEqual};
  const t=CLD14_LOCK.tolerance,within=d.q.value<=t.qRad&&d.gripper.value<=t.gripperM&&d.prop.value<=t.propM&&discreteEqual&&!broken;
  deviation[n]={...d,p1:within&&d.dqTickMean.value<=t.dqRadS?'pass':'fail',oldMeasure:within&&d.dqInstant.value<=t.dqRadS?'pass':'fail'};
 }
 if(issues.length)return {issues,block:undefined};
 const block={schemaVersion:1,accepted:false,scope:SCOPE,provenance:PROVENANCE,source,
  run:{url:host.run,id:url[1],attempt:Number(url[2]),event:host.event,ref:host.ref,runner:host.runner,runnerArch:host.runner_arch},
  image:{id:image.Id,revision:image.revision,platform:'linux/amd64',handoff:handoffBlock},
  lock:{tolerance:{...CLD14_LOCK.tolerance},toleranceSha256:CLD14_LOCK.toleranceSha256,mode:CLD14_LOCK.mode,dqCompared:CLD14_LOCK.dqCompared,recordC:{seed:CLD14_LOCK.records.c.seed,manifestSha256:CLD14_LOCK.records.c.manifestSha256}},
  recordsInventorySha256:sha(Buffer.from(inv)),environment,verdictRecord:CLD14_LOCK.verdictRecord,replays,deviation};
 return {issues,block:JSON.parse(JSON.stringify(block))};
}

const num=x=>typeof x?.value==='number'&&Number.isFinite(x.value);
/** The case status derived from the facts in `block` alone. Throws CLD14_BLOCK_INVALID for anything that is not a block made by readCld14Evidence (a bare flag, a missing fact, accepted:true). */
export function cld14Decision(block){
 const c=block?.replays?.c,d=block?.deviation?.c,e=block?.environment;
 if(block?.schemaVersion!==1||block.accepted!==false||block.verdictRecord!==CLD14_LOCK.verdictRecord||!HEX40.test(block.source??'')||!c||!d||!e||!block.run?.id||!block.image?.id||
    !Number.isInteger(c.exit)||![d.q,d.dqTickMean,d.dqInstant,d.gripper,d.prop].every(num)||typeof d.discreteEqual!=='boolean'||typeof d.runBroken!=='boolean'||!e.exits)throw Error('CLD14_BLOCK_INVALID');
 const env=[];if(e.dryRun!==false)env.push('dry_run');if(e.runnerArch!=='X64')env.push('runner_arch');if(e.daemon!=='linux/amd64')env.push('daemon');if(e.uname!=='x86_64')env.push('uname');if(e.guest!=='linux-x64')env.push('guest');
 for(const [k,v] of Object.entries({install:e.exits.install,build:e.exits.build,guest_identity:e.exits.guestIdentity,qualification:e.exits.qualification}))if(v!==0)env.push(k+'_exit');
 const bad=env.map(x=>'CLD14_ENVIRONMENT_INVALID:'+x);
 if(bad.length)return {status:'not_run',reason:bad.join('; '),evidence:[]};
 if(c.exit===2)return {status:'not_run',reason:'CLD14_REPLAY_REFUSED: lab-armtask replay of record C exited 2 (refused)',evidence:[]};
 const t=CLD14_LOCK.tolerance,why=[];
 if(d.runBroken)why.push('CLD14_TRACE_RUN_BROKE');
 if(c.exit!==0||c.match!==true||c.firstDivergence!==null)why.push('CLD14_REPLAY_DIVERGED');
 if(!d.discreteEqual)why.push('CLD14_DISCRETE_DIFFERENCE');
 for(const [code,v,limit] of [['qRad',d.q.value,t.qRad],['dqTickMeanRadS',d.dqTickMean.value,t.dqRadS],['gripperM',d.gripper.value,t.gripperM],['propM',d.prop.value,t.propM]])if(v>limit)why.push('CLD14_P1_EXCEEDED:'+code);
 if(why.length)return {status:'failed',reason:why.join('; '),evidence:[]};
 return {status:'tested',reason:undefined,evidence:[`cld14:source:${block.source}`,`cld14:run:${block.run.id}/${block.run.attempt}`,`cld14:image:${block.image.id}`,`cld14:record-c:${block.lock.recordC.manifestSha256}`,'cld14:measure:P1-tickMean']};
}

/** Reader side for a track record directory: nothing declared and nothing copied reads as before; otherwise the copied evidence is read again for the record's `source` and must equal the stored block. */
export async function checkCld14Record(dir,m,source){
 const p=join(dir,'inputs/cld14'),has=existsSync(p),declared=m?.cld14!==undefined;
 if(!has&&!declared)return {issues:[],block:undefined};
 if(!has)return {issues:['A2_CLD14_EVIDENCE_MISSING'],block:undefined};
 if(!declared)return {issues:['A2_CLD14_UNDECLARED'],block:undefined};
 let handoff;try{handoff=existsSync(join(p,'image/handoff.json'))?boundedEvidenceRead(dir,'inputs/cld14/image/handoff.json'):undefined;}catch{return {issues:["CLD14_IMAGE_HANDOFF:unreadable"],block:undefined};}
 const r=await readCld14Evidence(join(p,'native'),{source,handoff});
 if(r.issues.length)return r;
 return isDeepStrictEqual(r.block,JSON.parse(JSON.stringify(m.cld14)))?r:{issues:['A2_CLD14_BLOCK_MISMATCH'],block:r.block};
}

/** Writer side: check the artifact where it is, then copy it into `out/inputs/cld14/` (the same cp-and-compare as the release baseline) and read the copy, so the block is made from the bytes the record keeps.
 * `image` is the directory of the image artifact; only its handoff.json is kept (image.tar stays in the raw archive). */
export async function bindCld14ForRecord(out,{native,image},source){
 const src=resolve(native);if((await lstat(src)).isSymbolicLink())return {issues:['EVIDENCE_SYMLINK'],block:undefined};
 let handoff;if(image){try{handoff=boundedEvidenceRead(resolve(image),'handoff.json');}catch{return {issues:['CLD14_IMAGE_HANDOFF:unreadable'],block:undefined};}}
 const before=await readCld14Evidence(src,{source,handoff});if(before.issues.length)return before;
 const dest=join(out,'inputs/cld14');await mkdir(dest,{recursive:true});
 await cp(src,join(dest,'native'),{recursive:true,force:false,errorOnExist:true});
 if(!isDeepStrictEqual(evidenceInventory(src),evidenceInventory(join(dest,'native'))))return {issues:['CLD14_EVIDENCE_CHANGED_DURING_COPY'],block:undefined};
 if(handoff){await mkdir(join(dest,'image'));const {writeFile}=await import('node:fs/promises');await writeFile(join(dest,'image/handoff.json'),handoff,{flag:'wx'});}
 return readCld14Evidence(join(dest,'native'),{source,handoff});
}
