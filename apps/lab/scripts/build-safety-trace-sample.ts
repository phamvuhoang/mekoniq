// SV0: builds public/samples/safety-trace/{safety-trace.json,manifest.json} and its catalog entry from Git HEAD (spec §5.1, SV-08).
//   node ../../node_modules/tsx/dist/cli.mjs scripts/build-safety-trace-sample.ts           write (the input paths must have no uncommitted change)
//   node ../../node_modules/tsx/dist/cli.mjs scripts/build-safety-trace-sample.ts --check   0 when the shipped files are what HEAD builds now, 1 otherwise
// A build error is a code and exit 2, and nothing is written: PIN_UNREADABLE, INPUTS_DIRTY:<path>, INPUT_UNREADABLE:<path>, TRACE_PUBLIC_CHECK:<error>.
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {labCommit,sourceCommit} from '../../../scripts/repo-identity.mjs';
import {writeCatalogEntries} from './catalog-entry.mjs';
import {collectTraceInputs} from './safety-trace-inputs';
import {canonicalBytes,traceTable} from '../src/safety-trace/trace';
import {checkPublicTrace} from '../src/safety-trace/public-check';
import {strictJson} from '../src/safety-trace/strict-json';
import type {SampleEntry} from '../src/reports/samples';
import type {SafetyTraceV1} from '../src/safety-trace/types';

const sha=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
export const SAMPLE_DIR='apps/lab/public/samples/safety-trace';

/** Builds the two files in memory from Git HEAD of `root` (the source repository root); check mode does not require clean inputs. */
export function buildSafetyTraceSample(root:string,opts:{check?:boolean}={}):{trace:Uint8Array;manifest:Uint8Array;entry:SampleEntry;table:SafetyTraceV1}{
 const table=traceTable(collectTraceInputs(root,{requireClean:!opts.check})),trace=canonicalBytes(table);
 const manifestValue={schemaVersion:1,documentType:'safety-trace-sample',accepted:false,calibration:'not_calibrated',files:[{path:'safety-trace.json',sha256:sha(trace)}],
  builtFrom:{sourceCommitByPath:sourceCommit(root).trim(),labCommitByPath:labCommit(root).trim()}};
 const errors=checkPublicTrace(table,manifestValue);if(errors.length)throw new Error(`TRACE_PUBLIC_CHECK:${errors.join(',')}`);
 const manifest=new TextEncoder().encode(JSON.stringify(manifestValue,null,2)+'\n');
 return {trace,manifest,table,entry:{id:'safety-trace',kind:'safety_trace',manifest:'samples/safety-trace/manifest.json',sha256:sha(manifest),calibration:'not_calibrated',accepted:false}};
}
/** SV-09 in three steps: (1) a shallow clone fails first with HISTORY_UNAVAILABLE; (2) safety-trace.json byte for byte, else the inputs or records that differ;
 * (3) the manifest's files[].sha256 against the shipped file (builtFrom is never compared). Throws a message naming what differs. */
export async function assertSampleCurrent(root:string):Promise<void>{
 const inputs=collectTraceInputs(root);
 if(inputs.git.shallow)throw new Error('HISTORY_UNAVAILABLE: SHALLOW_REPOSITORY; SV-09 needs the full history (fetch-depth: 0)');
 const built=canonicalBytes(traceTable(inputs)),dir=join(root,SAMPLE_DIR);
 const shipped=new Uint8Array(await readFile(join(dir,'safety-trace.json')));
 if(Buffer.compare(Buffer.from(built),Buffer.from(shipped))!==0){
  const now=JSON.parse(new TextDecoder().decode(built)) as SafetyTraceV1;let was:Partial<SafetyTraceV1>={};try{was=JSON.parse(new TextDecoder().decode(shipped));}catch{/* named below */}
  const differ=[...Object.keys(now.inputs).filter(k=>now.inputs[k as keyof SafetyTraceV1['inputs']]!==was.inputs?.[k as keyof SafetyTraceV1['inputs']]),
   ...(JSON.stringify(now.records)!==JSON.stringify(was.records)?['records']:[])];
  throw new Error(`SAFETY_TRACE_SAMPLE_STALE: ${differ.length?differ.join(', '):'safety-trace.json'}`);
 }
 const mr=strictJson(new Uint8Array(await readFile(join(dir,'manifest.json')))),m=('value' in mr?mr.value:{}) as {files?:{path?:string;sha256?:string}[]};
 if(m.files?.[0]?.path!=='safety-trace.json'||m.files[0].sha256!==sha(shipped))throw new Error('SAFETY_TRACE_SAMPLE_STALE: manifest');
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const lab=resolve(dirname(fileURLToPath(import.meta.url)),'..'),root=resolve(lab,'../..');
 if(process.argv.includes('--check')){
  try{await assertSampleCurrent(root);console.log('safety trace sample matches');process.exit(0);}catch(e){console.log((e as Error).message);process.exit(1);}
 }
 let b:ReturnType<typeof buildSafetyTraceSample>;
 try{b=buildSafetyTraceSample(root);}catch(e){console.error((e as Error).message);process.exit(2);}
 const out=join(root,SAMPLE_DIR);await mkdir(out,{recursive:true});
 await writeFile(join(out,'safety-trace.json'),b.trace);await writeFile(join(out,'manifest.json'),b.manifest);
 await writeCatalogEntries(join(lab,'public/samples/catalog.json'),[b.entry]);
 const t=b.table,rec=(c:'stop-v1'|'fault-v1')=>{const r=t.records[c];return r.result==='selected'?`${c} ${r.candidateId} ${r.relation}`:`${c} ${r.result}`;};
 console.log(`Built safety-trace: ${t.counts.requirements} requirements, ${t.counts.scenarios} scenarios, ${rec('stop-v1')}, ${rec('fault-v1')}`);
}
