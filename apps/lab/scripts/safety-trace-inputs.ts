// SV0 Node layer: reads the trace inputs from Git at one revision (plan P3: Git HEAD, not the working tree) and the Git graph facts.
// Reads only the files of plan P4 under docs/implementation/evidence/: every index.json and the standard stop/fault record files.
// Git runs through execFileSync without a shell. A code is thrown when an input cannot be read: PIN_UNREADABLE, INPUTS_DIRTY:<path>, INPUT_UNREADABLE:<path>.
import {execFileSync,spawnSync} from 'node:child_process';
import {EVIDENCE,inventory,placeRecord} from '../src/safety-trace/records';
import {CATALOGS} from '../src/safety-trace/scenario';
import {strictJson} from '../src/safety-trace/strict-json';
import type {Catalog,GitFacts,RecordFiles,TraceInputs} from '../src/safety-trace/types';

export const REGISTER='robotics/catalog/electrical/serve-safety-requirements-v1.json';
export const DESIGNS=['a','b','c'].map(x=>`robotics/catalog/electrical/serve-hw-${x}-v1.json`);
export const LINKS='apps/lab/fixtures/safety-trace/trace-links-v1.json';
export const PIN_FILE='apps/lab/config/source-runtime.lock.json';
const CATS=Object.keys(CATALOGS) as Catalog[];
const RECORD_FILE=/\/(?:index\.json|records\/(?:stop-v1|fault-v1)-campaign\.json|records\/stop-v1-summary\.json)$/;
const git=(root:string,...a:string[])=>execFileSync('git',['-C',root,...a],{maxBuffer:256*1024*1024,stdio:['ignore','pipe','pipe']});
const show=(root:string,rev:string,path:string)=>{try{return new Uint8Array(git(root,'show',`${rev}:${path}`));}catch{throw new Error(`INPUT_UNREADABLE:${path}`);}};
/** Strict JSON (no duplicate key, UTF-8) or a coded error. */
const json=(b:Uint8Array,path:string)=>{const r=strictJson(b);if('value' in r)return r.value;throw new Error(`INPUT_UNREADABLE:${path}`);};

/** merge-base --is-ancestor: 0 ancestor, 1 not, anything else the commit is not in this repository. Pairs only among ancestors of the pin (plan P2). */
export function gitFacts(root:string,pin:string,commits:string[]):GitFacts{
 const anc=(a:string,b:string)=>spawnSync('git',['-C',root,'merge-base','--is-ancestor',a,b],{stdio:'ignore'}).status;
 const shallow=git(root,'rev-parse','--is-shallow-repository').toString().trim()==='true';
 const facts:GitFacts['commits']={};
 for(const c of [...new Set(commits)].sort()){const s=anc(c,pin);facts[c]={exists:s===0||s===1,ancestorOfPin:s===0};}
 const up=Object.keys(facts).filter(c=>facts[c]!.ancestorOfPin),ancestry:[string,string][]=[];
 for(const a of up)for(const b of up)if(a!==b&&anc(a,b)===0)ancestry.push([a,b]);
 return {shallow,pin,commits:facts,ancestry};
}
/** Every placed sourceCommit of every related record, for both catalogs. */
export const placedCommits=(records:RecordFiles)=>CATS.flatMap(c=>inventory(records,c).related.map(d=>placeRecord(records,d,c).sourceCommit).filter((s):s is string=>!!s));
export function readPin(bytes:Uint8Array):string{const r=strictJson(bytes),v='value' in r?r.value:null;
 const p=v&&typeof v==='object'&&!Array.isArray(v)?(v as Record<string,unknown>).sourceCommit:undefined;
 if(typeof p!=='string'||!/^[0-9a-f]{40}$/.test(p))throw new Error('PIN_UNREADABLE');return p;}

export function collectTraceInputs(root:string,opts:{rev?:string;requireClean?:boolean}={}):TraceInputs{
 const rev=opts.rev??'HEAD',inputs=[REGISTER,...DESIGNS,...CATS.map(c=>CATALOGS[c].path),LINKS,PIN_FILE,EVIDENCE];
 if(opts.requireClean){const dirty=git(root,'status','--porcelain','--untracked-files=all','--',...inputs).toString().split('\n').filter(Boolean);
  if(dirty.length)throw new Error(`INPUTS_DIRTY:${dirty[0]!.slice(3)}`);}
 let pinBytes:Uint8Array;try{pinBytes=show(root,rev,PIN_FILE);}catch{throw new Error('PIN_UNREADABLE');}
 const pin=readPin(pinBytes);
 const reg=show(root,rev,REGISTER),designs=DESIGNS.map(p=>show(root,rev,p)),camps=CATS.map(c=>show(root,rev,CATALOGS[c].path)),links=show(root,rev,LINKS);
 const files:RecordFiles['files']={};
 for(const p of git(root,'ls-tree','-r','--name-only',rev,'--',EVIDENCE).toString().split('\n'))if(RECORD_FILE.test(p))files[p]=show(root,rev,p);
 const records={files};
 const lr=strictJson(links),linksValue='value' in lr?lr.value:undefined;// an unreadable links file (also a duplicate key) is SV-17, not a build error
 return {register:json(reg,REGISTER),designs:designs.map((b,i)=>json(b,DESIGNS[i]!)),campaigns:Object.fromEntries(CATS.map((c,i)=>[c,json(camps[i]!,CATALOGS[c].path)])) as Record<Catalog,unknown>,
  links:linksValue,records,git:gitFacts(root,pin,placedCommits(records)),inputBytes:{register:[reg],designs,campaigns:camps,links:[links]}};
}
