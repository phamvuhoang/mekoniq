// The arm task runner (A0 spec §6.3, T-D03, T-D28, plan P12): one ScenarioRun for a scenario with armTask, on the mock plant (mock-arm) or the MuJoCo xArm 6 (arm-only set). It keeps a prop ledger and a
// job ledger and, per tick: decides at tick T (maxTicks, then the next job: sent once as a CellCommand, a place only after the receiver is ready), sends the step to T+1 with the props it feeds and
// collects, and reads the plant's observation of T+1 into the ledger, the station-frame handoff stream, the running job's outcome (jobOutcome on the plant's evidence and the live receipt) and the
// telemetry. The first failed, unknown or never-sendable job ends the run (needs_attention) and skips the rest. No resend, no reset, no execution checkpoint. Actions, receipts by actionId,
// expectedRevision, pace and the serialized queue follow control/bench-runner.ts. Time is the tick (TICK_MS); nothing reads the wall clock except a paced step's own delay.
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import type {CellCommand,CellExecutionState} from '../../../../cell-adapters/src/contract';
import {loadOracleProfile,REPO_ROOT} from '../algorithm/checker';
import {worldHash} from '../assets';
import {instantiateBackends} from '../backend-registry';
import {defaultCatalog,MUJOCO_ARM} from '../capabilities';
import {TICK_MS} from '../clock';
import {validateActionV2,type LabProjectV2} from '../contracts';
import {composePose,invertPose} from '../frames';
import {hashJson} from '../hash';
import {XARM6_SI} from '../models/arm-kinematics';
import type {ArmCellSceneV1} from '../navigation2d/contracts';
import type {IRSimWorkerClient,SpawnOptions} from '../navigation2d/worker-client';
import {awaitTick,realWall,type PaceAnchor} from '../pace';
import {PRNG} from '../random';
import type {Attention,RunReport} from '../report';
import {resolveBackends} from '../scenario-matrix';
import {ARM_TASK_LIMITS,checkScenario,scenarioHash,scenarioRegistry,type ArmTaskDefinition,type ScenarioDefinition} from '../scenario-registry';
import type {RunManifestInput,RunProviders,RunView,ScenarioRun} from '../scenario-runner';
import {fromStation,toStation} from '../simulation3d/handoff-interface';
import {restingInsideMargin,scoreHandoff,type HandoffTickSample} from '../simulation3d/handoff-score';
import type {MujocoRuntimeOptions} from '../simulation3d/mujoco';
import {PLACE_CLEAR_M} from '../simulation3d/mujoco-arm-ports';
import {TelemetryRecorder} from '../telemetry';
import {projectSamples} from '../twin-projection';
import {admitArmTaskProject,admitReceiverOffset,buildArmTaskScene,type ArmTaskRoles} from './admission';
import {readArmCellFixture,type ArmCellFixture,type ReceiverStandin} from './fixture';
import {ArmTaskPlantLost,armProgramHash,armTaskProgramSet,mockArmTaskPlant,mujocoArmTaskPlant,type ArmTaskObservation,type ArmTaskPlant} from './plant';
import {checkProgramSet,toArmProgramSet,type ArmProgramSetV1} from './taught';
import {buildArmTaskReport,programOutcome,jobOutcome,pendingJob,type ArmJobRecord,type ArmJobStatus,type ArmTaskReportV1} from './report';

import {replayTeachRecord,type ReplayResult} from './replay';
import {openTeachRecord,readTeachRecord,teachState} from './teach-record';
import {TeachSession,readTeachPolicy,isTeachAction,type TeachView} from './teach';
import {hostLeaseClock} from '../control/bench-runner';

type V3=[number,number,number];
export interface ArmTaskView {teach?:TeachView;jobs:{jobId:string;program:string;propId:string;status:'pending'|'running'|ArmJobStatus;reasonCode:string|null}[];
 receiver:{present:boolean;ready:boolean;offsetM:V3;envelope:'inside'|'outside_envelope'};props:{propId:string;at:'absent'|'support'|'held'|'receiver'|'collected'}[];armLatched:boolean}
/** `runtime`, `spawn`: the operator's MuJoCo options and a protocol double (never request fields). `outsideEnvelope`: campaign only, lets an offset outside the envelope through.
 * `mockPlant`: test only (as RunProviders.coffeePorts), the mock plant factory; the gateway never sets it. */
export interface ArmTaskProviders extends RunProviders {teachRecordBudgetBytes?:number;runtime?:MujocoRuntimeOptions;spawn?:(o:SpawnOptions)=>Promise<IRSimWorkerClient>;/** chỉ campaign: cho độ dời ngoài phong bì */outsideEnvelope?:true;mockPlant?:typeof mockArmTaskPlant}
type Job=ArmJobRecord&{notBeforeTick:number;waitFrom:number|null;liftFromZ:number|null};
type Prop={propId:string;supportId:string;atTick:number;at:ArmTaskView['props'][number]['at']};
interface Setup {input:RunManifestInput;providers:ArmTaskProviders;scenario:ScenarioDefinition;task:ArmTaskDefinition;cell:ArmCellFixture;project:LabProjectV2;roles:ArmTaskRoles;scene:ArmCellSceneV1;standin:ReceiverStandin;
 offset:{offsetM:V3;envelope:'inside'|'outside_envelope'};plantId:'mock_arm'|'mujoco_arm';backends:{id:string;version:string;model:string;dynamics:boolean}[]}

