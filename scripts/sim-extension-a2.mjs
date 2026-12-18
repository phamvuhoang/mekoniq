// A2 software qualification. A track record supplies the joint gate recomputed from that directory, and CLD14 only from native evidence kept in it (a2-cld14-evidence.mjs).
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readdirSync} from 'node:fs';
import {tsImport} from 'tsx/esm/api';
import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';
import {qualify,summarizeResult} from './irsim-qualification.mjs';
import {checkR2bExecutedFiles} from './sim-extension-r2b.mjs';
import {checkPlaywrightProcess,checkPlaywrightResult} from './r4-playwright.mjs';
import {validateA1Selectors} from './sim-extension-a1.mjs';
import {boundedEvidenceRead} from './r2b-readback.mjs';
import {cld14Decision} from './a2-cld14-evidence.mjs';

const vitest=(id,files,repo='source')=>({id,kind:'vitest',repo,files});
const browser=(id,...command)=>({id,kind:'playwright',repo:'lab',command});
export const SUITES_A2=[
 vitest('tch-unit',['mock-arm-jog','arm-teach-policy','arm-teach-jog','arm-teach-session','arm-teach-refusals','arm-teach-program','arm-teach-record','arm-teach-replay','cell-fixture-digests','a2-qualification'].map(name=>'tests/unit/'+name+'.test.ts')),
 vitest('tch-gateway',['tests/integration/arm-teach-gateway.test.ts']),
 vitest('tch-mujoco',['tests/integration/mujoco-arm-teach.test.ts']),
 vitest('web-unit-a2',['arm-teach-model','arm-teach-panel','samples'].map(name=>'tests/unit/'+name+'.test.ts'),'lab'),
 browser('e2e-arm-teach-journey','scripts/test-irsim-e2e.mjs','--same-origin','--provider','mujoco','--ui-port','42455','--runtime-port','42456','arm-teach-journey.spec.ts'),
 browser('e2e-arm-teach-i18n','scripts/test-mock-e2e.mjs','arm-teach-i18n.spec.ts'),
 browser('e2e-arm-teach-sample','node_modules/@playwright/test/cli.js','test','tests/e2e/arm-teach-sample-offline.spec.ts','--reporter=json'),
];
export const CASES_A2={
 TCH01:{suites:['tch-unit','tch-mujoco']},TCH02:{suites:['tch-unit']},TCH03:{suites:['tch-unit','tch-gateway']},TCH04:{suites:['tch-unit']},
 TCH05:{suites:['tch-mujoco']},TCH06:{suites:['tch-unit','tch-mujoco']},TCH07:{suites:['tch-unit','tch-gateway']},TCH08:{suites:['tch-unit']},
 WEB23:{suites:['e2e-arm-teach-journey']},WEB24:{suites:['web-unit-a2','e2e-arm-teach-i18n']},WEB25:{suites:['e2e-arm-teach-sample']},
 CLD14:{notRun:'deploy_order_pending: replay the Mac record in the authorized x86-64 image and retain the measured differences and tolerance provenance'},
};
export const GATES_A2={'G-TCH1':['TCH01','TCH02','TCH03','TCH04','TCH05','TCH06','TCH07','TCH08'],'G-WEB7':['WEB23','WEB24','WEB25'],'G-CLOUD7':['CLD14']};
export const checkA2Selectors=roots=>validateA1Selectors({suites:SUITES_A2},roots,'A2');
export function qualifyA2Structure(input){
 const q=qualify(input,{cases:CASES_A2,gates:GATES_A2});
 const c=q.cases.TCH08;
 if(input.jointGate==='tested')c.evidence.push('gate:G-JOINT1');
 else{
  if(c.status!=='failed')c.status=input.jointGate==='failed'?'failed':'not_run';
  c.reason=[c.reason,'G-JOINT1 '+(input.jointGate??'not_run')].filter(Boolean).join('; ');
 }
 if(input.cld14!==undefined){ // the facts of a CLD14 artifact read by a2-cld14-evidence.mjs; the status is derived here from them, a flag is refused (CLD14_BLOCK_INVALID)
  const d=cld14Decision(input.cld14),c=q.cases.CLD14;
  c.status=d.status;c.evidence=d.evidence;
  if(d.status==='tested')delete c.reason;else c.reason=d.reason;
 }
 for(const g of Object.values(q.gates)){
  const states=g.cases.map(id=>q.cases[id].status);
  g.status=states.includes('failed')?'failed':states.every(s=>s==='tested')?'tested':'not_run';
 }
 q.notRun=Object.entries(q.cases).filter(([,v])=>v.status!=='tested').map(([id,v])=>({id,reason:v.reason}));
 return q;
}
/** Check the actual selected reports and process receipts in a copied directory. Recorded absolute paths need not exist on the reader. */
export function checkA2Runs(dir,rows,required){
 const issues=[],read=p=>boundedEvidenceRead(dir,p);
 for(const s of required){
  const matches=rows.filter(row=>row.id===s.id),row=matches[0],base='suites/'+s.id;
  if(matches.length!==1||row.repo!==s.repo||row.kind!==s.kind||row.process!==base+'/process.json'||row.result?.file!==base+'/result.json'){
   issues.push('A2_SUITE_IDENTITY:'+s.id);continue;
  }
  try{
   const bytes=read(row.result.file);
   if(row.exitCode!==0||row.result.sha256!==createHash('sha256').update(bytes).digest('hex')||
      !isDeepStrictEqual(row.result.summary,summarizeResult(s.kind,bytes.toString('utf8'))))issues.push('A2_RESULT_MISMATCH:'+s.id);
   if(s.kind==='playwright')issues.push(...checkPlaywrightResult(s,bytes),...checkPlaywrightProcess(s,row,read));
   else{
    issues.push(...checkR2bExecutedFiles(s,bytes));
    const receipt=JSON.parse(read(row.process));
    if(receipt.exitCode!==0||receipt.status!=='completed'||receipt.exitSignal!==null||receipt.spawnError!==null||receipt.writeError!==null||
       !receipt.command?.endsWith('/node')||!receipt.args?.[0]?.endsWith('/node_modules/vitest/vitest.mjs')||
       !isDeepStrictEqual(receipt.args.slice(1,-1),['run',...s.files,'--reporter=default','--reporter=json'])||
       !receipt.args.at(-1)?.startsWith('--outputFile=')||!receipt.args.at(-1)?.endsWith('/'+row.result.file))issues.push('A2_SUITE_PROCESS:'+s.id);
   }
  }catch{issues.push('A2_SUITE_UNREADABLE:'+s.id);}
 }
 return issues;
}

