// A1 Task 9 (FEA05, WEB20): the feasibility report in three languages, from the runtime's codes and numbers.
import {beforeEach,expect,test,vi} from 'vitest';
vi.hoisted(()=>{(globalThis as Record<string,unknown>).localStorage={getItem:()=>'en',setItem:()=>{}};(globalThis as Record<string,unknown>).document={documentElement:{lang:'en'}};});
import {setLocale} from '../../src/i18n';
import {reasonLabel,verdictLabel} from '../../src/armcell/model';
import {feasibilityReportDocument,feasibilityReportHtml} from '../../src/armcell/report-view';
import {reportWithCollision} from './arm-cell-fixtures';
beforeEach(()=>setLocale('en'));

test.each(['vi','ja','en'] as const)('FEA05: the report in %s names every station, verdict and reason in that language',lang=>{
 setLocale(lang);const r=reportWithCollision(),h=feasibilityReportHtml(r);
 for(const s of r.stations)expect(h).toContain(s.stationId);
 expect(h).toContain(verdictLabel('collision'));expect(h).toContain(verdictLabel('reachable'));expect(h).toContain(reasonLabel('SEGMENT_COLLISION'));expect(h).not.toMatch(/undefined|\[object|NaN/);
});
test('the report says it is not calibrated, not accepted, and concludes nothing about people',()=>{
 const h=feasibilityReportHtml(reportWithCollision());
 expect(h).toContain('Not calibrated');expect(h).toContain('Not accepted');expect(h).toContain('nothing about the safety of people');
});
test('the comparison row reads the predicted and simulated cycles, and says when no threshold is chosen',()=>{
 const r=reportWithCollision();r.comparison={scenarioId:'MJ-ARM-PP01',runId:'r1',reportSha256:'a'.repeat(64),predictedCycleTicks:553,simulatedCycleTicks:645,differenceTicks:-92,differenceFraction:-92/645,threshold:{value:null,chosenAfterData:true},within:null};
 const h=feasibilityReportHtml(r);expect(h).toContain('553');expect(h).toContain('645');expect(h).toContain('-14.3%');expect(h).toContain('No threshold chosen yet');
});
test('needs measurement lists each path with the stations it affects',()=>{
 const r=reportWithCollision();r.needsMeasurement=[{path:'/statics/3',basis:'assumed',affects:['nozzle-stand']}];
 const h=feasibilityReportHtml(r);expect(h).toContain('/statics/3');expect(h).toContain('nozzle-stand');
});
test('the print document is one file with no script and no external request',()=>{
 const d=feasibilityReportDocument(reportWithCollision());expect(d.startsWith('<!DOCTYPE html>')).toBe(true);expect(d).not.toMatch(/<script|src="http|href="http/);expect(d).toContain('@media print');
});
