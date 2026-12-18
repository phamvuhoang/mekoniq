// SV-25 inventory, SV-26 placement (B1: both identities), SV-18 integrity, SV-16 deterministic selection, SV-27 agreement.
// The order of checks and the codes are spec §5.5; the reference is trace_table_v3b.py of the build evidence.
import {hashJson,sha256Hex} from '../twin/hash';
import {CATALOGS} from './scenario';
import {strictJson} from './strict-json';
import type {Catalog,ConsideredRecord,GitFacts,RecordFiles,SelectionResult,SourceFrom} from './types';

export const EVIDENCE='docs/implementation/evidence/';
const HEX40=/^[0-9a-f]{40}$/,SHA64=/^[0-9a-f]{64}$/,CODE=/^[A-Z][A-Z0-9_]*$/;
const LEGACY_MARKERS=['candidateId','release','identityStable'];
type Obj=Record<string,unknown>;
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v);
const own=(o:Obj,k:string)=>Object.hasOwn(o,k)?o[k]:undefined;
/** The value, or UNPARSEABLE for bytes that are not strict UTF-8 JSON: a duplicate key is unparseable too (strict-json.ts). */
const parse=(b:Uint8Array):{v:unknown}|'UNPARSEABLE'=>{const r=strictJson(b);return 'value' in r?{v:r.value}:'UNPARSEABLE';};
const finite=(v:unknown):boolean=>typeof v==='number'?Number.isFinite(v):Array.isArray(v)?v.every(finite):isObj(v)?Object.values(v).every(finite):true;
const hex40=(v:unknown):v is string=>typeof v==='string'&&HEX40.test(v);
const sorted=<T,>(a:T[],k:(x:T)=>string)=>[...a].sort((x,y)=>k(x)<k(y)?-1:k(x)>k(y)?1:0);

export interface CaseCheck {status:string;reportDigest:string|null;issueCodes:string[];verdict:string|null;invariants:{id:string;result:string}[];limits:string[]}
export interface RecordCheck {dir:string;status:string;sourceCommit:string|null;sourceFrom:SourceFrom;candidateId:string|null;
 campaignHash?:string;campaignEqualsCurrent?:'same'|'changed';files?:{path:string;sha256:string}[];cases:Record<string,CaseCheck>}
export interface RecordSelection {result:SelectionResult;reasons:string[];selected?:RecordCheck;relation?:'at_pin'|'ancestor_of_pin';agreeing:string[];
 considered:ConsideredRecord[];unrelatedUnreadableIndexes:string[]}

const names=(catalog:Catalog)=>[`/records/${catalog}-campaign.json`,...(CATALOGS[catalog].summary?[`/records/${catalog}-summary.json`]:[])];
/** SV-25: a dir is related through a standard file of the catalog, or through a readable index that names the catalog. */
export function inventory(records:RecordFiles,catalog:Catalog):{related:string[];unrelatedUnreadableIndexes:string[]}{
 const paths=Object.keys(records.files).filter(p=>p.startsWith(EVIDENCE));
 const fileDirs=new Set(paths.filter(p=>names(catalog).some(n=>p.endsWith(n))).map(p=>p.slice(0,p.lastIndexOf('/records/'))));
 const related=new Set(fileDirs),unrelated:string[]=[];
 for(const d of paths.filter(p=>p.endsWith('/index.json')).map(p=>p.slice(0,-'/index.json'.length)).filter(d=>!fileDirs.has(d)).sort()){
  const r=parse(records.files[`${d}/index.json`]!);
  const c=r!=='UNPARSEABLE'&&isObj(r.v)?(own(r.v,'campaigns')===undefined?{}:own(r.v,'campaigns')):null;
  if(!isObj(c)){unrelated.push(d);continue;}
  if(Object.hasOwn(c,catalog)||Object.hasOwn(c,`${catalog}-summary`))related.add(d);
 }
 return {related:[...related].sort(),unrelatedUnreadableIndexes:unrelated};
}
/** SV-26: sourceCommit only places a record relative to the pin, never validates it. Both identities are read; two valid, different SHAs place nothing ('conflict'). */
export function placeRecord(records:RecordFiles,dir:string,catalog:Catalog):{sourceCommit:string|null;sourceFrom:SourceFrom}{
 const read=(p:string)=>{const b=records.files[p];if(!b)return undefined;const r=parse(b);return r!=='UNPARSEABLE'&&isObj(r.v)?r.v:undefined;};
 const i=read(`${dir}/index.json`),c=read(`${dir}/records/${catalog}-campaign.json`);
 const a=i&&hex40(i.sourceCommit)?i.sourceCommit:null,b=c&&hex40(c.sourceCommit)?c.sourceCommit:null;
 if(a&&b&&a!==b)return {sourceCommit:null,sourceFrom:'conflict'};
 return a?{sourceCommit:a,sourceFrom:'index'}:b?{sourceCommit:b,sourceFrom:'campaign-file'}:{sourceCommit:null,sourceFrom:null};
}
/** SV-18 step 11: the issue belongs to the case whose id equals its first or last ':'-token (both ends the same id: that case, once);
 * the code is the first other token when it is a code. Two different ids at the two ends, or none: null, the issue belongs to no single case. */
