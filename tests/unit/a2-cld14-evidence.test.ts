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
 const host={source,commits_after_source:'0',dry_run:'0',runner:'GitHub Actions 1',runner_arch:'X64',runner_image:'ubuntu24 1',event:'push',ref:'refs/heads/arm/a2-cld14-native',run:'https://github.com/phamvuhoang/mekoniq/actions/runs/777/attempts/1',run_attempt:'1',...o.host};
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
  writeFileSync(join(dir,'replay','deviation-'+n,'summary.json'),JSON.stringify({schemaVersion:1,documentType:'a2-cld14-deviation',accepted:false,record:{runId:m.identity.runId,manifestSha256:manifestSha(n),platform:m.identity.platform,scenario:m.identity.scenario.id,seed:m.identity.seed,engineVersion:m.identity.plant.engineVersion,ticks:N},
   replayedOn:{platform:'linux-x64',engineVersion:'3.17.0',sourceCommit:source},measuringBound:1e9,compared:{dq:'tickMean',dqRadS:'observation'},ticksCompared:rows.length,runError:null,stateDigestEqual:false,firstDiscreteDifference:(()=>{const r=rows.find((x:any)=>!(x.heldPropIdsEqual&&x.collisionIdsEqual&&x.propsEqual&&x.dqBasis[0]===x.dqBasis[1]));return r?{tick:r.tick}:null;})()},null,2)+'\n');
  let result:any={of:{runId:m.identity.runId,manifestSha256:manifestSha(n),platform:m.identity.platform},mode:'tolerance',tolerance:{qRad:3e-5,dqRadS:5e-4,gripperM:5e-6,propM:1e-3},dqCompared:'tickMean',dqInstantaneousMax:mx('dqRadS'),ticks:N,stateDigest:'f'.repeat(64),recordedStateDigest:m.stateDigest,match:true,firstDivergence:null};
  if(o.result)result=o.result(n,result);
  if(o.replayExit?.[n]!=='2')writeFileSync(join(dir,'replay','replay-'+n,'replay-result.json'),JSON.stringify(result,null,2)+'\n');else rmSync(join(dir,'replay','replay-'+n),{recursive:true});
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
/** what the CLI writes when it diverges at `tick`: exit 1, match:false, ticks = tick, a full firstDivergence */
const diverged=(x:any,tick=173)=>({...x,match:false,ticks:tick,firstDivergence:{tick,quantity:'dqTickMean',index:2,recorded:0.1,replayed:0.2}});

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
  const r=await read(build({replayExit:{c:exit},result:(n,x)=>n==='c'&&exit==='1'?diverged(x):x}));
  expect(r.issues).toEqual([]);expect(cld14Decision(r.block)).toMatchObject({status:state});expect(cld14Decision(r.block).reason).toContain(code);
  expect(q(r.block).gates['G-CLOUD7'].status).toBe(state==='failed'?'failed':'not_run');
 });
 test('replay A or B with exit 1 is a diagnostic only',async()=>{
  const r=await read(build({replayExit:{a:'1',b:'1'},result:(n,x)=>n==='c'?x:diverged(x)}));expect(r.issues).toEqual([]);expect(status(r)).toBe('tested');expect(r.block.replays.a.exit).toBe(1);
 });
});

