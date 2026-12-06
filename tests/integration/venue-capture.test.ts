// S-SCAN Task 14 (plan 04, SCN01/03/04/06/08/10, RF2): the venue capture CLI end to end on a synthetic scan. The tests that need .venv-spatial are skipped, with the
// reason, without it (a skipped test is not_run, never a pass). The test plays the person who marks (synth marks) and the person who traces (traceLike).
import {execFileSync,spawnSync} from 'node:child_process';
import {existsSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {afterAll,expect,test} from 'vitest';
import {projectNavigationModel,robotHeightBandM} from '../../packages/lab-runtime/src/engineering/navigation-model';
import {projectPhysicalModel} from '../../packages/lab-runtime/src/engineering/physical-model';
import {defaultNavigationPolicy,NAVIGATION_SCHEMA_HASH} from '../../packages/lab-runtime/src/v2/navigation2d/contracts';
import {validateCaptureSlice} from '../../packages/lab-runtime/src/venue/capture/contracts';
import {assessClearance} from '../../packages/lab-runtime/src/venue/clearance';
import {admitVenue,type VenueSpatialModelV1} from '../../packages/lab-runtime/src/venue/contracts';
import {navigationFixture} from '../support/navigation2d';
import {traceLike} from '../support/venue-capture';
import {readinessVenue} from '../support/venue';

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
async function prepare(w:string,o:{synth?:string[];draft?:boolean;slice?:boolean}={}){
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
 const fit=JSON.parse(ok(cli('fit',...common)).stdout) as {fit:{scale:number;maxCheckErrorM:number;basis:string}};
 if(!o.draft)return {design,common,fit};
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
 const w=await workdir(),{common,fit}=await prepare(w,{synth:['--mirror']});expect(fit!.fit.basis).toBe('derived');
 const b=cli('build','--stage','draft',...common,'--dir',join(w,'in'),'--robot-band-m',BAND,'--out',join(w,'draft'));expect(b.status).toBe(2);expect(b.stderr).toContain('REFUSED CAPTURE_FRAME_MISFIT');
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
