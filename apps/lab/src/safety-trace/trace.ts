// §5.6: the pure two-way table. No network, file or clock: the same inputs give the same bytes (canonicalBytes).
import {canonicalJson,hashJson,sha256Hex} from '../twin/hash';
import {checkTraceLinks} from './links';
import {selectRecord,type RecordSelection} from './records';
import {CATALOGS,caseDefinitionDigest,runnerOf} from './scenario';
import {SV10_KEYS,claimHit,privateHit} from './text';
import type {Catalog,CaseEvidence,SafetyTraceV1,TraceInputs,TraceProblem,TraceRecords,TraceReference,TraceRequirement,TraceScenario} from './types';

type Obj=Record<string,any>;
const CATS=Object.keys(CATALOGS) as Catalog[];
const EVIDENCE_LIMITS=['safetyTrace.evidence.limit.hash','safetyTrace.evidence.limit.swap'];
const ptr=(...p:(string|number)[])=>p.map(x=>'/'+String(x).replace(/~/g,'~0').replace(/\//g,'~1')).join('');
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
const sameRef=(a:Obj|undefined,b:Obj)=>!!a&&a.id===b.id&&a.revision===b.revision&&a.digest===b.digest;
/** One sha256 for a group of files: hashJson of the per-file sha256 list, in input order. */
const groupSha=(files:Uint8Array[])=>files.length===1?sha256Hex(files[0]!):hashJson(files.map(f=>sha256Hex(f)));

export function traceTable(inputs:TraceInputs):SafetyTraceV1{
 const reg=inputs.register as Obj,regRef={id:reg.id,revision:reg.revision,digest:reg.digest};
 const reqIds=new Set<string>((reg.requirements as Obj[]).map(r=>r.id));
 const problems:TraceProblem[]=[];
 // inherited text (register function, report limits): a private hit is replaced by its code, a claim stays visible (SV-23 (c), SV-24)
 const inherited=(text:string,path:string)=>{
  if(privateHit(text)){problems.push({code:'TRACE_SOURCE_TEXT_PRIVATE',path});return `TRACE_SOURCE_TEXT_PRIVATE:${path}`;}
  if(claimHit(text))problems.push({code:'TRACE_SOURCE_TEXT_CLAIM',path});
  return text;
 };
 // scenarios and their current digests (SV-19)
 const camps=inputs.campaigns as Record<Catalog,Obj>,current=new Map<string,string>();
 for(const c of CATS)for(const k of camps[c].cases as Obj[])current.set(JSON.stringify([c,k.id]),caseDefinitionDigest(camps[c] as never,k.id));
 const key=(s:{catalog:string;caseId:string})=>JSON.stringify([s.catalog,s.caseId]);
 // design links (SV-01: a design bound to another register is a problem and shows no stop-function link)
 const designs=[...inputs.designs as Obj[]].sort((a,b)=>cmp(a.id,b.id)),designLinks:SafetyTraceV1['designLinks']=[];
 for(const d of designs){
  if(!sameRef(d.safetyRequirementsRef,regRef)){problems.push({code:'TRACE_DESIGN_REGISTER_MISMATCH',path:d.id});continue;}
  for(const f of d.stopFunctions??[])if(f.requirementId!=null)designLinks.push({design:d.id,stopFunction:f.id,requirementId:f.requirementId,resolves:reqIds.has(f.requirementId)?'resolved':'TRACE_REQUIREMENT_UNKNOWN'});
 }
 // records (SV-16) and per-case evidence
 const sel={} as Record<Catalog,RecordSelection>,records={} as Record<Catalog,TraceRecords>,caseEvidence={} as Record<Catalog,Record<string,CaseEvidence>>;
 for(const c of CATS){
  const s=sel[c]=selectRecord(inputs.records,c,inputs.git,camps[c]),r=s.selected;
  records[c]={result:s.result,reasons:s.reasons,agreeing:s.agreeing,considered:s.considered,unrelatedUnreadableIndexes:s.unrelatedUnreadableIndexes,limits:EVIDENCE_LIMITS,
   ...(r?{selected:r.dir,relation:s.relation,accepted:false as const,candidateId:r.candidateId!,sourceCommit:r.sourceCommit!,sourceFrom:r.sourceFrom as 'index'|'campaign-file',files:r.files}:{})};
  caseEvidence[c]={};
  for(const [id,k] of Object.entries(r?.cases??{}).sort(([a],[b])=>cmp(a,b)))caseEvidence[c][id]={status:k.status,...(k.verdict!==null?{verdict:k.verdict}:{}),invariants:k.invariants,
   limits:k.limits.map((l,i)=>inherited(l,ptr('caseEvidence',c,id,'limits',i))),issueCodes:k.issueCodes};
 }
 const evidence=(catalog:Catalog,caseId:string):{evidence:'current'|'stale'|'none'|'invalid';evidenceCodes:string[]}=>{
  const s=sel[catalog];
  if(s.result==='RECORD_INVALID')return {evidence:'invalid',evidenceCodes:s.reasons.map(x=>x.startsWith('RECORD_INVALID')?x:`RECORD_INVALID:${x}`)};
  if(s.result!=='selected')return {evidence:'none',evidenceCodes:[s.result]};
  const k=s.selected!.cases[caseId];
  if(!k)return {evidence:'none',evidenceCodes:['NO_CASE_RESULT_IN_GIT']};
  if(k.status!=='ok')return {evidence:'invalid',evidenceCodes:[k.status]};
  const codes=[...(s.relation==='at_pin'?[]:['SOURCE_NOT_PIN']),...(s.selected!.campaignEqualsCurrent==='same'?[]:['CAMPAIGN_CHANGED'])];
  return {evidence:codes.length?'stale':'current',evidenceCodes:codes};
 };
 // the links file (SV-07, SV-05, SV-17) and its register (SV-01)
 const checked=checkTraceLinks(inputs.links),file=checked.links;problems.push(...checked.problems);
 const unreadable=!file,unbound:SafetyTraceV1['unboundDeclarations']=[];
 const scopeReason=new Map<string,string>();
 let links:(TraceRequirement['links'][number]&{requirementId:string})[]=[];
 const outOfScope=new Map<string,NonNullable<TraceScenario['outOfScope']>&{scope:'out_of_scope'|'review_needed'}>();
 if(file&&!sameRef(file.register,regRef)){
  file.links.forEach((l,i)=>{unbound.push({kind:'link',path:ptr('links',i),code:'TRACE_REGISTER_MISMATCH'});scopeReason.set(key(l.scenario),'TRACE_REGISTER_MISMATCH');});
  file.outOfScope.forEach((o,i)=>{unbound.push({kind:'outOfScope',path:ptr('outOfScope',i),code:'TRACE_REGISTER_MISMATCH'});scopeReason.set(key(o.scenario),'TRACE_REGISTER_MISMATCH');});
 }else if(file){
  file.links.forEach((l,i)=>{
   if(!reqIds.has(l.requirementId))return void problems.push({code:'TRACE_REQUIREMENT_UNKNOWN',path:ptr('links',i)});
   const cur=current.get(key(l.scenario));if(cur===undefined)return void problems.push({code:'TRACE_SCENARIO_UNKNOWN',path:ptr('links',i)});
   const run=runnerOf(l.scenario.catalog),base={requirementId:l.requirementId,declarant:l.declarant,declaredOn:l.declaredOn,basis:l.basis,declared:'declared' as const,
    runnable:run.runnable,...('code' in run?{runnableCode:run.code}:{})};
   links.push(cur===l.scenario.definitionDigest
    ?{...base,scenario:{...l.scenario},review:'none',...evidence(l.scenario.catalog,l.scenario.caseId)}
    :{...base,scenario:{...l.scenario,currentDigest:cur},review:'review_needed',reviewCode:'SCENARIO_CHANGED',evidence:'not_evaluated',evidenceCodes:['LINK_REVIEW_NEEDED']});
  });
  file.outOfScope.forEach((o,i)=>{
   const cur=current.get(key(o.scenario));if(cur===undefined)return void problems.push({code:'TRACE_SCENARIO_UNKNOWN',path:ptr('outOfScope',i)});
   outOfScope.set(key(o.scenario),{declarant:o.declarant,declaredOn:o.declaredOn,reason:o.reason,definitionDigest:o.scenario.definitionDigest,scope:cur===o.scenario.definitionDigest?'out_of_scope':'review_needed'});
  });
 }
 links=links.sort((a,b)=>cmp(key(a.scenario),key(b.scenario))||cmp(a.requirementId,b.requirementId));
 const valid=links.filter(l=>l.review==='none');
 // requirements
 const requirements:TraceRequirement[]=[...reg.requirements as Obj[]].sort((a,b)=>cmp(a.id,b.id)).map((q,i)=>{
  const own=links.filter(l=>l.requirementId===q.id),ok=own.filter(l=>l.review==='none').length;
  const gap=unreadable?'TRACE_LINKS_UNREADABLE' as const:ok?undefined:own.length?'LINKS_REVIEW_NEEDED' as const:'NO_SCENARIO' as const;
  return {id:q.id,function:inherited(q.function,ptr('requirements',i,'function')),stopCategory:q.stopCategory??null,...(gap?{gap}:{}),
   documents:(q.documents??[]).map((d:Obj)=>({id:d.id,kind:d.kind,revision:d.revision})),
   designLinks:designLinks.filter(l=>l.requirementId===q.id).map(l=>({design:l.design,stopFunction:l.stopFunction})),
   links:own.map(({requirementId:_,...l})=>l)};
 });
 // scenarios, sorted by (catalog, caseId) like every other array (plan 03 Task 5 Step 3)
 const scenarios:TraceScenario[]=CATS.flatMap(c=>(camps[c].cases as Obj[]).map(k=>{
  const s={catalog:c,caseId:k.id as string},cur=current.get(key(s))!,mine=links.filter(l=>key(l.scenario)===key(s)),o=outOfScope.get(key(s));
  const base={...s,definitionDigest:cur,requirementIds:[...new Set(mine.filter(l=>l.review==='none').map(l=>l.requirementId))].sort()};
  if(unreadable)return {...base,scope:'unclassified' as const,reason:'TRACE_LINKS_UNREADABLE'};
  if(scopeReason.has(key(s)))return {...base,scope:'unclassified' as const,reason:scopeReason.get(key(s))!};
  if(mine.length)return mine.some(l=>l.review==='none')?{...base,scope:'linked' as const}:{...base,scope:'review_needed' as const,reason:'SCENARIO_CHANGED'};
  if(o){const {scope,...decl}=o;return {...base,scope,...(scope==='review_needed'?{reason:'SCENARIO_CHANGED'}:{}),outOfScope:decl};}
  return {...base,scope:'unclassified' as const};
 })).sort((a,b)=>cmp(key(a),key(b)));
 // references: information, not errors (M2)
 const references:TraceReference[]=[];
 const reqs=[...reg.requirements as Obj[]].sort((a,b)=>cmp(a.id,b.id));
 const chain=new Map<string,string[]>();
 for(const d of designs)for(const s of d.signals??[])if(s.consumer==='safety_chain')chain.set(s.id,[...chain.get(s.id)??[],d.id]);
 for(const [signal,ds] of [...chain].sort(([a],[b])=>cmp(a,b))){
  const named=reqs.filter(q=>(q.signalIds??[]).includes(signal)).map(q=>q.id as string);
  if(named.length>1)references.push({code:'TRACE_SIGNAL_SHARED',signal,requirementIds:named,designs:[...ds].sort()});
 }
 for(const d of designs){const have=new Set((d.devices??[]).map((v:Obj)=>v.id));
  for(const q of reqs){const missing=(q.deviceIds??[]).filter((x:string)=>!have.has(x));if(!missing.length)continue;
   const pointed=(d.stopFunctions??[]).some((f:Obj)=>f.requirementId===q.id);
   references.push({code:'TRACE_DEVICE_NOT_IN_DESIGN',requirementIds:[q.id],designs:[d.id],design:d.id,requirementId:q.id,devices:missing,...(pointed?{}:{note:'DESIGN_HAS_NO_STOP_FUNCTION_FOR_REQUIREMENT' as const})});}}
 // counts (SV-17: an unreadable file replaces every link and scope count)
 const scope=(x:string)=>scenarios.filter(s=>s.scope===x).length,ev=(x:string)=>valid.filter(l=>l.evidence===x).length;
 const counts:SafetyTraceV1['counts']=unreadable?{requirements:requirements.length,scenarios:scenarios.length,linksState:'unreadable'}:{
  requirements:requirements.length,requirementsWithScenario:new Set(valid.map(l=>l.requirementId)).size,
  scenarios:scenarios.length,scenariosLinked:scope('linked'),scenariosOutOfScope:scope('out_of_scope'),scenariosReviewNeeded:scope('review_needed'),scenariosUnclassified:scope('unclassified'),
  links:valid.length,linksReviewNeeded:links.length-valid.length,linksEvidenceCurrent:ev('current'),linksEvidenceStale:ev('stale'),linksEvidenceNone:ev('none'),linksEvidenceInvalid:ev('invalid')};
 const b=inputs.inputBytes;
 return {schemaVersion:1,documentType:'safety-trace',requirements,scenarios,designLinks,references,records,caseEvidence,unboundDeclarations:unbound,
  problems:problems.sort((x,y)=>cmp(x.path,y.path)||cmp(x.code,y.code)),counts,
  inputs:{register:groupSha(b.register),designs:groupSha(b.designs),campaigns:groupSha(b.campaigns),links:groupSha(b.links),pin:inputs.git.pin},limits:[...SV10_KEYS]};
}
/** The bytes of the sample: RFC 8785 canonical JSON and a final newline. The builder and SV-09 both use this. */
export const canonicalBytes=(trace:SafetyTraceV1)=>new TextEncoder().encode(canonicalJson(trace)+'\n');