describe('replay C verdict conditions',()=>{
 test('a result that contradicts its exit code is refused, never tested and never silently failed',async()=>{
  for(const patch of [{match:false},{firstDivergence:{tick:9,quantity:'q',index:0,recorded:1,replayed:2}}]){
   const r=await read(build({result:(n,x)=>n==='c'?{...x,...patch}:x}));expect(codes(r)).toContain('CLD14_REPLAY_CONTRADICTION:c');expect(r.block).toBeUndefined();
  }
  expect(codes(await read(build({replayExit:{c:'1'}})))).toContain('CLD14_REPLAY_CONTRADICTION:c'); // exit 1 with match:true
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
   const r=await read(build({rows:(n,rows)=>n==='c'?rows.map(x=>x.tick===40?{...x,[key]:false,...key==='propsEqual'?{propM:null}:{}}:x):rows}));expect(status(r)).toBe('failed');expect(cld14Decision(r.block).reason).toContain('CLD14_DISCRETE_DIFFERENCE');
  }
  // propM is null exactly when the prop sets differ (deviation.mjs): either half alone is not a row the tool can write
  expect(codes(await read(build({rows:(n,rows)=>n==='c'?rows.map(x=>x.tick===40?{...x,propM:null}:x):rows})))).toContain('CLD14_TRACE_ROW:c');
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
  const e=build();edit(e,'guest-identity.log',s=>s.replace('linux-x64','linux-arm64'));const r=await read(e);expect(codes(r)).toContain('CLD14_RUN_IDENTITY:guest');expect(r.block).toBeUndefined();
  const ok=(await read(build())).block;ok.environment.guest='linux-arm64';expect(cld14Decision(ok)).toMatchObject({status:'not_run',reason:expect.stringContaining('CLD14_ENVIRONMENT_INVALID:guest')}); // a block built by hand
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


// ---- hardening (E3 review of 2026-12-18): every file the reader touches is typed before a field is read; the measure domain is the producer's; identities are locked ----
const ej=(e:ReturnType<typeof build>,file:string,fn:(x:any)=>any)=>edit(e,file,s=>JSON.stringify(fn(JSON.parse(s)),null,2)+'\n');
const rowsOf=(e:ReturnType<typeof build>,n:string,fn:(r:any,i:number)=>any)=>edit(e,`replay/deviation-${n}/deviation.ndjson`,s=>s.trim().split('\n').map((l,i)=>JSON.stringify(fn(JSON.parse(l),i))).join('\n')+'\n');
const without=(o:any,k:string)=>Object.fromEntries(Object.entries(o).filter(([key])=>key!==k));
const SUMMARY='replay/deviation-c/summary.json',RESULT='replay/replay-c/replay-result.json';
const refused=async(e:ReturnType<typeof build>,code:string|RegExp,opt:{source?:string}={})=>{const r=await read(e,opt);expect(codes(r)).toMatch(code);expect(r.block).toBeUndefined();return r;};
const esc=(s:string)=>new RegExp(s.replace(/[.*+?^${}()|[\]\\/]/g,'\\$&'));

describe('hardening C1: JSON types and required fields',()=>{
 const values=['null','true','false','[]','5','"text"'];
 test.each([['image.json'],['guest-identity.log'],[RESULT],[SUMMARY],['replay/replay-a/replay-result.json'],['replay/deviation-b/summary.json']])('%s that is not a JSON object is refused with a shape code, never a TypeError',async(file)=>{
  for(const v of values){const e=build();edit(e,file,()=>v+'\n');await refused(e,esc('CLD14_EVIDENCE_SHAPE:'+file));}
 });
 test('a handoff that is provided but is not an object is refused; not provided stays optional',async()=>{
  for(const v of values){const e=build();expect(codes(await readCld14Evidence(e.dir,{source:e.source,handoff:Buffer.from(v+'\n')}))).toContain('CLD14_IMAGE_HANDOFF:shape');}
  const e=build({handoff:null});expect((await readCld14Evidence(e.dir,{source:e.source})).issues).toEqual([]);
  expect(codes(await readCld14Evidence(e.dir,{source:e.source,handoff:null as any}))).toContain('CLD14_IMAGE_HANDOFF');
  expect(codes(await readCld14Evidence(e.dir,{source:e.source,handoff:Buffer.from('{broken')}))).toContain('CLD14_IMAGE_HANDOFF:unreadable');
 });
 test.each([['Id'],['Os'],['Architecture'],['revision']])('image.json without %s is refused',async(key)=>{const e=build();ej(e,'image.json',({[key]:_,...x})=>x);await refused(e,/CLD14_IMAGE_IDENTITY|CLD14_EVIDENCE_SHAPE:image.json/);});
 test('image.json, handoff and the guest identity have exactly the fields their producers write',async()=>{
  const e=build();ej(e,'image.json',x=>({...x,Extra:1}));await refused(e,'CLD14_EVIDENCE_SHAPE:image.json');
  const h=build({handoff:{extra:1}});expect(codes(await read(h))).toContain('CLD14_IMAGE_HANDOFF:shape');
  const g=build();ej(g,'guest-identity.log',x=>({...x,node:5}));await refused(g,'CLD14_EVIDENCE_SHAPE:guest-identity.log');
  const g2=build();ej(g2,'guest-identity.log',x=>without(x,'platform'));await refused(g2,'CLD14_EVIDENCE_SHAPE:guest-identity.log');
 });
 test.each(['of','mode','tolerance','dqCompared','dqInstantaneousMax','ticks','stateDigest','recordedStateDigest','match','firstDivergence'])('replay-result C without %s is refused',async(key)=>{
  const e=build();ej(e,RESULT,({[key]:_,...x})=>x);await refused(e,'CLD14_EVIDENCE_SHAPE:'+RESULT);
 });
 test.each([['of',5],['of',{runId:1,manifestSha256:'x',platform:'p'}],['tolerance','x'],['tolerance',{qRad:'a',dqRadS:1,gripperM:1,propM:1}],['dqInstantaneousMax',{value:'1',tick:1,index:0}],['dqInstantaneousMax',{value:-1,tick:1,index:0}],['dqInstantaneousMax',{value:1,tick:0,index:0}],['dqInstantaneousMax',{value:1,tick:1,index:6}],['ticks','705'],['ticks',705.5],['stateDigest','zz'],['recordedStateDigest',5],['match',null]])('replay-result C with %s = %j is refused (nested type)',async(key,value)=>{
  const e=build();ej(e,RESULT,x=>({...x,[key]:value}));await refused(e,/CLD14_EVIDENCE_SHAPE:|CLD14_TOLERANCE_MISMATCH|CLD14_LOCK_MISMATCH/);
 });
 test.each(['schemaVersion','documentType','accepted','record','replayedOn','measuringBound','compared','ticksCompared','runError','firstDiscreteDifference'])('summary C without %s is refused',async(key)=>{
  const e=build();ej(e,SUMMARY,({[key]:_,...x})=>x);await refused(e,'CLD14_EVIDENCE_SHAPE:'+SUMMARY);
 });
 test.each([['record',[]],['record',{runId:5}],['replayedOn','x'],['compared',null],['ticksCompared','705'],['runError',false],['measuringBound',5],['firstDiscreteDifference',5]])('summary C with %s = %j is refused',async(key,value)=>{
  const e=build();ej(e,SUMMARY,x=>({...x,[key]:value}));await refused(e,/CLD14_EVIDENCE_SHAPE:|CLD14_REPLAY_MODE|CLD14_LOCK_MISMATCH|CLD14_EVIDENCE_SUMMARY_MISMATCH/);
 });
 test('a manifest in Git that is not what the reader needs is refused with a code (git seam)',async()=>{
  const real=(p:string)=>git('show',`${SRC}:${p}`);
  const bad=(patch:(m:any)=>any)=>({show:(_s:string,p:string)=>/records\/c\/manifest.json$/.test(p)?Buffer.from(JSON.stringify(patch(JSON.parse(real(p).toString())))):real(p),list:()=>recordFiles()});
  for(const patch of [()=>null,()=>[],(m:any)=>({...m,identity:null}),(m:any)=>({...m,identity:{...m.identity,plant:null}}),(m:any)=>({...m,identity:{...m.identity,runId:5}}),(m:any)=>({...m,coverage:'x'}),(m:any)=>({...m,stateDigest:5})]){
   const e=build();const r=await readCld14Evidence(e.dir,{source:SRC,handoff:e.handoff,git:bad(patch)});expect(r.block).toBeUndefined();expect(codes(r)).toMatch(/CLD14_LOCK_MISMATCH|CLD14_RECORDS_MISMATCH|CLD14_EVIDENCE_SHAPE/);
  }
 });
 test('a record that was never given CLD14 evidence still reads as before (history)',async()=>{
  expect(await checkCld14Record(tmp(),{stage:'a2',a2:{}},SRC)).toEqual({issues:[],block:undefined});
  for(const bad of [null,[],5,'x',false]){const r=await checkCld14Record(tmp(),{cld14:bad},SRC);expect(r.issues.length).toBeGreaterThan(0);}
 });
});

describe('hardening C2: the measure domain is what the producer can write',()=>{
 const bad:[string,(r:any)=>any][]=[
  ['gripperM negative',r=>({...r,gripperM:-10})],['gripperM a string',r=>({...r,gripperM:'1e-7'})],['gripperM null',r=>({...r,gripperM:null})],['gripperM missing',r=>without(r,'gripperM')],
  ['propM negative',r=>({...r,propM:-10})],['propM a string',r=>({...r,propM:'1'})],['propM missing',r=>without(r,'propM')],
  ['propM null with propsEqual true',r=>({...r,propM:null})],['propM a number with propsEqual false',r=>({...r,propsEqual:false})],
  ['qRad negative',r=>({...r,qRad:[0,0,0,-1e-12,0,0]})],['qRad short',r=>({...r,qRad:[0,0]})],['qRad with null',r=>({...r,qRad:[0,0,null,0,0,0]})],
  ['dqTickMeanRadS negative',r=>({...r,dqTickMeanRadS:[0,0,0,0,-1e-9,0]})],['dqTickMeanRadS missing',r=>without(r,'dqTickMeanRadS')],
  ['dqRadS negative',r=>({...r,dqRadS:[-1e-9,0,0,0,0,0]})],['dqRadS a string',r=>({...r,dqRadS:'x'})],
  ['dqBasis not engine/derived',r=>({...r,dqBasis:['a','b']})],['dqBasis of one element',r=>({...r,dqBasis:['engine']})],
  ['a boolean flag as a string',r=>({...r,heldPropIdsEqual:'true'})],['an unknown key',r=>({...r,extra:1})],['tick a string',r=>({...r,tick:'7'})],['tick non-integer',r=>({...r,tick:7.5})],
 ];
 test.each(bad)('one tick with %s is refused (trace row)',async(_,f)=>{const e=build();rowsOf(e,'c',(r,i)=>i===49?f(r):r);await refused(e,/CLD14_TRACE_(ROW|TICKS):c/);});
 test.each([['gripperM',-10],['propM',-10]])('every tick with %s=%d is refused, and so is the same on diagnostic record B',async(key,v)=>{
  for(const n of ['c','b']){const e=build();rowsOf(e,n,r=>({...r,[key]:v}));await refused(e,new RegExp('CLD14_TRACE_ROW:'+n));}
 });
 test('-0 is not a value the tool writes (|a-b| is never -0, JSON.stringify writes 0): refused',async()=>{
  const e=build();edit(e,'replay/deviation-c/deviation.ndjson',s=>s.replace('"gripperM":1e-7','"gripperM":-0'));await refused(e,'CLD14_TRACE_ROW:c');
 });
 test('an infinite number (1e999) is refused; 0 and a tiny positive value are valid and not clamped',async()=>{
  const e=build();edit(e,'replay/deviation-c/deviation.ndjson',s=>s.replace(/"gripperM":[0-9.e-]+/,'"gripperM":1e999'));await refused(e,'CLD14_TRACE_ROW:c');
  const ok=build({rows:(n,rows)=>n==='c'?rows.map(r=>r.tick===3?{...r,qRad:[0,0,0,0,0,0],gripperM:0,propM:0,dqTickMeanRadS:[5e-324,0,0,0,0,0]}:r):rows});const r=await read(ok);expect(r.issues).toEqual([]);expect(status(r)).toBe('tested');
 });
 test('values at the threshold pass and just above fail with the exact code (no tolerance added)',async()=>{
  const at=await read(build({rows:(n,rows)=>n==='c'?rows.map(r=>r.tick===9?{...r,qRad:[3e-5,0,0,0,0,0],dqTickMeanRadS:[5e-4,0,0,0,0,0],gripperM:5e-6,propM:1e-3}:r):rows}));expect(at.issues).toEqual([]);expect(status(at)).toBe('tested');
  const over=await read(build({rows:(n,rows)=>n==='c'?rows.map(r=>r.tick===9?{...r,gripperM:5.000001e-6}:r):rows}));expect(cld14Decision(over.block).reason).toContain('CLD14_P1_EXCEEDED:gripperM');
 });
 test('peaks carry a real value and tick; no sentinel can become a measure',async()=>{
  const r=await read(build());const d=r.block.deviation.c;for(const k of ['q','dqTickMean','dqInstant','gripper','prop']){expect(d[k].value).toBeGreaterThanOrEqual(0);expect(d[k].tick).toBeGreaterThanOrEqual(1);}
  expect(JSON.stringify(r.block)).not.toMatch(/"value":-1\b/);
  // props that do not match on every tick (propM null, propsEqual false): producer-possible, so failed with the discrete code, and no prop peak is invented
  const p=await read(build({rows:(n,rows)=>n==='c'?rows.map(r=>({...r,propM:null,propsEqual:false})):rows}));expect(p.issues).toEqual([]);expect(p.block.deviation.c.prop).toBeNull();expect(cld14Decision(p.block)).toMatchObject({status:'failed'});expect(cld14Decision(p.block).reason).toContain('CLD14_DISCRETE_DIFFERENCE');
 });
 test('a different dq basis between the two sides is a discrete difference of the tool (failed), not a malformed row',async()=>{
  const r=await read(build({rows:(n,rows)=>n==='c'?rows.map(x=>x.tick===9?{...x,dqBasis:['engine','derived']}:x):rows}));expect(r.issues).toEqual([]);expect(r.block.deviation.c.discreteEqual).toBe(false);expect(cld14Decision(r.block).status).toBe('failed');
 });
 test('cld14Decision itself refuses a block with out-of-domain numbers',async()=>{
  const good=(await read(build())).block;
  for(const patch of [(b:any)=>{b.deviation.c.q.value=-1;},(b:any)=>{b.deviation.c.dqTickMean.value='1';},(b:any)=>{b.deviation.c.gripper.tick=0;},(b:any)=>{b.deviation.c.prop=null;},(b:any)=>{b.deviation.c.ticks=704;},(b:any)=>{b.replays.c.exit=7;},(b:any)=>{b.environment.exits=null;}]){
   const b=JSON.parse(JSON.stringify(good));patch(b);expect(()=>cld14Decision(b)).toThrow(/CLD14_BLOCK_INVALID/);
  }
 });
});

describe('hardening C3: identity of the run and of the record',()=>{
 test.each([
  ['another repository (host and run agree)','https://github.com/other/repo/actions/runs/777/attempts/1','1'],['another host','https://example.com/phamvuhoang/mekoniq/actions/runs/777/attempts/1','1'],
  ['run id 0','https://github.com/phamvuhoang/mekoniq/actions/runs/0/attempts/1','1'],['run id with a leading zero','https://github.com/phamvuhoang/mekoniq/actions/runs/0777/attempts/1','1'],
  ['a run id beyond the safe integers','https://github.com/phamvuhoang/mekoniq/actions/runs/99999999999999999999/attempts/1','1'],['attempt 0','https://github.com/phamvuhoang/mekoniq/actions/runs/777/attempts/0','0'],
  ['a trailing path','https://github.com/phamvuhoang/mekoniq/actions/runs/777/attempts/1/extra','1'],['an http url','http://github.com/phamvuhoang/mekoniq/actions/runs/777/attempts/1','1'],
 ])('%s is refused',async(_,run,attempt)=>{
  const e=build({host:{run,run_attempt:attempt}});edit(e,'run.txt',s=>s.replace(/^url=.*$/m,'url='+run));await refused(e,'CLD14_RUN_IDENTITY:run');
 });
 test('a repository named only in host.txt is refused (the two files must agree and be the project)',async()=>{
  await refused(build({host:{run:'https://github.com/other/repo/actions/runs/777/attempts/1'}}),'CLD14_RUN_IDENTITY:run');
 });
 test('a key written twice with different values is ambiguous and refused',async()=>{
  const e=build();edit(e,'host.txt',s=>s+'source=0123456789abcdef0123456789abcdef01234567\n');await refused(e,'CLD14_EVIDENCE_AMBIGUOUS:host.txt');
  const e2=build();edit(e2,'run.txt',s=>s+'url=https://github.com/other/repo/actions/runs/1/attempts/1\n');await refused(e2,'CLD14_EVIDENCE_AMBIGUOUS:run.txt');
 });
 test.each([['runId',{runId:'00000000-0000-0000-0000-000000000000'}],['scenario',{scenario:'OTHER'}],['platform',{platform:'linux-x64'}],['seed',{seed:12}],['ticks',{ticks:704}],['manifestSha256',{manifestSha256:'0'.repeat(64)}],['engineVersion',{engineVersion:'9.9.9'}]])('summary C record.%s that differs from the manifest in Git is refused',async(_,patch)=>{
  const e=build();ej(e,SUMMARY,x=>({...x,record:{...x.record,...patch}}));await refused(e,/CLD14_LOCK_MISMATCH:/);
 });
 test('summary C with runId and scenario both changed and every other field intact is refused, each named',async()=>{
  const e=build();ej(e,SUMMARY,x=>({...x,record:{...x.record,runId:'x',scenario:'y'}}));const r=await refused(e,'CLD14_LOCK_MISMATCH:runId:c');expect(codes(r)).toContain('CLD14_LOCK_MISMATCH:scenario:c');
 });
 test('the same identity fields are checked on the diagnostic records too',async()=>{
  const e=build();ej(e,'replay/deviation-b/summary.json',x=>({...x,record:{...x.record,runId:'z'}}));await refused(e,'CLD14_LOCK_MISMATCH:runId:b');
  const e2=build();ej(e2,'replay/replay-a/replay-result.json',x=>({...x,of:{...x.of,runId:'z'}}));await refused(e2,'CLD14_LOCK_MISMATCH:runId:a');
 });
 test.each([['engineVersion',{engineVersion:'3.16.0'}],['platform',{platform:'linux-arm64'}],['sourceCommit',{sourceCommit:'1'.repeat(40)}]])('summary C replayedOn.%s that differs from the run is refused',async(_,patch)=>{
  const e=build();ej(e,SUMMARY,x=>({...x,replayedOn:{...x.replayedOn,...patch}}));await refused(e,/CLD14_(SOURCE_MISMATCH|RUN_IDENTITY:guest|LOCK_MISMATCH:engineVersion)/);
 });
 test('the MuJoCo version of the guest image is the one the summary says it replayed on',async()=>{
  const e=build();ej(e,'guest-identity.log',x=>({...x,python:'x86_64 3.11.2 3.16.0'}));await refused(e,'CLD14_LOCK_MISMATCH:engineVersion:guest');
  const e2=build();ej(e2,'guest-identity.log',x=>({...x,python:'x86_64 3.11.2'}));await refused(e2,/CLD14_EVIDENCE_SHAPE:guest-identity.log|CLD14_LOCK_MISMATCH:engineVersion:guest/);
 });
 test('the replay-result is of the manifest in Git: runId, hash, platform and recorded digest',async()=>{
  for(const patch of [{runId:'z'},{manifestSha256:'0'.repeat(64)},{platform:'linux-x64'}]){const e=build();ej(e,RESULT,x=>({...x,of:{...x.of,...patch}}));await refused(e,/CLD14_LOCK_MISMATCH/);}
  const e=build();ej(e,RESULT,x=>({...x,recordedStateDigest:'0'.repeat(64)}));await refused(e,'CLD14_LOCK_MISMATCH:stateDigest:c');
 });
 test('the repository is part of the lock; the run itself is read from the artifact, never from GitHub (documented limit)',()=>{expect(CLD14_LOCK.repo).toBe('phamvuhoang/mekoniq');});
});

describe('hardening C4: replay result and acceptance',()=>{
 test('firstDivergence must be present: null is valid, absent and wrongly typed are refused',async()=>{
  expect((await read(build())).issues).toEqual([]); // present and null
  const e=build();ej(e,RESULT,x=>without(x,'firstDivergence'));await refused(e,'CLD14_EVIDENCE_SHAPE:'+RESULT);
  for(const v of [5,'x',[],true,{},{tick:1},{tick:0,quantity:'q',index:0,recorded:1,replayed:2},{tick:1,quantity:'bogus',index:0,recorded:1,replayed:2},{tick:1,quantity:'q',index:'0',recorded:1,replayed:2},{tick:1,quantity:'q',index:0,recorded:1,replayed:2,extra:1}]){
   const x=build({replayExit:{c:'1'},result:(n,r)=>n==='c'?{...diverged(r),firstDivergence:v}:r});await refused(x,'CLD14_EVIDENCE_SHAPE:'+RESULT);
  }
 });
 test.each([[undefined],[null],['true'],[1],[0],[[]]])('match = %j is refused',async(v)=>{
  const e=build();ej(e,RESULT,x=>v===undefined?without(x,'match'):{...x,match:v});await refused(e,'CLD14_EVIDENCE_SHAPE:'+RESULT);
 });
 test('a divergence is consistent only with exit 1, ticks = the divergence tick and a full difference',async()=>{
  const ok=await read(build({replayExit:{c:'1'},result:(n,x)=>n==='c'?diverged(x):x}));expect(ok.issues).toEqual([]);expect(cld14Decision(ok.block).status).toBe('failed');
  await refused(build({replayExit:{c:'1'},result:(n,x)=>n==='c'?{...diverged(x),ticks:174}:x}),'CLD14_REPLAY_CONTRADICTION:c');
  await refused(build({replayExit:{c:'0'},result:(n,x)=>n==='c'?diverged(x):x}),'CLD14_REPLAY_CONTRADICTION:c');
  const e=build({replayExit:{c:'2'}});mkdirSync(join(e.dir,'replay/replay-c'),{recursive:true});writeFileSync(join(e.dir,RESULT),'{}');sums(e.dir);await refused(e,/CLD14_REPLAY_CONTRADICTION:c|CLD14_EVIDENCE_SHAPE/); // exit 2 writes nothing
 });
 test('the diagnostic records are held to the same contract',async()=>{
  const e=build();ej(e,'replay/replay-b/replay-result.json',x=>({...x,match:false}));await refused(e,/CLD14_REPLAY_CONTRADICTION:b|CLD14_EVIDENCE_SHAPE/);
 });
 test('accepted other than false is refused wherever it appears in a CLD14 document (any depth)',async()=>{
  const cases:[string,(x:any)=>any][]=[[RESULT,x=>({...x,accepted:true})],[RESULT,x=>({...x,of:{...x.of,accepted:true}})],[SUMMARY,x=>({...x,accepted:true})],[SUMMARY,x=>({...x,record:{...x.record,accepted:true}})],[SUMMARY,x=>({...x,replay:{accepted:'yes'}})],['image.json',x=>({...x,accepted:true})],['guest-identity.log',x=>({...x,accepted:true})]];
  for(const [file,fn] of cases){const e=build();ej(e,file,fn);await refused(e,/CLD14_EVIDENCE_ACCEPTED|CLD14_EVIDENCE_SHAPE/);}
  const h=build({handoff:{accepted:true}});expect(codes(await read(h))).toContain('CLD14_IMAGE_HANDOFF:accepted');
 });
 test('a format that never had accepted keeps reading without it (replay-result, image.json, guest identity)',async()=>{
  const r=await read(build());expect(r.issues).toEqual([]);expect(r.block.accepted).toBe(false);
 });
 test('P1 is unchanged and the instantaneous diagnostic stays: B and C exceed the old threshold at tick 173, A does not; C is still the verdict',async()=>{
  const e=build({rows:(n,rows)=>n==='a'?rows:rows.map(r=>r.tick===173?{...r,dqRadS:[0,0,n==='b'?1.945e-3:6.86e-4,0,0,0]}:r)});
  const r=await read(e);expect(r.issues).toEqual([]);expect(status(r)).toBe('tested');
  expect(r.block.deviation.a.oldMeasure).toBe('pass');expect(r.block.deviation.b).toMatchObject({p1:'pass',oldMeasure:'fail'});expect(r.block.deviation.c).toMatchObject({p1:'pass',oldMeasure:'fail',dqInstant:{tick:173}});
  expect(CLD14_LOCK.tolerance.dqRadS).toBe(5e-4);expect(r.block.verdictRecord).toBe('c');
 });
 test('a full replay in tolerance mode always carries its instantaneous peak (null is refused)',async()=>{
  const e=build();ej(e,RESULT,x=>({...x,dqInstantaneousMax:null}));await refused(e,'CLD14_EVIDENCE_SHAPE:'+RESULT);
 });
 test('the replay peak is cross-checked with the trace only for a replay that ran to the end',async()=>{
  const e=build();ej(e,RESULT,x=>({...x,dqInstantaneousMax:{...x.dqInstantaneousMax,index:(x.dqInstantaneousMax.index+1)%6}}));await refused(e,'CLD14_EVIDENCE_SUMMARY_MISMATCH');
  const d=await read(build({replayExit:{c:'1'},result:(n,x)=>n==='c'?{...diverged(x),dqInstantaneousMax:{value:1e-9,tick:3,index:0}}:x}));expect(d.issues).toEqual([]); // stopped at 173: its peak covers 173 ticks, not the trace
 });
});

describe('hardening C5: checksum lists and inventories',()=>{
 const listed=(e:ReturnType<typeof build>)=>readFileSync(join(e.dir,'SHA256SUMS'),'utf8').trim().split('\n');
 const put=(e:ReturnType<typeof build>,lines:string[])=>writeFileSync(join(e.dir,'SHA256SUMS'),lines.join('\n')+'\n');
 test('a file listed twice is refused whatever the order and whether the hashes agree',async()=>{
  for(const order of ['first','last','same']){
   const e=build(),lines=listed(e),host=lines.find(l=>l.endsWith('./host.txt'))!;
   const wrong='f'.repeat(64)+'  ./host.txt';
   put(e,order==='first'?[host,wrong,...lines]:order==='last'?[...lines,wrong]:[...lines,host]);
   await refused(e,'CLD14_EVIDENCE_CHECKSUM_DUPLICATE:host.txt');
  }
 });
 test('a list that names itself, an unsafe path or a malformed line is refused',async()=>{
  for(const line of ['a'.repeat(64)+'  ./SHA256SUMS','a'.repeat(64)+'  ./../escape','a'.repeat(64)+'  ./a/./b','a'.repeat(64)+'  /abs','not a checksum line','a'.repeat(63)+'  ./short']){
   const e=build();put(e,[...listed(e),line]);await refused(e,/CLD14_EVIDENCE_UNREADABLE:SHA256SUMS|CLD14_EVIDENCE_CHECKSUM_DUPLICATE|CLD14_EVIDENCE_MISSING|CLD14_EVIDENCE_UNLISTED/);
  }
 });
 test('an empty list, or a list of other files, is refused',async()=>{
  const e=build();put(e,['']);await refused(e,/CLD14_EVIDENCE_UNREADABLE:SHA256SUMS|CLD14_EVIDENCE_UNLISTED/);
  const e2=build();put(e2,listed(e2).slice(0,3));await refused(e2,'CLD14_EVIDENCE_UNLISTED');
 });
 test('records.sha256 lists a path twice, with a bad hash, or an unknown path: refused',async()=>{
  const e=build();edit(e,'records.sha256',s=>s+s.split('\n')[0]+'\n');await refused(e,/CLD14_EVIDENCE_AMBIGUOUS:records.sha256/);
  const e2=build();edit(e2,'records.sha256',s=>s+'a'.repeat(64)+'  tests/fixtures/a2-cld14/records/z/manifest.json\n');await refused(e2,'CLD14_RECORDS_MISMATCH');
  const e3=build();edit(e3,'records.sha256',s=>s.replace(/^[0-9a-f]{64}/m,m=>m.slice(1)+'0'));await refused(e3,/CLD14_RECORDS_MISMATCH|CLD14_EVIDENCE_UNREADABLE:records.sha256/);
 });
 test('a symlink is refused by the existing bounded reader',async()=>{
  const e=build();rmSync(join(e.dir,'tolerance.json'));symlinkSync('/etc/hosts',join(e.dir,'tolerance.json'));await refused(e,/EVIDENCE_SYMLINK/);
 });
 test('the writer refuses a damaged artifact and nothing is copied into the record',async()=>{
  const e=build();edit(e,'replay/deviation-c/deviation.ndjson',s=>s+'\n',false);const out=tmp();mkdirSync(join(out,'inputs'),{recursive:true});
  const r=await bindCld14ForRecord(out,{native:e.dir},e.source);expect(r.issues.join()).toContain('CLD14_EVIDENCE_CHECKSUM');expect(existsSync(join(out,'inputs/cld14'))).toBe(false);
  const e2=build();rowsOf(e2,'c',r=>({...r,gripperM:-10}));const r2=await bindCld14ForRecord(out,{native:e2.dir},e2.source);expect(r2.issues).toContain('CLD14_TRACE_ROW:c');expect(existsSync(join(out,'inputs/cld14'))).toBe(false);
 });
});

describe('hardening D: bind -> block -> qualify -> archive -> recompute -> compare',()=>{
 const ids=(SUITES_A2 as {id:string}[]).map(s=>s.id),suites=ids.map(id=>({id,exitCode:0,result:{summary:{passed:1,failed:0,skipped:0}}}));
 const record=async(opt:Opt={})=>{
  const e=build(opt),out=tmp();mkdirSync(join(out,'inputs'),{recursive:true});const hd=tmp();if(e.handoff)writeFileSync(join(hd,'handoff.json'),e.handoff);
  const bound=await bindCld14ForRecord(out,{native:e.dir,image:e.handoff?hd:undefined},e.source);expect(bound.issues).toEqual([]);
  const a2=qualifyA2Structure({suites,jointGate:'tested',cld14:bound.block}),m:any={stage:'a2',a2,cld14:bound.block};
  const archive=tmp();cpSync(out,archive,{recursive:true}); // what is kept: the record directory copied elsewhere
  return {e,out,archive,m,a2};
 };
 test('a record made from valid evidence reads back to the same qualification after being copied',async()=>{
  const {archive,m,a2}=await record();const back=await checkCld14Record(archive,m,SRC);expect(back.issues).toEqual([]);
  expect(JSON.parse(JSON.stringify(qualifyA2Structure({suites,jointGate:'tested',cld14:back.block})))).toEqual(JSON.parse(JSON.stringify(a2)));
  expect(a2.gates['G-CLOUD7']).toMatchObject({status:'tested',accepted:false});
 });
 test('evidence changed in the copy and re-checksummed (artifact list and record inventory) is still caught: the reader recomputes the verdict',async()=>{
  const {archive,m}=await record();const native=join(archive,'inputs/cld14/native');
  const f=join(native,'replay/deviation-c/deviation.ndjson');writeFileSync(f,readFileSync(f,'utf8').split('\n').map((l,i)=>{if(i!==99||!l)return l;const r=JSON.parse(l);r.dqTickMeanRadS=[9e-4,0,0,0,0,0];return JSON.stringify(r);}).join('\n'));
  sums(native); // the self-declared inventory now agrees with the edited file
  const back=await checkCld14Record(archive,m,SRC);expect(back.issues).toContain('A2_CLD14_BLOCK_MISMATCH');
  expect(qualifyA2Structure({suites,jointGate:'tested',cld14:back.block}).gates['G-CLOUD7'].status).toBe('failed'); // the recomputed gate disagrees with the stored one, so the track reader reports A2_GATE_MISMATCH
 });
 test('a stored block edited to claim better numbers does not survive recompute, even with the evidence intact',async()=>{
  const {archive,m}=await record({rows:(n,rows)=>n==='c'?rows.map(r=>r.tick===9?{...r,dqTickMeanRadS:[9e-4,0,0,0,0,0]}:r):rows});
  expect(m.a2.gates['G-CLOUD7'].status).toBe('failed');const forged=JSON.parse(JSON.stringify(m));forged.cld14.deviation.c.dqTickMean.value=1e-5;forged.cld14.deviation.c.p1='pass';
  expect((await checkCld14Record(archive,forged,SRC)).issues).toContain('A2_CLD14_BLOCK_MISMATCH');
 });
 test('status table: no evidence not_run; refused replay not_run; diverged failed; over P1 failed; valid tested; a failed gate still reads back (exit 0 never means tested)',async()=>{
  const gate=(b?:any)=>qualifyA2Structure({suites,jointGate:'tested',...(b?{cld14:b}:{})}).gates['G-CLOUD7'];
  expect(gate()).toMatchObject({status:'not_run',accepted:false});
  expect(gate((await read(build({replayExit:{c:'2'}}))).block)).toMatchObject({status:'not_run',accepted:false});
  expect(gate((await read(build({replayExit:{c:'1'},result:(n,x)=>n==='c'?diverged(x):x}))).block)).toMatchObject({status:'failed',accepted:false});
  expect(gate((await read(build({rows:(n,rows)=>n==='c'?rows.map(r=>r.tick===9?{...r,qRad:[1,0,0,0,0,0]}:r):rows}))).block)).toMatchObject({status:'failed',accepted:false});
  expect(gate((await read(build())).block)).toMatchObject({status:'tested',accepted:false});
  // a record whose gate failed is still consistent: reading it back reports no problem, so the CLI exits 0 and the gate status must be read from qualification.json
  const {archive,m}=await record({replayExit:{c:'1'},result:(n,x)=>n==='c'?diverged(x):x});expect(m.a2.gates['G-CLOUD7'].status).toBe('failed');expect((await checkCld14Record(archive,m,SRC)).issues).toEqual([]);
 });
});


// ---- final hardening (E3 review 2): a duplicate key never survives JSON.parse, a hex field is a string before it is a regex target, a block is validated before a status is derived from it ----
const TRACE='replay/deviation-c/deviation.ndjson';
const dupHandoff=(e:ReturnType<typeof build>,from:string,to:string)=>{const t=e.handoff!.toString('utf8');if(!t.includes(from))throw new Error('NOOP');return Buffer.from(t.replace(from,to));};
const handoffCodes=async(e:ReturnType<typeof build>,h:Buffer)=>codes(await readCld14Evidence(e.dir,{source:e.source,handoff:h}));

describe('final hardening B: duplicate keys in the raw text',()=>{
 const raw:[string,string,string,string,string][]=[ // [what, file, from, to, code]
  ['R01 accepted:true before accepted:false (summary)',SUMMARY,'"accepted": false','"accepted": true,\n  "accepted": false','CLD14_EVIDENCE_DUPLICATE_KEY:'+SUMMARY],
  ['accepted:false twice (same value)',SUMMARY,'"accepted": false','"accepted": false,\n  "accepted": false','CLD14_EVIDENCE_DUPLICATE_KEY:'+SUMMARY],
  ['escaped duplicate after (\\u0061ccepted:true)',SUMMARY,'"accepted": false','"accepted": false,\n  "\\u0061ccepted": true','CLD14_EVIDENCE_DUPLICATE_KEY:'+SUMMARY],
  ['escaped duplicate before (the last one, false, would win)',SUMMARY,'"accepted": false','"\\u0061ccepted": true,\n  "accepted": false','CLD14_EVIDENCE_DUPLICATE_KEY:'+SUMMARY],
  ['escaped inside the word (acc\\u0065pted)',SUMMARY,'"accepted": false','"acc\\u0065pted": true,\n  "accepted": false','CLD14_EVIDENCE_DUPLICATE_KEY:'+SUMMARY],
  ['nested duplicate with another value (record.seed)',SUMMARY,'"seed": 11','"seed": 12,\n    "seed": 11','CLD14_EVIDENCE_DUPLICATE_KEY:'+SUMMARY],
  ['R02 match:false before match:true (replay-result)',RESULT,'"match": true','"match": false,\n  "match": true','CLD14_EVIDENCE_DUPLICATE_KEY:'+RESULT],
  ['nested duplicate, same value (of.runId)',RESULT,'"platform": "darwin-arm64"','"platform": "darwin-arm64",\n    "platform": "darwin-arm64"','CLD14_EVIDENCE_DUPLICATE_KEY:'+RESULT],
  ['duplicate tolerance key',RESULT,'"qRad": 0.00003','"qRad": 0.00003,\n    "qRad": 0.00003','CLD14_EVIDENCE_DUPLICATE_KEY:'+RESULT],
  ['image.json Os twice',"image.json",'"Os": "linux"','"Os": "linux",\n  "Os": "linux"','CLD14_EVIDENCE_DUPLICATE_KEY:image.json'],
  ['guest identity node twice',"guest-identity.log",'"node":"v24.22.2"','"node":"v24.22.2","node":"v24.22.2"','CLD14_EVIDENCE_DUPLICATE_KEY:guest-identity.log'],
 ];
 test.each(raw)('%s is refused with a duplicate-key code, whatever the values',async(_,file,from,to,code)=>{
  const e=build();edit(e,file,s=>{if(!s.includes(from))throw new Error('NOOP '+from);return s.replace(from,to);});await refused(e,code);
 });
 test('R03 a row of the trace with gripperM written twice, or tick twice, is refused (NDJSON, per line)',async()=>{
  for(const [from,to] of [['"gripperM":','"gripperM":10,"gripperM":'],['{"tick":1,','{"tick":1,"tick":1,']]){
   const e=build();edit(e,TRACE,s=>{const i=s.indexOf('\n');const first=s.slice(0,i).replace(from,to);if(first===s.slice(0,i))throw new Error('NOOP');return first+s.slice(i);});await refused(e,'CLD14_EVIDENCE_DUPLICATE_KEY:'+TRACE);
  }
  const late=build();edit(late,TRACE,s=>{const l=s.trim().split('\n');l[300]=l[300].replace('"propM":','"propM":0,"propM":');return l.join('\n')+'\n';});await refused(late,'CLD14_EVIDENCE_DUPLICATE_KEY:'+TRACE);
 });
 test('R06 handoff with accepted:true before accepted:false, and any duplicate in it, is refused',async()=>{
  const e=build();
  expect(await handoffCodes(e,dupHandoff(e,'"accepted": false','"accepted": true,\n  "accepted": false'))).toContain('CLD14_IMAGE_HANDOFF:duplicate');
  expect(await handoffCodes(e,dupHandoff(e,'"archive": "image.tar"','"archive": "image.tar",\n  "archive": "image.tar"'))).toContain('CLD14_IMAGE_HANDOFF:duplicate');
  expect(await handoffCodes(e,dupHandoff(e,'"accepted": false','"\\u0061ccepted": true,\n  "accepted": false'))).toContain('CLD14_IMAGE_HANDOFF:duplicate');
 });
 test('a manifest in Git and tolerance.json with a duplicate key are refused',async()=>{
  const real=(p:string)=>git('show',`${SRC}:${p}`);
  const dupManifest={show:(_s:string,p:string)=>/records\/c\/manifest.json$/.test(p)?Buffer.from(real(p).toString().replace('"accepted": false','"accepted": true,\n  "accepted": false').replace('"accepted":false','"accepted":true,"accepted":false')):real(p),list:()=>recordFiles()};
  const e=build();expect(real(`${REC}/c/manifest.json`).toString()).toMatch(/"accepted": ?false/);
  const r=await readCld14Evidence(e.dir,{source:SRC,handoff:e.handoff,git:dupManifest});expect(r.block).toBeUndefined();expect(codes(r)).toMatch(/CLD14_LOCK_MISMATCH:manifest:c/);
  const t=build();edit(t,'tolerance.json',s=>s.replace('"qRad"','"qRad": 1,\n  "qRad"'));await refused(t,/CLD14_EVIDENCE_DUPLICATE_KEY:tolerance.json|CLD14_TOLERANCE_MISMATCH/);
 });
 test('valid look-alikes are not refused: the same key in different objects, key text inside strings, escaped quotes and structure characters in values',async()=>{
  const e=build();edit(e,SUMMARY,s=>s.replace(/"purpose": "[^"]*"/,'"purpose": "{\\"accepted\\": true, \\"accepted\\": false} [1,2] \\\\ , : \\u0061ccepted"'));
  const r=await read(e);expect(r.issues).toEqual([]);expect(status(r)).toBe('tested');
  const s=JSON.parse(readFileSync(join(e.dir,SUMMARY),'utf8'));expect(s.record.platform).not.toBe(s.replayedOn.platform); // record.platform and replayedOn.platform share a name and differ in value
 });
 test('a syntax error has a stable code per file, never an exception',async()=>{
  for(const [file,code] of [[RESULT,'CLD14_EVIDENCE_UNREADABLE:'+RESULT],[SUMMARY,'CLD14_EVIDENCE_UNREADABLE:'+SUMMARY],['image.json','CLD14_EVIDENCE_UNREADABLE:image.json'],['guest-identity.log','CLD14_EVIDENCE_UNREADABLE:guest-identity.log'],[TRACE,'CLD14_EVIDENCE_UNREADABLE:'+TRACE]]){
   for(const bad of ['{"a":1,}','{',"{'a':1}",'NaN','{"a":1} x','[[[[['.repeat(40)]){const e=build();edit(e,file,()=>bad+'\n');await refused(e,code);}
  }
  const e=build();expect(codes(await readCld14Evidence(e.dir,{source:e.source,handoff:Buffer.from('{"a":1,}')}))).toContain('CLD14_IMAGE_HANDOFF:unreadable');
 });
 test('a very deep document is refused by code (no stack overflow); a large one is read in one pass',async()=>{
  const e=build();edit(e,SUMMARY,()=>'['.repeat(100000)+']'.repeat(100000));await refused(e,'CLD14_EVIDENCE_UNREADABLE:'+SUMMARY);
  const big=build();edit(big,SUMMARY,()=>'{"a":"'+'x'.repeat(30*1024*1024)+'"}');const t0=Date.now();expect(codes(await read(big))).toContain('CLD14_EVIDENCE_SHAPE:'+SUMMARY);expect(Date.now()-t0).toBeLessThan(20000); // 30 MiB string: parsed in one pass, then refused by shape; the 256 MiB read limit is the one of boundedEvidenceRead, untouched
 });
 test('metadata key=value: a repeated key is ambiguous whether the values agree or not (the producer writes each key once)',async()=>{
  for(const [file,add] of [['host.txt','event=push\n'],['host.txt','run_attempt=1\n'],['host.txt','source=0123456789abcdef0123456789abcdef01234567\n'],['run.txt','arch=X64\n'],['run.txt','sha=0123456789abcdef0123456789abcdef01234567\n']] as [string,string][]){
   const e=build();edit(e,file,s=>s+add);await refused(e,'CLD14_EVIDENCE_AMBIGUOUS:'+file);
  }
 });
});

describe('final hardening C: a hex or identity field is a string before it is tested',()=>{
 const wrong=(v:any)=>[null,[v],[v,v],{v},5,true,''] ;
 const digest='f'.repeat(64);
 test('R04 stateDigest / recordedStateDigest of the replay result: array of the digest, several, object, number, boolean, null, empty',async()=>{
  for(const key of ['stateDigest','recordedStateDigest'])for(const bad of wrong(digest)){const e=build();ej(e,RESULT,x=>({...x,[key]:key==='stateDigest'?bad:bad}));await refused(e,/CLD14_EVIDENCE_SHAPE:|CLD14_LOCK_MISMATCH:stateDigest/);}
  const one=build();ej(one,RESULT,x=>({...x,stateDigest:[x.stateDigest]}));await refused(one,'CLD14_EVIDENCE_SHAPE:'+RESULT);
 });
 test('the digests and ids of summary C, replay result C, image.json and the handoff, each as array / object / number / boolean / null',async()=>{
  const real=build();const man=manifestSha('c');
  for(const bad of wrong(man)){
   const a=build();ej(a,SUMMARY,x=>({...x,record:{...x.record,manifestSha256:bad}}));await refused(a,/CLD14_EVIDENCE_SHAPE:|CLD14_LOCK_MISMATCH:manifestSha256/);
   const b=build();ej(b,RESULT,x=>({...x,of:{...x.of,manifestSha256:bad}}));await refused(b,/CLD14_EVIDENCE_SHAPE:|CLD14_LOCK_MISMATCH:manifestSha256/);
   const c=build();ej(c,'image.json',x=>({...x,Id:bad}));await refused(c,/CLD14_EVIDENCE_SHAPE:image.json|CLD14_IMAGE_IDENTITY/);
   const d=build();ej(d,'image.json',x=>({...x,revision:bad}));await refused(d,/CLD14_EVIDENCE_SHAPE:image.json|CLD14_IMAGE_IDENTITY/);
  }
  const imageId=JSON.parse(readFileSync(join(real.dir,'image.json'),'utf8')).Id;
  for(const key of ['sourceCommit','imageId','archiveSha256','nativeImageSha256','platform','archive'])for(const bad of wrong('x')){
   const h:any=JSON.parse(real.handoff!.toString('utf8'));h[key]=key==='imageId'&&bad===''?'':bad;
   const r=await readCld14Evidence(real.dir,{source:real.source,handoff:Buffer.from(JSON.stringify(h))});expect(r.block).toBeUndefined();expect(codes(r)).toMatch(/CLD14_IMAGE_HANDOFF/);
  }
  const arr:any=JSON.parse(real.handoff!.toString('utf8'));arr.imageId=[imageId];expect(codes(await readCld14Evidence(real.dir,{source:real.source,handoff:Buffer.from(JSON.stringify(arr))}))).toContain('CLD14_IMAGE_HANDOFF');
 });
 test('the committed manifest: stateDigest and runId as array / object / number are refused (git seam)',async()=>{
  const real=(p:string)=>git('show',`${SRC}:${p}`);
  const patched=(f:(m:any)=>void)=>({show:(_s:string,p:string)=>{if(!/records\/c\/manifest.json$/.test(p))return real(p);const m=JSON.parse(real(p).toString());f(m);return Buffer.from(JSON.stringify(m));},list:()=>recordFiles()});
  for(const f of [(m:any)=>{m.stateDigest=[m.stateDigest];},(m:any)=>{m.stateDigest=[m.stateDigest,m.stateDigest];},(m:any)=>{m.stateDigest={};},(m:any)=>{m.stateDigest=5;},(m:any)=>{m.identity.runId=[m.identity.runId];},(m:any)=>{m.identity.scenario.id=[m.identity.scenario.id];},(m:any)=>{m.identity.plant.engineVersion=[m.identity.plant.engineVersion];}]){
   const e=build();const r=await readCld14Evidence(e.dir,{source:SRC,handoff:e.handoff,git:patched(f)});expect(r.block).toBeUndefined();expect(codes(r)).toMatch(/CLD14_LOCK_MISMATCH|CLD14_RECORDS_MISMATCH/);
  }
 });
 test('source as an array, number, object, null or short string is invalid in the reader, the checker and the writer',async()=>{
  const e=build();
  for(const s of [[SRC],[SRC,SRC],5,{},null,undefined,SRC.slice(1),SRC.toUpperCase()]){
   const r=await readCld14Evidence(e.dir,{source:s as any,handoff:e.handoff});expect(codes(r)).toContain('CLD14_SOURCE_INVALID');expect(r.block).toBeUndefined();
  }
  const out=tmp();mkdirSync(join(out,'inputs'),{recursive:true});
  const b=await bindCld14ForRecord(out,{native:e.dir},[SRC] as any);expect(b.issues.join()).toContain('CLD14_SOURCE_INVALID');expect(existsSync(join(out,'inputs/cld14'))).toBe(false);
  const c=await checkCld14Record(tmp(),{cld14:{}},[SRC] as any);expect(c.issues.length).toBeGreaterThan(0);
 });
 test('run id and attempt in host.txt are digits only (no coercion of arrays or padded text)',async()=>{
  for(const run of ['https://github.com/phamvuhoang/mekoniq/actions/runs/ 777/attempts/1','https://github.com/phamvuhoang/mekoniq/actions/runs/7e2/attempts/1','https://github.com/phamvuhoang/mekoniq/actions/runs/777/attempts/1\u0000']){
   const e=build({host:{run}});edit(e,'run.txt',s=>s.replace(/^url=.*$/m,'url='+run));await refused(e,'CLD14_RUN_IDENTITY:run');
  }
 });
});

describe('final hardening D: a block is validated before a status is derived from it',()=>{
 const good=async()=>JSON.parse(JSON.stringify((await read(build())).block));
 const invalid=(f:()=>unknown)=>{let err:any;try{f();}catch(e){err=e;}expect(err,'must throw').toBeDefined();expect(err).not.toBeInstanceOf(TypeError);expect(err.message).toBe('CLD14_BLOCK_INVALID');};
 const del=(o:any,k:string)=>{delete o[k];};
 const M:[string,(b:any)=>void][]=[
  ['run.id 0',b=>{b.run.id='0';}],['run.id leading zero',b=>{b.run.id='0777';}],['run.id text',b=>{b.run.id='abc';}],['run.id number',b=>{b.run.id=777;}],['run.id array',b=>{b.run.id=['777'];}],['run.id differs from the url',b=>{b.run.id='778';}],['run.id missing',b=>del(b.run,'id')],['run missing',b=>del(b,'run')],['run null',b=>{b.run=null;}],
  ['attempt missing',b=>del(b.run,'attempt')],['attempt string',b=>{b.run.attempt='1';}],['attempt 0',b=>{b.run.attempt=0;}],['attempt -1',b=>{b.run.attempt=-1;}],['attempt 1.5',b=>{b.run.attempt=1.5;}],['attempt array',b=>{b.run.attempt=[1];}],['attempt differs from the url',b=>{b.run.attempt=2;}],['attempt unsafe',b=>{b.run.attempt=2**60;}],
  ['run.url another repository',b=>{b.run.url='https://github.com/other/repo/actions/runs/777/attempts/1';}],['run.event',b=>{b.run.event='pull_request';}],['run.ref',b=>{b.run.ref='refs/heads/main';}],['run.runner number',b=>{b.run.runner=5;}],
  ['image.id text',b=>{b.image.id='abc';}],['image.id short digest',b=>{b.image.id='sha256:abc';}],['image.id array',b=>{b.image.id=[b.image.id];}],['image.id number',b=>{b.image.id=5;}],['image missing',b=>del(b,'image')],['image.revision differs from source',b=>{b.image.revision='1'.repeat(40);}],['image.platform',b=>{b.image.platform='linux/arm64';}],
  ['handoff without archiveSha256',b=>{b.image.handoff={archive:'image.tar'};}],['handoff digest array',b=>{b.image.handoff={archive:'image.tar',archiveSha256:['a'.repeat(64)],nativeImageSha256:'b'.repeat(64),archiveSha256ReadBack:false};}],
  ['source array',b=>{b.source=[b.source];}],['source number',b=>{b.source=5;}],['source null',b=>{b.source=null;}],['source short',b=>{b.source=b.source.slice(1);}],
  ['lock missing',b=>del(b,'lock')],['lock null',b=>{b.lock=null;}],['lock.recordC missing',b=>del(b.lock,'recordC')],['recordC.manifestSha256 wrong',b=>{b.lock.recordC.manifestSha256='0'.repeat(64);}],['recordC.manifestSha256 array',b=>{b.lock.recordC.manifestSha256=[b.lock.recordC.manifestSha256];}],['recordC.seed',b=>{b.lock.recordC.seed=12;}],
  ['lock.tolerance changed',b=>{b.lock.tolerance.dqRadS=1;}],['lock.tolerance key missing',b=>del(b.lock.tolerance,'propM')],['lock.toleranceSha256 wrong',b=>{b.lock.toleranceSha256='0'.repeat(64);}],['lock.mode exact',b=>{b.lock.mode='exact';}],['lock.dqCompared instantaneous',b=>{b.lock.dqCompared='instantaneous';}],
  ['recordsInventorySha256 missing',b=>del(b,'recordsInventorySha256')],['recordsInventorySha256 array',b=>{b.recordsInventorySha256=[b.recordsInventorySha256];}],
  ['top-level accepted true',b=>{b.accepted=true;}],['top-level accepted string',b=>{b.accepted='false';}],['accepted true nested in run',b=>{b.run.accepted=true;}],['accepted true nested in lock.recordC',b=>{b.lock.recordC.accepted=true;}],['accepted true nested in deviation.c',b=>{b.deviation.c.accepted=true;}],['accepted true nested in a peak',b=>{b.deviation.c.q.accepted=true;}],['accepted true nested in environment.exits',b=>{b.environment.exits.accepted=true;}],['accepted true in replays.a',b=>{b.replays.a.accepted=true;}],['an unknown top-level key',b=>{b.extra=1;}],
  ['verdictRecord a',b=>{b.verdictRecord='a';}],['schemaVersion 2',b=>{b.schemaVersion=2;}],
  ['replays missing',b=>del(b,'replays')],['replays.c missing',b=>del(b.replays,'c')],['replays.a missing',b=>del(b.replays,'a')],['replays.c null',b=>{b.replays.c=null;}],['replays.c.exit string',b=>{b.replays.c.exit='0';}],['replays.c.exit 7',b=>{b.replays.c.exit=7;}],['replays.c.match string',b=>{b.replays.c.match='true';}],
  ['exit 0 with match false',b=>{b.replays.c.match=false;}],['exit 0 with a first divergence',b=>{b.replays.c.firstDivergence={tick:9,quantity:'q',index:0,recorded:1,replayed:2};}],['exit 1 with match true',b=>{b.replays.c.exit=1;}],['exit 1, match false, no divergence',b=>{b.replays.c.exit=1;b.replays.c.match=false;}],['exit 2 with a match',b=>{b.replays.c.exit=2;}],
  ['replays.c.ticks differs from the record',b=>{b.replays.c.ticks=704;}],['replays.c.mode exact',b=>{b.replays.c.mode='exact';}],['replays.c.dqCompared instantaneous',b=>{b.replays.c.dqCompared='instantaneous';}],
  ['deviation missing',b=>del(b,'deviation')],['deviation.c missing',b=>del(b.deviation,'c')],['deviation.c null',b=>{b.deviation.c=null;}],['deviation.c empty',b=>{b.deviation.c={};}],['deviation.c.q missing',b=>del(b.deviation.c,'q')],['deviation.c.q.value negative',b=>{b.deviation.c.q.value=-1;}],['deviation.c.q.joint 7',b=>{b.deviation.c.q.joint=7;}],['deviation.c.p1 missing',b=>del(b.deviation.c,'p1')],['p1 says fail for a trace inside P1',b=>{b.deviation.c.p1='fail';}],['p1 says pass for a trace outside P1',b=>{b.deviation.c.q.value=1;}],['oldMeasure says pass for an instantaneous peak over the old threshold',b=>{b.deviation.c.dqInstant.value=1;}],['deviation.c.ticks 704 with an unbroken run',b=>{b.deviation.c.ticks=704;}],['deviation.c.discreteEqual missing',b=>del(b.deviation.c,'discreteEqual')],['deviation.c.prop missing',b=>del(b.deviation.c,'prop')],['a refused deviation with extra keys',b=>{b.deviation.a={refused:true,q:b.deviation.a.q};}],
  ['environment missing',b=>del(b,'environment')],['environment.dryRun string',b=>{b.environment.dryRun='false';}],['environment.runnerArch number',b=>{b.environment.runnerArch=5;}],['environment.daemon array',b=>{b.environment.daemon=['linux/amd64'];}],['environment.exits missing a key',b=>del(b.environment.exits,'build')],['environment.exits string',b=>{b.environment.exits.install='0';}],['environment.exits negative',b=>{b.environment.exits.install=-1;}],['environment.guest array',b=>{b.environment.guest=['linux-x64'];}],
 ];
 test.each(M)('cld14Decision refuses a block with %s, with CLD14_BLOCK_INVALID and no TypeError',async(_,mut)=>{const b=await good();mut(b);invalid(()=>cld14Decision(b));});
 test.each(M)('qualifyA2Structure refuses the same block (%s): the gate is never tested from it',async(_,mut)=>{
  const b=await good();mut(b);
  const ids=(SUITES_A2 as {id:string}[]).map(s=>s.id),suites=ids.map(id=>({id,exitCode:0,result:{summary:{passed:1,failed:0,skipped:0}}}));
  invalid(()=>qualifyA2Structure({suites,jointGate:'tested',cld14:b}));
 });
 test('a block that is not an object (null, array, string, number) is refused by both',async()=>{
  const ids=(SUITES_A2 as {id:string}[]).map(s=>s.id),suites=ids.map(id=>({id,exitCode:0,result:{summary:{passed:1,failed:0,skipped:0}}}));
  for(const b of [null,[],'tested',5,true]){invalid(()=>cld14Decision(b));invalid(()=>qualifyA2Structure({suites,jointGate:'tested',cld14:b}));}
 });
 test('a block the reader built is accepted by the decision, for the real shapes: tested, failed (P1, discrete, diverged), not_run (refused replay, refused trace)',async()=>{
  const ok=async(o:any)=>cld14Decision((await read(build(o))).block).status;
  expect(await ok({})).toBe('tested');
  expect(await ok({rows:(n:string,rows:any[])=>n==='c'?rows.map(r=>r.tick===9?{...r,qRad:[1,0,0,0,0,0]}:r):rows})).toBe('failed');
  expect(await ok({rows:(n:string,rows:any[])=>n==='c'?rows.map(r=>({...r,propM:null,propsEqual:false})):rows})).toBe('failed');
  expect(await ok({replayExit:{c:'1'},result:(n:string,x:any)=>n==='c'?diverged(x):x})).toBe('failed');
  expect(await ok({replayExit:{c:'2'}})).toBe('not_run');
  expect(await ok({replayExit:{a:'1',b:'2'},result:(n:string,x:any)=>n==='a'?diverged(x):x})).toBe('tested'); // A and B are diagnostic
 });
 test('verify path: the stored block is never trusted; the reader recomputes it from the copied evidence, so any change to the stored block, nested accepted included, is a mismatch',async()=>{
  const e=build(),out=tmp();mkdirSync(join(out,'inputs'),{recursive:true});
  const bound=await bindCld14ForRecord(out,{native:e.dir},e.source);expect(bound.issues).toEqual([]);
  const m:any={stage:'a2',cld14:bound.block};
  expect((await checkCld14Record(out,m,SRC)).issues).toEqual([]);
  for(const f of [(b:any)=>{b.accepted=true;},(b:any)=>{b.deviation.c.accepted=true;},(b:any)=>{b.run.id='1';},(b:any)=>{b.run.attempt=2;},(b:any)=>{b.image.id='sha256:'+'0'.repeat(64);},(b:any)=>{b.lock.recordC.manifestSha256='0'.repeat(64);},(b:any)=>{delete b.lock;},(b:any)=>{delete b.deviation.c;},(b:any)=>{b.source=['x'];}]){
   const forged=JSON.parse(JSON.stringify(m));f(forged.cld14);const r=await checkCld14Record(out,forged,SRC);expect(r.issues).toEqual(['A2_CLD14_BLOCK_MISMATCH']);expect(r.block).toEqual(bound.block); // the recomputed block, which qualifies the record again
  }
  for(const bad of [null,[],'x',5,true,{}]){const r=await checkCld14Record(out,{...m,cld14:bad},SRC);expect(r.issues).toEqual(['A2_CLD14_BLOCK_MISMATCH']);}
  const gone=await checkCld14Record(out,{stage:'a2'},SRC);expect(gone.issues).toEqual(['A2_CLD14_UNDECLARED']);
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
