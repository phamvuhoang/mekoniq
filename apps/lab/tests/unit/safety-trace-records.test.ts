// SVT16, SVT17: every variant of the reference suite (bien-the-v3.md, 81, plus B1 I01–I11 of the build evidence b1/bien-the-v3b.md: 92),
// same ID, same result and reason, on in-memory overlays of the real record files at HEAD. Git and the records are never written.
import {beforeAll,describe,expect,test} from 'vitest';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {collectTraceInputs,gitFacts,placedCommits} from '../../scripts/safety-trace-inputs';
import {inventory,normalizeIssue,selectRecord,type RecordSelection} from '../../src/safety-trace/records';
import type {Catalog,GitFacts,RecordFiles} from '../../src/safety-trace/types';

const ROOT=`${__dirname}/../../../..`;
const A0='docs/implementation/evidence/arm-track/a0-candidate-02-9fba2c53-lab-9152866-2026-12-13';
const PIN='9fba2c53d37a788a4c757a87055119279474d905',COPY='docs/implementation/evidence/zz-test/copy-of-a0-02';
const RELS=['index.json','records/stop-v1-campaign.json','records/stop-v1-summary.json','records/fault-v1-campaign.json'];
let base:RecordFiles,camps:Record<Catalog,unknown>;
beforeAll(()=>{const i=collectTraceInputs(ROOT);base=i.records;camps=i.campaigns;});
const enc=(s:string)=>new TextEncoder().encode(s),dec=(b:Uint8Array)=>new TextDecoder().decode(b);
const sha=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
const j=(p:string)=>JSON.parse(dec(base.files[p]!));
type Edit=null|Uint8Array|{bytes:()=>Uint8Array}|((o:any)=>any);
type Overlay=Record<string,Uint8Array|null>;
/** Overlays are built lazily, after beforeAll has read the real files, so the variant table exists when the tests are declared. */
type Lazy=()=>Overlay;
const merge=(...xs:Lazy[]):Lazy=>()=>Object.assign({},...xs.map(x=>x()));
/** bien_the_v3.py ov_edit: edit JSON (and rehash the index entry, as a careful forger would), replace bytes, delete, or copy to a new dir. */
const ov=(edits:Record<string,Edit>,o:{rehash?:boolean;dst?:string}={}):Lazy=>()=>ovNow(edits,o);
function ovNow(edits:Record<string,Edit>,o:{rehash?:boolean;dst?:string}={}):Overlay{
 const rehash=o.rehash??true,dst=o.dst??A0,idx=j(`${A0}/index.json`),files:Record<string,Uint8Array|null>={};
 for(const rel of RELS){const b=base.files[`${A0}/${rel}`]!;const e=Object.hasOwn(edits,rel)?edits[rel]:'keep';
  files[rel]=e==='keep'?b:e===null?null:e instanceof Uint8Array?e:'bytes' in e?e.bytes():enc(JSON.stringify(e(JSON.parse(dec(b)))));}
 const edited=(rel:string)=>Object.hasOwn(edits,rel);
 for(const rel of RELS.slice(1))if(rehash&&edited(rel)&&files[rel])for(const v of Object.values(idx.campaigns??{}) as any[])if(v&&typeof v==='object'&&v.file===rel)v.sha256=sha(files[rel]!);
 const ie=Object.hasOwn(edits,'index.json')?edits['index.json']:'keep';
 const ib=ie==='keep'?((rehash&&RELS.slice(1).some(edited))||dst!==A0?enc(JSON.stringify(idx)):base.files[`${A0}/index.json`]!):ie===null?null:ie instanceof Uint8Array?ie:'bytes' in ie?ie.bytes():enc(JSON.stringify(ie(idx)));
 const out:Overlay={[`${dst}/index.json`]:ib};for(const rel of RELS.slice(1))out[`${dst}/${rel}`]=files[rel]!;return out;
}
const apply=(o:Overlay):RecordFiles=>{const files={...base.files};for(const [p,b] of Object.entries(o)){if(b===null)delete files[p];else files[p]=b;}return {files};};
const set=(path:string[],val:unknown)=>(o:any)=>{let c=o;for(const k of path.slice(0,-1))c=c[k];if(val===DEL)delete c[path.at(-1)!];else c[path.at(-1)!]=val;return o;};
const DEL=Symbol('del');
const chain=(...fs:((o:any)=>any)[])=>(o:any)=>fs.reduce((x,f)=>f(x),o);
const dropReport=(cid:string)=>(s:any)=>{s.reports=s.reports.filter((r:any)=>r.caseId!==cid);s.completedCases=s.reports.length;return s;};
const reportEdit=(cid:string,fn:(r:any)=>void)=>(s:any)=>{for(const r of s.reports)if(r.caseId===cid)fn(r.report);return s;};
const withCommit=(sc:string)=>({'index.json':set(['sourceCommit'],sc),'records/stop-v1-campaign.json':set(['sourceCommit'],sc),'records/fault-v1-campaign.json':set(['sourceCommit'],sc)});
const withInf=(rel:string,put:(o:any)=>any)=>({bytes:()=>enc(JSON.stringify(put(j(`${A0}/${rel}`))).replace('"__INF__"','1e400'))});
const [FA,FB,FP,FD]=['a','b','c','d'].map(c=>c.repeat(40)) as [string,string,string,string];
const ROOTSHA=execFileSync('git',['-C',ROOT,'rev-list','--max-parents=0','HEAD']).toString().split(/\s+/)[0]!;
const OTHER='1fde337395a5dc789257a52ce3225adae1a843e9',AFTER='4bd73121bafe8c0c22ec0af7546c9c38946df61a';

