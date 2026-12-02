// R6 directory-level artifact reader. Nothing is taken from a status in qualification.json: the VEN04 mission, the RDY03 fleet comparison and report are re-sealed and re-validated here,
// the RDY02 PDFs are read, and REG07 re-reads the nested R5 record through scripts/r5-readback.mjs. A missing artifact makes its case `not_run`; a broken seal, another tuple or
// `accepted:true` makes it `failed`.
import {readFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {tsImport} from 'tsx/esm/api';
import {checkR6Structure,CASES_R6,ARTIFACTS_R6,R5_CUT} from './sim-extension-r6.mjs';
import {boundedEvidenceRead,evidenceInventory} from './r2b-readback.mjs';
import {verifyR5Directory} from './r5-readback.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex'),root0=resolve(dirname(fileURLToPath(import.meta.url)),'..'),ENGINE=join(root0,'packages/lab-runtime/src/');
const readJson=(dir,p)=>{let b;try{b=boundedEvidenceRead(dir,p);}catch{return null;}try{return JSON.parse(b);}catch{return undefined;}};
const disposition=issues=>({status:!issues.length?'tested':issues.some(x=>/_MISSING(:|$)/.test(x))&&issues.every(x=>/_MISSING(:|$)/.test(x))?'not_run':'failed',issues});

