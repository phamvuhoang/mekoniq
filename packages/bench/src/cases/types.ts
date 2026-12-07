// Bench case types (K04), and freezeCases. The cases are in conformance.ts and its siblings, the loop that runs them is session.ts.
import type {DriveCommandV1,DriveFault,DriveFeedbackV1} from '../../../lab-runtime/src/v2/control/drive-io';
import type {LidarScanV1} from '../../../contracts/generated/navigation2d';
import type {DescriptionSummary} from '../../../lab-runtime/src/engineering/catalog';
import type {BenchCycleRow,BenchKitV1,BenchPolicy,BenchTickRecord,Measurement} from '../contracts';

/** What runCase recorded: every tick sent (the stop sequence included), the worker's cycle rows, the operator's answers, the objects `scan` read
 * (axisId -> {'605A:00': value}), the script's own notes (`meta`, plus `error` when the case code threw), and the results of `silence` and of the `stop`
 * runCase sends after it. evaluate() sees nothing else.
 * Sensor streams (K06; only when the sensors worker was stepped): `lidar` = the decoded frames, then one scan row per turn; `imu` = the samples; `sensorDropped` = the bytes
 * the two decoders dropped. `tick` is the bus worker's tick of the step, `tMonoNs` its host time. */
export interface LidarFrameRow{tick:number;tMonoNs:number;sensorMs:number;speedDegS:number;startDeg:number;endDeg:number;points:[number,number][]}
export interface LidarScanRow{tick:number;tMonoNs:number;scan:LidarScanV1}
export interface ImuRow{tick:number;tMonoNs:number;sensorTime:number|null;accelMps2:number[];gyroRadS:number[];rpyRad:number[]}
/** A prompt's answer; askedAt / answeredAt: how many ticks the trace held when it was asked and when the answer came (K09; absent in traces written before). */
export interface PromptAnswer{id:string;answer:string;askedAt?:number;answeredAt?:number}
export interface CaseTrace{ticks:BenchTickRecord[];cycles:BenchCycleRow[];prompts:PromptAnswer[];objects?:Record<string,Record<string,number>>;meta?:Record<string,unknown>;silence?:Record<string,unknown>;stop?:Record<string,unknown>;
 lidar?:(LidarFrameRow|LidarScanRow)[];imu?:ImuRow[];sensorDropped?:{lidarBytes:number;imuBytes:number};
 /** Identity runs (K07a): the whole `scan` result and the description summary of each axis (by axisId), what KID02–KID05 judge. */
 scan?:{slaves:ScanSlave[]};descriptions?:Record<string,DescriptionSummary>;
 /** P7: axisId -> the drive's device id in the kit's electrical design (design.axes[].driveDeviceId); absent when the kit names no design. */
 deviceIds?:Record<string,string>}
/** One slave as `scan` read it (session.py _scan), before any write: identity, the PDO maps it booted with, the requested objects and visible strings. */
export interface ScanSlave{position:number;vendorId:string;productCode:string;revision:number|string;serial:string;name:string;axisId:string|null;identityMatches:boolean;
 rxPdo:string[]|null;txPdo:string[]|null;objects:Record<string,number>;strings?:Record<string,string>;
 /** P7: each object (or string) whose read the slave refused, with the worker's code and detail; its other reads are kept. */
 readErrors?:Record<string,string>}
/** `observed`: what an identity case read, by checklist path (KID02: '/devices/drive-left' -> the firmware string); closuresFor copies it into the record. */
export interface CaseVerdict{status:'tested'|'failed'|'not_run'|'unsupported_by_device';reason:string|null;measurements:Measurement[];observed?:Record<string,string>}
export interface CaseScript{
 ticks:number;
 /** The commands of tick k from the feedback of tick k-1 ([] at k = 0). `seq` is local to the case: 1 + the tick that first sent it, so at most k + 1 and never
  * decreasing; runCase adds the worker's tick at the start of the case. A repeated seq is a stale command (the worker's channel watchdog counts it). */
 commandsAt(tick:number,feedback:DriveFeedbackV1[]):DriveCommandV1[];
 /** `motion: 'running'` marks a mid-motion question (atTick < ticks: the axes keep their last commands while it is open); without it the question is post-motion
  * (atTick = ticks: asked after the stop sequence, the axes held disabled). Any other pairing is BENCH_SCRIPT_INVALID. */
 prompts?:{id:string;atTick:number;text:string;motion?:'running'}[];
 silence?:{atTick:number;ms:number};          // at most once, and the last thing of the script
 /** Asked before tick i (before its prompts and commands) with the feedback of tick i - 1 and the answers so far: true ends the scripted ticks there (the normal
  * stop, then the post-motion prompts), a string ends the case failed with that reason (quick stop, the run disarmed, as any abnormal end), false goes on. */
 until?(tick:number,feedback:DriveFeedbackV1[],answers:readonly PromptAnswer[]):boolean|string;
 /** The case cannot run on this kit or policy: not_run with this reason, before arming and before anything is sent. */
 refused?:string;
 /** Faults the script provokes on purpose; any other fault feedback ends the case (quick stop, then enable false) and disarms the run (BK-D11). */
 expectedFaults?:DriveFault[];
 meta?:Record<string,unknown>;
}
export interface BenchCase{
 id:string;needsTorque:boolean;requires:readonly string[];
 /** The case reads the sensors worker's frames: without one in the context it is not_run SENSORS_UNAVAILABLE. */
 needsSensors?:boolean;
 /** Objects `scan` must read for this case's evaluate (they reach it through CaseTrace.objects). */
 reads?:readonly string[];
 script(kit:BenchKitV1,policy:BenchPolicy):CaseScript;
 evaluate(trace:CaseTrace,kit:BenchKitV1,policy:BenchPolicy):CaseVerdict;      // pure: no I/O, no clock, no randomness
}
/** The one way a case group is built: the list, every case and its `requires` and `reads` frozen (Object.freeze is shallow; a shared array is frozen once, for all). */
export const freezeCases=(cases:BenchCase[]):readonly BenchCase[]=>Object.freeze(cases.map(c=>{Object.freeze(c.requires);if(c.reads)Object.freeze(c.reads);return Object.freeze(c);}));