/** Real Git facts for every placed commit, cached per (pin, sha); fake_graph of bien_the_v3.py for the four fake commits: P has parents A and B, D is a child of P. */
const cache=new Map<string,GitFacts['commits'][string]>();
function facts(records:RecordFiles,pin:string,fake:boolean,shallow=false):GitFacts{
 const shas=placedCommits(records);
 if(fake){const anc:Record<string,string[]>={[FP]:[FA,FB],[FD]:[FP,FA,FB],[FA]:[],[FB]:[]};
  return {shallow,pin,ancestry:[],commits:Object.fromEntries(shas.map(s=>[s,{exists:true,ancestorOfPin:(anc[pin]??[]).includes(s)}]))};}
 const need=[...new Set(shas)].filter(s=>!cache.has(`${pin}:${s}`));
 if(need.length){const g=gitFacts(ROOT,pin,need);for(const s of need)cache.set(`${pin}:${s}`,g.commits[s]!);}
 const commits=Object.fromEntries([...new Set(shas)].map(s=>[s,cache.get(`${pin}:${s}`)!]));
 const up=Object.keys(commits).filter(s=>commits[s]!.ancestorOfPin);
 return {shallow,pin,commits,ancestry:up.length>1?gitFacts(ROOT,pin,up).ancestry:[]};
}
type Expect=Record<Catalog,[string,string|null]>;
interface V {id:string;svt:string;desc:string;ov?:Lazy;pin?:string;expect:Expect;fake?:boolean;shallow?:boolean;check?:(r:Record<Catalog,RecordSelection>)=>boolean}
const run=(v:V)=>{const records=apply(v.ov?.()??{}),git=facts(records,v.pin??PIN,!!v.fake,!!v.shallow);
 return Object.fromEntries((['stop-v1','fault-v1'] as Catalog[]).map(c=>[c,selectRecord(records,c,git,camps[c])])) as Record<Catalog,RecordSelection>;};
const caseOf=(r:Record<Catalog,RecordSelection>,c:Catalog,id:string)=>r[c].selected?.cases[id]?.status;
const issueOf=(r:Record<Catalog,RecordSelection>,c:Catalog,id:string)=>r[c].selected?.cases[id]?.issueCodes;
const fromCampaignFile=(r:Record<Catalog,RecordSelection>)=>(['stop-v1','fault-v1'] as Catalog[]).every(c=>r[c].considered.filter(x=>x.dir===A0).every(x=>x.sourceFrom==='campaign-file'&&x.status.startsWith('RECORD_INVALID')));
const okBoth:Expect={'stop-v1':['selected',null],'fault-v1':['selected',null]};
const onlyStop=(code:string):Expect=>({'stop-v1':['RECORD_INVALID',code],'fault-v1':['selected',null]});
const both=(res:string,code:string|null):Expect=>({'stop-v1':[res,code],'fault-v1':[res,code]});
const iss=(code:string)=>set(['issues'],[`s1-normal:${code}`]);
const swap=(s:any)=>{const a=s.reports.find((r:any)=>r.caseId==='s1-emergency-coast'),b=s.reports.find((r:any)=>r.caseId==='s4-emergency-brake-command-loss');[a.report,b.report]=[b.report,a.report];return s;};
const conflict=(cats:Catalog[])=>(r:Record<Catalog,RecordSelection>)=>cats.every(c=>r[c].considered.some(x=>x.dir===A0&&x.sourceFrom==='conflict'&&x.sourceCommit===null&&x.status.includes('CAMPAIGN_SOURCE_MISMATCH')));
const CONF='SOURCE_CONFLICT:RECORD_INVALID:CAMPAIGN_SOURCE_MISMATCH',bothConf=both('RECORD_INVALID',CONF),stopConf=onlyStop(CONF);

