// SV-09, SVT11, Review Focus 3 and 4: the shipped safety trace sample is what HEAD builds now. The variants run on a throwaway repository
// that holds copies of the real inputs at HEAD (mkdtemp); the real repository and the real samples are only read.
import {afterAll,beforeAll,describe,expect,test} from 'vitest';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {SAMPLE_DIR,assertSampleCurrent,buildSafetyTraceSample} from '../../scripts/build-safety-trace-sample';
import {DESIGNS,LINKS,PIN_FILE,REGISTER} from '../../scripts/safety-trace-inputs';
import {checkPublicTrace} from '../../src/safety-trace/public-check';
import {CATALOGS} from '../../src/safety-trace/scenario';
import {verifySample,type SampleEntry} from '../../src/reports/samples';

const ROOT=`${__dirname}/../../../..`;
const A0='docs/implementation/evidence/arm-track/a0-candidate-02-9fba2c53-lab-9152866-2026-12-13';
const tmp=mkdtempSync(join(tmpdir(),'sv0-sample-'));
const g=(cwd:string,...a:string[])=>execFileSync('git',['-C',cwd,'-c','user.name=t','-c','user.email=t@example.invalid','-c','commit.gpgsign=false',...a]).toString().trim();
const put=(repo:string,rel:string,b:string|Buffer)=>{const p=join(repo,rel);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,b);};
const real=(rel:string)=>execFileSync('git',['-C',ROOT,'show',`HEAD:${rel}`]);
const RECORDS=execFileSync('git',['-C',ROOT,'ls-tree','-r','--name-only','HEAD','--','docs/implementation/evidence/']).toString().split('\n')
 .filter(p=>/\/(?:index\.json|records\/(?:stop-v1|fault-v1)-campaign\.json|records\/stop-v1-summary\.json)$/.test(p));
/** A repository with the real inputs at HEAD and a sample built and committed in it, like the real one. */
let n=0;
async function fakeRepo(){
 const repo=join(tmp,`r${n++}`);mkdirSync(repo);g(repo,'init','-q','-b','main');
 for(const p of [REGISTER,...DESIGNS,CATALOGS['stop-v1'].path,CATALOGS['fault-v1'].path,LINKS,PIN_FILE,...RECORDS])put(repo,p,real(p));
 g(repo,'add','-A');g(repo,'commit','-q','-m','inputs');
 const b=buildSafetyTraceSample(repo);put(repo,`${SAMPLE_DIR}/safety-trace.json`,Buffer.from(b.trace));put(repo,`${SAMPLE_DIR}/manifest.json`,Buffer.from(b.manifest));
 g(repo,'add','-A');g(repo,'commit','-q','-m','sample');
 await assertSampleCurrent(repo);
 return repo;
}
const commit=(repo:string,rel:string,b:string|Buffer)=>{put(repo,rel,b);g(repo,'add','-A');g(repo,'commit','-q','-m',`change ${rel}`);};
afterAll(()=>rmSync(tmp,{recursive:true,force:true}));

