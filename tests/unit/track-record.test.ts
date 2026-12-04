// A0 Task 14 (spec 03 §9, REG08): track records carry sentinel values of the other track; a track record is refused wherever a release record is asked for, and is never signed.
// Every record here is a fixture in a temporary directory; nothing starts a suite.
import {afterEach,expect,test} from 'vitest';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
// @ts-expect-error plain ESM script
import {collectSentinels,compareSentinels,checkReleaseInput,refuseTrackAcceptance,recordTrack,verifyTrackDirectory} from '../../scripts/track-record.mjs';
// @ts-expect-error plain ESM script
import {verifyA0Directory} from '../../scripts/a0-readback.mjs';
// @ts-expect-error plain ESM script
import {recordA0} from '../../scripts/record-sim-extension-a0.mjs';

type Row={id:string;track:string;artifact:string;path:string;compare:string;tolerance?:number|null};type Listing={schemaVersion:number;accepted:boolean;sentinels:Row[]};
const listing=JSON.parse(readFileSync('scripts/track-sentinels.json','utf8')) as Listing;
const dirs:string[]=[];afterEach(()=>{for(const d of dirs.splice(0))rmSync(d,{recursive:true,force:true});});
const tmp=()=>{const d=mkdtempSync(join(tmpdir(),'track-rec-'));dirs.push(d);return d;};
const put=(dir:string,p:string,v:unknown)=>{mkdirSync(dirname(join(dir,p)),{recursive:true});writeFileSync(join(dir,p),JSON.stringify(v));};
const base={schemaVersion:1,accepted:false,values:{'arm.mock.jobsCompleted':4,'arm.mujoco.jobsCompleted':4,'arm.mujoco.endTick':1319,'arm.mujoco.maxPlaceOffsetM':0.00789,'serve.mock.fd01Served':1,'serve.mock.fd01EndTick':900,'joint.served':2,'joint.handoffsPassed':2,'joint.endTick':4800}};
const record=(q:object,sentinels=true)=>{const d=tmp();put(d,'qualification.json',{schemaVersion:1,accepted:false,acceptedBy:null,acceptedAt:null,...q});if(sentinels)put(d,'sentinels.json',base);return d;};
const trackDir=()=>record({documentType:'track-qualification',recordKind:'track',track:'arm',stage:'a1'},false);
const releaseDir=()=>record({documentType:'sim-extension-qualification',release:'a0',recordKind:'release'});
const withTolerance=(id:string,tolerance:number):Listing=>({...listing,sentinels:listing.sentinels.map(s=>s.id===id?{...s,tolerance}:s)});

test('the listing is the brief\'s: nine rows, counts compared equal, every tolerance still unset, nothing accepted',()=>{
 expect(listing).toMatchObject({schemaVersion:1,accepted:false});expect(listing.sentinels.map(s=>s.id)).toEqual(Object.keys(base.values));
 for(const s of listing.sentinels){expect(s.artifact).toMatch(/^suites\/(ars-gateway|ars-mujoco|joint)\/artifacts\/[a-z0-9-]+\.json$/);if(s.compare==='tolerance')expect(s.tolerance,s.id).toBeNull();else expect(s.compare).toBe('equal');}});
test('a track record is refused wherever a release record is asked for',()=>{expect(checkReleaseInput(trackDir())).toEqual(['RECORD_KIND_TRACK']);expect(checkReleaseInput(releaseDir())).toEqual([]);
 expect(checkReleaseInput(record({documentType:'sim-extension-qualification',release:'r6'},false))).toEqual([]); // before A0 no release record carries sentinels
 expect(checkReleaseInput(tmp())).toEqual(['RELEASE_RECORD_UNREADABLE']);});
test('the A0 recorder refuses a track record as its R6 input',async()=>{await expect(recordA0(['--out',join(tmp(),'out'),'--r6-record',trackDir()])).rejects.toThrow('RECORD_KIND_TRACK');});
test('a shifted sentinel fails the track record',()=>{const cur={...base,values:{...base.values,'joint.served':1}};
 expect(compareSentinels(base,cur,listing,'arm')).toEqual([{id:'joint.served',code:'SENTINEL_MISMATCH',baseline:2,current:1,tolerance:null}]);
 const gone={...base,values:{...base.values,'serve.mock.fd01Served':undefined}};
 expect(compareSentinels(base,gone,listing,'arm')).toEqual([{id:'serve.mock.fd01Served',code:'SENTINEL_MISSING',baseline:1,current:null,tolerance:null}]);});
