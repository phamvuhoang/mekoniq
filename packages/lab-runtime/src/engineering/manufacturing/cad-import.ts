// S-CAD (spec MKQ-ENG-SCAD-01): the one door a CAD part enters the manufacturing package through — a STEP file plus a manifest that declares where it came from.
// Pure: it reads documents and digests, never a file, and never runs the source script a manifest points at (T-D22).
import {problem,validateCadManifest,type Problem,type Sourced} from './contracts';

export interface CadParameter{name:string;value:number;unit:string|null;basis:'pinned_document'|'derived'|'assumed';source:{path:string;sha256:string;locator:string}|null}
export interface CadHole{diameterMm:number;centerMm:[number,number,number];axis:[number,number,number]}
export interface CadManifestPart{nodeId:string;parentNodeId:string|null;partNumber:string;revision:string;kind:'make'|'buy'|'assembly';qty:number;instanceIds:string[];
 file:{path:string;sha256:string;format:'step'}|null;source:{path:string;sha256:string}|null;parameters:CadParameter[];
 declared:{bboxMm:[number,number,number];volumeMm3:number;solids:number;holes:CadHole[]}|null;material:string|null;process:string|null}
export interface CadExportManifestV1{schemaVersion:1;documentType:'cad-export-manifest';id:string;revision:number;tool:{name:string;version:string;kernel:string;authoring:string};units:'mm';parts:CadManifestPart[];digest:string}
export interface CadMeasureV1{schemaVersion:1;documentType:'cad-measure';file:{sha256:string;bytes:number};tool:{name:'cad_intake';version:string;cadquery:string;ocp:string;lockSha256:string};units:'mm';
 solids:number;bboxMinMm:[number,number,number];bboxMm:[number,number,number];volumeMm3:number;areaMm2:number;centroidMm:[number,number,number];inertiaUnitDensity:number[];
 holes:(CadHole&{lengthMm:number})[];partialCylinders:{radiusMm:number;axis:[number,number,number];spanRad:number}[];digest:string}
export interface CadIntakePolicyV1{schemaVersion:1;documentType:'cad-intake-policy';id:string;revision:number;lengthToleranceMm:Sourced<number>;volumeToleranceFraction:Sourced<number>;
 axisToleranceRad:Sourced<number>;maxStepBytes:Sourced<number>;measureTimeoutS:Sourced<number>;digest:string}

export const CAD_LIMITS={parts:64,parameters:64,holes:256,manifestBytes:256*1024} as const;

/** A path from a manifest is a trust boundary: relative, with no `..` segment and no backslash. */
export const cadPathInside=(p:string)=>p.length>0&&!p.startsWith('/')&&!p.includes('\\')&&!p.includes('\0')&&!p.split('/').includes('..');

/** fileDigests: sha256 of the real files under --files, keyed by the manifest's paths; null when no file is checked. */
export function checkCadManifest(doc:unknown,fileDigests:Record<string,string>|null):Problem[]{
 const out=validateCadManifest(doc);
 if(out.some(p=>p.code==='SCHEMA_INVALID'))return out;
 const m=doc as CadExportManifestV1,bad=(code:string,path:string,d:string)=>out.push(problem(code,path,d));
 if(Buffer.byteLength(JSON.stringify(m))>CAD_LIMITS.manifestBytes)bad('CAD_LIMIT','',`manifest is over ${CAD_LIMITS.manifestBytes} bytes`);
 if(m.parts.length>CAD_LIMITS.parts)bad('CAD_LIMIT','/parts',`${m.parts.length} parts; at most ${CAD_LIMITS.parts}`);
 m.parts.forEach((p,i)=>{
  if(p.parameters.length>CAD_LIMITS.parameters)bad('CAD_LIMIT',`/parts/${i}/parameters`,`${p.nodeId}: ${p.parameters.length} parameters; at most ${CAD_LIMITS.parameters}`);
  if((p.declared?.holes.length??0)>CAD_LIMITS.holes)bad('CAD_LIMIT',`/parts/${i}/declared/holes`,`${p.nodeId}: ${p.declared!.holes.length} holes; at most ${CAD_LIMITS.holes}`);
 });
 const nodes=new Set<string>(),revisions=new Map<string,string>();
 m.parts.forEach((p,i)=>{if(nodes.has(p.nodeId))bad('CAD_NODE_DUPLICATE',`/parts/${i}/nodeId`,`${p.nodeId} is declared twice`);nodes.add(p.nodeId);});
 m.parts.forEach((p,i)=>{
  const paths:[string,string|undefined][]=[['file',p.file?.path],['source',p.source?.path],...p.parameters.map((x,k)=>[`parameters/${k}/source`,x.source?.path] as [string,string|undefined])];
  for(const [at,path] of paths)if(path!==undefined&&!cadPathInside(path))bad('CAD_PATH_OUTSIDE',`/parts/${i}/${at}/path`,`${p.nodeId}: ${path} must be relative and stay inside its directory`);
 });
 m.parts.forEach((p,i)=>{
  if(!p.file)return;
  const key=JSON.stringify([p.partNumber,p.revision]),seen=revisions.get(key);
  if(seen!==undefined&&seen!==p.file.sha256)bad('CAD_REVISION_REUSED',`/parts/${i}/revision`,`${p.partNumber} revision ${p.revision} names two different files`);
  revisions.set(key,p.file.sha256);
 });
 if(fileDigests)m.parts.forEach((p,i)=>{
  for(const [at,f,mismatch] of [['file',p.file,'CAD_FILE_HASH_MISMATCH'],['source',p.source,'CAD_SOURCE_HASH_MISMATCH']] as const){
   if(!f)continue;
   const have=Object.hasOwn(fileDigests,f.path)?fileDigests[f.path]:undefined;
   if(have===undefined)bad('CAD_FILE_MISSING',`/parts/${i}/${at}/path`,`${p.nodeId}: ${f.path} was not found`);
   else if(have!==f.sha256)bad(mismatch,`/parts/${i}/${at}/sha256`,`${p.nodeId}: ${f.path} is ${have.slice(0,8)}, the manifest says ${f.sha256.slice(0,8)}`);
  }
 });
 return out;
}
