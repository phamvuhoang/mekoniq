import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {beforeAll,expect,test} from 'vitest';
// @ts-expect-error plain ESM script
import {verifyReplayRecord} from '../../scripts/r4-replay-readback.mjs';
import {hashJson} from '../../packages/lab-runtime/src/v2/hash';
import {graspProgramExecutionDigest,matchesGraspProgramRecord,registeredGraspProgram} from '../../packages/lab-runtime/src/v2/perception/grasp-programs';
import {verifyNativeRecoveryCase} from '../../packages/lab-runtime/src/v2/perception/recovery-cell-evidence';
import {openReplayPackage} from '../../packages/lab-runtime/src/v2/replay/reader';
import {prepareWorldAdmission,type WorldAdmission} from '../../packages/lab-runtime/src/v2/simulation3d/world-evidence';
import type {RunReport} from '../../packages/lab-runtime/src/v2/report';

// The samples the public Lab ships are recordings of earlier source commits. The R4 recorder re-reads them with today's verifiers.
const replays=join('apps','lab','public','replays'),prefix='inputs/web/replays/';
const read=(p:string)=>{try{return readFileSync(join(replays,p.slice(prefix.length)));}catch{return null;}};

test('the shipped replay samples pass the R4 reader up to the browser receipt this test does not have',async()=>{
 const file=prefix+'catalog.json',sha256=createHash('sha256').update(read(file)!).digest('hex');
 expect(await verifyReplayRecord(read,{inputs:{webSamples:{file,sha256}}})).toEqual({
  WEB08:['WEB08_OFFLINE_RECEIPT_MISSING:drive-fault'],
  WEB10:['WEB10_OFFLINE_RECEIPT_MISSING:drive-fault','WEB10_OFFLINE_RECEIPT_MISSING:belief-recovery']});
},600_000);

// belief-recovery was captured with revision 1 of the two-stage grasp program, which no run starts on any more.
let report:RunReport,admission:WorldAdmission;
beforeAll(async()=>{
 const dir=prefix+'belief-recovery/';
 const replay=await openReplayPackage(read(dir+'manifest.json')!,async function*(a){yield read(dir+a.path+(a.encoding==='gzip'?'.bin':''))!;});
 report=replay.capturedReport as unknown as RunReport;
 const scene=JSON.parse(Buffer.from(await replay.readAsset('bundle/lab-world-scene.json')).toString()),files=new Map<string,Uint8Array>();
 for(const ref of scene.files)files.set(ref.path,await replay.readAsset('bundle/'+ref.path));
 admission=prepareWorldAdmission(scene,files);replay.close();
},600_000);
const SPEC={kind:'pulse',seed:42};
// without the world rows the verifier stops at a later check; the code tells whether the program identity got through
const codeOf=(r:RunReport,revision?:1)=>verifyNativeRecoveryCase(r,admission,[],SPEC,revision).then(()=>'pass',(e:Error)=>e.message);

test('the captured program is accepted only by a reader that names revision 1, and only with its exact digests',async()=>{
 expect(await codeOf(report)).toBe('RECOVERY_PROGRAM_IDENTITY');
 expect(await codeOf(report,1)).not.toBe('RECOVERY_PROGRAM_IDENTITY');
 const tampered:Record<string,(r:RunReport)=>void>={
  'ref revision':r=>{r.manifest.perception!.program!.revision=2;},
  'ref digest':r=>{r.manifest.perception!.program!.digest='0'.repeat(64);},
  'execution digest':r=>{r.manifest.perception!.program!.executionDigest='0'.repeat(64);},
  'recorded program':r=>{(r.manifest.armProgram!.graspProgram as {captureM:number}).captureM=0.071;},
  'contact limit added':r=>{r.manifest.armProgram!.programs.contact!.minCaptureOpeningM=0.076;},
 };
 for(const [name,change] of Object.entries(tampered)){const copy=structuredClone(report);change(copy);expect(await codeOf(copy,1),name).toBe('RECOVERY_PROGRAM_IDENTITY');}
},600_000);

test('a record of the current program does not pass as revision 1, nor the captured one as current',()=>{
 const arm=report.manifest.armProgram!,ref=report.manifest.perception!.program!,current=registeredGraspProgram(ref.id);
 expect(matchesGraspProgramRecord(ref.id,ref,arm)).toBe(false);
 expect(matchesGraspProgramRecord(ref.id,ref,arm,1)).toBe(true);
 const programs={...arm.programs,contact:{...arm.programs.contact!,minCaptureOpeningM:current.minCaptureOpeningM}};
 const now={...arm,graspProgram:current,programs,programsDigest:hashJson(programs)};
 const nowRef={id:current.id,revision:current.revision,digest:current.digest,executionDigest:graspProgramExecutionDigest(current,arm.graspOffsets!,programs.contact)};
 expect(matchesGraspProgramRecord(ref.id,nowRef,now)).toBe(true);
 expect(matchesGraspProgramRecord(ref.id,nowRef,now,1)).toBe(false);
});