export async function createArmTaskRun(input:RunManifestInput,providers:ArmTaskProviders):Promise<ScenarioRun>{
 const registered=(providers.scenarios??scenarioRegistry).get(input.scenarioId);if(!registered)throw new Error('SCENARIO_UNSUPPORTED');
 if(input.armTask?.replayOf&&(!registered.armTask?.teach||input.armTask.replayOf.runId!==providers.teachReplay?.record.manifest.identity.runId))throw Error('REPLAY_SOURCE_NOT_FOUND');
 if(registered.armTask?.teach&&(input.access!=='simulated'||!['mock','simulation'].includes(input.mode)))throw Error('TEACH_SIMULATION_ONLY');
 if(!registered.armTask||[input.bench,input.graspProgramId,input.graspMode,input.worldExperimentId,input.driveExperimentId,input.driveFaultSchedule,input.stopSchedule,input.engineering].some(x=>x!==undefined))throw new Error('ARM_TASK_SCOPE_INVALID');
 const catalog=providers.catalog??defaultCatalog,resolved=resolveBackends(registered,input.mode as 'mock'|'simulation',input.backendSetId,catalog);
 if(!resolved.ok)throw new Error(resolved.reasonCodes[0]);
 const backends=instantiateBackends(input.backendSetId,catalog,providers.enabledBackends??[],resolved.required);
 if(input.mode!==backends.mode||input.access!==backends.access)throw new Error('MODE_BACKEND_MISMATCH');
 const scenario=structuredClone(registered);checkScenario(scenario);if(scenario.revision!==input.scenarioRevision)throw new Error('SCENARIO_REVISION_MISMATCH');
 if(!Number.isSafeInteger(input.seed)||input.seed<0||input.seed>0xffffffff)throw new Error('INVALID_SEED');
 // no execution checkpoint, as a bench: a reclaimed process cannot resume an arm it no longer drives
 if(providers.reclaimOnly)throw new Error('RECOVERY_CHECKPOINT_MISSING');
 const plantId=resolved.required[0]===MUJOCO_ARM.id?'mujoco_arm' as const:'mock_arm' as const;
 if(plantId==='mujoco_arm'&&!providers.runtime)throw new Error('BACKEND_EXECUTION_DISABLED');
 const cell=readArmCellFixture(providers.runtime?.workerRoot??providers.worldWorkerRoot??join(REPO_ROOT,'robotics/simulation-mujoco'));
 const offset=admitReceiverOffset(input.armTask?.receiverOffsetM??[0,0,0],cell.handoff,providers.outsideEnvelope===true);
 const {project,roles}=admitArmTaskProject(input.project,cell),task=scenario.armTask!;
 const {scene,standin}=buildArmTaskScene(project,cell,task,input.seed,roles,offset.offsetM,providers.runtime);
 const dir=providers.directory;await mkdir(dir,{recursive:true,mode:0o700});if((await readdir(dir)).length)throw new Error('RECOVERY_CHECKPOINT_MISSING');
 return new ArmTaskRun(randomUUID(),{input,providers,scenario,task,cell,project,roles,scene,standin,offset,plantId,backends:backends.descriptors.map(d=>({...d}))});
}

