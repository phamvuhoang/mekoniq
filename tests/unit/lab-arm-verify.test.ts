// A1 Task 4 (KIN04): what `lab-arm.mjs verify --oracle` refuses before it needs any engine, and the blocked answer of a tree without the oracle's venv.
import {afterEach,expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {copyFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const dirs:string[]=[],tmp=async()=>{const d=await mkdtemp(join(tmpdir(),'arm-verify-'));dirs.push(d);return d;};
afterEach(async()=>{for(const d of dirs.splice(0))await rm(d,{recursive:true,force:true});});
const lab=(args:string[],script=resolve('scripts/lab-arm.mjs'))=>spawnSync(process.execPath,[script,...args],{encoding:'utf8',timeout:60_000});
const H='a'.repeat(64),PAIRS=['pinocchio_mujoco','ts_pinocchio','ts_mujoco'];
const rows=()=>[...['flangePose','tcpPose','gravity','gravityPayload'].flatMap(id=>PAIRS.map(pair=>({id,pair,tolerance:1e-9}))),{id:'flangeJacobian',pair:'pinocchio_mujoco',tolerance:1e-9},{id:'massMatrix',pair:'pinocchio_mujoco',tolerance:1e-9},
 {id:'flangePositionDh',pair:'tsdh_mujoco',tolerance:1e-5},{id:'tcpPositionDh',pair:'tsdh_mujoco',tolerance:1e-5},{id:'flangeRotationDh',pair:'tsdh_mujoco',tolerance:2e-5},{id:'gravityConstant',pair:'ts_mujoco',tolerance:0}].map(r=>({...r,unit:'m',maxAbs:0,configuration:null,ok:true}));
const doc=()=>({schemaVersion:1,documentType:'kinematic-oracle',accepted:false,calibration:'not_calibrated',inputs:{componentSha256:H,physicsSha256:H,sceneDigest:H,mjcfSha256:H,lockSha256:H},
 tool:{name:'arm_analysis',version:'1',python:'3.11',pinocchio:'4.1.0',mujoco:'3.17.0',numpy:'2'},toleranceAbs:1e-9,dhToleranceM:1e-5,dhToleranceRad:2e-5,configurations:29,compared:{configurations:[{id:'x',q:[0,0,0,0,0,0],ts:{}}],payload:{massKg:0.32,comInToolM:[0,0,0]},toolM:[0,0,0.172],gravityMps2:9.81},mutation:null as string|null,quantities:rows(),conclusion:'pass',limits:'x'});
const verify=async(d:unknown)=>{const dir=await tmp();writeFileSync(join(dir,'kinematic-oracle-v1.json'),JSON.stringify(d));return lab(['verify','--oracle',dir]);};

test.each<[string,(d:ReturnType<typeof doc>)=>void]>([
 ['a mutated run',d=>{d.mutation='axis';}],
 ['a failed conclusion',d=>{d.conclusion='fail';}],
 ['a row beyond its tolerance under a passing conclusion',d=>{d.quantities[0]!.maxAbs=1;}],
 ['a row marked not ok',d=>{d.quantities[0]!.ok=false;}],
 ['a loosened row tolerance',d=>{d.quantities[0]!.tolerance=1e-6;}],
 ['a loosened D-H position tolerance',d=>{d.quantities.find(q=>q.id==='flangePositionDh')!.tolerance=2e-5;}],
 ['a quantity listed twice in place of another',d=>{d.quantities[1]={...d.quantities[0]!};}],
 // eighteen different rows are not enough: they have to be the eighteen the spec compares
 ['the mass matrix compared by another pair',d=>{d.quantities.find(q=>q.id==='massMatrix')!.pair='ts_mujoco';}],
 ['the D-H orientation row compared by another pair',d=>{d.quantities.find(q=>q.id==='flangeRotationDh')!.pair='pinocchio_mujoco';}],
 ['gravity of the constant compared by another pair',d=>{d.quantities.find(q=>q.id==='gravityConstant')!.pair='pinocchio_mujoco';}],
])('%s is ORACLE_NOT_PASS',async(_,change)=>{const d=doc();change(d);const r=await verify(d);expect(r.status,r.stdout+r.stderr).toBe(1);expect(r.stdout).toContain('ORACLE_NOT_PASS');});
// the orientation row is capped at 2e-5 rad, not at the position rows' 1e-5: the document passes the row checks and goes on to the bytes (blocked or stale, never NOT_PASS)
test('the D-H orientation row may use its own tolerance',async()=>{const r=await verify(doc());expect(r.stdout,r.stderr).not.toMatch(/ORACLE_NOT_PASS|ORACLE_SCHEMA_INVALID/);});
test('an orientation tolerance above 2e-5 rad is refused by the schema',async()=>{const d=doc();d.quantities.find(q=>q.id==='flangeRotationDh')!.tolerance=2.1e-5;const r=await verify(d);expect(r.status,r.stdout+r.stderr).toBe(1);expect(r.stdout).toContain('ORACLE_SCHEMA_INVALID');});
test('a document the schema refuses is not read further',async()=>{const r=await verify({...doc(),accepted:true});expect(r.status,r.stdout+r.stderr).toBe(1);expect(r.stdout).toContain('ORACLE_SCHEMA_INVALID');});
test('no output is blocked, not a pass',async()=>{const r=lab(['verify','--oracle',await tmp()]);expect(r.status).toBe(2);expect(r.stdout).toContain('ORACLE_OUTPUT_UNREADABLE');});
test('KIN04: without the venv the command is blocked',async()=>{
 const root=await tmp();mkdirSync(join(root,'scripts'));copyFileSync(resolve('scripts/lab-arm.mjs'),join(root,'scripts/lab-arm.mjs'));
 const r=lab(['oracle','--out',join(root,'out')],join(root,'scripts/lab-arm.mjs'));expect(r.status,r.stderr).toBe(2);expect(r.stdout).toContain('ARMKIN_VENV_MISSING');
});
