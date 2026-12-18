// SV0 (spec 05, rev 3): the declared links between the safety requirement register and the stop/fault scenarios, and the
// simulation evidence that exists for them. Types only. The rule layer (every file here but view.ts) is pure: no DOM, no clock,
// no file or Git access; the Node layer (scripts/safety-trace-inputs.mts) reads Git and passes the bytes in.
export type Catalog='stop-v1'|'fault-v1';
export const ROLES=['role:project-owner','role:safety-owner'] as const;
export type Role=typeof ROLES[number];
export interface ScenarioRef {catalog:Catalog;caseId:string;definitionDigest:string}
export interface TraceLink {requirementId:string;scenario:ScenarioRef;declarant:Role;declaredOn:string;basis:string}
export interface OutOfScopeDecl {scenario:ScenarioRef;declarant:Role;declaredOn:string;reason:string}
export interface TraceLinksV1 {schemaVersion:1;documentType:'safety-trace-links';id:string;revision:number;
 register:{id:string;revision:number;digest:string};links:TraceLink[];outOfScope:OutOfScopeDecl[]}
export interface TraceProblem {code:string;path:string}
/** Git as data (plan P2). `commits` holds every placed record's sourceCommit; `ancestry` every pair [a,b] where a is a proper ancestor of b, among ancestors of the pin. */
export interface GitFacts {shallow:boolean;pin:string;commits:Record<string,{exists:boolean;ancestorOfPin:boolean}>;ancestry:[string,string][]}
/** Bytes of every file the Node layer read under docs/implementation/evidence/ (plan P4), keyed by repo-relative path; a path absent from the map does not exist at HEAD. */
export interface RecordFiles {files:Record<string,Uint8Array>}
export interface TraceInputs {register:unknown;designs:unknown[];campaigns:Record<Catalog,unknown>;links:unknown;records:RecordFiles;git:GitFacts;
 inputBytes:Record<'register'|'designs'|'campaigns'|'links',Uint8Array[]>}

// ---- output: exactly the key tree of spec §5.6.1 ----
export type Scope='linked'|'out_of_scope'|'review_needed'|'unclassified';
export type Evidence='current'|'stale'|'none'|'invalid'|'not_evaluated';
export type SelectionResult='selected'|'RECORD_INVALID'|'RECORD_AMBIGUOUS'|'RECORD_FORMAT_UNSUPPORTED'|'HISTORY_UNAVAILABLE'|'NO_RECORD';
export type SourceFrom='index'|'campaign-file'|'conflict'|null;
export interface TraceRequirement {id:string;function:string;stopCategory:number|null;gap?:'NO_SCENARIO'|'LINKS_REVIEW_NEEDED'|'TRACE_LINKS_UNREADABLE';
 documents:{id:string;kind:string;revision:string}[];designLinks:{design:string;stopFunction:string}[];
 links:{scenario:ScenarioRef&{currentDigest?:string};declarant:Role;declaredOn:string;basis:string;declared:'declared';review:'none'|'review_needed';reviewCode?:'SCENARIO_CHANGED';
  runnable:'runner_in_source'|'no_runner';runnableCode?:'CATALOG_RUNNER_MISSING';evidence:Evidence;evidenceCodes:string[]}[]}
export interface TraceScenario {catalog:Catalog;caseId:string;definitionDigest:string;scope:Scope;reason?:string;requirementIds:string[];
 outOfScope?:{declarant:Role;declaredOn:string;reason:string;definitionDigest:string}}
export interface TraceReference {code:'TRACE_SIGNAL_SHARED'|'TRACE_DEVICE_NOT_IN_DESIGN';signal?:string;requirementIds:string[];designs:string[];design?:string;requirementId?:string;devices?:string[];note?:'DESIGN_HAS_NO_STOP_FUNCTION_FOR_REQUIREMENT'}
export interface ConsideredRecord {dir:string;candidateId:string|null;sourceCommit:string|null;sourceFrom:SourceFrom;status:string;note?:'NOT_ANCESTOR'}
export interface TraceRecords {result:SelectionResult;reasons:string[];selected?:string;relation?:'at_pin'|'ancestor_of_pin';accepted?:false;candidateId?:string;
 sourceCommit?:string;sourceFrom?:'index'|'campaign-file';files?:{path:string;sha256:string}[];agreeing:string[];considered:ConsideredRecord[];
 unrelatedUnreadableIndexes:string[];indexEntriesNotInGit?:number;limits:string[]}
export interface CaseEvidence {status:string;verdict?:string;invariants:{id:string;result:string}[];limits:string[];issueCodes:string[]}
/** SV-17: when the links file is refused, every link and scope count is replaced by linksState:'unreadable'. */
export interface TraceCounts {requirements:number;scenarios:number;requirementsWithScenario?:number;scenariosLinked?:number;scenariosOutOfScope?:number;
 scenariosReviewNeeded?:number;scenariosUnclassified?:number;links?:number;linksReviewNeeded?:number;
 linksEvidenceCurrent?:number;linksEvidenceStale?:number;linksEvidenceNone?:number;linksEvidenceInvalid?:number;linksState?:'unreadable'}
export interface SafetyTraceV1 {schemaVersion:1;documentType:'safety-trace';requirements:TraceRequirement[];scenarios:TraceScenario[];
 designLinks:{design:string;stopFunction:string;requirementId:string;resolves:'resolved'|'TRACE_REQUIREMENT_UNKNOWN'}[];references:TraceReference[];
 records:Record<Catalog,TraceRecords>;caseEvidence:Record<Catalog,Record<string,CaseEvidence>>;
 unboundDeclarations:{kind:'link'|'outOfScope';path:string;code:string}[];problems:TraceProblem[];counts:TraceCounts;
 inputs:{register:string;designs:string;campaigns:string;links:string;pin:string};limits:string[]}
