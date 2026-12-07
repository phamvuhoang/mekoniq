import {test,expect} from 'vitest';
import {validReportShape} from '../../src/reports/report-shape';
import {coffeeReplay} from '../support/coffee-replay';
test('KTW02 simulation reports still need simulated access',()=>{
 const report=coffeeReplay().report;
 expect(validReportShape(report)).toBe(true);
 const {access,...withoutAccess}=report.manifest;expect(access).toBe('simulated');
 expect(validReportShape({...report,manifest:withoutAccess})).toBe(false);
 expect(validReportShape({...report,manifest:{...report.manifest,access:'hardware'}})).toBe(false);
});
