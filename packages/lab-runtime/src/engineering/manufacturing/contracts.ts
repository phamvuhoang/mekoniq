// R7.1 manufacturing package contracts (spec MKQ-ENG-R7-01): hand-written types that mirror robotics/manufacturing/schemas/*.json, the Ajv validators and the seal.
// The schemas live outside packages/contracts/schemas so the runtime schema hash does not move; nothing the runtime imports reaches this folder.
import {readFileSync} from 'node:fs';
import Ajv,{type ErrorObject} from 'ajv';
import {hashJson} from '../../v2/hash';
import type {Problem} from '../contracts';
import type {BomPrice} from '../../../../contracts/generated/engineering';
import {problem} from '../electrical/contracts';

export type {Problem};
export type Text={vi:string;en:string};
export type R7Source={kind:'assumed'|'quoted'|'measured';locator:string};
export type Sourced<T>={value:T;source:R7Source};
export interface CadNode{nodeId:string;parentNodeId:string|null;partNumber:string;revision:string;qty:number;kind:'make'|'buy'|'assembly';componentDigest:string|null;instanceIds:string[];
 file:{path:string;sha256:string;format:string}|null;material:string|null;process:string|null;supplier:string|null}
export interface CadTreeV1{schemaVersion:1;documentType:'cad-tree';id:string;revision:number;
 origin:{kind:'reference_from_assembly'|'cad_export';tool:string;project:{id:string;revision:number};assemblyDigest:string};nodes:CadNode[];digest:string}
export type Consume={ebomLineId:string}|{ebomLinePrefix:string};
export interface Step{id:string;text:Text;labourMinutes:Sourced<number>}
export interface Subassembly{id:string;label:Text;consumes:Consume[];steps:Step[]}
export interface MbomPlanV1{schemaVersion:1;documentType:'mbom-plan';id:string;revision:number;cadTree:{id:string;revision:number};design:{id:string;revision:number};
 subassemblies:Subassembly[];finalAssembly:Subassembly;realisedBy:{cadNodeId:string;ebomLineId:string}[];knownGaps:{ebomLineId:string;text:Text}[];digest:string}
export interface QuotePolicyV1{schemaVersion:1;documentType:'quote-policy';id:string;revision:number;currency:'VND';labourPerHour:Sourced<number>;overheadFraction:Sourced<number>;
 marginFraction:Sourced<number>;roundTo:number;maxQuoteAgeDays:number;validityDays:number;digest:string}
export interface OptionAdd{componentId:string;componentDigest:string;qty:number;mbomSubassembly:string;price:{amount:number;currency:string;quotedOn:string;documentId:string}|null}
export interface ConfigOptionsV1{schemaVersion:1;documentType:'config-options';id:string;revision:number;baseDesign:{id:string;revision:number};
 options:{id:string;label:Text;remove:{ebomLineId:string;qty:number}[];add:OptionAdd[]}[];digest:string}
export interface EbomLine{ebomLineId:string;origin:'cad'|'electrical'|'option';partNumber:string|null;componentId:string|null;componentDigest:string|null;
 kind:'make'|'buy'|'assembly'|'device'|'connector'|'wire';qty:number;price:BomPrice|null;instanceIds:string[];realises:string|null}
export interface QcItem{templateKey:string;templateRevision:1;group:number;text:Text;measure:'pass_fail'|'value';unit:string|null;lowLimit:number|null;highLimit:number|null;
 limitSource:R7Source|'missing';reference:string|null;instrument:string|null;requiresAttachment:boolean;safety:boolean;status:'open'|'blocked_external'}
export interface QcTemplateV1{schemaVersion:1;documentType:'qc-template';id:string;revision:1;candidateManifestSha256:string;items:QcItem[];digest:string}
export type QuoteLineProblem='PRICE_MISSING'|'CURRENCY_MISMATCH'|'QUOTE_STALE';
export interface QuoteV1{schemaVersion:1;documentType:'manufacturing-quote';date:string;currency:'VND';configuration:{candidateManifestSha256:string;options:string[]};
 delta:{added:{ebomLineId:string;qty:number}[];removed:{ebomLineId:string;qty:number}[]};
 lines:{ebomLineId:string;qty:number;unitPrice:BomPrice|null;problem:QuoteLineProblem|null}[];
 materials:number|null;labour:number;cost:number|null;price:number|null;validUntil:string|null;status:'firm'|'incomplete'|'stale';missingLineIds:string[];digest:string}