class ArmTaskRun implements ScenarioRun {
 readonly telemetry=new TelemetryRecorder(20000,'arm task plant (mock: commanded state; MuJoCo: engine observations), station frame carried to the map');
 private queue:Promise<unknown>=Promise.resolve();
 private plant:ArmTaskPlant|undefined;
 private pace:PaceAnchor|null=null;
 private st={tick:0,started:false,paused:false,cancelled:false,reclaimed:false,closed:false,done:false,completed:false,revision:0,seq:0,contacts:0,attention:[] as Attention[],
  receipts:{} as Record<string,{hash:string;view:RunView}>,obs:null as ArmTaskObservation|null};
 private teach?:TeachSession;private releaseLease?:()=>void;private deadline=0;
 private replay?:ReturnType<typeof replayTeachRecord>;
 private replayResult?:ReplayResult;private replayEnding=false;
 private recorder?:Awaited<ReturnType<typeof openTeachRecord>>;
 private sealed?:NonNullable<ArmTaskReportV1['teach']>;
 teachTrace?:()=>ReturnType<typeof readTeachRecord>;
 private renewLease(){
  if(!this.teach||!this.live())return;
  this.releaseLease?.();const ms=this.teach.policy.idleLeaseMs.value;this.deadline=hostLeaseClock.now()+ms;
  this.releaseLease=hostLeaseClock.schedule(()=>{void this.serial(()=>this.checkLease());},ms);
 }
 private async checkLease(){
  if(this.teach&&this.live()&&hostLeaseClock.now()>=this.deadline){this.st.revision++;await this.end('TEACH_IDLE_EXPIRED',{subjectId:this.id,tick:this.st.tick});}
 }
 private taughtSteps=new Map<string,ArmProgramSetV1['programs'][string]['steps']>();
 private jobs:Job[];private props:Prop[];private stream:HandoffTickSample[]=[];private codes=new Map<string,string[]>();
 private programs;private programsDigest:string;private oracle;private readyAt:number;
 constructor(readonly id:string,private x:Setup){
  const o=loadOracleProfile().profile.mujocoArm;if(!o)throw new Error('ARM_ORACLE_PROFILE_MISSING');this.oracle=o;
  // the program set the plant will run (plant.ts): the mock grips by event (no contact block), MuJoCo by contact with the operator's physics
  const set=armTaskProgramSet(x.plantId==='mujoco_arm'?{...x.cell,physics:{...x.cell.physics,...x.providers.runtime?.physicsOverride}}:x.cell,o);if(x.plantId==='mock_arm')delete set.contact;
  this.programs=set;this.programsDigest=hashJson(set);
  this.jobs=x.task.jobs.map(j=>({...pendingJob(j,armProgramHash(set,j.program)),notBeforeTick:j.notBeforeTick,waitFrom:null,liftFromZ:null}));
  this.props=x.task.feeds.map(f=>({propId:f.propId,supportId:f.supportId,atTick:f.atTick,at:'absent'}));
  // the first observed tick is 1: the scorer counts atRest.holdTicks present samples from max(presentFromTick,1)
  this.readyAt=Math.max(x.task.receiver.presentFromTick,1)+x.cell.handoff.receiver.atRest.holdTicks-1;
 }
 private serial<T>(work:()=>Promise<T>):Promise<T>{const p=this.queue.then(work);this.queue=p.catch(()=>{});return p;}
 private live(){return !!this.plant&&this.st.started&&!this.st.done;}
 private present(t:number){return t>=this.x.task.receiver.presentFromTick;}
 /** receiver_ready as the runner gives it (spec 7.3): present since presentFromTick and atRest.holdTicks ticks have passed; a static stand-in is at rest. */
 private ready(t:number){return t>=this.readyAt;}
 pulse(){return {tick:this.st.tick,paused:this.st.paused,runRevision:this.st.revision};}
 journal(){return this.serial(async()=>{if(this.st.closed)throw new Error('RUN_CLOSED');return [];});}
 snapshot(){return this.serial(async()=>{if(this.st.closed)throw new Error('RUN_CLOSED');return this.view();});}
 start(){return this.snapshot().then(v=>this.action({actionId:'start',expectedRevision:v.run.runRevision,kind:'start',payload:{}}));}
 action(a:unknown,beforeExecute?:()=>Promise<void>){return this.serial(()=>this.execute(a,beforeExecute));}
 report(){return this.serial(async()=>this.buildReport());}
 close(){return this.serial(async()=>{if(this.st.closed)return;this.st.closed=true;await this.end('RUN_CLOSED');});}
 holdForReclaim(){return this.serial(async()=>{
  const s=this.st;if(s.closed)throw new Error('RUN_CLOSED');
  if(!s.reclaimed){s.paused=true;if(this.live())await this.end('RECLAIMED',{subjectId:this.running()?.jobId??this.id,tick:s.tick});s.reclaimed=true;s.revision++;}
  return this.view();
 });}

