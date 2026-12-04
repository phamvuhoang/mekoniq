// S-CAD (spec MKQ-ENG-SCAD-01): the one door a CAD part enters the manufacturing package through — a STEP file plus a manifest that declares where it came from.
// Pure: it reads documents and digests, never a file, and never runs the source script a manifest points at (T-D22).
import {hashJson} from '../../v2/hash';
import {checkCadTree} from './cad-tree';
import {blocker,cmp,problem,sealMfg,validateCadManifest,validateCadTree,type CadNode,type CadTreeV1,type Problem,type Sourced} from './contracts';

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

/** A base tree plus a manifest gives a new tree (spec 5.2). An existing node is filled, never overwritten; a field the manifest leaves null keeps the base value. */
export function importCad(base:CadTreeV1,manifest:CadExportManifestV1,fileDigests:Record<string,string>):{ok:true;tree:CadTreeV1;report:{nodeId:string;status:'filled'|'added'}[]}|{ok:false;problems:Problem[]}{
 const invalid=validateCadTree(base),broken=invalid.length?invalid:checkCadTree(base),manifestProblems=checkCadManifest(manifest,fileDigests);
 if(broken.length||manifestProblems.length)return {ok:false,problems:[...broken,...manifestProblems]};
 const problems:Problem[]=[],bad=(code:string,path:string,d:string)=>problems.push(problem(code,path,d));
 if(manifest.id===base.id&&manifest.revision===base.revision)bad('CAD_TREE_ID_REUSED','/id',`the new tree needs its own id or revision, not ${base.id} revision ${base.revision}`);
 const nodes=base.nodes.map(n=>({...n})),byId=new Map(nodes.map(n=>[n.nodeId,n])),declared=new Set(manifest.parts.map(p=>p.nodeId));
 const added:CadNode[]=[],report:{nodeId:string;status:'filled'|'added'}[]=[],ids=(a:string[])=>JSON.stringify([...a].sort(cmp));
 manifest.parts.forEach((p,i)=>{
  const n=byId.get(p.nodeId);
  if(!n){
   if(p.parentNodeId===null||!(byId.has(p.parentNodeId)||declared.has(p.parentNodeId)))bad('CAD_PARENT_UNKNOWN',`/parts/${i}/parentNodeId`,`${p.nodeId}: parent ${p.parentNodeId} is not a node of the tree`);
   added.push({nodeId:p.nodeId,parentNodeId:p.parentNodeId,partNumber:p.partNumber,revision:p.revision,qty:p.qty,kind:p.kind,componentDigest:null,instanceIds:[],file:p.file,material:p.material,process:p.process,supplier:null});
   return void report.push({nodeId:p.nodeId,status:'added'});
  }
  for(const k of ['partNumber','kind','qty','instanceIds','parentNodeId'] as const){
   const same=k==='instanceIds'?ids(n[k])===ids(p[k]):n[k]===p[k];
   if(!same)bad('CAD_NODE_MISMATCH',`/parts/${i}/${k}`,`${p.nodeId}: the tree has ${JSON.stringify(n[k])}, the manifest ${JSON.stringify(p[k])}`);
  }
  if(n.file&&p.file&&n.revision===p.revision&&n.file.sha256!==p.file.sha256)bad('CAD_REVISION_REUSED',`/parts/${i}/revision`,`${p.nodeId}: revision ${p.revision} already names another file`);
  Object.assign(n,{revision:p.revision,file:p.file??n.file,material:p.material??n.material,process:p.process??n.process});
  report.push({nodeId:p.nodeId,status:'filled'});
 });
 const all=[...nodes,...added.sort((a,b)=>cmp(a.nodeId,b.nodeId))];
 // spec 5.1 across the whole tree: a part number and revision name one file, also when the other node came from an earlier import
 manifest.parts.forEach((p,i)=>{if(p.file&&all.some(n=>n.nodeId!==p.nodeId&&n.file&&n.partNumber===p.partNumber&&n.revision===p.revision&&n.file.sha256!==p.file!.sha256))bad('CAD_REVISION_REUSED',`/parts/${i}/revision`,`${p.nodeId}: ${p.partNumber} revision ${p.revision} already names another file in the tree`);});
 if(problems.length)return {ok:false,problems};
 // only a tree whose every made and assembled node came through the manifest may call itself a CAD export (T-D24)
 const kind=all.every(n=>n.kind==='buy'||declared.has(n.nodeId))?'cad_export':base.origin.kind;
 const tree=sealMfg<CadTreeV1>({schemaVersion:1,documentType:'cad-tree',id:manifest.id,revision:manifest.revision,origin:{...base.origin,kind,tool:'import-cad'},nodes:all});
 const after=[...validateCadTree(tree),...checkCadTree(tree)];
 return after.length?{ok:false,problems:after}:{ok:true,tree,report};
}

