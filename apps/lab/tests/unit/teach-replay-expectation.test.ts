import {describe,expect,test} from 'vitest';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {assertTeachReplay,expectedTeachReplay,portableExactReceipt,ZERO_TOLERANCE,type TeachReceipt} from '../../scripts/teach-replay-expectation';

// The receipts below are written out by hand from a run of the real CLI (scripts/lab-armtask.mjs replay) on a copy of the WEB25 record: exact, then --tolerance with four zeros.
// They do not come from the code under test.
const DIGEST='7085c263a1b6db7217f9db65161f46d2cc58dafa5bf9e6accd1fa62b70a66cdd';
const IDS={publicId:'mock-arm-teach-sample-v1',manifestSha256:'df12ea830966dcb99b75139980b2d53a3250ba6901bf3310b2b72b2c60f25ee8',platform:'darwin-arm64'};
const of={runId:IDS.publicId,manifestSha256:IDS.manifestSha256,platform:IDS.platform};
const original:TeachReceipt={of:{runId:'run-in-the-gateway',manifestSha256:'0'.repeat(64),platform:'linux-x64'},mode:'exact',tolerance:null,dqCompared:'instantaneous',dqInstantaneousMax:null,ticks:160,stateDigest:DIGEST,recordedStateDigest:DIGEST,match:true,firstDivergence:null};
const exactReceipt=()=>({of:{...of},mode:'exact',tolerance:null,dqCompared:'instantaneous',dqInstantaneousMax:null,ticks:160,stateDigest:DIGEST,recordedStateDigest:DIGEST,match:true,firstDivergence:null});
const tolReceipt=()=>({of:{...of},mode:'tolerance',tolerance:{qRad:0,dqRadS:0,gripperM:0,propM:0},dqCompared:'tickMean',dqInstantaneousMax:{value:0,tick:1,index:0},ticks:160,stateDigest:DIGEST,recordedStateDigest:DIGEST,match:true,firstDivergence:null});
const SAME={...IDS,otherPlatform:false,firstTick:1},OTHER={...IDS,otherPlatform:true,firstTick:1};
const rejects=(local:unknown,o=OTHER)=>expect(()=>assertTeachReplay(local,original,o)).toThrow();
const mutate=(f:(r:Record<string,any>)=>void)=>{const r=tolReceipt() as Record<string,any>;f(r);return r;};

describe('WEB25 replay expectation: same platform (the exact receipt)',()=>{
 test('the exact receipt is accepted',()=>expect(()=>assertTeachReplay(exactReceipt(),original,SAME)).not.toThrow());
 test('a tolerance receipt is refused on the same platform',()=>rejects(tolReceipt(),SAME));
 test('a changed digest, a divergence or a renamed record is refused',()=>{
  for(const f of [(r:any)=>{r.stateDigest='1'.repeat(64)},(r:any)=>{r.match=false},(r:any)=>{r.of.runId='x'}]){const r=exactReceipt() as Record<string,any>;f(r);rejects(r,SAME);}
 });
});

