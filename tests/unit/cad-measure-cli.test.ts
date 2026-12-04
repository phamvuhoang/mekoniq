// S-CAD Task 4: `measure` runs the tool in a bounded child process and writes a sealed measure only when all of it succeeded; `seal-manifest` fills the author's hashes.
import {expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {chmodSync,existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {checkCadManifest,type CadExportManifestV1,type CadIntakePolicyV1} from '../../packages/lab-runtime/src/engineering/manufacturing/cad-import';
import {sealMfg,validateCadMeasure} from '../../packages/lab-runtime/src/engineering/manufacturing/contracts';
import {measureOf,plate} from '../support/cad';

const sha=(b:string|Buffer)=>createHash('sha256').update(b).digest('hex');
const cli=(...a:string[])=>spawnSync(process.execPath,['scripts/lab-manufacturing.mjs',...a],{encoding:'utf8',timeout:150_000});
const temp=()=>mkdtempSync(join(tmpdir(),'cad-measure-'));
/** A stand-in for the venv's python: a node script that gets the same arguments. */
const fake=(dir:string,body:string)=>{const f=join(dir,'python');writeFileSync(f,`#!${process.execPath}\nconst fs=require('fs');\n${body}\n`);chmodSync(f,0o755);return f;};
const stepFile=(dir:string,bytes:string|Buffer='step bytes\n')=>{const f=join(dir,'part.step');writeFileSync(f,bytes);return f;};
const policyWith=(dir:string,over:Partial<Record<'measureTimeoutS'|'maxStepBytes',number>>)=>{
 const {digest:_,...p}=JSON.parse(readFileSync('robotics/manufacturing/fixtures/cad-intake-policy-v1.json','utf8')) as CadIntakePolicyV1;void _;
 for(const [k,v] of Object.entries(over))p[k as 'measureTimeoutS']={...p[k as 'measureTimeoutS'],value:v};
 const f=join(dir,'policy.json');writeFileSync(f,JSON.stringify(sealMfg<CadIntakePolicyV1>(p)));return f;
};

test('CIN03: without the venv the command is blocked and writes nothing',()=>{
 const t=temp(),out=join(t,'m.json'),r=cli('measure','--step',stepFile(t),'--out',out,'--python',join(t,'no-python'));
 expect(r.status,r.stderr).toBe(2);expect(JSON.parse(r.stdout.trim())).toEqual({status:'blocked',code:'CAD_VENV_MISSING'});expect(existsSync(out)).toBe(false);
},60_000);
test('review focus 1: a file over the size limit is refused before the tool starts',()=>{
 const t=temp(),out=join(t,'m.json'),marker=join(t,'ran'),r=cli('measure','--step',stepFile(t,Buffer.alloc(3*1024*1024,32)),'--out',out,'--python',fake(t,`fs.writeFileSync(${JSON.stringify(marker)},'')`));
 expect(r.status).toBe(2);expect(r.stderr).toContain('REFUSED CAD_STEP_TOO_LARGE');expect(existsSync(marker)).toBe(false);expect(existsSync(out)).toBe(false);
},60_000);
test('review focus 1: a tool that hangs is killed at the time limit and nothing is written',()=>{
 const t=temp(),out=join(t,'m.json'),pid=join(t,'pid'),started=Date.now();
 const r=cli('measure','--step',stepFile(t),'--out',out,'--policy',policyWith(t,{measureTimeoutS:1}),'--python',fake(t,`fs.writeFileSync(${JSON.stringify(pid)},String(process.pid));process.on('SIGTERM',()=>{});setInterval(()=>{},1000)`));
 expect(r.status,r.stderr).toBe(2);expect(r.stderr).toContain('REFUSED CAD_MEASURE_TIMEOUT');expect(Date.now()-started).toBeLessThan(60_000);expect(existsSync(out)).toBe(false);
 expect(()=>process.kill(Number(readFileSync(pid,'utf8')),0)).toThrow();
},90_000);
test.each<[string,string,string]>([['half a line',"process.stdout.write('{\"schemaVersion\":1,')",'REFUSED CAD_MEASURE_FAILED'],['a line the schema refuses',"console.log('{\"schemaVersion\":1}')",'REFUSED CAD_MEASURE_FAILED'],
 ['a crash','process.exit(3)','REFUSED CAD_MEASURE_FAILED'],['its refusal',"console.log('{\"status\":\"refused\",\"code\":\"CAD_STEP_NO_SOLID\"}');process.exit(1)",'REFUSED CAD_STEP_NO_SOLID']])(
 'review focus 1: a tool that answers with %s gives no measure file',(_,body,said)=>{
 const t=temp(),out=join(t,'m.json'),r=cli('measure','--step',stepFile(t),'--out',out,'--python',fake(t,body));
 expect(r.status,r.stdout+r.stderr).toBe(2);expect(r.stderr).toContain(said);expect(existsSync(out)).toBe(false);
},60_000);
test('a blocked tool is passed on as blocked',()=>{
 const t=temp(),out=join(t,'m.json'),r=cli('measure','--step',stepFile(t),'--out',out,'--python',fake(t,"console.log('{\"status\":\"blocked\",\"code\":\"CAD_IMPORT_FAILED\"}');process.exit(2)"));
 expect(r.status).toBe(2);expect(JSON.parse(r.stdout.trim())).toEqual({status:'blocked',code:'CAD_IMPORT_FAILED'});expect(existsSync(out)).toBe(false);
},60_000);
test.each<[string,Record<string,string>,number]>([['the pinned kernel',{},0],['another cadquery',{cadquery:'0.0.1'},2],['another kernel',{ocp:'8.0.1.1.0'},2]])(
 'review: a measure made with %s is only written when the interpreter is the one the lock pins',(_,over,status)=>{
 const t=temp(),out=join(t,'m.json'),{file:_f,digest:_d,tool,...rest}=measureOf(plate()),{lockSha256:_l,...used}=tool;void [_f,_d,_l];
 const r=cli('measure','--step',stepFile(t),'--out',out,'--python',fake(t,`console.log(${JSON.stringify(JSON.stringify({...rest,tool:{...used,...over}}))})`));
 expect(r.status,r.stdout+r.stderr).toBe(status);expect(existsSync(out)).toBe(status===0);if(status)expect(r.stderr).toContain('REFUSED CAD_TOOL_LOCK_MISMATCH');
},60_000);
const venv=resolve('.venv-cad/bin/python');
test.skipIf(!existsSync(venv))('the written measure is sealed and names the file and the lock it was made with',()=>{
 const t=temp(),step=join(t,'box.step'),out=join(t,'m.json');
 const made=spawnSync(venv,['-B','-E','-s','-c',"import sys,cadquery as cq\ncq.exporters.export(cq.Workplane().box(10,20,3),sys.argv[1],exportType='STEP')",step],{encoding:'utf8',timeout:120_000});expect(made.status,made.stderr).toBe(0);
 const r=cli('measure','--step',step,'--out',out);expect(r.status,r.stdout+r.stderr).toBe(0);
 const m=JSON.parse(readFileSync(out,'utf8'));expect(validateCadMeasure(m)).toEqual([]);expect(m.file).toEqual({sha256:sha(readFileSync(step)),bytes:readFileSync(step).length});
 expect(m.tool).toMatchObject({name:'cad_intake',cadquery:'2.8.0',ocp:'7.9.3.1.1',lockSha256:sha(readFileSync('robotics/cad-intake/requirements.lock'))});expect(m.bboxMm).toEqual([10,20,3]);
 const again=cli('measure','--step',step,'--out',out);expect(again.status).toBe(2);expect(again.stderr).toContain('REFUSED OUT_EXISTS');
 const junk=cli('measure','--step',stepFile(t),'--out',join(t,'junk.json'));expect(junk.status).toBe(2);expect(junk.stderr).toContain('REFUSED CAD_STEP_UNREADABLE');expect(existsSync(join(t,'junk.json'))).toBe(false);
},200_000);

/** A draft as an author writes it: no sha256 and no digest anywhere. */
const draft=()=>{
 const t=temp(),files=join(t,'files'),sources=join(t,'sources');mkdirSync(join(files,'cad'),{recursive:true});mkdirSync(join(sources,'docs'),{recursive:true});
 writeFileSync(join(files,'cad/plate.step'),'step\n');writeFileSync(join(files,'cad/plate.py'),'script\n');writeFileSync(join(sources,'docs/sheet.pdf'),'sheet\n');
 const part=plate(),doc={schemaVersion:1,documentType:'cad-export-manifest',id:'plate-v1',revision:1,tool:{name:'cadquery',version:'2.8.0',kernel:'cadquery-ocp 7.9.3.1.1',authoring:'agent'},units:'mm',
  parts:[{...part,file:{path:'cad/plate.step',format:'step'},source:{path:'cad/plate.py'},parameters:[part.parameters[0],{...part.parameters[1],source:{path:'docs/sheet.pdf',locator:'p. 1'}}]}]};
 writeFileSync(join(t,'draft.json'),JSON.stringify(doc));
 const seal=(out:string,from=sources)=>cli('seal-manifest','--draft',join(t,'draft.json'),'--files',files,'--sources',from,'--out',join(t,out));
 return {t,files,sources,doc,seal,read:(f:string)=>JSON.parse(readFileSync(join(t,f),'utf8')) as CadExportManifestV1};
};
test('seal-manifest fills every hash and the result passes checkCadManifest',()=>{
 const d=draft(),r=d.seal('manifest.json');expect(r.status,r.stderr).toBe(0);
 const m=d.read('manifest.json'),digests={'cad/plate.step':sha('step\n'),'cad/plate.py':sha('script\n')};
 expect(checkCadManifest(m,digests)).toEqual([]);expect(m.parts[0]!.parameters[1]!.source!.sha256).toBe(sha('sheet\n'));
 writeFileSync(join(d.files,'cad/plate.step'),'steq\n');expect(d.seal('second.json').status).toBe(0);expect(d.read('second.json').digest).not.toBe(m.digest);
 expect(d.seal('manifest.json').stderr).toContain('REFUSED OUT_EXISTS');
},90_000);
test('seal-manifest refuses a parameter source that is not under --sources, and a path that leaves it',()=>{
 const d=draft(),r=d.seal('manifest.json',d.files);expect(r.status).toBe(2);expect(r.stderr).toContain('REFUSED CAD_FILE_MISSING docs/sheet.pdf');expect(existsSync(join(d.t,'manifest.json'))).toBe(false);
 d.doc.parts[0]!.parameters[1]!.source!.path='../draft.json';writeFileSync(join(d.t,'draft.json'),JSON.stringify(d.doc));
 expect(d.seal('manifest.json').stderr).toContain('REFUSED FILE_PATH_OUTSIDE ../draft.json');
},90_000);
