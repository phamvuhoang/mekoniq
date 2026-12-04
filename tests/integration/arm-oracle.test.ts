// A1 (KIN01 to KIN04): Pinocchio, MuJoCo on the compiler's own MJCF and the runtime's TypeScript agree, and a wrong model or an old output is not a pass. Without .venv-armkin every test is skipped: not_run, never a pass.
import {afterAll,beforeAll,describe,expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {cpSync,existsSync,readFileSync,writeFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import Ajv from 'ajv';

const python=resolve('.venv-armkin/bin/python'),tool=resolve('robotics/arm-analysis');
const oracle=(out:string,extra:string[]=[])=>spawnSync(process.execPath,['scripts/lab-arm.mjs','oracle','--out',out,...extra],{encoding:'utf8',timeout:300_000});
type Row={id:string;pair:string;maxAbs:number;tolerance:number;ok:boolean;configuration:string|null};
type Compared={configurations:unknown[];payload:{massKg:number};toolM:number[];gravityMps2:number};
type Input={configurations:{id:string;q:number[];ts:{dh:{flangePositionM:number[]}}}[]};
type Doc={compared:Compared;dhToleranceM:number;dhToleranceRad:number;conclusion:string;mutation:string|null;accepted:boolean;calibration:string;configurations:number;toleranceAbs:number;quantities:Row[];inputs:Record<string,string>};
const read=(out:string)=>JSON.parse(readFileSync(join(out,'kinematic-oracle-v1.json'),'utf8')) as Doc;
const EXPECTED_ROWS=[...['flangePose','tcpPose','gravity','gravityPayload'].flatMap(q=>['pinocchio_mujoco','ts_pinocchio','ts_mujoco'].map(p=>`${q}:${p}`)),
 'flangeJacobian:pinocchio_mujoco','massMatrix:pinocchio_mujoco','flangePositionDh:tsdh_mujoco','tcpPositionDh:tsdh_mujoco','flangeRotationDh:tsdh_mujoco','gravityConstant:ts_mujoco'].sort();

describe.skipIf(!existsSync(python))('the three-sided oracle on the real engines',()=>{
 let out='',run:ReturnType<typeof oracle>;
 beforeAll(async()=>{out=await mkdtemp(join(tmpdir(),'arm-oracle-'));run=oracle(out);},320_000);
 const made:string[]=[],runs=new Map<string,{out:string;r:ReturnType<typeof oracle>}>();
 const fresh=async()=>{const d=await mkdtemp(join(tmpdir(),'arm-oracle-'));made.push(d);return d;};
 const mutated=async(name:string)=>{let hit=runs.get(name);if(!hit){const dir=await fresh();runs.set(name,hit={out:dir,r:oracle(dir,['--mutate',name])});}return hit;};
 const verify=(dir:string)=>spawnSync(process.execPath,['scripts/lab-arm.mjs','verify','--oracle',dir],{encoding:'utf8',timeout:120_000});
 /** A copy of the passing output with one field changed. */
 const edited=async(change:(d:Doc)=>void)=>{const dir=await fresh(),d=read(out);change(d);writeFileSync(join(dir,'kinematic-oracle-v1.json'),JSON.stringify(d));return dir;};
 afterAll(async()=>{for(const d of [out,...made])await rm(d,{recursive:true,force:true});});

 test('KIN01+KIN02: every quantity agrees on the compiler output',()=>{
  expect(run.status,run.stdout+run.stderr).toBe(0);const d=read(out);expect(d.conclusion).toBe('pass');expect(d.mutation).toBeNull();
  expect(d.quantities.map(q=>`${q.id}:${q.pair}`).sort()).toEqual(EXPECTED_ROWS);
  for(const q of d.quantities){expect(q.maxAbs,`${q.id}:${q.pair}`).toBeLessThanOrEqual(q.tolerance);expect(q.tolerance,`${q.id}:${q.pair}`).toBe(q.id==='gravityConstant'?0:q.id==='flangeRotationDh'?2e-5:q.id.endsWith('Dh')?1e-5:1e-9);}
  expect(d.inputs.mjcfSha256).toMatch(/^[0-9a-f]{64}$/);expect(d.accepted).toBe(false);expect(d.calibration).toBe('not_calibrated');expect(d.configurations).toBeGreaterThan(20);
 });
 test('the D-H orientation row measures the vendor rounding, not zero',()=>{
  const d=read(out),row=d.quantities.find(q=>q.id==='flangeRotationDh')!;expect(row.pair).toBe('tsdh_mujoco');expect(row.tolerance).toBe(2e-5);expect(d.dhToleranceRad).toBe(2e-5);
  // a row that is always zero compares the vendor chain with itself
  expect(row.maxAbs).toBeLessThanOrEqual(2e-5);expect(row.maxAbs).toBeGreaterThan(1e-6);
 });
 test('the output validates against its schema',()=>{
  const check=new Ajv({allErrors:true,strict:true,allowUnionTypes:true}).compile(JSON.parse(readFileSync(join(tool,'schemas/kinematic-oracle-v1.schema.json'),'utf8')) as object);
  expect(check(read(out)),JSON.stringify(check.errors)).toBe(true);
  expect(check({...read(out),toleranceAbs:1e-3})).toBe(false);
 });
 test.each([['armature','massMatrix'],['axis','flangePose'],['payload','gravityPayload']])('KIN03: mutation %s is caught on %s',async(mutate,quantity)=>{
  const {out:dir,r}=await mutated(mutate);expect(r.status,r.stdout+r.stderr).toBe(1);const d=read(dir);
  expect(d.conclusion).toBe('fail');expect(d.mutation).toBe(mutate);expect(d.quantities.filter(q=>!q.ok&&q.pair==='pinocchio_mujoco').map(q=>q.id)).toContain(quantity);
 });
 test('KIN03: dropping the armature shifts the mass diagonal by the fixture value',async()=>{expect(read((await mutated('armature')).out).quantities.find(q=>q.id==='massMatrix')!.maxAbs).toBeCloseTo(0.1,9);});
 test('KIN04: a second run on this machine writes the same bytes',async()=>{
  const again=await fresh(),r=oracle(again);expect(r.status,r.stdout+r.stderr).toBe(0);
  expect(readFileSync(join(again,'kinematic-oracle-v1.json'),'utf8')).toBe(readFileSync(join(out,'kinematic-oracle-v1.json'),'utf8'));
 });
 test('KIN04: the lock digest follows the lock bytes',async()=>{
  const copy=await fresh(),result=join(copy,'out.json');cpSync(tool,join(copy,'tool'),{recursive:true});
  writeFileSync(join(copy,'tool/requirements.lock'),readFileSync(join(tool,'requirements.lock'),'utf8')+'# one more line\n');
  const r=spawnSync(python,['-B','-E','-s','-m','arm_analysis','oracle','--input',join(out,'oracle-input.json'),'--out',result],{cwd:join(copy,'tool'),encoding:'utf8',timeout:120_000});
  expect(r.status,r.stderr).toBe(0);expect((JSON.parse(readFileSync(result,'utf8')) as Doc).inputs.lockSha256).not.toBe(read(out).inputs.lockSha256);
 });
 test('the passing output verifies against the bytes of this tree',()=>{const r=verify(out);expect(r.status,r.stdout+r.stderr).toBe(0);expect(r.stdout).toContain('"status":"pass"');});
 test.each(['componentSha256','physicsSha256','sceneDigest','mjcfSha256','lockSha256'])('review focus 4: an output with another %s is stale, not a pass',async(field)=>{
  const r=verify(await edited(d=>{d.inputs[field]='0'.repeat(64);}));expect(r.status,r.stdout+r.stderr).toBe(1);expect(r.stdout.trim()).toBe(`ORACLE_STALE ${field}`);
 });
 /** The tool itself on an edited copy of the passing run's input: it passes, but it did not compare what this tree asks. */
 const rerun=async(change:(i:Input)=>void)=>{
  const dir=await fresh(),input=JSON.parse(readFileSync(join(out,'oracle-input.json'),'utf8')) as Input;change(input);writeFileSync(join(dir,'input.json'),JSON.stringify(input));
  const r=spawnSync(python,['-B','-E','-s','-m','arm_analysis','oracle','--input',join(dir,'input.json'),'--out',join(dir,'kinematic-oracle-v1.json')],{cwd:tool,encoding:'utf8',timeout:120_000});
  expect(r.status,r.stdout+r.stderr).toBe(0);return verify(dir);
 };
 test.each<[string,(i:Input)=>void]>([
  ['that compared one configuration only',i=>{i.configurations.length=1;}],
  ['from before a waypoint moved',i=>{const k=i.configurations.findIndex(c=>c.id==='cell/high');i.configurations[k]={...i.configurations[0]!,id:'cell/high'};}],
  ['from before the TypeScript numbers changed',i=>{i.configurations[0]!.ts.dh.flangePositionM[0]!+=1e-7;}],
 ])('review focus 4: an output %s is stale',async(_,change)=>{const r=await rerun(change);expect(r.status,r.stdout+r.stderr).toBe(1);expect(r.stdout.trim()).toBe('ORACLE_STALE configurations');});
 test.each<[string,(d:Doc)=>void]>([['toolM',d=>{d.compared.toolM=[0,0,0.17];}],['payload',d=>{d.compared.payload.massKg=0.5;}],['gravityMps2',d=>{d.compared.gravityMps2=9.8;}],['dhToleranceM',d=>{d.dhToleranceM=9e-6;}],['dhToleranceRad',d=>{d.dhToleranceRad=1.5e-5;}]])(
  'review focus 4: an output with another %s is stale',async(field,change)=>{const r=verify(await edited(change));expect(r.status,r.stdout+r.stderr).toBe(1);expect(r.stdout.trim()).toBe(`ORACLE_STALE ${field}`);});
 test('a mutated output never verifies',async()=>{const r=verify((await mutated('axis')).out);expect(r.status).toBe(1);expect(r.stdout).toContain('ORACLE_NOT_PASS');});
 test('an existing output is not overwritten',()=>{
  const before=readFileSync(join(out,'kinematic-oracle-v1.json')),r=oracle(out);expect(r.status).toBe(2);expect(r.stdout).toContain('OUT_EXISTS');expect(readFileSync(join(out,'kinematic-oracle-v1.json'))).toEqual(before);
 });
 // an unexpected error is blocked, not a mismatch (TA-18): the route record reads the exit code
 test.each<[string,(text:string)=>string]>([
  ['a NaN among the TypeScript numbers',t=>t.replace(/"gravityNm":\[[^,]+,/,'"gravityNm":[NaN,')],
  ['a configuration without its TypeScript side',t=>t.replace('"ts":','"was":')],
 ])('%s is ORACLE_CRASHED and leaves no file',async(_,change)=>{
  const dir=await fresh(),input=join(dir,'input.json'),result=join(dir,'out.json'),text=readFileSync(join(out,'oracle-input.json'),'utf8');
  expect(change(text)).not.toBe(text);writeFileSync(input,change(text));
  const r=spawnSync(python,['-B','-E','-s','-m','arm_analysis','oracle','--input',input,'--out',result],{cwd:tool,encoding:'utf8',timeout:120_000});
  expect(r.status,r.stdout+r.stderr).toBe(2);expect(JSON.parse(r.stdout.trim())).toMatchObject({status:'blocked',code:'ORACLE_CRASHED'});expect(existsSync(result)).toBe(false);
 });
 test.each<[string,(dir:string)=>{result:string;limit:string}]>([
  ['that cannot be created',dir=>({result:join(dir,'no-such-directory','out.json'),limit:'unlimited'})],
  ['that stops halfway',dir=>({result:join(dir,'out.json'),limit:'1'})],
 ])('an --out %s is ORACLE_CRASHED and leaves no file',async(_,make)=>{
  const dir=await fresh(),{result,limit}=make(dir);
  // ulimit -f: a real short write (CPython ignores SIGXFSZ, so it is an OSError)
  const r=spawnSync('/bin/sh',['-c',`ulimit -f ${limit} && exec "$@"`,'sh',python,'-B','-E','-s','-m','arm_analysis','oracle','--input',join(out,'oracle-input.json'),'--out',result],{cwd:tool,encoding:'utf8',timeout:120_000});
  expect(r.status,r.stdout+r.stderr).toBe(2);expect(r.stdout).toContain('ORACLE_CRASHED');expect(existsSync(result)).toBe(false);
 });
 test.each([['another component digest',{componentSha256:'0'.repeat(64)}],['no configurations',{configurations:[]}],['a loosened tolerance',{toleranceAbs:1e-3}]])('the tool refuses an input with %s',(_,change)=>{
  const input=join(out,'tampered.json'),result=join(out,'tampered-out.json');
  writeFileSync(input,JSON.stringify({...JSON.parse(readFileSync(join(out,'oracle-input.json'),'utf8')) as object,...change}));
  const r=spawnSync(python,['-B','-E','-s','-m','arm_analysis','oracle','--input',input,'--out',result],{cwd:tool,encoding:'utf8',timeout:120_000});
  expect(r.status,r.stderr).toBe(2);expect(r.stdout).toContain('ORACLE_INPUT_MISMATCH');expect(existsSync(result)).toBe(false);
 });
});
