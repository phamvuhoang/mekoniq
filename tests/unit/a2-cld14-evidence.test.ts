/* eslint-disable @typescript-eslint/no-explicit-any -- synthetic evidence is untyped JSON */
// G-CLOUD7 / CLD14 intake (E3 order of 2026-12-18): the verdict is recomputed from the native artifact, never taken from a flag. Evidence here is synthetic, built on the real committed
// records and tolerance of this tree (read from Git at HEAD), plus one block that reads the real run 50185726951 when it is present on this machine (else not_run).
import {afterEach,describe,expect,test} from 'vitest';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,statSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
// @ts-expect-error plain ESM script
import {readCld14Evidence,cld14Decision,checkCld14Record,bindCld14ForRecord,CLD14_LOCK} from '../../scripts/a2-cld14-evidence.mjs';
// @ts-expect-error plain ESM script
import {qualifyA2Structure,SUITES_A2} from '../../scripts/sim-extension-a2.mjs';

const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const gitMemo=new Map<string,Buffer>();
const git=(...a:string[])=>{const k=a.join('\0');if(!gitMemo.has(k))gitMemo.set(k,execFileSync('git',a,{encoding:'buffer',maxBuffer:1<<28}));return gitMemo.get(k)!;};
const HEAD=git('rev-parse','HEAD').toString().trim();
const SRC=HEAD; // any commit that holds the fixtures works as the "source" of synthetic evidence
const dirs:string[]=[];afterEach(()=>{for(const d of dirs.splice(0))rmSync(d,{recursive:true,force:true});});
const tmp=()=>{const d=mkdtempSync(join(tmpdir(),'cld14-ev-'));dirs.push(d);return d;};
const REC='tests/fixtures/a2-cld14/records';
const manifestOf=(n:string)=>JSON.parse(git('show',`${SRC}:${REC}/${n}/manifest.json`).toString());
const manifestSha=(n:string)=>sha(git('show',`${SRC}:${REC}/${n}/manifest.json`));
const recordFiles=()=>git('ls-tree','-r','--name-only',SRC,'--',REC).toString().trim().split('\n').sort();
const NAMES=['a','b','c'] as const;
const sums=(root:string)=>{
 const out:string[]=[];const walk=(d:string,b:string)=>{for(const n of readdirSync(join(d,b)).sort()){const rel=b?b+'/'+n:n;if(rel==='SHA256SUMS')continue;if(statSync(join(d,rel)).isDirectory())walk(d,rel);else out.push(sha(readFileSync(join(d,rel)))+'  ./'+rel);}};
 walk(root,'');writeFileSync(join(root,'SHA256SUMS'),out.join('\n')+'\n');
};
type Opt={source?:string;replayExit?:Record<string,string>;rows?:(name:string,rows:any[])=>any[];result?:(name:string,r:any)=>any;host?:Record<string,string>;image?:any;handoff?:any|null;noSums?:boolean};
function build(o:Opt={}){
 const dir=tmp(),source=o.source??SRC;mkdirSync(join(dir,'replay'),{recursive:true});
 const host={source,commits_after_source:'0',dry_run:'0',runner:'GitHub Actions 1',runner_arch:'X64',runner_image:'ubuntu24 1',event:'push',ref:'refs/heads/arm/a2-cld14-native',run:'https://github.com/o/r/actions/runs/777/attempts/1',run_attempt:'1',...o.host};
 writeFileSync(join(dir,'host.txt'),Object.entries(host).map(([k,v])=>`${k}=${v}`).join('\n')+'\nLinux vm 7.0 #1 SMP x86_64 x86_64 x86_64 GNU/Linux\ndocker_endpoint=unix:///var/run/docker.sock\ndaemon=linux/amd64\nv24.22.2\n10.32.1\n');
 writeFileSync(join(dir,'run.txt'),`sha=${source}\nrunner=${host.runner}\narch=${host.runner_arch}\nos=Linux\nimage=${host.runner_image}\nurl=${host.run}\nLinux vm\n`);
 const image={Id:'sha256:'+'ab'.repeat(32),Os:'linux',Architecture:'amd64',revision:source,...o.image};
 writeFileSync(join(dir,'image.json'),JSON.stringify(image,null,2)+'\n');
 for(const n of ['install','build','guest-identity','qualification'])writeFileSync(join(dir,n+'-exit.txt'),'0\n');
 writeFileSync(join(dir,'guest-identity.log'),'{"platform":"linux-x64","node":"v24.22.2","python":"x86_64 3.11.2 3.17.0"}\n');
 writeFileSync(join(dir,'job.log'),'job\n');
 writeFileSync(join(dir,'tolerance.json'),git('show',`${SRC}:tests/fixtures/a2-cld14/tolerance.json`));
 const inv=recordFiles().map(f=>sha(git('show',`${SRC}:${f}`))+'  '+f);writeFileSync(join(dir,'records.sha256'),inv.join('\n')+'\n');
 for(const n of NAMES){
  const m=manifestOf(n),N=m.coverage.lastTick;
  let rows=Array.from({length:N},(_,i)=>({tick:i+1,qRad:Array(6).fill(1e-7),dqTickMeanRadS:Array(6).fill(1e-5),dqRadS:Array(6).fill(2e-5),gripperM:1e-7,propM:1e-5,dqBasis:['engine','engine'],heldPropIdsEqual:true,collisionIdsEqual:true,propsEqual:true}));
  if(o.rows)rows=o.rows(n,rows);
  const mx=(k:string)=>rows.reduce((a:any,r:any)=>{for(const [j,v] of (r[k] as number[]).entries())if(v>a.value)a={value:v,tick:r.tick,index:j};return a;},{value:-1,tick:0,index:0});
  mkdirSync(join(dir,'replay','deviation-'+n),{recursive:true});mkdirSync(join(dir,'replay','replay-'+n),{recursive:true});
  writeFileSync(join(dir,'replay','deviation-'+n,'deviation.ndjson'),rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
  writeFileSync(join(dir,'replay','deviation-'+n,'summary.json'),JSON.stringify({schemaVersion:1,documentType:'a2-cld14-deviation',accepted:false,record:{runId:m.identity.runId,manifestSha256:manifestSha(n),platform:m.identity.platform,scenario:m.identity.scenario.id,seed:m.identity.seed,ticks:N},
   replayedOn:{platform:'linux-x64',engineVersion:'3.17.0',sourceCommit:source},compared:{dq:'tickMean',dqRadS:'observation'},ticksCompared:rows.length,runError:null,stateDigestEqual:false,firstDiscreteDifference:null},null,2)+'\n');
  let result:any={of:{runId:m.identity.runId,manifestSha256:manifestSha(n),platform:m.identity.platform},mode:'tolerance',tolerance:{qRad:3e-5,dqRadS:5e-4,gripperM:5e-6,propM:1e-3},dqCompared:'tickMean',dqInstantaneousMax:mx('dqRadS'),ticks:N,stateDigest:'f'.repeat(64),recordedStateDigest:m.stateDigest,match:true,firstDivergence:null};
  if(o.result)result=o.result(n,result);
  writeFileSync(join(dir,'replay','replay-'+n,'replay-result.json'),JSON.stringify(result,null,2)+'\n');
  writeFileSync(join(dir,'replay-'+n+'-exit.txt'),(o.replayExit?.[n]??'0')+'\n');writeFileSync(join(dir,'deviation-'+n+'-exit.txt'),'0\n');
  writeFileSync(join(dir,'replay-'+n+'.log'),'log\n');writeFileSync(join(dir,'deviation-'+n+'.log'),'log\n');
 }
 if(!o.noSums)sums(dir);
 const handoff=o.handoff===null?null:{schemaVersion:1,accepted:false,sourceCommit:source,imageId:image.Id,platform:'linux/amd64',archive:'image.tar',archiveSha256:'cd'.repeat(32),nativeImageSha256:sha(readFileSync(join(dir,'image.json'))),...o.handoff};
 return {dir,source,handoff:handoff&&Buffer.from(JSON.stringify(handoff,null,2)+'\n')};
}
const read=(e:ReturnType<typeof build>,opt:{source?:string}={})=>readCld14Evidence(e.dir,{source:opt.source??e.source,handoff:e.handoff});
/** edit one file of a built artifact and re-checksum, so that the failure under test is not the checksum one */
const edit=(e:ReturnType<typeof build>,file:string,fn:(s:string)=>string,resum=true)=>{writeFileSync(join(e.dir,file),fn(readFileSync(join(e.dir,file),'utf8')));if(resum)sums(e.dir);};
const codes=(r:{issues:string[]})=>r.issues.join(' | ');
const status=(r:any)=>cld14Decision(r.block).status;

describe('valid evidence',()=>{
 test('reads back clean, C is the verdict, P1 values are kept next to the instantaneous ones',async()=>{
  const r=await read(build());
  expect(r.issues).toEqual([]);
  expect(cld14Decision(r.block)).toMatchObject({status:'tested'});
  expect(r.block).toMatchObject({accepted:false,verdictRecord:'c',source:SRC,run:{id:'777',attempt:1,event:'push',ref:'refs/heads/arm/a2-cld14-native'},image:{platform:'linux/amd64'}});
  expect(r.block.deviation.c).toMatchObject({ticks:705,p1:'pass',oldMeasure:'pass'});
  expect(r.block.deviation.c.dqTickMean.value).toBeCloseTo(1e-5);expect(r.block.deviation.c.dqInstant.value).toBeCloseTo(2e-5);
  expect(r.block.provenance).toMatch(/not authenticated/);
 });
 test('the verdict is C: a diagnostic A or B over the threshold does not fail the gate, but is reported',async()=>{
  const e=build({rows:(n,rows)=>n==='b'?rows.map(r=>r.tick===173?{...r,dqTickMeanRadS:[0.001,0,0,0,0,0]}:r):rows});
  const r=await read(e);expect(r.issues).toEqual([]);expect(status(r)).toBe('tested');expect(r.block.deviation.b.p1).toBe('fail');expect(r.block.deviation.c.p1).toBe('pass');
 });
 test('instantaneous dq over the old threshold with P1 passing stays tested, the number is kept and the old measure is reported failed',async()=>{
  const e=build({rows:(n,rows)=>n==='c'?rows.map(r=>r.tick===173?{...r,dqRadS:[0,0,6.86e-4,0,0,0]}:r):rows});
  const r=await read(e);expect(r.issues).toEqual([]);expect(status(r)).toBe('tested');
  expect(r.block.deviation.c).toMatchObject({p1:'pass',oldMeasure:'fail'});expect(r.block.deviation.c.dqInstant).toMatchObject({value:6.86e-4,tick:173,joint:3});
 });
});

describe('qualification gate',()=>{
 const ids=(SUITES_A2 as {id:string}[]).map(s=>s.id);
 const suites=ids.map(id=>({id,exitCode:0,result:{summary:{passed:1,failed:0,skipped:0}}}));
 const q=(cld14?:unknown)=>qualifyA2Structure({suites,jointGate:'tested',...(cld14===undefined?{}:{cld14})});
 test('no evidence keeps CLD14 and G-CLOUD7 not_run, with the historical reason',()=>{
  const out=q();expect(out.gates['G-CLOUD7']).toMatchObject({status:'not_run',accepted:false});expect(out.cases.CLD14.reason).toMatch(/^deploy_order_pending:/);
 });
 test('valid evidence gives tested and still accepted:false',async()=>{
  const out=q((await read(build())).block);
  expect(out.gates['G-CLOUD7']).toMatchObject({status:'tested',accepted:false});expect(out.cases.CLD14.status).toBe('tested');expect(out.cases.CLD14.evidence.join(' ')).toMatch(/cld14:run:777\/1/);
  expect(out.notRun.map((x:{id:string})=>x.id)).not.toContain('CLD14');expect(out.gates['G-TCH1'].status).toBe('tested');
 });
 test('a bare flag or a block without facts is refused, never read as tested',()=>{
  expect(()=>q({status:'tested'})).toThrow(/CLD14_BLOCK_INVALID/);expect(()=>q('tested')).toThrow(/CLD14_BLOCK_INVALID/);expect(()=>q({decision:{status:'tested'},accepted:false})).toThrow(/CLD14_BLOCK_INVALID/);
 });
 test('a forged accepted:true block is refused',async()=>{
  const b=(await read(build())).block;expect(()=>q({...b,accepted:true})).toThrow(/CLD14_BLOCK_INVALID/);
 });
 test.each([['1','failed','CLD14_REPLAY_DIVERGED'],['2','not_run','CLD14_REPLAY_REFUSED']])('workflow success but replay C exit %s is %s',async(exit,state,code)=>{
  const r=await read(build({replayExit:{c:exit},result:(n,x)=>n==='c'&&exit==='1'?{...x,match:false,firstDivergence:{tick:173}}:x}));
  expect(r.issues).toEqual([]);expect(cld14Decision(r.block)).toMatchObject({status:state});expect(cld14Decision(r.block).reason).toContain(code);
  expect(q(r.block).gates['G-CLOUD7'].status).toBe(state==='failed'?'failed':'not_run');
 });
 test('replay A or B with exit 1 is a diagnostic only',async()=>{
  const r=await read(build({replayExit:{a:'1',b:'1'}}));expect(r.issues).toEqual([]);expect(status(r)).toBe('tested');expect(r.block.replays.a.exit).toBe(1);
 });
});

describe('replay C verdict conditions',()=>{
 test('exit 0 with match:false or a first divergence is failed, never tested',async()=>{
  for(const patch of [{match:false},{firstDivergence:{tick:9,quantity:'qRad'}}]){
   const r=await read(build({result:(n,x)=>n==='c'?{...x,...patch}:x}));expect(status(r)).toBe('failed');expect(cld14Decision(r.block).reason).toContain('CLD14_REPLAY_DIVERGED');
  }
 });
 test('mode, compared dq and the tolerance are part of the lock',async()=>{
  expect(codes(await read(build({result:(n,x)=>n==='c'?{...x,mode:'exact'}:x})))).toContain('CLD14_REPLAY_MODE');
  expect(codes(await read(build({result:(n,x)=>n==='c'?{...x,dqCompared:'instantaneous'}:x})))).toContain('CLD14_REPLAY_MODE');
  expect(codes(await read(build({result:(n,x)=>n==='c'?{...x,tolerance:{...x.tolerance,dqRadS:5e-3}}:x})))).toContain('CLD14_TOLERANCE_MISMATCH');
 });
 test('the committed tolerance file must be the locked one',async()=>{
  const e=build();edit(e,'tolerance.json',s=>s.replace('0.0005','0.005').replace('5e-4','5e-3'));expect(codes(await read(e))).toMatch(/CLD14_TOLERANCE_MISMATCH/);
  expect(CLD14_LOCK.tolerance).toEqual({qRad:3e-5,dqRadS:5e-4,gripperM:5e-6,propM:1e-3});
 });
 test('record C identity: seed, manifest hash and tick count are locked',async()=>{
  expect(CLD14_LOCK.records.c).toMatchObject({seed:11,ticks:705,manifestSha256:'fa3247ec0cac95412a20faa2d683020edbb73c4b293dab51cc6f32a0ea3fda43'});
  const seed=await read(build({result:(n,x)=>n==='c'?{...x,of:{...x.of,manifestSha256:'0'.repeat(64)}}:x}));expect(codes(seed)).toMatch(/CLD14_LOCK_MISMATCH|CLD14_RECORDS_MISMATCH/);
  const e=build();edit(e,'replay/deviation-c/summary.json',s=>s.replace(/"seed": 11/,'"seed": 12'));expect(codes(await read(e))).toMatch(/CLD14_LOCK_MISMATCH:seed/);
  const e2=build();edit(e2,'replay/deviation-c/summary.json',s=>s.replace(/"ticksCompared": 705/,'"ticksCompared": 704'));expect(codes(await read(e2))).toMatch(/CLD14_TRACE_TICKS|CLD14_EVIDENCE_SUMMARY_MISMATCH/);
 });
 test('the records replayed are the ones committed at the source commit',async()=>{
  const e=build();edit(e,'records.sha256',s=>s.replace(/^[0-9a-f]{8}/m,'deadbeef'));expect(codes(await read(e))).toMatch(/CLD14_RECORDS_MISMATCH/);
  const e2=build();edit(e2,'records.sha256',s=>s.split('\n').slice(1).join('\n'));expect(codes(await read(e2))).toMatch(/CLD14_RECORDS_MISMATCH/);
 });
});

describe('trace',()=>{
 test.each([['a missing tick',(r:any[])=>r.filter(x=>x.tick!==300)],['a duplicate tick',(r:any[])=>[...r.slice(0,100),r[99],...r.slice(100)]],['an unordered trace',(r:any[])=>[r[1],r[0],...r.slice(2)]]])('%s is refused',async(_,f)=>{
  expect(codes(await read(build({rows:(n,rows)=>n==='c'?f(rows):rows})))).toContain('CLD14_TRACE_TICKS:c');
 });
 test('a non-finite or short vector is refused',async()=>{
  expect(codes(await read(build({rows:(n,rows)=>n==='c'?rows.map(r=>r.tick===5?{...r,qRad:[1,2]}:r):rows})))).toContain('CLD14_TRACE_ROW:c');
 });
 test('a discrete difference on any tick of C fails the verdict (held, collision, props)',async()=>{
  for(const key of ['heldPropIdsEqual','collisionIdsEqual','propsEqual']){
   const r=await read(build({rows:(n,rows)=>n==='c'?rows.map(x=>x.tick===40?{...x,[key]:false}:x):rows}));expect(status(r)).toBe('failed');expect(cld14Decision(r.block).reason).toContain('CLD14_DISCRETE_DIFFERENCE');
  }
  const r2=await read(build({rows:(n,rows)=>n==='c'?rows.map(x=>x.tick===40?{...x,propM:null}:x):rows}));expect(status(r2)).toBe('failed');
 });
 test.each([['qRad','qRad',[4e-5,0,0,0,0,0]],['dqTickMeanRadS','dqTickMeanRadS',[0,0,0,6e-4,0,0]]])('a %s over the P1 threshold fails with the exact code',async(key,code,v)=>{
  const r=await read(build({rows:(n,rows)=>n==='c'?rows.map(x=>x.tick===100?{...x,[key]:v}:x):rows}));expect(status(r)).toBe('failed');expect(cld14Decision(r.block).reason).toContain('CLD14_P1_EXCEEDED:'+code);
 });
 test.each([['gripperM','gripperM',6e-6],['propM','propM',2e-3]])('a scalar %s over the threshold fails',async(key,code,v)=>{
  const r=await read(build({rows:(n,rows)=>n==='c'?rows.map(x=>x.tick===100?{...x,[key]:v}:x):rows}));expect(cld14Decision(r.block).reason).toContain('CLD14_P1_EXCEEDED:'+code);
 });
 test('a summary that disagrees with the trace is refused (the trace is the authority)',async()=>{
  const e=build();edit(e,'replay/replay-c/replay-result.json',s=>s.replace(/"value": [0-9.e-]+,/,'"value": 0.5,'));expect(codes(await read(e))).toContain('CLD14_EVIDENCE_SUMMARY_MISMATCH');
 });
});

describe('identity of the run and the image',()=>{
 test('evidence of another source is refused, even when it is internally valid (old tuple)',async()=>{
  const old='0123456789abcdef0123456789abcdef01234567';
  expect(codes(await read(build(),{source:old}))).toContain('CLD14_SOURCE_MISMATCH');
  expect(codes(await read(build({host:{source:old}})))).toContain('CLD14_SOURCE_MISMATCH');
 });
 test.each([
  ['an image of another revision',{image:{revision:'1'.repeat(40)}},'CLD14_IMAGE_IDENTITY'],
  ['an arm64 image',{image:{Architecture:'arm64'}},'CLD14_IMAGE_IDENTITY'],
  ['a non-linux image',{image:{Os:'darwin'}},'CLD14_IMAGE_IDENTITY'],
  ['a malformed image id',{image:{Id:'sha256:zz'}},'CLD14_IMAGE_IDENTITY'],
  ['a handoff of another image',{handoff:{imageId:'sha256:'+'ee'.repeat(32)}},'CLD14_IMAGE_HANDOFF:imageId'],
  ['a handoff of another source',{handoff:{sourceCommit:'2'.repeat(40)}},'CLD14_IMAGE_HANDOFF:sourceCommit'],
  ['a handoff whose native image hash is wrong',{handoff:{nativeImageSha256:'f'.repeat(64)}},'CLD14_IMAGE_HANDOFF:nativeImageSha256'],
  ['a handoff with accepted:true',{handoff:{accepted:true}},'CLD14_IMAGE_HANDOFF:accepted'],
  ['an event that is not a push',{host:{event:'workflow_dispatch'}},'CLD14_RUN_IDENTITY:event'],
  ['another ref',{host:{ref:'refs/heads/main'}},'CLD14_RUN_IDENTITY:ref'],
  ['a run url that does not name run and attempt',{host:{run:'local'}},'CLD14_RUN_IDENTITY:run'],
  ['an attempt that differs from the url',{host:{run_attempt:'2'}},'CLD14_RUN_IDENTITY:attempt'],
  ['commits after the source',{host:{commits_after_source:'2'}},'CLD14_RUN_IDENTITY:commits_after_source'],
 ] as [string,Opt,string][])('%s is refused',async(_,opt,code)=>{expect(codes(await read(build(opt)))).toContain(code);});
 test.each([
  ['a dry run',{host:{dry_run:'1'}},'CLD14_ENVIRONMENT_INVALID:dry_run'],
  ['a non-x64 runner',{host:{runner_arch:'ARM64'}},'CLD14_ENVIRONMENT_INVALID:runner_arch'],
 ] as [string,Opt,string][])('%s is never tested and carries its reason',async(_,opt,code)=>{
  const r=await read(build(opt));expect(r.issues).toEqual([]);expect(cld14Decision(r.block)).toMatchObject({status:'not_run'});expect(cld14Decision(r.block).reason).toContain(code);
 });
 test('a failed qualification step makes the environment invalid',async()=>{
  const e=build();edit(e,'qualification-exit.txt',()=>'1\n');const r=await read(e);expect(cld14Decision(r.block).reason).toContain('CLD14_ENVIRONMENT_INVALID:qualification_exit');expect(status(r)).toBe('not_run');
 });
 test('a guest that is not linux-x64 is refused',async()=>{
  const e=build();edit(e,'guest-identity.log',s=>s.replace('linux-x64','linux-arm64'));expect(codes(await read(e))+' '+cld14Decision((await read(e)).block).reason).toMatch(/CLD14_ENVIRONMENT_INVALID:guest|CLD14_RUN_IDENTITY:guest/);
 });
});

describe('integrity of the artifact',()=>{
 test('a file changed after the producer wrote it is detected by the checksum list',async()=>{
  const e=build();edit(e,'replay/deviation-c/deviation.ndjson',s=>s.replace('"gripperM":1e-7','"gripperM":2e-7'),false);expect(codes(await read(e))).toContain('CLD14_EVIDENCE_CHECKSUM:replay/deviation-c/deviation.ndjson');
 });
 test('a file added after the producer wrote it is detected',async()=>{
  const e=build();writeFileSync(join(e.dir,'extra.txt'),'x');expect(codes(await read(e))).toContain('CLD14_EVIDENCE_UNLISTED:extra.txt');
 });
 test('a missing checksum list is refused',async()=>{
  const e=build({noSums:true});expect(codes(await read(e))).toContain('CLD14_EVIDENCE_MISSING:SHA256SUMS');
 });
 test.each(['host.txt','run.txt','image.json','records.sha256','tolerance.json','replay-c-exit.txt','qualification-exit.txt','replay/replay-c/replay-result.json','replay/deviation-c/deviation.ndjson','replay/deviation-c/summary.json','replay/replay-a/replay-result.json','replay/deviation-b/deviation.ndjson'])('a missing %s is refused',async(file)=>{
  const e=build();rmSync(join(e.dir,file));sums(e.dir);expect(codes(await read(e))).toContain('CLD14_EVIDENCE_MISSING:'+file);
 });
 test('corrupt JSON and corrupt ndjson are refused with a code, not a crash',async()=>{
  const e=build();edit(e,'replay/replay-c/replay-result.json',()=>'{not json');expect(codes(await read(e))).toContain('CLD14_EVIDENCE_UNREADABLE:replay/replay-c/replay-result.json');
  const e2=build();edit(e2,'replay/deviation-c/deviation.ndjson',s=>s+'garbage\n');expect(codes(await read(e2))).toMatch(/CLD14_EVIDENCE_UNREADABLE:replay\/deviation-c\/deviation.ndjson/);
  const e3=build();edit(e3,'replay-c-exit.txt',()=>'banana\n');expect(codes(await read(e3))).toContain('CLD14_EVIDENCE_UNREADABLE:replay-c-exit.txt');
 });
 test('a symlink inside the evidence is refused and nothing outside is read',async()=>{
  const e=build(),outside=join(tmp(),'x.txt');writeFileSync(outside,'x');rmSync(join(e.dir,'job.log'));symlinkSync(outside,join(e.dir,'job.log'));
  expect(codes(await read(e))).toMatch(/EVIDENCE_SYMLINK/);
 });
 test('a missing directory is refused with a code',async()=>{
  expect(codes(await readCld14Evidence(join(tmp(),'absent'),{source:SRC}))).toMatch(/CLD14_EVIDENCE_(MISSING|UNREADABLE)/);
 });
});

describe('track record binding',()=>{
 const mk=async(opt:Opt={})=>{
  const e=build(opt),out=tmp();mkdirSync(join(out,'inputs'),{recursive:true});
  const handoffDir=tmp();if(e.handoff)writeFileSync(join(handoffDir,'handoff.json'),e.handoff);
  const bound=await bindCld14ForRecord(out,{native:e.dir,image:e.handoff?handoffDir:undefined},e.source);
  return {e,out,bound};
 };
 test('the writer copies the evidence into the record and returns the block the reader recomputes',async()=>{
  const {out,bound}=await mk();expect(bound.issues).toEqual([]);expect(existsSync(join(out,'inputs/cld14/native/host.txt'))).toBe(true);expect(existsSync(join(out,'inputs/cld14/image/handoff.json'))).toBe(true);
  const back=await checkCld14Record(out,{cld14:bound.block},SRC);expect(back.issues).toEqual([]);expect(cld14Decision(back.block).status).toBe('tested');
 });
 test('no inputs and no block: nothing to read, the historical record reads as before',async()=>{
  expect(await checkCld14Record(tmp(),{},SRC)).toEqual({issues:[],block:undefined});
 });
 test('a block without its evidence, or evidence without a block, is refused',async()=>{
  const {out,bound}=await mk();
  expect((await checkCld14Record(tmp(),{cld14:bound.block},SRC)).issues).toContain('A2_CLD14_EVIDENCE_MISSING');
  expect((await checkCld14Record(out,{},SRC)).issues).toContain('A2_CLD14_UNDECLARED');
 });
 test('a forged block (status or measures edited after recording) no longer equals the recomputed one',async()=>{
  const {out,bound}=await mk({rows:(n,rows)=>n==='c'?rows.map(r=>r.tick===9?{...r,dqTickMeanRadS:[9e-4,0,0,0,0,0]}:r):rows});
  expect(cld14Decision(bound.block).status).toBe('failed');
  const forged=JSON.parse(JSON.stringify(bound.block));forged.deviation.c.dqTickMean.value=1e-5;forged.deviation.c.p1='pass';
  expect((await checkCld14Record(out,{cld14:forged},SRC)).issues).toContain('A2_CLD14_BLOCK_MISMATCH');
 });
 test('evidence edited inside the record after recording is detected',async()=>{
  const {out,bound}=await mk();const f=join(out,'inputs/cld14/native/replay/deviation-c/deviation.ndjson');writeFileSync(f,readFileSync(f,'utf8').replace('"gripperM":1e-7','"gripperM":3e-7'));
  expect(codes(await checkCld14Record(out,{cld14:bound.block},SRC))).toContain('CLD14_EVIDENCE_CHECKSUM');
 });
 test('evidence of the old tuple is refused when the record belongs to another source',async()=>{
  const {out,bound}=await mk();expect(codes(await checkCld14Record(out,{cld14:bound.block},'0123456789abcdef0123456789abcdef01234567'))).toContain('CLD14_SOURCE_MISMATCH');
 });
 test('the writer refuses invalid evidence before anything is recorded and names the codes',async()=>{
  const e=build({host:{event:'pull_request'}}),out=tmp();mkdirSync(join(out,'inputs'),{recursive:true});
  const r=await bindCld14ForRecord(out,{native:e.dir},e.source);expect(r.issues).toContain('CLD14_RUN_IDENTITY:event');
 });
});

const REAL=resolve('../../evidence-archive/e3-cld14-native-20261217T234157Z/artifacts/dl/a2-cld14-native-567d0b6af806dc5950d5edc4ba8f7c94624e2838-50185726951-1');
const REAL_IMAGE=resolve(REAL,'../a2-cld14-image-567d0b6af806dc5950d5edc4ba8f7c94624e2838-50185726951-1/handoff.json');
const NEW='567d0b6af806dc5950d5edc4ba8f7c94624e2838';
describe.skipIf(!existsSync(REAL))('real artifact of run 50185726951 (not_run when the archive is absent)',()=>{
 test('reads back for its own source, as tested by P1, with the historical instantaneous failure kept',async()=>{
  const dir=tmp();cpSync(REAL,dir,{recursive:true});
  const r=await readCld14Evidence(dir,{source:NEW,handoff:existsSync(REAL_IMAGE)?readFileSync(REAL_IMAGE):undefined});
  expect(r.issues).toEqual([]);expect(cld14Decision(r.block).status).toBe('tested');
  expect(r.block.run).toMatchObject({id:'50185726951',attempt:1});expect(r.block.image.id).toBe('sha256:68e0ca2e5e1a1457c283a725e9ca82d6741251825919be2d015a7c6089cb8d46');
  expect(r.block.deviation.c).toMatchObject({p1:'pass',oldMeasure:'fail',ticks:705});expect(r.block.deviation.b).toMatchObject({p1:'pass',oldMeasure:'fail'});expect(r.block.deviation.a).toMatchObject({p1:'pass',oldMeasure:'pass'});
  expect(r.block.deviation.c.dqTickMean.value).toBeCloseTo(1.22e-4,6);expect(r.block.deviation.c.dqInstant.value).toBeCloseTo(6.863e-4,6);
 });
 test('is refused for any other source: the evidence of run 50185726951 is never evidence of a newer commit',async()=>{
  const dir=tmp();cpSync(REAL,dir,{recursive:true});
  expect(codes(await readCld14Evidence(dir,{source:HEAD}))).toContain('CLD14_SOURCE_MISMATCH');
 });
});
