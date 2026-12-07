import {MEASURED_CUP_NUDGE,MEASURED_GRASP_PROGRAM} from './simulation3d/world-disturbance';
import {exportWebReplay,readReplayInput} from './replay/export';
import type {ReplayManifest} from './replay/reader';
import {GRASP_PROGRAM_IDS} from './perception/grasp-programs';
import {PAYLOAD_EXPERIMENTS} from './simulation3d/payload-experiments';
import {TRAY_EXPERIMENTS} from './simulation3d/tray-experiments';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {lstat,mkdir,opendir,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {admitBackend,defaultCatalog,type CapabilityCatalog,type Access} from './capabilities';
import {DRIVE_FAULTS,validateDriveFaultSchedule} from './control/drive-faults';
import type {FaultScheduleEntry} from './fault-schedule';
import {validateDriveFaultEntryShape} from './control/drive-io';
import {classifyField,validateProjectV2,validateRunRequestV2,validateActionV2,type Issue} from './contracts';
import {collectReadiness,type ReadinessProbe,type NativeReadinessChecks} from './readiness';
import {offeredScenarios,requirementsByBackendSet,resolveBackends,scenarioGroups,scenarioOffered} from './scenario-matrix';
import {createArmTaskRun} from './armtask/runner';
import {sealProgramDraft} from './armtask/taught';
import {readArmCellFixture} from './armtask/fixture';
import {admitArmTaskProject} from './armtask/admission';
import type {ArmTaskReportV1} from './armtask/report';
import {admitArmCellLayout,ARM_CELL_CAPABILITY,ARM_CELL_LIMITS,readArmCellContext,sealArmCellLayout} from './armcell/layout';
import {buildFeasibilityReport} from './armcell/report';
import {REPO_ROOT} from './algorithm/checker';
import {scenarioRegistry} from './scenario-registry';
import {createScenarioRun,type ScenarioRun,type RunManifestInput,type RunProviders} from './scenario-runner';
import {serveRunStream,STREAM_DEFAULTS,type StreamOptions} from './event-stream';
import type {WallClock} from './pace';
import {findReclaim,proofHash,saveReclaim,saveControlEpoch} from './reclaim-store';
import {STOP_FUNCTIONS,validateStopSchedule} from './control/stop-functions';
import {ELECTRICAL_CAPABILITY,ENGINEERING_CAPABILITY,EngineeringError,type EngineeringService,type LockedEngineering} from '../engineering/gateway';
import {BENCH_AMPLITUDES,BENCH_MAX_TICKS,BENCH_SIGNAL_KINDS,BENCH_WHEEL_DIRECTION,SUGGEST_OPTIONS} from './control/bench-signals';
import {benchIdleLease,type BenchCatalog,type BenchInfo} from './control/bench-runner';
import {admitVenue,type VenueSpatialModelV1} from '../venue/contracts';
import {compareFleet} from '../venue/fleet';
import {projectVenueWorld} from '../venue/projection';
import type {RunReport} from './report';
/** R6: venue admission and readiness reports (needs the engineering service for the report). */
export const VENUE_CAPABILITY='venue_readiness_v1';
/** Hooks into the v1 gateway so v2 shares its pairing token, body parser and response helper without importing it. */
export interface V2Deps {
 worldExperiments?:boolean;sourceCommit:string;schemaHash:string;now:()=>number;catalog?:CapabilityCatalog;
 /** Parent directory for per-run journals; each run gets a fresh server-chosen subdirectory. */
 directory:string;
 /** Backends whose execution has been switched on. Schema-only builds enable none, so every run is denied before any backend starts. */
 enabledBackends?:readonly string[];
 pairingValid(token:unknown):boolean;spendPairing():void;same(a:string,b:string):boolean;
 /** Present only when an access key is configured (D55): accepted instead of a pairing code, never spent; its presence switches the pairing limiter on. */
 accessKeyValid?(token:unknown):boolean;
 /** Where the gateway listens, for health; nothing else about the configuration is published. */
 deployment?:{bind:'loopback'|'public'};
 readBody(request:IncomingMessage,limit?:number):Promise<Record<string,unknown>>;send(response:ServerResponse,status:number,data:unknown):void;
 /** SSE timing and the resumable business-event window (tests shorten them). */
 stream?:Partial<StreamOptions>;
 readinessProbes?:Readonly<Record<string,ReadinessProbe>>;
 nativeChecks?:NativeReadinessChecks;
 /** Readiness of portable (portable_python) sets, from portableSimulationFromOptions; native sets never consult it. */
 portableChecks?:NativeReadinessChecks;
 /** Server-owned and dispatched by backend set (navigation2d/readiness.ts): portable sets run IR-SIM, native sets the native factory, anything else is refused. */
 simulationFactory?:(input:RunManifestInput,providers:RunProviders)=>Promise<ScenarioRun>;
 /** Present only when this runtime can admit engineering bundles; its absence is what makes ENGINEERING_CAPABILITY_REQUIRED a hard refusal. */
 engineering?:EngineeringService;
 /** Wall clock of paced steps, handed to every run this gateway opens (tests count its calls); runs default to the real one. */
 wall?:WallClock;
 /** The bench catalog the runtime built at start from its MuJoCo worker root (bench-runner.ts benchCatalog); health lists the entries of the offered bench scenarios. */
 benchInfo?:BenchInfo;benchCatalog?:Partial<BenchCatalog>;
 /** The maturity of each group of each plant (V15, R4-D48): a function of the sources its fixtures declare. Health lists it; no request can change it. */
 modelMaturity?:import('../engineering/maturity').ModelMaturityByPlant;
 /** per bench axis, the digest of the measured configuration (calibrationConfigDigest): what a calibration record is valid for */
 calibrationConfigDigests?:Record<string,string>;
 /** Present only when this runtime can run drive faults (a MuJoCo drive runtime): what a schedule may name for a request, and the switch for `faultCatalog` in health. */
 driveFaultContext?:import('./control/fault-context').DriveFaultContextOf;
 /** The MuJoCo worker root whose fixtures hold arm-cell-v1 (the launcher's --mujoco-worker or its default): a mock arm task reads its cell there, since an exported runtime has no source tree. Absent: the source checkout's. */
 armTaskWorkerRoot?:string;
 /** Present when the launcher named a MuJoCo worker root whose arm model, arm-cell-v1 and coffee-bar-cell-v1 policy read (P13): arm_cell_feasibility_v1 and its route need no engine. */
 armCell?:{workerRoot:string};
}
const COOKIE='mekoniq_lab_session_v2';
// Local demo pairing may only drive simulations and read-only shadow; hil/live belong to native provisioning.
const PAIRING_ACCESS:readonly Access[]=['simulated','shadow'];
const UUID='[0-9a-f-]{36}';
// D55: failed pairings are counted for the whole runtime (a proxy hides client addresses)
const PAIRING_FAILURES=5,PAIRING_WINDOW_MS=60000;
const codesOf=(issues:Issue[])=>[...new Set(issues.map(i=>i.code))];
// the MuJoCo slot is taken: a conflict, as IR-SIM's; the engine could not create the cell: unavailable, not a runtime failure (the Webots codes keep 500)
// an arm task's refusals caused by its request or project are 422 (named one by one: ARM_TASK_REPORT_INVALID, ARM_TASK_RUNNER_REQUIRED and ARM_TASK_SUPPORT_UNKNOWN are server faults and stay 500);
// ARM_SCENE_UNAVAILABLE/INVALID are the project's arm scene (no collision profile, a scene that does not validate)
export const statusOf=(m:string)=>m==='SESSION_REQUIRED'?401:m==='RUN_NOT_FOUND'?404:m==='RECLAIM_READ_ONLY'?403:m==='BACKEND_EXECUTION_DISABLED'?501:m==='RUN_CLOSED'?410:m==='MUJOCO_ARM_CREATE_FAILED'?503:/CONFLICT|^WORLD_TERMINAL$|MISMATCH|ENGINEERING_CLOSURE_MISSING|INVALID_STATE|PAUSED|NOT_PENDING|DURATION_EXCEEDED|^IRSIM_CAPACITY$|^MUJOCO_CAPACITY$|^RECOVERY_(STATE_INVALID|CHECKPOINT_MISSING)$/.test(m)?409:/^(INVALID_|SCENARIO_|BACKEND_|ARM_TASK_(SCOPE_INVALID|ARM_MISSING|PROJECT_NOT_ARM_ONLY|RECEIVER_POINT_MISSING|RECEIVER_OFFSET_OUT_OF_ENVELOPE)$|ARM_SCENE_(UNAVAILABLE|INVALID)$|ACTION_LIMIT|MODE_|FAULT_(SCHEDULE|BACKEND)_UNSUPPORTED$|FAULT_(UNKNOWN|TARGET_INVALID|PARAM_INVALID|OVERLAP|CAMPAIGN_ONLY|SCHEDULE_TOO_LONG|SCHEDULE_INVALID|TRIGGER_INVALID)$)/.test(m)?422:500;
/** The code a refusal message starts with (`CODE` or `CODE: free text`); a message without one is PROJECT_INVALID. */
const leadingCode=(e:unknown)=>/^[A-Z][A-Z0-9_]*/.exec(e instanceof Error?e.message:'')?.[0]??'PROJECT_INVALID';
export function createV2Gateway(deps:V2Deps){
 const catalog=deps.catalog??defaultCatalog,enabled=new Set(deps.enabledBackends??[]);
 // a mock arm task reads arm-cell-v1 from this root (the runner's own default when the launcher names none); read once, so health and readiness refuse ARM-PP01 with a code wherever it is missing
 const armCell=(()=>{try{return readArmCellFixture(deps.armTaskWorkerRoot??join(REPO_ROOT,'robotics/simulation-mujoco'));}catch{return null;}})();
 const armTask={fixtureReasons:armCell?[]:['ARM_CELL_FIXTURE_UNAVAILABLE'],admit:(project:unknown)=>{try{admitArmTaskProject(project,armCell!);return [];}catch(e){return [leadingCode(e)];}}};
 // A1: read once; a root that does not read leaves the capability off and the route answers 501
 const armCellContext=(()=>{if(!deps.armCell)return null;try{return readArmCellContext(deps.armCell.workerRoot);}catch{return null;}})();
 const armTeachAvailable=offeredScenarios(catalog).some(([,scenario])=>scenario.armTask?.teach&&Object.entries(catalog.sets).some(([setId,set])=>{
  if(set.mode==='hardware'||(set.mode==='mock'?!armCell:!deps.simulationFactory))return false;
  const match=resolveBackends(scenario,set.mode,setId,catalog);
  return match.ok&&match.required.every(id=>enabled.has(id))&&admitBackend(set.mode,match.required,catalog,set.access).ok;
 }));
 const sessions=new Map<string,{publicId:string;csrf:string;expiresAt:number}>();
 // Runs are owned by the v2 pairing session that created them; another session sees 404, exactly as for an unknown id.
 const replayReads=new Set<{abort:AbortController;response:ServerResponse;done:Promise<void>}>();let replayReadBytes=0;
 let replayClosing=false;const replayWork=new Map<string,{abort:AbortController;done:Promise<void>;finish():void}>();
 const replayPackages=new Map<string,{runId:string;directory:string;manifest:ReplayManifest}>(),replayPending=new Map<string,number>();
 // Scan/admission and deletion share one short queue; captured materialization never holds it.
 let replayAdmission=Promise.resolve();const replaySerial=<T>(work:()=>Promise<T>)=>{const pending=replayAdmission.then(work);replayAdmission=pending.then(()=>undefined,()=>undefined);return pending;};
 /** Unknown residue has unknown size: refuse new exports, never follow/adopt/delete it. */
 const replayDiskOccupied=async()=>{const root=join(deps.directory,'replay-exports'),known=new Set([...replayPackages.keys(),...replayWork.keys()]),stat=await lstat(root).catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return null;throw Error('REPLAY_RECOVERY_REQUIRED');});if(!stat)return 0;if(stat.isSymbolicLink()||!stat.isDirectory())throw Error('REPLAY_RECOVERY_REQUIRED');try{let count=0;for await(const entry of await opendir(root,{bufferSize:8})){if(entry.isSymbolicLink()||!entry.isDirectory()||!known.has(entry.name))throw Error('REPLAY_RECOVERY_REQUIRED');if(++count>=8)break;}return count;}catch{throw Error('REPLAY_RECOVERY_REQUIRED');}};
 const dropReplayRun=(runId:string)=>replaySerial(async()=>{for(const [key,p]of replayPackages)if(p.runId===runId){await rm(p.directory,{recursive:true,force:true});replayPackages.delete(key);}});
 type Entry={owner:string;readers:Set<string>;controlEpoch:number;run:ScenarioRun;directory:string;readOnly?:boolean;archiving?:boolean;input:RunManifestInput};
 const runs=new Map<string,Entry>();let creating=0;
 const readable=(e:Entry,id:string)=>e.owner===id||e.readers.has(id);
 // Reserve the logical run before selecting an entry: cold reclaim and existing-entry work share one queue.
 const runQueues=new Map<string,Promise<void>>();
 const serialRun=<T>(id:string,work:()=>Promise<T>)=>{const pending=(runQueues.get(id)??Promise.resolve()).then(work),settled=pending.then(()=>undefined,()=>undefined);runQueues.set(id,settled);void settled.then(()=>{if(runQueues.get(id)===settled)runQueues.delete(id);});return pending;};
 // Register steps before their queue microtask, but lend ownership only after that exact
 // reservation executes. Lifecycle work still waits for the complete action and its controls.
 type StepReservation={entry:Entry;ready:Promise<void>;begin():void;active:boolean};
 const steps=new Map<string,StepReservation[]>();
 const serial=<T>(e:Entry,work:()=>Promise<T>)=>serialRun(e.run.id,work);
 const writerView=(e:Entry)=>({runId:e.run.id,sessionId:e.readOnly?null:sessions.get(e.owner)?.publicId??null,controlEpoch:e.controlEpoch});
 const authority=(e:Entry,id:string,epoch:string|undefined,allowReconcile=false)=>{
  const session=sessions.get(id);if(!session||deps.now()>=session.expiresAt)throw Error('SESSION_REQUIRED');
  if(runs.get(e.run.id)!==e||!readable(e,id))throw Error('RUN_NOT_FOUND');
  if(e.archiving||reclaiming.has(e.run.id))throw Error('RUN_ARCHIVE_CONFLICT');
  if(epoch!==undefined&&epoch!==String(e.controlEpoch))throw Error('RUN_WRITER_CONFLICT');
  if(e.readOnly&&e.owner===id&&allowReconcile)return;
  if(e.readOnly&&e.owner===id)throw Error('RECLAIM_READ_ONLY');
  if(e.owner!==id||epoch===undefined&&e.controlEpoch!==0||epoch!==undefined&&epoch!==String(e.controlEpoch))throw Error('RUN_WRITER_CONFLICT');
 };
 // Readiness and creation share cleanup. Concurrent callers wait for the worker to close before probing its slot.
 let expiryCleanup=Promise.resolve();
 const closeFailed=(id:string)=>(e:unknown)=>{process.stderr.write(`lab run ${id} close failed: ${e instanceof Error?e.message:String(e)}\n`);};
 const closeExpiredRuns=()=>expiryCleanup=expiryCleanup.then(async()=>{
  // one run's failed close is reported and never latches the chain: later creates, readiness and close still proceed
  for(const [id,e]of runs){const s=sessions.get(e.owner);if(!s||deps.now()>=s.expiresAt){await serial(e,async()=>{const current=sessions.get(e.owner);if(runs.get(id)!==e||current&&deps.now()<current.expiresAt)return;runs.delete(id);try{await e.run.close();}finally{await dropReplayRun(id);}}).catch(closeFailed(id));}}
 });
 const reclaiming=new Set<string>();
 let pairingFailures:number[]=[];
 const streams=new Set<ServerResponse>(),streamOptions={...STREAM_DEFAULTS,...deps.stream};
 const token=()=>randomBytes(32).toString('base64url');
 const deny=(response:ServerResponse,status:number,error:string,reasonCodes:string[],issues?:Issue[])=>deps.send(response,status,{error,reasonCodes,...issues?{issues}:{}});
 // a bench refused at admission carries the issues INVALID_RUN_REQUEST carries, element for element (one refusal shape for a client)
 const failed=(response:ServerResponse,e:unknown)=>{const m=e instanceof Error?e.message:'RUNTIME_FAILURE',status=statusOf(m.split(':')[0]!),error=status===500&&m!=='SIMULATED_CRASH'?'RUNTIME_FAILURE':m.split(':')[0]!,codes=m.includes(':')?m.split(':')[1]!.split(',').map(c=>c.trim()).filter(c=>/^[A-Z][A-Z0-9_]*$/.test(c)):[]; // free text after the code is never a reason code
  return deny(response,status,error,codes,error==='INVALID_BENCH_REQUEST'?codes.map(code=>({path:'/bench',code,message:'Invalid bench request'})):undefined);};
