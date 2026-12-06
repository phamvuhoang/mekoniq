// S-SCAN sample (plan 04 Task 15, SC-01..05, SC-63): a synthetic scan of the R6 sample venue taken through the product CLI, as a person would, to the eleven files of
// a static sample. The "truth" that is scanned is the design with W-mid-n moved 0.20 m east and an added obstacle X1; the generator leaves its two default voids.
// X1 stands at (1.6, 5.8), not at the plan's (1, 3): there it is 0.2 m from the pass handoff (1.4, 3.6), every pair is blocked and no route reaches unobserved floor.
// Generated data, not a site: every document carries the generator mark. No PLY is kept.
//   pnpm exec tsx scripts/build-venue-capture-sample.mts --out DIR [--python PATH]     DIR must not exist; exit 2 SAMPLE_PREMISE_FAILED:<which> when the sample would not show its point
import {spawnSync} from 'node:child_process';
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {projectNavigationModel,robotHeightBandM} from '../packages/lab-runtime/src/engineering/navigation-model';
import {projectPhysicalModel} from '../packages/lab-runtime/src/engineering/physical-model';
import {defaultNavigationPolicy,NAVIGATION_SCHEMA_HASH} from '../packages/lab-runtime/src/v2/navigation2d/contracts';
import {assessClearance} from '../packages/lab-runtime/src/venue/clearance';
import {sealVenue,type VenueSpatialModelV1} from '../packages/lab-runtime/src/venue/contracts';
import {buildReadinessReport} from '../packages/lab-runtime/src/venue/report';
import {navigationFixture} from '../tests/support/navigation2d';
import {traceLike} from '../tests/support/venue-capture';
import {obstacle,readinessVenue,rectP} from '../tests/support/venue';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),argv=process.argv.slice(2),arg=(k:string)=>{const i=argv.indexOf(k);return i<0?undefined:argv[i+1];};
const fail=(m:string):never=>{console.error(m);process.exit(2);};
const out=arg('--out')?resolve(arg('--out')!):fail('usage: build-venue-capture-sample.mts --out DIR [--python PATH]'),python=resolve(arg('--python')??join(root,'.venv-spatial/bin/python'));
if(existsSync(out))fail(`REFUSED OUT_EXISTS ${out}`);
if(!existsSync(python))fail(`REFUSED CAPTURE_VENV_MISSING ${python}`);
const env={...process.env,PYTHONDONTWRITEBYTECODE:'1'};
const step=(what:string,cmd:string,args:string[],cwd=root)=>{const r=spawnSync(cmd,args,{cwd,env,encoding:'utf8',timeout:600_000});if(r.status!==0)fail(`SAMPLE_STEP_FAILED:${what} exit ${r.status}\n${r.stdout}\n${r.stderr}`);return r.stdout;};
const cli=(what:string,...a:string[])=>step(what,process.execPath,[join(root,'scripts/lab-venue-capture.mjs'),...a,'--python',python]);
const synth=(...a:string[])=>step(`synth ${a[0]}`,python,['-B','-E','-s','-m','venue_import.synth',...a],join(root,'robotics/venue-import'));
const w=mkdtempSync(join(tmpdir(),'venue-capture-sample-'));process.on('exit',()=>rmSync(w,{recursive:true,force:true}));
const at=(f:string)=>join(w,f),put=(f:string,v:unknown)=>writeFileSync(at(f),JSON.stringify(v,null,1)+'\n'),get=(f:string)=>JSON.parse(readFileSync(at(f),'utf8'));
{
 const design=readinessVenue({basis:'nominal'}),L=design.levels[0]!;
 const {digest:_,...t}=structuredClone(design);void _;
 t.levels[0]={...L,walls:L.walls.map(x=>x.id==='W-mid-n'?{...x,polygon:rectP(3.7,4.2,0.2,2.8)}:x),obstacles:[...L.obstacles,obstacle('X1',rectP(1.6,5.8,0.4,0.4),'other')]};
 const truth=sealVenue(t);put('design.json',design);put('truth-venue.json',truth);
 const {input}=navigationFixture('serve'),ph=projectPhysicalModel(input,'amr-1',NAVIGATION_SCHEMA_HASH),policy=defaultNavigationPolicy(),model=projectNavigationModel(ph,policy),band=robotHeightBandM(ph);
 const readiness=(v:VenueSpatialModelV1)=>buildReadinessReport(v,assessClearance(v,model,policy,band),null,null);
 const previous=readiness(design);put('previous.json',previous);
 if(!previous.survey.length)fail('SAMPLE_PREMISE_FAILED:design_survey_empty');
 synth('scan','--venue',at('truth-venue.json'),'--out',at('in'));
 cli('seal manifest','seal','--draft',at('in/manifest.draft.json'),'--dir',at('in'),'--out',at('capture-manifest.json'));
 cli('seal survey','seal','--draft',at('in/survey.draft.json'),'--out',at('survey.json'));
 cli('check','check','--manifest',at('capture-manifest.json'),'--survey',at('survey.json'),'--dir',at('in'));
 cli('slice','slice','--manifest',at('capture-manifest.json'),'--dir',at('in'),'--out',at('pre'));
 synth('marks','--truth',at('in/truth.json'),'--slice',at('pre/slice-preview.json'),'--survey',at('survey.json'),'--design',at('design.json'),'--out',at('marks.draft.json'));
 cli('seal marks','seal','--draft',at('marks.draft.json'),'--out',at('marks.json'));
 const common=['--manifest',at('capture-manifest.json'),'--survey',at('survey.json'),'--marks',at('marks.json'),'--slice',at('pre/slice-preview.json'),'--based-on',at('design.json')];
 cli('build draft','build','--stage','draft',...common,'--dir',at('in'),'--robot-band-m',band.join(','),'--out',at('draft'));
 put('traced.json',traceLike(get('draft/observed-draft.json'),truth));                                  // the person who traces draws what the scan shows
 cli('build final','build','--stage','final','--draft-dir',at('draft'),'--traced',at('traced.json'),'--survey',at('survey.json'),'--based-on',at('design.json'),'--out',at('observed.json'));
 cli('report','report',...common.slice(0,4),'--dir',at('in'),'--based-on',at('design.json'),'--marks',at('marks.json'),'--slice',at('pre/slice-preview.json'),
  '--draft-dir',at('draft'),'--revision',at('observed.json'),'--previous',at('previous.json'),'--out',at('report.json'));
 cli('verify','verify','--report',at('report.json'),'--manifest',at('capture-manifest.json'),'--survey',at('survey.json'),'--marks',at('marks.json'),'--dir',at('in'),'--revision',at('observed.json'));
 put('readiness.json',readiness(get('observed.json')));
 const report=get('report.json'),r=get('readiness.json');
 if(!report.differences?.some((d:{kind:string})=>d.kind==='wall_shifted'))fail('SAMPLE_PREMISE_FAILED:no_wall_shifted');
 if(!r.reachability.some((x:{reason:string})=>x.reason==='route_through_unobserved'))fail(`SAMPLE_PREMISE_FAILED:no_route_through_unobserved ${JSON.stringify(r.reachability.map((x:{stationId:string;outcome:string;reason:string})=>[x.stationId,x.outcome,x.reason]))}`);
 if(!report.survey?.lines.some((l:{state:string})=>l.state==='measured'))fail('SAMPLE_PREMISE_FAILED:no_measured_line');
 mkdirSync(out,{recursive:true});
 for(const [from,to] of [['design.json'],['capture-manifest.json'],['survey.json'],['marks.json'],['pre/slice-preview.json','slice-preview.json'],['pre/slice-preview.png','slice-preview.png'],
  ['draft/slice-final.json','slice-final.json'],['draft/slice-final.png','slice-final.png'],['observed.json'],['report.json'],['readiness.json']] as [string,string?][])copyFileSync(at(from),join(out,to??from));
 console.log(JSON.stringify({out,report:report.digest,observed:get('observed.json').digest,generator:report.generator}));
}
