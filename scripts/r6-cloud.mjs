// G-CLOUD4 (R6) supplement reader. The R6 record keeps CLD07–CLD09 not_run; this evidence sits beside it (never inside) and binds to the SHA-256 of its exact qualification.json bytes.
//   native/   the complete artifact of .github/workflows/r6-cld-native.yml (scripts/r6-cld-native.sh) on a native x86-64 runner: CLD07 and CLD09
//   cloud/    one smoke against the Cloud Run service after a deploy the user ordered (scripts/record-r6-cloud.mjs execute): CLD08
//   summary.json, checksums.json
// CLD07 compares on this Mac (the runner has no IR-SIM venv): the host compiles the same project, the image's clearance digest must be the host's, and the host's report built from it
// with the image's bundle digest must be the image's report. The bundle digests themselves may differ only by the URDF float pair (docs/operations/r6-qualification.md).
import {readFileSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {tsImport} from 'tsx/esm/api';
import {boundedEvidenceRead,evidenceInventory} from './r2b-readback.mjs';
import {checkedSupplementFiles} from './cloud-run-qualification.mjs';
import {checkDeployment} from './r4-cloud-evidence.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex'),root0=resolve(dirname(fileURLToPath(import.meta.url)),'..'),ENGINE=join(root0,'packages/lab-runtime/src/');
const must=(ok,code)=>{if(!ok)throw Error(code);},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const field=(text,k)=>{const m=text.split('\n').filter(s=>s.startsWith(k+'='));return m.length===1?m[0].slice(k.length+1):null;};
const RUN_URL=/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/actions\/runs\/[0-9]+\/attempts\/[0-9]+$/,STEPS=['install','build','container'];
export const SAMPLE_VENUE='apps/lab/public/samples/venue-report/venue.json';
const sampleVenue=()=>JSON.parse(readFileSync(join(root0,SAMPLE_VENUE),'utf8'));

/** The host side of CLD07: compiles the sample venue with the Serve robot on this machine's IR-SIM venv (cwd must be the source root, as for the tests). */
export async function hostVenueCompile(imageBundleDigest){
 must(process.cwd()===root0,'RUN_FROM_SOURCE_ROOT');
 const {irsimBundle,removeBundles}=await tsImport(join(root0,'tests/support/irsim-mission.ts'),import.meta.url),{venueCompileInput}=await tsImport(join(root0,'tests/support/venue.ts'),import.meta.url);
 const {buildReadinessReport}=await tsImport(ENGINE+'venue/report.ts',import.meta.url),venue=sampleVenue();
 try{const b=await irsimBundle('serve','owner',venueCompileInput(venue,[[1,1,0]]).project);
  const a=JSON.parse(Buffer.from(await b.service.bundleFile(b.locked.ref.bundleDigest,'venue-clearance/amr-1.json')).toString('utf8'));
  return {bundleDigest:b.locked.ref.bundleDigest,clearanceDigest:a.digest,reportDigest:buildReadinessReport(venue,a,null,imageBundleDigest).digest};}
 finally{await removeBundles();}
}
/** What the image itself recorded (container/cld07.json): CLD09 inventory and IFC refusal, CLD07 admission and report, both against the host. Issues per case. */
export async function checkCld07Evidence(e,{source,imageId},host){
 const {validateVenueReport}=await tsImport(ENGINE+'engineering/contracts.ts',import.meta.url),venue=sampleVenue(),out={CLD07:[],CLD09:[]};
 if(e?.schemaVersion!==1||e.sourceCommit!==source||e.imageId!==imageId||e.platform!=='linux/amd64'||e.health?.sourceCommit!==source||!e.health.capabilities?.includes('venue_readiness_v1'))return {CLD07:['CLD07_IDENTITY'],CLD09:['CLD09_IDENTITY']};
 if(!Array.isArray(e.inventory)||!e.inventory.length||e.inventory.includes('venue-import'))out.CLD09.push('CLD09_IFC_IMPORTER_IN_IMAGE');
 const client=s=>Number.isInteger(s)&&s>=400&&s<500;
 if(!client(e.ifc?.rawStatus)||!(e.ifc.jsonStatus===200?e.ifc.jsonOk===false:client(e.ifc.jsonStatus)))out.CLD09.push('CLD09_IFC_NOT_REFUSED');
 const r=e.report;
 if(e.admit?.ok!==true)out.CLD07.push('CLD07_SAMPLE_NOT_ADMITTED');
 if(!validateVenueReport(r).ok||r.venue?.digest!==venue.digest||r.bundleDigest!==e.bundle?.bundleDigest||!r.reachability?.length||r.reachability.some(x=>x.reachable!=='yes'))out.CLD07.push('CLD07_REPORT_INVALID');
 else{let h;try{h=await host(r.bundleDigest);}catch(err){out.CLD07.push('CLD07_HOST_COMPILE:'+err.message.split('\n')[0].slice(0,120));}
  if(h&&(h.clearanceDigest!==r.clearance?.digest||h.reportDigest!==r.digest))out.CLD07.push('CLD07_NOT_EQUAL_TO_HOST');}
 return out;
}
/** The complete runner output: checksums against an independent inventory, tuple, run identity, image, every step's exit, the container test's own result, then checkCld07Evidence. */
export async function readR6Native(dir,expectedSource,host=hostVenueCompile){
 const {read,sums,source,url,image}=readNativeProvenance(dir,expectedSource);
 const e=JSON.parse(read('container/cld07.json')),issues=await checkCld07Evidence(e,{source,imageId:image.Id},host);
 return {platform:'linux/amd64',sourceCommit:source,imageId:image.Id,workflowRun:url,result:{sha256:sha(sums)},issues,
  cld07:{imageBundleDigest:e.bundle?.bundleDigest,clearanceDigest:e.report?.clearance?.digest,reportDigest:e.report?.digest},cld09:{inventory:e.inventory,ifc:e.ifc}};
}
/** Where the image came from (shared with A0's G-CLOUD5, scripts/a0-cloud.mjs): the r6-cld-native.yml artifact complete against its SHA256SUMS, built at `expectedSource` on a native x86-64
 * runner, every step exit 0 and the container test passed. Throws `<prefix>…`. */