describe('SV-09 the shipped sample is current',()=>{
 test('SV-09 step 1: a shallow clone fails first with HISTORY_UNAVAILABLE, before any comparison',async()=>{
  const repo=await fakeRepo(),c=join(tmp,'shallow');execFileSync('git',['clone','-q','--depth','1',`file://${repo}`,c]);
  await expect(assertSampleCurrent(c)).rejects.toThrow(/^HISTORY_UNAVAILABLE/);
 });
 test('SV-09 steps 2 and 3: HEAD builds safety-trace.json byte for byte and the manifest names its sha256 (builtFrom is not compared)',async()=>{
  await expect(assertSampleCurrent(ROOT)).resolves.toBeUndefined();
 });
 test('SVT13 the two shipped files pass the public check',()=>{
  const t=JSON.parse(readFileSync(join(ROOT,SAMPLE_DIR,'safety-trace.json'),'utf8')),m=JSON.parse(readFileSync(join(ROOT,SAMPLE_DIR,'manifest.json'),'utf8'));
  expect(checkPublicTrace(t,m)).toEqual([]);
  expect(Object.keys(m).sort()).toEqual(['accepted','builtFrom','calibration','documentType','files','schemaVersion']);
  expect([m.accepted,m.calibration,m.documentType,m.files.map((f:{path:string})=>f.path)]).toEqual([false,'not_calibrated','safety-trace-sample',['safety-trace.json']]);
 });
});
describe('SVT11 a changed input makes the sample stale and names the input',()=>{
 let repo='';
 beforeAll(async()=>{repo=await fakeRepo();},120000);
 const stale=async(name:RegExp)=>{await expect(assertSampleCurrent(repo)).rejects.toThrow(name);};
 test('SVT11 one changed byte of the links file: links',async()=>{
  const before=g(repo,'rev-parse','HEAD');commit(repo,LINKS,real(LINKS).toString().replace('serve-safety-trace-v1','serve-safety-trace-v2'));
  await stale(/^SAFETY_TRACE_SAMPLE_STALE: links$/);g(repo,'reset','-q','--hard',before);await assertSampleCurrent(repo);
 });
 test('SVT11 a new valid record at the pin: records',async()=>{
  const before=g(repo,'rev-parse','HEAD');
  for(const p of RECORDS.filter(p=>p.startsWith(A0+'/')))put(repo,p.replace(A0,'docs/implementation/evidence/zz-copy/a0-copy'),real(p));
  g(repo,'add','-A');g(repo,'commit','-q','-m','copy');
  await stale(/^SAFETY_TRACE_SAMPLE_STALE: records$/);g(repo,'reset','-q','--hard',before);await assertSampleCurrent(repo);
 });
 test('SVT11 another pin in the lock: pin',async()=>{
  const before=g(repo,'rev-parse','HEAD'),lock=JSON.parse(real(PIN_FILE).toString());
  commit(repo,PIN_FILE,JSON.stringify({...lock,sourceCommit:'4bd73121bafe8c0c22ec0af7546c9c38946df61a'},null,2)+'\n');
  await stale(/^SAFETY_TRACE_SAMPLE_STALE: pin\b/);g(repo,'reset','-q','--hard',before);await assertSampleCurrent(repo);
 });
 test('SVT11 a commit that changes only docs/ outside the evidence keeps the sample current',async()=>{
  commit(repo,'docs/notes/readme.md','a note\n');await expect(assertSampleCurrent(repo)).resolves.toBeUndefined();
 });
 test('Review Focus 3: a lock whose sourceCommit is not a SHA is PIN_UNREADABLE',()=>{
  const r2=join(tmp,'badpin');execFileSync('git',['clone','-q',`file://${repo}`,r2]);
  commit(r2,PIN_FILE,JSON.stringify({sourceCommit:'xyz'})+'\n');expect(()=>buildSafetyTraceSample(r2)).toThrow('PIN_UNREADABLE');
 });
 test('Review Focus 4: an uncommitted register change is INPUTS_DIRTY for the builder; check mode still reads HEAD and passes',async()=>{
  const r3=join(tmp,'dirty');execFileSync('git',['clone','-q',`file://${repo}`,r3]);put(r3,REGISTER,real(REGISTER).toString()+' ');
  expect(()=>buildSafetyTraceSample(r3)).toThrow(`INPUTS_DIRTY:${REGISTER}`);
  expect(()=>buildSafetyTraceSample(r3,{check:true})).not.toThrow();await expect(assertSampleCurrent(r3)).resolves.toBeUndefined();
 });
});
describe('SVT11 the shipped bytes are read back',()=>{
 test('SVT11 one changed byte of the shipped table names safety-trace.json',async()=>{
  const entry=(JSON.parse(readFileSync(join(ROOT,'apps/lab/public/samples/catalog.json'),'utf8')) as SampleEntry[]).find(e=>e.id==='safety-trace')!;
  const bytes=async(p:string)=>{const b=new Uint8Array(readFileSync(join(ROOT,'apps/lab/public',p)));if(p.endsWith('safety-trace.json')){b[5]=b[5]!^1;}return b;};
  expect(await verifySample(entry,bytes)).toEqual({ok:false,mismatched:['safety-trace.json']});
 });
});
