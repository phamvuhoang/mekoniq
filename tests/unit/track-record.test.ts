// A0 Task 14 (spec 03 §9, REG08): track records carry sentinel values of the other track; a track record is refused wherever a release record is asked for, and is never signed.
// Every record here is a fixture in a temporary directory; nothing starts a suite.
import {afterEach,expect,test} from 'vitest';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
// @ts-expect-error plain ESM script
import {collectSentinels,compareSentinels,checkReleaseInput,refuseTrackAcceptance,recordTrack,verifyTrackDirectory,listingAt} from '../../scripts/track-record.mjs';
// @ts-expect-error plain ESM script
import {verifyA0Directory} from '../../scripts/a0-readback.mjs';
// @ts-expect-error plain ESM script
import {recordA0} from '../../scripts/record-sim-extension-a0.mjs';
import {completionTick} from '../support/joint-handoff';

type Row={id:string;track:string;artifact:string;path:string;compare:string;tolerance?:number|null};type Listing={schemaVersion:number;accepted:boolean;sentinels:Row[]};
const listing=JSON.parse(readFileSync('scripts/track-sentinels.json','utf8')) as Listing;
const HOST=process.platform+'-'+process.arch,ELSEWHERE='testos-testarch';
const dirs:string[]=[];afterEach(()=>{for(const d of dirs.splice(0))rmSync(d,{recursive:true,force:true});});
const tmp=()=>{const d=mkdtempSync(join(tmpdir(),'track-rec-'));dirs.push(d);return d;};
const put=(dir:string,p:string,v:unknown)=>{mkdirSync(dirname(join(dir,p)),{recursive:true});writeFileSync(join(dir,p),JSON.stringify(v));};
const base={schemaVersion:1,accepted:false,values:{'arm.mock.jobsCompleted':4,'arm.mujoco.jobsCompleted':4,'arm.mujoco.endTick':1319,'arm.mujoco.maxPlaceOffsetM':0.00789,'serve.mock.fd01Served':1,'serve.mock.fd01EndTick':900,'joint.served':2,'joint.handoffsPassed':2,'joint.endTick':4800}};
const record=(q:object,sentinels=true)=>{const d=tmp();put(d,'qualification.json',{schemaVersion:1,accepted:false,acceptedBy:null,acceptedAt:null,...q});if(sentinels)put(d,'sentinels.json',base);return d;};
const trackDir=()=>record({documentType:'track-qualification',recordKind:'track',track:'arm',stage:'a1'},false);
const releaseDir=()=>record({documentType:'sim-extension-qualification',release:'a0',recordKind:'release'});
// the tests below must hold before and after the user fills the committed tolerances, so the ones that need an unset tolerance use this fixture listing
const unset:Listing={...listing,sentinels:listing.sentinels.map(s=>s.compare==='tolerance'?{...s,tolerance:null}:s)};
const withTolerance=(id:string,tolerance:number|null):Listing=>({...listing,sentinels:listing.sentinels.map(s=>s.id===id?{...s,tolerance}:s)});

test('the listing is the brief\'s: nine rows, counts compared equal, each tolerance unset (null) or a finite non-negative number, nothing accepted',()=>{
 expect(listing).toMatchObject({schemaVersion:1,accepted:false});expect(listing.sentinels.map(s=>s.id)).toEqual(Object.keys(base.values));
 for(const s of listing.sentinels){expect(s.artifact).toMatch(/^suites\/(ars-gateway|ars-mujoco|joint)\/artifacts\/[a-z0-9-]+\.json$/);
  if(s.compare==='tolerance')expect(s.tolerance===null||Number.isFinite(s.tolerance)&&s.tolerance!>=0,s.id).toBe(true);else{expect(s.compare).toBe('equal');expect(s).not.toHaveProperty('tolerance');}}});
test('a track record is refused wherever a release record is asked for',()=>{expect(checkReleaseInput(trackDir())).toEqual(['RECORD_KIND_TRACK']);expect(checkReleaseInput(releaseDir())).toEqual([]);
 expect(checkReleaseInput(record({documentType:'sim-extension-qualification',release:'r6'},false))).toEqual([]); // before A0 no release record carries sentinels
 expect(checkReleaseInput(tmp())).toEqual(['RELEASE_RECORD_UNREADABLE']);});
test('the A0 recorder refuses a track record as its R6 input',async()=>{await expect(recordA0(['--out',join(tmp(),'out'),'--r6-record',trackDir()])).rejects.toThrow('RECORD_KIND_TRACK');});
test('a shifted sentinel fails the track record',()=>{const cur={...base,values:{...base.values,'joint.served':1}};
 expect(compareSentinels(base,cur,unset,'arm')).toEqual([{id:'joint.served',code:'SENTINEL_MISMATCH',baseline:2,current:1,tolerance:null}]);
 const gone={...base,values:{...base.values,'serve.mock.fd01Served':undefined}};
 expect(compareSentinels(base,gone,unset,'arm')).toEqual([{id:'serve.mock.fd01Served',code:'SENTINEL_MISSING',baseline:1,current:null,tolerance:null}]);});
