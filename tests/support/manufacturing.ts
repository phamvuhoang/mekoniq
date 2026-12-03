// Shared R7.1 test inputs: the HW-B electrical bundle and its hardware candidate package, built in process the way tests/unit/electrical-package.test.ts does.
import {readFile} from 'node:fs/promises';
import {compileElectrical} from '../../packages/lab-runtime/src/engineering/electrical/compile';
import {buildHardwareCandidate} from '../../packages/lab-runtime/src/engineering/electrical/package';
import {loadDriveBase} from '../../packages/lab-runtime/src/engineering/electrical/documents-store';
import type {ElectricalBundleV1} from '../../packages/lab-runtime/src/engineering/electrical/contracts';
import type {CadTreeV1,ConfigOptionsV1,MbomPlanV1,QuotePolicyV1} from '../../packages/lab-runtime/src/engineering/manufacturing/contracts';
import {shippedContext} from './electrical';

export const HUB_LINE='eld/part/zltech-zllg65asm250:96166548';
export async function hwbCandidate(){
 const {context,policy,safety,catalog}=await shippedContext('serve-hw-b-v1'),driveBase=await loadDriveBase('robotics/simulation-mujoco/fixtures/drive-v1');
 const r=compileElectrical({design:context.design,resolved:context.resolved,project:context.project,catalog,policy,safety,driveAxisIds:['amr-1/wheel-left','amr-1/wheel-right'],schemaHash:'7'.repeat(64),driveBase});
 const bundle=r.bundle as ElectricalBundleV1;
 const {files,manifest}=buildHardwareCandidate({bundle,design:context.design,policy,safety,context,drive:{changes:[],confirmed:[],manufacturerGroups:0}});
 return {bundle,files,manifest,context,policy,safety};
}
const fixture=async<T>(name:string)=>JSON.parse(await readFile(`robotics/manufacturing/fixtures/${name}`,'utf8')) as T;
export const refTree=()=>fixture<CadTreeV1>('serve-cad-ref-v1.json');
export const refMbom=()=>fixture<MbomPlanV1>('serve-mbom-hw-b-ref-v1.json');
export const refPolicy=()=>fixture<QuotePolicyV1>('quote-policy-ref-v1.json');
export const refOptions=()=>fixture<ConfigOptionsV1>('serve-options-ref-v1.json');
