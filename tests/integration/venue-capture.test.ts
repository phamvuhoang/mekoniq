// S-SCAN Task 14 (plan 04, SCN01/03/04/06/08/10, RF2): the venue capture CLI end to end on a synthetic scan. The tests that need .venv-spatial are skipped, with the
// reason, without it (a skipped test is not_run, never a pass). The test plays the person who marks (synth marks) and the person who traces (traceLike).
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {afterAll,expect,test} from 'vitest';
import {projectNavigationModel,robotHeightBandM} from '../../packages/lab-runtime/src/engineering/navigation-model';
import {projectPhysicalModel} from '../../packages/lab-runtime/src/engineering/physical-model';
import {defaultNavigationPolicy,NAVIGATION_SCHEMA_HASH} from '../../packages/lab-runtime/src/v2/navigation2d/contracts';
import {sealCapture,validateCaptureSlice,type CaptureMarksV1} from '../../packages/lab-runtime/src/venue/capture/contracts';
import {assessClearance} from '../../packages/lab-runtime/src/venue/clearance';
import {admitVenue,sealVenue,type VenueSpatialModelV1} from '../../packages/lab-runtime/src/venue/contracts';
import {navigationFixture} from '../support/navigation2d';
import {draftInputs,marksFor,traceLike} from '../support/venue-capture';
import {rectP,readinessVenue} from '../support/venue';

const py=resolve('.venv-spatial/bin/python'),tool=resolve('robotics/venue-import'),available=existsSync(py),BAND='0,1.105323455';
const dirs:string[]=[];afterAll(()=>Promise.all(dirs.map(d=>rm(d,{recursive:true,force:true}))));
const workdir=async()=>{const d=await mkdtemp(join(tmpdir(),'venue-capture-'));dirs.push(d);return d;};
const env={...process.env,PYTHONDONTWRITEBYTECODE:'1'};
const cli=(...a:string[])=>spawnSync(process.execPath,['scripts/lab-venue-capture.mjs',...a],{encoding:'utf8',env,timeout:600_000});
const ok=(r:ReturnType<typeof cli>)=>{if(r.status!==0)throw new Error(`exit ${r.status}\n${r.stdout}\n${r.stderr}`);return r;};
const synth=(...a:string[])=>execFileSync(py,['-B','-E','-s','-m','venue_import.synth',...a],{cwd:tool,env,encoding:'utf8'});
const read=(w:string,f:string)=>JSON.parse(readFileSync(join(w,f),'utf8'));
const write=(w:string,f:string,v:unknown)=>writeFileSync(join(w,f),JSON.stringify(v,null,1)+'\n');
const policy=defaultNavigationPolicy();
const robot=()=>{const {input}=navigationFixture('serve'),ph=projectPhysicalModel(input,'amr-1',NAVIGATION_SCHEMA_HASH);return {model:projectNavigationModel(ph,policy),band:robotHeightBandM(ph)};};

/** Synthetic scan → sealed manifest and survey → preview → marks → fit, and the draft when asked: the shared part of every end-to-end test. */
async function prepare(w:string,o:{synth?:string[];draft?:boolean;slice?:boolean;frameRefused?:boolean}={}){
 const design=readinessVenue({basis:'nominal'});write(w,'design.json',design);
 synth('scan','--venue',join(w,'design.json'),'--out',join(w,'in'),...o.synth??[]);
 ok(cli('seal','--draft',join(w,'in/manifest.draft.json'),'--dir',join(w,'in'),'--out',join(w,'manifest.json')));
 ok(cli('seal','--draft',join(w,'in/survey.draft.json'),'--out',join(w,'survey.json')));
 ok(cli('check','--manifest',join(w,'manifest.json'),'--survey',join(w,'survey.json'),'--dir',join(w,'in')));
 if(o.slice===false)return {design,common:[] as string[]};
 ok(cli('slice','--manifest',join(w,'manifest.json'),'--dir',join(w,'in'),'--out',join(w,'pre')));
 expect(validateCaptureSlice(read(w,'pre/slice-preview.json'))).toEqual([]);                           // the digest Python wrote is the one TypeScript computes
 synth('marks','--truth',join(w,'in/truth.json'),'--slice',join(w,'pre/slice-preview.json'),'--survey',join(w,'survey.json'),'--design',join(w,'design.json'),'--out',join(w,'marks.draft.json'));
 ok(cli('seal','--draft',join(w,'marks.draft.json'),'--out',join(w,'marks.json')));
 const common=['--manifest',join(w,'manifest.json'),'--survey',join(w,'survey.json'),'--marks',join(w,'marks.json'),'--slice',join(w,'pre/slice-preview.json'),'--based-on',join(w,'design.json')];
 const fitRun=cli('fit',...common);if(!o.frameRefused)ok(fitRun);
 const fit=JSON.parse(fitRun.stdout) as {fit:{scale:number;maxCheckErrorM:number;basis:string};frame:unknown;frameRefused:string|null};
 if(!o.draft)return {design,common,fit,fitRun};
 ok(cli('build','--stage','draft',...common,'--dir',join(w,'in'),'--robot-band-m',BAND,'--out',join(w,'draft')));
 return {design,common,fit,draft:read(w,'draft/observed-draft.json') as VenueSpatialModelV1};
}

