// S-SCAN capture documents (plan 04, spec 06): hand-written types that mirror robotics/venue-import/schemas/*.json, the Ajv validators and the seal.
// No gateway module imports this folder: the schemas live outside packages/contracts/schemas, so the runtime schema hash and bundle do not move.
import {readFileSync} from 'node:fs';
import Ajv,{type ErrorObject} from 'ajv';
import {hashJson} from '../../v2/hash';
import type {Problem} from '../../engineering/contracts';
import {problem} from '../../engineering/electrical/contracts';

export type {Problem};
export type Vec2=[number,number];
export type Ref={id:string;revision:number;digest:string};
export interface CaptureManifestV1{schemaVersion:1;documentType:'venue-capture-manifest';id:string;form:'point_cloud'|'parametric';
 files:{path:string;sha256:string;bytes:number}[];
 tool:{name:string;version:string;licence:string;weightsLicence:string};
 capture:{device:string;date:string;operator:string};
 declared:{scale:'metric_sensor'|'metric_model'|'arbitrary';upAxis:'x'|'y'|'z'|'-x'|'-y'|'-z';unit:'m'|'cm'|'mm'|'unitless'};
 generator?:string;digest:string}
export interface SurveyDistance{id:string;label:string;valueM:number;role:'calibration'|'check';answers?:string}
export interface SurveySetV1{schemaVersion:1;documentType:'survey-measurement-set';id:string;revision:number;supersedes:Ref|null;
 instrument:{kind:string;model:string;statedAccuracyMm:number};operator:string;measuredAt:string;distances:SurveyDistance[];digest:string}
export interface CaptureMarksV1{schemaVersion:1;documentType:'venue-capture-marks';id:string;revision:number;supersedes:Ref|null;
 manifest:{id:string;digest:string};survey:Ref;slice:{digest:string};basedOn:Ref;
 pairs:{distanceId:string;a:Vec2;b:Vec2}[];anchors:{id:string;scan:Vec2;venue:Vec2}[];digest:string}
export interface CaptureParametricV1{schemaVersion:1;documentType:'venue-capture-parametric';generator?:string;
 walls:{id:string;a:Vec2;b:Vec2;thickness:number;heightBand:[number,number]}[];openings:{id:string;a:Vec2;b:Vec2;kind:'door'|'gap'}[];
 objects:{id:string;label:string;center:Vec2;size:Vec2;yawRad:number;heightBand:[number,number]}[]}
export interface CaptureRegion{outer:Vec2[];holes:Vec2[][]}
export interface CaptureSliceV1{schemaVersion:1;documentType:'venue-capture-slice';pass:'preview'|'final';manifest:{id:string;digest:string};form:'point_cloud'|'parametric';
 image:{path:string;sha256:string;bytes:number;widthPx:number;heightPx:number};
 grid:{unitsPerPx:number;unit:'scan'|'m';origin:Vec2};
 floor:{point:number[];normal:number[];e1:number[];e2:number[];tiltDeg:number;residualRms:number;floorTol:number}|null;
 band:{low:number;high:number;unit:'scan'|'m';rule:'relative_half_height'|'robot_band_plus_margin'|'parametric'};
 thresholds:{occupiedMinPoints:number;floorMinPoints:number};
 counts:{points:number;floor:number;inBand:number;droppedNonFinite:number;outsideGrid:number};cells:{occupied:number;free:number;unknown:number};
 transform:{scale:number;rotationRad:number;translationM:Vec2}|null;
 coverage:{cellM:number;regions:CaptureRegion[];observedAreaM2:number;outlineAreaM2:number}|null;
 occupiedRuns:[number,number,number][]|null;
 generator:string|null;tool:{name:'mekoniq-venue-capture';version:'1';lockDigest:string};digest:string}

const ajv=new Ajv({allErrors:true,strict:true});
const NAMES=['venue-capture-manifest','survey-measurement-set','venue-capture-parametric','venue-capture-marks','venue-capture-slice','venue-capture-report'] as const;
for(const n of NAMES)ajv.addSchema(JSON.parse(readFileSync(new URL(`../../../../../robotics/venue-import/schemas/${n}-v1.schema.json`,import.meta.url),'utf8')) as object);

/** SHA-256 of the RFC 8785 canonical JSON without the document's own `digest`. */
export const sealCapture=<T extends {digest:string}>(doc:Omit<T,'digest'>):T=>({...doc,digest:hashJson(doc)} as unknown as T);
const digestOk=(doc:{digest:string}):boolean=>{const {digest:_,...rest}=doc;void _;return hashJson(rest)===doc.digest;};
const schemaProblems=(errors:ErrorObject[]|null|undefined):Problem[]=>(errors??[]).filter(e=>!['if','anyOf'].includes(e.keyword)).map(e=>{
 const extra=e.keyword==='required'?`/${String(e.params.missingProperty)}`:e.keyword==='additionalProperties'?`/${String(e.params.additionalProperty)}`:'';
 return problem('SCHEMA_INVALID',e.instancePath+extra,e.message??'invalid');
});
const check=(name:typeof NAMES[number],sealed:boolean)=>(doc:unknown):Problem[]=>{
 const v=ajv.getSchema(`mekoniq.${name}.v1`)!;
 if(!v(doc))return schemaProblems(v.errors);
 return sealed&&!digestOk(doc as {digest:string})?[problem('DIGEST_MISMATCH','/digest','digest is not the hash of the document')]:[];
};
export const validateCaptureManifest=check('venue-capture-manifest',true),validateSurveySet=check('survey-measurement-set',true),validateCaptureMarks=check('venue-capture-marks',true),
 validateCaptureSlice=check('venue-capture-slice',true),validateCaptureReport=check('venue-capture-report',true),validateCaptureParametric=check('venue-capture-parametric',false);