type V3=readonly number[];
const dot3=(a:V3,b:V3)=>a[0]!*b[0]!+a[1]!*b[1]!+a[2]!*b[2]!,length3=(a:V3)=>Math.sqrt(dot3(a,a));
/** The angle between two axis lines (0 … π/2) and the distance of a point from the line through a measured hole. */
const axisAngle=(a:V3,b:V3)=>Math.atan2(length3([a[1]!*b[2]!-a[2]!*b[1]!,a[2]!*b[0]!-a[0]!*b[2]!,a[0]!*b[1]!-a[1]!*b[0]!]),Math.abs(dot3(a,b)));
function offAxis(point:V3,hole:CadHole){
 const n=length3(hole.axis),d=hole.axis.map(v=>v/n),r=point.map((v,i)=>v-hole.centerMm[i]!),t=dot3(r,d);
 return length3(r.map((v,i)=>v-t*d[i]!));
}

/** Empty when every declared number agrees with the measure within the policy's tolerances (spec 5.3, plan choice P5): a hole is its diameter and its axis line, not where along that line its centre was written. */
export function compareMeasure(part:CadManifestPart,measure:CadMeasureV1,policy:CadIntakePolicyV1):Problem[]{
 const out:Problem[]=[],bad=(path:string,d:string)=>out.push(problem('CAD_MEASURE_MISMATCH',path,`${part.nodeId}: ${d}`));
 if(measure.file.sha256!==part.file?.sha256){bad('file/sha256',`the measure is of ${measure.file.sha256.slice(0,8)}, the part is ${part.file?.sha256.slice(0,8)??'without a file'}`);return out;}
 const want=part.declared;
 if(!want){bad('declared','nothing is declared');return out;}
 const length=policy.lengthToleranceMm.value;
 if(want.solids!==measure.solids)bad('declared/solids',`declared ${want.solids}, measured ${measure.solids}`);
 want.bboxMm.forEach((v,i)=>{if(!(Math.abs(v-measure.bboxMm[i]!)<=length))bad(`declared/bboxMm/${i}`,`declared ${v} mm, measured ${measure.bboxMm[i]} mm`);});
 if(!(Math.abs(want.volumeMm3-measure.volumeMm3)<=policy.volumeToleranceFraction.value*measure.volumeMm3))bad('declared/volumeMm3',`declared ${want.volumeMm3} mm³, measured ${measure.volumeMm3} mm³`);
 const free=new Set(measure.holes.keys());
 const score=(d:CadHole,k:number)=>{
  const m=measure.holes[k]!,ok={diameterMm:Math.abs(d.diameterMm-m.diameterMm)<=length,axis:axisAngle(d.axis,m.axis)<=policy.axisToleranceRad.value,centerMm:offAxis(d.centerMm,m)<=length};
  return {k,ok,passes:Object.values(ok).filter(Boolean).length,far:length3(d.centerMm.map((v,i)=>v-m.centerMm[i]!))};
 };
 // each declared hole takes one measured hole of its own: full matches first, nearest centre first (coaxial holes differ in nothing else). ponytail: greedy, not a maximum matching
 const take=(d:CadHole)=>[...free].map(k=>score(d,k)).sort((a,b)=>b.passes-a.passes||a.far-b.far)[0];
 const left=want.holes.map((d,i)=>{const best=take(d);if(best?.passes!==3)return {d,i};free.delete(best.k);return null;});
 for(const l of left){
  if(!l)continue;
  const best=take(l.d);
  if(!best){bad(`declared/holes/${l.i}`,'no measured hole is left for this declared hole');continue;}
  free.delete(best.k);
  const field=(['centerMm','diameterMm','axis'] as const).find(f=>!best.ok[f])!,m=measure.holes[best.k]!;
  bad(`declared/holes/${l.i}/${field}`,`declared Ø${l.d.diameterMm} at ${JSON.stringify(l.d.centerMm)} along ${JSON.stringify(l.d.axis)}; the nearest measured hole is Ø${m.diameterMm} at ${JSON.stringify(m.centerMm)} along ${JSON.stringify(m.axis)}`);
 }
 for(const k of free){const m=measure.holes[k]!;bad('declared/holes',`HOLE_UNDECLARED Ø${m.diameterMm} at ${JSON.stringify(m.centerMm)}`);}
 return out;
}

/** Modelled mass (kg) of the measured solid at a given density; printed with the label 'modelled', it overwrites no mass anywhere (T-D27). */
export const modelledMassKg=(measure:CadMeasureV1,densityKgM3:number)=>measure.volumeMm3*1e-9*densityKgM3;

export interface CadInputs{manifests:CadExportManifestV1[];measures:CadMeasureV1[];policy:CadIntakePolicyV1|null;sourceDigests:Record<string,string>;toolLockSha256:string|null}

