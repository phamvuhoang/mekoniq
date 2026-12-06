#!/usr/bin/env node
// S-SCAN venue capture, offline, from files (plan 04 Task 14, spec 06). Exit 0 done, 1 blocking issues (printed), 2 refused or bad usage. Every command that writes refuses OUT_EXISTS.
//   seal   --draft FILE [--dir DIR] --out FILE                    manifest (sha256 and bytes of each file under --dir, then the digest), survey set or marks (digest only)
//   check  --manifest FILE --survey FILE --dir DIR                re-hash every file, licences, distance counts; never reads the body of the scan
//   slice  --manifest FILE --dir DIR --out DIR                    preview pass (Python): slice-preview.json, slice-preview.png
//   fit    --manifest FILE --survey FILE --marks FILE --slice FILE --based-on FILE [--out FILE]     one JSON line {fit, frame, frameRefused, layout}
//   build  --stage draft --manifest FILE --survey FILE --marks FILE --slice FILE --dir DIR --based-on FILE --robot-band-m LO,HI [--cell-m 0.05] --out DIR
//          → observed-draft.json (+ slice-final.json, slice-final.png for a point cloud: Python)
//   build  --stage final --draft-dir DIR --traced FILE --survey FILE --based-on FILE --out FILE
//   report --manifest FILE --survey FILE --dir DIR --based-on FILE [--marks FILE --slice FILE] [--draft-dir DIR --revision FILE] [--previous FILE] --out FILE
//   verify --report FILE --manifest FILE --survey FILE --marks FILE --dir DIR [--revision FILE]
//   common: [--python PATH] (default .venv-spatial/bin/python). Python runs as `python -B -E -s -m venue_import.capture` in robotics/venue-import, nothing else.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir,readFile,realpath,writeFile} from 'node:fs/promises';
import {dirname,isAbsolute,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tsImport} from 'tsx/esm/api';
const crash=(e)=>{console.error(`REFUSED INPUT_UNREADABLE ${e?.message??e}`);process.exit(2);};
process.on('uncaughtException',crash);process.on('unhandledRejection',crash);
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),tool=join(root,'robotics/venue-import');
const usage=(m)=>{console.error(`${m}\nusage: lab-venue-capture.mjs seal|check|slice|fit|build|report|verify … (see the header of scripts/lab-venue-capture.mjs)`);process.exit(2);};
const refuse=(m)=>{console.error(`REFUSED ${m}`);process.exit(2);};
const VALUE=['--draft','--dir','--out','--manifest','--survey','--marks','--slice','--based-on','--stage','--robot-band-m','--cell-m','--draft-dir','--traced','--revision','--previous','--report','--python'];
const [command,...args]=process.argv.slice(2),o={};
for(let i=0;i<args.length;i++){
 const a=args[i];if(!VALUE.includes(a)||args[i+1]===undefined||args[i+1].startsWith('--'))usage(`BAD_ARGUMENT:${a}`);
 const v=args[++i],k=a.slice(2);
 if(a==='--robot-band-m'){const b=v.split(',').map(Number);if(b.length!==2||!b.every(Number.isFinite)||!(b[0]<b[1]))usage('BAD_ARGUMENT:--robot-band-m');o[k]=b;}
 else if(a==='--cell-m'){const c=Number(v);if(!(c>=0.05&&c<=0.25))usage('BAD_ARGUMENT:--cell-m');o[k]=c;}
 else if(a==='--stage'){if(!['draft','final'].includes(v))usage('BAD_ARGUMENT:--stage');o[k]=v;}
 else o[k]=resolve(v);
}
if(!['seal','check','slice','fit','build','report','verify'].includes(command??''))usage(`UNKNOWN_COMMAND:${command??''}`);
const need=(...ks)=>{for(const k of ks)if(o[k]===undefined)usage(`${k.toUpperCase().replace(/-/g,'_')}_REQUIRED`);};
const python=o.python??join(root,'.venv-spatial/bin/python');
const C=await tsImport(join(root,'packages/lab-runtime/src/venue/capture/contracts.ts'),import.meta.url);
const I=await tsImport(join(root,'packages/lab-runtime/src/venue/capture/intake.ts'),import.meta.url);
const F=await tsImport(join(root,'packages/lab-runtime/src/venue/capture/fit.ts'),import.meta.url);
const sha=(b)=>createHash('sha256').update(b).digest('hex');
const json=async(f)=>JSON.parse(await readFile(f,'utf8'));
const writeNew=async(f,doc)=>{await mkdir(dirname(f),{recursive:true});await writeFile(f,JSON.stringify(doc,null,1)+'\n',{flag:'wx'}).catch(e=>{if(e.code==='EEXIST')refuse(`OUT_EXISTS ${f}`);throw e;});};
const newDir=async(d)=>{if(existsSync(d))refuse(`OUT_EXISTS ${d}`);await mkdir(d,{recursive:true});};
/** sha256 and bytes of each named file under dir; a name that leaves dir (lexically or through a symlink) is refused and never read; a missing file is null. */
const filesInside=async(dir,paths)=>{
 const base=await realpath(dir),out={};
 for(const p of new Set(paths)){
  if(typeof p!=='string'||!p||isAbsolute(p)||p.split(/[\\/]/).some(s=>s==='..'||s===''))refuse(`FILE_PATH_OUTSIDE ${p}`);
  const real=await realpath(resolve(base,p)).catch(()=>null);if(real===null){out[p]=null;continue;}
  if(!real.startsWith(base+sep))refuse(`FILE_PATH_OUTSIDE ${p}`);
  const b=await readFile(real);out[p]={sha256:sha(b),bytes:b.length};
 }
 return out;
};
const print=(issues)=>{for(const x of issues)console.log(`${x.severity==='blocking'?'BLOCKING':'WARNING'} ${x.code}${x.subject?` ${x.subject}`:''} ${x.detail}`);};
const stopOnBlocking=(issues)=>{if(I.blocking(issues).length){print(issues);process.exit(1);}};
const attempt=(f)=>{try{return f();}catch(e){refuse(e.message);}};
const lockDigest=async()=>sha(await readFile(join(tool,'requirements.lock')));
/** The repo's capture tool, never a file a manifest names; a REFUSED line of the tool is printed again verbatim and the CLI exits 2. */
const runTool=async(argv)=>{
 if(!existsSync(python))refuse(`CAPTURE_VENV_MISSING ${python} (provision .venv-spatial from robotics/venue-import/requirements.lock)`);
 const r=spawnSync(python,['-B','-E','-s','-m','venue_import.capture',...argv],{cwd:tool,encoding:'utf8',timeout:300_000,killSignal:'SIGKILL',maxBuffer:4<<20,env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
 if(r.error?.code==='ETIMEDOUT'||r.signal==='SIGKILL')refuse('CAPTURE_TOOL_TIMEOUT the capture tool ran over 300 s');
 if(r.status!==0){const lines=(r.stderr??'').split('\n').filter(l=>l.startsWith('REFUSED '));if(lines.length){for(const l of lines)console.error(l);process.exit(2);}refuse(`CAPTURE_TOOL_FAILED exit ${r.status} ${(r.stderr??'').trim().split('\n').pop()}`);}
};
const sliceFrom=async(f)=>{const s=await json(f),p=C.validateCaptureSlice(s);if(p.length)refuse(`CAPTURE_SLICE_INVALID ${p[0].path} ${p[0].detail}`);if(s.tool.lockDigest!==await lockDigest())refuse(`CAPTURE_TOOL_LOCK_MISMATCH ${f} was cut with lock ${s.tool.lockDigest}`);return s;};
/** The manifest and survey set; with a capture folder the files are re-hashed (checkCaptureInputs), without one only the documents are checked. */
const inputs=async(dir)=>{
 const manifest=await json(o.manifest),survey=o.survey?await json(o.survey):null;   // slice has no survey set: only the manifest and its files are checked
 const files=dir?await filesInside(dir,Array.isArray(manifest?.files)?manifest.files.map(f=>f?.path):[]):null;
 const r=I.checkCaptureInputs({manifest,survey,files:files??Object.fromEntries((manifest?.files??[]).map(f=>[f?.path,{sha256:f?.sha256,bytes:f?.bytes}]))});
 return {...r,issues:survey?r.issues:r.issues.filter(x=>!x.code.startsWith('SURVEY_')),files:files??{}};
};
const design=()=>json(o['based-on']);

if(command==='seal'){
 need('draft','out');const doc=await json(o.draft),{digest:_,...body}=doc;void _;
 if(doc?.documentType==='venue-capture-manifest'){
  need('dir');const found=await filesInside(o.dir,(body.files??[]).map(f=>f?.path));
  body.files=body.files.map(f=>{const d=found[f.path];if(!d)refuse(`CAPTURE_FILE_MISSING ${f.path}`);return {...f,sha256:d.sha256,bytes:d.bytes};});
 }
 const check={'venue-capture-manifest':C.validateCaptureManifest,'survey-measurement-set':C.validateSurveySet,'venue-capture-marks':C.validateCaptureMarks}[doc?.documentType];
 if(!check)refuse(`SEAL_UNKNOWN_DOCUMENT ${doc?.documentType}`);
 const sealed=C.sealCapture(body),p=check(sealed);if(p.length){for(const x of p)console.error(`REFUSED ${x.code} ${x.path} ${x.detail}`);process.exit(2);}
 await writeNew(o.out,sealed);console.log(`${doc.documentType} ${sealed.digest}`);process.exit(0);
}
if(command==='check'){
 need('manifest','survey','dir');const r=await inputs(o.dir);print(r.issues);process.exit(I.blocking(r.issues).length?1:0);
}
if(command==='slice'){
 need('manifest','dir','out');if(!existsSync(python))refuse(`CAPTURE_VENV_MISSING ${python}`);
 const r=await inputs(o.dir);stopOnBlocking(r.issues);await newDir(o.out);
 await runTool(['preview','--manifest',o.manifest,'--dir',o.dir,'--out',o.out]);
 const s=await sliceFrom(join(o.out,'slice-preview.json'));console.log(JSON.stringify({pass:s.pass,digest:s.digest,cells:s.cells}));process.exit(0);
}
/** Inputs, marks, scale and frame shared by fit, build --stage draft and report. */
const fitted=async(dir)=>{
 const r=dir?await inputs(dir):await inputs(null),base=await design(),preview=await sliceFrom(o.slice),marks=I.checkMarks(await json(o.marks),{manifest:r.manifest??{},survey:r.survey??{},slice:preview,base});
 return {...r,base,preview,marksDoc:marks.marks,marksIssues:marks.issues};
};
if(command==='fit'){
 need('manifest','survey','marks','slice','based-on');const x=await fitted(null);stopOnBlocking([...x.issues,...x.marksIssues]);
 // the scale is judged by the distances alone; a frame that does not fit (a mirrored scan, RF2) is printed with the scale and the CLI exits 2, as build --stage draft does
 const fit=attempt(()=>F.fitScale(x.survey,x.marksDoc,x.manifest.declared));let frame=null,frameRefused=null;try{frame=F.registerFrame(x.marksDoc,fit);}catch(e){frameRefused=e.message;}
 const out={fit,frame,frameRefused,layout:frame?F.layoutIssues(x.survey,x.marksDoc,frame,x.base.levels[0].outline):[]};if(o.out)await writeNew(o.out,out);console.log(JSON.stringify(out));
 if(frameRefused){console.error(`REFUSED ${frameRefused}`);process.exit(2);}                                       // the scale stays printed for diagnosis; a refused frame is a refusal
 process.exit(0);
}
const R=await tsImport(join(root,'packages/lab-runtime/src/venue/capture/revision.ts'),import.meta.url);
const V=await tsImport(join(root,'packages/lab-runtime/src/venue/contracts.ts'),import.meta.url);
if(command==='build'&&o.stage==='draft'){
 need('manifest','survey','marks','slice','dir','based-on','out');
 const x=await fitted(o.dir);stopOnBlocking([...x.issues,...x.marksIssues]);
 if(x.base.kind!=='as_designed')refuse(`CAPTURE_BASE_REQUIRED the based-on revision is ${x.base.kind}`);
 const fit=attempt(()=>F.fitScale(x.survey,x.marksDoc,x.manifest.declared)),frame=attempt(()=>F.registerFrame(x.marksDoc,fit)),layout=F.layoutIssues(x.survey,x.marksDoc,frame,x.base.levels[0].outline);
 await newDir(o.out);let slice=null,parametric=null;
 if(x.manifest.form==='point_cloud'){
  need('robot-band-m');const out=x.base.levels[0].outline,W=Math.max(...out.map(p=>p[0])),H=Math.max(...out.map(p=>p[1]));
  await runTool(['final','--manifest',o.manifest,'--dir',o.dir,'--preview',o.slice,'--transform',`${fit.scale},${frame.rotationRad},${frame.translationM[0]},${frame.translationM[1]}`,
   '--outline-size',`${W},${H}`,'--band-m',o['robot-band-m'].join(','),'--cell-m',String(o['cell-m']??0.05),'--out',o.out]);
  slice=await sliceFrom(join(o.out,'slice-final.json'));
 }else{
  const f=x.manifest.files[0].path;parametric=JSON.parse((await readFile(join(await realpath(o.dir),f))).toString('utf8'));
  const p=C.validateCaptureParametric(parametric);if(p.length)refuse(`CAPTURE_PARAMETRIC_INVALID ${p[0].path} ${p[0].detail}`);
 }
 const surveyBytes=(await readFile(o.survey)).length,lock=slice?.tool.lockDigest??await lockDigest();   // a parametric source has no slice: the lock of the repo's capture tool
 const draft=attempt(()=>R.buildDraft({base:x.base,manifest:x.manifest,survey:x.survey,surveyBytes,fit,frame,slice,parametric,lockDigest:lock,issues:[...x.issues,...x.marksIssues,...layout]}));
 await writeNew(join(o.out,'observed-draft.json'),draft);print(draft.issues.map(i=>({...i,subject:null})));console.log(`observed-draft ${draft.digest}`);
 // read the file back: a draft is blocked by design (P19: untraced, and a parametric draft may carry provisional geometry that the tracing replaces), so it fails here
 // only when the file itself is not a valid, sealed venue document; build --stage final gates on the full admission
 const extra=V.admitVenue(await json(join(o.out,'observed-draft.json'))).issues.filter(i=>i.code==='VENUE_SCHEMA_INVALID'||i.code==='VENUE_DIGEST_MISMATCH');
 for(const i of extra)console.log(`BLOCKING ${i.code} ${i.path} ${i.detail}`);process.exit(extra.length?1:0);
}
if(command==='build'&&o.stage==='final'){
 need('draft-dir','traced','survey','based-on','out');
 const draft=await json(join(o['draft-dir'],'observed-draft.json')),sf=join(o['draft-dir'],'slice-final.json'),slice=existsSync(sf)?await sliceFrom(sf):null;
 const traced=await json(o.traced),base=await json(o['based-on']),survey=await json(o.survey);
 const f=attempt(()=>R.finalizeObserved({draft,traced,base,survey,slice}));
 await writeNew(o.out,f.venue);print(f.issues);for(const a of f.answered)console.log(`ANSWER ${a.distanceId} ${a.key} -> ${a.elementId??'unchanged'}`);
 console.log(`observed ${f.venue.digest} untraced ${f.untraced.cells}`);
 // the written file is read back and admitted: written to be looked at even when blocked (P19), the exit code is the admission
 const a=V.admitVenue(await json(o.out));for(const i of a.issues.filter(i=>i.severity==='blocking'&&!f.issues.some(d=>d.code===i.code)))console.log(`BLOCKING ${i.code} ${i.path} ${i.detail}`);
 process.exit(a.ok?0:1);
}
if(command==='build')usage('STAGE_REQUIRED');
const P=await tsImport(join(root,'packages/lab-runtime/src/venue/capture/report.ts'),import.meta.url);
if(command==='report'){
 need('manifest','survey','dir','based-on','out');
 const r=await inputs(o.dir),base=await design(),issues=[...r.issues],asIssue=(m)=>{const [code,subject]=String(m).split(':');return {code,severity:'blocking',subject:subject??null,detail:String(m)};};
 let marks=null,preview=null,fit=null,frame=null;
 if(o.marks&&o.slice&&r.manifest&&r.survey){preview=await sliceFrom(o.slice);const m=I.checkMarks(await json(o.marks),{manifest:r.manifest,survey:r.survey,slice:preview,base});marks=m.marks;issues.push(...m.issues);
  if(marks&&!I.blocking(issues).length){try{fit=F.fitScale(r.survey,marks,r.manifest.declared);frame=F.registerFrame(marks,fit);issues.push(...fit.issues,...F.layoutIssues(r.survey,marks,frame,base.levels[0].outline));}catch(e){issues.push(asIssue(e.message));fit=null;frame=null;}}}
 if(!r.manifest||!r.survey){print(issues);process.exit(1);}
 const sf=o['draft-dir']?join(o['draft-dir'],'slice-final.json'):null,final=sf&&existsSync(sf)?await sliceFrom(sf):null,observed=o.revision?await json(o.revision):null;
 let previous=null;if(o.previous){const p=await json(o.previous);if(typeof p?.digest!=='string'||!Array.isArray(p?.survey))refuse('PREVIOUS_INVALID a readiness report or a clearance assessment with digest and survey');previous={digest:p.digest,survey:p.survey};}
 const report=P.buildCaptureReport({manifest:r.manifest,survey:r.survey,marks,preview,final,fit,frame,base,observed,previous,issues,lockDigest:await lockDigest()});
 await writeNew(o.out,report);print(issues);console.log(`report ${report.digest}`);process.exit(I.blocking(issues).length?1:0);
}
if(command==='verify'){
 need('report','manifest','survey','marks','dir');
 const manifest=await json(o.manifest),files=await filesInside(o.dir,Array.isArray(manifest?.files)?manifest.files.map(f=>f?.path):[]);
 const codes=P.verifyCaptureReport({report:await json(o.report),manifest,survey:await json(o.survey),marks:await json(o.marks),observed:o.revision?await json(o.revision):null,files});
 for(const c of codes)console.log(c);console.log(codes.length?`VERIFY_FAILED ${codes.length}`:'VERIFY_OK');process.exit(codes.length?1:0);
}