 private running(){return this.jobs.find(j=>j.status==='running');}
 private view():RunView{
  const s=this.st,x=this.x,status:RunView['run']['status']=s.reclaimed||s.attention.length?'needs_attention':!s.started?'ready':s.cancelled?'cancelled':s.completed?'completed':s.paused?'paused':'running';
  return {run:{schemaVersion:2,id:this.id,mode:x.input.mode as 'mock'|'simulation',access:'simulated',backendSetId:x.input.backendSetId,backends:x.backends.map(b=>b.id),status,runRevision:s.revision,eventCursor:null,
   telemetryCursor:this.telemetry.cursor(),fidelity:x.plantId==='mujoco_arm'?'physics_sim':'modeled',ageMs:0,sourceCommit:x.input.sourceCommit,scenarioId:x.scenario.id,scenarioRevision:x.scenario.revision,seed:x.input.seed},
   tick:s.tick,simTimeNs:String(BigInt(s.tick)*BigInt(TICK_MS)*1_000_000n),model:x.plantId==='mujoco_arm'?'mujoco_arm_contact':'mock_kinematic',entities:[],workload:[],awaiting:[],attention:structuredClone(s.attention),served:'0',coffee:null,
   armTask:{jobs:this.jobs.map(j=>({jobId:j.jobId,program:j.program,propId:j.propId,status:j.status,reasonCode:j.reasonCode})),
    receiver:{present:this.present(s.tick),ready:this.ready(s.tick),offsetM:[...x.offset.offsetM],envelope:x.offset.envelope},props:this.props.map(p=>({propId:p.propId,at:p.at})),
    ...this.teach?{teach:this.teach.view(s.obs)}:{},armLatched:this.plant?.arm.state.stop?.latched===true},...s.reclaimed?{controlAccess:'view_reconcile' as const}:{}};
 }
 private async execute(raw:unknown,beforeExecute?:()=>Promise<void>):Promise<RunView>{
  const s=this.st;if(s.closed)throw new Error('RUN_CLOSED');await this.checkLease();
  const checked=validateActionV2(raw);if(!checked.ok){if(this.teach&&checked.issues[0]?.code==='TAUGHT_LIMIT')this.teach.reject(String((raw as {actionId?:unknown}).actionId??''),s.tick,'TAUGHT_LIMIT');throw new Error('INVALID_ACTION');}
  const a=checked.value,hash=hashJson(a),old=s.receipts[a.actionId],p=a.payload as {ticks?:number;pace?:{factor:number}};
  if(old){if(old.hash!==hash)throw new Error('ACTION_CONFLICT');return structuredClone(old.view);}
  if(Object.keys(s.receipts).length>=10000)throw new Error('ACTION_LIMIT');
  if(a.expectedRevision!==s.revision)throw new Error('REVISION_CONFLICT');
  if(s.reclaimed)throw new Error('INVALID_STATE:RECLAIM_READ_ONLY');
  const teachCommand=isTeachAction(a.kind)||['injectFault','reconcile'].includes(a.kind);
  if(this.x.input.armTask?.replayOf&&teachCommand)throw Error('INVALID_STATE:TEACH_REPLAY_READ_ONLY');
  if(isTeachAction(a.kind)&&!this.x.task.teach)throw Error('INVALID_STATE:TEACH_NOT_TEACH_RUN');
  if(!(teachCommand&&this.x.task.teach)&&!['start','step','pause','resume','cancel'].includes(a.kind))throw new Error('INVALID_STATE:ARM_TASK_ACTION_UNSUPPORTED');
  if(a.kind==='start'&&(s.started||s.done)||a.kind!=='start'&&!s.started)throw new Error('INVALID_STATE');
  if(a.kind!=='start'&&!this.live())throw new Error('INVALID_STATE:RUN_FINISHED');
  if(a.kind==='pause'&&s.paused||a.kind==='resume'&&!s.paused)throw new Error('INVALID_STATE');
  if(a.kind==='step'&&s.paused)throw new Error('RUN_PAUSED');
  await beforeExecute?.();
  if(a.kind==='start'){
   // a plant that did not come up is not retried: the run needs a person (no second worker for this run)
   try{await this.openPlant();}catch(e){s.done=true;s.attention.push({reason:'PLANT_START_FAILED',subjectId:(e as Error).message.slice(0,200),tick:s.tick});s.revision++;await this.plant?.close('START_FAILED').catch(()=>{});throw e;}
   s.started=true;this.record();
  }else if(a.kind==='runTaught'){await this.runTaught(a.actionId,a.payload.programSet,a.payload.program);}
  else if(teachCommand){this.teach!.action(a,s.tick);}
  else if(a.kind==='pause'){s.paused=true;this.pace=null;}
  else if(a.kind==='resume'){s.paused=false;this.pace=null;}
  else if(a.kind==='cancel'){s.cancelled=true;await this.end('RUN_CANCELLED');this.record();}
  else{if(!p.pace)this.pace=null;for(let i=0;i<p.ticks!;i++){if(p.pace)this.pace=await awaitTick(this.x.providers.wall??realWall,this.pace,s.tick,p.pace.factor);if(!await this.tick())break;}}
  this.renewLease();s.revision++;const view=this.view();s.receipts[a.actionId]={hash,view};return structuredClone(view);
 }
 private async openPlant(){
  const x=this.x,s=this.st,iface=x.cell.handoff,c=x.standin.support;
  const teachPolicy=x.task.teach?readTeachPolicy(x.providers.runtime?.workerRoot??x.providers.worldWorkerRoot??join(REPO_ROOT,'robotics/simulation-mujoco')):undefined;
  const ctx={...teachPolicy?{teachGripRadiusM:teachPolicy.taught.mockGripRadiusM.value}:{},runId:this.id,armId:x.roles.armId,directory:x.providers.directory,seed:x.input.seed,receiverPresent:()=>this.present(s.tick+1),
   // the plant recognises the release itself: the held prop rests on the stand-in inside the margin, the pads no longer holding it (spec §6.3)
   releaseObservation:(o:ArmTaskObservation)=>{const id=this.plant?.arm.state.holding,p=id?o.props.find(q=>q.propId===id):undefined;if(!id||!p)return undefined;
    return {propId:id,valid:this.present(o.tick)&&restingInsideMargin(iface,[c.centerM[0],c.centerM[1]],{xyzM:p.xyzStationM,onReceiver:p.restingOn===c.id,held:o.heldPropIds.includes(id)})};}};
  this.plant=x.plantId==='mujoco_arm'?await mujocoArmTaskPlant(x.cell,x.scene,x.standin,x.providers.runtime!,ctx,x.providers.spawn):(x.providers.mockPlant??mockArmTaskPlant)(x.cell,x.standin,ctx);
  if(teachPolicy){
   this.teach=new TeachSession(this.plant,teachPolicy,[0,x.cell.physics.gripper.openingMaxM],x.roles.armId);
   const dir=join(x.providers.directory,'teach-record');
   const identity={runId:this.id,scenario:{id:x.scenario.id as 'ARM-TEACH01'|'MJ-ARM-TEACH01',revision:x.scenario.revision,hash:scenarioHash(x.scenario)},seed:x.input.seed,fixture:{id:x.cell.cell.id,revision:x.cell.cell.revision},policyDigest:teachPolicy.digest,sceneDigest:x.scene.sceneDigest,plant:{id:this.plant.id,engineVersion:this.plant.engineVersion},platform:process.platform+'-'+process.arch};
   const initial={q:[...this.plant.arm.state.q],gripperOpeningM:x.cell.physics.gripper.openingMaxM,props:[]};
   if(x.input.armTask?.replayOf&&x.providers.teachReplay){
    const stepRaw=this.plant.stepRaw?.bind(this.plant);if(!stepRaw)throw Error('REPLAY_PLANT_UNAVAILABLE');
    this.replay=replayTeachRecord({...x.providers.teachReplay,identity,initial,plant:{stepRaw},endingAfterTick:()=>{this.replayEnding=true;}});
   }else{
    this.recorder=await openTeachRecord(dir,identity,initial,{maxBytes:Math.min(teachPolicy.record.maxBytes.value,x.providers.teachRecordBudgetBytes??Infinity),chunkTicks:teachPolicy.record.chunkTicks.value});
    this.teachTrace=async()=>{if(!this.sealed)throw Error('TEACH_RECORD_INCOMPLETE');return readTeachRecord(dir,{allowIncomplete:true});};
   }
  }
  if(hashJson(this.plant.programs)!==this.programsDigest)throw new Error('PLANT_START_FAILED:ARM_PROGRAMS_MISMATCH');
  this.plant.adapter.observe(r=>{if(r.observation)this.codes.set(r.observation.commandId,[...r.observation.reasonCodes]);});
 }

