import {readFileSync} from 'node:fs';
import {expect,test,vi} from 'vitest';
vi.hoisted(()=>{(globalThis as Record<string,unknown>).localStorage={getItem:()=>'vi',setItem:()=>{}};(globalThis as Record<string,unknown>).document={documentElement:{lang:'vi'}};});
import {samplesPanel,type SamplesState} from '../../src/ui/samples-panel';
import type {ArmTaskReportV1} from '../../src/shared/navigation2d';
const report=JSON.parse(readFileSync(new URL('../../public/samples/arm-task/arm-task-report.json',import.meta.url),'utf8')) as ArmTaskReportV1;
const manifest=JSON.parse(readFileSync(new URL('../../public/samples/arm-task/manifest.json',import.meta.url),'utf8'));
const entry={id:'arm-task',kind:'arm_task',manifest:'samples/arm-task/manifest.json',sha256:'0'.repeat(64),calibration:'not_calibrated',accepted:false} as const;
const state:SamplesState={entries:[entry],error:'',open:'arm-task',verify:{ok:true,mismatched:[]},hardware:null,stop:null,armTask:{manifest,report}};

test('WEB38 the arm task sample shows the ladder strip above the report, with no viewer on that page',()=>{
 const html=samplesPanel(state);
 expect(html).toContain('data-testid="arm-ladder"');expect(html.indexOf('data-testid="arm-ladder"')).toBeLessThan(html.indexOf('data-testid="arm-task-report"'));
 expect(html).toMatch(/<li data-rung="2" data-status="not_run"/);expect(html).toContain('Trang này không vẽ model');
});
test('a sample that failed its checksum shows no strip',()=>{
 expect(samplesPanel({...state,verify:{ok:false,mismatched:['arm-task-report.json']}})).not.toContain('arm-ladder');
});
