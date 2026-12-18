import {describe,expect,test} from 'vitest';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {loadArmTaskSample,loadHardwareSample,loadSafetyTraceSample,loadStopSample,validEntry,verifySample,type SampleEntry} from '../../src/reports/samples';
import {stopRows} from '../../src/reports/stop';

const root=join(__dirname,'../../public');
const bytes=async(p:string)=>new Uint8Array(await readFile(join(root,p)));
const catalog=async()=>JSON.parse(await readFile(join(root,'samples/catalog.json'),'utf8')) as SampleEntry[];
// The arm cell report carries forward kinematics through V8's Math.sin/cos, whose arm64 and x64 builds differ in the last bit (measured on Node 24.22.2:
// 144 numeric leaves, at most 6.47e-12 apart, same verdicts). The shipped report is the arm64 build. Each architecture keeps its own measured sha256 of the
// report the product builds, compared exactly; an unmeasured one fails. Every other file is compared byte for byte on every architecture.
const CELL_REPORT_SHA256:Record<string,string>={arm64:'33029d2b4bb509e52839c22805c6dee6c28039fa0d7cb5bcb3bb91e37a7fba4b',x64:'66fc16b5597faa9f627871522b299375b8baf637d5fca2ca5fc4fad4496331e5'};
function cellReportSha256(arch:string){if(!Object.hasOwn(CELL_REPORT_SHA256,arch))throw new Error(`CELL_REPORT_SHA256_NOT_MEASURED: ${arch}`);return CELL_REPORT_SHA256[arch]!;}