test('a continuous sentinel passes inside its tolerance and fails outside',()=>{const l=withTolerance('joint.endTick',5),at=(t:number)=>({...base,values:{...base.values,'joint.endTick':t}});
 expect(compareSentinels(base,at(4804),l,'arm')).toEqual([]);expect(compareSentinels(base,at(4796),l,'arm')).toEqual([]);
 expect(compareSentinels(base,at(4806),l,'arm')).toEqual([{id:'joint.endTick',code:'SENTINEL_MISMATCH',baseline:4800,current:4806,tolerance:5}]);
 expect(compareSentinels(base,at(4804),withTolerance('joint.endTick',null),'arm')).toEqual([{id:'joint.endTick',code:'SENTINEL_MISMATCH',baseline:4800,current:4804,tolerance:null}]);}); // unset: only equal passes
test('a track record compares only the other track and the joint rows',()=>{const all=Object.fromEntries(Object.keys(base.values).map(k=>[k,base.values[k as keyof typeof base.values]+1]));
 const ids=(t:string)=>compareSentinels(base,{...base,values:all},unset,t).map((x:{id:string})=>x.id);
 expect(ids('arm')).toEqual(['serve.mock.fd01Served','serve.mock.fd01EndTick','joint.served','joint.handoffsPassed','joint.endTick']);
 expect(ids('serve')).toEqual(['arm.mock.jobsCompleted','arm.mujoco.jobsCompleted','arm.mujoco.endTick','arm.mujoco.maxPlaceOffsetM','joint.served','joint.handoffsPassed','joint.endTick']);
 expect(()=>compareSentinels(base,base,unset,'joint')).toThrow('INVALID_TRACK');});
test('an unset tolerance refuses the track recorder',async()=>{const args=['--track','arm','--stage','a1','--release-record',releaseDir(),'--out',join(tmp(),'out'),'--suites','ars-unit'];
 await expect(recordTrack(args,unset)).rejects.toThrow('SENTINEL_TOLERANCE_UNSET:arm.mujoco.endTick,arm.mujoco.maxPlaceOffsetM,joint.endTick');
 await expect(recordTrack(args,withTolerance('joint.endTick',-1))).rejects.toThrow('SENTINEL_TOLERANCE_UNSET'); // a negative tolerance passes nothing: refused like an unset one
 if(listing.sentinels.some(s=>s.tolerance===null))await expect(recordTrack(args)).rejects.toThrow('SENTINEL_TOLERANCE_UNSET');}); // the committed listing, while the user has not fixed it
test('a signed track record is refused',()=>{const signed=trackDir();writeFileSync(join(signed,'acceptance.json'),'{}');expect(refuseTrackAcceptance(signed)).toEqual(['TRACK_RECORD_SIGNED']);
 expect(refuseTrackAcceptance(record({documentType:'track-qualification',recordKind:'track',acceptedBy:'someone'},false))).toEqual(['TRACK_RECORD_SIGNED']);
 expect(refuseTrackAcceptance(trackDir())).toEqual([]);
 const release=releaseDir();writeFileSync(join(release,'acceptance.json'),'{}');expect(refuseTrackAcceptance(release)).toEqual([]);}); // a release record is signed only in its sidecar
test('a release record from A0 on without sentinels is refused as a baseline',()=>{expect(checkReleaseInput(record({documentType:'sim-extension-qualification',release:'a0',recordKind:'release'},false))).toEqual(['RECORD_KIND_MISSING_SENTINELS']);});
test('sentinel values are read from the artifacts of a record; a missing artifact refuses',()=>{const d=tmp();
 put(d,'suites/ars-gateway/artifacts/arm-task-mock.json',{completedJobs:4});put(d,'suites/ars-gateway/artifacts/serve-mock.json',{served:'1',endTick:900});
 put(d,'suites/ars-mujoco/artifacts/arm-task-nominal.json',{report:{},completedJobs:4,endTick:1319,maxPlaceOffsetM:0.00789});
 put(d,'suites/joint/artifacts/joint-handoff-score.json',{served:'2',handoffsPassed:2,endTick:4800});
 expect(collectSentinels(d,listing)).toEqual({...base,platform:HOST});expect(collectSentinels(d,listing,ELSEWHERE).platform).toBe(ELSEWHERE); // TQ-04: the values belong to the host that made them
 rmSync(join(d,'suites/joint/artifacts/joint-handoff-score.json'));expect(()=>collectSentinels(d,listing)).toThrow('SENTINEL_ARTIFACT_MISSING:suites/joint/artifacts/joint-handoff-score.json');});
