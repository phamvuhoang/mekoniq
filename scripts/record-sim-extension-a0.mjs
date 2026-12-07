// Recorder for release `a0` (arm standalone and the handoff contract, spec 03 §10, plan 01 Task 13). Refuses an existing output, an output inside the repositories, a missing selector, any
// bytecode under the portable roots, a missing .venv-mujoco, a dirty source or Lab tree and a Lab pin that is not this commit, all before any suite starts. It copies the R6 record of the same tuple beside the record
// (REG08), runs the closed suites in table order (`joint` before `ars-mujoco`) with LAB_A0_ARTIFACT_DIR = suites/<suite>/artifacts and LAB_A0_JOINT_REPORT = the joint suite's
// joint-run-report.json, then reads the whole directory back through scripts/a0-readback.mjs. qualification.json is always `release:'a0'`, `recordKind:'release'`, `accepted:false`;
// CLD10/CLD11 stay not_run until the branch push and the Cloud Run deploy are ordered. A track record as --r6-record is refused (RECORD_KIND_TRACK); sentinels.json (the sentinel values a track
// record compares against, scripts/track-sentinels.json, with the platform that made them) is written beside qualification.json and listed in its inventory.
import {mkdir,writeFile,readFile,cp,lstat} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {tableA0,qualifyA0Structure,validateA0Selectors,missingA0Prerequisites,PREREQUISITES_A0,EXTERNAL_GATES_A0,ARTIFACTS_A0} from './sim-extension-a0.mjs';
import {collectA0ArtifactDispositions,verifyA0Directory} from './a0-readback.mjs';
import {checkReleaseInput,collectSentinels} from './track-record.mjs';
import {evidenceInventory,boundedEvidenceRead} from './r2b-readback.mjs';
import {summarizeResult,bytecodeUnder} from './irsim-qualification.mjs';
import {closureIdentity} from './lab-irsim.mjs';
import {runR2bCaseCommand} from './native-sim/r2b-process.mjs';
import {PORTABLE_TOOL_PATHS} from './native-sim/tool-identity.mjs';
import {sourceCommit as srcCommit,sourceDirty as srcDirty,labIdentity} from './repo-identity.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),sha=b=>createHash('sha256').update(b).digest('hex');
/** Runs `list` in order, each with LAB_A0_ARTIFACT_DIR = <out>/suites/<id>/artifacts; returns the suite entries of qualification.json. Shared with scripts/track-record.mjs. */
/** What a suite runs: vitest and playwright under node in their repo; pytest (A1 kin-py) under its pinned interpreter in its own directory, no bytecode, no cache, JUnit XML. */
export function suiteInvocation(suite,{root,lab,abs}){
 const cwd=suite.repo==='lab'?lab:root;
 if(suite.kind==='pytest')return {executable:join(root,suite.python),args:['-B','-m','pytest',...suite.files,'-q','-p','no:cacheprovider','--junitxml='+abs],cwd:join(root,suite.cwd??'')};
 return {executable:process.execPath,args:suite.kind==='vitest'?[join(cwd,'node_modules/vitest/vitest.mjs'),'run',...suite.files,'--reporter=default','--reporter=json','--outputFile='+abs]:suite.command,cwd};
}
export async function runA0Suites(list,{out,root,lab,env,signal}){
 const suites=[];
 for(const suite of list){const directory=join(out,'suites',suite.id);await mkdir(directory);const resultFile=`suites/${suite.id}/result.${suite.kind==='pytest'?'xml':'json'}`,abs=join(out,resultFile);
  const artifacts=join(directory,'artifacts'),shots=join(directory,'screens');await mkdir(artifacts);if(suite.kind==='playwright')await mkdir(shots);
  const {executable,args:cmd,cwd}=suiteInvocation(suite,{root,lab,abs});
  const suiteEnv={...env,LAB_A0_ARTIFACT_DIR:artifacts,...suite.kind==='playwright'?{LAB_PW_JSON:abs,LAB_IRSIM_SCREENSHOTS:shots,LAB_EVIDENCE_DIR:shots,PLAYWRIGHT_JSON_OUTPUT_NAME:abs}:{}};
  if(suite.kind==='playwright'){delete suiteEnv.NO_COLOR;suiteEnv.FORCE_COLOR='1';}
  const p=await runR2bCaseCommand(executable,cmd,{out:directory,cwd,env:suiteEnv,timeoutMs:6100000,signal});let result=null;
  const spec=(suite.command??[]).find(a=>a.endsWith('.spec.ts')),perSpec=spec&&abs.replace(/\.json$/,`-${spec.split('/').at(-1).replace(/\.spec\.ts$/,'')}.json`);if(perSpec&&!existsSync(abs)&&existsSync(perSpec))await cp(perSpec,abs);
  try{const b=await readFile(abs);result={file:resultFile,sha256:sha(b),summary:summarizeResult(suite.kind,b.toString())};}catch{/* an explicit missing result stays not_run */}
  suites.push({id:suite.id,repo:suite.repo,kind:suite.kind,exitCode:p.exitCode??1,process:`suites/${suite.id}/process.json`,result});
 }
 return suites;
}
export async function recordA0(args){
 const o={};for(let i=0;i<args.length;i++){const k=args[i];if(k==='--plan'){o.plan=true;continue;}if(!['--out','--candidate-id','--lab','--r6-record'].includes(k)||!args[i+1]||args[i+1].startsWith('--'))throw Error('INVALID_OPTION:'+k);o[k.slice(2)]=args[++i];}
 const table=tableA0();
 if(o.plan){let missingSelectors=[];try{validateA0Selectors(table,{source:root,lab:resolve(o.lab??join(root,'apps/lab'))});}catch(e){missingSelectors=e.message.replace(/^A0_SELECTOR_MISSING:/,'').split(',');}
  console.log(JSON.stringify({release:'a0',recordKind:'release',suites:table.suites.map(s=>({id:s.id,repo:s.repo,kind:s.kind,...s.files?{files:s.files}:{command:s.command}})),cases:table.cases,gates:table.gates,externalGates:EXTERNAL_GATES_A0,
   artifacts:ARTIFACTS_A0,inputs:['r6-record'],missingSelectors,prerequisites:PREREQUISITES_A0,missingPrerequisites:missingA0Prerequisites(root),note:'REG08 needs the R6 record of this exact tuple; CLD10/CLD11 are not_run by the table until a branch push and a Cloud Run deploy are ordered; ARS05 also runs the spec-literal grip injection suite ars-mujoco-grip, expected red until the spec is decided (R24); nothing is accepted'},null,1));return 0;}
 for(const key of ['out','r6-record'])if(!o[key])throw Error('MISSING_OPTION:--'+key);
 const out=resolve(o.out),lab=resolve(o.lab??join(root,'apps/lab'));if(existsSync(out))throw Error('OUT_EXISTS');if(out===root||out.startsWith(root+'/')||out===lab||out.startsWith(lab+'/'))throw Error('OUTPUT_MUST_BE_OUTSIDE_REPOSITORIES');
 {const refused=checkReleaseInput(resolve(o['r6-record']));if(refused.length)throw Error(refused.join(','));} // a track record never stands in for the R6 release record
 validateA0Selectors(table,{source:root,lab});
 {const missing=missingA0Prerequisites(root);if(missing.length)throw Error('A0_PREREQUISITE_MISSING:'+missing.join(','));} // the MuJoCo suites would skip: refused before a long chain
 const bytecode=bytecodeUnder(root,PORTABLE_TOOL_PATHS);if(bytecode.length)throw Error('BYTECODE_UNDER_TOOL_ROOTS:'+bytecode.slice(0,3).join(','));
 const identity=()=>({sourceCommit:srcCommit(root),dirty:!!srcDirty(root),toolClosures:closureIdentity(),node:process.version}),before=identity();if(before.dirty)throw Error('SOURCE_DIRTY');
 const pin=JSON.parse(await readFile(join(lab,'config/source-runtime.lock.json'),'utf8')),{commit:labCommit,dirty:labWasDirty}=labIdentity(root,lab);if(labWasDirty)throw Error('LAB_DIRTY');if(pin.sourceCommit!==before.sourceCommit||pin.portableToolsDigest!==before.toolClosures.portable)throw Error('LAB_PIN_MISMATCH');
 await mkdir(out,{mode:0o700});await mkdir(join(out,'inputs'));await mkdir(join(out,'suites'));const refs={};
 {const source=resolve(o['r6-record']);if((await lstat(source)).isSymbolicLink())throw Error('EVIDENCE_SYMLINK');const original=evidenceInventory(source);
  await cp(source,join(out,'inputs/r6'),{recursive:true,force:false,errorOnExist:true});if(JSON.stringify(evidenceInventory(join(out,'inputs/r6')))!==JSON.stringify(original))throw Error('INPUT_CHANGED:r6Record');
  refs.r6Record={file:'inputs/r6/qualification.json',sha256:sha(boundedEvidenceRead(out,'inputs/r6/qualification.json'))};}
 const abort=new globalThis.AbortController();for(const s of ['SIGINT','SIGTERM','SIGHUP'])process.once(s,()=>abort.abort());const commands=[];
 const env={...process.env,LAB_V2_CLEAN_EXPORT:'1',PYTHONDONTWRITEBYTECODE:'1',PYTEST_ADDOPTS:'-p no:cacheprovider',NO_COLOR:'1',LAB_A0_JOINT_REPORT:join(out,ARTIFACTS_A0.jointReport)};delete env.FORCE_COLOR;
 const suites=await runA0Suites(table.suites,{out,root,lab,env,signal:abort.signal});
 const licenses=join(out,'suites/licenses');await mkdir(licenses);const l=await runR2bCaseCommand(process.execPath,['scripts/portable-licenses.mjs','--check'],{out:licenses,cwd:root,env,timeoutMs:120000,signal:abort.signal});commands.push({id:'licenses',exitCode:l.exitCode??1,process:'suites/licenses/process.json'});
 const after=identity(),identityStable=JSON.stringify(before)===JSON.stringify(after)&&labIdentity(root,lab).commit===labCommit&&!labIdentity(root,lab).dirty;
 const m={schemaVersion:1,documentType:'sim-extension-qualification',release:'a0',recordKind:'release',scope:'full',candidateId:o['candidate-id']??out.split('/').at(-1),accepted:false,acceptedBy:null,acceptedAt:null,identity:{before,after,identityStable},
  lab:{commit:labCommit,dirty:!identityStable,pin:{sourceCommit:pin.sourceCommit,artifactSha256:pin.artifactSha256,portableToolsDigest:pin.portableToolsDigest,schemaHash:pin.schemaHash}},campaign:null,performance:null,inputs:refs,suites,commands,
  externalGates:Object.fromEntries(Object.entries(EXTERNAL_GATES_A0).map(([g,needs])=>[g,{status:'blocked_external',accepted:false,needs}]))};
 const derived=await collectA0ArtifactDispositions(out,m);m.artifactDispositions=derived.artifactDispositions;Object.assign(m,qualifyA0Structure({suites,lab:true,sourceCommit:before.sourceCommit,artifactDispositions:m.artifactDispositions}));
 // the first release record with sentinel values (spec §9); an artifact that is missing leaves no sentinels.json, which the reader refuses
 try{await writeFile(join(out,'sentinels.json'),JSON.stringify(collectSentinels(out))+'\n',{flag:'wx'});}catch(e){console.error(e.message);}
 m.artifacts=evidenceInventory(out);
 await writeFile(join(out,'qualification.json'),JSON.stringify(m,null,2)+'\n',{flag:'wx'});
 const problems=await verifyA0Directory(out);console.log(JSON.stringify({accepted:false,candidateId:m.candidateId,problems,gates:Object.fromEntries(Object.entries(m.gates).map(([g,x])=>[g,x.status])),notRun:m.notRun}));return problems.length?1:0;
}
if(process.argv[1]===fileURLToPath(import.meta.url))recordA0(process.argv.slice(2)).then(c=>{process.exitCode=c;},e=>{console.error(e.message);process.exitCode=2;});
