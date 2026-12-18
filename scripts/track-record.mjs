// Track records (spec 03 §9, roadmap §5 TQ-01..TQ-06, plan 01 Task 14, REG08). A track record covers one stage of one track (`arm` or `serve`) on its branch: the stage's suites, the shared
// gate G-JOINT1 (its four suites) and the sentinel values of the other track and of the joint cell (scripts/track-sentinels.json), compared with the sentinels.json of the latest release
// record. The A0 release record is the first one carrying sentinels.json; before it no track record can be made. Counts compare equal; continuous values compare within a tolerance the
// user fixes (null = unset: the recorder refuses with SENTINEL_TOLERANCE_UNSET). Values compare on the same platform only (TQ-04): every sentinels.json names the host that made it
// (platform = process.platform-process.arch) and a track record on another platform than its baseline is refused (SENTINEL_PLATFORM_MISMATCH). A track record is always `accepted:false`, is never signed (no acceptance.json beside it) and is refused
// wherever a release record is required (RECORD_KIND_TRACK). It never replaces a release record: pushing main, deploying and signing still need a full release record.
import {mkdir,writeFile,readFile,cp,lstat} from 'node:fs/promises';
import {existsSync,readFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {SUITES_A0,CASES_A0,GATES_A0,ARTIFACTS_A0,tableA0} from './sim-extension-a0.mjs';
import {SUITES_A1,validateA1Selectors,produceA1Artifacts,collectA1Evidence,a1Record,checkA1Record} from './sim-extension-a1.mjs';
import {SUITES_A2,qualifyA2Structure,checkA2Runs,checkA2Journey} from './sim-extension-a2.mjs';
import {bindCld14ForRecord,checkCld14Record} from './a2-cld14-evidence.mjs';
import {isDeepStrictEqual} from 'node:util';
import {readJson,disposition,checkJointScore,interfaceDigestAt,bytesAt} from './a0-readback.mjs';
import {runA0Suites} from './record-sim-extension-a0.mjs';
import {evidenceInventory,boundedEvidenceRead} from './r2b-readback.mjs';
import {qualify,summarizeResult,bytecodeUnder} from './irsim-qualification.mjs';
import {closureIdentity} from './lab-irsim.mjs';
import {PORTABLE_TOOL_PATHS} from './native-sim/tool-identity.mjs';
import {sourceCommit as srcCommit,sourceDirty as srcDirty,labIdentity} from './repo-identity.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),sha=b=>createHash('sha256').update(b).digest('hex'),LISTING=join(root,'scripts/track-sentinels.json');
const HOST_PLATFORM=process.platform+'-'+process.arch;
const TRACKS=['arm','serve'],PRE_A0=['r1','r1.1','r2a','r2b','r3','r4','r5','r6'],BASELINE='inputs/release';
const JOINT=GATES_A0['G-JOINT1'],JOINT_SUITES=[...new Set(JOINT.flatMap(id=>CASES_A0[id].suites))]; // cell-contracts, cell-runtime, joint, hif-unit
const json=(dir,p)=>readJson(dir,p)??null; // missing or corrupt
const num=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^-?\d+(\.\d+)?$/.test(v)?Number(v):null; // RunReport.outcome.served is a decimal string
const loadListing=()=>JSON.parse(readFileSync(LISTING,'utf8'));
/** The sentinel listing as committed at `commit` and the sha256 of its bytes (null when unreadable): what a record made at that commit read, whatever the working tree holds now. */
export function listingAt(commit){const b=bytesAt(commit,'scripts/track-sentinels.json');if(!b)return null;try{return {listing:JSON.parse(b.toString('utf8')),sha256:sha(b)};}catch{return null;}}
/** Tolerance rows without a finite non-negative tolerance (null = the user has not fixed it yet). */
const unsetOf=listing=>listing.sentinels.filter(s=>s.compare!=='equal'&&!(Number.isFinite(s.tolerance)&&s.tolerance>=0)).map(s=>s.id);
/** The sentinel values of `listing` read from a record's artifacts, labelled with the platform that produced them (the recorder's host; a reader passes the recorded one). Throws SENTINEL_ARTIFACT_MISSING:<artifact> or SENTINEL_VALUE_MISSING:<id>. */
export function collectSentinels(recordDir,listing=loadListing(),platform=HOST_PLATFORM){
 const values={},files={};
 for(const s of listing.sentinels){const x=s.artifact in files?files[s.artifact]:(files[s.artifact]=json(recordDir,s.artifact));if(!x)throw Error('SENTINEL_ARTIFACT_MISSING:'+s.artifact);
  const v=num(s.path.split('.').reduce((o,k)=>o?.[k],x));if(v===null)throw Error('SENTINEL_VALUE_MISSING:'+s.id);values[s.id]=v;}
 return {schemaVersion:1,accepted:false,platform,values};
}
/** The rows a `track` record compares (the other track's and the joint rows): every one that moved, or is missing on either side. An unset tolerance passes only an equal value. */
export function compareSentinels(baseline,current,listing,track){
 if(!TRACKS.includes(track))throw Error('INVALID_TRACK:'+track);
 const r=[];for(const s of listing.sentinels){if(s.track===track)continue;
  const b=num(baseline?.values?.[s.id]),c=num(current?.values?.[s.id]),tolerance=s.tolerance??null;
  if(b===null||c===null){r.push({id:s.id,code:'SENTINEL_MISSING',baseline:b,current:c,tolerance});continue;}
  if(!(s.compare==='equal'?b===c:s.compare==='tolerance'&&(Number.isFinite(tolerance)?Math.abs(b-c)<=tolerance:b===c)))r.push({id:s.id,code:'SENTINEL_MISMATCH',baseline:b,current:c,tolerance});}
 return r;
}
/** Where a release record is required: [] for a release record; a track record, or a release record from A0 on without sentinels.json, is refused. */
export function checkReleaseInput(dir){
 const m=json(dir,'qualification.json');if(!m)return ['RELEASE_RECORD_UNREADABLE'];
 if(m.recordKind==='track'||m.documentType==='track-qualification')return ['RECORD_KIND_TRACK'];
 if(!PRE_A0.includes(m.release)&&!json(dir,'sentinels.json'))return ['RECORD_KIND_MISSING_SENTINELS'];
 return [];
}
/** A track record is never signed: no acceptance.json beside it, accepted false, acceptedBy and acceptedAt null. Release records ([]) are signed only in their own sidecar. */
export function refuseTrackAcceptance(dir){
 const m=json(dir,'qualification.json');if(m?.recordKind!=='track'&&m?.documentType!=='track-qualification')return [];
 return existsSync(join(dir,'acceptance.json'))||m.accepted!==false||m.acceptedBy!=null||m.acceptedAt!=null?['TRACK_RECORD_SIGNED']:[];
}
/** G-JOINT1 from the suite entries and the JNT02 score artifact, through the same qualification core and adjust as the A0 table (exported for the reader's fixture tests). */
export function jointGate(dir,suites,commit){
 const dispositions=Object.fromEntries(JOINT.map(id=>[id,{status:'tested',issues:[]}]));dispositions.JNT02=disposition(checkJointScore(readJson(dir,ARTIFACTS_A0.jointScore),interfaceDigestAt(commit)));
 return qualify({suites,lab:true,artifactDispositions:dispositions},{...tableA0(),cases:Object.fromEntries(JOINT.map(id=>[id,CASES_A0[id]])),gates:{'G-JOINT1':JOINT}});
}
/** The suites a stage's track record runs, pure: the stage's own (each id must be a suite of that stage's table, in table order), then the A0 suites of G-JOINT1 and of the
 * compared sentinel rows (the other track's and the joint rows) it does not already name. a0: the A0 table alone, as before A1. Throws UNKNOWN_STAGE / UNKNOWN_SUITE. */
export function stageSuites(stage,ids,track,listing){
 const own={a0:SUITES_A0,a1:SUITES_A1,a2:SUITES_A2}[stage];if(!own)throw Error('UNKNOWN_STAGE:'+stage);
 for(const id of ids)if(!own.some(s=>s.id===id))throw Error('UNKNOWN_SUITE:'+id);
 if(stage==='a2'&&track!=='arm')throw Error('A2_REQUIRES_ARM_TRACK');
 if(stage==='a2'&&new Set(ids).size!==ids.length)throw Error('A2_DUPLICATE_SUITE');
 if(stage==='a1'||stage==='a2'){const missing=own.filter(s=>!ids.includes(s.id)).map(s=>s.id);if(missing.length)throw Error(stage.toUpperCase()+'_SUITES_INCOMPLETE:'+missing.join(','));} // the fixed table, never a subset
 const extra=new Set([...JOINT_SUITES,...listing.sentinels.filter(s=>s.track!==track).map(s=>s.artifact.split('/')[1])]);
 if(own===SUITES_A0)return SUITES_A0.filter(s=>ids.includes(s.id)||extra.has(s.id));
 return [...own.filter(s=>ids.includes(s.id)),...SUITES_A0.filter(s=>extra.has(s.id))];
}
/** --track arm|serve --stage ID --release-record DIR --out DIR --suites id,id,… [--lab DIR]. Every refusal comes before any suite starts. Exit 1 when the record does not read back.
 * `listing` is a programmatic seam for refusal tests only (the CLI passes argv alone): any listing other than the committed one is refused right after the tolerance check. */
export async function recordTrack(args,listing=loadListing()){
 const o={};for(let i=0;i<args.length;i++){const k=args[i];if(!['--track','--stage','--release-record','--out','--suites','--lab','--cld14','--cld14-image'].includes(k)||!args[i+1]||args[i+1].startsWith('--'))throw Error('INVALID_OPTION:'+k);o[k.slice(2)]=args[++i];}
 for(const key of ['track','stage','release-record','out','suites'])if(!o[key])throw Error('MISSING_OPTION:--'+key);
 if(!TRACKS.includes(o.track))throw Error('INVALID_TRACK:'+o.track);
 if((o.cld14||o['cld14-image'])&&o.stage!=='a2')throw Error('CLD14_REQUIRES_STAGE_A2');
 if(o['cld14-image']&&!o.cld14)throw Error('CLD14_IMAGE_WITHOUT_EVIDENCE');
 const unset=unsetOf(listing);if(unset.length)throw Error('SENTINEL_TOLERANCE_UNSET:'+unset.join(','));
 if(JSON.stringify(listing)!==JSON.stringify(loadListing()))throw Error('SENTINEL_LISTING_NOT_COMMITTED'); // the seam only reaches the refusals above: a record is made from the committed listing alone
 const out=resolve(o.out),lab=resolve(o.lab??join(root,'apps/lab')),release=resolve(o['release-record']);if(existsSync(out))throw Error('OUT_EXISTS');
 if(out===root||out.startsWith(root+'/')||out===lab||out.startsWith(lab+'/'))throw Error('OUTPUT_MUST_BE_OUTSIDE_REPOSITORIES');
 const refused=checkReleaseInput(release);if(refused.length)throw Error(refused.join(','));
 const baseline=json(release,'sentinels.json');if(!baseline)throw Error('BASELINE_SENTINELS_MISSING'); // a release record before A0: no track record yet
 if(baseline.platform!==HOST_PLATFORM)throw Error('SENTINEL_PLATFORM_MISMATCH:baseline='+(baseline.platform??'unrecorded')+',host='+HOST_PLATFORM);
 const stage=o.suites.split(','),list=stageSuites(o.stage,stage,o.track,listing),compared=listing.sentinels.filter(s=>s.track!==o.track);
 validateA1Selectors({suites:list},{source:root,lab},o.stage==='a2'?'A2':'A1');
 const bytecode=bytecodeUnder(root,PORTABLE_TOOL_PATHS);if(bytecode.length)throw Error('BYTECODE_UNDER_TOOL_ROOTS:'+bytecode.slice(0,3).join(','));
 const identity=()=>({sourceCommit:srcCommit(root),dirty:!!srcDirty(root),toolClosures:closureIdentity(),node:process.version}),before=identity();if(before.dirty)throw Error('SOURCE_DIRTY');
 const committed=listingAt(before.sourceCommit);if(committed?.sha256!==sha(readFileSync(LISTING)))throw Error('SENTINEL_LISTING_NOT_COMMITTED'); // the reader reads the listing at this commit
 const pin=JSON.parse(await readFile(join(lab,'config/source-runtime.lock.json'),'utf8')),{commit:labCommit,dirty:labWasDirty}=labIdentity(root,lab);if(labWasDirty)throw Error('LAB_DIRTY');if(pin.sourceCommit!==before.sourceCommit||pin.portableToolsDigest!==before.toolClosures.portable)throw Error('LAB_PIN_MISMATCH');
 await mkdir(out,{mode:0o700});await mkdir(join(out,'inputs'));await mkdir(join(out,'suites'));
 if((await lstat(release)).isSymbolicLink())throw Error('EVIDENCE_SYMLINK');const original=evidenceInventory(release);
 await cp(release,join(out,BASELINE),{recursive:true,force:false,errorOnExist:true});if(JSON.stringify(evidenceInventory(join(out,BASELINE)))!==JSON.stringify(original))throw Error('INPUT_CHANGED:releaseRecord');
 // stage a2, G-CLOUD7: the CLD14 native artifact (and the image's handoff.json) is checked for this record's source commit and copied into inputs/cld14 before any suite starts; a refusal names the codes
 const cld14=o.cld14?await bindCld14ForRecord(out,{native:o.cld14,image:o['cld14-image']},before.sourceCommit):null;if(cld14?.issues.length)throw Error('CLD14_EVIDENCE_REFUSED:'+cld14.issues.join(','));
 const abort=new globalThis.AbortController();for(const s of ['SIGINT','SIGTERM','SIGHUP'])process.once(s,()=>abort.abort());
 const env={...process.env,LAB_V2_CLEAN_EXPORT:'1',PYTHONDONTWRITEBYTECODE:'1',PYTEST_ADDOPTS:'-p no:cacheprovider',NO_COLOR:'1',LAB_A0_JOINT_REPORT:join(out,ARTIFACTS_A0.jointReport)};delete env.FORCE_COLOR;
 const suites=await runA0Suites(list,{out,root,lab,env,signal:abort.signal});
 // stage a1: the oracle, one real MJ-ARM-PP01 run and the feasibility report compared with it, read back into the A1 cases and gates (G-JOINT1 and the sentinels stay as for every stage)
 const a1=o.stage==='a1'?a1Record({suites,commands:produceA1Artifacts(out,{root,env}),evidence:await collectA1Evidence(out,{root,sourceCommit:before.sourceCommit})}):{};
 const after=identity(),identityStable=JSON.stringify(before)===JSON.stringify(after)&&labIdentity(root,lab).commit===labCommit&&!labIdentity(root,lab).dirty;
 let current=null;try{current=collectSentinels(out,{...listing,sentinels:compared});await writeFile(join(out,'sentinels.json'),JSON.stringify(current)+'\n',{flag:'wx'});}catch(e){console.error(e.message);}
 const joint=jointGate(out,suites,before.sourceCommit);
 const a2=o.stage==='a2'?{a2:qualifyA2Structure({suites,jointGate:joint.gates['G-JOINT1'].status,...cld14?{cld14:cld14.block}:{}}),...cld14?{cld14:cld14.block}:{}}:{};
 const m={schemaVersion:1,documentType:'track-qualification',recordKind:'track',track:o.track,stage:o.stage,accepted:false,acceptedBy:null,acceptedAt:null,identity:{before,after,identityStable},
  lab:{commit:labCommit,dirty:!identityStable,pin:{sourceCommit:pin.sourceCommit,artifactSha256:pin.artifactSha256,portableToolsDigest:pin.portableToolsDigest,schemaHash:pin.schemaHash}},
  baseline:{file:BASELINE+'/qualification.json',sha256:sha(boundedEvidenceRead(out,BASELINE+'/qualification.json'))},stageSuites:stage,suites,...joint,...a2,
  ...a1,sentinelComparison:{listingSha256:committed.sha256,compared:compared.map(s=>s.id),baseline:baseline.values,current:current?.values??null,mismatches:compareSentinels(baseline,current??{values:{}},listing,o.track)}};
 m.artifacts=evidenceInventory(out);await writeFile(join(out,'qualification.json'),JSON.stringify(m,null,2)+'\n',{flag:'wx'});
 const problems=await verifyTrackDirectory(out);console.log(JSON.stringify({accepted:false,track:m.track,stage:m.stage,problems,'G-JOINT1':m.gates['G-JOINT1'].status,...m[m.stage]?.gates?{[m.stage]:Object.fromEntries(Object.entries(m[m.stage].gates).map(([g,x])=>[g,x.status]))}:{},mismatches:m.sentinelComparison.mismatches}));return problems.length?1:0;
}
const green=s=>{const x=s.result?.summary??{};return s.exitCode===0&&!(x.failed>0)&&!(x.skipped>0)&&x.passed>0;};
/** Fail-closed reader of a track record: every tolerance of the listing fixed, never signed, the baseline a release record with sentinels, every suite green and its result intact, G-JOINT1 tested, the sentinel comparison
 * re-derived from the artifacts with no row moved, every file listed. The listing is the one committed at the record's source commit (listingAt), never the working tree's. Returns issues ([] = reads back). */
export async function verifyTrackDirectory(dir,seam){ // `seam`: a listing for tests only (the CLI and recordTrack pass none); the recorded listingSha256 is always checked against the commit's listing
 const m=json(dir,'qualification.json');if(!m)return ['QUALIFICATION_UNREADABLE'];
 const r=[...refuseTrackAcceptance(dir)],read=p=>{try{return boundedEvidenceRead(dir,p);}catch{return null;}},b=m.identity?.before,at=listingAt(b?.sourceCommit),listing=seam??at?.listing??{sentinels:[]};
 if(!at)r.push('SENTINEL_LISTING_UNREADABLE');
 if(m.schemaVersion!==1||m.documentType!=='track-qualification'||m.recordKind!=='track')r.push('NOT_A_TRACK_RECORD');
 if(!TRACKS.includes(m.track)||!/\S/.test(m.stage??''))r.push('TRACK_OR_STAGE_INVALID');
 if(!/^[a-f0-9]{40}$/.test(b?.sourceCommit??'')||b.dirty!==false||m.identity?.identityStable!==true||m.lab?.pin?.sourceCommit!==b.sourceCommit)r.push('IDENTITY_UNSTABLE');
 const bb=read(BASELINE+'/qualification.json');if(m.baseline?.file!==BASELINE+'/qualification.json'||!bb||sha(bb)!==m.baseline.sha256)r.push('BASELINE_CORRUPT');
 r.push(...checkReleaseInput(join(dir,BASELINE)));const base=json(join(dir,BASELINE),'sentinels.json');if(!base)r.push('BASELINE_SENTINELS_MISSING');
 const suites=Array.isArray(m.suites)?m.suites:[];
 for(const id of [...(m.stageSuites??[]),...JOINT_SUITES])if(!suites.some(s=>s.id===id))r.push('SUITE_MISSING:'+id);
 for(const su of suites){const bytes=su.result?read(su.result.file):null;if(!green(su))r.push('SUITE_NOT_GREEN:'+su.id);
  try{if(!bytes||sha(bytes)!==su.result.sha256||JSON.stringify(summarizeResult(su.kind,bytes.toString('utf8')))!==JSON.stringify(su.result.summary))r.push('SUITE_RESULT_CORRUPT:'+su.id);}catch{r.push('SUITE_RESULT_CORRUPT:'+su.id);}}
 const again=jointGate(dir,suites,b?.sourceCommit);
 if(JSON.stringify(again.gates)!==JSON.stringify(m.gates)||JSON.stringify(again.cases)!==JSON.stringify(m.cases))r.push('JOINT_GATE_MISMATCH');
 if(again.gates['G-JOINT1'].status!=='tested')r.push('G-JOINT1_NOT_TESTED');
 const compared=listing.sentinels.filter(s=>s.track!==m.track),c=m.sentinelComparison??{},unset=unsetOf(listing);
 if(unset.length)r.push('SENTINEL_TOLERANCE_UNSET:'+unset.join(',')); // no track record reads back before the user fixes every tolerance
 if(c.listingSha256!==at?.sha256)r.push('SENTINEL_LISTING_CHANGED');
 let current=null;try{current=collectSentinels(dir,{...listing,sentinels:compared});}catch(e){r.push(e.message);}
 const moved=TRACKS.includes(m.track)?compareSentinels(base,current??{values:{}},listing,m.track):[];
 if(JSON.stringify(current?.values??null)!==JSON.stringify(c.current??null)||JSON.stringify(base?.values??null)!==JSON.stringify(c.baseline??null)||JSON.stringify(moved)!==JSON.stringify(c.mismatches))r.push('SENTINEL_COMPARISON_MISMATCH');
 for(const x of moved)r.push(x.code+':'+x.id);
 const mine=json(dir,'sentinels.json');if(!mine)r.push('SENTINELS_MISSING');
 else{if(typeof mine.platform!=='string'||mine.platform!==base?.platform)r.push('SENTINEL_PLATFORM_MISMATCH');
  if(current&&JSON.stringify(collectSentinels(dir,{...listing,sentinels:compared},mine.platform??null))!==JSON.stringify(mine))r.push('SENTINELS_MISMATCH');}
 if(m.stage==='a2'||m.a2||suites.some(s=>SUITES_A2.some(a=>a.id===s.id))){
  if(m.stage!=='a2')r.push('A2_STAGE_MISMATCH');
  try{
   const expected=stageSuites('a2',m.stageSuites,m.track,listing);
   if(!isDeepStrictEqual(suites.map(s=>s.id),expected.map(s=>s.id)))r.push('A2_SUITE_SELECTION_MISMATCH');
   r.push(...checkA2Runs(dir,suites,expected),...await checkA2Journey(dir));
  }catch(e){r.push(e.message);}
  const cld=await checkCld14Record(dir,m,b?.sourceCommit); // CLD14 evidence kept in the record, read again for this record's source; none kept = not_run as before
  r.push(...cld.issues);
  const a2=qualifyA2Structure({suites,jointGate:again.gates['G-JOINT1'].status,...cld.block?{cld14:cld.block}:{}});
  if(!isDeepStrictEqual(a2,m.a2))r.push('A2_GATE_MISMATCH');
 }else if(m.cld14!==undefined||existsSync(join(dir,'inputs/cld14')))r.push('A2_CLD14_STAGE');
 if(m.stage==='a1')r.push(...await checkA1Record(dir,m,{root})); // the nine suites, the commands, the evidence and the A1 cases and gates recomputed from the files
 try{const listed=new Map((m.artifacts??[]).map(a=>[a.file,a.sha256]));for(const f of evidenceInventory(dir))if(f.file!=='qualification.json'&&listed.get(f.file)!==f.sha256)r.push('ARTIFACT_UNLISTED:'+f.file);}catch(e){r.push(e.message);}
 return [...new Set(r)];
}
if(process.argv[1]===fileURLToPath(import.meta.url)){const [cmd,...rest]=process.argv.slice(2);
 (cmd==='verify'?verifyTrackDirectory(resolve(rest[0]??'')).then(p=>{console.log(JSON.stringify({problems:p}));return p.length?1:0;}):cmd==='record'?recordTrack(rest):Promise.reject(Error('usage: node scripts/track-record.mjs record --track arm|serve --stage ID --release-record DIR --out DIR --suites id,… | verify DIR')))
  .then(c=>{process.exitCode=c;},e=>{console.error(e.message);process.exitCode=2;});}
