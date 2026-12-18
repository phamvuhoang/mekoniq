// SV-20, SV-24: the automatic check of the two public files. Only the key tree of spec §5.6.1 (and SV-08 for the manifest);
// no private pattern in any string; roles only; issue codes only; claims only where SV-23 allows them. It cannot detect a plain name (SV-28).
import {ROLES} from './types';
import {claimHit,privateHit} from './text';

type Tree=true|{[k:string]:Tree}|[Tree];
const L=true as const,SCEN={catalog:L,caseId:L,definitionDigest:L};
/** `*` is any key of a catalog or case map; `[x]` an array of x. */
export const PUBLIC_KEYS:{trace:Tree;manifest:Tree}={
 trace:{schemaVersion:L,documentType:L,
  requirements:[{id:L,function:L,stopCategory:L,gap:L,documents:[{id:L,kind:L,revision:L}],designLinks:[{design:L,stopFunction:L}],
   links:[{scenario:{...SCEN,currentDigest:L},declarant:L,declaredOn:L,basis:L,declared:L,review:L,reviewCode:L,runnable:L,runnableCode:L,evidence:L,evidenceCodes:[L]}]}],
  scenarios:[{...SCEN,scope:L,reason:L,requirementIds:[L],outOfScope:{declarant:L,declaredOn:L,reason:L,definitionDigest:L}}],
  designLinks:[{design:L,stopFunction:L,requirementId:L,resolves:L}],
  references:[{code:L,signal:L,requirementIds:[L],designs:[L],design:L,requirementId:L,devices:[L],note:L}],
  records:{'*':{result:L,reasons:[L],selected:L,relation:L,accepted:L,candidateId:L,sourceCommit:L,sourceFrom:L,files:[{path:L,sha256:L}],agreeing:[L],
   considered:[{dir:L,candidateId:L,sourceCommit:L,sourceFrom:L,status:L,note:L}],unrelatedUnreadableIndexes:[L],indexEntriesNotInGit:L,limits:[L]}},
  caseEvidence:{'*':{'*':{status:L,verdict:L,invariants:[{id:L,result:L}],limits:[L],issueCodes:[L]}}},
  unboundDeclarations:[{kind:L,path:L,code:L}],problems:[{code:L,path:L}],
  counts:{requirements:L,requirementsWithScenario:L,scenarios:L,scenariosLinked:L,scenariosOutOfScope:L,scenariosReviewNeeded:L,scenariosUnclassified:L,
   links:L,linksReviewNeeded:L,linksEvidenceCurrent:L,linksEvidenceStale:L,linksEvidenceNone:L,linksEvidenceInvalid:L,linksState:L},
  inputs:{register:L,designs:L,campaigns:L,links:L,pin:L},limits:[L]},
 manifest:{schemaVersion:L,documentType:L,accepted:L,calibration:L,files:[{path:L,sha256:L}],builtFrom:{sourceCommitByPath:L,labCommitByPath:L}},
};
const ISSUE=/^[A-Z][A-Z0-9_]*$/;
const esc=(k:string)=>k.replace(/~/g,'~0').replace(/\//g,'~1');

/** The list of errors; empty means the two files pass. */
export function checkPublicTrace(trace:unknown,manifest:unknown):string[]{
 const errors:string[]=[];
 const claimed=new Set(((trace as {problems?:{code:string;path:string}[]})?.problems??[]).filter(p=>p.code==='TRACE_SOURCE_TEXT_CLAIM').map(p=>p.path));
 const walk=(v:unknown,t:Tree,path:string,file:'trace'|'manifest')=>{
  const at=(p:string)=>file==='manifest'?`manifest:${p}`:p;
  if(Array.isArray(v)){if(!Array.isArray(t))return void errors.push(`PUBLIC_KEY_NOT_ALLOWED:${at(path)}`);v.forEach((x,i)=>walk(x,t[0],`${path}/${i}`,file));return;}
  if(v&&typeof v==='object'){
   if(t===true||Array.isArray(t))return void errors.push(`PUBLIC_KEY_NOT_ALLOWED:${at(path)}`);
   for(const [k,x] of Object.entries(v)){const sub=Object.hasOwn(t,k)?t[k]!:t['*'];const p=`${path}/${esc(k)}`;
    if(sub===undefined)errors.push(`PUBLIC_KEY_NOT_ALLOWED:${at(p)}`);else walk(x,sub,p,file);}
   return;
  }
  if(typeof v!=='string')return;
  const key=path.split('/').at(-1)!,parent=path.split('/').at(-2);
  if(privateHit(v))errors.push(`PUBLIC_TEXT_PRIVATE:${at(path)}`);
  if(key==='declarant'&&!(ROLES as readonly string[]).includes(v))errors.push(`PUBLIC_ROLE:${at(path)}`);
  if(parent==='issueCodes'&&!ISSUE.test(v))errors.push(`PUBLIC_ISSUE_CODE:${at(path)}`);
  if(claimHit(v)&&!(file==='trace'&&claimed.has(path)))errors.push(`PUBLIC_TEXT_CLAIM:${at(path)}`);
 };
 walk(trace,PUBLIC_KEYS.trace,'','trace');walk(manifest,PUBLIC_KEYS.manifest,'','manifest');
 return errors;
}
