// G-CLOUD4 (R6) producer, a supplement beside (never inside) the immutable R6 record; reader scripts/r6-cloud.mjs.
//   native  --candidate R6_DIR --artifact CI_ARTIFACT_DIR --out FRESH_DIR
//           the downloaded artifact of .github/workflows/r6-cld-native.yml (push of the branch r6/cld-native at the record's source commit) copied to native/, read back and
//           compared with this Mac's own compile of the same project (CLD07, CLD09)
//   execute --candidate R6_DIR --native NATIVE_SUPPLEMENT --endpoint https://…run.app --origin https://lab.mekoniq.app --release-approved --out FRESH_DIR
//           after ONE Cloud Run deploy of that CI image the user ordered: gcloud/docker readback of the deployment, then health, admission, compile and report of the sample venue (CLD08)
// MEKONIQ_LAB_ACCESS_KEY comes from the environment and never reaches the evidence. It never deploys, never edits the R6 record and never accepts anything.
// Guard: LAB_SIMEXT_EVIDENCE_DIR=<R6 dir> LAB_CLOUD_EVIDENCE_DIR=<supplement> pnpm test:acceptance -- cloud-run
import {parseArgs} from 'node:util';
import {cpSync,mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {boundedEvidenceRead,evidenceInventory} from './r2b-readback.mjs';
import {verifyR6Directory} from './r6-readback.mjs';
import {readR6Native,readR6Supplement,checkR6Candidate,SAMPLE_VENUE} from './r6-cloud.mjs';
import {sha,must,project,region,service} from './r4-cloud-evidence.mjs';
import {secrets,safeBytes,endpointCheck,deploymentReadback,failure} from './record-r4-cloud.mjs';
import {sourceCommit,sourceDirty} from './repo-identity.mjs';

const source=fileURLToPath(new URL('../',import.meta.url));
async function main(){
 const {positionals,values:v}=parseArgs({allowPositionals:true,options:Object.fromEntries([...['candidate','artifact','native','endpoint','origin','out'].map(k=>[k,{type:'string'}]),['release-approved',{type:'boolean'}]])});
 const [mode]=positionals;must(positionals.length===1&&['native','execute'].includes(mode),'MODE_REQUIRED');
 must(v.candidate&&v.out&&!existsSync(v.out),'CANDIDATE_AND_FRESH_OUT_REQUIRED');
 const cand=resolve(v.candidate),qBytes=boundedEvidenceRead(cand,'qualification.json'),q=JSON.parse(qBytes),pin=q.lab.pin;checkR6Candidate(q);
 must(!(await verifyR6Directory(cand)).length,'CANDIDATE_INVALID');
 must(sourceCommit(source)===pin.sourceCommit&&!sourceDirty(source),'CLEAN_CANDIDATE_SOURCE_REQUIRED');
 const out=resolve(v.out);mkdirSync(out,{mode:0o700});
 let native,metadata;
 if(mode==='native'){must(v.artifact&&!v.native,'ARTIFACT_REQUIRED');cpSync(resolve(v.artifact),join(out,'native'),{recursive:true});}
 else{must(v['release-approved']===true,'RELEASE_APPROVAL_REQUIRED');must(v.native&&v.endpoint&&v.origin&&!v.artifact,'NATIVE_SUPPLEMENT_AND_ENDPOINT_REQUIRED');endpointCheck(v.endpoint,v.origin,false);
  const prior=await readR6Supplement(resolve(v.native),qBytes);must(!prior.CLD07.length&&!prior.CLD09.length,'NATIVE_SUPPLEMENT_INVALID');
  cpSync(join(resolve(v.native),'native'),join(out,'native'),{recursive:true});}
 native=await readR6Native(join(out,'native'),pin.sourceCommit);
 must(!native.issues.CLD07.length&&!native.issues.CLD09.length,native.issues.CLD07[0]??native.issues.CLD09[0]??'NATIVE');
 if(mode==='execute'){
  const key=process.env.MEKONIQ_LAB_ACCESS_KEY;must(key,'ACCESS_KEY_REQUIRED');secrets.add(key);
  metadata=deploymentReadback({schema:'mekoniq-cloud-run-deployment/2',accepted:false,project,region,service,url:v.endpoint,origin:v.origin,platform:'linux/amd64',sourceCommit:pin.sourceCommit,
   labCommit:q.lab.commit,schemaHash:pin.schemaHash,artifactSha256:pin.artifactSha256,qualification:{sha256:sha(qBytes),candidateId:q.candidateId}},{imageId:native.imageId});
  let bearer;
  const api=async(path,body,status=200)=>{const r=await fetch(v.endpoint+'/lab/v2'+path,{method:body===undefined?'GET':'POST',redirect:'error',signal:AbortSignal.timeout(180000),
   headers:{Origin:v.origin,...body===undefined?{}:{'Content-Type':'application/json'},...bearer?{Authorization:'Bearer '+bearer}:{}},...body===undefined?{}:{body:JSON.stringify(body)}});
   must(r.status===status,'HTTP_'+r.status+'_'+path);return {value:await r.json(),allowOrigin:r.headers.get('access-control-allow-origin')};};
  const h=await api('/health'),hv=h.value;
  const health={sourceCommit:hv.sourceCommit,schemaHash:hv.schemaHash,allowOrigin:h.allowOrigin,deployment:{bind:hv.deployment?.bind},capabilities:hv.capabilities,
   backends:hv.backends?.map(({id,installed,reachable,enabled})=>({id,installed,reachable,enabled}))};
  bearer=(await api('/sessions',{token:key},201)).value.sessionToken;must(typeof bearer==='string'&&bearer.length,'SESSION_RECEIPT_INVALID');secrets.add(bearer);
  const venue=JSON.parse(readFileSync(join(source,SAMPLE_VENUE),'utf8')),admit=(await api('/venue/admit',{venue})).value;
  const {tsImport}=await import('tsx/esm/api'),{venueCompileInput}=await tsImport(join(source,'tests/support/venue.ts'),import.meta.url);
  const compiled=(await api('/engineering/compile',{project:venueCompileInput(venue,[[1,1,0]]).project})).value;must(compiled.state==='compiled','ENGINEERING_COMPILE_FAILED');
  const report=(await api('/venue/report',{engineeringRef:{bundleDigest:compiled.bundleDigest,projectDigest:compiled.projectDigest},robotId:'amr-1'})).value;
  const final=deploymentReadback(metadata.deployment,{imageId:native.imageId});must(final.deployment.revision===metadata.deployment.revision&&final.deployment.image===metadata.deployment.image,'DEPLOYMENT_CHANGED');
  mkdirSync(join(out,'cloud'));
  const store=(k,doc)=>writeFileSync(join(out,'cloud',k+'.json'),safeBytes(JSON.stringify(doc,null,1)+'\n'),{flag:'wx',mode:0o600});
  for(const [k,doc] of Object.entries(metadata))store(k,doc);
  store('health',health);store('smoke',{accepted:false,admit:{ok:admit.ok,issues:admit.issues},bundleDigest:compiled.bundleDigest,report,cleanup:[]});
 }
 writeFileSync(join(out,'summary.json'),JSON.stringify({schema:'mekoniq-r6-cloud/1',accepted:false,qualification:{sha256:sha(qBytes),candidateId:q.candidateId},sourceCommit:pin.sourceCommit,native},null,1)+'\n',{flag:'wx'});
 const files=Object.fromEntries(evidenceInventory(dirname(out),basename(out)).map(f=>[f.file.slice(basename(out).length+1),f.sha256]));
 writeFileSync(join(out,'checksums.json'),JSON.stringify({algorithm:'sha256',files},null,1)+'\n',{flag:'wx'});
 const back=await readR6Supplement(out,qBytes);
 console.log(JSON.stringify({mode,out,accepted:false,cases:back,native:{imageId:native.imageId,workflowRun:native.workflowRun,cld07:native.cld07}}));
 must(!back.CLD07.length&&!back.CLD09.length&&(mode==='native'||!back.CLD08.length),'SUPPLEMENT_READBACK_FAILED');
}
if(import.meta.main)main().catch(e=>{console.error(failure(e));process.exitCode=1;});
