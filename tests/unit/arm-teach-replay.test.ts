import {expect,test} from 'vitest';
import {replayTeachRecord,type RawPlant} from '../../packages/lab-runtime/src/v2/armtask/replay';
import {stateDigestOf,type TeachTick,type ArmTeachRecordV1} from '../../packages/lab-runtime/src/v2/armtask/teach-record';
const q=[0,0,0,0,0,0],hash='a'.repeat(64),initial={q,props:[],gripperOpeningM:.08};
const tick:TeachTick={tick:1,command:null,placements:[],targets:{q,gripperOpeningM:.08},state:{...initial,dq:q,dqBasis:'derived',heldPropIds:[],collisionIds:[]}};
const identity:ArmTeachRecordV1['identity']={runId:'a',scenario:{id:'ARM-TEACH01',revision:1,hash},seed:42,fixture:{id:'arm-cell-v1',revision:1},sceneDigest:hash,policyDigest:hash,plant:{id:'mock_arm',engineVersion:null},platform:'test'};
const manifest:ArmTeachRecordV1={schemaVersion:1,documentType:'arm-teach-record',accepted:false,identity,initial,coverage:{firstTick:1,lastTick:1,complete:true},chunks:[],terminalReason:'RUN_CANCELLED',stateDigest:stateDigestOf([tick.state])};
let applied=0;const plant:RawPlant={async stepRaw(t){applied++;return {tick:1,q:t.q,gripperOpeningM:t.gripperOpeningM,collisionIds:[],heldPropIds:[],props:[]};}};
async function replay(over:Partial<Parameters<typeof replayTeachRecord>[0]>={}){const it=replayTeachRecord({record:{manifest,ticks:[tick],manifestSha256:hash},plant,identity,initial,...over});let n=await it.next();while(!n.done)n=await it.next();return n.value;}
test('raw targets reproduce a state digest and identify the first changed joint',async()=>{expect(await replay()).toMatchObject({match:true,mode:'exact',stateDigest:manifest.stateDigest});
 const changed=structuredClone(tick);changed.targets.q=[0,0,.1,0,0,0];expect(await replay({record:{manifest,ticks:[changed],manifestSha256:hash}})).toMatchObject({match:false,firstDivergence:{tick:1,quantity:'q',index:2}});
});
test('platform, identity and initial state are checked before any target is applied',async()=>{applied=0;
 await expect(replay({identity:{...identity,platform:'another'}})).rejects.toThrow('REPLAY_PLATFORM_DIFFERS');await expect(replay({identity:{...identity,seed:3}})).rejects.toThrow('REPLAY_IDENTITY_MISMATCH');
 await expect(replay({initial:{...initial,gripperOpeningM:0}})).rejects.toThrow('REPLAY_INITIAL_STATE_MISMATCH');expect(applied).toBe(0);
 expect(await replay({identity:{...identity,platform:'another'},tolerance:{qRad:0,dqRadS:0,gripperM:0,propM:0}})).toMatchObject({mode:'tolerance',match:true});
});