export function normalizeIssue(issue:string,caseIds:Set<string>):{caseId:string;code:string}|null{
 const t=issue.split(':'),ends=[...new Set([t[0]!,t[t.length-1]!].filter(x=>caseIds.has(x)))];if(ends.length!==1)return null;const hit=ends[0]!;
 const rest=t.filter(x=>x!==hit);return {caseId:hit,code:rest.length&&CODE.test(rest[0]!)?rest[0]!:'ISSUE_TEXT_WITHHELD'};
}
const REPORT_FIELDS:Record<string,'string'|'boolean'|'array'>={documentType:'string',accepted:'boolean',digest:'string',function:'string',entryId:'string',verdict:'string',invariants:'array',limits:'array'};
const typed=(v:unknown,t:'string'|'boolean'|'array')=>t==='array'?Array.isArray(v):typeof v===t;

function verify(records:RecordFiles,d:string,catalog:Catalog,current:unknown):RecordCheck{
 const raw=records.files[`${d}/index.json`],parsed=raw===undefined?'MISSING':parse(raw);
 const f:RecordCheck={dir:d,status:'valid',...placeRecord(records,d,catalog),candidateId:null,cases:{}};
 const bad=(code:string):RecordCheck=>({...f,status:`RECORD_INVALID:${code}`});
 if(parsed==='MISSING')return bad('INDEX_MISSING');
 if(parsed==='UNPARSEABLE')return bad('INDEX_UNREADABLE');
 const idx=parsed.v;if(!isObj(idx))return bad('INDEX_SHAPE');
 if(!hex40(idx.sourceCommit))return bad('INDEX_IDENTITY');
 if(LEGACY_MARKERS.every(k=>!Object.hasOwn(idx,k)))return {...f,status:'RECORD_FORMAT_UNSUPPORTED'};
 if(!Object.hasOwn(idx,'candidateId'))return bad('CANDIDATE_ID_MISSING');
 if(typeof idx.candidateId!=='string'||!idx.candidateId.trim())return bad('CANDIDATE_ID_INVALID');
 f.candidateId=idx.candidateId;
 if(own(idx,'accepted')!==false)return bad('ACCEPTED_NOT_FALSE:index');
 const camps=own(idx,'campaigns');if(!isObj(camps))return bad('INDEX_SHAPE:campaigns');
 const blobs:Record<string,Obj>={};f.files=[];
 for(const [name,key] of [['campaign',catalog],...(CATALOGS[catalog].summary?[['summary',`${catalog}-summary`]]:[])] as [string,string][]){
  const e=own(camps,key);if(e===undefined||e===null)return bad(`INDEX_ENTRY_MISSING:${name}`);
  const std=`records/${catalog}-${name}.json`;// only the standard name: inventory (a) then always finds the file
  if(!isObj(e)||e.file!==std||typeof e.sha256!=='string'||!SHA64.test(e.sha256))return bad(`INDEX_ENTRY_SHAPE:${name}`);
  const b=records.files[`${d}/${std}`];if(!b)return bad(`FILE_MISSING:${name}`);
  if(sha256Hex(b)!==e.sha256)return bad(`HASH_MISMATCH:${name}`);
  const v=parse(b);if(v==='UNPARSEABLE')return bad(`${name.toUpperCase()}_UNPARSEABLE`);
  if(!isObj(v.v))return bad(`${name.toUpperCase()}_SHAPE`);
  blobs[name]=v.v;f.files.push({path:`${d}/${std}`,sha256:e.sha256});
 }
 const cr=blobs.campaign!;
 if(own(cr,'sourceCommit')!==idx.sourceCommit)return bad('CAMPAIGN_SOURCE_MISMATCH');
 if(own(cr,'accepted')!==false)return bad('ACCEPTED_NOT_FALSE:campaign');
 if(own(cr,'execution')!=='actual_mujoco')return bad('EXECUTION_NOT_ACTUAL');
 const camp=own(cr,'campaign');if(!isObj(camp))return bad('CAMPAIGN_SHAPE:campaign');
 if(own(camp,'id')!==catalog)return bad('CAMPAIGN_IDENTITY');
 const cases=own(camp,'cases');
 if(!Array.isArray(cases)||!cases.every(c=>isObj(c)&&typeof c.id==='string'))return bad('CAMPAIGN_SHAPE:cases');
 const byId=new Map((cases as Obj[]).map(c=>[c.id as string,c]));if(byId.size!==cases.length)return bad('CAMPAIGN_SHAPE:duplicate-case');
 const entry=(c:Obj)=>own(c,'entry') as Obj;
 if(CATALOGS[catalog].summary&&!(cases as Obj[]).every(c=>isObj(own(c,'entry'))&&typeof entry(c).function==='string'&&typeof entry(c).id==='string'))return bad('CAMPAIGN_SHAPE:entry');
 if(!finite(camp))return bad('CAMPAIGN_SHAPE:number');
 f.campaignHash=hashJson(camp);f.campaignEqualsCurrent=f.campaignHash===hashJson(current)?'same':'changed';
 const s=blobs.summary;if(!s)return f;
 if(own(s,'accepted')!==false)return bad('ACCEPTED_NOT_FALSE:summary');
 const reps=own(s,'reports'),issues=own(s,'issues'),missing=own(s,'missingArtifacts'),completed=own(s,'completedCases');
 if(!Array.isArray(reps)||!reps.every(r=>isObj(r)&&typeof r.caseId==='string'&&isObj(r.report)))return bad('SUMMARY_SHAPE:reports');
 if(!Array.isArray(issues)||!issues.every(i=>typeof i==='string'))return bad('SUMMARY_SHAPE:issues');
 if(!Array.isArray(missing))return bad('SUMMARY_SHAPE:missingArtifacts');
 if(!Number.isInteger(completed))return bad('SUMMARY_SHAPE:completedCases');
 const ids=(reps as Obj[]).map(r=>r.caseId as string);
 if(new Set(ids).size!==ids.length)return bad('DUPLICATE_CASE');
 if(completed!==reps.length)return bad('SUMMARY_COUNT');
 if(missing.length)return bad('MISSING_ARTIFACTS');
 const named=new Map<string,string[]>(),known=new Set(byId.keys());
 for(const i of issues as string[]){const n=normalizeIssue(i,known);if(!n)return bad('SUMMARY_ISSUES');named.set(n.caseId,[...named.get(n.caseId)??[],n.code]);}
 if([...named.keys()].some(c=>!ids.includes(c)))return bad('ISSUE_CASE_WITHOUT_REPORT');
 for(const r of reps as {caseId:string;report:Obj}[]){
  const rep=r.report,c=byId.get(r.caseId);let st:string;
  const shapeOk=()=>Object.entries(REPORT_FIELDS).every(([k,t])=>typed(own(rep,k),t))&&(rep.invariants as unknown[]).every(x=>isObj(x)&&typeof x.id==='string'&&typeof x.result==='string')&&(rep.limits as unknown[]).every(x=>typeof x==='string')&&finite(rep);
  if(!c)st='REPORT_INVALID:CASE_UNKNOWN';
  else if(!shapeOk())st='REPORT_INVALID:SHAPE';
  else if(named.has(r.caseId))st='REPORT_INVALID:RECORD_ISSUE';
  else if(rep.documentType!=='stop-report'||rep.accepted!==false||rep.function!==entry(c).function||rep.entryId!==entry(c).id)st='REPORT_INVALID:IDENTITY';
  else{const {digest,...rest}=rep;st=hashJson(rest)!==digest?'REPORT_INVALID:DIGEST':'ok';}
  const shaped=st!=='REPORT_INVALID:SHAPE'&&st!=='REPORT_INVALID:CASE_UNKNOWN';
  f.cases[r.caseId]={status:st,reportDigest:shaped?rep.digest as string:null,issueCodes:[...named.get(r.caseId)??[]].sort(),verdict:shaped?rep.verdict as string:null,
   invariants:shaped?(rep.invariants as Obj[]).map(x=>({id:x.id as string,result:x.result as string})):[],limits:shaped?[...rep.limits as string[]]:[]};
 }
 return f;
}
/** Integrity of one related record; a variant that slips past every listed check still yields a code, never an exception. */
export function verifyRecord(records:RecordFiles,dir:string,catalog:Catalog,current:unknown):RecordCheck{
 try{return verify(records,dir,catalog,current);}catch{return {dir,status:'RECORD_INVALID:UNCHECKED_SHAPE',sourceCommit:null,sourceFrom:null,candidateId:null,cases:{}};}
}
const agreeKey=(r:RecordCheck)=>JSON.stringify([r.campaignHash,sorted(Object.entries(r.cases),([k])=>k).map(([k,v])=>[k,v.reportDigest,v.status,v.issueCodes])]);
function pick(group:RecordCheck[],relation:'at_pin'|'ancestor_of_pin',out:Omit<RecordSelection,'result'|'reasons'|'agreeing'>):RecordSelection{
 const g=sorted(group,r=>r.dir),bad=g.filter(r=>r.status!=='valid');
 if(bad.length)return {...out,result:bad.every(r=>r.status==='RECORD_FORMAT_UNSUPPORTED')?'RECORD_FORMAT_UNSUPPORTED':'RECORD_INVALID',reasons:bad.map(r=>r.status),agreeing:[]};
 if(new Set(g.map(agreeKey)).size>1)return {...out,result:'RECORD_AMBIGUOUS',reasons:['RECORDS_DISAGREE'],agreeing:[]};
 return {...out,result:'selected',reasons:[],selected:g[0]!,relation,agreeing:g.map(r=>r.dir)};
}
/** SV-16: shallow first; then no fallback past an unplaced record, the pin group, or the one newest ancestor commit. */
export function selectRecord(records:RecordFiles,catalog:Catalog,git:GitFacts,current:unknown):RecordSelection{
 if(git.shallow)return {result:'HISTORY_UNAVAILABLE',reasons:['SHALLOW_REPOSITORY'],agreeing:[],considered:[],unrelatedUnreadableIndexes:[]};
 const {related,unrelatedUnreadableIndexes}=inventory(records,catalog),recs=related.map(d=>verifyRecord(records,d,catalog,current));
 const considered:ConsideredRecord[]=recs.map(r=>({dir:r.dir,candidateId:r.candidateId,sourceCommit:r.sourceCommit,sourceFrom:r.sourceFrom,status:r.status}));
 const out={considered,unrelatedUnreadableIndexes};
 const unplaced=recs.filter(r=>!r.sourceCommit);
 if(unplaced.length)return {...out,result:'RECORD_INVALID',reasons:unplaced.map(r=>(r.sourceFrom==='conflict'?'SOURCE_CONFLICT:':'SOURCE_UNKNOWN:')+r.status),agreeing:[]};
 const atPin=recs.filter(r=>r.sourceCommit===git.pin);
 if(atPin.length)return pick(atPin,'at_pin',out);
 const anc:RecordCheck[]=[];
 for(const r of recs){
  const fact=git.commits[r.sourceCommit!];
  if(!fact?.exists)return {...out,result:'HISTORY_UNAVAILABLE',reasons:[`COMMIT_NOT_IN_REPO:${r.sourceCommit}`],agreeing:[]};
  if(fact.ancestorOfPin)anc.push(r);else considered.find(c=>c.dir===r.dir)!.note='NOT_ANCESTOR';
 }
 if(!anc.length)return {...out,result:'NO_RECORD',reasons:[],agreeing:[]};
 const commits=new Set(anc.map(r=>r.sourceCommit!));
 const tops=[...commits].filter(s=>!git.ancestry.some(([a,b])=>a===s&&b!==s&&commits.has(b))).sort();
 if(tops.length>1)return {...out,result:'RECORD_AMBIGUOUS',reasons:['INCOMPARABLE_ANCESTORS'],agreeing:[]};
 return pick(anc.filter(r=>r.sourceCommit===tops[0]),'ancestor_of_pin',out);
}
