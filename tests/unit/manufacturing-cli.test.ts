import {describe,expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,relative} from 'node:path';

const FX='robotics/manufacturing/fixtures',REF=`${FX}/serve-hw-b-ref-package`;
const run=(script:string,...args:string[])=>spawnSync(process.execPath,[script,...args],{encoding:'utf8',maxBuffer:64<<20});
const mfg=(...a:string[])=>run('scripts/lab-manufacturing.mjs',...a);
const walk=(d:string):string[]=>readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(d,e.name)):[join(d,e.name)]);
const tree=(d:string)=>new Map(walk(d).map(f=>[relative(d,f),readFileSync(f).toString('base64')]));
const refArgs=(cand:string)=>['--candidate',cand,'--cad',`${FX}/serve-cad-ref-v1.json`,'--mbom',`${FX}/serve-mbom-hw-b-ref-v1.json`,'--policy',`${FX}/quote-policy-ref-v1.json`,
 '--options',`${FX}/serve-options-ref-v1.json`,'--date','2026-12-03'];
const candidate=()=>{const t=mkdtempSync(join(tmpdir(),'r7-cli-')),cand=join(t,'cand');
 const r=run('scripts/lab-hardware.mjs','package','--design','robotics/catalog/electrical/serve-hw-b-v1.json','--out',cand);expect(r.status,r.stderr).toBe(0);return {t,cand};};

describe('lab-manufacturing CLI',()=>{
 test('committed reference package matches a fresh build',()=>{
  const {t,cand}=candidate();
  expect(tree(cand)).toEqual(tree(`${REF}/inputs/candidate`));
  const r=mfg('build',...refArgs(cand),'--out',join(t,'pkg'));expect(r.status,r.stderr).toBe(0);
  expect(r.stdout).toContain('manufacturable=false');
  expect(tree(join(t,'pkg'))).toEqual(tree(REF));
 },120_000);
 test('verify accepts the committed package',()=>{const r=mfg('verify','--package',REF);expect(r.status,r.stderr).toBe(0);},60_000);
 test('build refuses a non-empty out dir without --update',()=>{
  const out=mkdtempSync(join(tmpdir(),'r7-out-'));writeFileSync(join(out,'x'),'x');
  expect(mfg('build',...refArgs(`${REF}/inputs/candidate`),'--out',out).status).toBe(2);
 },60_000);
 test('quote with tray-2',()=>{
  const r=mfg('quote',...refArgs(`${REF}/inputs/candidate`),'--option','tray-2');
  expect(r.status,r.stderr).toBe(0);expect(r.stdout).toContain('cad/tray');expect(r.stdout).toContain('incomplete');
 },60_000);
 test('--files reads fabrication files only inside the directory',()=>{
  const d=mkdtempSync(join(tmpdir(),'r7-files-'));mkdirSync(join(d,'cad'));
  const r=mfg('check',...refArgs(`${REF}/inputs/candidate`),'--files',d);expect(r.status,r.stderr).toBe(1);expect(r.stdout).toContain('FABRICATION_FILE_MISSING');
 },60_000);
 test('bad usage',()=>{expect(mfg('nope').status).toBe(2);expect(mfg('build','--date','2026-12-03').status).toBe(2);});
});

test('an unreadable input is a refusal, not a blocker exit',()=>{
 const r=mfg('check',...refArgs('/nonexistent-r7-candidate'));expect(r.status).toBe(2);expect(r.stderr).toContain('REFUSED');
},60_000);