const engineeringFailed=(response:ServerResponse,e:unknown)=>e instanceof EngineeringError?deny(response,e.status,e.code,e.reasonCodes):failed(response,e);
 const bundleFile=deps.engineering?(digest:string,path:string)=>deps.engineering!.bundleFile(digest,path):undefined;
 // R4.2 bench (V06, V07pre): the envelope (revision 2) a draft is checked against, the closed signal catalog and the bench catalog, so the Lab reads them instead of hardcoding; only where a bench scenario is offered
 const benchHealth=()=>{
  const ids=offeredScenarios(catalog).filter(([,d])=>d.bench).map(([id])=>id),served=deps.benchCatalog;
  return ids.length?{...deps.benchInfo?.tuningEnvelope?{tuningEnvelope:structuredClone(deps.benchInfo.tuningEnvelope)}:{},benchReadiness:{reasonCodes:deps.benchInfo?.reasonCodes??['BENCH_CATALOG_UNAVAILABLE']},benchIdleLease:deps.benchInfo?.idleLease??benchIdleLease(),benchSignals:{kinds:[...BENCH_SIGNAL_KINDS],maxTicks:BENCH_MAX_TICKS,amplitudes:structuredClone(BENCH_AMPLITUDES),suggestOptions:structuredClone(SUGGEST_OPTIONS),wheelDirection:BENCH_WHEEL_DIRECTION},
   ...served?{benchCatalog:Object.fromEntries(ids.filter(id=>Object.hasOwn(served,id)).map(id=>[id,structuredClone(served[id as keyof BenchCatalog])]))}:{}}:{};
 };
 // the run factory of a request: simulation goes to the server's dispatcher; a mock arm task to the arm task runner (its cell from the operator's worker root; nothing of it from the request), any other mock run to the scenario runner
 const factoryOf=(input:RunManifestInput):((input:RunManifestInput,providers:RunProviders)=>Promise<ScenarioRun>)|undefined=>input.mode==='simulation'?deps.simulationFactory:scenarioRegistry.get(input.scenarioId)?.armTask?(i,p)=>createArmTaskRun(i,{...p,...deps.armTaskWorkerRoot?{worldWorkerRoot:deps.armTaskWorkerRoot}:{}}):createScenarioRun;
 const readinessOptions=()=>({catalog,enabledBackends:[...enabled],now:deps.now,probes:deps.readinessProbes,nativeChecks:deps.nativeChecks,portableChecks:deps.portableChecks,armTask});
 const handle=async function handle(request:IncomingMessage,response:ServerResponse,path:string,origin:string|undefined){
  const method=request.method,{send}=deps,sub=path.slice('/lab/v2'.length);
  if(method==='GET'&&sub==='/health')return send(response,200,{
   ...deps.engineering?{engineeringCompilerProfiles:deps.engineering.compilerProfiles}:{},protocolMajor:2,protocolMajors:[1,2],sourceCommit:deps.sourceCommit,schemaHash:deps.schemaHash,
   backends:catalog.backends.map(b=>({id:b.id,modes:b.modes,accesses:b.accesses,installed:b.installed,compatible:b.compatible,reachable:b.reachable,commissioned:b.commissioned,enabled:enabled.has(b.id)&&b.installed,...b.reason?{reason:b.reason}:{}})),
   backendSets:Object.entries(catalog.sets).map(([id,s])=>({id,mode:s.mode,access:s.access,backends:s.backends,...s.execution?{execution:structuredClone(s.execution)}:{}})),scenarioIds:offeredScenarios(catalog).map(([id])=>id),scenarioGroups:scenarioGroups(catalog),scenarioRequirements:Object.fromEntries(offeredScenarios(catalog).map(([id,def])=>[id,{mock:resolveBackends(def,'mock').required,simulation:resolveBackends(def,'simulation').required}])),scenarioRequirementsByBackendSet:requirementsByBackendSet(catalog,{engineering:!!deps.engineering,armCell:!!armCell}),features:{polling:true,sse:true,readiness:true,bearer:true,pacedStep:true,replayExport:{version:1,available:deps.worldExperiments===true,maxVersionsPerRun:2,maxRetainedVersions:8,maxConcurrentExports:2,maxConcurrentDownloads:4,maxDownloadBytes:16*1024*1024,maxPackageBytes:25*1024*1024,backendSetIds:['engineering-mujoco-cell-v1']}},deployment:{bind:deps.deployment?.bind??'loopback'},
   ...deps.engineering&&enabled.has('mujoco_3d')&&catalog.backends.some(b=>b.id==='mujoco_3d'&&b.installed&&b.reachable)?{mobilePayloadExperiments:Object.entries(PAYLOAD_EXPERIMENTS).map(([id,e])=>({id,loadProfileId:e.load,maxLinearMps:e.maxLinearMps,maxAngularRadps:e.maxAngularRadps,calibration:'not_calibrated',requiresNewRun:true})),trayExperiments:Object.entries(TRAY_EXPERIMENTS).map(([id,e])=>({id,loadProfileId:e.load,driveExperimentId:e.driveExperimentId,accelerationPolicy:e.accelerationPolicy,actor:e.actor,comparedWith:e.comparedWith,calibration:'not_calibrated',requiresNewRun:true}))}:{},
   ...deps.worldExperiments?{graspModes:[{id:'fixed_program'},{id:'belief_ground_truth',recoveryPolicyIds:['pick-recovery-v1'],programIds:GRASP_PROGRAM_IDS},{id:'belief_estimated',profileIds:['perception-nominal-v1'],recoveryPolicyIds:['pick-recovery-v1'],programIds:GRASP_PROGRAM_IDS}]}:{},
   ...deps.worldExperiments?{worldExperiments:[{id:'world-nominal-v1',requiresNewRun:true},{id:'world-dock-drift-v1',requiresNewRun:true,cause:'registered_external_impulse'},{id:'world-cup-fall-v1',requiresNewRun:true,cause:'registered_external_impulse'},{id:MEASURED_CUP_NUDGE,requiresNewRun:true,cause:'registered_external_impulse',graspProgramId:MEASURED_GRASP_PROGRAM,graspModes:['belief_ground_truth','belief_estimated']}]}:{},
   ...benchHealth(),
   ...deps.modelMaturity?{modelMaturity:structuredClone(deps.modelMaturity),...deps.calibrationConfigDigests?{calibrationConfigDigests:{...deps.calibrationConfigDigests}}:{}}:{},
   ...deps.driveFaultContext?{faultCatalog:Object.entries(DRIVE_FAULTS).filter(([,f])=>!f.campaignOnly).map(([id,f])=>({id,layer:f.layer,target:f.target,appliedBy:f.appliedBy,params:structuredClone(f.params)}))}:{},
   // a capability is advertised only when the server can execute it now: irsim_navigation_v1 needs the live portable provider and engineering bundles
   capabilities:[...armTeachAvailable?['arm_teach_v1']:[],...deps.worldExperiments?['web_replay_package_v1','sim3d_world_experiments_v1','sim3d_belief_grasp_v1']:[],...deps.engineering?[ENGINEERING_CAPABILITY,VENUE_CAPABILITY]:[],...deps.engineering?.electrical?[ELECTRICAL_CAPABILITY]:[],...deps.engineering&&enabled.has('irsim_2d')&&catalog.backends.some(b=>b.id==='irsim_2d'&&b.installed&&b.reachable)?['irsim_navigation_v1']:[],...deps.engineering&&enabled.has('webots_3d')&&catalog.backends.some(b=>b.id==='webots_3d'&&b.installed&&b.reachable)?['sim3d_navigation_v1']:[],
    // the arm plant needs no engineering bundle: its scene is built from the run's project
    ...enabled.has('webots_arm')&&catalog.backends.some(b=>b.id==='webots_arm'&&b.installed&&b.reachable)?['sim3d_arm_v1']:[],
    ...deps.engineering&&enabled.has('mujoco_3d')&&catalog.backends.some(b=>b.id==='mujoco_3d'&&b.installed&&b.reachable)?['sim3d_mujoco_mobile_v1','sim3d_payload_experiments_v1']:[],
    ...enabled.has('mujoco_arm')&&catalog.backends.some(b=>b.id==='mujoco_arm'&&b.installed&&b.reachable)?['sim3d_arm_contact_v1']:[],...armCellContext?[ARM_CELL_CAPABILITY]:[]],
  });
  if(method==='POST'&&!origin)return deny(response,403,'ORIGIN_REQUIRED',[]);
  if(method==='POST'&&sub==='/sessions'){
   const b=await deps.readBody(request),extra=Object.keys(b).filter(k=>k!=='token');
   // only with an access key (D55); checked after the body so concurrent attempts cannot all pass the gate before one is counted; a valid attempt does not reset the count
   const limited=!!deps.accessKeyValid;
   pairingFailures=pairingFailures.filter(t=>deps.now()-t<PAIRING_WINDOW_MS);
   if(limited&&pairingFailures.length>=PAIRING_FAILURES){response.setHeader('Retry-After',String(Math.max(1,Math.ceil((pairingFailures[0]!+PAIRING_WINDOW_MS-deps.now())/1000))));return deny(response,429,'PAIRING_RATE_LIMITED',[]);}
   if(extra.length){const issues=extra.map(k=>({path:'',code:classifyField(k),message:`Property "${k}" is not allowed`}));return deny(response,422,'INVALID_SESSION_REQUEST',codesOf(issues),issues);}
   const viaKey=!!deps.accessKeyValid?.(b.token);
   if(!viaKey&&!deps.pairingValid(b.token)){if(limited)pairingFailures.push(deps.now());return deny(response,401,'PAIRING_INVALID',[]);}
   for(const [id,s]of sessions)if(deps.now()>=s.expiresAt)sessions.delete(id);
   // single tenant with an access key: whoever holds the key owns the runtime, so a pairing with the key at the cap ends the oldest session (its runs are then handled as
   // runs of an expired session: closed by the next create, reclaimable with their proof). Without a key the cap refuses, as before.
   if(sessions.size>=10){if(!viaKey)return deny(response,429,'SESSION_LIMIT',[]);sessions.delete(sessions.keys().next().value!);}
   if(!viaKey)deps.spendPairing();const id=token(),csrf=token(),publicId=randomUUID();sessions.set(id,{publicId,csrf,expiresAt:deps.now()+3600000});
   response.setHeader('Set-Cookie',`${COOKIE}=${id}; HttpOnly; SameSite=Strict; Path=/lab/v2; Max-Age=3600`);
   // The principal is assigned by the server; nothing in the request can choose it.
   return send(response,201,{csrfToken:csrf,sessionToken:id,sessionId:publicId,principal:{kind:'local_pairing',controlOwner:'lab_simulation',accesses:PAIRING_ACCESS}});
  }
  // D53: the bearer header, when present, is the only credential looked at; otherwise the cookie. Never from the URL.
  const authorization=request.headers.authorization,bearer=authorization!==undefined;
  const presented=bearer?/^Bearer ([A-Za-z0-9_-]{1,200})$/.exec(authorization)?.[1]??'':new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]+)`).exec(request.headers.cookie??'')?.[1]??'';
  let sessionId='';for(const id of sessions.keys())if(presented&&deps.same(presented,id))sessionId=id;
  const session=sessions.get(sessionId);
  if(!session||deps.now()>=session.expiresAt)return deny(response,401,'SESSION_REQUIRED',[]);
  // a bearer session is never attached by the browser on its own, so it carries no CSRF risk
  const csrfValid=()=>bearer||deps.same(String(request.headers['x-csrf-token']??''),session.csrf);
  // A1: the feasibility report of an arm cell layout (pure, no engine); the policy is the server's fixture, the simulated run one this session may read
  if(sub==='/arm-cell/feasibility'){
   if(method!=='POST')return deny(response,405,'METHOD_NOT_ALLOWED',[]);
   if(!csrfValid())return deny(response,403,'CSRF_INVALID',[]);
   if(!armCellContext)return deny(response,501,'ARM_CELL_UNAVAILABLE',[]);
   const body=await deps.readBody(request,ARM_CELL_LIMITS.bytes),extra=Object.keys(body).filter(k=>!['layout','simulatedRunId'].includes(k));
   if(extra.length||!body.layout||typeof body.layout!=='object'||Array.isArray(body.layout)||body.simulatedRunId!==undefined&&typeof body.simulatedRunId!=='string'){
    const issues=extra.map(k=>({path:'',code:classifyField(k),message:`Property "${k}" is not allowed`}));return deny(response,400,'INVALID_ARM_CELL_REQUEST',codesOf(issues),issues);}
   const raw=body.layout as Record<string,unknown>,doc='digest' in raw?raw:sealArmCellLayout(raw as never);
   const admitted=admitArmCellLayout(doc,armCellContext);
   if(!admitted.ok)return deps.send(response,422,{error:'ARM_CELL_REFUSED',reasonCodes:[...new Set(admitted.problems.map(p=>p.code))],problems:admitted.problems});
   let simulated;
   if(body.simulatedRunId!==undefined){
    const e=runs.get(body.simulatedRunId as string);if(!e||!readable(e,sessionId))return deny(response,404,'RUN_NOT_FOUND',[]);
    const armTask=(await e.run.report() as RunReport&{armTask?:ArmTaskReportV1}).armTask;
    if(!armTask)return deny(response,409,'SIMULATED_RUN_MISMATCH',['SIMULATED_RUN_MISMATCH']);
    simulated={report:armTask};
   }
   try{return send(response,200,{layout:admitted.layout,report:buildFeasibilityReport({layout:admitted.layout,...armCellContext,...simulated?{simulated}:{}})});}
   catch(e){const code=leadingCode(e);if(code==='SIMULATED_RUN_MISMATCH')return deny(response,409,code,[code]);throw e;}
  }
  if(sub==='/arm-cell/seal-program-set'){
   if(method!=='POST')return deny(response,405,'METHOD_NOT_ALLOWED',[]);
   if(!csrfValid())return deny(response,403,'CSRF_INVALID',[]);
   if(!armTeachAvailable)return deny(response,400,'ARM_TEACH_CAPABILITY_REQUIRED',['ARM_TEACH_CAPABILITY_REQUIRED']);
   const sealed=sealProgramDraft(await deps.readBody(request,64*1024));
   if(!sealed)return deny(response,400,'INVALID_SEAL_REQUEST',[]);
   return send(response,200,sealed);
  }
  // R6: venue admission (pure: issues and the projected world) and the readiness report of a compiled venue bundle, with the fleet comparison of two (or four) runs this session may read
  const venueRoute=/^\/venue\/(admit|report)$/.exec(sub);
  if(venueRoute){
   if(method!=='POST')return deny(response,405,'METHOD_NOT_ALLOWED',[]);
   if(!csrfValid())return deny(response,403,'CSRF_INVALID',[]);
   if(venueRoute[1]==='admit'){
    const body=await deps.readBody(request,2*1024*1024),extra=Object.keys(body).filter(k=>k!=='venue');
    if(extra.length||!body.venue||typeof body.venue!=='object'){const issues=extra.map(k=>({path:'',code:classifyField(k),message:`Property "${k}" is not allowed`}));return deny(response,422,'INVALID_VENUE_REQUEST',codesOf(issues),issues);}
    const check=admitVenue(body.venue);
    return send(response,200,{ok:check.ok,issues:check.issues,world:check.ok?projectVenueWorld(body.venue as VenueSpatialModelV1).world:null});
   }
   if(!deps.engineering)return deny(response,400,'ENGINEERING_CAPABILITY_REQUIRED',['ENGINEERING_CAPABILITY_REQUIRED']);
   const body=await deps.readBody(request,64*1024),extra=Object.keys(body).filter(k=>!['engineeringRef','robotId','fleet'].includes(k));
   const fleetIds=body.fleet===undefined||body.fleet===null?null:body.fleet as Record<string,unknown>,FLEET_KEYS=['single','double','repeatSingle','repeatDouble'];
   const badFleet=fleetIds!==null&&(typeof fleetIds!=='object'||Object.keys(fleetIds).some(k=>!FLEET_KEYS.includes(k))||typeof fleetIds.single!=='string'||typeof fleetIds.double!=='string'||Object.values(fleetIds).some(v=>typeof v!=='string'));
   if(extra.length||badFleet||!body.engineeringRef||typeof body.robotId!=='string'){const issues=extra.map(k=>({path:'',code:classifyField(k),message:`Property "${k}" is not allowed`}));return deny(response,422,'INVALID_VENUE_REQUEST',codesOf(issues),issues);}
   let fleet=null;
   if(fleetIds){
    const reports:Record<string,RunReport>={};
    for(const [k,id] of Object.entries(fleetIds)){const e=runs.get(id as string);if(!e||!readable(e,sessionId))return deny(response,404,'RUN_NOT_FOUND',[]);reports[k]=await e.run.report() as RunReport;}
    try{fleet=compareFleet(reports.single!,reports.double!,{single:reports.repeatSingle,double:reports.repeatDouble});}catch(e){const code=String((e as Error).message);return deny(response,409,code,[code]);}
   }
   try{return send(response,200,await deps.engineering.venueReport(sessionId,body.engineeringRef,body.robotId,fleet));}catch(e){return engineeringFailed(response,e);}
  }
  const electricalRoute=/^\/engineering\/electrical(?:\/(compare)|\/([0-9a-f]{64})(\/package)?)?$/.exec(sub);
  if(electricalRoute){
   if(!deps.engineering?.electrical)return deny(response,400,'ELECTRICAL_CAPABILITY_REQUIRED',['ELECTRICAL_CAPABILITY_REQUIRED']);
   const [,compare,bundleDigest,asPackage]=electricalRoute;
   if(compare){
    if(method!=='POST')return deny(response,405,'METHOD_NOT_ALLOWED',[]);
    if(!csrfValid())return deny(response,403,'CSRF_INVALID',[]);
    const body=await deps.readBody(request,64*1024),extra=Object.keys(body).filter(k=>k!=='digests');
    if(extra.length){const issues=extra.map(k=>({path:'',code:classifyField(k),message:`Property "${k}" is not allowed`}));return deny(response,422,'INVALID_ELECTRICAL_REQUEST',codesOf(issues),issues);}
    try{return send(response,200,await deps.engineering.compareElectrical(sessionId,body.digests));}catch(e){return engineeringFailed(response,e);}
   }
   if(bundleDigest){
    if(method!=='GET')return deny(response,405,'METHOD_NOT_ALLOWED',[]);
    try{return send(response,200,asPackage?await deps.engineering.packageElectrical(sessionId,bundleDigest):await deps.engineering.readElectrical(sessionId,bundleDigest));}catch(e){return engineeringFailed(response,e);}
   }
   if(method!=='POST')return deny(response,405,'METHOD_NOT_ALLOWED',[]);
   if(!csrfValid())return deny(response,403,'CSRF_INVALID',[]);
   const body=await deps.readBody(request,2*1024*1024),extra=Object.keys(body).filter(k=>!['ref','design'].includes(k));
   if(extra.length||!body.ref||!body.design||typeof body.design!=='object'){const issues=extra.map(k=>({path:'',code:classifyField(k),message:`Property "${k}" is not allowed`}));return deny(response,422,'INVALID_ELECTRICAL_REQUEST',codesOf(issues),issues);}
   try{return send(response,200,await deps.engineering.compileElectrical(sessionId,body.ref,body.design));}catch(e){return engineeringFailed(response,e);}
  }
  const engineeringRoute=/^\/engineering\/(?:(compile|validate)|bundles\/([^/]+)\/manifest|blobs\/([^/]+)|validations\/([^/]+))$/.exec(sub);
  if(engineeringRoute){
   if(!deps.engineering)return deny(response,400,'ENGINEERING_CAPABILITY_REQUIRED',['ENGINEERING_CAPABILITY_REQUIRED']);
   const [,action,manifestDigest,blobDigest,validationDigest]=engineeringRoute;
   if(action==='validate'){
    if(method!=='POST')return deny(response,405,'METHOD_NOT_ALLOWED',[]);
    if(!csrfValid())return deny(response,403,'CSRF_INVALID',[]);
    const body=await deps.readBody(request,64*1024),extra=Object.keys(body).filter(k=>!['engineeringRef','robotId'].includes(k));
    if(extra.length||!body.engineeringRef||typeof body.robotId!=='string'){const issues=extra.map(k=>({path:'',code:classifyField(k),message:`Property "${k}" is not allowed`}));return deny(response,422,'INVALID_ENGINEERING_REQUEST',codesOf(issues),issues);}
    try{return send(response,200,await deps.engineering.validateRobotModel(sessionId,body.engineeringRef,body.robotId));}catch(e){return engineeringFailed(response,e);}
   }
   if(action==='compile'){
    if(method!=='POST')return deny(response,405,'METHOD_NOT_ALLOWED',[]);
    if(!csrfValid())return deny(response,403,'CSRF_INVALID',[]);
    const body=await deps.readBody(request,2*1024*1024),extra=Object.keys(body).filter(k=>k!=='project');
    if(extra.length||!body.project||typeof body.project!=='object'){const issues=extra.map(k=>({path:'',code:classifyField(k),message:`Property "${k}" is not allowed`}));return deny(response,422,'INVALID_ENGINEERING_REQUEST',codesOf(issues),issues);}
    try{return send(response,200,await deps.engineering.compileEngineeringProject(body.project as never,sessionId));}catch(e){return engineeringFailed(response,e);}
   }
   if(method!=='GET')return deny(response,405,'METHOD_NOT_ALLOWED',[]);
   const digest=manifestDigest??blobDigest??validationDigest;
   if(!/^[0-9a-f]{64}$/.test(digest!))return deny(response,404,'NOT_FOUND',[]);
   try{
    if(validationDigest)return send(response,200,await deps.engineering.readValidation(sessionId,validationDigest));
    if(manifestDigest)return send(response,200,await deps.engineering.readManifest(sessionId,manifestDigest));
    const bytes=await deps.engineering.readBlob(sessionId,blobDigest!);
    response.writeHead(200,{'content-type':'application/octet-stream','cache-control':'no-store','x-content-type-options':'nosniff','content-length':bytes.length});
    return void response.end(Buffer.from(bytes));
   }catch(e){return engineeringFailed(response,e);}
  }
  if(sub==='/readiness'){
   const params=new URL(request.url??'/','http://127.0.0.1').searchParams;
   let context:{scenarioId:string;backendSetId:string;project?:unknown;engineering?:{bundleDigest:string;projectDigest:string}};
   let engineeringChecked=false;
   if(method==='GET'){
    if([...params.keys()].some(k=>!['scenarioId','backendSetId'].includes(k))||['scenarioId','backendSetId'].some(k=>params.getAll(k).length!==1||!/^[A-Za-z0-9_.:-]{1,200}$/.test(params.get(k)??'')))return deny(response,400,'INVALID_READINESS_QUERY',[]);
    context={scenarioId:params.get('scenarioId')!,backendSetId:params.get('backendSetId')!};
   }else if(method==='POST'){
    if(!csrfValid())return deny(response,403,'CSRF_INVALID',[]);
    const body=await deps.readBody(request);
    if(params.size||Object.keys(body).some(k=>!['scenarioId','backendSetId','project','engineeringRef'].includes(k))||['scenarioId','backendSetId'].some(k=>typeof body[k]!=='string'||!/^[A-Za-z0-9_.:-]{1,200}$/.test(body[k] as string))||!Object.hasOwn(body,'project')&&!Object.hasOwn(body,'engineeringRef'))return deny(response,400,'INVALID_READINESS_QUERY',[]);
    context={scenarioId:body.scenarioId as string,backendSetId:body.backendSetId as string,project:body.project};
    if(Object.hasOwn(body,'engineeringRef')){
     // the project is the bundle's locked projection; a supplied one can only be checked for equality against it
     if(!deps.engineering)return deny(response,400,'ENGINEERING_CAPABILITY_REQUIRED',['ENGINEERING_CAPABILITY_REQUIRED']);
     try{const locked=await deps.engineering.admitRun(sessionId,body.engineeringRef,context.backendSetId,body.project);context.project=locked.runtimeProjection.project;context.engineering=locked.ref;engineeringChecked=true;}catch(e){return engineeringFailed(response,e);}
    }
   }else return deny(response,405,'METHOD_NOT_ALLOWED',[]);
   const readinessSet=Object.hasOwn(catalog.sets,context.backendSetId)?catalog.sets[context.backendSetId]:undefined;
   if(readinessSet?.scenarioIds&&readinessSet.bundle!==false&&!(method==='POST'&&context.project!==undefined&&engineeringChecked))return deny(response,422,'ENGINEERING_REF_REQUIRED',['ENGINEERING_REF_REQUIRED']);
   await closeExpiredRuns();
   return send(response,200,await collectReadiness(context,readinessOptions()));
  }
  const displayRoute=new RegExp(`^/runs/(${UUID})/world-display(/scene)?$`).exec(sub);
  if(displayRoute){
   const entry=runs.get(displayRoute[1]!);if(!entry||!readable(entry,sessionId))return deny(response,404,'RUN_NOT_FOUND',[]);
   if(method!=='GET'||request.url?.includes('?'))return deny(response,422,'INVALID_WORLD_DISPLAY',[]);
   const read=displayRoute[2]?entry.run.worldDisplayScene:entry.run.worldDisplay;if(!read)return deny(response,422,'WORLD_DISPLAY_UNSUPPORTED',[]);
   try{const value=displayRoute[2]?await entry.run.worldDisplayScene!():await entry.run.worldDisplay!();if(runs.get(displayRoute[1]!)!==entry||!readable(entry,sessionId)||sessions.get(sessionId)!==session||deps.now()>=session.expiresAt)return deny(response,404,'RUN_NOT_FOUND',[]);return send(response,200,value);}catch(e){return (e as Error).message==='WORLD_DISPLAY_UNSUPPORTED'?deny(response,422,'WORLD_DISPLAY_UNSUPPORTED',[]):failed(response,e);}
  }
  // GET /runs/:id/physics/<chunk>: one sealed chunk of a MuJoCo mobile run's physics stream, the bytes its report's physicsEvidence.manifest names (sha256 checked); owner and readers only
  const physicsRoute=new RegExp(`^/runs/(${UUID})/physics/(physics-[0-9]{6}-[0-9a-f]{8}\\.ndjson\\.gz)$`).exec(sub);
  if(physicsRoute){
   const entry=runs.get(physicsRoute[1]!);if(!entry||!readable(entry,sessionId))return deny(response,404,'RUN_NOT_FOUND',[]);
   if(method!=='GET')return deny(response,405,'METHOD_NOT_ALLOWED',[]);if(request.url?.includes('?'))return deny(response,422,'INVALID_PHYSICS_REQUEST',[]);
   if(!entry.run.physicsChunk)return deny(response,409,'PHYSICS_UNSUPPORTED',[]);
   try{const bytes=await entry.run.physicsChunk(physicsRoute[2]!);if(runs.get(physicsRoute[1]!)!==entry||!readable(entry,sessionId)||sessions.get(sessionId)!==session||deps.now()>=session.expiresAt)return deny(response,404,'RUN_NOT_FOUND',[]);
    if(!bytes)return deny(response,404,'PHYSICS_CHUNK_NOT_FOUND',[]);
    response.writeHead(200,{'content-type':'application/octet-stream','cache-control':'no-store','x-content-type-options':'nosniff','content-length':bytes.length});response.end(bytes);return;}catch(e){return failed(response,e);}
  }
  const replayRoute=new RegExp(`^/runs/(${UUID})/replay(?:/([a-f0-9-]{36})(?:/assets/(0|[1-9][0-9]{0,2}))?)?$`).exec(sub);
  if(replayRoute){
   const [,runId,exportId,index]=replayRoute,entry=runs.get(runId!);
   if(!entry||!readable(entry,sessionId))return deny(response,404,'RUN_NOT_FOUND',[]);
   if(new URL(request.url??'/','http://127.0.0.1').searchParams.size)return deny(response,422,'INVALID_REPLAY_REQUEST',[]);
   if(method==='POST'&&!exportId){
    if(entry.owner!==sessionId)return deny(response,409,'RUN_WRITER_CONFLICT',[]);
    if(!csrfValid())return deny(response,403,'CSRF_INVALID',[]);const body=await deps.readBody(request,1024);if(Object.keys(body).length)return deny(response,422,'INVALID_REPLAY_REQUEST',[]);
    if(!entry.run.captureReplay)return deny(response,422,'REPLAY_PROVIDER_UNSUPPORTED',[]);
    if(entry.archiving||reclaiming.has(runId!))return deny(response,409,'RUN_ARCHIVE_CONFLICT',[]);
    const id=randomUUID(),directory=join(deps.directory,'replay-exports',id),abort=new AbortController();let finish!:()=>void;const done=new Promise<void>(resolve=>finish=resolve);
    const refusal=await replaySerial(async()=>{
     if(runs.get(runId!)!==entry||!readable(entry,sessionId))return {status:404,error:'RUN_NOT_FOUND'};
     try{await replayDiskOccupied();}catch{return {status:429,error:'REPLAY_RECOVERY_REQUIRED'};}
     if([...replayPackages.values()].filter(p=>p.runId===runId).length+(replayPending.get(runId!)??0)>=2)return {status:429,error:'REPLAY_VERSION_LIMIT'};
     if(replayClosing||replayWork.size>=2||replayPackages.size+[...replayPending.values()].reduce((n,v)=>n+v,0)>=8)return {status:429,error:'REPLAY_CAPACITY'};
     try{authority(entry,sessionId,request.headers['x-lab-control-epoch'] as string|undefined,entry.readOnly);}catch(e){return {status:statusOf((e as Error).message),error:(e as Error).message};}
     replayPending.set(runId!,1+(replayPending.get(runId!)??0));replayWork.set(id,{abort,done,finish});return null;
    });if(refusal)return deny(response,refusal.status,refusal.error,[]);
    const disconnect=()=>{if(!response.writableFinished)abort.abort();};response.once('close',disconnect);if(response.destroyed||request.aborted)abort.abort();let ownsDirectory=false;
    try{const capture=await entry.run.captureReplay({signal:abort.signal});if(capture.report.manifest.runId!==runId)throw Error('REPLAY_CAPTURE_IDENTITY');abort.signal.throwIfAborted();await mkdir(join(deps.directory,'replay-exports'),{recursive:true,mode:0o700});await mkdir(directory,{mode:0o700});ownsDirectory=true;const manifest=await exportWebReplay(capture,join(directory,'package'),{signal:abort.signal});
     if(replayClosing||runs.get(runId!)!==entry||entry.owner!==sessionId||sessions.get(sessionId)!==session||deps.now()>=session.expiresAt)throw Error('REPLAY_OWNER_CHANGED');replayPackages.set(id,{runId:runId!,directory,manifest});return send(response,201,{exportId:id,manifest});
    }catch(e){if(ownsDirectory)await rm(directory,{recursive:true,force:true});return deny(response,422,'REPLAY_EXPORT_REFUSED',[(e as Error).message.split(':')[0]!]);}finally{response.off('close',disconnect);await replaySerial(async()=>{replayWork.get(id)?.finish();replayWork.delete(id);const n=(replayPending.get(runId!)??1)-1;if(n)replayPending.set(runId!,n);else replayPending.delete(runId!);});}
   }
   const pkg=exportId?replayPackages.get(exportId):undefined;if(!pkg||pkg.runId!==runId)return deny(response,404,'NOT_FOUND',[]);
   if(method==='DELETE'&&index===undefined){if(entry.owner!==sessionId)return deny(response,409,'RUN_WRITER_CONFLICT',[]);if(!csrfValid())return deny(response,403,'CSRF_INVALID',[]);const deleted=await replaySerial(async()=>{if(runs.get(runId!)!==entry||entry.owner!==sessionId||replayPackages.get(exportId!)!==pkg)return false;authority(entry,sessionId,request.headers['x-lab-control-epoch'] as string|undefined,entry.readOnly);await rm(pkg.directory,{recursive:true,force:true});replayPackages.delete(exportId!);return true;});return deleted?send(response,200,{deleted:true}):deny(response,404,'NOT_FOUND',[]);}
   if(method!=='GET')return deny(response,405,'METHOD_NOT_ALLOWED',[]);if(index===undefined)return send(response,200,pkg.manifest);
   const asset=pkg.manifest.assets[Number(index)];if(!asset)return deny(response,404,'NOT_FOUND',[]);
   // Reserve synchronously after private run/version/index admission and before any IO/allocation. No read queue.
   if(replayClosing||replayReads.size>=4||replayReadBytes+asset.bytes>16*1024*1024)return deny(response,429,'REPLAY_READ_CAPACITY',[]);
   const abort=new AbortController();let ioDone=false,responseDone=response.writableFinished||response.destroyed,released=false,finish!:()=>void;const done=new Promise<void>(resolve=>finish=resolve),read={abort,response,done};
   const release=()=>{if(released||!ioDone||!responseDone)return;released=true;response.off('finish',onFinish);response.off('close',onClose);response.off('error',onError);replayReads.delete(read);replayReadBytes-=asset.bytes;finish();};
   const onFinish=()=>{responseDone=true;release();},onClose=()=>{responseDone=true;abort.abort();release();},onError=()=>{abort.abort();response.destroy();};replayReads.add(read);replayReadBytes+=asset.bytes;response.once('finish',onFinish);response.once('close',onClose);response.once('error',onError);if(responseDone)abort.abort();
   try{const bytes=await readReplayInput(join(pkg.directory,'package'),asset.path,asset.bytes,{signal:abort.signal});if(abort.signal.aborted||response.destroyed)return;if(bytes.length!==asset.bytes||createHash('sha256').update(bytes).digest('hex')!==asset.sha256)throw Error('REPLAY_ASSET_HASH');if(runs.get(runId!)!==entry||!readable(entry,sessionId)||sessions.get(sessionId)!==session||deps.now()>=session.expiresAt||replayPackages.get(exportId!)!==pkg)return deny(response,404,'NOT_FOUND',[]);response.writeHead(200,{'content-type':'application/octet-stream','cache-control':'no-store','x-content-type-options':'nosniff','content-length':bytes.length});response.end(bytes);return;}catch{if(!response.destroyed&&!abort.signal.aborted){if(response.headersSent)response.destroy();else return deny(response,422,'REPLAY_ASSET_UNAVAILABLE',[]);}}finally{ioDone=true;release();}

  }
  const route=sub==='/projects/validate'?{allow:'POST',name:'validate'}:sub==='/runs'?{allow:'POST',name:'create'}:undefined;
  // GET /runs/:id/trace: a bench run's drive trace as read back from its chunks ({traces, issues}, 2 axes x 5,010 samples at most), owner and readers only; 409 TRACE_UNSUPPORTED for any other run
  const runRoute=new RegExp(`^/runs/(${UUID})(?:/(actions|report|trace|events|telemetry|reclaim|archive|writer))?$`).exec(sub);
  const runAllow=runRoute?({writer:'POST',actions:'POST',reclaim:'POST',archive:'POST'}as Record<string,string>)[runRoute[2]??'']??'GET':undefined;
  if(!route&&!runRoute)return deny(response,404,'NOT_FOUND',[]);
  if(method!==(route?.allow??runAllow))return deny(response,405,'METHOD_NOT_ALLOWED',[]);
  if(method==='POST'&&!csrfValid())return deny(response,403,'CSRF_INVALID',[]);
  if(route?.name==='validate'){
   const body=await deps.readBody(request);
   // R4 (V08): a body that carries driveFaultSchedule is a schedule check against the catalog and the experiment, not a project
   if(Object.hasOwn(body,'driveFaultSchedule')){
    const keys=Object.keys(body).filter(k=>!['driveFaultSchedule','backendSetId','scenarioId','driveExperimentId'].includes(k)),entries=body.driveFaultSchedule;
    if(keys.length||!Array.isArray(entries)||entries.length>16||typeof body.backendSetId!=='string'||typeof body.scenarioId!=='string'||(body.driveExperimentId!==undefined&&typeof body.driveExperimentId!=='string')||!entries.every(e=>validateDriveFaultEntryShape(e)))return deny(response,422,'INVALID_FAULT_SCHEDULE',['FAULT_SCHEDULE_INVALID']);
    const ctx=await deps.driveFaultContext?.({mode:'simulation',backendSetId:body.backendSetId,scenarioId:body.scenarioId,...body.driveExperimentId?{driveExperimentId:body.driveExperimentId}:{}});
    if(!ctx)return deny(response,422,'FAULT_BACKEND_UNSUPPORTED',['FAULT_BACKEND_UNSUPPORTED']);
    const checked=validateDriveFaultSchedule(entries as FaultScheduleEntry[],{...ctx,campaign:false});
    return checked.ok?send(response,200,{ok:true}):deny(response,422,'INVALID_FAULT_SCHEDULE',checked.reasonCodes);
   }
   const result=validateProjectV2(body);
   return result.ok?send(response,200,{ok:true}):deny(response,422,'INVALID_PROJECT',codesOf(result.issues),result.issues);
  }
  if(route?.name==='create'){
   const result=validateRunRequestV2(await deps.readBody(request));
   if(!result.ok)return deny(response,422,'INVALID_RUN_REQUEST',codesOf(result.issues),result.issues);
   const r=result.value;
   let engineering:LockedEngineering|undefined;
   if(!PAIRING_ACCESS.includes(r.access))return deny(response,403,'CAPABILITY_DENIED',['ACCESS_NOT_GRANTED']);
   if(r.runtimeIdentity.sourceCommit!==deps.sourceCommit||r.runtimeIdentity.schemaHash!==deps.schemaHash)return deny(response,409,'CONTRACT_MISMATCH',['CONTRACT_MISMATCH']);
   if(r.graspProgramId!==undefined&&deps.worldExperiments!==true)return deny(response,422,'GRASP_PROGRAM_UNAVAILABLE',['GRASP_PROGRAM_UNAVAILABLE']);
   if(r.engineeringRef){
     // Engineering never falls back to a preset: no capability, wrong mode or an unauthorised/mismatched bundle is a refusal.
     if(!deps.engineering)return deny(response,400,'ENGINEERING_CAPABILITY_REQUIRED',['ENGINEERING_CAPABILITY_REQUIRED']);
     if(r.mode!=='simulation')return deny(response,422,'ENGINEERING_MODE_INVALID',['MODE_BACKEND_MISMATCH']);
     try{engineering=await deps.engineering.admitRun(sessionId,r.engineeringRef,r.backendSetId,r.project);}catch(e){return engineeringFailed(response,e);}
   }
   // drive faults are checked against what the request's drive runs on before anything is built; the runner checks again against the scene it really runs
   if(r.driveFaultSchedule?.length){
    const ctx=await deps.driveFaultContext?.({mode:r.mode,backendSetId:r.backendSetId,scenarioId:r.scenarioId,...r.driveExperimentId?{driveExperimentId:r.driveExperimentId}:{}});
    if(!ctx)return deny(response,422,'FAULT_BACKEND_UNSUPPORTED',['FAULT_BACKEND_UNSUPPORTED']);
    const checked=validateDriveFaultSchedule(r.driveFaultSchedule as FaultScheduleEntry[],{...ctx,campaign:false});
    if(!checked.ok)return deny(response,422,'INVALID_FAULT_SCHEDULE',checked.reasonCodes);
   }
   // R5 stop requests are checked against the closed function list and the drive's axes before anything is built; the runner checks again against the scene it really runs
   if(r.stopSchedule?.length){
    const ctx=await deps.driveFaultContext?.({mode:r.mode,backendSetId:r.backendSetId,scenarioId:r.scenarioId});
    if(!ctx)return deny(response,422,'STOP_BACKEND_UNSUPPORTED',['STOP_BACKEND_UNSUPPORTED']);
    const checked=validateStopSchedule(r.stopSchedule,{axes:ctx.axes,functions:STOP_FUNCTIONS,missionEndMs:null});
    if(!checked.ok)return deny(response,422,'INVALID_STOP_SCHEDULE',checked.reasonCodes);
   }
   const project=engineering?engineering.runtimeProjection.project:r.project!;
   const set=Object.hasOwn(catalog.sets,r.backendSetId)?catalog.sets[r.backendSetId]:undefined;
   if(!set)return deny(response,422,'BACKEND_UNAVAILABLE',['BACKEND_SET_UNKNOWN']);
   if(set.mode!==r.mode)return deny(response,422,'BACKEND_UNAVAILABLE',['MODE_BACKEND_MISMATCH']);
   // The set's access is server-owned; the claimed (and already granted) access must equal it, so a shadow grant can never carry a hil/live set.
   if(set.access!==r.access)return deny(response,422,'BACKEND_UNAVAILABLE',['ACCESS_MODE_MISMATCH']);
   // engineering sets run a compiled bundle only: no ref means no run, never the caller's raw project
   if(set.scenarioIds&&set.bundle!==false&&!r.engineeringRef)return deny(response,422,'ENGINEERING_REF_REQUIRED',['ENGINEERING_REF_REQUIRED']);
   const scenario=scenarioOffered(r.scenarioId,catalog)?scenarioRegistry.get(r.scenarioId):undefined; // a scenario this runtime does not offer is unknown here
   if(!scenario)return deny(response,422,'SCENARIO_UNSUPPORTED',[]);
   const resolution=r.mode==='hardware'?undefined:resolveBackends(scenario,r.mode,r.backendSetId,catalog);
   if(resolution&&!resolution.ok)return deny(response,422,'BACKEND_UNAVAILABLE',resolution.reasonCodes);
   const required=resolution?resolution.required:set.backends;
   if(!required.every(id=>set.backends.includes(id)))return deny(response,422,'BACKEND_UNAVAILABLE',['SCENARIO_BACKEND_MISSING']);
   const admission=admitBackend(r.mode,required,catalog,r.access);
   if(!admission.ok)return deny(response,422,'BACKEND_UNAVAILABLE',admission.reasonCodes);
   // Contract admission and execution availability are separate; native runs require a server-owned factory.
   if((set.mode!=='mock'&&!(set.mode==='simulation'&&deps.simulationFactory))||!required.every(b=>enabled.has(b)))return deny(response,501,'BACKEND_UNAVAILABLE',['BACKEND_EXECUTION_DISABLED']);
   // Expired sessions free active slots (before readiness: a single-slot provider must not count a run that is already due to close). Their durable checkpoints can later be reclaimed with local ownership proof.
   await closeExpiredRuns();
   const readiness=await collectReadiness({scenarioId:r.scenarioId,backendSetId:r.backendSetId,project,...engineering?{engineering:engineering.ref}:{}},readinessOptions());
   if(!readiness.canStart)return deny(response,422,'BACKEND_UNAVAILABLE',readiness.checks.flatMap(c=>c.reasonCodes));
   if(runs.size+creating>=20)return deny(response,429,'RUN_LIMIT',[]);
   let teachReplay:RunProviders['teachReplay'];
   if(r.armTask?.replayOf){
    const source=runs.get(r.armTask.replayOf.runId);
    if(!source||!readable(source,sessionId)||!scenarioRegistry.get(r.scenarioId)?.armTask?.teach)return deny(response,404,'REPLAY_SOURCE_NOT_FOUND',[]);
    if(!source.run.teachTrace)return deny(response,409,'TEACH_RECORD_INCOMPLETE',[]);
    try{const record=await source.run.teachTrace();if(!record.manifest.coverage.complete)return deny(response,409,'TEACH_RECORD_INCOMPLETE',[]);teachReplay={record};}
    catch(e){return deny(response,409,leadingCode(e),[]);}
    if(runs.get(source.run.id)!==source||!readable(source,sessionId))return deny(response,404,'REPLAY_SOURCE_NOT_FOUND',[]);
   }
   creating++;const directory=join(deps.directory,randomUUID());let run:ScenarioRun|undefined;
   try{
    const input:RunManifestInput={project,...r.bench?{bench:r.bench as unknown as NonNullable<RunManifestInput['bench']>}:{},scenarioId:r.scenarioId,scenarioRevision:r.scenarioRevision,seed:r.seed,mode:r.mode,access:r.access,backendSetId:r.backendSetId,sourceCommit:deps.sourceCommit,...r.worldExperimentId?{worldExperimentId:r.worldExperimentId}:{},...r.driveExperimentId?{driveExperimentId:r.driveExperimentId}:{},...r.graspMode?{graspMode:r.graspMode}:{},...r.perceptionProfileId?{perceptionProfileId:r.perceptionProfileId}:{},...r.recoveryPolicyId?{recoveryPolicyId:r.recoveryPolicyId}:{},...r.graspProgramId?{graspProgramId:r.graspProgramId}:{},...r.driveFaultSchedule?.length?{driveFaultSchedule:r.driveFaultSchedule as FaultScheduleEntry[]}:{},...r.stopSchedule?.length?{stopSchedule:r.stopSchedule}:{},...r.armTask?{armTask:{...r.armTask.receiverOffsetM?{receiverOffsetM:[...r.armTask.receiverOffsetM] as [number,number,number]}:{},...r.armTask.replayOf?{replayOf:r.armTask.replayOf}:{}}}:{},...engineering?{engineering}:{}};
    run=await factoryOf(input)!(input,{directory,...teachReplay?{teachReplay}:{},catalog,enabledBackends:[...enabled],...deps.wall?{wall:deps.wall}:{},...engineering?{assets:engineering.runtimeProjection.assets as never,bundleFile}:{}});
    const reclaimToken=token();await saveReclaim(directory,{runId:run.id,proofHash:proofHash(reclaimToken),schemaHash:deps.schemaHash,input});
    // the run → bundle association is durable before the client hears about the run
    if(engineering)await deps.engineering!.bindRun(run.id,engineering.ref);
    const view=await run.snapshot();const entry:Entry={owner:sessionId,readers:new Set(),controlEpoch:0,run,directory,input};runs.set(run.id,entry);return send(response,201,{...view,reclaimToken,writer:writerView(entry)});
   }catch(e){await run?.close().catch(()=>{});if(r.mode==='mock')await rm(directory,{recursive:true,force:true});return failed(response,e);}
   finally{creating--;}
  }
  const entry=runs.get(runRoute![1]!),kind=runRoute![2];
  if(kind==='writer'){
   if(!entry||!readable(entry,sessionId))return deny(response,404,'RUN_NOT_FOUND',[]);
   const b=await deps.readBody(request,1024);
   if(Object.keys(b).sort().join(',')!=='controlEpoch,operation,recipientSessionId'||!['grant_read','transfer'].includes(String(b.operation))||typeof b.recipientSessionId!=='string'||!Number.isSafeInteger(b.controlEpoch)||Number(b.controlEpoch)<0)return deny(response,422,'INVALID_WRITER_REQUEST',[]);
   try{return await serial(entry,async()=>{
    if(entry.readOnly)throw Error('RUN_WRITER_CONFLICT');if(request.headers['x-lab-control-epoch']!==undefined&&request.headers['x-lab-control-epoch']!==String(entry.controlEpoch))throw Error('RUN_WRITER_CONFLICT');authority(entry,sessionId,String(b.controlEpoch));
    const recipient=[...sessions].find(([,s])=>s.publicId===b.recipientSessionId&&deps.now()<s.expiresAt);
    if(!recipient)return deny(response,422,'INVALID_WRITER_RECIPIENT',[]);
    if(b.operation==='transfer'){
     if(recipient[0]===entry.owner)return deny(response,422,'INVALID_WRITER_RECIPIENT',[]);
     await saveControlEpoch(entry.directory,entry.controlEpoch+1);
     // Session expiry during persistence cannot confer control; no response is published until it is rechecked.
     authority(entry,sessionId,String(b.controlEpoch));entry.controlEpoch++;if(deps.now()>=recipient[1].expiresAt||sessions.get(recipient[0])!==recipient[1])return deny(response,422,'INVALID_WRITER_RECIPIENT',[]);
     entry.readers.add(entry.owner);entry.owner=recipient[0];
    }else entry.readers.add(recipient[0]);
    return send(response,200,{writer:writerView(entry)});
   });}catch(e){return failed(response,e);}
  }
  if(kind==='reclaim'){
   const body=await deps.readBody(request),id=runRoute![1]!;
   if(Object.keys(body).some(k=>k!=='proof')||typeof body.proof!=='string'||body.proof.length>200)return deny(response,422,'INVALID_RECLAIM',[]);
   const proof=body.proof;
   return serialRun(id,async()=>{
   const entry=runs.get(id),stored=await findReclaim(deps.directory,id);
   if(!stored||!deps.same(proofHash(proof),stored.record.proofHash))return deny(response,404,'RUN_NOT_FOUND',[]);
   if(stored.record.schemaHash!==deps.schemaHash||stored.record.input.sourceCommit!==deps.sourceCommit)return deny(response,409,'CONTRACT_MISMATCH',['CONTRACT_MISMATCH']);
   if(reclaiming.has(id)||entry?.archiving)return deny(response,409,'RECLAIM_CONFLICT',[]);
   if(!entry&&runs.size+creating>=20)return deny(response,429,'RUN_LIMIT',[]);
   if(sessions.get(sessionId)!==session||deps.now()>=session.expiresAt)return deny(response,401,'SESSION_REQUIRED',[]);
   const currentSession=()=>{if(sessions.get(sessionId)!==session||deps.now()>=session.expiresAt)throw Error('SESSION_REQUIRED');};
   reclaiming.add(id);if(!entry)creating++;let reopened:ScenarioRun|undefined;
   try{
    const factory=factoryOf(stored.record.input);if(!factory)throw new Error('BACKEND_EXECUTION_DISABLED');
    const locked=stored.record.input.engineering;
    const run=entry?.run??(reopened=await factory(stored.record.input,{directory:stored.directory,reclaimOnly:true,catalog,enabledBackends:[...enabled],...deps.wall?{wall:deps.wall}:{},...locked?{assets:locked.runtimeProjection.assets as never}:{}}));
    currentSession();
    // a verified proof restores read access to this run's bundle for the new session; it never confers control
    if(locked&&deps.engineering)await deps.engineering.grantRun(sessionId,locked.ref);
    currentSession();
    const closure=locked&&deps.engineering?await deps.engineering.verifyClosure(locked.ref.bundleDigest):null;
    currentSession();
    const view=await run.holdForReclaim();
    // A successful hold is irreversible: preserve the owner/readers but expose its
    // reconcile-only safety state even when the requesting session has expired.
    if(entry)entry.readOnly=true;currentSession();
    const epoch=Math.max(entry?.controlEpoch??0,stored.record.controlEpoch??0)+1;await saveControlEpoch(stored.directory,epoch);
    // Persistence is monotonic even if authorization expires during fsync. Keep the
    // existing owner/readers, but synchronize its fence before refusing publication.
    if(entry)entry.controlEpoch=epoch;currentSession();
    if(entry){entry.owner=sessionId;entry.readOnly=true;entry.readers.clear();entry.controlEpoch=epoch;entry.input=stored.record.input;}else runs.set(id,{owner:sessionId,readers:new Set(),controlEpoch:epoch,run,directory:stored.directory,readOnly:true,input:stored.record.input});
    // Only the proof-protected record supplies reset/evidence inputs; the caller cannot substitute a project or seed.
    return send(response,200,{...view,writer:writerView(runs.get(id)!),controlAccess:view.controlAccess??'view_reconcile',lockedInput:structuredClone(stored.record.input),...closure?{engineeringClosure:{status:closure.length?'missing':'ok',problems:closure}}:{}});
   }catch(e){await reopened?.close().catch(()=>{});return failed(response,e);}finally{reclaiming.delete(id);if(!entry)creating--;}
   });
  }
  if(kind==='actions'){
   const action=validateActionV2(await deps.readBody(request));
   if(!action.ok)return deny(response,422,'INVALID_ACTION',codesOf(action.issues),action.issues);
   if(!entry||!readable(entry,sessionId))return deny(response,404,'RUN_NOT_FOUND',[]);
   if(entry.archiving||reclaiming.has(runRoute![1]!))return deny(response,409,'RUN_ARCHIVE_CONFLICT',[]);
   if(entry.readOnly&&action.value.kind!=='reconcile')return deny(response,403,'RECLAIM_READ_ONLY',['VIEW_RECONCILE_ONLY']);
   const checkAuthority=()=>authority(entry,sessionId,request.headers['x-lab-control-epoch'] as string|undefined,action.value.kind==='reconcile');
   const beforeExecute=async()=>{
    checkAuthority();if(action.value.kind!=='start'&&action.value.kind!=='resume')return;
    // the bundle a run was created from must still be whole before any motion is started or resumed
    if(entry.input.engineering&&deps.engineering&&(await deps.engineering.verifyClosure(entry.input.engineering.ref.bundleDigest)).length)throw new Error('ENGINEERING_CLOSURE_MISSING');
    const readiness=await collectReadiness({scenarioId:entry.input.scenarioId,backendSetId:entry.input.backendSetId,project:entry.input.project,...entry.input.engineering?{engineering:entry.input.engineering.ref}:{},runId:entry.run.id},readinessOptions());
    if(!readiness.canStart)throw new Error(`BACKEND_UNAVAILABLE:${readiness.checks.flatMap(c=>c.reasonCodes).join(',')}`);
    checkAuthority();
   };
   let step:StepReservation|undefined;
   if(action.value.kind==='step'&&entry.run.controlDuringStep){
    let begin!:()=>void;step={entry,ready:new Promise<void>(resolve=>begin=resolve),begin:()=>begin(),active:false};
    const pending=steps.get(entry.run.id)??[];pending.push(step);steps.set(entry.run.id,pending);
   }
   try{
    const reservation=steps.get(entry.run.id)?.[0];
    if((action.value.kind==='pause'||action.value.kind==='cancel')&&reservation?.entry===entry){
     checkAuthority();await reservation.ready;checkAuthority();
     // No await between the active reservation check and the runner's atomic step check/enqueue.
     // A late arrival after the runner drained its step falls back to the ordinary reservation.
     const control=reservation.active&&steps.get(entry.run.id)?.[0]===reservation?entry.run.controlDuringStep?.(action.value,beforeExecute):undefined;
     if(control)return send(response,200,{...await control,writer:writerView(entry)});
    }
    return await serial(entry,async()=>{
     checkAuthority();if(step)step.active=true;
     const pending=entry.run.action(action.value,beforeExecute);step?.begin();
     return send(response,200,{...await pending,writer:writerView(entry)});
    });
   }catch(e){return failed(response,e);}
   finally{if(step){step.active=false;step.begin();const pending=steps.get(entry.run.id)!.filter(s=>s!==step);if(pending.length)steps.set(entry.run.id,pending);else steps.delete(entry.run.id);}}
  }
  if(!entry||!readable(entry,sessionId))return deny(response,404,'RUN_NOT_FOUND',[]);
  if(kind==='archive'){
   if(entry.owner!==sessionId)return deny(response,409,'RUN_WRITER_CONFLICT',[]);
   const body=await deps.readBody(request);if(Object.keys(body).length)return deny(response,422,'INVALID_ARCHIVE',[]);
   if(entry.archiving||reclaiming.has(runRoute![1]!))return deny(response,409,'RUN_ARCHIVE_CONFLICT',[]);
   return serial(entry,async()=>{try{authority(entry,sessionId,request.headers['x-lab-control-epoch'] as string|undefined,entry.readOnly); }catch(e){return failed(response,e);}
   entry.archiving=true;
   try{
    const report=await entry.run.report(),view=await entry.run.snapshot();
    await writeFile(join(entry.directory,`archive-${view.run.runRevision}.json`),JSON.stringify(report),{mode:0o600,flag:'wx'}).catch(e=>{if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;});
    await entry.run.close();runs.delete(entry.run.id);await dropReplayRun(entry.run.id);return send(response,200,{archived:true,runId:entry.run.id,eventCursor:view.run.eventCursor});
   }catch(e){entry.archiving=false;return failed(response,e);}});
  }
  if(kind==='events'||kind==='telemetry'){streams.add(response);return serveRunStream(kind,entry.run,request,response,streamOptions,new URL(request.url??'/','http://127.0.0.1'),()=>streams.delete(response),()=>sessions.get(sessionId)===session&&deps.now()<session.expiresAt&&runs.get(entry.run.id)===entry&&readable(entry,sessionId)&&!entry.archiving);}
  if(kind==='trace'&&!entry.run.trace&&!entry.run.teachTrace)return deny(response,409,'TRACE_UNSUPPORTED',[]);
  try{const snap=kind?null:await entry.run.snapshot(),value=snap?{...snap,writer:writerView(entry),...entry.readOnly?{controlAccess:snap.controlAccess??'view_reconcile'}:{}}:kind==='trace'?await (entry.run.teachTrace?entry.run.teachTrace():entry.run.trace!()):{...await entry.run.report(),schemaHash:deps.schemaHash,protocolMajor:2};if(runs.get(entry.run.id)!==entry||!readable(entry,sessionId)||sessions.get(sessionId)!==session||deps.now()>=session.expiresAt)return deny(response,404,'RUN_NOT_FOUND',[]);return send(response,200,value);}catch(e){return failed(response,e);}
 };
 return Object.assign(handle,{
  /** Ends open SSE connections so the HTTP server can close. */
  endStreams(){for(const r of streams)r.end();streams.clear();},
  beginClose(){replayClosing=true;for(const read of replayReads){read.abort.abort();read.response.destroy();}for(const work of replayWork.values())work.abort.abort();},
  close:async()=>{replayClosing=true;for(const read of replayReads){read.abort.abort();read.response.destroy();}await Promise.all([...replayReads].map(r=>r.done));for(const work of replayWork.values())work.abort.abort();await Promise.all([...replayWork.values()].map(w=>w.done));await expiryCleanup;
   // every run close settles (and is logged) first; failures are rethrown so a caller never records a broken close as completed
   const ids:string[]=[],errors:unknown[]=[];await Promise.allSettled([...runs].map(([id,x])=>x.run.close().catch(e=>{closeFailed(id)(e);ids.push(id);errors.push(e);})));runs.clear();for(const p of replayPackages.values())await rm(p.directory,{recursive:true,force:true});replayPackages.clear();
   if(errors.length)throw new AggregateError(errors,`LAB_RUN_CLOSE_FAILED: ${ids.join(',')}`);}});
}
