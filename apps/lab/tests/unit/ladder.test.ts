import {expect,test} from 'vitest';
import {ladderOf,NOT_APPLICABLE,type Ladder,type RungInput} from '../../src/reports/ladder';
const t=(rung:number,extra:Partial<RungInput>={}):RungInput=>({rung:rung as RungInput['rung'],status:'tested',...extra});
const SHA='a'.repeat(64);
const sidecar={schemaVersion:1,documentType:'review-acceptance',recordSha256:SHA,acceptedBy:'reviewer',acceptedAt:'2026-12-02T03:27:04Z',gates:['G-X1']};
const booleans=(v:unknown):number=>typeof v==='boolean'?1:v&&typeof v==='object'?Object.values(v).reduce<number>((n,x)=>n+booleans(x),0):0;

test('the output always has seven rungs in order; a missing rung is not_run with NO_EVIDENCE',()=>{
 const l=ladderOf('arm_task',[t(1)]);
 expect(l.rungs.map(r=>r.rung)).toEqual([1,2,3,4,5,6,7]);
 expect(l.rungs[1]).toMatchObject({status:'not_run',reason:'NO_EVIDENCE',note:null});
 expect(Object.keys(l).sort()).toEqual(['claim','gaps','rungs','split','subject']);
});
test('LAD02 Scene2Sim: rung 3 tested, rung 4 not_run, rung 5 absent → claim 3, a named gap at 4, no boolean anywhere',()=>{
 const l=ladderOf('arm_task',[t(1),t(2),t(3),{rung:4,status:'not_run',reason:'MOCK_PLANT'}]);
 expect(l.claim).toBe(3);
 expect(l.gaps.slice(0,2)).toEqual([{rung:4,status:'not_run',reason:'MOCK_PLANT'},{rung:5,status:'not_run',reason:'NO_EVIDENCE'}]);
 expect(booleans(l)).toBe(0);
 for(const k of ['passed','ok','verified','ready'])expect(JSON.stringify(l)).not.toContain(`"${k}"`);
});
test('LAD03 a tested rung above a gap is kept, marked floating, and does not raise the claim',()=>{
 const l=ladderOf('arm_task',[t(1),t(2),t(3),{rung:4,status:'failed',reason:'SWEEP_HIT'},t(5)]);
 expect(l.claim).toBe(3);expect(l.rungs[4]).toMatchObject({status:'tested',note:'floating'});
 expect(l.gaps.map(g=>g.rung)).toEqual([4,6,7]);
});
test('VL-10 a not_applicable rung from the table is skipped when the claim is computed',()=>{
 expect(ladderOf('drive',[t(1),{rung:2,status:'not_applicable'},t(3)]).claim).toBe(3);
 expect(ladderOf('drive',[t(1),{rung:2,status:'not_applicable'},t(3)]).rungs[1]!.reason).toBe('NOTHING_TO_DRAW');
});
test('LAD07 not_applicable outside the table is refused; evidence cannot declare it',()=>{
 expect(NOT_APPLICABLE).toEqual([{subject:'drive',rung:2,reason:'NOTHING_TO_DRAW'},{subject:'study',rung:2,reason:'STUDY_NOT_DRAWN'}]);
 expect(()=>ladderOf('arm_task',[t(1),{rung:4,status:'not_applicable'}])).toThrow('LADDER_NOT_APPLICABLE_REFUSED:arm_task:4');
 expect(()=>ladderOf('venue',[{rung:2,status:'not_applicable'}])).toThrow('LADDER_NOT_APPLICABLE_REFUSED:venue:2');
});
test('P2 rungs 6 and 7 cannot be handed in as tested',()=>{
 expect(()=>ladderOf('drive',[t(6)])).toThrow('LADDER_RUNG_GUARDED:6');
 expect(()=>ladderOf('drive',[t(7)])).toThrow('LADDER_RUNG_GUARDED:7');
 expect(ladderOf('venue',[{rung:6,status:'blocked_external',reason:'SITE_GATES_EXTERNAL'}]).rungs[5]).toMatchObject({status:'blocked_external',reason:'SITE_GATES_EXTERNAL'});
});
test('LAD04 rung 7: no sidecar is not_run, a sidecar bound to another sha256 is failed, a valid sidecar is tested',()=>{
 const seven=(o:Parameters<typeof ladderOf>[2])=>ladderOf('arm_task',[],o).rungs[6]!;
 expect(seven(undefined)).toMatchObject({status:'not_run',reason:'NO_SIDECAR'});
 expect(seven({acceptance:{recordSha256:SHA,sidecar:null}})).toMatchObject({status:'not_run',reason:'NO_SIDECAR'});
 expect(seven({acceptance:{recordSha256:'b'.repeat(64),sidecar}})).toMatchObject({status:'failed',reason:'SIDECAR_SHA_MISMATCH'});
 const ok=seven({acceptance:{recordSha256:SHA,sidecar}});
 expect(ok.status).toBe('tested');expect(ok.facts).toContainEqual({k:'acceptedBy',v:'reviewer'});expect(ok.facts).toContainEqual({k:'gates',v:'G-X1'});
});
test.each([['uppercase sha256',{...sidecar,recordSha256:SHA.toUpperCase()}],['acceptedAt is not an instant',{...sidecar,acceptedAt:'yesterday'}],['empty acceptedBy',{...sidecar,acceptedBy:''}],
 ['acceptedAt is not a real instant',{...sidecar,acceptedAt:'2026-99-99T99:99:99Z'}],['acceptedAt on 31 February',{...sidecar,acceptedAt:'2026-02-31T10:00:00Z'}],['wrong documentType',{...sidecar,documentType:'qualification'}],['an array',[sidecar]],['a string','accepted']])('Review Focus 4: a near-miss sidecar (%s) is failed, never tested',(_n,bad)=>{
 expect(ladderOf('arm_task',[],{acceptance:{recordSha256:SHA,sidecar:bad}}).rungs[6]).toMatchObject({status:'failed'});
});
test('LAD05 rung 6 is never tested from protocol_double or from synthetic or simulated numbers',()=>{
 const six=(m:NonNullable<Parameters<typeof ladderOf>[2]>['measurement'])=>ladderOf('drive',[],{measurement:m}).rungs[5]!;
 expect(six({origin:'measured',link:'protocol_double',ref:'s1'})).toMatchObject({status:'not_run',reason:'NOT_HARDWARE_LINK'});
 expect(six({origin:'synthetic',link:'hardware',ref:'s1'})).toMatchObject({status:'not_run',reason:'NOT_MEASURED'});
 expect(six({origin:'simulated',link:'hardware',ref:'s1'})).toMatchObject({status:'not_run',reason:'NOT_MEASURED'});
 const ok=six({origin:'measured',link:'hardware',ref:'s1'});
 expect(ok.status).toBe('tested');expect(ok.labels).toEqual([{kind:'link',value:'hardware'},{kind:'measurement',value:'measured'}]);
});
test('LAD06 two tested rungs on two digests of one object: the split is flagged and the claim counts only the newest revision',()=>{
 const rungs=[t(1,{digests:{venue:'A'}}),t(2,{digests:{venue:'B'}}),t(3,{digests:{venue:'A'}})];
 const page=ladderOf('venue',rungs,{current:{venue:'B'}});                 // the page says B is open
 expect(page.claim).toBe(0);expect(page.rungs.map(r=>r.note).slice(0,3)).toEqual(['stale','floating','stale']);
 expect(page.split).toEqual([{object:'venue',rungs:[1,3]}]);
 const none=ladderOf('venue',rungs);                                        // no current: the highest tested rung (3, digest A) is the reference
 expect(none.claim).toBe(1);expect(none.rungs[1]!.note).toBe('stale');expect(none.split).toEqual([{object:'venue',rungs:[2]}]);
 expect(none.gaps.map(g=>g.rung)).toContain(2);
 expect(ladderOf('venue',[t(1,{digests:{venue:'A'}}),t(2,{digests:{venue:'A'}}),t(3,{digests:{navigationModel:'N'}})]).split).toEqual([]);   // different objects are not a split
});
test('the function is pure: same input, same output, input not mutated',()=>{
 const rungs=Object.freeze([Object.freeze(t(1,{digests:Object.freeze({venue:'A'}) as Record<string,string>}))]);
 expect(ladderOf('venue',rungs)).toEqual(ladderOf('venue',rungs));
});