/** The hash executed by runTaught includes the converted program and the nominal fixture motion. */
export async function matchesA2Job(program,job){
 const engine='../packages/lab-runtime/src/v2/';
 const [{readArmCellFixture},{loadOracleProfile},{armProgramHash,armTaskProgramSet},{toArmProgramSet}]=await Promise.all(
  ['armtask/fixture.ts','algorithm/checker.ts','armtask/plant.ts','armtask/taught.ts'].map(file=>tsImport(engine+file,import.meta.url)));
 const worker=fileURLToPath(new URL('../robotics/simulation-mujoco/',import.meta.url));
 const base=armTaskProgramSet(readArmCellFixture(worker),loadOracleProfile().profile.mujocoArm);
 return armProgramHash(toArmProgramSet(program,base),job.program)===job.programHash;
}
/** Re-read both sealed keyboard-journey records and bind the receipt to the trial that supplied its targets. */
export async function checkA2Journey(dir){
 const prefix='suites/e2e-arm-teach-journey/screens/WEB23-',issues=[];
 const json=name=>JSON.parse(boundedEvidenceRead(dir,prefix+name+'.json'));
 try{
  const measure=json('measurement'),program=json('program'),job=json('job'),replay=json('replay'),lastJob=job.jobs.at(-1);
  const {readTeachRecord}=await tsImport('../packages/lab-runtime/src/v2/armtask/teach-record.ts',import.meta.url);
  const {sealProgramSet}=await tsImport('../packages/lab-runtime/src/v2/armtask/taught.ts',import.meta.url);
  const {digest,...draft}=program;
  if(program.accepted!==false||sealProgramSet(draft).digest!==digest||Object.keys(program.waypoints).length!==7)issues.push('A2_WEB23_PROGRAM');
  if(job.scenario.id!=='MJ-ARM-TEACH01'||job.plant.id!=='mujoco_arm'||job.plant.grip!=='contact'||job.accepted!==false||
     !program.programs[lastJob?.program]||lastJob.status!=='completed'||lastJob.grip?.objectPresent!==true||lastJob.place?.insideMargin!==true||lastJob.place?.restingOn!=='tray')issues.push('A2_WEB23_JOB');
  if(!await matchesA2Job(program,lastJob))issues.push('A2_WEB23_JOB_PROGRAM_HASH');
  if(new Set([program.taughtIn.runId,job.runId,measure.replayId]).size!==3||!measure.replayId)issues.push('A2_WEB23_RUN_IDS');
  for(const [role,runId] of [['teaching',program.taughtIn.runId],['execution',job.runId]]){
   const recordDir=prefix+role+'-record',bytes=boundedEvidenceRead(dir,recordDir+'/manifest.json');
   const {manifest:m,manifestSha256,ticks}=await readTeachRecord(join(dir,recordDir));
   const files=['manifest.json',...m.chunks.map(c=>c.path)].sort();
   const size=m.chunks.reduce((sum,c)=>sum+c.bytes,bytes.length);
   const row=measure.records.find(r=>r.role===role);
   if(m.identity.runId!==runId||m.identity.plant.id!=='mujoco_arm'||m.identity.scenario.id!==job.scenario.id||m.identity.platform!==measure.platform||
      !isDeepStrictEqual(readdirSync(join(dir,recordDir)).sort(),files)||!isDeepStrictEqual(row,{role,runId,ticks:ticks.length,bytes:size,stateDigest:m.stateDigest}))issues.push('A2_WEB23_RECORD:'+role);
   if(role==='execution'&&(replay.of.runId!==runId||replay.of.manifestSha256!==manifestSha256||replay.mode!=='exact'||replay.match!==true||
      replay.ticks!==ticks.length||replay.firstDivergence!==null||replay.stateDigest!==m.stateDigest||replay.recordedStateDigest!==m.stateDigest))issues.push('A2_WEB23_REPLAY');
  }
  const values=measure.jogSamples.map(s=>s.durationMs).sort((a,b)=>a-b);
  if(measure.accepted!==false||measure.records.length!==2||values.length!==7||values.some(v=>!Number.isFinite(v)||v<=0)||
     new Set(measure.jogSamples.map(s=>s.waypoint)).size!==7||measure.jogSamples.some(s=>!program.waypoints['s-'+s.waypoint])||
     measure.medianMs!==values[3]||measure.maxMs!==values[6])issues.push('A2_WEB23_LATENCY');
 }catch(error){issues.push('A2_WEB23_UNREADABLE');if(error.message.startsWith('TRACE_')||error.message.startsWith('TEACH_RECORD_'))issues.push(error.message);}
 return issues;
}