describe('shipped samples',()=>{
 test('the catalog has the six samples in their order, each not calibrated and not accepted',async()=>{
  const c=await catalog();expect(c.map(e=>[e.id,e.kind])).toEqual([['hardware-candidate','hardware_candidate'],['stop-report','stop_report'],['arm-task','arm_task'],['arm-cell-report','arm_cell_report'],['arm-teach-replay','arm_teach_replay'],['safety-trace','safety_trace']]);expect(c.every(validEntry)).toBe(true);
 });
 test('all read back byte for byte',async()=>{for(const e of await catalog())expect(await verifySample(e,bytes)).toEqual({ok:true,mismatched:[]});});
 test('SV0: the safety trace sample loads with its 39 scenarios and two requirements; a changed byte is SAMPLE_HASH_MISMATCH',async()=>{
  const e=(await catalog()).find(x=>x.id==='safety-trace')!,t=await loadSafetyTraceSample(e,bytes);
  expect([t.documentType,t.counts.scenarios,t.counts.requirements]).toEqual(['safety-trace',39,2]);
  const flip=async(p:string)=>{const b=new Uint8Array(await bytes(p));if(p.endsWith('safety-trace.json'))b[5]=b[5]!^1;return b;};
  await expect(loadSafetyTraceSample(e,flip)).rejects.toThrow('SAMPLE_HASH_MISMATCH: safety-trace.json');
 });
 test('one changed byte names its file; a changed manifest is the manifest',async()=>{
  const [hw,stop]=await catalog() as [SampleEntry,SampleEntry];
  const flip=(target:string)=>async(p:string)=>{const b=await bytes(p);if(p.endsWith(target)){const c=new Uint8Array(b);c[5]=c[5]!^1;return c;}return b;};
  expect(await verifySample(hw,flip('documents/wire-list.csv'))).toEqual({ok:false,mismatched:['documents/wire-list.csv']});
  expect(await verifySample(stop,flip('s1-normal.json'))).toEqual({ok:false,mismatched:['s1-normal.json']});
  expect(await verifySample(hw,flip('hardware-candidate/manifest.json'))).toEqual({ok:false,mismatched:[hw.manifest]});
  expect(await verifySample(hw,async()=>{throw new Error('x');})).toEqual({ok:false,mismatched:[hw.manifest]});
 });
 test('an entry without accepted:false or with a calibration is refused',async()=>{
  const [hw]=await catalog() as [SampleEntry];
  expect(validEntry({...hw,accepted:true})).toBe(false);expect(validEntry({...hw,calibration:'calibrated'})).toBe(false);expect(validEntry({...hw,sha256:'zz'})).toBe(false);expect(validEntry(null)).toBe(false);
 });
 test('the hardware sample is a draft with the three constants and readiness, and loads its bundle, design and profiles',async()=>{
  const [hw]=await catalog() as [SampleEntry],s=await loadHardwareSample(hw,bytes);
  expect([s.manifest.status,s.manifest.hardwareValidated,s.manifest.controlAuthority]).toEqual(['draft',false,false]);
  expect(s.bundle.state).toBe('compiled');expect(s.profiles.size).toBeGreaterThan(5);expect(s.checklist).toContain('UNVERIFIED');
  expect(s.manifest.readiness.filter(r=>r.status==='blocked_external').length).toBe(2);
 });
 test('the stop sample shows four kinds side by side with a distance for each, and the limits',async()=>{
  const [,stop]=await catalog() as [SampleEntry,SampleEntry],rows=stopRows(await loadStopSample(stop,bytes));
  expect(rows.map(r=>`${r.function}${r.function==='emergency'?':'+r.onDisable:''}`)).toEqual(['normal','protective','emergency:brake','emergency:coast']);
  expect(rows.every(r=>r.distanceM!==null&&r.verdict==='fired')).toBe(true);
  const reports=await loadStopSample(stop,bytes);expect(reports.every(r=>r.accepted===false&&r.calibration==='not_calibrated')).toBe(true);expect(reports[0]!.limits.length).toBeGreaterThan(0);
 });
 test('WEB19: the arm task sample is one real MJ-ARM-PP01 run on MuJoCo: four completed jobs, every handoff clause passing, not calibrated, at a clean source commit',async()=>{
  const arm=(await catalog()).find(e=>e.id==='arm-task')!,{manifest,report}=await loadArmTaskSample(arm,bytes);
  expect(manifest).toMatchObject({documentType:'arm-task-sample',accepted:false,calibration:'not_calibrated',provenance:'assumed',scenarioId:'MJ-ARM-PP01',seed:7});expect(manifest.sourceCommit).toMatch(/^[0-9a-f]{40}$/);
  expect([report.scenario.id,report.seed,report.plant.id,report.plant.grip]).toEqual(['MJ-ARM-PP01',7,'mujoco_arm','contact']);
  expect(report.jobs.map(j=>[j.jobId,j.status])).toEqual([['pick-1','completed'],['place-1','completed'],['pick-2','completed'],['place-2','completed']]);
  expect(report.handoffs.flatMap(h=>h.clauses).filter(c=>c.status!=='pass')).toEqual([]);expect([report.calibration,report.provenance,report.accepted]).toEqual(['not_calibrated','assumed',false]);
 });
 test('WEB19: loadArmTaskSample refuses a report or a manifest that does not match its checksum, naming the file',async()=>{
  const arm=(await catalog()).find(e=>e.id==='arm-task')!,flip=(target:string)=>async(p:string)=>{const b=await bytes(p);if(p.endsWith(target)){const c=new Uint8Array(b);c[5]=c[5]!^1;return c;}return b;};
  await expect(loadArmTaskSample(arm,flip('arm-task-report.json'))).rejects.toThrow('SAMPLE_HASH_MISMATCH: arm-task-report.json');
  await expect(loadArmTaskSample(arm,flip('arm-task/manifest.json'))).rejects.toThrow('SAMPLE_HASH_MISMATCH: samples/arm-task/manifest.json');
  const unlisted=async(p:string)=>{const b=await bytes(p);return p.endsWith('arm-task/manifest.json')?new TextEncoder().encode(JSON.stringify({...JSON.parse(new TextDecoder().decode(b)),files:[]})):b;};
  const resealed=async()=>{const {createHash}=await import('node:crypto');return {...arm,sha256:createHash('sha256').update(await unlisted(arm.manifest)).digest('hex')};};
  await expect(loadArmTaskSample(await resealed(),unlisted)).rejects.toThrow('SAMPLE_HASH_MISMATCH: arm-task-report.json');
  expect(validEntry({...arm,kind:'stop_report'})).toBe(false);
 });
 test('A1 WEB22 keeps one measured report sha256 per architecture; an unmeasured one fails, never passes',()=>{
  expect(cellReportSha256('arm64')).toBe('33029d2b4bb509e52839c22805c6dee6c28039fa0d7cb5bcb3bb91e37a7fba4b');expect(cellReportSha256('x64')).toBe('66fc16b5597faa9f627871522b299375b8baf637d5fca2ca5fc4fad4496331e5');
  for(const arch of ['s390x','ia32','constructor','toString','__proto__','hasOwnProperty'])expect(()=>cellReportSha256(arch)).toThrow(`CELL_REPORT_SHA256_NOT_MEASURED: ${arch}`);
 });
 test('A1 WEB22: the arm cell sample is what the product builds, and says what it is',async()=>{
  const {spawnSync}=await import('node:child_process'),{createHash}=await import('node:crypto');
  const r=spawnSync('pnpm',['exec','tsx','scripts/build-arm-cell-sample.mts','--check','--digests'],{cwd:join(__dirname,'../..'),encoding:'utf8',timeout:120000});expect(r.status,r.stdout+r.stderr).toBe(0);
  const built=JSON.parse(r.stdout.trim().split('\n').at(-1)!),shipped=async(f:string)=>createHash('sha256').update(await bytes(`samples/arm-cell-report/${f}`)).digest('hex');
  expect(Object.keys(built)).toEqual(['layout.json','report.json']);
  expect(built['layout.json']).toBe(await shipped('layout.json'));expect(built['report.json']).toBe(cellReportSha256(process.arch));
  const m=JSON.parse(await readFile(join(root,'samples/arm-cell-report/manifest.json'),'utf8'));
  expect(m).toMatchObject({documentType:'arm-cell-report-sample',accepted:false,calibration:'not_calibrated',provenance:'assumed'});expect(m.sourceCommit).toMatch(/^[0-9a-f]{40}$/);
  expect(m.files).toEqual([{path:'layout.json',sha256:await shipped('layout.json')},{path:'report.json',sha256:CELL_REPORT_SHA256.arm64}]);expect(await shipped('report.json')).toBe(CELL_REPORT_SHA256.arm64);
  const report=JSON.parse(await readFile(join(root,'samples/arm-cell-report/report.json'),'utf8'));expect(report.stations.map((s:{verdict:string})=>s.verdict)).toEqual(['reachable','needs_measurement']); // the handoff under the plan policyexpect(report.accepted).toBe(false);
 });
});

