import {expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
// @ts-expect-error plain .mjs without types
import {WORKERS} from '../../scripts/bootstrap-portable-simulation.mjs';
// @ts-expect-error plain .mjs without types
import {PORTABLE_TOOL_PATHS} from '../../scripts/native-sim/tool-identity.mjs';

test('the bootstrap knows the tool and its venv',()=>{expect(WORKERS.cad).toEqual({dir:'robotics/cad-intake',venv:'.venv-cad'});});
test('the tool is outside the portable closure, the runtime export and the image',()=>{
 expect((PORTABLE_TOOL_PATHS as string[]).some(p=>p.startsWith('robotics/cad-intake'))).toBe(false);
 for(const f of ['scripts/export-lab-runtime.mjs','deploy/lab-runtime/Dockerfile','deploy/lab-runtime/build.sh'])expect(readFileSync(f,'utf8')).not.toContain('cad-intake');
});
test('the lock pins the kernel with hashes',()=>{
 const lock=readFileSync('robotics/cad-intake/requirements.lock','utf8');
 expect(lock).toMatch(/^cadquery==2\.8\.0 \\\n\s+--hash=sha256:/m);expect(lock).toMatch(/^cadquery-ocp==7\.9\.3\.1\.1 \\\n\s+--hash=sha256:/m);
});
const python3=spawnSync('python3',['-B','-E','-s','-c','import cadquery']);
test.skipIf(python3.status===0)('an interpreter without the kernel answers blocked',()=>{
 const step=join(mkdtempSync(join(tmpdir(),'cad-tool-')),'x.step');writeFileSync(step,'x');
 const r=spawnSync('python3',['-B','-E','-s','-m','cad_intake','measure','--step',resolve(step)],{cwd:'robotics/cad-intake',encoding:'utf8'});
 expect(r.status,r.stderr).toBe(2);expect(JSON.parse(r.stdout)).toEqual({status:'blocked',code:'CAD_IMPORT_FAILED'});
});
test('CI has a job that installs the measuring tool from its lock with hashes and runs its tests',()=>{const ci=readFileSync('.github/workflows/ci.yml','utf8');expect(ci).toMatch(/cad-intake:/);expect(ci).toContain('--require-hashes -r robotics/cad-intake/requirements.lock');expect(ci).toContain('-p no:cacheprovider');});
test('no CI step runs a CAD source script',()=>{expect(readFileSync('.github/workflows/ci.yml','utf8')).not.toMatch(/fixtures\/serve-cad-poc-v1\/cad\/.*\.py/);});
