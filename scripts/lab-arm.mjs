#!/usr/bin/env node
// Arm cell analysis, offline (A1, spec MKQ-ENG-A1-01).
//   node scripts/lab-arm.mjs oracle --out DIR [--mutate armature|axis|payload]
//       three-sided kinematic and dynamic oracle on the compiler output: 0 pass, 1 mismatch or mutated, 2 blocked (needs .venv-armkin: node scripts/bootstrap-portable-simulation.mjs armkin)
//   node scripts/lab-arm.mjs verify --oracle DIR
//       is the output a pass about the bytes of this tree? 0 yes, 1 ORACLE_SCHEMA_INVALID | ORACLE_NOT_PASS | ORACLE_STALE <field>, 2 blocked (recompiling needs .venv-mujoco)
//   node scripts/lab-arm.mjs check --layout FILE
//       admission of an arm cell layout: 0 admitted, 2 refused (one `CODE path` line per problem)
//   node scripts/lab-arm.mjs feasibility --layout FILE [--policy FILE] [--simulated-report FILE] --out DIR
//       the feasibility report (report.json, inputs/): 0 every station reachable and the cycle complete, 1 otherwise, 2 refused. A layout without a digest is sealed first, as the route does.
//   node scripts/lab-arm.mjs verify --report DIR
//       rebuild report.json from inputs/: 0 same bytes, 1 REGENERATION_MISMATCH
import {spawnSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {isDeepStrictEqual} from 'node:util';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const usage=(m)=>{console.error(`${m}\nusage: lab-arm.mjs oracle --out DIR [--mutate armature|axis|payload] | verify --oracle DIR | check --layout FILE | feasibility --layout FILE [--policy FILE] [--simulated-report FILE] --out DIR | verify --report DIR`);process.exit(2);};
const blocked=(code,detail)=>{console.log(JSON.stringify({status:'blocked',code,...detail?{detail}:{}}));process.exit(2);};
const OPTIONS={oracle:['--out','--mutate'],verify:['--oracle','--report'],check:['--layout'],feasibility:['--layout','--policy','--simulated-report','--out']};
const [command,...args]=process.argv.slice(2),o={};
if(!Object.hasOwn(OPTIONS,command??''))usage(`UNKNOWN_COMMAND:${command??''}`);
for(let i=0;i<args.length;i+=2){
 const a=args[i],v=args[i+1];
 if(!OPTIONS[command].includes(a)||!v||v.startsWith('--')||Object.hasOwn(o,a.slice(2)))usage(`BAD_ARGUMENT:${a}`);
 o[a.slice(2)]=v;
}
const workerRoot=join(root,'robotics/simulation-mujoco'),tool=join(root,'robotics/arm-analysis');
// loaded only when needed: the blocked answers need nothing installed
const writeInput=async(dir)=>{const {tsImport}=await import('tsx/esm/api');const {writeOracleInput}=await tsImport(join(root,'packages/lab-runtime/src/v2/armcell/oracle-input.ts'),import.meta.url);return writeOracleInput(workerRoot,dir);};
if(['check','feasibility'].includes(command)||command==='verify'&&o.report){
 // every crash is 2, as lab-manufacturing.mjs: a broken tool never reads as a station that is not reachable
 try{process.exit(await cell());}catch(e){console.log(JSON.stringify({status:'refused',code:/^[A-Z][A-Z0-9_]*/.exec(String(e?.message??e))?.[0]??'CRASHED',detail:String(e?.message??e)}));process.exit(2);}
}
if(command==='verify'){
 if(!o.oracle)usage('ORACLE_REQUIRED');
 const refuse=(...lines)=>{for(const l of lines)console.log(l);process.exit(1);};
 let doc;try{doc=JSON.parse(readFileSync(join(resolve(o.oracle),'kinematic-oracle-v1.json'),'utf8'));}catch(e){blocked('ORACLE_OUTPUT_UNREADABLE',String(e?.message??e));}
 const {default:Ajv}=await import('ajv');
 const valid=new Ajv({allErrors:true,strict:true,allowUnionTypes:true}).compile(JSON.parse(readFileSync(join(tool,'schemas/kinematic-oracle-v1.schema.json'),'utf8')));
 if(!valid(doc))refuse(`ORACLE_SCHEMA_INVALID ${valid.errors.map(e=>`${e.instancePath} ${e.message}`).join('; ')}`);
 // the conclusion is not taken on trust: exactly the rows the spec compares, each once and within the tolerance the spec gives it
 const rows=[...['flangePose','tcpPose','gravity','gravityPayload'].flatMap(id=>['pinocchio_mujoco','ts_pinocchio','ts_mujoco'].map(pair=>`${id}:${pair}`)),'flangeJacobian:pinocchio_mujoco','massMatrix:pinocchio_mujoco',
  'flangePositionDh:tsdh_mujoco','tcpPositionDh:tsdh_mujoco','flangeRotationDh:tsdh_mujoco','gravityConstant:ts_mujoco'].sort();
 const cap=(r)=>r.id==='gravityConstant'?0:r.id==='flangeRotationDh'?2e-5/* rad */:r.id.endsWith('Dh')?1e-5:1e-9;
 if(doc.mutation!==null||doc.conclusion!=='pass'||!isDeepStrictEqual(doc.quantities.map(r=>`${r.id}:${r.pair}`).sort(),rows)||doc.quantities.some(r=>!r.ok||!(r.tolerance<=cap(r))||!(r.maxAbs<=r.tolerance)))
  refuse(`ORACLE_NOT_PASS mutation=${doc.mutation} conclusion=${doc.conclusion}`);
 const python=join(root,'.venv-mujoco/bin/python');
 if(!existsSync(python))blocked('MUJOCO_VENV_MISSING','node scripts/bootstrap-portable-simulation.mjs mujoco');
 // the bundle is rebuilt from this tree, so a changed fixture, scene builder or compiler is seen
 const dir=await mkdtemp(join(tmpdir(),'arm-verify-'));
 let now,asked;
 try{
  const input=await writeInput(dir);
  // -I -B: nothing of the environment, and no __pycache__ in the portable tool root compile.py lives in
  const code="import hashlib,json,sys\nsys.path.insert(0,sys.argv[1])\nfrom mujoco_worker.compile import compile_cell\nr=lambda n:json.load(open(n,'rb'))\nprint(hashlib.sha256(compile_cell(r('arm-cell-scene.json'),r('component.json'),r('physics.json'),'blobs')[0].encode()).hexdigest())";
  const r=spawnSync(python,['-I','-B','-c',code,workerRoot],{cwd:input.bundleDir,encoding:'utf8',timeout:120_000});
  if(r.status!==0){await rm(dir,{recursive:true,force:true});blocked('ORACLE_RECOMPILE_FAILED',(r.stderr??'').trim().split('\n').at(-1));}
  now={componentSha256:input.componentSha256,physicsSha256:input.physicsSha256,sceneDigest:input.sceneDigest,mjcfSha256:r.stdout.trim(),lockSha256:createHash('sha256').update(readFileSync(join(tool,'requirements.lock'))).digest('hex')};
  // through JSON, as the output went: -0 is written 0
  const {configurations,payload,toolM,gravityMps2,dhToleranceM,dhToleranceRad}=JSON.parse(JSON.stringify(input));
  asked={configurations,payload,toolM,gravityMps2,dhToleranceM,dhToleranceRad};
 }finally{await rm(dir,{recursive:true,force:true});}
 const was={...doc.compared,dhToleranceM:doc.dhToleranceM,dhToleranceRad:doc.dhToleranceRad};
 const stale=[...Object.keys(now).filter(k=>doc.inputs[k]!==now[k]),...Object.keys(asked).filter(k=>!isDeepStrictEqual(was[k],asked[k]))];
 if(stale.length)refuse(...stale.map(k=>`ORACLE_STALE ${k}`));
 console.log(JSON.stringify({status:'pass',inputs:now}));process.exit(0);
}
if(!o.out)usage('OUT_REQUIRED');
const out=resolve(o.out),result=join(out,'kinematic-oracle-v1.json'),input=join(out,'oracle-input.json'),python=join(root,'.venv-armkin/bin/python');
if(!existsSync(python))blocked('ARMKIN_VENV_MISSING','node scripts/bootstrap-portable-simulation.mjs armkin');
if(existsSync(result))blocked('OUT_EXISTS',result);
await mkdir(out,{recursive:true});
await writeFile(input,JSON.stringify(await writeInput(out)));
// -B: the tool imports mujoco_worker from a portable tool root, which must never get a __pycache__
const r=spawnSync(python,['-B','-E','-s','-m','arm_analysis','oracle','--input',input,'--out',result,...o.mutate?['--mutate',o.mutate]:[]],{cwd:tool,stdio:'inherit',timeout:240_000});
process.exit(r.status??2);

async function cell(){
 const {tsImport}=await import('tsx/esm/api'),ts=(p)=>tsImport(join(root,'packages/lab-runtime/src/v2/armcell',p),import.meta.url);
 const L=await ts('layout.ts'),R=await ts('report.ts'),ctx=L.readArmCellContext(workerRoot),text=(v)=>JSON.stringify(v,null,2)+'\n';
 const refuse=(problems)=>{for(const p of problems)console.log(`${p.code} ${p.path}`);return 2;};
 const layoutOf=(file)=>{const parsed=L.parseArmCellLayout(readFileSync(resolve(file)));if(!parsed.ok)return parsed;
  const v=parsed.value,doc=v&&typeof v==='object'&&!Array.isArray(v)&&!('digest' in v)?L.sealArmCellLayout(v):v;return L.admitArmCellLayout(doc,ctx);};
 const build=(layout,policy,simBytes)=>R.buildFeasibilityReport({layout,policy,model:ctx.model,handoff:ctx.handoff,
  ...simBytes?{simulated:{report:JSON.parse(simBytes.toString('utf8')),sha256:createHash('sha256').update(simBytes).digest('hex')}}:{}});
 const exit=(report)=>report.cycle.complete&&report.stations.every(s=>s.verdict==='reachable')?0:1;
 if(command==='check'){if(!o.layout)usage('LAYOUT_REQUIRED');const a=layoutOf(o.layout);if(!a.ok)return refuse(a.problems);console.log(JSON.stringify({status:'admitted',digest:a.layout.digest}));return 0;}
 if(command==='feasibility'){
  if(!o.layout||!o.out)usage(o.layout?'OUT_REQUIRED':'LAYOUT_REQUIRED');
  const out=resolve(o.out);if(existsSync(out)&&(await import('node:fs')).readdirSync(out).length)throw new Error(`OUT_NOT_EMPTY: ${out}`);
  const a=layoutOf(o.layout);if(!a.ok)return refuse(a.problems);
  const policy=o.policy?L.admitFeasibilityPolicy(JSON.parse(readFileSync(resolve(o.policy),'utf8'))):ctx.policy,sim=o['simulated-report']?readFileSync(resolve(o['simulated-report'])):null;
  const report=build(a.layout,policy,sim);
  await mkdir(join(out,'inputs'),{recursive:true});
  await writeFile(join(out,'inputs/layout.json'),text(a.layout));await writeFile(join(out,'inputs/policy.json'),text(policy));if(sim)await writeFile(join(out,'inputs/simulated-report.json'),sim);
  await writeFile(join(out,'report.json'),text(report));
  console.log(JSON.stringify({status:'written',out,stations:report.stations.map(s=>({stationId:s.stationId,verdict:s.verdict})),cycleTicks:report.cycle.ticks,comparison:report.comparison}));
  return exit(report);
 }
 const dir=resolve(o.report),inp=(p)=>join(dir,'inputs',p),a=L.admitArmCellLayout(JSON.parse(readFileSync(inp('layout.json'),'utf8')),ctx);if(!a.ok)return refuse(a.problems);
 const again=text(build(a.layout,L.admitFeasibilityPolicy(JSON.parse(readFileSync(inp('policy.json'),'utf8'))),existsSync(inp('simulated-report.json'))?readFileSync(inp('simulated-report.json')):null));
 if(again!==readFileSync(join(dir,'report.json'),'utf8')){console.log('REGENERATION_MISMATCH report.json');return 1;}
 console.log(JSON.stringify({status:'pass'}));return 0;
}