test('usage errors need no Python',()=>{
 expect(cli('frobnicate').status).toBe(2);expect(cli('frobnicate').stderr).toContain('UNKNOWN_COMMAND:frobnicate');
 expect(cli('slice','--manifest','x.json','--dir','.','--out','o','--python','/nonexistent/python').stderr).toContain('REFUSED CAPTURE_VENV_MISSING');
 expect(cli('build','--stage','draft','--robot-band-m','1,0').stderr).toContain('BAD_ARGUMENT:--robot-band-m');
});
test.skipIf(!available)('SCN03 SCN06 SCN08 SCN10 a synthetic scan goes the whole way: hidden factor found, holes stay unknown, routes through them need a survey, the report verifies',async()=>{
 const w=await workdir(),{design,common,fit,draft}=await prepare(w,{draft:true});
 expect(Math.abs(fit!.fit.scale/2.37-1)).toBeLessThan(0.005);expect(fit!.fit.maxCheckErrorM).toBeLessThan(0.03);expect(fit!.fit.basis).toBe('derived');
 expect(admitVenue(draft!).issues.filter(i=>i.severity==='blocking').map(i=>i.code)).toEqual(['CAPTURE_DRAFT_UNTRACED']);
 expect(draft!.capture!.generator).toMatch(/^mekoniq-venue-synth@1/);expect(draft!.issues.map(i=>i.code)).toContain('CAPTURE_SYNTHETIC');
 write(w,'traced.json',traceLike(draft!,design));                                                      // the test plays the person who traces
 const final=(survey:string,out:string)=>cli('build','--stage','final','--draft-dir',join(w,'draft'),'--traced',join(w,'traced.json'),'--survey',survey,'--based-on',join(w,'design.json'),'--out',join(w,out));
 ok(final(join(w,'survey.json'),'observed.json'));
 const noT1=structuredClone(design);noT1.levels[0]!.obstacles=noT1.levels[0]!.obstacles.slice(1);write(w,'traced-no-t1.json',traceLike(draft!,noT1));
 const blocked=cli('build','--stage','final','--draft-dir',join(w,'draft'),'--traced',join(w,'traced-no-t1.json'),'--survey',join(w,'survey.json'),'--based-on',join(w,'design.json'),'--out',join(w,'observed-no-t1.json'));
 expect(blocked.status).toBe(1);expect(blocked.stdout).toContain('BLOCKING SCAN_OCCUPIED_UNTRACED');                      // P19: written to be looked at, blocked
 expect(admitVenue(read(w,'observed-no-t1.json')).issues.filter(i=>i.severity==='blocking').map(i=>i.code)).toEqual(['SCAN_OCCUPIED_UNTRACED']);
 const observed=read(w,'observed.json') as VenueSpatialModelV1;expect(admitVenue(observed).ok).toBe(true);
 expect(observed.levels[0]!.openings.filter(o=>o.clearWidthM.basis==='measured')).toHaveLength(1);
 const r=robot(),a=assessClearance(observed,r.model,policy,r.band),reason=(id:string)=>a.pairs.find(p=>p.toStationId===id)!.reason;
 expect([reason('t-02'),reason('t-04')]).toEqual(['route_through_unobserved','route_through_unobserved']);     // the large voids of the generator cover where these two tables are served
 expect([reason('t-01'),reason('t-03')]).not.toContain('route_through_unobserved');
 ok(cli('report',...common.slice(0,4),'--dir',join(w,'in'),'--based-on',join(w,'design.json'),'--marks',join(w,'marks.json'),'--slice',join(w,'pre/slice-preview.json'),'--draft-dir',join(w,'draft'),'--revision',join(w,'observed.json'),'--out',join(w,'report.json')));
 const verify=['verify','--report',join(w,'report.json'),'--manifest',join(w,'manifest.json'),'--survey',join(w,'survey.json'),'--marks',join(w,'marks.json'),'--dir',join(w,'in'),'--revision',join(w,'observed.json')];
 ok(cli(...verify));
 // review-13c491ad through the CLI: the final stage refuses another survey set, and a point-cloud draft without its final slice
 const s=read(w,'survey.json');s.distances[2].valueM+=0.05;write(w,'survey-edited.json',s);
 const other=final(join(w,'survey-edited.json'),'observed-other.json');expect(other.status).toBe(2);expect(other.stderr).toContain('REFUSED CAPTURE_SURVEY_MISMATCH');
 rmSync(join(w,'draft/slice-final.json'));
 const noSlice=final(join(w,'survey.json'),'observed-no-slice.json');expect(noSlice.status).toBe(2);expect(noSlice.stderr).toContain('REFUSED CAPTURE_SLICE_REQUIRED');
 expect(existsSync(join(w,'observed-other.json'))||existsSync(join(w,'observed-no-slice.json'))).toBe(false);
 write(w,'survey.json',s);
 const bad=cli(...verify);expect(bad.status).toBe(1);expect(bad.stdout).toContain('SURVEY_INVALID');
});
test.skipIf(!available)('SCN04 a scan stretched along one axis is built to be looked at, with an assumed basis and the issue',async()=>{
 const {fit,draft}=await prepare(await workdir(),{synth:['--stretch-y','1.06'],draft:true});
 expect(fit!.fit.basis).toBe('assumed');expect(draft!.capture!.basis).toBe('assumed');expect(draft!.issues.map(i=>i.code)).toContain('SCAN_ERROR_ABOVE_BAND');
});
test.skipIf(!available)('RF2 a mirrored scan fits its distances and is refused when it is placed in the design frame',async()=>{
 const w=await workdir(),{common,fit,fitRun}=await prepare(w,{synth:['--mirror'],frameRefused:true});
 // one fit run shows both: the scale is computed from the distances, the frame is refused, and the CLI exits 2
 expect(fitRun!.status).toBe(2);expect(fitRun!.stderr).toContain('REFUSED CAPTURE_FRAME_MISFIT');
 expect(fit!.fit.basis).toBe('derived');expect(Math.abs(fit!.fit.scale/2.37-1)).toBeLessThan(0.005);expect(fit!.frame).toBeNull();expect(fit!.frameRefused).toMatch(/^CAPTURE_FRAME_MISFIT/);
 const b=cli('build','--stage','draft',...common,'--dir',join(w,'in'),'--robot-band-m',BAND,'--out',join(w,'draft'));expect(b.status).toBe(2);expect(b.stderr).toContain('REFUSED CAPTURE_FRAME_MISFIT');
 expect(existsSync(join(w,'draft'))).toBe(false);
});
test.skipIf(!available)('SCN01 a scan whose declared up axis is eight degrees off is refused at the slice',async()=>{
 const w=await workdir();await prepare(w,{synth:['--tilt-deg','8'],slice:false});
 const s=cli('slice','--manifest',join(w,'manifest.json'),'--dir',join(w,'in'),'--out',join(w,'pre'));expect(s.status).toBe(2);expect(s.stderr).toContain('REFUSED CAPTURE_UP_AXIS_MISMATCH');
});