const VARIANTS=():V[]=>[
 {id:'B00',svt:'SVT04',desc:'real data, no overlay',expect:okBoth},
 {id:'R01',svt:'SVT17',desc:'index.json is not JSON',ov:ov({'index.json':enc('{not json')}),expect:both('RECORD_INVALID','INDEX_UNREADABLE')},
 {id:'R02',svt:'SVT17',desc:'index sourceCommit malformed, placed by the campaign file',ov:ov({'index.json':set(['sourceCommit'],'xyz')}),expect:both('RECORD_INVALID','INDEX_IDENTITY'),check:fromCampaignFile},
 {id:'R03',svt:'SVT17',desc:'campaigns[stop-v1] removed from the index, file kept',ov:ov({'index.json':(i:any)=>{delete i.campaigns['stop-v1'];return i;}}),expect:onlyStop('INDEX_ENTRY_MISSING:campaign')},
 {id:'R04',svt:'SVT17',desc:'index.json deleted, placed by the campaign file',ov:ov({'index.json':null}),expect:both('RECORD_INVALID','INDEX_MISSING'),check:fromCampaignFile},
 {id:'R05',svt:'SVT16',desc:'broken index and unreadable campaign files: cannot be placed',ov:ov({'index.json':enc('{'),'records/stop-v1-campaign.json':enc('{'),'records/fault-v1-campaign.json':enc('{')},{rehash:false}),expect:both('RECORD_INVALID','SOURCE_UNKNOWN')},
 {id:'R06',svt:'SVT17',desc:'index is JSON but an array',ov:ov({'index.json':enc('[]')}),expect:both('RECORD_INVALID','INDEX_SHAPE')},
 {id:'R07',svt:'SVT17',desc:'index campaigns is not an object',ov:ov({'index.json':set(['campaigns'],[])}),expect:both('RECORD_INVALID','INDEX_SHAPE:campaigns')},
 {id:'R08',svt:'SVT16',desc:'an unrelated dir with an unreadable index is information only',ov:()=>({'docs/implementation/evidence/zz-test/unrelated/index.json':enc('{bad')}),expect:okBoth,
  check:r=>JSON.stringify(r['stop-v1'].unrelatedUnreadableIndexes)===JSON.stringify(['docs/implementation/evidence/zz-test/unrelated'])},
 {id:'S01',svt:'SVT17',desc:'campaign JSON broken, hash recomputed',ov:ov({'records/stop-v1-campaign.json':enc('{broken')}),expect:onlyStop('CAMPAIGN_UNPARSEABLE')},
 {id:'S02',svt:'SVT17',desc:'summary JSON broken, hash recomputed',ov:ov({'records/stop-v1-summary.json':enc('{broken')}),expect:onlyStop('SUMMARY_UNPARSEABLE')},
 {id:'S03',svt:'SVT17',desc:'campaign record is an array',ov:ov({'records/stop-v1-campaign.json':enc('[]')}),expect:onlyStop('CAMPAIGN_SHAPE')},
 {id:'S04',svt:'SVT17',desc:'campaign.cases is not an array',ov:ov({'records/stop-v1-campaign.json':set(['campaign','cases'],{})}),expect:onlyStop('CAMPAIGN_SHAPE:cases')},
 {id:'S05',svt:'SVT17',desc:'campaign without cases',ov:ov({'records/stop-v1-campaign.json':set(['campaign','cases'],DEL)}),expect:onlyStop('CAMPAIGN_SHAPE:cases')},
 {id:'S06',svt:'SVT17',desc:'summary without reports',ov:ov({'records/stop-v1-summary.json':set(['reports'],DEL)}),expect:onlyStop('SUMMARY_SHAPE:reports')},
 {id:'S07',svt:'SVT17',desc:'one reports entry without report',ov:ov({'records/stop-v1-summary.json':(s:any)=>{delete s.reports[0].report;return s;}}),expect:onlyStop('SUMMARY_SHAPE:reports')},
 {id:'S08',svt:'SVT17',desc:'issues is not an array',ov:ov({'records/stop-v1-summary.json':set(['issues'],'x')}),expect:onlyStop('SUMMARY_SHAPE:issues')},
 {id:'S09',svt:'SVT17',desc:'issues has a non-string',ov:ov({'records/stop-v1-summary.json':set(['issues'],[1])}),expect:onlyStop('SUMMARY_SHAPE:issues')},
 {id:'S10',svt:'SVT17',desc:'candidateId missing (modern index)',ov:ov({'index.json':set(['candidateId'],DEL)}),expect:both('RECORD_INVALID','CANDIDATE_ID_MISSING')},
 {id:'S11',svt:'SVT17',desc:'candidateId empty',ov:ov({'index.json':set(['candidateId'],'')}),expect:both('RECORD_INVALID','CANDIDATE_ID_INVALID')},
 {id:'S12',svt:'SVT17',desc:'candidateId is a number',ov:ov({'index.json':set(['candidateId'],7)}),expect:both('RECORD_INVALID','CANDIDATE_ID_INVALID')},
 {id:'S13',svt:'SVT16',desc:'historical format at the pin: no fallback',ov:ov({'index.json':chain(set(['candidateId'],DEL),set(['release'],DEL),set(['identityStable'],DEL))}),expect:both('RECORD_FORMAT_UNSUPPORTED','RECORD_FORMAT_UNSUPPORTED')},
 {id:'S14',svt:'SVT17',desc:'an issue names a case without a report',ov:ov({'records/stop-v1-summary.json':chain(dropReport('s1-normal'),set(['issues'],['s1-normal:STOP_X']))}),expect:onlyStop('ISSUE_CASE_WITHOUT_REPORT')},
 {id:'S15',svt:'SVT17',desc:'report without digest is REPORT_INVALID:SHAPE',ov:ov({'records/stop-v1-summary.json':reportEdit('s1-emergency-coast',r=>{delete r.digest;})}),expect:okBoth,check:r=>caseOf(r,'stop-v1','s1-emergency-coast')==='REPORT_INVALID:SHAPE'},
 {id:'S16',svt:'SVT17',desc:'report without invariants',ov:ov({'records/stop-v1-summary.json':reportEdit('s1-emergency-coast',r=>{delete r.invariants;})}),expect:okBoth,check:r=>caseOf(r,'stop-v1','s1-emergency-coast')==='REPORT_INVALID:SHAPE'},
 {id:'S17',svt:'SVT17',desc:'report invariants of the wrong type',ov:ov({'records/stop-v1-summary.json':reportEdit('s1-emergency-coast',r=>{r.invariants=[1];})}),expect:okBoth,check:r=>caseOf(r,'stop-v1','s1-emergency-coast')==='REPORT_INVALID:SHAPE'},
 {id:'S18',svt:'SVT17',desc:'summary completedCases of the wrong type',ov:ov({'records/stop-v1-summary.json':set(['completedCases'],'16')}),expect:onlyStop('SUMMARY_SHAPE:completedCases')},
 {id:'S19',svt:'SVT17',desc:'index entry of the campaign of the wrong type',ov:ov({'index.json':(i:any)=>{i.campaigns['stop-v1']='x';return i;}}),expect:onlyStop('INDEX_ENTRY_SHAPE:campaign')},
 {id:'C01',svt:'SVT17',desc:'hash mismatch (not recomputed)',ov:ov({'records/stop-v1-summary.json':reportEdit('s1-normal',r=>{r.verdict='x';})},{rehash:false}),expect:onlyStop('HASH_MISMATCH:summary')},
 {id:'C02',svt:'SVT17',desc:'unsafe path in the index',ov:ov({'index.json':(i:any)=>{i.campaigns['stop-v1'].file='../x.json';return i;}}),expect:onlyStop('INDEX_ENTRY_SHAPE:campaign')},
 {id:'C03',svt:'SVT17',desc:'index names a file other than the standard name',ov:ov({'index.json':(i:any)=>{i.campaigns['stop-v1'].file='records/nope.json';return i;}}),expect:onlyStop('INDEX_ENTRY_SHAPE:campaign')},
 {id:'C04',svt:'SVT17',desc:'accepted true in the index',ov:ov({'index.json':set(['accepted'],true)}),expect:both('RECORD_INVALID','ACCEPTED_NOT_FALSE:index')},
 {id:'C05',svt:'SVT17',desc:'accepted true in the summary',ov:ov({'records/stop-v1-summary.json':set(['accepted'],true)}),expect:onlyStop('ACCEPTED_NOT_FALSE:summary')},
 {id:'C06',svt:'SVT17',desc:'execution is not actual_mujoco',ov:ov({'records/stop-v1-campaign.json':set(['execution'],'replay')}),expect:onlyStop('EXECUTION_NOT_ACTUAL')},
 {id:'C07',svt:'SVT17',desc:'campaign sourceCommit differs from the index (B1: SOURCE_CONFLICT, CAMPAIGN_SOURCE_MISMATCH kept)',ov:ov({'records/stop-v1-campaign.json':set(['sourceCommit'],'e'.repeat(40))}),expect:stopConf},
 {id:'C08',svt:'SVT17',desc:'duplicate caseId in the summary',ov:ov({'records/stop-v1-summary.json':(s:any)=>{s.reports.push(structuredClone(s.reports[0]));s.completedCases=s.reports.length;return s;}}),expect:onlyStop('DUPLICATE_CASE')},
 {id:'C09',svt:'SVT17',desc:'completedCases off by one',ov:ov({'records/stop-v1-summary.json':set(['completedCases'],15)}),expect:onlyStop('SUMMARY_COUNT')},
 {id:'C10',svt:'SVT17',desc:'missingArtifacts not empty',ov:ov({'records/stop-v1-summary.json':set(['missingArtifacts'],['x'])}),expect:onlyStop('MISSING_ARTIFACTS')},
 {id:'C11',svt:'SVT17',desc:'an issue that names no case',ov:ov({'records/stop-v1-summary.json':set(['issues'],['STOP_CAMPAIGN_IDENTITY'])}),expect:onlyStop('SUMMARY_ISSUES')},
 {id:'C12',svt:'SVT17',desc:'prefix issue is RECORD_ISSUE',ov:ov({'records/stop-v1-summary.json':set(['issues'],['s1-emergency-coast:STOP_EXPERIMENT_NOT_THE_BUNDLE'])}),expect:okBoth,
  check:r=>caseOf(r,'stop-v1','s1-emergency-coast')==='REPORT_INVALID:RECORD_ISSUE'&&JSON.stringify(issueOf(r,'stop-v1','s1-emergency-coast'))==='["STOP_EXPERIMENT_NOT_THE_BUNDLE"]'},
 {id:'C13',svt:'SVT17',desc:'suffix issue is RECORD_ISSUE',ov:ov({'records/stop-v1-summary.json':set(['issues'],['STOP_REPEAT_NOT_BIT_IDENTICAL:s5-emergency-coast-r2'])}),expect:okBoth,
  check:r=>caseOf(r,'stop-v1','s5-emergency-coast-r2')==='REPORT_INVALID:RECORD_ISSUE'&&JSON.stringify(issueOf(r,'stop-v1','s5-emergency-coast-r2'))==='["STOP_REPEAT_NOT_BIT_IDENTICAL"]'},
 {id:'C14',svt:'SVT17',desc:'an issue with a caseId-like prefix does not match',ov:ov({'records/stop-v1-summary.json':set(['issues'],['s1-normalX:STOP_X'])}),expect:onlyStop('SUMMARY_ISSUES')},
 {id:'C15',svt:'SVT17',desc:'a raw issue message: only the normalized code is kept',ov:ov({'records/stop-v1-summary.json':set(['issues'],['s1-normal:ENOENT /Users/x/raw.json not found'])}),expect:okBoth,
  check:r=>JSON.stringify(issueOf(r,'stop-v1','s1-normal'))==='["ISSUE_TEXT_WITHHELD"]'},
 {id:'C16',svt:'SVT17',desc:'report with the wrong entryId',ov:ov({'records/stop-v1-summary.json':reportEdit('s1-normal',r=>{r.entryId='s2';})}),expect:okBoth,check:r=>caseOf(r,'stop-v1','s1-normal')==='REPORT_INVALID:IDENTITY'},
 {id:'C17',svt:'SVT17',desc:'report with the wrong digest',ov:ov({'records/stop-v1-summary.json':reportEdit('s1-normal',r=>{r.digest='0'.repeat(64);})}),expect:okBoth,check:r=>caseOf(r,'stop-v1','s1-normal')==='REPORT_INVALID:DIGEST'},
 {id:'C18',svt:'SVT17',desc:'known limit: swapped reports with recomputed hashes are not detected',ov:ov({'records/stop-v1-summary.json':swap}),expect:okBoth,
  check:r=>caseOf(r,'stop-v1','s1-emergency-coast')==='ok'&&caseOf(r,'stop-v1','s4-emergency-brake-command-loss')==='ok'},
 {id:'C19',svt:'SVT17',desc:'real r5-04: 9 log entries outside Git are still valid (pin e4dadcab)',pin:'e4dadcab13f1d8e134bb5852e5fcd9cbe4467015',expect:okBoth},
 {id:'K01',svt:'SVT17',desc:'summary is an array',ov:ov({'records/stop-v1-summary.json':enc('[]')}),expect:onlyStop('SUMMARY_SHAPE')},
 {id:'K02',svt:'SVT17',desc:'accepted true in the campaign record',ov:ov({'records/stop-v1-campaign.json':set(['accepted'],true)}),expect:onlyStop('ACCEPTED_NOT_FALSE:campaign')},
 {id:'K03',svt:'SVT17',desc:'campaign.campaign is not an object',ov:ov({'records/stop-v1-campaign.json':set(['campaign'],[])}),expect:onlyStop('CAMPAIGN_SHAPE:campaign')},
 {id:'K04',svt:'SVT17',desc:'campaign.id is another catalog',ov:ov({'records/stop-v1-campaign.json':set(['campaign','id'],'stop-v2')}),expect:onlyStop('CAMPAIGN_IDENTITY')},
 {id:'K05',svt:'SVT17',desc:'campaign with a duplicate case id',ov:ov({'records/stop-v1-campaign.json':(c:any)=>{c.campaign.cases.push(structuredClone(c.campaign.cases[0]));return c;}}),expect:onlyStop('CAMPAIGN_SHAPE:duplicate-case')},
 {id:'K06',svt:'SVT17',desc:'stop-v1 case without entry.function',ov:ov({'records/stop-v1-campaign.json':(c:any)=>{delete c.campaign.cases[0].entry.function;return c;}}),expect:onlyStop('CAMPAIGN_SHAPE:entry')},
 {id:'K07',svt:'SVT17',desc:'missingArtifacts is not an array',ov:ov({'records/stop-v1-summary.json':set(['missingArtifacts'],'x')}),expect:onlyStop('SUMMARY_SHAPE:missingArtifacts')},
 {id:'K08',svt:'SVT17',desc:'a report of a case not in the campaign',ov:ov({'records/stop-v1-summary.json':(s:any)=>{s.reports[0].caseId='s9-not-in-campaign';return s;}}),expect:okBoth,
  check:r=>caseOf(r,'stop-v1','s9-not-in-campaign')==='REPORT_INVALID:CASE_UNKNOWN'},
 {id:'K09',svt:'SVT16',desc:'a record at a commit not in the repository is HISTORY_UNAVAILABLE',ov:ov(withCommit('e'.repeat(40)),{dst:COPY+'-e'}),pin:AFTER,expect:both('HISTORY_UNAVAILABLE','COMMIT_NOT_IN_REPO')},
 {id:'K10',svt:'SVT17',desc:'index names the summary by another name',ov:ov({'index.json':(i:any)=>{i.campaigns['stop-v1-summary'].file='records/nope.json';return i;}}),expect:onlyStop('INDEX_ENTRY_SHAPE:summary')},
 {id:'K11',svt:'SVT17',desc:'campaign hash mismatch (not recomputed)',ov:ov({'records/stop-v1-campaign.json':set(['note'],'x')},{rehash:false}),expect:onlyStop('HASH_MISMATCH:campaign')},
 {id:'K12',svt:'SVT17',desc:'campaigns[stop-v1-summary] removed, file kept',ov:ov({'index.json':(i:any)=>{delete i.campaigns['stop-v1-summary'];return i;}}),expect:onlyStop('INDEX_ENTRY_MISSING:summary')},
 {id:'K13',svt:'SVT17',desc:'index entry of the summary of the wrong type',ov:ov({'index.json':(i:any)=>{i.campaigns['stop-v1-summary'].sha256='x';return i;}}),expect:onlyStop('INDEX_ENTRY_SHAPE:summary')},
 {id:'K14',svt:'SVT17',desc:'unsafe summary path',ov:ov({'index.json':(i:any)=>{i.campaigns['stop-v1-summary'].file='/etc/x.json';return i;}}),expect:onlyStop('INDEX_ENTRY_SHAPE:summary')},
 {id:'K15',svt:'SVT17',desc:'campaign with the number 1e400 (infinity), hash recomputed',ov:ov({'records/stop-v1-campaign.json':withInf('records/stop-v1-campaign.json',set(['campaign','maxTicks'],'__INF__'))}),expect:onlyStop('CAMPAIGN_SHAPE:number')},
 {id:'K16',svt:'SVT17',desc:'report with the number 1e400, hash recomputed',ov:ov({'records/stop-v1-summary.json':withInf('records/stop-v1-summary.json',reportEdit('s1-normal',r=>{r.metrics='__INF__';}))}),expect:okBoth,
  check:r=>caseOf(r,'stop-v1','s1-normal')==='REPORT_INVALID:SHAPE'},
 {id:'K17',svt:'SVT17',desc:'standard campaign file deleted, index entry kept',ov:ov({'records/stop-v1-campaign.json':null}),expect:onlyStop('FILE_MISSING:campaign')},
 {id:'K18',svt:'SVT17',desc:'standard summary file deleted, index entry kept',ov:ov({'records/stop-v1-summary.json':null}),expect:onlyStop('FILE_MISSING:summary')},
 {id:'K19',svt:'SVT17',desc:'index names a real file with another name (records/stop-v1-campaign-2.json)',
  ov:merge(ov({'index.json':(i:any)=>{i.campaigns['stop-v1'].file='records/stop-v1-campaign-2.json';return i;}}),()=>({[`${A0}/records/stop-v1-campaign-2.json`]:base.files[`${A0}/records/stop-v1-campaign.json`]!})),expect:onlyStop('INDEX_ENTRY_SHAPE:campaign')},
 {id:'A01',svt:'SVT16',desc:'an identical copy of a0-02 at the same pin: agreeing 2',ov:ov({},{dst:COPY}),expect:okBoth,check:r=>r['stop-v1'].agreeing.length===2},
 {id:'A02',svt:'SVT16',desc:'a copy with one more issue: AMBIGUOUS',ov:ov({'records/stop-v1-summary.json':set(['issues'],['s1-normal:STOP_X'])},{dst:COPY}),expect:{'stop-v1':['RECORD_AMBIGUOUS','RECORDS_DISAGREE'],'fault-v1':['selected',null]}},
 {id:'A03',svt:'SVT16',desc:'a copy missing one case: AMBIGUOUS',ov:ov({'records/stop-v1-summary.json':dropReport('s1-normal')},{dst:COPY}),expect:{'stop-v1':['RECORD_AMBIGUOUS','RECORDS_DISAGREE'],'fault-v1':['selected',null]}},
 {id:'A04',svt:'SVT16',desc:'a copy with one invalid report: AMBIGUOUS',ov:ov({'records/stop-v1-summary.json':reportEdit('s1-normal',r=>{r.digest='0'.repeat(64);})},{dst:COPY}),expect:{'stop-v1':['RECORD_AMBIGUOUS','RECORDS_DISAGREE'],'fault-v1':['selected',null]}},
 {id:'A05',svt:'SVT16',desc:'a broken copy at the same pin: RECORD_INVALID, the good record is not taken',ov:ov({'index.json':enc('{')},{dst:COPY}),expect:both('RECORD_INVALID','INDEX_UNREADABLE')},
 {id:'A06',svt:'SVT16',desc:'two records with RECORD_ISSUE and different issue codes (STOP_X / STOP_Y): AMBIGUOUS',ov:merge(ov({'records/stop-v1-summary.json':iss('STOP_X')}),ov({'records/stop-v1-summary.json':iss('STOP_Y')},{dst:COPY})),
  expect:{'stop-v1':['RECORD_AMBIGUOUS','RECORDS_DISAGREE'],'fault-v1':['selected',null]}},
 {id:'A07',svt:'SVT16',desc:'a copy with the same digest and another status (IDENTITY): AMBIGUOUS',ov:ov({'records/stop-v1-summary.json':reportEdit('s1-normal',r=>{r.entryId='s2';})},{dst:COPY}),expect:{'stop-v1':['RECORD_AMBIGUOUS','RECORDS_DISAGREE'],'fault-v1':['selected',null]}},
 {id:'A08',svt:'SVT16',desc:'two records with the same issue code STOP_X agree: agreeing 2',ov:merge(ov({'records/stop-v1-summary.json':iss('STOP_X')}),ov({'records/stop-v1-summary.json':iss('STOP_X')},{dst:COPY})),
  expect:okBoth,check:r=>r['stop-v1'].agreeing.length===2},
 {id:'H01',svt:'SVT16',desc:'shallow repository and a broken record: HISTORY_UNAVAILABLE',ov:ov({'index.json':enc('{')}),shallow:true,expect:both('HISTORY_UNAVAILABLE','SHALLOW_REPOSITORY')},
 {id:'H02',svt:'SVT16',desc:'shallow repository and a good record at the pin: HISTORY_UNAVAILABLE',shallow:true,expect:both('HISTORY_UNAVAILABLE','SHALLOW_REPOSITORY')},
 {id:'G01',svt:'SVT16',desc:'a docs-only child pin: ancestor_of_pin',pin:AFTER,expect:okBoth,check:r=>r['stop-v1'].relation==='ancestor_of_pin'},
 {id:'G02',svt:'SVT16',desc:'the pin is the root commit: NO_RECORD',pin:ROOTSHA,expect:both('NO_RECORD',null)},
 {id:'G03',svt:'SVT16',desc:'two incomparable ancestors (fake graph): AMBIGUOUS',ov:merge(ov(withCommit(FA),{dst:COPY+'-a'}),ov(withCommit(FB),{dst:COPY+'-b'})),pin:FP,fake:true,expect:both('RECORD_AMBIGUOUS','INCOMPARABLE_ANCESTORS')},
 {id:'G04',svt:'SVT16',desc:'only a record after the pin (fake graph): NOT_ANCESTOR, NO_RECORD',ov:ov(withCommit(FD),{dst:COPY+'-d'}),pin:FP,fake:true,expect:both('NO_RECORD',null),
  check:r=>r['stop-v1'].considered.some(c=>c.note==='NOT_ANCESTOR'&&c.dir.endsWith('-d'))},
 {id:'G05',svt:'SVT16',desc:'pin 0650ecbd: historical format at the pin, no fallback',pin:'0650ecbd126ee4b0b6004412942d5109e5b253a6',expect:{'stop-v1':['NO_RECORD',null],'fault-v1':['RECORD_FORMAT_UNSUPPORTED','RECORD_FORMAT_UNSUPPORTED']}},
 // B1 (coordinator review after R3): the index and a campaign file both hold a valid SHA but differ -> SOURCE_CONFLICT, never a fallback
 ...([[ROOTSHA,'a real ancestor (root commit)'],[OTHER,'another branch'],[AFTER,'after the pin']] as const).flatMap(([sc,what],k)=>[
  {id:`I0${k+1}`,svt:'SVT16',desc:`index sourceCommit = ${what}, campaign at the pin: SOURCE_CONFLICT, no fallback`,ov:ov({'index.json':set(['sourceCommit'],sc)}),expect:bothConf,check:conflict(['stop-v1','fault-v1'])},
  {id:`I0${k+4}`,svt:'SVT16',desc:`stop-v1-campaign sourceCommit = ${what}, index at the pin: SOURCE_CONFLICT for stop-v1 only`,ov:ov({'records/stop-v1-campaign.json':set(['sourceCommit'],sc)}),expect:stopConf,check:conflict(['stop-v1'])},
  {id:`I${String(k+7).padStart(2,'0')}`,svt:'SVT16',desc:`index sourceCommit = ${what} and a good copy at the pin: SOURCE_CONFLICT, the good copy is not taken`,ov:merge(ov({'index.json':set(['sourceCommit'],sc)}),ov({},{dst:COPY})),expect:bothConf,check:conflict(['stop-v1','fault-v1'])},
 ] as V[]),
 {id:'I10',svt:'SVT16',desc:'stop-v1-campaign sourceCommit = an ancestor and a good copy at the pin: SOURCE_CONFLICT for stop-v1',ov:merge(ov({'records/stop-v1-campaign.json':set(['sourceCommit'],ROOTSHA)}),ov({},{dst:COPY})),expect:stopConf,check:conflict(['stop-v1'])},
 {id:'I11',svt:'SVT16',desc:'only fault-v1-campaign sourceCommit = an ancestor: SOURCE_CONFLICT for fault-v1, stop-v1 still selects a0-02',ov:ov({'records/fault-v1-campaign.json':set(['sourceCommit'],ROOTSHA)}),
  expect:{'stop-v1':['selected',null],'fault-v1':['RECORD_INVALID',CONF]},check:r=>conflict(['fault-v1'])(r)&&r['stop-v1'].selected?.dir===A0&&r['stop-v1'].relation==='at_pin'},
];

