// @ts-expect-error mandatory asynchronous R3 profile artifact readback
import {verifyR3Directory} from '../../scripts/r3-readback.mjs';
// @ts-expect-error mandatory asynchronous R2b artifact readback
import {verifyR2bDirectory} from '../../scripts/r2b-readback.mjs';
// @ts-expect-error mandatory asynchronous R4 artifact readback
import {verifyR4Directory} from '../../scripts/r4-readback.mjs';
// @ts-expect-error mandatory asynchronous R5 artifact readback
import {verifyR5Directory} from '../../scripts/r5-readback.mjs';
// @ts-expect-error mandatory asynchronous R6 artifact readback
import {verifyR6Directory} from '../../scripts/r6-readback.mjs';
// @ts-expect-error plain ESM script without types
import {GATES_R6,EXTERNAL_GATES_R6} from '../../scripts/sim-extension-r6.mjs';
// @ts-expect-error mandatory asynchronous A0 artifact readback
import {verifyA0Directory} from '../../scripts/a0-readback.mjs';
// @ts-expect-error plain ESM script without types
import {GATES_A0,EXTERNAL_GATES_A0} from '../../scripts/sim-extension-a0.mjs';
// @ts-expect-error plain ESM script without types
import {refuseTrackAcceptance} from '../../scripts/track-record.mjs';
// @ts-expect-error plain ESM script without types
import {GATES_R4,CLOSING_GATES_R4} from '../../scripts/sim-extension-r4.mjs';
import {GATES_R5,CLOSING_GATES_R5,CUTTABLE_R5,checkR5Closing} from '../../scripts/sim-extension-r5.mjs';
// @ts-expect-error plain ESM script without types
import {checkCloudRunR5Evidence} from '../../scripts/cloud-run-qualification.mjs';
// Acceptance guard for the simulation-extension qualification: Release 1 (plan 01 W09), Release 1.1 (Webots arm, X08) and Release R2a (MuJoCo arm, web runtime, twin UI, Q01); the record names its release. It reads one recorded candidate directory (LAB_SIMEXT_EVIDENCE_DIR, written by
// scripts/record-sim-extension.mjs) and refuses anything that is not a complete, consistent, webots_3d record whose case and gate statuses are exactly what the stored evidence
// supports. Without a candidate directory it FAILS (missing evidence is never a pass). It never sets a gate to accepted: a reviewer does that in the record.
// Run: LAB_SIMEXT_EVIDENCE_DIR=docs/implementation/evidence/sim-extension/r1-candidate-01 pnpm test:acceptance -- sim-extension
import {expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {existsSync,readdirSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
// @ts-expect-error plain ESM script without types
import {GATE_IDS,GATE_IDS_R11,GATE_IDS_R2A,GATES_R2B,tableR2b,tableR3,checkQualification} from '../../scripts/sim-extension-qualification.mjs';
type Manifest=Record<string,any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const dir=process.env.LAB_SIMEXT_EVIDENCE_DIR?resolve(process.env.LAB_SIMEXT_EVIDENCE_DIR):null;
const read=(p:string)=>{const f=join(dir!,p);return existsSync(f)?readFileSync(f):null;};
const SIMEXT='docs/implementation/evidence/sim-extension',IRSIM='docs/implementation/evidence/linkforge-irsim';
const NO_CAMPAIGN=['r1.1','r2a','r2b','r3','r4','r5','r6','a0'];
const manifest=():Manifest=>{const b=read('qualification.json');if(!b)throw new Error(`EVIDENCE_MISSING: ${dir}/qualification.json (record with node scripts/record-sim-extension.mjs --release r1 --out <new dir> ...)`);return JSON.parse(b.toString('utf8'));};

test('a candidate directory is named and holds a qualification record',()=>{
 expect(dir,'EVIDENCE_MISSING: set LAB_SIMEXT_EVIDENCE_DIR to a recorded candidate directory').toBeTruthy();
 expect(manifest()).toMatchObject({schemaVersion:1,documentType:'sim-extension-qualification'});
 expect(['r1','r1.1','r2a','r2b','r3','r4','r5','r6','a0']).toContain(manifest().release);
 // spec 03 §9: a track record never stands where a release record is asked for, and is never signed
 expect(manifest().recordKind).not.toBe('track');expect(refuseTrackAcceptance(dir)).toEqual([]);
});
test('the record is complete and consistent with every file beside it (fail-closed check shared with the recorder)',async()=>{
 expect(manifest().release==='r3'?await verifyR3Directory(dir):manifest().release==='r2b'?await verifyR2bDirectory(dir):manifest().release==='r4'?await verifyR4Directory(dir):manifest().release==='r5'?await verifyR5Directory(dir):manifest().release==='r6'?await verifyR6Directory(dir):manifest().release==='a0'?await verifyA0Directory(dir):checkQualification(manifest(),read)).toEqual([]);
},1200000); // re-reading a 0.5 GB R2b record takes about a minute; the full R4/R5 artifact re-read takes about 330 s
test('the Webots campaign directory re-verifies from disk through the headless CLI (exit 0)',()=>{
 if(NO_CAMPAIGN.includes(manifest().release)){expect(manifest().campaign).toBeNull();return;} // R1.1 and R2a record no campaign; their engine evidence is the suites on the real engine
 const r=spawnSync(process.execPath,['scripts/lab-irsim.mjs','verify','--input',join(dir!,'campaign')],{encoding:'utf8',timeout:120000});
 expect(r.status,r.stderr).toBe(0);
});
test('the Lab checkout pins exactly the recorded source commit and portable tool closure; the record names that pin',()=>{
 const m=manifest(),lab=resolve('apps','lab'),lock=JSON.parse(readFileSync(join(lab,'config/source-runtime.lock.json'),'utf8')) as {sourceCommit:string;portableToolsDigest:string;artifactSha256:string};
 expect(m.lab,'the Lab must be recorded with the candidate (INT11)').toBeTruthy();
 expect(m.lab.pin).toMatchObject({sourceCommit:m.identity.before.sourceCommit,portableToolsDigest:m.identity.before.toolClosures.portable});
 expect(lock.sourceCommit).toBe(m.lab.pin.sourceCommit);expect(lock.portableToolsDigest).toBe(m.lab.pin.portableToolsDigest);expect(lock.artifactSha256).toBe(m.lab.pin.artifactSha256);
});
test('R1.1: the R1 record it carries is the one in the tree (byte for byte), and so are the IR-SIM record and the mock regression that R1 record was built on (REG02)',()=>{
 const m=manifest();if(m.release!=='r1.1')return;
 const r1Dir=join(SIMEXT,m.r1Record.candidate);
 expect(existsSync(join(r1Dir,'qualification.json')),`${r1Dir} is not in the tree (the R1 record this record builds on)`).toBe(true);
 expect(readFileSync(join(r1Dir,'qualification.json')).equals(read(m.r1Record.file)!)).toBe(true);
 expect(readFileSync(join(r1Dir,'irsim-record.json')).equals(read(m.irsimRecord.file)!)).toBe(true);
 expect(readFileSync(join(r1Dir,'mock-regression.json')).equals(read(m.mockRegression.file)!)).toBe(true);
 expect(readFileSync(join(IRSIM,m.irsimRecord.candidate,'qualification.json')).equals(read(m.irsimRecord.file)!),`${IRSIM}/${m.irsimRecord.candidate} is not the IR-SIM record it carries`).toBe(true);
 expect(m.r1Record.sourceCommit).toBe(m.identity.before.sourceCommit);expect(m.irsimRecord.sourceCommit).toBe(m.identity.before.sourceCommit);
});
test('R2a: the R1.1 record it carries is the one in the tree (byte for byte), and so are the R1, IR-SIM and mock records that R1.1 record carries (REG03)',()=>{
 const m=manifest();if(m.release!=='r2a')return;
 const r11Dir=join(SIMEXT,m.r11Record.candidate);
 expect(existsSync(join(r11Dir,'qualification.json')),`${r11Dir} is not in the tree (the R1.1 record this record builds on)`).toBe(true);
 expect(readFileSync(join(r11Dir,'qualification.json')).equals(read(m.r11Record.file)!)).toBe(true);
 for(const [f,ref] of [['r1-record.json',m.r1Record],['irsim-record.json',m.irsimRecord],['mock-regression.json',m.mockRegression]])expect(readFileSync(join(r11Dir,f)).equals(read(ref.file)!),f).toBe(true);
 expect(readFileSync(join(SIMEXT,m.r1Record.candidate,'qualification.json')).equals(read(m.r1Record.file)!),`${SIMEXT}/${m.r1Record.candidate} is not the R1 record it carries`).toBe(true);
 expect(readFileSync(join(IRSIM,m.irsimRecord.candidate,'qualification.json')).equals(read(m.irsimRecord.file)!),`${IRSIM}/${m.irsimRecord.candidate} is not the IR-SIM record it carries`).toBe(true);
 for(const ref of [m.r11Record,m.r1Record,m.irsimRecord])expect(ref.sourceCommit).toBe(m.identity.before.sourceCommit);
});
test('the IR-SIM record it builds on is the one in the tree (byte for byte) and is of the same commit',()=>{
 const m=manifest();if(NO_CAMPAIGN.includes(m.release))return; // covered above: through the R1 (R1.1) or R1.1 (R2a) record
 const inTree=join(IRSIM,m.irsimRecord.candidate,'qualification.json');
 expect(existsSync(inTree),`${inTree} is not in the tree (the candidate this record builds on)`).toBe(true);
 expect(readFileSync(inTree).equals(read(m.irsimRecord.file)!)).toBe(true);
 expect(m.irsimRecord.sourceCommit).toBe(m.identity.before.sourceCommit);
});
test('no gate is accepted by this record, only its own release\'s gates are named, and every not_run case has a reason (R1: ALG04 is not_run for R3, WB04 carries its limitation)',()=>{
 const m=manifest(),ids=m.release==='a0'?Object.keys(GATES_A0):m.release==='r6'?Object.keys(GATES_R6):m.release==='r5'?Object.keys(GATES_R5):m.release==='r4'?Object.keys(GATES_R4):m.release==='r3'?['G-PREP',tableR3(m.profile,m.scope).gate,'G-PHYS-PREP']:m.release==='r2b'?Object.keys(tableR2b(m.scope).gates):m.release==='r2a'?GATE_IDS_R2A:m.release==='r1.1'?GATE_IDS_R11:GATE_IDS;
 expect(Object.keys(m.gates).sort()).toEqual([...ids].sort());
 for(const g of ids)expect(m.gates[g].accepted,g).toBe(false);
 expect(m.accepted).toBe(false);expect(m.acceptedBy).toBeNull();
 if(m.release==='r4'){
  // contracts §10: R4 may be called complete only with every closing gate tested; a gate that is not tested must say which case is not_run and why (REC06, CLD03). G-CAL1 is recorded apart.
  for(const g of CLOSING_GATES_R4 as string[])if(m.gates[g].status!=='tested')expect((m.notRun as {id:string}[]).some(n=>(GATES_R4[g] as string[]).includes(n.id)),g).toBe(true);
  return;
 }
 if(m.release==='a0'){
  // A0: a release record (never a track record); every gate not tested names a not_run case of its own with a reason; G-CLOUD5 is tested only from x86-64 and Cloud Run evidence; G-ARM-HW and G-HIF-HW stay blocked_external
  expect(m.recordKind).toBe('release');
  for(const g of Object.keys(GATES_A0))if(m.gates[g].status!=='tested')expect((m.notRun as {id:string}[]).some(n=>(GATES_A0[g] as string[]).includes(n.id)),g).toBe(true);
  for(const g of Object.keys(EXTERNAL_GATES_A0))expect(m.externalGates[g]).toMatchObject({status:'blocked_external',accepted:false});
  for(const n of m.notRun as {id:string;reason:string}[])expect(n.reason,n.id).toMatch(/\S/);
  return;
 }
 if(m.release==='r6'){
  // R6: every gate not tested names a not_run case of its own with a reason; G-CLOUD4 is tested only from native x86-64 and Cloud Run evidence; the outside gates stay blocked_external
  for(const g of Object.keys(GATES_R6))if(m.gates[g].status!=='tested')expect((m.notRun as {id:string}[]).some(n=>(GATES_R6[g] as string[]).includes(n.id)),g).toBe(true);
  for(const g of Object.keys(EXTERNAL_GATES_R6))expect(m.externalGates[g]).toMatchObject({status:'blocked_external',accepted:false});
  for(const n of m.notRun as {id:string;reason:string}[])expect(n.reason,n.id).toMatch(/\S/);
  return;
 }
 if(m.release==='r5'){
  // a gate that is not tested must say which of its cases is not_run and why; the two outside gates are blocked_external and no case feeds them
  for(const g of CLOSING_GATES_R5 as string[])if(m.gates[g].status!=='tested')expect((m.notRun as {id:string}[]).some(n=>(GATES_R5[g] as string[]).includes(n.id)),g).toBe(true);
  for(const g of ['G-BENCH1','G-SAFE1'])expect(m.externalGates[g]).toMatchObject({status:'blocked_external',accepted:false});
  for(const n of m.notRun as {id:string;reason:string}[])expect(n.reason,n.id).toMatch(/\S/);
  return;
 }
 if(m.release==='r3'){for(const id of tableR3(m.profile,m.scope).requiredCases)expect(m.cases[id].status,id).toBe('tested');expect(m.capabilities.hardware).toBe('not_run');return;}
 for(const n of m.notRun as {id:string;reason:string}[])expect(n.reason,n.id).toMatch(/\S/);
 if(m.release==='r2b'){expect(Object.keys(m.gates)).toEqual(Object.keys(m.scope==='mobility'?tableR2b('mobility').gates:GATES_R2B));for(const g of ids)expect(m.gates[g].status).toBe(g==='G-HOST1'?'blocked_external':'tested');return;}
 if(m.release==='r1.1'){for(const g of ids)expect(m.gates[g].status,g).toBe('tested');return;}
 if(m.release==='r2a'){
  // G-CLOUD1 is always blocked_external (no deployment has been ordered, no CL01 producer exists); a part A gate may be blocked (D70) only as the record's own `blocked` names it;
  // every other gate is tested
  const blocked:string[]=m.blocked?.gates??[];expect(m.cl01).toBeUndefined();
  for(const g of ids)expect(m.gates[g].status,g).toBe(g==='G-CLOUD1'?'blocked_external':blocked.includes(g)?'blocked':'tested');
  return;
 }
 expect(m.cases.ALG04).toMatchObject({status:'not_run',reason:expect.stringMatching(/R3/)});
 // WB04 is tested with its limitation: the source serialises the movers, and no zone-contention rig exists for Webots
 expect(m.cases.WB04).toMatchObject({status:'tested',note:expect.stringMatching(/__venue_movement__/)});
 expect(m.cases.WB04.note).toMatch(/no zone-contention rig/);
});
test('INT15 screenshot of the Lab running MJ-BV01 on the real MuJoCo worker is in the R2a candidate',()=>{
 const m=manifest();if(m.release!=='r2a'||m.blocked?.gates?.includes('G-INT4'))return;
 expect(m.cases.INT15.status).toBe('tested');
 expect((m.artifacts as {file:string}[]).some(a=>a.file.startsWith('screens/lab-e2e-mujoco-coffee/')&&a.file.endsWith('/mujoco-coffee.png'))).toBe(true);
});
test('INT13 screenshot of the Lab running the coffee journey on the Webots arm is in the R1.1 candidate',()=>{
 const m=manifest();if(m.release!=='r1.1')return;
 expect(m.cases.INT13.status).toBe('tested');expect(readdirSync(join(dir!,'screens'))).toContain('webots-coffee.png');
});
test('INT11 screenshots (VI/JA/EN, desktop and tablet) are in the candidate when the Lab Webots journey was recorded',()=>{
 const m=manifest();if(m.release!=='r1')return;
 if(m.cases.INT11.status!=='tested')return;
 const shots=readdirSync(join(dir!,'screens'));
 for(const size of ['desktop','tablet'])for(const l of ['vi','ja','en'])expect(shots.some(f=>f.startsWith('webots-')&&f.includes(`-${size}-${l}.png`)),`${size}/${l}`).toBe(true);
});
test('the performance measurement is recorded and says it is a measurement, not a gate',()=>{
 const m=manifest();if(NO_CAMPAIGN.includes(m.release)){expect(m.performance).toBeNull();return;} // measured in R1; R1.1 and R2a add no measurement of their own
 expect(m.performance).toBe('performance.json');
 const perf=JSON.parse(read('performance.json')!.toString('utf8')) as Manifest;
 expect(perf.documentType).toBe('webots-performance-measurement');expect(perf.note).toMatch(/not a gate/);
 expect(perf.steadyState.perTickMs.p50).toBeGreaterThan(0);expect(perf.steadyState.perTickMs.p95).toBeGreaterThanOrEqual(perf.steadyState.perTickMs.p50);expect(perf.steadyState.realtimeFactor).toBeGreaterThan(0);
});
test('R5 closing decision (LAB_R5_CLOSING=1, LAB_R5_CUT): the decided scope closes only with its gates tested, no failed case, a reason for every exception, and CLD06 from a valid supplement',()=>{
 if(process.env.LAB_R5_CLOSING!=='1')return; // reading a partial candidate is the tests above; closing is asked for explicitly
 const m=manifest();expect(m.release,'LAB_R5_CLOSING=1 needs an R5 record').toBe('r5');
 const cloud=process.env.LAB_CLOUD_EVIDENCE_DIR?resolve(process.env.LAB_CLOUD_EVIDENCE_DIR):null;
 const cloudSupplementIssues=cloud?checkCloudRunR5Evidence((p:string)=>{const f=join(cloud,p);return existsSync(f)?readFileSync(f):null;},read('qualification.json')):null;
 // LAB_R5_CUT names the decided cut (default G-VIO1); G-CLOUD3 only on the decided CLD06 failure (scripts/sim-extension-r5.mjs, CUTTABLE_R5)
 const cut=(process.env.LAB_R5_CUT??'G-VIO1').split(','),verdict=checkR5Closing(m,{cut,cloudSupplementIssues});
 expect(verdict.issues).toEqual([]);expect(verdict).toMatchObject({closed:true,releaseName:cut.map(g=>CUTTABLE_R5[g]!.releaseName).join(', ')});
});