export function readNativeProvenance(dir,expectedSource,prefix='CLD07_NATIVE_'){
 const check=(ok,c)=>{if(!ok)throw Error(prefix+c);},read=p=>boundedEvidenceRead(dir,p),sums=read('SHA256SUMS'),listed=new Map();
 for(const line of sums.toString().trimEnd().split('\n')){const m=/^([a-f0-9]{64}) {2}\.\/(.+)$/.exec(line);check(m&&!listed.has(m[2]),'CHECKSUM_TABLE');listed.set(m[2],m[1]);}
 const inventory=evidenceInventory(dirname(dir),basename(dir)).map(f=>({...f,file:f.file.slice(basename(dir).length+1)})).filter(f=>f.file!=='SHA256SUMS');
 const required=['run.txt','host.txt','image.json','qualification-exit.txt','container/cld07.json','container/test.json',...STEPS.flatMap(k=>[k+'.log',k+'-exit.txt'])];
 check(inventory.length===listed.size&&inventory.every(f=>listed.get(f.file)===f.sha256)&&required.every(f=>listed.has(f))&&!listed.has('refusal.txt'),'CHECKSUM_INVENTORY');
 const hostTxt=read('host.txt').toString(),run=read('run.txt').toString(),source=field(hostTxt,'source'),head=field(hostTxt,'head'),url=field(hostTxt,'run');
 check(source===expectedSource&&/^[a-f0-9]{40}$/.test(source)&&head===source,'SOURCE');
 check(/^Linux [^\n]+\bx86_64\b[^\n]*$/m.test(hostTxt)&&field(hostTxt,'runner_arch')==='X64'&&field(hostTxt,'daemon')==='linux/amd64','HOST');
 check(RUN_URL.test(url??'')&&field(run,'sha')===head&&field(run,'arch')==='X64'&&field(run,'url')===url,'RUN_IDENTITY');
 const image=JSON.parse(read('image.json'));
 check(image.revision===source&&image.Os==='linux'&&image.Architecture==='amd64'&&/^sha256:[a-f0-9]{64}$/.test(image.Id),'IMAGE');
 check(['qualification',...STEPS].every(k=>/^0\n?$/.test(read(k+'-exit.txt').toString())),'PROCESS_EXIT');
 const vt=JSON.parse(read('container/test.json')),cases=vt.testResults?.flatMap(r=>r.assertionResults??[])??[];
 check(vt.success===true&&vt.numFailedTests===0&&vt.numPendingTests===0&&vt.numPassedTests===1&&cases.length===1&&cases[0].status==='passed'&&
  vt.testResults.length===1&&vt.testResults[0].name.endsWith('/tests/integration/r6-container.test.ts'),'CONTAINER_TEST');
 return {read,sums,source,url,image};
}
/** The R6 record this supplement may bind to: r6, nothing accepted, the three cloud cases still not_run with their reasons. */
export function checkR6Candidate(q){
 must(q?.release==='r6'&&q.accepted===false&&q.acceptedBy===null&&/^[a-f0-9]{40}$/.test(q.lab?.pin?.sourceCommit??'')&&/^[a-f0-9]{40}$/.test(q.lab?.commit??''),'CANDIDATE_IDENTITY');
 must(['CLD07','CLD08','CLD09'].every(k=>q.cases?.[k]?.status==='not_run')&&Object.values(q.gates??{}).every(g=>g.accepted===false),'R6_RECORD_NOT_SUPPLEMENTABLE');
}
/** CLD08: Cloud Run serves the CI image of the record's commit, health names it with the venue capability and IR-SIM, and the cloud's report of the sample is the image's own. */
export function checkR6Cloud(files,q,native){
 const j=k=>{const b=files.get('cloud/'+k+'.json');must(b,'CLD08_ARTIFACT_MISSING:'+k);return JSON.parse(b);},pin=q.lab.pin,d=j('deployment');
 must(d.accepted===false&&d.sourceCommit===pin.sourceCommit&&d.labCommit===q.lab.commit&&d.schemaHash===pin.schemaHash&&d.artifactSha256===pin.artifactSha256,'CLD08_CANDIDATE_BINDING');
 checkDeployment(d,j('service'),j('revision'),j('promotion'),{imageId:native.imageId});
 const h=j('health');
 must(h.sourceCommit===pin.sourceCommit&&h.schemaHash===pin.schemaHash&&h.allowOrigin===d.origin&&h.deployment?.bind==='public'&&h.capabilities?.includes('venue_readiness_v1')&&
  h.backends?.some(b=>b.id==='irsim_2d'&&['installed','reachable','enabled'].every(k=>b[k]===true)),'CLD08_HEALTH');
 const s=j('smoke');
 must(s.admit?.ok===true&&s.bundleDigest===native.cld07.imageBundleDigest&&s.report?.digest===native.cld07.reportDigest&&same(s.cleanup,[]),'CLD08_NOT_THE_IMAGE_RESULT');
}
/** Reads a whole supplement back. Returns per-case issues; CLD08 is CLD08_NOT_RUN until cloud/ exists. Throws nothing. */
export async function readR6Supplement(dir,r6Bytes,host=hostVenueCompile){
 const fail=code=>({CLD07:[code],CLD08:[code],CLD09:[code]});
 const read=p=>boundedEvidenceRead(dir,p),{files,issues,q}=checkedSupplementFiles(read,r6Bytes);
 if(issues.length)return fail(issues.join(';'));
 try{checkR6Candidate(q);}catch(e){return fail(e.message);}
 let s,native;try{s=JSON.parse(files.get('summary.json'));}catch{return fail('SUMMARY_MISSING');}
 if(s.schema!=='mekoniq-r6-cloud/1'||s.accepted!==false||s.qualification?.sha256!==sha(r6Bytes)||s.qualification.candidateId!==q.candidateId||s.sourceCommit!==q.lab.pin.sourceCommit)return fail('CANDIDATE_BINDING');
 try{native=await readR6Native(join(dir,'native'),q.lab.pin.sourceCommit,host);}catch(e){return fail(e.message);}
 if(!same(s.native,native))return fail('NATIVE_SUMMARY_MISMATCH');
 const out={...native.issues,CLD08:['CLD08_NOT_RUN:deploy_order_pending']};
 if([...files.keys()].some(k=>k.startsWith('cloud/'))){try{checkR6Cloud(files,q,native);out.CLD08=[];}catch(e){out.CLD08=[e.message];}}
 return out;
}