describe('S-SCAN venue capture sample (plan 04 Task 16)',()=>{
 const ELEVEN=['design.json','capture-manifest.json','survey.json','marks.json','slice-preview.json','slice-preview.png','slice-final.json','slice-final.png','observed.json','report.json','readiness.json'];
 test('the manifest says generated, not calibrated, not accepted, and lists the eleven files with their sha256',async()=>{
  const m=JSON.parse(await readFile(join(root,'samples/venue-capture/manifest.json'),'utf8'));
  expect(m).toMatchObject({schemaVersion:1,documentType:'venue-capture-sample',accepted:false,calibration:'not_calibrated'});expect(m.generator).toMatch(/^mekoniq-venue-synth@1/);
  expect(m.files.map((f:{path:string})=>f.path)).toEqual(ELEVEN);
  const {createHash}=await import('node:crypto');
  for(const f of m.files as {path:string;sha256:string}[])expect([f.path,createHash('sha256').update(await bytes(`samples/venue-capture/${f.path}`)).digest('hex')]).toEqual([f.path,f.sha256]);
 });
 test('the Venue page serves its capture separately',async()=>{expect((await catalog()).map(e=>e.id)).not.toContain('venue-capture');});
});

test('WEB25 rebuilds the shipped bytes and the exact replay identifies its own record',async()=>{
 const {spawnSync}=await import('node:child_process'),{createHash}=await import('node:crypto');
 const r=spawnSync('pnpm',['exec','tsx','scripts/build-arm-teach-sample.mts','--check'],{cwd:join(__dirname,'../..'),encoding:'utf8',timeout:60000});
 expect(r.status,r.stderr+r.stdout).toBe(0);
 const dir=join(root,'samples/arm-teach-replay');
 const raw=await readFile(join(dir,'record/manifest.json')),record=JSON.parse(raw.toString());
 const replay=JSON.parse(await readFile(join(dir,'replay-result.json'),'utf8'));
 expect(replay).toMatchObject({of:{runId:record.identity.runId,manifestSha256:createHash('sha256').update(raw).digest('hex')},match:true,mode:'exact',ticks:record.coverage.lastTick,stateDigest:record.stateDigest});
 expect(record.chunks.reduce((sum:number,c:{bytes:number})=>sum+c.bytes,raw.length)).toBeLessThanOrEqual(256*1024);
});

// CI has no installed runtime, so the builder exports one. Commits after the pin must not change what it exports,
// and only docs/ may differ from the pinned bytes. Runs the Lab scripts of this checkout in a clean detached worktree of HEAD, as a CI clone does.
test('WEB25 builds at the pinned source commit: a later docs commit passes, a later scripts/ or packages/ commit fails',async()=>{
 const {execFileSync,spawnSync}=await import('node:child_process'),{mkdtempSync,rmSync,appendFileSync,cpSync}=await import('node:fs'),{tmpdir}=await import('node:os');
 const source=join(__dirname,'../../../..'),wt=mkdtempSync(join(tmpdir(),'web25-pin-'));
 const git=(...a:string[])=>execFileSync('git',['-c','user.name=web25','-c','user.email=web25@invalid',...a],{cwd:wt,encoding:'utf8'});
 const commit=(path:string)=>{appendFileSync(join(wt,path),'\n// web25 change after the pin\n');git('commit','-qam','after pin: '+path);};
 const check=()=>spawnSync('pnpm',['exec','tsx','scripts/build-arm-teach-sample.mts','--check'],{cwd:join(wt,'apps/lab'),encoding:'utf8',timeout:180000});
 let added=false;
 try{
  execFileSync('git',['worktree','add','--detach',wt,'HEAD'],{cwd:source,stdio:'ignore'});added=true;
  execFileSync('pnpm',['install','--frozen-lockfile','--offline'],{cwd:wt,stdio:'ignore'});
  cpSync(join(__dirname,'../../scripts'),join(wt,'apps/lab/scripts'),{recursive:true});
  commit(git('ls-files','docs').split('\n').find(p=>p.endsWith('.md'))!);
  const docs=check();expect(docs.status,docs.stderr+docs.stdout).toBe(0);
  commit('scripts/lab-armtask.mjs');
  const scripts=check();expect(scripts.status).not.toBe(0);expect(scripts.stderr).toMatch(/git diff --quiet/);
  git('reset','-q','--hard','HEAD~1');commit('packages/lab-runtime/src/cli.ts');
  const packages=check();expect(packages.status).not.toBe(0);expect(packages.stderr).toMatch(/git diff --quiet/);
 }finally{if(added)execFileSync('git',['worktree','remove','--force',wt],{cwd:source});rmSync(wt,{recursive:true,force:true});}
},600000);
