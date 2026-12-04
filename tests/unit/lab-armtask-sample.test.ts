// A0 Task 16 (WEB19): `lab-armtask.mjs sample --run DIR --out DIR` as a child process. The run directory is the CLI's own `run` layout, made here from a mock-plant ARM-PP01 run
// (the sample command needs no MuJoCo). A sample is written only from a run whose files all match its manifest, completed, at a clean source commit, never accepted.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cpSync,existsSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,relative,resolve} from 'node:path';
import {afterAll,beforeAll,describe,expect,test} from 'vitest';
import {readArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import {createArmTaskRun} from '../../packages/lab-runtime/src/v2/armtask/runner';

const ROOT=resolve(__dirname,'../..'),dir=mkdtempSync(join(tmpdir(),'armtask-sample-')),COMMIT='a'.repeat(40);
const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex'),json=(v:unknown)=>JSON.stringify(v,null,2)+'\n';
let n=0;const fresh=(name:string)=>join(dir,`${name}-${++n}`);
const cli=(...args:string[])=>spawnSync(process.execPath,[join(ROOT,'scripts/lab-armtask.mjs'),'sample',...args],{cwd:ROOT,encoding:'utf8'});
/** The CLI's run manifest over every file under `run` but manifest.json. */
function seal(run:string,over:Record<string,unknown>={}){
 const files=readdirSync(run,{recursive:true,withFileTypes:true}).filter(e=>e.isFile()).map(e=>join(e.parentPath,e.name)).filter(p=>relative(run,p)!=='manifest.json')
  .map(p=>{const b=readFileSync(p);return {path:relative(run,p),bytes:b.length,sha256:sha(b)};}).sort((a,b)=>a.path<b.path?-1:1);
 writeFileSync(join(run,'manifest.json'),json({schemaVersion:1,command:'run',sourceCommit:COMMIT,scenarioId:'ARM-PP01',seed:42,handoffInterfaceDigest:'x',files,calibration:'not_calibrated',provenance:'assumed',accepted:false,...over}));
}
let RUN:string;
/** A copy of the good run, edited and resealed (or left unsealed). */
function variant(edit:(run:string)=>void,o:{reseal?:boolean;over?:Record<string,unknown>}={}){const run=fresh('run');cpSync(RUN,run,{recursive:true});edit(run);if(o.reseal!==false)seal(run,o.over);return run;}
const editJson=(run:string,file:string,f:(x:Record<string,unknown>)=>void)=>{const x=JSON.parse(readFileSync(join(run,file),'utf8'));f(x);writeFileSync(join(run,file),json(x));};

beforeAll(async()=>{
 RUN=fresh('run');const cell=readArmCellFixture(join(ROOT,'robotics/simulation-mujoco'));
 const r=await createArmTaskRun({project:cell.project,scenarioId:'ARM-PP01',scenarioRevision:1,seed:42,mode:'mock',access:'simulated',backendSetId:'mock-arm',sourceCommit:COMMIT},{directory:join(RUN,'run'),enabledBackends:['mock_arm']});
 try{let v=await r.start();while(v.run.status==='running')v=await r.action({actionId:`step-${v.run.runRevision}`,expectedRevision:v.run.runRevision,kind:'step',payload:{ticks:500}});
  const report=await r.report();writeFileSync(join(RUN,'arm-task-report.json'),json((report as {armTask?:unknown}).armTask));writeFileSync(join(RUN,'run-report.json'),json(report));}
 finally{await r.close();}
 seal(RUN);
},120_000);
afterAll(()=>rmSync(dir,{recursive:true,force:true}));

describe('lab-armtask sample',()=>{
 test('a completed run gives manifest.json and the run\'s arm-task-report.json byte for byte, with its source commit and labels',()=>{
  const out=fresh('out'),r=cli('--run',RUN,'--out',out);expect(r.stderr).toBe('');expect(r.status).toBe(0);
  expect(readdirSync(out).sort()).toEqual(['arm-task-report.json','manifest.json']);
  const report=readFileSync(join(out,'arm-task-report.json'));expect(report.equals(readFileSync(join(RUN,'arm-task-report.json')))).toBe(true);
  const m=JSON.parse(readFileSync(join(out,'manifest.json'),'utf8'));
  expect(m).toEqual({schemaVersion:1,documentType:'arm-task-sample',accepted:false,calibration:'not_calibrated',provenance:'assumed',sourceCommit:COMMIT,scenarioId:'ARM-PP01',seed:42,files:[{path:'arm-task-report.json',sha256:sha(report)}]});
  expect(JSON.parse(r.stdout)).toMatchObject({command:'sample',sourceCommit:COMMIT});
 });
 test('usage: an existing --out or a run directory without a manifest exits 2 and writes nothing',()=>{
  const out=fresh('out');expect(cli('--run',RUN,'--out',RUN).status).toBe(2);
  const r=cli('--run',fresh('missing'),'--out',out);expect(r.status).toBe(2);expect(r.stderr).toMatch(/^RUN_UNREADABLE/);expect(existsSync(out)).toBe(false);
  expect(cli('--run',RUN).status).toBe(2);
 });
 const refused:[string,()=>string,RegExp][]=[
  ['a changed byte',()=>variant(run=>{const p=join(run,'run-report.json'),b=readFileSync(p);b[10]=b[10]!^1;writeFileSync(p,b);},{reseal:false}),/^SAMPLE_RUN_HASH_MISMATCH: run-report\.json/],
  ['a file the manifest does not list',()=>variant(run=>writeFileSync(join(run,'run/extra.txt'),'x'),{reseal:false}),/^SAMPLE_RUN_HASH_MISMATCH: unlisted run\/extra\.txt/],
  ['a run that did not complete',()=>variant(run=>editJson(run,'run-report.json',x=>{(x.outcome as {status:string}).status='failed';})),/SAMPLE_RUN_NOT_COMPLETED/],
  ['a dirty source commit',()=>variant(()=>{},{over:{sourceCommit:COMMIT+'-dirty'}}),/SAMPLE_RUN_NOT_CLEAN/],
  ['an accepted arm task report',()=>variant(run=>{editJson(run,'arm-task-report.json',x=>{x.accepted=true;});editJson(run,'run-report.json',x=>{(x.armTask as {accepted:boolean}).accepted=true;});}),/SAMPLE_REPORT_INVALID/],
  ['a campaign manifest',()=>variant(()=>{},{over:{command:'campaign'}}),/SAMPLE_NOT_A_RUN/],
  ['an arm task report that is not the run report\'s',()=>variant(run=>editJson(run,'arm-task-report.json',x=>{x.seed=43;})),/SAMPLE_REPORT_MISMATCH/],
 ];
 for(const [name,make,code] of refused)test(`refused, exit 1, nothing written: ${name}`,()=>{
  const out=fresh('out'),r=cli('--run',make(),'--out',out);expect(r.stderr).toMatch(code);expect(r.status).toBe(1);expect(existsSync(out)).toBe(false);
 });
});