/** What a manifest says about a file, apart from which node uses it: two manifests may not say two things about one file. */
const claim=(p:CadManifestPart)=>hashJson({source:p.source,parameters:p.parameters,declared:p.declared,material:p.material,process:p.process});

/** The four rules of spec 5.4 and plan choices P7 to P9. blockers: the package is written, manufacturable:false. refusals: the build refuses. Tree order, then parameter name.
 *  compared counts the files whose measure was really compared. The inputs are already validated documents; cad null means none were given, which clears nothing. */
export function cadRules(tree:CadTreeV1,cad:CadInputs|null):{blockers:Problem[];refusals:Problem[];compared:number}{
 const c=cad??{manifests:[],measures:[],policy:null,sourceDigests:{},toolLockSha256:null};
 const blockers:Problem[]=[],refusals:Problem[]=[],refuse=(code:string,path:string,d:string)=>refusals.push(problem(code,path,d));
 const files=new Set(tree.nodes.flatMap(n=>n.file?[n.file.sha256]:[]));
 // nothing wins by being first: contradictions and unused inputs refuse (P9)
 const parts=new Map<string,CadManifestPart>(),names=new Map<string,string>(),measures=new Map<string,CadMeasureV1>();
 c.manifests.forEach((m,i)=>{
  const name=`${m.id} revision ${m.revision}`,other=names.get(name);
  if(other!==undefined&&other!==m.digest)refuse('CAD_MANIFEST_CONFLICT',`/cad/manifests/${i}`,`two different manifests are both ${name}`);
  names.set(name,m.digest);
  for(const p of m.parts){
   if(!p.file)continue;
   const seen=parts.get(p.file.sha256);
   if(!seen)parts.set(p.file.sha256,p);
   else if(claim(seen)!==claim(p))refuse('CAD_MANIFEST_CONFLICT',`/cad/manifests/${i}`,`${p.nodeId}: ${name} says something else about file ${p.file.sha256.slice(0,8)}`);
  }
  if(!m.parts.some(p=>p.file&&files.has(p.file.sha256)))refuse('CAD_INPUT_UNUSED',`/cad/manifests/${i}`,`${name} names no file of the tree`);
 });
 c.measures.forEach((m,i)=>{
  const seen=measures.get(m.file.sha256);
  if(seen&&seen.digest!==m.digest)refuse('CAD_MEASURE_CONFLICT',`/cad/measures/${i}`,`two different measures of file ${m.file.sha256.slice(0,8)}`);
  measures.set(m.file.sha256,m);
  if(!files.has(m.file.sha256))refuse('CAD_INPUT_UNUSED',`/cad/measures/${i}`,`file ${m.file.sha256.slice(0,8)} is no file of the tree`);
 });
 if(c.measures.length&&!c.policy)refuse('CAD_POLICY_REQUIRED','/cad/policy','measures cannot be compared without a policy');
 if(refusals.length)return {blockers,refusals,compared:0};
 let compared=0;
 tree.nodes.forEach((n,i)=>{
  if(n.kind!=='make'||!n.file)return;
  const at=`/cadTree/nodes/${i}`,part=parts.get(n.file.sha256),measure=measures.get(n.file.sha256);
  if(!part)blockers.push(blocker('CAD_PROVENANCE_MISSING',at,`${n.nodeId}: no manifest declares file ${n.file.sha256.slice(0,8)}`));
  for(const x of [...part?.parameters??[]].sort((a,b)=>cmp(a.name,b.name))){
   const verified=x.basis!=='assumed'&&x.source&&Object.hasOwn(c.sourceDigests,x.source.path)&&c.sourceDigests[x.source.path]===x.source.sha256;
   if(!verified)blockers.push(blocker('CAD_PARAMETER_ASSUMED',`${at}/parameters/${x.name}`,`${n.nodeId}: ${x.name} ${x.basis==='assumed'?'is assumed':`is ${x.basis}, source not verified`}`));
  }
  // silence is not provenance: a part that declares nothing must not come out cleaner than one that declares its guesses
  if(part&&!part.parameters.length)blockers.push(blocker('CAD_PARAMETER_ASSUMED',`${at}/parameters`,`${n.nodeId}: no parameter declared, so nothing says where its dimensions come from`));
  if(!measure)return void blockers.push(blocker('CAD_MEASURE_NOT_RUN',at,`${n.nodeId}: no measure of file ${n.file.sha256.slice(0,8)}`));
  if(measure.tool.lockSha256!==c.toolLockSha256)return void blockers.push(blocker('CAD_MEASURE_NOT_RUN',at,`${n.nodeId}: measured with another tool lock`));
  if(!part)return;
  compared++;
  for(const p of compareMeasure({...part,nodeId:n.nodeId},measure,c.policy!))refuse(p.code,`${at}/${p.path}`,p.detail);
 });
 return {blockers,refusals,compared};
}