test('the A0 reader refuses a track record as its R6 input and a record without sentinels.json; the track reader refuses a signed or non-track record',async()=>{
 const a0=record({documentType:'sim-extension-qualification',release:'a0',recordKind:'release'},false);put(a0,'inputs/r6/qualification.json',{schemaVersion:1,documentType:'track-qualification',recordKind:'track'});
 expect(await verifyA0Directory(a0)).toEqual(expect.arrayContaining(['RECORD_KIND_TRACK','SENTINELS_MISSING']));
 const signed=trackDir();writeFileSync(join(signed,'acceptance.json'),'{}');expect(await verifyTrackDirectory(signed)).toContain('TRACK_RECORD_SIGNED');
 expect(await verifyTrackDirectory(releaseDir())).toContain('NOT_A_TRACK_RECORD');},120000);
test('the completion tick is the run\'s own (robot parked, from journal time), never the driver\'s step boundary',()=>{
 const ev=(tick:number,type:string,state:Record<string,string>={})=>({sequence:String(tick),at:new Date(Date.parse('2026-11-01T00:00:00Z')+tick*20).toISOString(),type,kind:'robot',id:'amr-1',state});
 const fd01={outcome:{status:'completed',served:'1',tick:3000,simTimeNs:'60000000000'},businessEvents:[ev(109,'RobotAssigned'),ev(1695,'MissionCompleted'),ev(1695,'RobotReleased',{availability:'idle',position:'bay-1'}),ev(1695,'ZoneReservationReleased')]};
 expect(completionTick(fd01)).toBe(1695);
 expect(()=>completionTick({...fd01,businessEvents:fd01.businessEvents.slice(0,2)})).toThrow('COMPLETION_TICK_UNDERIVABLE'); // no parked robot in the last journal tick
 expect(()=>completionTick({...fd01,businessEvents:[...fd01.businessEvents,ev(2000,'CellDeviceObserved')]})).toThrow('COMPLETION_TICK_UNDERIVABLE');
 expect(()=>completionTick({...fd01,outcome:{...fd01.outcome,tick:1000}})).toThrow('COMPLETION_TICK_UNDERIVABLE');});
test('no track record is made or reads back while a tolerance is unset; the recorder takes no listing but the committed one',async()=>{
 const filled:Listing={...listing,sentinels:listing.sentinels.map(s=>s.compare==='tolerance'?{...s,tolerance:(s.tolerance??0)+1}:s)}; // fixed, and never equal to the committed listing
 const codes=async(l:Listing)=>(await verifyTrackDirectory(trackDir(),l)).filter((x:string)=>x.startsWith('SENTINEL_TOLERANCE_UNSET'));
 expect(await codes(unset)).toEqual(['SENTINEL_TOLERANCE_UNSET:arm.mujoco.endTick,arm.mujoco.maxPlaceOffsetM,joint.endTick']);
 expect((await codes(withTolerance('joint.endTick',-1)))[0]).toMatch(/^SENTINEL_TOLERANCE_UNSET:(.+,)?joint\.endTick$/); // a negative tolerance is no tolerance
 expect(await codes(filled)).toEqual([]);
 const committedUnset=listing.sentinels.filter(s=>s.compare==='tolerance'&&s.tolerance===null).map(s=>s.id);
 expect(await codes(listing)).toEqual(committedUnset.length?['SENTINEL_TOLERANCE_UNSET:'+committedUnset.join(',')]:[]); // the committed listing, before or after the user fixes it
 await expect(recordTrack(['--track','arm','--stage','a1','--release-record',releaseDir(),'--out',join(tmp(),'out'),'--suites','ars-unit'],filled)).rejects.toThrow('SENTINEL_LISTING_NOT_COMMITTED');},120000);
