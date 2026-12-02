/* eslint-disable @typescript-eslint/no-explicit-any -- untyped JSON from the wire, checked by the assertions below */
// CLD07 and CLD09 (R6-11) against the Lab runtime image: the shipped sample venue is admitted, the Serve robot (IR-SIM 2D profile) compiles with it through the public API and the
// image builds the readiness report; with the host's own IR-SIM venv present the host compiles the same project: the clearance digest must be equal and the host's report
// built with the image's bundle digest must equal the image's report (bundle digests may differ only by the known URDF float pair)
// (on the CI runner there is none: the Mac import compares the recorded output instead). CLD09: the image holds no IFC importer, and an IFC file posted where a model is expected is
// refused. Writes everything it saw to LAB_CLD07_OUT. Skipped (never failed or passed) where `docker info` fails or LAB_CONTAINER_IMAGE is not set. Run:
//   LAB_CONTAINER_IMAGE=mekoniq-lab-runtime:r6 pnpm test:integration -- tests/integration/r6-container.test.ts   (build: deploy/lab-runtime/build.sh mekoniq-lab-runtime:r6 --platform linux/arm64)
import {execFileSync,spawnSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {existsSync,readFileSync} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {afterAll,describe,expect,test} from 'vitest';
import {validateVenueReport} from '../../packages/lab-runtime/src/engineering/contracts';
import {buildReadinessReport} from '../../packages/lab-runtime/src/venue/report';
import type {ClearanceAssessmentV1} from '../../packages/lab-runtime/src/venue/clearance';
import type {VenueSpatialModelV1} from '../../packages/lab-runtime/src/venue/contracts';
import {sourceCommit as repoSourceCommit} from '../../scripts/repo-identity.mjs';
import {venueCompileInput} from '../support/venue';

const image=process.env.LAB_CONTAINER_IMAGE??'',ORIGIN='http://127.0.0.1:4175',head=repoSourceCommit('.');
const docker=(args:string[],env?:Record<string,string>)=>{const r=spawnSync('docker',args,{encoding:'utf8',env:{...process.env,...env},timeout:180_000,killSignal:'SIGKILL'});return {ok:r.status===0,out:(r.stdout??'').trim(),err:(r.stderr??'').trim()};};
const dockerUp=!!image&&(()=>{try{execFileSync('docker',['info'],{stdio:'ignore',timeout:15_000,killSignal:'SIGKILL'});return true;}catch{return false;}})();
const freePort=()=>new Promise<number>((ok,fail)=>{const s=createServer();s.once('error',fail);s.listen(0,'127.0.0.1',()=>{const p=(s.address() as {port:number}).port;s.close(()=>ok(p));});});
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
const names:string[]=[],runId=randomUUID();
afterAll(()=>{for(const n of names)docker(['rm','-f',n]);});
const venue=JSON.parse(readFileSync('apps/lab/public/samples/venue-report/venue.json','utf8')) as VenueSpatialModelV1;
const IFC='ISO-10303-21;\nHEADER;FILE_DESCRIPTION((\'ViewDefinition [CoordinationView]\'),\'2;1\');ENDSEC;\nDATA;\n#1=IFCPROJECT(\'0YvctVUKr0kugbFTf53O9L\',$,\'P\',$,$,$,$,$,$);\nENDSEC;\nEND-ISO-10303-21;\n';

describe.skipIf(!dockerUp||!image)('lab runtime container, R6',()=>{
 test('CLD07/CLD09: the image admits the sample venue, compiles it with the Serve robot and reports; equal to the host where the host can compile; no IFC importer, an IFC body refused',async()=>{
  const inspected=docker(['image','inspect',image]);if(!inspected.ok)throw new Error(`IMAGE_MISSING: ${image}`);
  const [info]=JSON.parse(inspected.out);expect(info.Config.Labels['org.opencontainers.image.revision']).toBe(head);
  // CLD09 (inventory): nothing of the IFC importer in the image, and no interpreter there can import ifcopenshell
  const files=docker(['run','--rm','--pull=never','--network','none','--entrypoint','/bin/sh',info.Id,'-c','ls /app/robotics; for p in /opt/venv-*/bin/python; do $p -c "import ifcopenshell" 2>/dev/null && echo "IFC_IN:$p"; done; true']);
  expect(files.ok,files.err).toBe(true);
  const robotics=files.out.split('\n').filter(l=>!l.startsWith('IFC_IN:'));
  expect(robotics).not.toContain('venue-import');expect(files.out).not.toMatch(/IFC_IN:/);
  let port=await freePort();while([1880,1884,4175,4176].includes(port))port=await freePort();
  const key=randomBytes(20).toString('hex'),name=`mekoniq-lab-r6-${runId.slice(0,8)}`;names.push(name);
  const started=docker(['run','-d','--name',name,'--read-only','--tmpfs','/tmp','-p',`127.0.0.1:${port}:${port}`,'-e',`PORT=${port}`,'-e','MEKONIQ_LAB_ACCESS_KEY','-e',`LAB_PUBLIC_HOST=127.0.0.1:${port}`,'-e',`LAB_ALLOW_ORIGIN=${ORIGIN}`,'-e','LAB_DATA_DIR=/tmp/runs',info.Id],{MEKONIQ_LAB_ACCESS_KEY:key});
  if(!started.ok)throw new Error(`CONTAINER_START_FAILED: ${started.err.replaceAll(key,'<key>')}`);
  const base=`http://127.0.0.1:${port}/lab/v2`;
  const api=async(path:string,init:{method?:string;token?:string;body?:unknown;raw?:string;type?:string}={})=>{
   const body=init.raw??(init.body!==undefined?JSON.stringify(init.body):undefined);
   const r=await fetch(base+path,{method:init.method??'GET',headers:{Origin:ORIGIN,...body!==undefined?{'Content-Type':init.type??'application/json'}:{},...init.token?{Authorization:`Bearer ${init.token}`}:{}},...body!==undefined?{body}:{}});
   const text=await r.text();let json:Record<string,any>={};try{json=JSON.parse(text);}catch{/* not JSON */}return {status:r.status,body:json};
  };
  let health:Record<string,any>|undefined;
  for(const deadline=Date.now()+120_000;!health&&Date.now()<deadline;){
   try{const r=await api('/health');if(r.status===200)health=r.body;}catch{/* not listening yet */}
   if(!health){if(docker(['inspect','--format','{{.State.Running}}',name]).out!=='true')throw new Error(`CONTAINER_EXITED: ${docker(['logs','--tail','20',name]).out.replaceAll(key,'<key>')}`);await sleep(500);}
  }
  if(!health)throw new Error('HEALTH_TIMEOUT');
  expect(health.sourceCommit).toBe(head);expect(health.capabilities).toEqual(expect.arrayContaining(['engineering_bundle_v1','venue_readiness_v1']));
  const token=(await api('/sessions',{method:'POST',body:{token:key}})).body.sessionToken as string;
  const admit=await api('/venue/admit',{method:'POST',token,body:{venue}});
  expect(admit.status).toBe(200);expect(admit.body.ok,JSON.stringify(admit.body.issues)).toBe(true);
  // CLD09 (refusal): an IFC file where the venue model is expected, as the file and as a JSON string; neither is parsed as a model
  const ifcRaw=await api('/venue/admit',{method:'POST',token,raw:IFC,type:'application/octet-stream'}),ifcJson=await api('/venue/admit',{method:'POST',token,body:{venue:IFC}});
  expect(ifcRaw.status).toBeGreaterThanOrEqual(400);expect(ifcRaw.status).toBeLessThan(500);
  expect(ifcJson.status===200?ifcJson.body.ok:false).toBe(false);
  const {project}=venueCompileInput(venue,[[1,1,0]]);
  const compiled=await api('/engineering/compile',{method:'POST',token,body:{project}});
  expect(compiled.status,JSON.stringify(compiled.body).slice(0,600)).toBe(200);expect(compiled.body.state,JSON.stringify(compiled.body.problems)).toBe('compiled');
  const ref={bundleDigest:compiled.body.bundleDigest,projectDigest:compiled.body.projectDigest};
  const report=await api('/venue/report',{method:'POST',token,body:{engineeringRef:ref,robotId:'amr-1'}});
  expect(report.status,JSON.stringify(report.body).slice(0,400)).toBe(200);
  expect(validateVenueReport(report.body).ok).toBe(true);
  expect(report.body.venue.digest).toBe(venue.digest);expect(report.body.reachability.map((r:any)=>r.reachable)).toEqual(['yes','yes','yes','yes']);
  const seen={schemaVersion:1,sourceCommit:head,imageId:info.Id,platform:`${info.Os}/${info.Architecture}`,health:{sourceCommit:health.sourceCommit,schemaHash:health.schemaHash,capabilities:health.capabilities},
   admit:{ok:admit.body.ok,issues:admit.body.issues},ifc:{rawStatus:ifcRaw.status,rawError:ifcRaw.body.error??null,jsonStatus:ifcJson.status,jsonOk:ifcJson.body.ok??null},inventory:robotics,
   bundle:ref,report:report.body,host:null as null|{bundleDigest:string;clearanceDigest:string;reportDigest:string}};
  // the host side where it can compile (the Mac: .venv-irsim present); the CI runner records only, and the Mac import compares
  if(existsSync('.venv-irsim/bin/python')){
   const {irsimBundle}=await import('../support/irsim-mission');
   const b=await irsimBundle('serve','owner',project),file=async(p:string)=>JSON.parse(Buffer.from(await b.service.bundleFile(b.locked.ref.bundleDigest,p)).toString('utf8')) as unknown;
   // the bundles may differ only by the known URDF pair (quat_to_rpy pitch 0.12000000000000001 on macOS libm, 0.12 on glibc: test_engineering_native_parity.py), so the
   // result is compared: the clearance assessment byte for byte, and the report the host builds from it with the image's bundle digest must be the image's report
   const a=await file('venue-clearance/amr-1.json') as ClearanceAssessmentV1,host=buildReadinessReport(venue,a,null,ref.bundleDigest);
   seen.host={bundleDigest:b.locked.ref.bundleDigest,clearanceDigest:a.digest,reportDigest:host.digest};
   expect(report.body.clearance.digest).toBe(a.digest);expect(report.body.digest).toBe(host.digest);
  }
  if(process.env.LAB_CLD07_OUT)await writeFile(process.env.LAB_CLD07_OUT,JSON.stringify(seen,null,1)+'\n',{flag:'wx'});
 },900_000);
});