test.skipIf(!available)('SC-63 the sample is built by the product tools and says it is generated',async()=>{
 const out=join(await workdir(),'sample');execFileSync(process.execPath,['node_modules/tsx/dist/cli.mjs','scripts/build-venue-capture-sample.mts','--out',out],{env});
 const report=read(out,'report.json'),observed=read(out,'observed.json'),readiness=read(out,'readiness.json');
 expect(readdirSync(out).sort()).toEqual(['capture-manifest.json','design.json','marks.json','observed.json','readiness.json','report.json','slice-final.json','slice-final.png','slice-preview.json','slice-preview.png','survey.json']);
 expect([report.synthetic,report.accepted]).toEqual([true,false]);expect(report.limits).toContain('LIMIT_SYNTHETIC');expect(observed.capture.generator).toMatch(/^mekoniq-venue-synth@1/);
 const shift=report.differences.find((d:{kind:string})=>d.kind==='wall_shifted');expect(shift.designId).toBe('W-mid-n');expect(Math.abs(shift.valueM-0.2)).toBeLessThan(0.03);
 expect(report.differences.some((d:{kind:string;observedId:string})=>d.kind==='obstacle_added'&&d.observedId==='X1')).toBe(true);
 expect(report.survey.lines.some((l:{state:string})=>l.state==='measured')).toBe(true);
 expect(readiness.reachability.some((r:{reason:string})=>r.reason==='route_through_unobserved')).toBe(true);
});

