#!/usr/bin/env node
// Arm cell analysis, offline (A1, spec MKQ-ENG-A1-01).
//   node scripts/lab-arm.mjs oracle --out DIR     three-sided kinematic and dynamic oracle on the compiler output: 0 pass, 1 mismatch, 2 blocked (needs .venv-armkin: node scripts/bootstrap-portable-simulation.mjs armkin)
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const usage=(m)=>{console.error(`${m}\nusage: lab-arm.mjs oracle --out DIR [--mutate armature|axis|payload]`);process.exit(2);};
const blocked=(code,detail)=>{console.log(JSON.stringify({status:'blocked',code,...detail?{detail}:{}}));process.exit(2);};
const [command,...args]=process.argv.slice(2),o={};
for(let i=0;i<args.length;i+=2){
 const a=args[i],v=args[i+1];
 if(!['--out','--mutate'].includes(a)||!v||v.startsWith('--')||Object.hasOwn(o,a.slice(2)))usage(`BAD_ARGUMENT:${a}`);
 o[a.slice(2)]=v;
}
if(command!=='oracle')usage(`UNKNOWN_COMMAND:${command??''}`);
if(!o.out)usage('OUT_REQUIRED');
const out=resolve(o.out),result=join(out,'kinematic-oracle-v1.json'),input=join(out,'oracle-input.json'),python=join(root,'.venv-armkin/bin/python');
if(!existsSync(python))blocked('ARMKIN_VENV_MISSING','node scripts/bootstrap-portable-simulation.mjs armkin');
if(existsSync(result))blocked('OUT_EXISTS',result);
// loaded only now: the blocked answers above need nothing installed
const {tsImport}=await import('tsx/esm/api');
const {writeOracleInput}=await tsImport(join(root,'packages/lab-runtime/src/v2/armcell/oracle-input.ts'),import.meta.url);
await mkdir(out,{recursive:true});
await writeFile(input,JSON.stringify(await writeOracleInput(join(root,'robotics/simulation-mujoco'),out)));
// -B: the tool imports mujoco_worker from a portable tool root, which must never get a __pycache__
const r=spawnSync(python,['-B','-E','-s','-m','arm_analysis','oracle','--input',input,'--out',result,...o.mutate?['--mutate',o.mutate]:[]],{cwd:join(root,'robotics/arm-analysis'),stdio:'inherit',timeout:240_000});
process.exit(r.status??2);