describe('WEB25 replay expectation: other platform (zero-tolerance replay of the same record)',()=>{
 test('the tolerance receipt of the real CLI is accepted',()=>expect(()=>assertTeachReplay(tolReceipt(),original,OTHER)).not.toThrow());
 test('an exact-shaped receipt is refused: another platform is replayed in tolerance mode',()=>rejects(exactReceipt()));
 test('dqCompared must be tickMean',()=>{for(const v of ['instantaneous','tick','',null,undefined,1])rejects(mutate(r=>{r.dqCompared=v}));});
 test('dqInstantaneousMax may not be null, absent, or a bare number in tolerance mode',()=>{
  rejects(mutate(r=>{r.dqInstantaneousMax=null}));rejects(mutate(r=>{delete r.dqInstantaneousMax}));rejects(mutate(r=>{r.dqInstantaneousMax=0}));
 });
 test('every difference is zero: a peak that is not 0 is refused',()=>{for(const v of [1e-12,-1e-12,1,Number.NaN,'0'])rejects(mutate(r=>{r.dqInstantaneousMax.value=v}));});
 test('the peak is the first compared tick and joint 0 (a strict greater-than keeps the first of equal values)',()=>{
  for(const [tick,index] of [[2,0],[160,0],[0,0],[1,1],[1,5],[1,-1],[1.5,0],['1',0],[1,'0']])rejects(mutate(r=>{r.dqInstantaneousMax.tick=tick;r.dqInstantaneousMax.index=index}));
  rejects(mutate(r=>{r.dqInstantaneousMax.extra=1}));
 });
 test('the peak tick follows the first tick of the record',()=>{
  expect(()=>assertTeachReplay(mutate(r=>{r.dqInstantaneousMax.tick=5}),original,{...OTHER,firstTick:5})).not.toThrow();
  rejects(tolReceipt(),{...OTHER,firstTick:5});
 });
 test('stateDigest and recordedStateDigest are compared',()=>{
  rejects(mutate(r=>{r.stateDigest='1'.repeat(64)}));rejects(mutate(r=>{r.recordedStateDigest='1'.repeat(64)}));
  rejects(mutate(r=>{r.stateDigest=[DIGEST]}));rejects(mutate(r=>{delete r.stateDigest}));
 });
 test('match must be true and firstDivergence null',()=>{
  rejects(mutate(r=>{r.match=false}));rejects(mutate(r=>{r.firstDivergence={tick:3,quantity:'q',index:0,recorded:0,replayed:1}}));rejects(mutate(r=>{r.firstDivergence=undefined;delete r.firstDivergence}));
 });
 test('the tolerance is four zeros: any other value, a missing key or null is refused',()=>{
  for(const k of ['qRad','dqRadS','gripperM','propM'])rejects(mutate(r=>{r.tolerance[k]=1e-9}));
  rejects(mutate(r=>{delete r.tolerance.qRad}));rejects(mutate(r=>{r.tolerance.extra=0}));rejects(mutate(r=>{r.tolerance=null}));
  rejects(mutate(r=>{r.mode='exact'}));
 });
 test('ticks, extra keys and the public identity are compared in full',()=>{
  // strict deep equality, not a JSON round trip: -0 and an own key that holds undefined survive neither a round trip nor a strict comparison
  rejects(mutate(r=>{r.dqInstantaneousMax.value=-0}));rejects(mutate(r=>{r.extra=undefined}));rejects(mutate(r=>{r.dqInstantaneousMax.extra=undefined}));
  rejects(mutate(r=>{r.ticks=159}));rejects(mutate(r=>{r.extra=true}));rejects(mutate(r=>{r.of.platform='linux-x64'}));rejects(mutate(r=>{r.of.manifestSha256='1'.repeat(64)}));
 });
});

describe('WEB25 replay expectation: the expectation itself',()=>{
 test('the expected other-platform receipt is the exact receipt plus the four tolerance-mode fields',()=>{
  expect(expectedTeachReplay(original,OTHER)).toEqual(tolReceipt());
  expect(expectedTeachReplay(original,SAME)).toEqual(exactReceipt());
  expect(portableExactReceipt(original,IDS)).toEqual(exactReceipt());
 });
 test('the original receipt is not changed and the zero tolerance cannot be edited through the result',()=>{
  const before=JSON.stringify(original);const e=expectedTeachReplay(original,OTHER) as any;e.tolerance.qRad=1;
  expect(JSON.stringify(original)).toBe(before);expect(ZERO_TOLERANCE).toEqual({qRad:0,dqRadS:0,gripperM:0,propM:0});
 });
 test('an original that is not an exact receipt is refused, not carried into the expectation',()=>{
  for(const f of [(r:any)=>{r.mode='tolerance'},(r:any)=>{r.dqCompared='tickMean'},(r:any)=>{r.dqInstantaneousMax={value:0,tick:1,index:0}},(r:any)=>{r.tolerance={qRad:0}},(r:any)=>{r.match=false}]){
   const o=JSON.parse(JSON.stringify(original));f(o);expect(()=>expectedTeachReplay(o,OTHER)).toThrow();
  }
 });
});

describe('WEB25 public sample',()=>{
 test('the shipped receipt is still the exact receipt of the original record',async()=>{
  const r=JSON.parse(await readFile(join(__dirname,'../../public/samples/arm-teach-replay/replay-result.json'),'utf8'));
  expect(r).toEqual(exactReceipt());
 });
});
