// A1 Task 8: `lab-arm.mjs check | feasibility | verify --report` (exit 0 pass, 1 a station not reachable or a regeneration mismatch, 2 refused or misused).
import {afterEach,expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const fixture=resolve('robotics/simulation-mujoco/fixtures/coffee-bar-cell-v1/layout.json'),sample=resolve('apps/lab/public/samples/arm-task/arm-task-report.json');
const dirs:string[]=[],tmp=async()=>{const d=await mkdtemp(join(tmpdir(),'arm-cli-'));dirs.push(d);return d;};
afterEach(async()=>{for(const d of dirs.splice(0))await rm(d,{recursive:true,force:true});});
const cli=(...args:string[])=>spawnSync(process.execPath,[resolve('scripts/lab-arm.mjs'),...args],{encoding:'utf8',timeout:120_000});
const write=async(name:string,v:unknown)=>{const d=await tmp(),p=join(d,name);writeFileSync(p,typeof v==='string'?v:JSON.stringify(v));return p;};
const fx=()=>JSON.parse(readFileSync(fixture,'utf8'));

test('feasibility writes a report that verify regenerates byte for byte',async()=>{
 const out=join(await tmp(),'r'),r=cli('feasibility','--layout',fixture,'--out',out);expect(r.status,r.stderr).toBe(0);
 for(const f of ['report.json','inputs/layout.json','inputs/policy.json'])expect(existsSync(join(out,f)),f).toBe(true);
 const report=JSON.parse(readFileSync(join(out,'report.json'),'utf8'));expect(report.stations.map((s:{verdict:string})=>s.verdict)).toEqual(['reachable','reachable']);expect(report.comparison).toBeNull();
 const v=cli('verify','--report',out);expect(v.status,v.stdout+v.stderr).toBe(0);
});
test('a simulated MJ-ARM-PP01 report is compared and kept beside the inputs',async()=>{
 const out=join(await tmp(),'r'),r=cli('feasibility','--layout',fixture,'--simulated-report',sample,'--out',out);expect(r.status,r.stderr).toBe(0);
 const report=JSON.parse(readFileSync(join(out,'report.json'),'utf8'));expect(report.comparison).toMatchObject({scenarioId:'MJ-ARM-PP01',simulatedCycleTicks:645,threshold:{value:null,chosenAfterData:true},within:null});
 expect(readFileSync(join(out,'inputs/simulated-report.json'))).toEqual(readFileSync(sample));expect(cli('verify','--report',out).status).toBe(0);
});
test('verify catches an edited report',async()=>{
 const out=join(await tmp(),'r');expect(cli('feasibility','--layout',fixture,'--out',out).status).toBe(0);
 const p=join(out,'report.json'),d=JSON.parse(readFileSync(p,'utf8'));d.cycle.ticks+=1;writeFileSync(p,JSON.stringify(d,null,2)+'\n');
 const v=cli('verify','--report',out);expect(v.status).toBe(1);expect(v.stdout).toContain('REGENERATION_MISMATCH');
});
test('a layout with an unreachable station exits 1 and still writes the report',async()=>{
 const d=fx();delete d.digest;d.stations[0].tcp.position=[1.2,0,0.3];
 const out=join(await tmp(),'r'),r=cli('feasibility','--layout',await write('far.json',d),'--out',out);expect(r.status).toBe(1);
 expect(JSON.parse(readFileSync(join(out,'report.json'),'utf8')).stations[0].verdict).toBe('unreachable');
});
test('check refuses a bad layout with its problems and exit 2, and passes the fixture',async()=>{
 expect(cli('check','--layout',fixture).status).toBe(0);
 const d=fx();d.stations[0].tcp.quaternionXyzw=[0,0,0,2];delete d.digest;
 const r=cli('check','--layout',await write('bad.json',d));expect(r.status).toBe(2);expect(r.stdout).toContain('ARM_CELL_QUATERNION_INVALID /stations/0/tcp/quaternionXyzw');
 const big=cli('check','--layout',await write('big.json','{"x":"'+'x'.repeat(300*1024)+'"}'));expect(big.status).toBe(2);expect(big.stdout).toContain('ARM_CELL_LIMIT');
});
test('feasibility refuses an output that is not empty, a policy that is not sealed, and a run of another scenario',async()=>{
 const used=await tmp();writeFileSync(join(used,'x'),'');expect(cli('feasibility','--layout',fixture,'--out',used).stdout).toContain('OUT_NOT_EMPTY');
 const p=JSON.parse(readFileSync(resolve('robotics/simulation-mujoco/fixtures/coffee-bar-cell-v1/arm-feasibility-policy-v1.json'),'utf8'));p.marginal.clearanceM.value=0.5;
 const bad=cli('feasibility','--layout',fixture,'--policy',await write('p.json',p),'--out',join(await tmp(),'r'));expect(bad.status).toBe(2);expect(bad.stdout).toContain('ARM_FEASIBILITY_POLICY_INVALID');
 const s=JSON.parse(readFileSync(sample,'utf8'));s.scenario.id='ARM-PP01';
 const other=cli('feasibility','--layout',fixture,'--simulated-report',await write('s.json',s),'--out',join(await tmp(),'r'));expect(other.status).toBe(2);expect(other.stdout).toContain('SIMULATED_RUN_MISMATCH');
});
test('usage errors exit 2',()=>{expect(cli('feasibility','--layout',fixture).status).toBe(2);expect(cli('verify').status).toBe(2);expect(cli('nope').status).toBe(2);});
test('review: a via no IK reaches exits 1, not 0',async()=>{
 const d=fx();delete d.digest;d.via[0].tcp.position=[2,0,0.3];
 const out=join(await tmp(),'r'),r=cli('feasibility','--layout',await write('via.json',d),'--out',out);expect(r.status).toBe(1);
 expect(JSON.parse(readFileSync(join(out,'report.json'),'utf8')).cycle.complete).toBe(false);
});
