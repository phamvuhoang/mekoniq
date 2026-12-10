// A1 Task 2: the kinematic oracle tool is an engineer tool outside the runtime, installed from a hashed lock, and blocked (never passing) without its engines.
import {expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {existsSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
// @ts-expect-error plain ESM script without declarations
import {WORKERS} from '../../scripts/bootstrap-portable-simulation.mjs';
import {PORTABLE_TOOL_PATHS} from '../../scripts/native-sim/tool-identity.mjs';

const root=resolve('.'),tool=join(root,'robotics/arm-analysis'),tmp=mkdtempSync(join(tmpdir(),'armkin-'));
const run=(out:string)=>spawnSync('python3',['-B','-E','-s','-m','arm_analysis','oracle','--input',join(tmp,'input.json'),'--out',out],{cwd:tool,encoding:'utf8'});
const engines=spawnSync('python3',['-B','-E','-s','-c','import pinocchio,mujoco']).status===0;

test('the bootstrap knows the tool and its venv',()=>{expect(WORKERS.armkin).toEqual({dir:'robotics/arm-analysis',venv:'.venv-armkin'});});
test('CI verify provisions every worker venv from its lock before the unit run: unit and integration reach all of them, and a missing one is not_run or blocked',()=>{
 const ci=readFileSync('.github/workflows/ci.yml','utf8'),verify=ci.slice(ci.indexOf('\n  verify:'),ci.indexOf('\n  macos-engines:')),unit=verify.indexOf('pnpm test:unit');
 const boots=[...verify.matchAll(/^\s+(?:- run: )?node scripts\/bootstrap-portable-simulation\.mjs ([a-z ]+)$/gm)];
 expect(unit).toBeGreaterThan(0);expect(boots.length).toBeGreaterThan(0);
 for(const b of boots)expect(b.index,b[0]).toBeLessThan(unit);
 expect(boots.flatMap(b=>b[1]!.trim().split(/\s+/)).sort()).toEqual(Object.keys(WORKERS).sort());
});
test('the tool is outside the portable closure, the runtime export and the image',()=>{
 expect((PORTABLE_TOOL_PATHS as string[]).some(p=>p.startsWith('robotics/arm-analysis'))).toBe(false);
 for(const f of ['scripts/export-lab-runtime.mjs','deploy/lab-runtime/Dockerfile','deploy/lab-runtime/build.sh'])expect(readFileSync(join(root,f),'utf8')).not.toContain('arm-analysis');
});
test('the lock pins both engines with hashes',()=>{
 const lock=readFileSync(join(tool,'requirements.lock'),'utf8');
 expect(lock).toMatch(/^pin==4\.1\.0 \\\n\s+--hash=sha256:/m);expect(lock).toMatch(/^mujoco==3\.17\.0 \\\n\s+--hash=sha256:/m);
});
// skipped only on a machine whose own python3 already has both engines: there the blocked path cannot be reached this way
test.skipIf(engines)('an interpreter without the engines answers blocked and writes nothing',()=>{
 const out=join(tmp,'out.json'),r=run(out);
 expect(r.status,r.stderr).toBe(2);expect(JSON.parse(r.stdout.trim())).toMatchObject({status:'blocked',code:'ARMKIN_IMPORT_FAILED'});expect(existsSync(out)).toBe(false);
});
test('an existing --out is never overwritten',()=>{
 const out=join(tmp,'there.json');writeFileSync(out,'keep');const r=run(out);
 expect(r.status,r.stderr).toBe(2);expect(JSON.parse(r.stdout.trim())).toMatchObject({status:'blocked',code:'OUT_EXISTS'});expect(readFileSync(out,'utf8')).toBe('keep');
});
