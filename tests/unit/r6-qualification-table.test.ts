// S11: the R6 case table and the artifact checks of scripts/r6-readback.mjs, on the shipped sample report (built by the source from a recorded RDY03 run).
import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
// @ts-expect-error plain ESM script
import {CASES_R6,GATES_R6,SUITES_R6,qualifyR6Structure} from '../../scripts/sim-extension-r6.mjs';
// @ts-expect-error plain ESM script
import {checkFleetAndReport,checkVenueMission} from '../../scripts/r6-readback.mjs';

type Case={suites?:string[];notRun?:string;input?:string};
const report=JSON.parse(readFileSync(new URL('../../apps/lab/public/samples/venue-report/report.json',import.meta.url),'utf8'));

test('every R6 case sits in exactly one gate, every suite a case names exists, the cloud cases say why they are not run',()=>{
 const inGates=Object.values(GATES_R6 as Record<string,string[]>).flat();
 expect(inGates.sort()).toEqual(Object.keys(CASES_R6).sort());
 expect(new Set(inGates).size).toBe(inGates.length);
 const suites=new Set((SUITES_R6 as {id:string}[]).map(s=>s.id));
 for(const [id,c] of Object.entries(CASES_R6 as Record<string,Case>)){
  if(c.notRun)expect(id).toMatch(/^CLD0[789]$/);else if(!c.input)expect(c.suites!.length,id).toBeGreaterThan(0);
  for(const s of c.suites??[])expect(suites.has(s),`${id}:${s}`).toBe(true);
 }
 expect(Object.keys(CASES_R6)).toHaveLength(22);
});
test('all suites green and every artifact read back: six gates tested, G-CLOUD4 not_run; one missing artifact makes its case not_run, a broken one failed',()=>{
 const suites=(SUITES_R6 as {id:string;kind:string}[]).map(s=>({id:s.id,kind:s.kind,exitCode:0,result:{summary:{passed:3,failed:0,skipped:0,total:3}}}));
 const ok=Object.fromEntries(Object.keys(CASES_R6).map(id=>[id,{status:'tested',issues:[]}]));
 const q=qualifyR6Structure({suites,lab:true,sourceCommit:'a'.repeat(40),artifactDispositions:ok});
 expect(Object.fromEntries(Object.entries(q.gates as Record<string,{status:string}>).map(([g,x])=>[g,x.status]))).toEqual({'G-VEN1':'tested','G-CLR1':'tested','G-RDY1':'tested','G-IMP1':'tested','G-WEB4':'tested','G-REG7':'tested','G-CLOUD4':'not_run'});
 const missing=qualifyR6Structure({suites,lab:true,sourceCommit:'a'.repeat(40),artifactDispositions:{...ok,RDY03:{status:'not_run',issues:['FLEET_COMPARISON_MISSING']},REG07:{status:'failed',issues:['R5_RECORD_TUPLE_MISMATCH']}}});
 expect([missing.cases.RDY03.status,missing.gates['G-RDY1'].status,missing.cases.REG07.status,missing.gates['G-REG7'].status]).toEqual(['not_run','not_run','failed','failed']);
 const red=qualifyR6Structure({suites:suites.map(s=>s.id==='clr-unit'?{...s,exitCode:1,result:{summary:{passed:2,failed:1,skipped:0,total:3}}}:s),lab:true,sourceCommit:'a'.repeat(40),artifactDispositions:ok});
 expect(red.gates['G-CLR1'].status).toBe('failed');
});
test('RDY03 artifacts: the real comparison and report re-seal and bind; a changed number breaks the seal, a lost repeat is refused',async()=>{
 expect(await checkFleetAndReport(report.fleet,report)).toEqual([]);
 const tampered=structuredClone(report.fleet);tampered.single.makespanS+=1;
 expect(await checkFleetAndReport(tampered,report)).toEqual(expect.arrayContaining(['FLEET_SEAL']));
 const r2=structuredClone(report);r2.limitations=r2.limitations.filter((c:string)=>c!=='REPORT_MODEL_OBSERVATION');
 expect(await checkFleetAndReport(report.fleet,r2)).toEqual(expect.arrayContaining(['REPORT_SEAL','REPORT_LIMITATIONS']));
 expect(await checkFleetAndReport(null,report)).toEqual(['FLEET_COMPARISON_MISSING']);
});
test('VEN04 artifact: completed FD01 on the venue with every identity, otherwise named',()=>{
 const h='a'.repeat(64),good={case:'VEN04',venue:{id:'v',revision:1,digest:h},scene:{sceneDigest:h},bundleDigest:h,scenario:{id:'IR-VEN-FD01',basedOn:{id:'FD01'}},outcome:{status:'completed'}};
 expect(checkVenueMission(good)).toEqual([]);
 expect(checkVenueMission({...good,outcome:{status:'needs_attention'}})).toEqual(['VENUE_MISSION_NOT_COMPLETED']);
 expect(checkVenueMission(null)).toEqual(['VENUE_MISSION_MISSING']);
});
