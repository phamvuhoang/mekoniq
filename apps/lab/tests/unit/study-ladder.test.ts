import {expect,test,vi} from 'vitest';
vi.hoisted(()=>{(globalThis as Record<string,unknown>).localStorage={getItem:()=>'vi',setItem:()=>{}};(globalThis as Record<string,unknown>).document={documentElement:{lang:'vi'}};});
import {setLocale} from '../../src/i18n';
import {evidenceLadder,NOT_APPLICABLE} from '../../src/reports/ladder';
import {ladderStripHtml,ladderSummary,subjectName} from '../../src/reports/ladder-view';
import {evaluateStudy} from '../../src/studies/evaluate';
import {sampleStudy} from '../../src/studies/samples';
const ladder=(edit:(d:ReturnType<typeof sampleStudy>)=>void=()=>{},v='drive-v1')=>{const d=sampleStudy(v);edit(d);return evidenceLadder('study',{result:evaluateStudy(d,[])});};
test('EMS13 the example: rung 2 not applicable, rung 3 from the requirement, rungs 4 and 5 without a linked run, claim 3',()=>{
 const d=sampleStudy('drive-v1'),r=evaluateStudy(d,[]),l=evidenceLadder('study',{result:r});
 expect(l.rungs.map(x=>x.status)).toEqual(['tested','not_applicable','tested','not_run','not_run','not_run','not_run']);
 expect(l.rungs.map(x=>x.reason)).toEqual([null,'STUDY_NOT_DRAWN',null,'NO_LINKED_RUN','NO_LINKED_RUN','NO_EVIDENCE','NO_SIDECAR']);
 expect(l.claim).toBe(3);expect(l.split).toEqual([]);expect(l.rungs[0]!.digests).toEqual({study:r.documentDigest});
 expect(l.rungs[0]!.facts).toEqual([{k:'study',v:r.documentDigest.slice(0,12)},{k:'studyModel',v:'drive-v1'}]);
 expect(l.rungs[2]!.labels).toEqual([{kind:'model',value:'assumed'}]);expect(l.rungs[2]!.facts).toEqual([{k:'margin',v:'0.237 N·m'}]);
 expect(ladderSummary(l)).toBe('Đã kiểm tĩnh. Chưa đo trên thiết bị. Chưa có người chấp nhận.');
});
test('EMS13 rung 3 follows the requirement; without a requirement the claim is 1',()=>{
 const none=ladder(d=>{delete d.requirement;});expect(none.claim).toBe(1);expect(none.rungs[2]).toMatchObject({status:'not_run',reason:'NO_REQUIREMENT'});
 const bad=ladder(d=>{d.parameters.continuousMotorTorqueNm!.value=0.05;});expect(bad.claim).toBe(1);expect(bad.rungs[2]).toMatchObject({status:'failed',reason:'REQUIREMENT_NOT_MET'});
 expect(ladder(d=>{delete d.parameters.gearRatio;}).rungs[2]).toMatchObject({status:'not_run',reason:'MISSING_INPUT'});
 expect(ladder(d=>{d.parameters.driveDuty={value:0.8,unit:'1',source:{kind:'assumed',note:'t'}};},'energy-v1').rungs[2]).toMatchObject({status:'not_run',reason:'OUTSIDE_MODEL_DOMAIN'});
 const empty=evidenceLadder('study',{result:null});expect(empty.claim).toBe(0);expect(empty.rungs[0]).toMatchObject({status:'not_run',reason:'LAB_NOT_LOADED'});expect(empty.rungs[2]).toMatchObject({status:'not_run',reason:'LAB_NOT_LOADED'});
 expect(NOT_APPLICABLE).toEqual([{subject:'drive',rung:2,reason:'NOTHING_TO_DRAW'},{subject:'study',rung:2,reason:'STUDY_NOT_DRAWN'}]);
});
test.each(['vi','ja','en'] as const)('the strip of a study has every string in %s',lang=>{
 setLocale(lang);
 for(const l of [ladder(),ladder(d=>{delete d.requirement;}),ladder(d=>{d.parameters.continuousMotorTorqueNm!.value=0.05;}),ladder(d=>{delete d.parameters.gearRatio;})]){
  const html=ladderStripHtml(l,{testid:'study-ladder'});expect(html).not.toContain('undefined');expect(html).not.toMatch(/<(b|dt|small|p)(\s[^>]*)?>\s*<\//);expect(html).toContain(subjectName('study'));expect(html).not.toContain('href="#');
 }
 setLocale('vi');expect(subjectName('study')).toBe('Nghiên cứu kỹ thuật');
});
test('rung 3 carries no level label when no output can be computed',()=>{
 expect(ladder().rungs[2]!.labels).toEqual([{kind:'model',value:'assumed'}]);
 expect(ladder(d=>{delete d.parameters.massKg;}).rungs[2]!.labels).toEqual([]);
});