test('F5: the listing a record is read with is the one committed at its source commit, never the working tree\'s',async()=>{
 const git=(...a:string[])=>execFileSync('git',a),head=git('rev-parse','HEAD').toString().trim(),bytes=git('show',`${head}:scripts/track-sentinels.json`);
 // a well-formed id with no listing behind it, read from HEAD alone (CI checks out one commit): the listing's own blob is an object that holds no scripts/track-sentinels.json
 const before=git('rev-parse',`${head}:scripts/track-sentinels.json`).toString().trim();
 expect(listingAt(head)).toEqual({listing:JSON.parse(bytes.toString('utf8')),sha256:createHash('sha256').update(bytes).digest('hex')});
 expect(listingAt(before)).toBeNull();expect(listingAt('0'.repeat(40))).toBeNull();expect(listingAt('not-a-commit')).toBeNull();expect(listingAt(undefined)).toBeNull();
 // an A0 record whose commit has no listing cannot be read with today's: its sentinels are not re-collected from the working tree
 const old=record({documentType:'sim-extension-qualification',release:'a0',recordKind:'release',identity:{before:{sourceCommit:before}}});
 expect(await verifyA0Directory(old)).toContain('SENTINEL_LISTING_UNREADABLE');expect(await verifyA0Directory(old)).not.toContain('SENTINELS_MISMATCH');
 // a track record of that commit neither: the listing and its sha come from the commit
 const t=record({documentType:'track-qualification',recordKind:'track',track:'arm',stage:'a1',identity:{before:{sourceCommit:before}},sentinelComparison:{listingSha256:listingAt(head).sha256}},false);
 expect(await verifyTrackDirectory(t)).toEqual(expect.arrayContaining(['SENTINEL_LISTING_UNREADABLE','SENTINEL_LISTING_CHANGED']));},120000);
test('TQ-04: the track recorder refuses a baseline of another platform, or of none, before any suite starts',async()=>{
 const run=(platform?:string)=>{const release=releaseDir();put(release,'sentinels.json',platform?{...base,platform}:base);
  return recordTrack(['--track','arm','--stage','a1','--release-record',release,'--out',join(tmp(),'out'),'--suites','no-such-suite']);};
 await expect(run(ELSEWHERE)).rejects.toThrow('SENTINEL_PLATFORM_MISMATCH');
 await expect(run()).rejects.toThrow('SENTINEL_PLATFORM_MISMATCH');
 await expect(run(HOST)).rejects.toThrow('UNKNOWN_SUITE:no-such-suite');}); // the same platform passes on to the next refusal
test('the track reader reads the A1 evidence of a stage-a1 record, and only of a stage-a1 record',async()=>{
 const a1=await verifyTrackDirectory(trackDir());
 for(const x of ['SUITE_MISSING:kin-py','A1_COMMAND_FAILED:oracle','A1_EVIDENCE_MISMATCH:oracle','ARTIFACT_DISPOSITION_MISMATCH:FEA03'])expect(a1).toContain(x);
 const a0=await verifyTrackDirectory(record({documentType:'track-qualification',recordKind:'track',track:'arm',stage:'a0'},false));expect(a0.filter((x:string)=>/^A1_|ARTIFACT_DISPOSITION/.test(x))).toEqual([]);
},120_000);

// G-CLOUD7 intake (E3 2026-12-18): the CLD14 flags belong to stage a2 only; the reader reads the evidence a record keeps and nothing else.
test('CLD14 evidence flags are refused outside stage a2, and an image without evidence, before anything starts',async()=>{
 const args=(...extra:string[])=>['--track','arm','--release-record',releaseDir(),'--out',join(tmp(),'out'),'--suites','ars-unit',...extra];
 await expect(recordTrack(['--stage','a1',...args('--cld14','x')])).rejects.toThrow('CLD14_REQUIRES_STAGE_A2');
 await expect(recordTrack(['--stage','a0',...args('--cld14-image','x')])).rejects.toThrow('CLD14_REQUIRES_STAGE_A2');
 await expect(recordTrack(['--stage','a2',...args('--cld14-image','x')])).rejects.toThrow('CLD14_IMAGE_WITHOUT_EVIDENCE');
});
test('the track reader refuses CLD14 evidence kept in a record that is not stage a2, and evidence a stage-a2 record does not declare',async()=>{
 const t=trackDir();put(t,'inputs/cld14/native/host.txt','x');
 expect(await verifyTrackDirectory(t)).toContain('A2_CLD14_STAGE');
 const a2=record({documentType:'track-qualification',recordKind:'track',track:'arm',stage:'a2'},false);put(a2,'inputs/cld14/native/host.txt','x');
 expect(await verifyTrackDirectory(a2)).toContain('A2_CLD14_UNDECLARED');
 const none=record({documentType:'track-qualification',recordKind:'track',track:'arm',stage:'a2'},false);
 const issues=await verifyTrackDirectory(none);expect(issues.filter((x:string)=>/CLD14/.test(x))).toEqual([]); // a historical record without CLD14 evidence reads as before
},120_000);
test('a stage-a2 record that claims CLD14 tested without keeping its evidence is refused',async()=>{
 const forged=record({documentType:'track-qualification',recordKind:'track',track:'arm',stage:'a2',a2:{gates:{'G-CLOUD7':{status:'tested',accepted:false}}},cld14:{schemaVersion:1,accepted:false}},false);
 const issues=await verifyTrackDirectory(forged);expect(issues).toEqual(expect.arrayContaining(['A2_CLD14_EVIDENCE_MISSING','A2_GATE_MISMATCH']));
},120_000);