describe('SVT16 SVT17 the reference variants',()=>{
 test('the suite has the 92 variants of bien-the-v3b.md, each ID once',()=>{const ids=VARIANTS().map(v=>v.id);expect(ids.length).toBe(92);expect(new Set(ids).size).toBe(92);});
 for(const v of VARIANTS())test(`${v.svt} ${v.id} ${v.desc}`,()=>{
  const id=v.id,r=run(v);
  for(const c of ['stop-v1','fault-v1'] as Catalog[]){const [res,reason]=v.expect[c];
   expect([v.svt,id,c,r[c].result]).toEqual([v.svt,id,c,res]);
   if(reason)expect(r[c].reasons.some(x=>x.includes(reason)),`${v.svt} ${id} ${c} ${JSON.stringify(r[c].reasons)} has ${reason}`).toBe(true);
   expect(JSON.stringify(r[c].considered)).not.toContain('UNCHECKED_SHAPE');
  }
  if(v.check)expect(v.check(r),`${v.svt} ${id} extra check: ${v.desc}`).toBe(true);
 });
});
describe('SVT16 inventory and selection details',()=>{
 test('SVT16 Review Focus 2: near-miss file names do not make a dir related',()=>{
  const d='docs/implementation/evidence/zz-test/near-miss',b=base.files[`${A0}/records/stop-v1-campaign.json`]!;
  const files={...base.files,[`${d}/records/stop-v1-campaign.json.bak`]:b,[`${d}/records/stop-v1-summary-old.json`]:b};
  for(const c of ['stop-v1','fault-v1'] as Catalog[])expect(inventory({files},c).related.some(x=>x===d)).toBe(false);
 });
 test('SVT16 the order of the file map does not change the selection',()=>{
  const g=facts(base,PIN,false),rev={files:Object.fromEntries(Object.entries(base.files).reverse())};
  for(const c of ['stop-v1','fault-v1'] as Catalog[])expect(JSON.stringify(selectRecord(rev,c,g,camps[c]))).toBe(JSON.stringify(selectRecord(base,c,g,camps[c])));
 });
 test('SVT17 normalizeIssue matches the first or last token exactly and keeps only a code',()=>{
  const ids=new Set(['s1-normal','s5-emergency-coast-r2']);
  expect(normalizeIssue('s1-normal:STOP_X',ids)).toEqual({caseId:'s1-normal',code:'STOP_X'});
  expect(normalizeIssue('STOP_REPEAT_NOT_BIT_IDENTICAL:s5-emergency-coast-r2',ids)).toEqual({caseId:'s5-emergency-coast-r2',code:'STOP_REPEAT_NOT_BIT_IDENTICAL'});
  expect(normalizeIssue('s1-normalX:STOP_X',ids)).toBeNull();expect(normalizeIssue('s1-normal:bad text',ids)).toEqual({caseId:'s1-normal',code:'ISSUE_TEXT_WITHHELD'});
 });
 test('SVT17 200 deterministic broken variants of a0-02 never throw and always give a listed result, never UNCHECKED_SHAPE',()=>{
  const RESULTS=['selected','RECORD_INVALID','RECORD_AMBIGUOUS','RECORD_FORMAT_UNSUPPORTED','HISTORY_UNAVAILABLE','NO_RECORD'];
  const values:unknown[]=[DEL,null,[],'x',7,{}];
  const muts:Overlay[]=[];
  for(const rel of RELS){const o=j(`${A0}/${rel}`);
   for(const k of Object.keys(o)){for(const val of values)muts.push(ovNow({[rel]:set([k],val)}));
    const v=o[k];if(v&&typeof v==='object')for(const k2 of Object.keys(v).slice(0,3))for(const val of values.slice(0,2))muts.push(ovNow({[rel]:set([k,k2],val)}));
    if(typeof v==='number')muts.push(ovNow({[rel]:withInf(rel,set([k],'__INF__'))}));}}
  expect(muts.length).toBeGreaterThanOrEqual(200);
  const g=facts(base,PIN,false);
  for(const m of muts.slice(0,200)){const records=apply(m);
   for(const c of ['stop-v1','fault-v1'] as Catalog[]){const r=selectRecord(records,c,g,camps[c]);expect(RESULTS).toContain(r.result);expect(JSON.stringify(r)).not.toContain('UNCHECKED_SHAPE');}}
 });
});