/** VEN04: FD01 on the venue model completed, every identity present (venue, scene, bundle, scenario IR-VEN-FD01 based on FD01). */
export function checkVenueMission(x){
 if(x===null)return ['VENUE_MISSION_MISSING'];if(x===undefined)return ['VENUE_MISSION_CORRUPT'];const r=[],hex=v=>/^[a-f0-9]{64}$/.test(v??'');
 if(x.case!=='VEN04'||!x.venue?.id||!hex(x.venue.digest)||!hex(x.scene?.sceneDigest)||!hex(x.bundleDigest))r.push('VENUE_MISSION_IDENTITY');
 if(x.scenario?.id!=='IR-VEN-FD01'||x.scenario?.basedOn?.id!=='FD01')r.push('VENUE_MISSION_SCENARIO');
 if(x.outcome?.status!=='completed')r.push('VENUE_MISSION_NOT_COMPLETED');
 return r;
}
/** RDY03 + RDY01: both documents re-sealed, the report schema-valid and bound to this comparison, seed and robot counts as the plan fixes them, both repeats identical. */
export async function checkFleetAndReport(fleet,report){
 if(fleet===null||report===null)return [fleet===null?'FLEET_COMPARISON_MISSING':'READINESS_REPORT_MISSING'];
 if(fleet===undefined||report===undefined)return ['FLEET_OR_REPORT_CORRUPT'];
 const {documentDigest}=await tsImport(ENGINE+'v2/navigation2d/contracts.ts',import.meta.url),{validateVenueReport}=await tsImport(ENGINE+'engineering/contracts.ts',import.meta.url);
 const r=[];
 if(fleet.documentType!=='venue-fleet-comparison'||documentDigest(fleet,'digest')!==fleet.digest)r.push('FLEET_SEAL');
 if(report.documentType!=='venue-readiness-report'||documentDigest(report,'digest')!==report.digest)r.push('REPORT_SEAL');
 const v=validateVenueReport(report);if(!v.ok)r.push('REPORT_SCHEMA:'+v.problems.slice(0,3).map(p=>p.code??p).join(','));
 if(report.fleet?.digest!==fleet.digest||report.venue?.id!==fleet.venue?.id||report.venue?.revision!==fleet.venue?.revision)r.push('REPORT_FLEET_BINDING');
 if(fleet.single?.robots!==1||fleet.double?.robots!==2||fleet.single?.seed!==fleet.double?.seed||fleet.single?.scenario?.id!=='IR-VEN01'||fleet.double?.scenario?.id!=='IR-VEN02')r.push('FLEET_SHAPE');
 if(fleet.repeat?.single!==true||fleet.repeat?.double!==true)r.push('FLEET_NOT_REPEATABLE');
 if(!report.limitations?.includes('REPORT_MODEL_OBSERVATION')||!report.limitations?.includes('REPORT_FLEET_SCENARIO'))r.push('REPORT_LIMITATIONS');
 return r;
}
/** RDY02: one PDF per language, each a PDF. */
export function checkPdfs(dir){
 const r=[];for(const p of ARTIFACTS_R6.pdfs){let b;try{b=boundedEvidenceRead(dir,p);}catch{r.push('REPORT_PDF_MISSING:'+p.split('/').at(-1));continue;}if(b.subarray(0,5).toString()!=='%PDF-')r.push('REPORT_PDF_CORRUPT:'+p.split('/').at(-1));}
 return r;
}
/** REG07: the R5 record of this exact tuple re-read without an issue; every R5 gate tested except the gates cut when R5 closed, whose cases carry a reason. */
export async function checkR5Input(dir,m){
 const x=m.inputs?.r5Record,path='inputs/r5/qualification.json';let b=null;try{b=boundedEvidenceRead(dir,path);}catch{/* below */}
 if(!x||x.file!==path||!b)return ['R5_RECORD_MISSING'];
 if(sha(b)!==x.sha256)return ['R5_RECORD_CORRUPT'];
 let r5;try{r5=JSON.parse(b);}catch{return ['R5_RECORD_CORRUPT'];}
 const r=[];
 if(r5.release!=='r5'||r5.accepted!==false)r.push('R5_RECORD_NOT_A_CANDIDATE');
 if(r5.identity?.before?.sourceCommit!==m.identity?.before?.sourceCommit||r5.lab?.commit!==m.lab?.commit)r.push('R5_RECORD_TUPLE_MISMATCH');
 for(const [g,x] of Object.entries(r5.gates??{}))if(!R5_CUT.includes(g)&&x.status!=='tested')r.push('R5_GATE_NOT_TESTED:'+g);
 for(const [id,c] of Object.entries(r5.cases??{}))if(c.status==='failed')r.push('R5_CASE_FAILED:'+id);else if(c.status!=='tested'&&!/\S/.test(c.reason??''))r.push('R5_EXCEPTION_WITHOUT_REASON:'+id);
 try{r.push(...(await verifyR5Directory(join(dir,'inputs/r5'))).map(i=>'R5_READBACK:'+i));}catch(e){r.push('R5_READBACK:'+e.message);}
 return r;
}
/** Per-case dispositions from the artifacts alone (the recorder writes them into the record; the reader recomputes and compares). */
export async function collectR6ArtifactDispositions(dir,m){
 const mission=checkVenueMission(readJson(dir,ARTIFACTS_R6.venueMission)),fleet=await checkFleetAndReport(readJson(dir,ARTIFACTS_R6.fleet),readJson(dir,ARTIFACTS_R6.report)),pdfs=checkPdfs(dir),reg=await checkR5Input(dir,m);
 const by={VEN04:mission,RDY01:fleet.filter(x=>/^REPORT_/.test(x)||/_MISSING$/.test(x)),RDY02:pdfs,RDY03:fleet,REG07:reg};
 return {artifactDispositions:Object.fromEntries(Object.keys(CASES_R6).map(id=>[id,CASES_R6[id].notRun?{status:'not_run',issues:[CASES_R6[id].notRun.split(':')[0].toUpperCase()]}:disposition(by[id]??[])]))};
}
/** Everything at once: structure, recomputed dispositions equal to the recorded ones, the artifact inventory complete. Returns issues ([] = reads back). */
export async function verifyR6Directory(dir){
 let m;try{m=JSON.parse(readFileSync(join(dir,'qualification.json'),'utf8'));}catch{return ['QUALIFICATION_UNREADABLE'];}
 const read=p=>{try{return boundedEvidenceRead(dir,p);}catch{return null;}},issues=[...checkR6Structure(m,read)];
 if(m.release!=='r6')issues.push('NOT_R6');
 const again=await collectR6ArtifactDispositions(dir,m);
 for(const id of Object.keys(CASES_R6))if(JSON.stringify(again.artifactDispositions[id])!==JSON.stringify(m.artifactDispositions?.[id]))issues.push('ARTIFACT_DISPOSITION_MISMATCH:'+id);
 const listed=new Set((m.artifacts??[]).map(a=>a.file));for(const f of evidenceInventory(dir))if(f.file!=='qualification.json'&&!listed.has(f.file))issues.push('ARTIFACT_UNLISTED:'+f.file);
 return [...new Set(issues)];
}
if(process.argv[1]===fileURLToPath(import.meta.url)){const dir=process.argv[2];if(!dir){console.error('usage: node scripts/r6-readback.mjs <record dir>');process.exit(2);}
 verifyR6Directory(resolve(dir)).then(p=>{console.log(JSON.stringify({problems:p}));process.exitCode=p.length?1:0;},e=>{console.error(e.message);process.exitCode=2;});}
