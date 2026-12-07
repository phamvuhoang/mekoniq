import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import Ajv from 'ajv';
import type {ArmTeachPolicyV1} from '../../../../contracts/generated/navigation2d';
import policySchema from '../../../../contracts/schemas/arm-teach-policy-v1.schema.json';
import {hashJson} from '../hash';
export type {ArmTeachPolicyV1};
export const ARM_TEACH_FIXTURE_ID='arm-teach-v1';
const validPolicy=new Ajv().compile<ArmTeachPolicyV1>(policySchema);
export function readTeachPolicy(workerRoot:string):ArmTeachPolicyV1{
 const dir=join(workerRoot,'fixtures',ARM_TEACH_FIXTURE_ID),name='arm-teach-policy-v1.json';
 try{
  const bytes=readFileSync(join(dir,name)),manifest=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8')),doc:unknown=JSON.parse(bytes.toString('utf8'));
  if(manifest.files[name]!==createHash('sha256').update(bytes).digest('hex')||!validPolicy(doc))throw Error('shape or bytes');
  const {digest,...fields}=doc;
  if(hashJson(fields)!==digest||doc.jog.stopWithinTicks.value<2*doc.jog.maxSegmentTicks.value)throw Error('digest or stopping bound');
  return doc;
 }catch(error){throw new Error('ARM_TEACH_POLICY_INVALID',{cause:error});}
}
