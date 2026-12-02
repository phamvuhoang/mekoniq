// G-CLOUD4 reader (scripts/r6-cloud.mjs) on a synthetic runner artifact: the image's report is the shipped sample report, the host compile a stub returning its digests.
import {expect,test} from 'vitest';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
// @ts-expect-error plain ESM script
import {readR6Native,readR6Supplement} from '../../scripts/r6-cloud.mjs';

const sha=(b:string|Buffer)=>createHash('sha256').update(b).digest('hex'),src='a'.repeat(40),imageId='sha256:'+'1'.repeat(64),url='https://github.com/o/r/actions/runs/1/attempts/1';
const report=JSON.parse(readFileSync('apps/lab/public/samples/venue-report/report.json','utf8'));
const host=async()=>({bundleDigest:'2'.repeat(64),clearanceDigest:report.clearance.digest,reportDigest:report.digest});
function artifact(over:Record<string,unknown>={}){
 const dir=mkdtempSync(join(tmpdir(),'r6-native-')),n=join(dir,'native'),f:Record<string,string>={
  'run.txt':`sha=${src}\nrunner=r\narch=X64\nurl=${url}\n`,'host.txt':`source=${src}\nhead=${src}\nrunner_arch=X64\nrun=${url}\nLinux h 6.8.0 #1 SMP x86_64 GNU/Linux\ndaemon=linux/amd64\n`,
  'image.json':JSON.stringify({Id:imageId,Os:'linux',Architecture:'amd64',revision:src}),'qualification-exit.txt':'0\n',
  'container/test.json':JSON.stringify({success:true,numFailedTests:0,numPendingTests:0,numPassedTests:1,testResults:[{name:'/w/tests/integration/r6-container.test.ts',assertionResults:[{status:'passed'}]}]}),
  'container/cld07.json':JSON.stringify({schemaVersion:1,sourceCommit:src,imageId,platform:'linux/amd64',health:{sourceCommit:src,capabilities:['venue_readiness_v1']},admit:{ok:true,issues:[]},
   ifc:{rawStatus:415,rawError:'JSON_REQUIRED',jsonStatus:422,jsonOk:null},inventory:['navigation-2d','simulation','simulation-mujoco'],bundle:{bundleDigest:report.bundleDigest},report,host:null,...over})};
 for(const k of ['install','build','container']){f[k+'.log']='ok\n';f[k+'-exit.txt']='0\n';}
 for(const [k,v] of Object.entries(f)){mkdirSync(join(n,k,'..'),{recursive:true});writeFileSync(join(n,k),v);}
 writeFileSync(join(n,'SHA256SUMS'),Object.keys(f).sort().map(k=>`${sha(f[k]!)}  ./${k}`).join('\n')+'\n');
 return {dir,n};
}
test('a complete native artifact reads back with CLD07 and CLD09 clean; the image keeping the IFC importer or accepting IFC is CLD09, another report is CLD07',async()=>{
 const ok=artifact();try{const r=await readR6Native(ok.n,src,host);expect(r.issues).toEqual({CLD07:[],CLD09:[]});expect(r).toMatchObject({imageId,workflowRun:url});}finally{rmSync(ok.dir,{recursive:true});}
 const bad=artifact({inventory:['navigation-2d','venue-import'],ifc:{rawStatus:200,jsonStatus:200,jsonOk:true}});
 try{expect((await readR6Native(bad.n,src,host)).issues).toEqual({CLD07:[],CLD09:['CLD09_IFC_IMPORTER_IN_IMAGE','CLD09_IFC_NOT_REFUSED']});}finally{rmSync(bad.dir,{recursive:true});}
 const other=artifact();try{expect((await readR6Native(other.n,src,async()=>({...await host(),reportDigest:'3'.repeat(64)}))).issues.CLD07).toEqual(['CLD07_NOT_EQUAL_TO_HOST']);}finally{rmSync(other.dir,{recursive:true});}
 const wrong=artifact();try{await expect(readR6Native(wrong.n,'b'.repeat(40),host)).rejects.toThrow('CLD07_NATIVE_SOURCE');}finally{rmSync(wrong.dir,{recursive:true});}
});
test('the supplement binds the exact R6 record bytes; CLD08 is not_run until cloud/ exists, a changed native file breaks every case',async()=>{
 const {dir,n}=artifact();
 try{
  const q={release:'r6',accepted:false,acceptedBy:null,candidateId:'r6-candidate-01',lab:{commit:'c'.repeat(40),pin:{sourceCommit:src}},cases:{CLD07:{status:'not_run'},CLD08:{status:'not_run'},CLD09:{status:'not_run'}},gates:{'G-CLOUD4':{accepted:false}}};
  const qBytes=Buffer.from(JSON.stringify(q)),native=await readR6Native(n,src,host);
  writeFileSync(join(dir,'summary.json'),JSON.stringify({schema:'mekoniq-r6-cloud/1',accepted:false,qualification:{sha256:sha(qBytes),candidateId:q.candidateId},sourceCommit:src,native}));
  const files:Record<string,string>={};const walk=(p:string)=>{for(const e of readdirSync(join(dir,p),{withFileTypes:true})){const k=p?p+'/'+e.name:e.name;if(e.isDirectory())walk(k);else files[k]=sha(readFileSync(join(dir,k)));}};walk('');
  writeFileSync(join(dir,'checksums.json'),JSON.stringify({algorithm:'sha256',files}));
  expect(await readR6Supplement(dir,qBytes,host)).toEqual({CLD07:[],CLD08:['CLD08_NOT_RUN:deploy_order_pending'],CLD09:[]});
  expect((await readR6Supplement(dir,Buffer.from(JSON.stringify({...q,candidateId:'x'})),host)).CLD07).toEqual(['CANDIDATE_BINDING']);
  writeFileSync(join(n,'build.log'),'changed\n');
  expect((await readR6Supplement(dir,qBytes,host)).CLD09).toEqual(['ARTIFACT_HASH_MISMATCH:native/build.log']);
 }finally{rmSync(dir,{recursive:true});}
});
