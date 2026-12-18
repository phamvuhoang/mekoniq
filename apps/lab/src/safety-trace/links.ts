// SV-07, SV-05: the links file is checked as a whole; one error refuses the whole file (links:null) and every error is reported with its JSON pointer.
import {ROLES,type TraceLinksV1,type TraceProblem} from './types';
import {claimHit,privateHit} from './text';

const isObj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const esc=(k:string)=>k.replace(/~/g,'~0').replace(/\//g,'~1');
const HEX64=/^[0-9a-f]{64}$/,DAY=/^(\d{4})-(\d{2})-(\d{2})$/,CONTROL=/[\u0000-\u001f\u007f]/;
const realDay=(s:string)=>{const m=DAY.exec(s);if(!m)return false;const [y,mo,d]=[+m[1]!,+m[2]!,+m[3]!],t=new Date(Date.UTC(y,mo-1,d));return t.getUTCFullYear()===y&&t.getUTCMonth()===mo-1&&t.getUTCDate()===d;};
/** 1–500 characters (code points), no control character (U+0000–U+001F, U+007F). */
const text=(v:unknown)=>typeof v==='string'&&v.length>0&&[...v].length<=500&&!CONTROL.test(v);
type Check=(v:unknown,ptr:string,bad:(p:string)=>void)=>void;
const exact=(fields:Record<string,Check>):Check=>(v,ptr,bad)=>{
 if(!isObj(v))return bad(ptr);
 for(const k of Object.keys(v))if(!Object.hasOwn(fields,k))bad(`${ptr}/${esc(k)}`);
 for(const [k,c] of Object.entries(fields)){const p=`${ptr}/${esc(k)}`;if(!Object.hasOwn(v,k))bad(p);else c(v[k],p,bad);}
};
const is=(ok:(v:unknown)=>boolean):Check=>(v,ptr,bad)=>{if(!ok(v))bad(ptr);};
const list=(item:Check):Check=>(v,ptr,bad)=>{if(!Array.isArray(v))return bad(ptr);v.forEach((x,i)=>item(x,`${ptr}/${i}`,bad));};
const posInt=(v:unknown)=>Number.isInteger(v)&&(v as number)>=1;
const scenario=exact({catalog:is(text),caseId:is(text),definitionDigest:is(v=>typeof v==='string'&&HEX64.test(v))});
const decl={scenario,declarant:is(v=>(ROLES as readonly unknown[]).includes(v)),declaredOn:is(v=>typeof v==='string'&&realDay(v))};
const FILE=exact({schemaVersion:is(v=>v===1),documentType:is(v=>v==='safety-trace-links'),id:is(text),revision:is(posInt),
 register:exact({id:is(text),revision:is(posInt),digest:is(v=>typeof v==='string'&&HEX64.test(v))}),
 links:list(exact({requirementId:is(text),...decl,basis:is(text)})),outOfScope:list(exact({...decl,reason:is(text)}))});
const byPath=(a:TraceProblem,b:TraceProblem)=>a.path<b.path?-1:a.path>b.path?1:a.code<b.code?-1:a.code>b.code?1:0;

export function checkTraceLinks(raw:unknown):{links:TraceLinksV1|null;problems:TraceProblem[]}{
 const problems:TraceProblem[]=[],add=(code:string)=>(path:string)=>{problems.push({code,path});};
 FILE(raw,'',add('TRACE_FILE_INVALID'));
 if(problems.length)return {links:null,problems:problems.sort(byPath)};
 const f=raw as TraceLinksV1;
 const free:[string,string][]=[...f.links.map((l,i)=>[`/links/${i}/basis`,l.basis] as [string,string]),...f.outOfScope.map((o,i)=>[`/outOfScope/${i}/reason`,o.reason] as [string,string])];
 for(const [p,t] of free){if(claimHit(t))add('TRACE_TEXT_CLAIM')(p);if(privateHit(t))add('TRACE_TEXT_PRIVATE')(p);}
 const scen=(s:{catalog:string;caseId:string})=>JSON.stringify([s.catalog,s.caseId]);
 const seenLink=new Set<string>(),digest=new Map<string,string>(),seenScope=new Set<string>();
 f.links.forEach((l,i)=>{
  const k=JSON.stringify([l.requirementId,l.scenario.catalog,l.scenario.caseId]);if(seenLink.has(k))add('TRACE_LINK_DUPLICATE')(`/links/${i}`);seenLink.add(k);
  const s=scen(l.scenario),d=digest.get(s);if(d!==undefined&&d!==l.scenario.definitionDigest)add('TRACE_DIGEST_CONFLICT')(`/links/${i}`);if(d===undefined)digest.set(s,l.scenario.definitionDigest);
 });
 f.outOfScope.forEach((o,i)=>{const s=scen(o.scenario);if(seenScope.has(s))add('TRACE_SCOPE_DUPLICATE')(`/outOfScope/${i}`);seenScope.add(s);if(digest.has(s))add('TRACE_SCOPE_CONFLICT')(`/outOfScope/${i}`);});
 return problems.length?{links:null,problems:problems.sort(byPath)}:{links:f,problems:[]};
}