 // ---- one tick -------------------------------------------------------------------------------------------------------------------------------------------
 /** Decisions at T, the step to T+1, its observation. False once the run ended. */
 private async tick():Promise<boolean>{
  const s=this.st,T=s.tick,x=this.x,task=x.task,plant=this.plant!;
  if(this.replay){let n=await this.replay.next();
   if(!n.done){s.obs=n.value;s.tick=n.value.tick;this.record();if(!this.replayEnding)return true;n=await this.replay.next();}
   if(n.done){this.replayResult=n.value;s.completed=n.value.match;await this.end(n.value.match?'RUN_COMPLETED':'REPLAY_DIVERGED',n.value.match?undefined:{subjectId:this.id,tick:s.tick});return false;}
   throw Error('REPLAY_TERMINAL_MISSING');
  }
  if(T>=x.scenario.maxTicks){await this.end('ARM_TASK_MAX_TICKS',{subjectId:(this.running()??this.jobs.find(j=>j.status==='pending'))?.jobId??this.id,tick:T});return false;}
  if(this.teach){await this.checkLease();if(s.done)return false;this.teach.beforeTick(T);}
  if(!await this.dispatch(T))return false;
  const placements:{propId:string;xyzStationM:V3|null}[]=[];
  // collect: the tick right after the prop's place completed (the stand-in leaves with it, the tray is empty for the next cycle)
  for(const p of this.props)if(task.receiver.collect&&p.at==='receiver'&&this.jobs.some(j=>(j.program==='cup-place'||this.taughtSteps.get(j.jobId)?.some(s=>s.action==='release'))&&j.propId===p.propId&&j.status==='completed')){placements.push({propId:p.propId,xyzStationM:null});p.at='collected';}
  // P12: a prop is fed only onto a free support, with the gripper empty and no job running
  for(const p of this.props)if(p.at==='absent'&&T+1>=p.atTick&&this.feedable(p.supportId)){placements.push({propId:p.propId,xyzStationM:this.feedAt(p.supportId)});p.at='support';}
  const contact=!!plant.programs.contact,openM=plant.programs.contact?.openM??x.cell.physics.gripper.openingMaxM,commanded=plant.arm.state.gripperCommandM??openM;
  let o:ArmTaskObservation;
  try{o=await plant.step(placements);}
  catch(e){const code=e instanceof ArmTaskPlantLost?e.code:'PLANT_STEP_FAILED';await this.end(code,{subjectId:this.running()?.jobId??this.id,tick:T+1});return false;}
  const previous=s.obs?.q??plant.programs.waypoints.home!;
  s.tick=o.tick;s.obs=o;
  if(this.recorder&&this.teach){
   const targets=o.applied??{q:[...o.q],gripperOpeningM:o.gripperOpeningM??openM},last=this.teach.view(o).lastCommand;
   try{await this.recorder.append({tick:o.tick,targets,placements,command:last?{actionId:last.actionId,kind:last.kind}:null,state:teachState(o,previous,openM)});}
   catch(e){await this.end((e as Error).message,{subjectId:this.id,tick:o.tick});return false;}
  }
  s.contacts+=o.collisionIds.length;
  for(const p of o.props){const q=this.props.find(x=>x.propId===p.propId);if(!q||q.at==='collected')continue;q.at=o.heldPropIds.includes(p.propId)?'held':p.restingOn===x.standin.support.id?'receiver':p.restingOn!==null?'support':q.at;}
  // the contact plant sent `commanded` to make this tick (a world record carries the command that produced it); the mock's opening is its commanded state after the tick
  this.stream.push(this.sample(o,contact?commanded>=openM-1e-9:o.gripperOpeningM!==null&&o.gripperOpeningM>=openM-1e-9));
  const j=this.running();
  if(j){const r=await plant.adapter.reconcile(j.commandId!);if(r.status!=='running'&&r.status!=='accepted'&&!this.settle(j,r)){await this.end(j.reasonCode!,{subjectId:j.jobId,tick:j.endedTick!});this.record();return false;}}
  if(!this.teach&&this.jobs.every(j=>j.status==='completed')&&!this.props.some(p=>task.receiver.collect&&p.at==='receiver')){s.completed=true;await this.end('RUN_COMPLETED');this.record();return false;}
  this.record();return true;
 }
 private feedable(supportId:string){
  const o=this.st.obs;
  return !this.running()&&!this.props.some(p=>p.at==='support'&&p.supportId===supportId)&&!o?.props.some(p=>p.restingOn===supportId)&&!o?.heldPropIds.length&&this.plant!.arm.state.holding===null;
 }
 /** Station frame: the support's top centre, the cup's half height and the placement clearance above it (MJ-BV01's 1 mm; the mock counts a cup within 5 mm as resting). */
 private feedAt(supportId:string):V3{
  const x=this.x,sup=x.scene.supports.find(s=>s.id===supportId)!,inBase=composePose(invertPose(x.scene.arm.baseInMap),{position:sup.centerM,quaternionXyzw:[0,0,0,1]}).position;
  const c=toStation(x.standin.mount,inBase);return [c[0],c[1],c[2]+sup.sizeM[2]!/2+x.cell.layout.cup.heightM/2+PLACE_CLEAR_M];
 }
 /** The next job at T: sent once if it may be; a place waits for the receiver (RECEIVER_NOT_READY after waitTicks, nothing sent), a place with no completed pick of its prop is never sent. False once the run ended. */
 private async dispatch(T:number):Promise<boolean>{
  const s=this.st,x=this.x,k=this.jobs.findIndex(j=>j.status==='pending'),j=this.jobs[k];
  if(!j||this.running()||k>0&&this.jobs[k-1]!.status!=='completed'||T<j.notBeforeTick)return true;
  const prop=this.props.find(p=>p.propId===j.propId)!;
  if(j.program==='cup-place'){
   if(!this.jobs.some(p=>p.program==='cup-pick'&&p.propId===j.propId&&p.status==='completed')){j.status='skipped';j.reasonCode='ARM_TASK_PICK_NOT_COMPLETED';await this.end(j.reasonCode,{subjectId:j.jobId,tick:T});return false;}
   if(!this.ready(T)){j.waitFrom??=T;if(T-j.waitFrom<x.task.receiver.waitTicks)return true;
    Object.assign(j,{status:'failed',reasonCode:'RECEIVER_NOT_READY',endedTick:T});await this.end('RECEIVER_NOT_READY',{subjectId:j.jobId,tick:T});return false;}
  }else if(prop.at!=='support'||!s.obs?.props.some(p=>p.propId===j.propId&&p.restingOn===prop.supportId))return true;
  return this.sendJob(j,T);
 }
 private async runTaught(actionId:string,doc:ArmProgramSetV1,program:string){
  const t=this.teach!,arm=t.plant.arm,st=arm.state,x=this.x,tick=this.st.tick;
  const reject=(code:string,detail?:string)=>t.reject(actionId,tick,code,detail);
  if(arm.jogActive()||this.running()||st.stop?.latched||st.stop?.reconcileRequired)return reject('TAUGHT_START_NOT_AT_REST');
  if(st.programs.some(p=>p.state==='unknown'))return reject('ARM_RECONCILE_REQUIRED');
  if(st.holding!==null||this.st.obs?.heldPropIds.length)return reject('TAUGHT_GRIPPER_NOT_EMPTY');
  if(this.jobs.length>=ARM_TASK_LIMITS.jobs)return reject('TAUGHT_LIMIT','jobs');
  const c=x.standin.support,inside=(q:readonly number[])=>restingInsideMargin(x.cell.handoff,c.centerM,{xyzM:toStation(x.standin.mount,q),onReceiver:true,held:false});
  const problems=checkProgramSet(doc,t.context(),this.programs,program,x.cell.cell,inside);if(problems[0])return reject(problems[0].code,problems[0].path+' '+problems[0].detail);
  const set=toArmProgramSet(doc,this.programs);arm.loadPrograms(set);
  const jobId='taught-'+(this.jobs.length+1),propId=this.props.find(p=>p.at==='support')?.propId??this.props[0]!.propId;
  const j={...pendingJob({jobId,program,propId},armProgramHash(set,program)),notBeforeTick:tick,waitFrom:null,liftFromZ:null};
  this.jobs.push(j);this.taughtSteps.set(jobId,doc.programs[program]!.steps);
  await this.sendJob(j,tick);t.markProgram(actionId,tick);
 }
 private async sendJob(j:Job,T:number){
  const x=this.x,s=this.st;
  const payload={jobId:j.jobId},cmd:CellCommand={commandId:`${this.id}:${j.jobId}`,runId:this.id,deviceId:x.roles.armId,controlEpoch:1,expiresAt:new Date(x.scenario.maxTicks*TICK_MS).toISOString(),
   recipeRevision:null,programRef:{id:j.program,hash:j.programHash},capability:'start_job',payloadHash:hashJson(payload),payload};
  j.commandId=cmd.commandId;j.liftFromZ=s.obs?.props.find(p=>p.propId===j.propId)?.xyzStationM[2]??null;
  const a=await this.plant!.adapter.execute(cmd).catch(()=>({accepted:false,unknown:true,reason:'COMMAND_ACK_LOST'}));
  if(!a.accepted){Object.assign(j,{status:a.unknown?'unknown':'failed',reasonCode:a.reason??(a.unknown?'COMMAND_ACK_LOST':'COMMAND_REFUSED'),endedTick:T});await this.end(j.reasonCode!,{subjectId:j.jobId,tick:T});return false;}
  j.status='running';j.acceptedTick=T;return true;
 }
 /** The running job's outcome from its plant state (and, for a place, the receipt scored on the stream so far), with its evidence; true when it completed. */
 private settle(j:Job,r:CellExecutionState):boolean{
  const s=this.st,x=this.x,o=s.obs,e=r.evidence as Record<string,unknown>,c=x.standin.support;
  const steps=this.taughtSteps.get(j.jobId),grip=steps?.some(s=>s.action==='grip')??(j.program==='cup-pick'),release=steps?.some(s=>s.action==='release')??(j.program==='cup-place');
  const receipt=release?scoreHandoff(x.cell.handoff,this.stream).handoffs.filter(h=>h.propId===j.propId&&(!steps||(h.steps.place??-1)>=(j.acceptedTick??0))).at(-1)??null:null;
  const reasons=this.codes.get(j.commandId!)??[],out=steps?programOutcome(steps,r,reasons,receipt):jobOutcome(j.program as 'cup-pick'|'cup-place',r,reasons,receipt),end=o?.tick??s.tick,p=o?.props.find(q=>q.propId===j.propId);
  Object.assign(j,out,{endedTick:end,ticks:j.acceptedTick===null?null:end-j.acceptedTick,seconds:j.acceptedTick===null?null:(end-j.acceptedTick)*TICK_MS/1000});
  if(grip&&e.objectPresent!==undefined)j.grip={openingM:o?.gripperOpeningM??null,objectPresent:e.objectPresent===true,liftM:p&&j.liftFromZ!==null?p.xyzStationM[2]-j.liftFromZ:null,maxSlipM:typeof e.maxSlipM==='number'?e.maxSlipM:null};
  if(release&&e.released===true){
   const measured=(clause:string)=>receipt?.clauses.find(q=>q.clause===clause&&q.status==='pass')?.measured??null,rel=receipt?.steps.release_observed??null;
   j.place={restingOn:p?.restingOn??null,insideMargin:!!p&&restingInsideMargin(x.cell.handoff,[c.centerM[0],c.centerM[1]],{xyzM:p.xyzStationM,onReceiver:p.restingOn===c.id,held:!!o?.heldPropIds.includes(j.propId)}),
    relativeMps:measured('giver.relativeSpeed'),holdTicks:rel===null||rel>end?null:end-rel+1,offsetFromStationM:p?Math.hypot(p.xyzStationM[0],p.xyzStationM[1]):null};
  }
  return out.status==='completed';
 }
 /** The run ends once: the plant is closed with `reason` (a running program becomes unknown with it: nothing is released), the running job takes that outcome, every job never sent is skipped. */
 private async end(reason:string,attention?:{subjectId:string;tick:number}){
  const s=this.st;if(s.done||!this.plant&&!s.started){s.done=true;return;}
  this.releaseLease?.();this.teach?.close();s.done=true;if(attention)s.attention.push({reason,...attention});
  await this.plant?.close(reason).catch(()=>{});
  if(this.recorder&&this.teach){const m=await this.recorder.close(reason);if(!m.coverage.complete&&!s.attention.some(a=>a.reason===m.terminalReason))s.attention.push({subjectId:this.id,tick:s.tick,reason:m.terminalReason});this.sealed={policyDigest:this.teach.policy.digest,record:{manifestSha256:createHash('sha256').update(JSON.stringify(m)).digest('hex'),ticks:m.coverage.lastTick,stateDigest:m.stateDigest,complete:m.coverage.complete}};}
  const j=this.running();if(j)this.settle(j,await this.plant!.adapter.reconcile(j.commandId!).catch(():CellExecutionState=>({status:'unknown',evidence:{stopReason:reason}})));
  for(const x of this.jobs)if(x.status==='pending')x.status='skipped';
 }
 private sample(o:ArmTaskObservation,commandedOpen:boolean):HandoffTickSample{
  const c=this.x.standin.support,home=this.plant!.programs.waypoints[this.x.cell.handoff.giver.withdrawal.at(-1)!]!,tol=this.oracle.reachTolRad;
  return {tick:o.tick,receiver:this.present(o.tick)?{centerXyM:[c.centerM[0],c.centerM[1]],yawRad:0,topZM:c.centerM[2]+c.sizeM[2]/2,linearMps:0,angularRadps:0}:null,
   gripper:{commandedOpen,heldPropIds:[...o.heldPropIds]},armAtWithdrawalEnd:o.q.every((q,i)=>Math.abs(q-home[i]!)<=tol),
   props:o.props.map(p=>({propId:p.propId,xyzM:[...p.xyzStationM] as V3,onReceiver:p.restingOn===c.id}))};
 }
 /** Telemetry of this tick (projectSamples): the arm and the props in the map frame; sim time only. */
 private record(){
  const s=this.st,x=this.x,plant=this.plant;if(!plant)return;
  const ns=String(BigInt(s.tick)*BigInt(TICK_MS)*1_000_000n),base=x.scene.arm.baseInMap,o=s.obs;
  const props=(o?.props??[]).filter(p=>this.props.find(q=>q.propId===p.propId)?.at!=='collected').map(p=>({propId:p.propId,positionM:[...composePose(base,{position:fromStation(x.standin.mount,p.xyzStationM),quaternionXyzw:[0,0,0,1]}).position] as V3,restingOn:p.restingOn,held:o!.heldPropIds.includes(p.propId)}));
  this.telemetry.record(projectSamples({runId:this.id,seq:String(++s.seq),simTimeNs:ns,nowMs:s.tick*TICK_MS,robots:[],armTask:{armId:x.roles.armId,providerId:x.plantId,arm:plant.arm.state,props}},ns));
 }

