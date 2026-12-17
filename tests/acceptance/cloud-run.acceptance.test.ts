import {readFileSync} from 'node:fs';
import {expect,test} from 'vitest';
// @ts-expect-error plain ESM script without types
import {boundedEvidenceRead} from '../../scripts/r2b-readback.mjs';
// @ts-expect-error plain ESM script without types
import {verifyR4Directory} from '../../scripts/r4-readback.mjs';
// @ts-expect-error plain ESM script without types
import {verifyR5Directory} from '../../scripts/r5-readback.mjs';
// @ts-expect-error plain ESM script without types
import {verifyR6Directory} from '../../scripts/r6-readback.mjs';
// @ts-expect-error plain ESM script without types
import {readR6Supplement} from '../../scripts/r6-cloud.mjs';
// @ts-expect-error plain ESM script without types
import {verifyA0Directory} from '../../scripts/a0-readback.mjs';
// @ts-expect-error plain ESM script without types
import {readA0Supplement} from '../../scripts/a0-cloud.mjs';
// @ts-expect-error plain ESM script without types
import {checkCld06Rescore,checkCloudRunEvidence,checkCloudRunR4Evidence,checkCloudRunR5Evidence} from '../../scripts/cloud-run-qualification.mjs';
// @ts-expect-error plain ESM script without types
import {checkQualification} from '../../scripts/sim-extension-qualification.mjs';

test('a Cloud Run supplement passes its own release and base qualification checks',async()=>{
 const cloud=process.env.LAB_CLOUD_EVIDENCE_DIR,base=process.env.LAB_SIMEXT_EVIDENCE_DIR;
 expect(cloud,'LAB_CLOUD_EVIDENCE_DIR must select a recorded Cloud Run deployment').toBeTruthy();
 expect(base,'LAB_SIMEXT_EVIDENCE_DIR must select its base qualification').toBeTruthy();
 const reader=(root:string)=>(path:string)=>{try{return boundedEvidenceRead(root,path);}catch{return null;}};
 const readBase=reader(base!),bytes=readBase('qualification.json');expect(bytes).toBeTruthy();
 const record=JSON.parse(bytes!.toString());expect(['a0','r6','r5','r4','r2a']).toContain(record.release);
 if(record.release==='a0'){
  // G-CLOUD5: the A0 record keeps CLD10/CLD11 not_run; the supplement binds its exact bytes and the Mac baseline in its sentinels.json, and both cases are recomputed from the artifacts.
  // CLD11 tested with CLD10 failed is a recorded result, never a pass of the gate.
  expect(await verifyA0Directory(base!)).toEqual([]);
  expect(await readA0Supplement(cloud!,bytes,readBase('sentinels.json'),{candidate:record.candidateId})).toEqual({CLD10:[],CLD11:[]});
 }else if(record.release==='r6'){
  // G-CLOUD4: the R6 record keeps CLD07–CLD09 not_run; CLD07/CLD09 from the native artifact, CLD08 only once cloud/ is recorded (LAB_R6_EXPECT_CLD08=1 requires it)
  expect(await verifyR6Directory(base!)).toEqual([]);
  const cases=await readR6Supplement(cloud!,bytes);
  expect({CLD07:cases.CLD07,CLD09:cases.CLD09}).toEqual({CLD07:[],CLD09:[]});
  if(process.env.LAB_R6_EXPECT_CLD08==='1')expect(cases.CLD08).toEqual([]);else expect([[],['CLD08_NOT_RUN:deploy_order_pending']]).toContainEqual(cases.CLD08);
 }else if(record.release==='r5'){
  // CLD06: the R5 record keeps CLD06 not_run (deploy_order_pending); the supplement binds to its exact bytes
  expect(await verifyR5Directory(base!)).toEqual([]);
  // R6 (user decision 2026-12-02): with LAB_CLD06_RESCORE the 10-tick re-score of the same supplement is the verdict; the R5 5-tick verdict stays as recorded (failed)
  const rescore=process.env.LAB_CLD06_RESCORE;
  if(rescore)expect(checkCld06Rescore(reader(cloud!),bytes,readFileSync(rescore))).toEqual([]);
  else expect(checkCloudRunR5Evidence(reader(cloud!),bytes)).toEqual([]);
 }else if(record.release==='r4'){
  expect(await verifyR4Directory(base!)).toEqual([]);
  expect(checkCloudRunR4Evidence(reader(cloud!),bytes)).toEqual([]);
 }else{
  expect(checkQualification(record,readBase)).toEqual([]);
  expect(checkCloudRunEvidence(reader(cloud!),bytes)).toEqual([]);
 }
},1200000); // R4 and R5 re-verify the full nested evidence directory.
