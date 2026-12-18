// SVT16: the Node layer on throwaway repositories made in mkdtemp. The real repository is only read.
import {afterAll,beforeAll,describe,expect,test} from 'vitest';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {DESIGNS,LINKS,PIN_FILE,REGISTER,collectTraceInputs,gitFacts} from '../../scripts/safety-trace-inputs';
import {selectRecord} from '../../src/safety-trace/records';
import {CATALOGS} from '../../src/safety-trace/scenario';

const tmp=mkdtempSync(join(tmpdir(),'sv0-git-')),repo=join(tmp,'repo');
const g=(cwd:string,...a:string[])=>execFileSync('git',['-C',cwd,'-c','user.name=t','-c','user.email=t@example.invalid','-c','commit.gpgsign=false',...a]).toString().trim();
const put=(rel:string,text:string)=>{const p=join(repo,rel);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,text);};
let base='',left='',right='';
beforeAll(()=>{
 mkdirSync(repo);g(repo,'init','-q','-b','main');
 for(const p of [REGISTER,...DESIGNS,CATALOGS['stop-v1'].path,CATALOGS['fault-v1'].path,LINKS])put(p,'{}\n');
 put(PIN_FILE,JSON.stringify({sourceCommit:'0'.repeat(40)})+'\n');
 put('docs/implementation/evidence/x/rec/index.json','{"candidateId":"x"}\n');
 put('docs/implementation/evidence/x/rec/records/stop-v1-campaign.json','{}\n');
 put('docs/implementation/evidence/x/rec/records/other.json',JSON.stringify({big:'y'.repeat(200000)}));
 g(repo,'add','-A');g(repo,'commit','-q','-m','base');base=g(repo,'rev-parse','HEAD');
 g(repo,'checkout','-q','-b','left');put('l.txt','l');g(repo,'add','-A');g(repo,'commit','-q','-m','left');left=g(repo,'rev-parse','HEAD');
 g(repo,'checkout','-q','-b','right',base);put('r.txt','r');g(repo,'add','-A');g(repo,'commit','-q','-m','right');right=g(repo,'rev-parse','HEAD');
});
afterAll(()=>rmSync(tmp,{recursive:true,force:true}));

describe('SVT16 Git facts on a throwaway repository',()=>{
 test('SVT16 two branches from one root: exists, ancestorOfPin and ancestry',()=>{
  const f=gitFacts(repo,left,[base,left,right]);
  expect(f.shallow).toBe(false);
  expect(f.commits[base]).toEqual({exists:true,ancestorOfPin:true});
  expect(f.commits[left]).toEqual({exists:true,ancestorOfPin:true});
  expect(f.commits[right]).toEqual({exists:true,ancestorOfPin:false});
  expect(f.ancestry).toEqual([[base,left]]);
 });
 test('SVT16 a commit that is not in the repository has exists false',()=>{
  expect(gitFacts(repo,left,['e'.repeat(40)]).commits['e'.repeat(40)]).toEqual({exists:false,ancestorOfPin:false});
 });
 test('SVT16 a depth-1 clone is shallow',()=>{
  const c=join(tmp,'shallow');execFileSync('git',['clone','-q','--depth','1','--branch','left',`file://${repo}`,c]);
  expect(gitFacts(c,left,[]).shallow).toBe(true);
 });
 test('SVT16 collectTraceInputs reads only the P4 record files, at the revision, not the working tree',()=>{
  g(repo,'checkout','-q','left');
  put('docs/implementation/evidence/x/rec/index.json','{"changed":"in the working tree only"}\n');
  const i=collectTraceInputs(repo);
  expect(Object.keys(i.records.files).sort()).toEqual(['docs/implementation/evidence/x/rec/index.json','docs/implementation/evidence/x/rec/records/stop-v1-campaign.json']);
  expect(new TextDecoder().decode(i.records.files['docs/implementation/evidence/x/rec/index.json'])).toBe('{"candidateId":"x"}\n');
  expect(()=>collectTraceInputs(repo,{requireClean:true})).toThrow('INPUTS_DIRTY:docs/implementation/evidence/x/rec/index.json');
  g(repo,'checkout','-q','--','.');
 });
 test('SVT16 the pin file is read and checked: PIN_UNREADABLE',()=>{
  g(repo,'checkout','-q','-b','badpin',left);put(PIN_FILE,'{"sourceCommit":"main"}\n');g(repo,'add','-A');g(repo,'commit','-q','-m','bad pin');
  expect(()=>collectTraceInputs(repo)).toThrow('PIN_UNREADABLE');
  g(repo,'checkout','-q','left');
 });
 test('SVT16 H14 strict JSON from Git: a duplicate key in the pin is PIN_UNREADABLE, in the register INPUT_UNREADABLE, in the links file SV-17',()=>{
  g(repo,'checkout','-q','-b','dupkeys',left);
  put(PIN_FILE,`{"sourceCommit":"${'0'.repeat(40)}","sourceCommit":"${'1'.repeat(40)}"}\n`);g(repo,'add','-A');g(repo,'commit','-q','-m','dup pin');
  expect(()=>collectTraceInputs(repo)).toThrow('PIN_UNREADABLE');
  put(PIN_FILE,JSON.stringify({sourceCommit:'0'.repeat(40)})+'\n');put(REGISTER,'{"id":"a","id":"a"}\n');g(repo,'add','-A');g(repo,'commit','-q','-m','dup register');
  expect(()=>collectTraceInputs(repo)).toThrow(`INPUT_UNREADABLE:${REGISTER}`);
  put(REGISTER,'{}\n');put(LINKS,'{"links":[],"\\u006cinks":[]}\n');g(repo,'add','-A');g(repo,'commit','-q','-m','dup links');
  const i=collectTraceInputs(repo);expect(i.links).toBeUndefined();expect(new TextDecoder().decode(i.inputBytes.links[0])).toBe('{"links":[],"\\u006cinks":[]}\n');
  g(repo,'checkout','-q','left');
 });
 test('SVT16 renaming record dirs (another listing order) gives the same selection',()=>{
  const real=collectTraceInputs(`${__dirname}/../../../..`),files=real.records.files;
  const ren=(p:string)=>p.replace(/^docs\/implementation\/evidence\/([^/]+)\//,(_,a:string)=>`docs/implementation/evidence/${a.split('').reverse().join('')}/`);
  const renamed:typeof files={};for(const k of Object.keys(files).reverse())renamed[ren(k)]=files[k]!;
  for(const c of ['stop-v1','fault-v1'] as const){
   const a=selectRecord(real.records,c,real.git,real.campaigns[c]),b=selectRecord({files:renamed},c,real.git,real.campaigns[c]);
   expect([b.result,b.relation,b.selected?.candidateId,b.reasons]).toEqual([a.result,a.relation,a.selected?.candidateId,a.reasons]);
   expect(b.selected?.dir).toBe(a.selected&&ren(a.selected.dir+'/x').slice(0,-2));
  }
 });
});