 // ---- report ---------------------------------------------------------------------------------------------------------------------------------------------
 private armTaskReport():ArmTaskReportV1{
  const s=this.st,x=this.x,t=this.plant?.arm.state.tracking,iface=x.cell.handoff;
  return buildArmTaskReport({...this.replayResult?{replay:this.replayResult}:{},...this.sealed?{teach:this.sealed}:{},runId:this.id,scenario:{id:x.scenario.id,revision:x.scenario.revision,hash:scenarioHash(x.scenario)},seed:x.input.seed,
   plant:{id:x.plantId,engineVersion:x.plantId==='mujoco_arm'?x.providers.runtime!.engineVersion:null,grip:x.plantId==='mujoco_arm'?'contact':'commanded_mock'},
   identity:{sceneDigest:x.scene.sceneDigest,programsDigest:this.programsDigest,handoffInterfaceDigest:iface.digest,fixture:{id:x.cell.cell.id,revision:x.cell.cell.revision}},
   receiver:{offsetM:[...x.offset.offsetM],envelope:x.offset.envelope,presentFromTick:x.task.receiver.presentFromTick,readyTick:s.tick>=this.readyAt?this.readyAt:null},
   jobs:this.jobs.map(({notBeforeTick:_n,waitFrom:_w,liftFromZ:_l,...j})=>structuredClone(j)),
   tracking:t&&t.samples>0?{peakRad:[...t.peakRad],rmsRad:t.sumSq.map(v=>Math.sqrt(v/t.samples))}:null,
   collisions:{disallowedContacts:s.contacts,sweepHits:this.plant?.arm.state.collision?.evidence?.intervals.filter(i=>!i.result.ok).length??0},handoffs:scoreHandoff(iface,this.stream).handoffs});
 }
 private buildReport():RunReport&{armTask:ArmTaskReportV1}{
  const s=this.st,x=this.x;if(s.closed)throw new Error('RUN_CLOSED');
  const v=this.view(),mock=x.plantId==='mock_arm',p=x.project,sc=x.scenario;
  return {schemaVersion:2,
   manifest:{runId:this.id,sourceCommit:x.input.sourceCommit,mode:x.input.mode as 'mock'|'simulation',access:'simulated',backendSetId:x.input.backendSetId,backends:x.backends,prng:{...PRNG},clock:{tickMs:TICK_MS},seed:x.input.seed,
    scenario:{id:sc.id,revision:sc.revision,hash:scenarioHash(sc),...sc.basedOn?{basedOn:{...sc.basedOn}}:{}},project:{id:p.id,revision:p.revision,hash:hashJson(p)},world:{id:p.world.id,revision:p.world.revision,hash:worldHash(p.world)},assets:[],
    hashAlgorithm:'sha256-canonical-json-v1',designHash:hashJson(p.entities),adapterHash:hashJson({sourceCommit:x.input.sourceCommit,backends:x.backends,sceneDigest:x.scene.sceneDigest}),
    configuration:{revision:1,hash:hashJson({roles:x.roles,offset:x.offset,armTask:x.task,programsDigest:this.programsDigest,handoffInterfaceDigest:x.cell.handoff.digest})},recipes:[],
    models:[{id:XARM6_SI.id,revision:XARM6_SI.revision,hash:this.programsDigest,provenance:'manufacturer_nominal'}],profiles:[],calibration:{status:'not_calibrated',revision:null,hash:null,reason:mock?'MOCK_ILLUSTRATIVE':'SIMULATED_PLANT'}},
   outcome:{status:v.run.status,served:'0',tick:s.tick,simTimeNs:v.simTimeNs},attention:v.attention,workload:[],entities:[],businessEvents:[],effects:[],
   metrics:{maxConcurrentMovers:0,distanceM:{},collision:{available:false,reason:'ARM_TASK_RUN',contacts:null,minSeparationM:null}},rejectedObservations:[],reconciliations:[],recoveredOps:[],confirmations:[],faults:[],
   coverage:{businessSimulation:false,kinematicModel:true,dynamics:!mock,nativeExecution:false,physicalStop:false,sensorEvidence:false,eventStream:false},
   limitations:['Arm-only run (A0): jobs for one arm on a receiver stand-in; no orders, no AMR, no custody journal. Collisions and the handoffs are in armTask.',
    mock?'Mock plant: kinematic, gripping is an event and the gripper opening is the commanded one (grip:commanded_mock), never measured.':'MuJoCo 3.17.0 contact grip: every gain, friction and contact value is assumed, not_calibrated.',
    'The stand-in is a static tray with body boxes, moved by the run offset; it cannot turn (axis-aligned scene boxes).'],
   telemetry:this.telemetry.report(),armTask:this.armTaskReport()};
 }
}
