// The replay-result.json that the replay CLI must write for the portable WEB25 copy. Pure and shared: the builder calls it for the real run and the unit test calls it with
// other-platform inputs on any host, so the cross-platform branch is checked on a Mac as well as on CI Linux.
import assert from 'node:assert/strict';

export interface TeachReceipt {of:{runId:string;manifestSha256:string;platform:string};[k:string]:unknown}
export interface PortableIds {publicId:string;manifestSha256:string;platform:string}
export const ZERO_TOLERANCE={qRad:0,dqRadS:0,gripperM:0,propM:0};

/** The exact receipt of the original record, renamed to the public copy. This is what ships. */
export function portableExactReceipt(original:TeachReceipt,ids:PortableIds):TeachReceipt{
 return {...original,of:{...original.of,runId:ids.publicId,manifestSha256:ids.manifestSha256,platform:ids.platform}};
}

/** What the CLI writes. Same platform: the exact receipt. Other platform: the zero-tolerance replay of the same record. Tolerance mode (replay.ts) compares the tick-mean dq and
 * reports `dqCompared:'tickMean'`, and `dqInstantaneousMax` is the largest |recorded dq - replayed dq|. When every difference is 0 its strict greater-than keeps the first one it saw:
 * the record's first tick, joint 0. Nothing here is copied from the result under test. */
export function expectedTeachReplay(original:TeachReceipt,ids:PortableIds&{otherPlatform:boolean;firstTick:number}):TeachReceipt{
 assert.ok(original.mode==='exact'&&original.tolerance===null&&original.dqCompared==='instantaneous'&&original.dqInstantaneousMax===null&&original.match===true&&original.firstDivergence===null,'SAMPLE_ORIGINAL_NOT_EXACT');
 assert.ok(Number.isInteger(ids.firstTick)&&ids.firstTick>=1,'SAMPLE_FIRST_TICK');
 const exact=portableExactReceipt(original,ids);
 return ids.otherPlatform?{...exact,mode:'tolerance',tolerance:{...ZERO_TOLERANCE},dqCompared:'tickMean',dqInstantaneousMax:{value:0,tick:ids.firstTick,index:0}}:exact;
}

export function assertTeachReplay(local:unknown,original:TeachReceipt,ids:PortableIds&{otherPlatform:boolean;firstTick:number}):void{
 assert.deepEqual(local,expectedTeachReplay(original,ids));
}
