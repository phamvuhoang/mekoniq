// A1 Task 3 (KIN01, KIN02): Pinocchio, MuJoCo on the compiler's own MJCF and the runtime's TypeScript agree. Without .venv-armkin every test is skipped: not_run, never a pass.
import {afterAll,beforeAll,describe,expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import Ajv from 'ajv';

const python=resolve('.venv-armkin/bin/python'),tool=resolve('robotics/arm-analysis');
const oracle=(out:string,extra:string[]=[])=>spawnSync(process.execPath,['scripts/lab-arm.mjs','oracle','--out',out,...extra],{encoding:'utf8',timeout:300_000});
type Row={id:string;pair:string;maxAbs:number;tolerance:number;ok:boolean;configuration:string|null};
type Doc={conclusion:string;mutation:string|null;accepted:boolean;calibration:string;configurations:number;toleranceAbs:number;quantities:Row[];inputs:Record<string,string>};
const read=(out:string)=>JSON.parse(readFileSync(join(out,'kinematic-oracle-v1.json'),'utf8')) as Doc;
const EXPECTED_ROWS=[...['flangePose','tcpPose','gravity','gravityPayload'].flatMap(q=>['pinocchio_mujoco','ts_pinocchio','ts_mujoco'].map(p=>`${q}:${p}`)),
 'flangeJacobian:pinocchio_mujoco','massMatrix:pinocchio_mujoco','flangePositionDh:tsdh_mujoco','tcpPositionDh:tsdh_mujoco','gravityConstant:ts_mujoco'].sort();

describe.skipIf(!existsSync(python))('the three-sided oracle on the real engines',()=>{
 let out='',run:ReturnType<typeof oracle>;
 beforeAll(async()=>{out=await mkdtemp(join(tmpdir(),'arm-oracle-'));run=oracle(out);},320_000);
 afterAll(async()=>{await rm(out,{recursive:true,force:true});});

 test('KIN01+KIN02: every quantity agrees on the compiler output',()=>{
  expect(run.status,run.stdout+run.stderr).toBe(0);const d=read(out);expect(d.conclusion).toBe('pass');expect(d.mutation).toBeNull();
  expect(d.quantities.map(q=>`${q.id}:${q.pair}`).sort()).toEqual(EXPECTED_ROWS);
  for(const q of d.quantities){expect(q.maxAbs,`${q.id}:${q.pair}`).toBeLessThanOrEqual(q.tolerance);expect(q.tolerance,`${q.id}:${q.pair}`).toBe(q.id==='gravityConstant'?0:q.id.endsWith('Dh')?1e-5:1e-9);}
  expect(d.inputs.mjcfSha256).toMatch(/^[0-9a-f]{64}$/);expect(d.accepted).toBe(false);expect(d.calibration).toBe('not_calibrated');expect(d.configurations).toBeGreaterThan(20);
 });
 test('the output validates against its schema',()=>{
  const check=new Ajv({allErrors:true,strict:true,allowUnionTypes:true}).compile(JSON.parse(readFileSync(join(tool,'schemas/kinematic-oracle-v1.schema.json'),'utf8')) as object);
  expect(check(read(out)),JSON.stringify(check.errors)).toBe(true);
  expect(check({...read(out),toleranceAbs:1e-3})).toBe(false);
 });
 test('an existing output is not overwritten',()=>{
  const before=readFileSync(join(out,'kinematic-oracle-v1.json')),r=oracle(out);expect(r.status).toBe(2);expect(r.stdout).toContain('OUT_EXISTS');expect(readFileSync(join(out,'kinematic-oracle-v1.json'))).toEqual(before);
 });
 test.each([['another component digest',{componentSha256:'0'.repeat(64)}],['no configurations',{configurations:[]}],['a loosened tolerance',{toleranceAbs:1e-3}]])('the tool refuses an input with %s',(_,change)=>{
  const input=join(out,'tampered.json'),result=join(out,'tampered-out.json');
  writeFileSync(input,JSON.stringify({...JSON.parse(readFileSync(join(out,'oracle-input.json'),'utf8')) as object,...change}));
  const r=spawnSync(python,['-B','-E','-s','-m','arm_analysis','oracle','--input',input,'--out',result],{cwd:tool,encoding:'utf8',timeout:120_000});
  expect(r.status,r.stderr).toBe(2);expect(r.stdout).toContain('ORACLE_INPUT_MISMATCH');expect(existsSync(result)).toBe(false);
 });
});