export const BLOCKER_CODES=['CAD_TREE_REFERENCE','NO_DOCUMENTED_OPTION','FABRICATION_FILE_MISSING','FABRICATION_FILE_UNCHECKED','CAD_PROVENANCE_MISSING','CAD_PARAMETER_ASSUMED','CAD_MEASURE_NOT_RUN',
 'KNOWN_GAP','CANDIDATE_READINESS_OPEN'] as const;
export interface ManufacturingPackageV1{schemaVersion:1;documentType:'manufacturing-package';status:'draft';hardwareValidated:false;controlAuthority:false;
 manufacturable:boolean;blockers:Problem[];date:string;
 inputs:{candidateManifestSha256:string;bundleDigest:string;designId:string;cadTree:{id:string;revision:number;digest:string};mbom:{id:string;revision:number;digest:string};
  policy:{id:string;revision:number;digest:string};options:{id:string;revision:number;digest:string}|null;fileDigests:Record<string,string>|null;
  /** present only when CAD inputs were given to the build (S-CAD, plan choice P10) */
  cad?:{manifests:{id:string;revision:number;digest:string}[];measures:{fileSha256:string;digest:string}[];policy:{id:string;revision:number;digest:string}|null;toolLockSha256:string|null;sourceDigests:Record<string,string>}};
 files:{path:string;sha256:string;bytes:number}[]}

export {problem};
/** A manufacturing blocker: the package is still written, but `manufacturable` is false. */
export const blocker=(code:typeof BLOCKER_CODES[number],path:string,detail:string):Problem=>({code,path,blocking:false,detail});
export const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;

const ajv=new Ajv({allErrors:true,strict:true});
const NAMES=['cad-tree','mbom-plan','quote-policy','config-options','qc-template','manufacturing-quote','manufacturing-package','cad-export-manifest','cad-measure','cad-intake-policy'] as const;
for(const n of NAMES)ajv.addSchema(JSON.parse(readFileSync(new URL(`../../../../../robotics/manufacturing/schemas/${n}-v1.schema.json`,import.meta.url),'utf8')) as object);

/** SHA-256 of the RFC 8785 canonical JSON without the document's own `digest`. */
export const sealMfg=<T extends {digest:string}>(doc:Omit<T,'digest'>):T=>({...doc,digest:hashJson(doc)} as unknown as T);
export const digestOk=(doc:{digest:string}):boolean=>{const {digest:_,...rest}=doc;void _;return hashJson(rest)===doc.digest;};

const schemaProblems=(errors:ErrorObject[]|null|undefined):Problem[]=>(errors??[]).filter(e=>!['if','anyOf'].includes(e.keyword)).map(e=>{
 const extra=e.keyword==='required'?`/${String(e.params.missingProperty)}`:e.keyword==='additionalProperties'?`/${String(e.params.additionalProperty)}`:'';
 return problem('SCHEMA_INVALID',e.instancePath+extra,e.message??'invalid');
});
const check=(name:typeof NAMES[number],sealed:boolean)=>(doc:unknown):Problem[]=>{
 const v=ajv.getSchema(`mekoniq.${name}.v1`)!;
 if(!v(doc))return schemaProblems(v.errors);
 return sealed&&!digestOk(doc as {digest:string})?[problem('DIGEST_MISMATCH','/digest','digest is not the hash of the document')]:[];
};
export const validateCadTree=check('cad-tree',true),validateMbomPlan=check('mbom-plan',true),validateQuotePolicy=check('quote-policy',true),validateConfigOptions=check('config-options',true),
 validateQcTemplate=check('qc-template',true),validateQuote=check('manufacturing-quote',true),validateManufacturingPackage=check('manufacturing-package',false);
export const validateCadManifest=check('cad-export-manifest',true),validateCadMeasure=check('cad-measure',true),validateCadPolicy=check('cad-intake-policy',true);
