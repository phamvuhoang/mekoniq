// Recorder for release `r6` (Venue Readiness, plan-r6 §3/§5). Refuses an existing output, a dirty source or Lab tree, a Lab pin that is not this commit, and any bytecode under the portable roots
// (the IR-SIM launcher would refuse the closure later). It copies the R5 record of the same tuple beside the record (REG07), runs the closed suites with LAB_R6_ARTIFACT_DIR beside each result,
// then reads the whole directory back through scripts/r6-readback.mjs. qualification.json is always `accepted:false`; CLD07–CLD09 stay not_run until the native x86-64 and Cloud Run evidence exists.
import {mkdir,writeFile,readFile,cp,lstat} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {tableR6,qualifyR6Structure,validateR6Selectors,EXTERNAL_GATES_R6} from './sim-extension-r6.mjs';
import {collectR6ArtifactDispositions,verifyR6Directory} from './r6-readback.mjs';
import {evidenceInventory,boundedEvidenceRead} from './r2b-readback.mjs';
import {summarizeResult,bytecodeUnder} from './irsim-qualification.mjs';
import {closureIdentity} from './lab-irsim.mjs';
import {runR2bCaseCommand} from './native-sim/r2b-process.mjs';
import {PORTABLE_TOOL_PATHS} from './native-sim/tool-identity.mjs';
import {sourceCommit as srcCommit,sourceDirty as srcDirty,labIdentity} from './repo-identity.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),sha=b=>createHash('sha256').update(b).digest('hex');
export async function recordR6(args){
 const o={};for(let i=0;i<args.length;i++){const k=args[i];if(k==='--plan'){o.plan=true;continue;}if(!['--out','--candidate-id','--lab','--r5-record'].includes(k)||!args[i+1]||args[i+1].startsWith('--'))throw Error('INVALID_OPTION:'+k);o[k.slice(2)]=args[++i];}
 const table=tableR6();if(o.plan){console.log(JSON.stringify({release:'r6',suites:table.suites.map(s=>s.id),gates:table.gates,externalGates:EXTERNAL_GATES_R6,inputs:['r5-record'],note:'REG07 needs the R5 record of this exact tuple; CLD07–CLD09 are not_run by the table until native x86-64 and Cloud Run evidence exists; nothing is accepted'},null,1));return 0;}
 for(const key of ['out','r5-record'])if(!o[key])throw Error('MISSING_OPTION:--'+key);
 const out=resolve(o.out),lab=resolve(o.lab??join(root,'apps/lab'));if(existsSync(out))throw Error('OUT_EXISTS');if(out===root||out.startsWith(root+'/')||out===lab||out.startsWith(lab+'/'))throw Error('OUTPUT_MUST_BE_OUTSIDE_REPOSITORIES');
 validateR6Selectors(table,{source:root,lab});
 const bytecode=bytecodeUnder(root,PORTABLE_TOOL_PATHS);if(bytecode.length)throw Error('BYTECODE_UNDER_TOOL_ROOTS:'+bytecode.slice(0,3).join(','));
 const identity=()=>({sourceCommit:srcCommit(root),dirty:!!srcDirty(root),toolClosures:closureIdentity(),node:process.version}),before=identity();if(before.dirty)throw Error('SOURCE_DIRTY');
 const pin=JSON.parse(await readFile(join(lab,'config/source-runtime.lock.json'),'utf8')),{commit:labCommit,dirty:labWasDirty}=labIdentity(root,lab);if(labWasDirty)throw Error('LAB_DIRTY');if(pin.sourceCommit!==before.sourceCommit||pin.portableToolsDigest!==before.toolClosures.portable)throw Error('LAB_PIN_MISMATCH');
 await mkdir(out,{mode:0o700});await mkdir(join(out,'inputs'));await mkdir(join(out,'suites'));const refs={};
 {const source=resolve(o['r5-record']);if((await lstat(source)).isSymbolicLink())throw Error('EVIDENCE_SYMLINK');const original=evidenceInventory(source);
  await cp(source,join(out,'inputs/r5'),{recursive:true,force:false,errorOnExist:true});if(JSON.stringify(evidenceInventory(join(out,'inputs/r5')))!==JSON.stringify(original))throw Error('INPUT_CHANGED:r5Record');
  refs.r5Record={file:'inputs/r5/qualification.json',sha256:sha(boundedEvidenceRead(out,'inputs/r5/qualification.json'))};}
 const abort=new globalThis.AbortController();for(const s of ['SIGINT','SIGTERM','SIGHUP'])process.once(s,()=>abort.abort());const suites=[],commands=[];
 const env={...process.env,LAB_V2_CLEAN_EXPORT:'1',PYTHONDONTWRITEBYTECODE:'1',PYTEST_ADDOPTS:'-p no:cacheprovider',NO_COLOR:'1'};delete env.FORCE_COLOR;
 for(const suite of table.suites){const directory=join(out,'suites',suite.id);await mkdir(directory);const cwd=suite.repo==='lab'?lab:join(root,suite.cwd??''),ext=suite.kind==='pytest'?'xml':'json',resultFile=`suites/${suite.id}/result.${ext}`,abs=join(out,resultFile);
  const artifacts=join(directory,'artifacts'),shots=join(directory,'screens');await mkdir(artifacts);if(suite.kind==='playwright')await mkdir(shots);
  const cmd=suite.kind==='vitest'?[join(cwd,'node_modules/vitest/vitest.mjs'),'run',...suite.files,'--reporter=default','--reporter=json','--outputFile='+abs]:suite.kind==='pytest'?['-B','-E','-s','-m','pytest',...suite.files,'-q','-p','no:cacheprovider','--junitxml='+abs]:suite.command;
  const suiteEnv={...env,LAB_R6_ARTIFACT_DIR:artifacts,...suite.kind==='playwright'?{LAB_PW_JSON:abs,LAB_IRSIM_SCREENSHOTS:shots,LAB_EVIDENCE_DIR:shots,PLAYWRIGHT_JSON_OUTPUT_NAME:abs}:{}};
  if(suite.kind==='playwright'){delete suiteEnv.NO_COLOR;suiteEnv.FORCE_COLOR='1';}
  const p=await runR2bCaseCommand(suite.kind==='pytest'?join(root,suite.python):process.execPath,cmd,{out:directory,cwd,env:suiteEnv,timeoutMs:6100000,signal:abort.signal});let result=null;
  const spec=(suite.command??[]).find(a=>a.endsWith('.spec.ts')),perSpec=spec&&abs.replace(/\.json$/,`-${spec.split('/').at(-1).replace(/\.spec\.ts$/,'')}.json`);if(perSpec&&!existsSync(abs)&&existsSync(perSpec))await cp(perSpec,abs);
  try{const b=await readFile(abs);result={file:resultFile,sha256:sha(b),summary:summarizeResult(suite.kind,b.toString())};}catch{/* an explicit missing result stays not_run */}
  suites.push({id:suite.id,repo:suite.repo,kind:suite.kind,exitCode:p.exitCode??1,process:`suites/${suite.id}/process.json`,result});
 }
 const licenses=join(out,'suites/licenses');await mkdir(licenses);const l=await runR2bCaseCommand(process.execPath,['scripts/portable-licenses.mjs','--check'],{out:licenses,cwd:root,env,timeoutMs:120000,signal:abort.signal});commands.push({id:'licenses',exitCode:l.exitCode??1,process:'suites/licenses/process.json'});
 const after=identity(),identityStable=JSON.stringify(before)===JSON.stringify(after)&&labIdentity(root,lab).commit===labCommit&&!labIdentity(root,lab).dirty;
 const m={schemaVersion:1,documentType:'sim-extension-qualification',release:'r6',scope:'full',candidateId:o['candidate-id']??out.split('/').at(-1),accepted:false,acceptedBy:null,acceptedAt:null,identity:{before,after,identityStable},
  lab:{commit:labCommit,dirty:!identityStable,pin:{sourceCommit:pin.sourceCommit,artifactSha256:pin.artifactSha256,portableToolsDigest:pin.portableToolsDigest,schemaHash:pin.schemaHash}},campaign:null,performance:null,inputs:refs,suites,commands,
  externalGates:Object.fromEntries(Object.entries(EXTERNAL_GATES_R6).map(([g,needs])=>[g,{status:'blocked_external',accepted:false,needs}]))};
 const derived=await collectR6ArtifactDispositions(out,m);m.artifactDispositions=derived.artifactDispositions;Object.assign(m,qualifyR6Structure({suites,lab:true,sourceCommit:before.sourceCommit,artifactDispositions:m.artifactDispositions}));m.artifacts=evidenceInventory(out);
 await writeFile(join(out,'qualification.json'),JSON.stringify(m,null,2)+'\n',{flag:'wx'});
 const problems=await verifyR6Directory(out);console.log(JSON.stringify({accepted:false,candidateId:m.candidateId,problems,gates:Object.fromEntries(Object.entries(m.gates).map(([g,x])=>[g,x.status])),notRun:m.notRun}));return problems.length?1:0;
}
if(process.argv[1]===fileURLToPath(import.meta.url))recordR6(process.argv.slice(2)).then(c=>{process.exitCode=c;},e=>{console.error(e.message);process.exitCode=2;});