test('a continuous sentinel passes inside its tolerance and fails outside',()=>{const l=withTolerance('joint.endTick',5),at=(t:number)=>({...base,values:{...base.values,'joint.endTick':t}});
 expect(compareSentinels(base,at(4804),l,'arm')).toEqual([]);expect(compareSentinels(base,at(4796),l,'arm')).toEqual([]);
 expect(compareSentinels(base,at(4806),l,'arm')).toEqual([{id:'joint.endTick',code:'SENTINEL_MISMATCH',baseline:4800,current:4806,tolerance:5}]);
 expect(compareSentinels(base,at(4804),listing,'arm')).toEqual([{id:'joint.endTick',code:'SENTINEL_MISMATCH',baseline:4800,current:4804,tolerance:null}]);}); // unset: only equal passes
test('a track record compares only the other track and the joint rows',()=>{const all=Object.fromEntries(Object.keys(base.values).map(k=>[k,base.values[k as keyof typeof base.values]+1]));
 const ids=(t:string)=>compareSentinels(base,{...base,values:all},listing,t).map((x:{id:string})=>x.id);
 expect(ids('arm')).toEqual(['serve.mock.fd01Served','serve.mock.fd01EndTick','joint.served','joint.handoffsPassed','joint.endTick']);
 expect(ids('serve')).toEqual(['arm.mock.jobsCompleted','arm.mujoco.jobsCompleted','arm.mujoco.endTick','arm.mujoco.maxPlaceOffsetM','joint.served','joint.handoffsPassed','joint.endTick']);
 expect(()=>compareSentinels(base,base,listing,'joint')).toThrow('INVALID_TRACK');});
test('an unset tolerance refuses the track recorder',async()=>{await expect(recordTrack(['--track','arm','--stage','a1','--release-record',releaseDir(),'--out',join(tmp(),'out'),'--suites','ars-unit'])).rejects.toThrow('SENTINEL_TOLERANCE_UNSET');});
test('a signed track record is refused',()=>{const signed=trackDir();writeFileSync(join(signed,'acceptance.json'),'{}');expect(refuseTrackAcceptance(signed)).toEqual(['TRACK_RECORD_SIGNED']);
 expect(refuseTrackAcceptance(record({documentType:'track-qualification',recordKind:'track',acceptedBy:'someone'},false))).toEqual(['TRACK_RECORD_SIGNED']);
 expect(refuseTrackAcceptance(trackDir())).toEqual([]);
 const release=releaseDir();writeFileSync(join(release,'acceptance.json'),'{}');expect(refuseTrackAcceptance(release)).toEqual([]);}); // a release record is signed only in its sidecar
test('a release record from A0 on without sentinels is refused as a baseline',()=>{expect(checkReleaseInput(record({documentType:'sim-extension-qualification',release:'a0',recordKind:'release'},false))).toEqual(['RECORD_KIND_MISSING_SENTINELS']);});
test('sentinel values are read from the artifacts of a record; a missing artifact refuses',()=>{const d=tmp();
 put(d,'suites/ars-gateway/artifacts/arm-task-mock.json',{completedJobs:4});put(d,'suites/ars-gateway/artifacts/serve-mock.json',{served:'1',endTick:900});
 put(d,'suites/ars-mujoco/artifacts/arm-task-nominal.json',{report:{},completedJobs:4,endTick:1319,maxPlaceOffsetM:0.00789});
 put(d,'suites/joint/artifacts/joint-handoff-score.json',{served:'2',handoffsPassed:2,endTick:4800});
 expect(collectSentinels(d,listing)).toEqual(base);
 rmSync(join(d,'suites/joint/artifacts/joint-handoff-score.json'));expect(()=>collectSentinels(d,listing)).toThrow('SENTINEL_ARTIFACT_MISSING:suites/joint/artifacts/joint-handoff-score.json');});
test('the A0 reader refuses a track record as its R6 input and a record without sentinels.json; the track reader refuses a signed or non-track record',async()=>{
 const a0=record({documentType:'sim-extension-qualification',release:'a0',recordKind:'release'},false);put(a0,'inputs/r6/qualification.json',{schemaVersion:1,documentType:'track-qualification',recordKind:'track'});
 expect(await verifyA0Directory(a0)).toEqual(expect.arrayContaining(['RECORD_KIND_TRACK','SENTINELS_MISSING']));
 const signed=trackDir();writeFileSync(join(signed,'acceptance.json'),'{}');expect(await verifyTrackDirectory(signed)).toContain('TRACK_RECORD_SIGNED');
 expect(await verifyTrackDirectory(releaseDir())).toContain('NOT_A_TRACK_RECORD');},120000);
