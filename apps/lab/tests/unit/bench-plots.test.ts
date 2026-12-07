import {test,expect} from 'vitest';
import {trialSeries} from '../../src/reports/bench-plots';
test('compares four channels on their own recorded time stamps and keeps the gaps',()=>{
 const trial={timesNs:[0,4e6,8e6],channels:{command:[0,2,2],encoder:[0,null,1]}};
 const prediction=[{timeNs:4e6,nominalRadS:2,fittedRadS:1},{timeNs:8e6,nominalRadS:2,fittedRadS:2}];
 const [cmd,fb,base,fit]=trialSeries(trial,prediction);
 expect(cmd.points[1]).toEqual([.004,2]);expect(fb.points[1]).toEqual([.004,NaN]);
 expect(base.points).toEqual([[.004,2],[.008,2]]);expect(fit.points).toEqual([[.004,1],[.008,2]]);
 expect(trialSeries(trial,[])[3].points).toEqual([]);
});