const LOCK_SHA=createHash('sha256').update(readFileSync('robotics/venue-import/requirements.lock')).digest('hex');
/** review-4053fd85: a parametric capture (plain JSON or RoomPlan) through seal, slice, build draft and build final; the final file must pass admitVenue. */
async function parametricChain(tool?:{name:string;version:string;licence:string;weightsLicence:string}){
 const w=await workdir(),i=draftInputs({form:'parametric',...tool?{tool,generator:'review-synthetic'}:{}}),r=(...a:string[])=>cli(...a,'--python',py);
 write(w,'room.json',i.parametric);write(w,'manifest.draft.json',i.manifest);write(w,'design.json',i.base);write(w,'survey.json',i.survey);
 ok(cli('seal','--draft',join(w,'manifest.draft.json'),'--dir',w,'--out',join(w,'manifest.json')));
 ok(r('slice','--manifest',join(w,'manifest.json'),'--dir',w,'--out',join(w,'pre')));
 const m=read(w,'manifest.json'),pre=read(w,'pre/slice-preview.json'),{digest:_,...b}=marksFor(i.survey,{manifest:m,base:i.base,sliceDigest:pre.digest}),x2=(p:number[])=>p.map(v=>v*2) as [number,number];void _;
 write(w,'marks.json',sealCapture<CaptureMarksV1>({...b,pairs:b.pairs.map(p=>({...p,a:x2(p.a),b:x2(p.b)})),anchors:b.anchors.map(a=>({...a,scan:x2(a.scan)}))}));
 const draft=r('build','--stage','draft','--dir',w,'--manifest',join(w,'manifest.json'),'--survey',join(w,'survey.json'),'--based-on',join(w,'design.json'),'--marks',join(w,'marks.json'),'--slice',join(w,'pre/slice-preview.json'),'--out',join(w,'draft'));
 const d=read(w,'draft/observed-draft.json') as VenueSpatialModelV1,t=traceLike(d,i.base);t.coverage!.regions=[{outer:rectP(0,0,10,7),holes:[]}];write(w,'traced.json',sealVenue(t));
 const final=r('build','--stage','final','--draft-dir',join(w,'draft'),'--traced',join(w,'traced.json'),'--survey',join(w,'survey.json'),'--based-on',join(w,'design.json'),'--out',join(w,'final.json'));
 return {w,i,r,draft,d,final,f:read(w,'final.json') as VenueSpatialModelV1};
}
for(const [name,tool] of [['plain parametric JSON',undefined],['RoomPlan',{name:'RoomPlan',version:'1',licence:'Apple',weightsLicence:'n/a'}]] as const)
 test.skipIf(!available)(`review-4053fd85 a ${name} capture ends in a revision admitVenue accepts, with the real lock digest`,async()=>{
  const {draft,d,final,f}=await parametricChain(tool);
  if(draft.status!==0)throw new Error(`draft exit ${draft.status}\n${draft.stdout}\n${draft.stderr}`);expect(d.sources[0]!.importer!.lockDigest).toBe(LOCK_SHA);
  expect(admitVenue(d).issues.map(i=>i.code)).toContain('CAPTURE_DRAFT_UNTRACED');expect(admitVenue(d).issues.map(i=>i.code)).not.toContain('VENUE_SCHEMA_INVALID');
  if(final.status!==0)throw new Error(`final exit ${final.status}\n${final.stdout}\n${final.stderr}`);
  expect(f.sources[0]!.importer!.lockDigest).toBe(LOCK_SHA);expect(admitVenue(f)).toMatchObject({ok:true});
 });
test.skipIf(!available)('review-0c2458d7 the final stage refuses a design other than the one the draft was built from, before writing',async()=>{
 const {w,i,r,final,f}=await parametricChain({name:'RoomPlan',version:'1',licence:'Apple',weightsLicence:'n/a'});
 expect(final.status).toBe(0);expect(f.levels[0]!.openings[0]!.clearWidthM).toEqual({value:1.2,basis:'measured'});           // revision 1: D1 measured
 const {digest:_,...b}=structuredClone(i.base);void _;b.revision=i.base.revision+1;b.levels[0]!.openings[0]!.id='D2';write(w,'later-design.json',sealVenue(b));
 const forged=structuredClone(i.base);forged.levels[0]!.openings[0]!.clearWidthM.value=1.5;write(w,'forged-design.json',forged);
 for(const [design,code] of [['later-design.json','CAPTURE_BASE_MISMATCH'],['forged-design.json','CAPTURE_BASE_INVALID']] as const){
  const out=`final-${design}`,x=r('build','--stage','final','--draft-dir',join(w,'draft'),'--traced',join(w,'traced.json'),'--survey',join(w,'survey.json'),'--based-on',join(w,design),'--out',join(w,out));
  expect(x.status).toBe(2);expect(x.stderr).toContain(`REFUSED ${code}`);expect(existsSync(join(w,out))).toBe(false);
 }
});
