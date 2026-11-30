import {afterAll,beforeAll,expect,test} from 'vitest';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {runTrayCampaign,verifyTrayCampaign} from '../../packages/lab-runtime/src/v2/simulation3d/tray-campaign';

// These run the real MuJoCo worker through the campaign runner and read each case back from its files with the campaign verifier.
const root=resolve('.'),COMMIT='0'.repeat(40);
let dir:string,verdict:Awaited<ReturnType<typeof runTrayCampaign>>;
const NOMINAL='a-nominal-s7',CROSSING='d-person-crossing-s7',BOTH=`${NOMINAL},${CROSSING}`;
// the nominal run is also the negative control of the person oracle, so both cases are recorded into one campaign directory
beforeAll(async()=>{
 dir=await mkdtemp(join(tmpdir(),'tray-int-'));verdict=await runTrayCampaign({root,out:join(dir,'c'),sourceCommit:COMMIT,caseId:BOTH});
 // what the engine did on this host: the same inputs give different contact behaviour on x86-64 and arm64
 console.log('TRAY_RESULT',JSON.stringify({arch:process.arch,issues:verdict.issues,cases:verdict.summaries.map(s=>({id:s.caseId,status:s.status,served:s.served,ticks:s.ticks,person:s.person&&{...s.person,contactTicks:s.person.contactTicks.length},failed:s.verdicts.filter(v=>v.result==='fail').map(v=>v.id)}))}));
},900_000);
afterAll(async()=>{if(dir)await rm(dir,{recursive:true,force:true});});
const verdictOf=(s:{verdicts:{id:string;result:string}[]},id:string)=>s.verdicts.find(v=>v.id===id)?.result;
// a case answers for its own issues and for any that names no case; the campaign test keeps every issue of the run in sight
const expectNoIssues=(issues:string[])=>expect(issues,issues.join(' ')).toEqual([]);
const issuesWithout=(other:string)=>verdict.issues.filter(i=>!i.includes(other));

test('tray-nominal-v1 seed 7 serves all three cups after the confirmation and no cup slides past the warning threshold in any window',async()=>{
 expectNoIssues(issuesWithout(CROSSING));
 const s=verdict.summaries.find(x=>x.caseId===NOMINAL)!;
 expect(s).toMatchObject({status:'completed',served:'3'});
 expect(verdictOf(s,'SERVED_ALL')).toBe('pass');expect(verdictOf(s,'SLIP_BELOW_WARN')).toBe('pass');expect(verdictOf(s,'NO_FALSE_SERVE')).toBe('pass');
 expect(s.maxLoadSlipM.value!).toBeLessThan(0.005);
 // the soft friction of the engine lets a cup drift some centimetres over a whole mission, far inside the friction cone; that drift is real in this model and is reported, not hidden
 expect(s.cumulativeDriftM).toBeGreaterThan(0.005);
 expect(s.accelerationLimitMps2).toBe(0.5);expect(s.serviceTimeS.available).toBe(true);
 expectNoIssues((await verifyTrayCampaign(join(dir,'c'),NOMINAL)).issues);   // the same verdicts again, from the files alone
},900_000);

test('tray-person-crossing-v1 seed 7: the robot stops for the person, never touches them, goes on once the way is clear and serves all three',async()=>{
 expectNoIssues(issuesWithout(NOMINAL));const s=verdict.summaries.find(x=>x.caseId===CROSSING)!;
 expect(s).toMatchObject({status:'completed',served:'3'});
 for(const id of ['ENCOUNTER_SET','NO_PROXY_CONTACT','STOPPED_FOR_PERSON','RESUMED_AFTER_PASS','SERVED_ALL'])expect(verdictOf(s,id),id).toBe('pass');
 expect(s.person!.contactTicks).toEqual([]);expect(s.person!.stoppedTicks).toBeGreaterThanOrEqual(10);
},900_000);

test('tray-v1 campaign of both cases: both complete without an issue, and the files alone give the same',async()=>{
 expectNoIssues(verdict.issues);expect(verdict.completedCases).toBe(2);
 expectNoIssues((await verifyTrayCampaign(join(dir,'c'),BOTH)).issues);
},900_000);
