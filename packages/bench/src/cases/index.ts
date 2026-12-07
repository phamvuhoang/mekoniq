// Every registered bench case, by id: the evidence reader (K05) re-runs a case's evaluate on its stored trace.
import type {BenchKitV1,BenchPolicy} from '../contracts';
import {CONFORMANCE_CASES} from './conformance';
import {IDENTITY_CASES} from './identity';
import {MEASURE_CASES} from './measure';
import {SENSOR_CASES} from './sensors';
import type {BenchCase,CaseTrace,CaseVerdict} from './types';
export type * from './types';
export {CONFORMANCE_CASES,FIRST_MOTION,trackingCase} from './conformance';
export {IDENTITY_CASES,IDENTITY_STRINGS,identityScan,reliedObjects,simDescriptions} from './identity';
export {MEASURE_CASES,cycleClock,lagTrialsOf,trialRows,type LagTrial} from './measure';
export {LIDAR_RANGE_M,SENSOR_CASES,scanRows,toLidarScan,type Ld19Frame} from './sensors';
/** The production registry, frozen (as are its groups and every case): a test that needs a stand-in passes its own list to the flow, never edits this one. */
export const BENCH_CASES:readonly BenchCase[]=Object.freeze([...IDENTITY_CASES,...CONFORMANCE_CASES,...MEASURE_CASES,...SENSOR_CASES]);
export const benchCase=(id:string):BenchCase|undefined=>BENCH_CASES.find(c=>c.id===id);
/** What the worker's own `stop` result says about the stop (bench worker 1.2.0, P2): null when it reported no failure. A failure keeps its per-axis evidence in
 * trace.stop as sent; the reason is the most serious part: the last 0x0000 frame itself failed, else some axis did not confirm it, else the sequence (or close)
 * failed with the last word confirmed on every axis. */
export function stopFault(stop:unknown):string|null{
 if(!stop||typeof stop!=='object')return null;
 const s=stop as {error?:unknown;finalWrite?:{axes?:{confirmed?:unknown}[];error?:unknown}|null};
 if(s.error===undefined&&s.finalWrite===undefined)return null;
 const fw=s.finalWrite;
 if(fw==null)return 'BENCH_STOP_FAILED';
 if(fw.error!=null||!Array.isArray(fw.axes)||!fw.axes.length)return 'BENCH_STOP_FINAL_WRITE_FAILED';
 return fw.axes.some(x=>x?.confirmed!==true)?'BENCH_STOP_UNCONFIRMED':'BENCH_STOP_FAILED';
}
/** THE verdict of a case, a pure function of what is stored: the runner's own decision when it made one (`trace.meta.runner`, only ever not_run or failed),
 * otherwise a stop the worker reported failed (stopFault), otherwise the case's evaluate. runCase returns exactly this and the record reader recomputes it, so a stored `tested` can only come from evaluate. */
export function verdictOf(c:BenchCase,trace:CaseTrace,kit:BenchKitV1,policy:BenchPolicy):CaseVerdict{
 const r=trace.meta?.runner as {status?:unknown;reason?:unknown}|undefined;
 if(r===undefined){const f=stopFault(trace.stop);return f?{status:'failed',reason:f,measurements:[]}:c.evaluate(trace,kit,policy);}   // a failed stop is never tested
 const ok=!!r&&(r.status==='not_run'||r.status==='failed')&&typeof r.reason==='string';
 return ok?{status:r.status as 'not_run'|'failed',reason:r.reason as string,measurements:[]}:{status:'failed',reason:'RUNNER_VERDICT_INVALID',measurements:[]};
}
