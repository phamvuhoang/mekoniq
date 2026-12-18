// SV0 B2: the real build-samples.mjs on a throwaway tree with fake helper tools. It never runs on the real public/samples.
import {afterEach,beforeEach,describe,expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';

const LAB=`${__dirname}/../..`;
const IDS=['hardware-candidate','stop-report','arm-task','arm-cell-report','arm-teach-replay','safety-trace'];
const OTHERS=['arm-cell-report','arm-teach-replay','safety-trace','venue-capture'];
const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
// a fake tool writes the files it is asked for into the directory after --out, with a marker that changes per run
const FAKE=(files:string[])=>`import {mkdirSync,writeFileSync} from 'node:fs';import {join} from 'node:path';
const a=process.argv,out=a[a.indexOf('--out')+1];mkdirSync(out,{recursive:true});
for(const f of ${JSON.stringify(files)})writeFileSync(join(out,f),JSON.stringify({fake:f,run:process.env.RUN_MARK})+'\\n');`;
let T='',samples='',archive='',capture='',fleet='';
const put=(p:string,text:string|Buffer)=>{mkdirSync(dirname(p),{recursive:true});writeFileSync(p,text);};
const tree=(d:string)=>existsSync(d)?Object.fromEntries(readdirSync(d,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).map(f=>{const p=join(f.parentPath,f.name);return [p.slice(d.length+1),sha(readFileSync(p))];})):{};
const run=(mark:string,...args:string[])=>spawnSync(process.execPath,[join(T,'apps/lab/scripts/build-samples.mjs'),...args],{env:{...process.env,RUN_MARK:mark},encoding:'utf8'});
const full=(mark:string)=>run(mark,'--stop-archive',archive,'--venue-fleet',fleet,'--arm-run',join(T,'run'),'--venue-capture',capture);
const entry=(id:string,s:string)=>({id,kind:id.replace(/-/g,'_'),manifest:`samples/${id}/manifest.json`,sha256:s,calibration:'not_calibrated',accepted:false});
function seedSix(){
 put(join(samples,'catalog.json'),JSON.stringify(IDS.map(id=>entry(id,sha(`old ${id}`))),null,2)+'\n');
 for(const id of [...IDS,'venue-report','venue-capture'])put(join(samples,id,'manifest.json'),`old ${id}\n`);
 put(join(samples,'arm-teach-replay/record/t.json'),'old record\n');put(join(samples,'safety-trace/safety-trace.json'),'{"old":true}\n');
}
beforeEach(()=>{
 T=mkdtempSync(join(tmpdir(),'build-samples-'));samples=join(T,'apps/lab/public/samples');
 for(const f of ['build-samples.mjs','catalog-entry.mjs'])put(join(T,'apps/lab/scripts',f),readFileSync(join(LAB,'scripts',f)));
 put(join(T,'scripts/lab-hardware.mjs'),FAKE(['manifest.json','bom.json']));put(join(T,'scripts/lab-armtask.mjs'),FAKE(['manifest.json','report.json']));
 put(join(T,'node_modules/tsx/dist/cli.mjs'),FAKE(['venue.json','report.json']));
 archive=join(T,'archive');for(const c of ['s1-normal','s1-protective','s1-emergency-coast','s1-emergency-brake'])put(join(archive,c,'stop-report.json'),`{"case":"${c}"}\n`);
 capture=join(T,'capture');for(const f of ['design.json','capture-manifest.json','survey.json','marks.json','slice-preview.json','slice-preview.png','slice-final.json','slice-final.png','observed.json','readiness.json'])put(join(capture,f),`${f}\n`);
 put(join(capture,'report.json'),'{"generator":"fake-generator"}\n');fleet=join(T,'fleet.json');put(fleet,'{}\n');mkdirSync(join(T,'run'));
});
afterEach(()=>rmSync(T,{recursive:true,force:true}));
const catalog=()=>JSON.parse(readFileSync(join(samples,'catalog.json'),'utf8')) as {id:string;sha256:string}[];

describe('build-samples.mjs keeps the catalog and the samples it does not build (SV0 B2)',()=>{
 test('case 1: the full mode on a six-entry catalog rebuilds its five samples, keeps the order and every other byte',()=>{
  seedSix();const before=Object.fromEntries(OTHERS.map(d=>[d,tree(join(samples,d))])),old=catalog();
  const r=full('m1');expect(r.status,r.stderr).toBe(0);
  const c=catalog();expect(c.map(x=>x.id)).toEqual(IDS);
  for(const id of ['hardware-candidate','stop-report','arm-task'])expect(c.find(x=>x.id===id)!.sha256).toBe(sha(readFileSync(join(samples,id,'manifest.json'))));
  for(const i of [3,4,5])expect(c[i]).toEqual(old[i]);
  for(const d of OTHERS.filter(d=>d!=='venue-capture'))expect(tree(join(samples,d))).toEqual(before[d]);
  for(const d of ['hardware-candidate','stop-report','arm-task','venue-report','venue-capture'])expect(readFileSync(join(samples,d,'manifest.json'),'utf8')).not.toMatch(/^old /);
  expect(readFileSync(join(samples,'hardware-candidate/manifest.json'),'utf8')).toContain('"run":"m1"');
 });
 test('case 2: with no public/samples the full mode writes the three-entry catalog as before',()=>{
  const r=full('m2');expect(r.status,r.stderr).toBe(0);expect(catalog().map(x=>x.id)).toEqual(['hardware-candidate','stop-report','arm-task']);
 });
 test('case 3: --arm-run on a six-entry catalog changes only arm-task, in place',()=>{
  seedSix();const old=catalog(),before=tree(samples);
  const r=run('m3','--arm-run',join(T,'run'));expect(r.status,r.stderr).toBe(0);
  const c=catalog();expect(c.map(x=>x.id)).toEqual(IDS);
  c.forEach((x,i)=>i===2?expect(x.sha256).toBe(sha(readFileSync(join(samples,'arm-task/manifest.json')))):expect(x).toEqual(old[i]));
  const after=tree(samples);for(const k of Object.keys(before).filter(k=>!k.startsWith('arm-task/')&&k!=='catalog.json'))expect(after[k],k).toBe(before[k]);
 });
 test('case 4: --venue-capture leaves the catalog byte for byte',()=>{
  seedSix();const before=readFileSync(join(samples,'catalog.json'));
  const r=run('m4','--venue-capture',capture);expect(r.status,r.stderr).toBe(0);expect(readFileSync(join(samples,'catalog.json'))).toEqual(before);
 });
});
