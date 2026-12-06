#!/usr/bin/env node
import {readFile} from 'node:fs/promises';
import {nativeRuntimeOptions,type NativeServerConfig} from './v2/sil/native-providers';
import {resolve} from 'node:path';
import {startLabGateway} from './gateway';
import {engineeringFromOptions} from './engineering/runtime-options';
import {portableSimulationFromOptions} from './v2/navigation2d/readiness';
import {webotsFromOptions} from './v2/simulation3d/readiness';
import {mujocoFromOptions} from './v2/simulation3d/mujoco';
declare const __LAB_SOURCE_COMMIT__:string;
declare const __LAB_SCHEMA_HASH__:string;
const args=process.argv.slice(2);
if(args.includes('--help')){
 console.log('Dev-only business simulator: node runtime.mjs [--port 4176] [--bind 127.0.0.1] [--public-host HOST]... [--allow-origin https://host[:port]]... [--data-dir ./runs] [--native-config /absolute/native.json] [--engineering-catalog DIR (--engineering-portable-only | --engineering-simulation DIR) [--engineering-python PATH] [--linkforge-python PATH --linkforge-worker DIR] [--irsim-python PATH --irsim-worker DIR [--irsim-lock FILE]]] [--mujoco-python PATH] [--mujoco-worker DIR] [--mujoco-lock FILE]\nDefault: offline mock providers. Opt-in native config connects simulation providers. MEKONIQ_LAB_LINKFORGE=1 / MEKONIQ_LAB_IRSIM=1 / MEKONIQ_LAB_MUJOCO=1 switch on shadow validation / the portable IR-SIM 2D provider / the MuJoCo arm/mobile provider (independent; mobile requires engineering flags). Pairs one local browser session; never connects to robot hardware.\nPORT sets the port when --port is absent. A bind other than loopback needs MEKONIQ_LAB_ACCESS_KEY (>= 32 characters, environment only), then the only credential: /lab/v2/sessions accepts it in place of a pairing code (none is minted or printed) and /lab/v1/sessions is refused.');
}else{
 if(Number(process.versions.node.split('.')[0])!==24)throw new Error('NODE_24_REQUIRED');
 // the access key is read from the environment only (a flag would show in process listings), removed at once so no worker child inherits it, and never printed
 const accessKey=process.env.MEKONIQ_LAB_ACCESS_KEY;delete process.env.MEKONIQ_LAB_ACCESS_KEY;
 const portOf=(v:string|undefined)=>{const p=Number(v);if(!Number.isInteger(p)||p<1||p>65535)throw new Error('INVALID_PORT');return p;};
 let port:number|undefined,directory=resolve(process.env.LAB_DATA_DIR??'runs'),nativeConfig:string|undefined,bind:string|undefined;const publicHosts:string[]=[],allowOrigins:string[]=[];const engineeringFlags:{portableOnly?:boolean;catalogRoot?:string;simulationRoot?:string;python?:string}={},linkforgeFlags:{python?:string;workerRoot?:string}={},irsimFlags:{python?:string;workerRoot?:string;lockPath?:string}={},webotsFlags:{python?:string;workerRoot?:string;lockPath?:string;home?:string}={},mujocoFlags:{python?:string;workerRoot?:string;lockPath?:string}={};
 for(let i=0;i<args.length;i++){
  if(args[i]==='--port')port=portOf(args[++i]);
  else if(args[i]==='--bind'){if(!args[i+1])throw new Error('BIND_REQUIRED');bind=args[++i]!;}
  else if(args[i]==='--public-host'){if(!args[i+1])throw new Error('PUBLIC_HOST_REQUIRED');publicHosts.push(args[++i]!);}
  else if(args[i]==='--allow-origin'){if(!args[i+1])throw new Error('INVALID_ALLOW_ORIGIN');allowOrigins.push(args[++i]!);}
  else if(args[i]==='--data-dir'){if(!args[i+1])throw new Error('DATA_DIRECTORY_REQUIRED');directory=resolve(args[++i]!);}
  else if(args[i]==='--native-config'){if(!args[i+1])throw new Error('NATIVE_CONFIG_REQUIRED');nativeConfig=resolve(args[++i]!);}
  else if(args[i]==='--engineering-portable-only')engineeringFlags.portableOnly=true;
  else if(args[i]==='--engineering-catalog'){if(!args[i+1])throw new Error('ENGINEERING_CATALOG_REQUIRED');engineeringFlags.catalogRoot=resolve(args[++i]!);}
  else if(args[i]==='--engineering-simulation'){if(!args[i+1])throw new Error('ENGINEERING_SIMULATION_ROOT_REQUIRED');engineeringFlags.simulationRoot=resolve(args[++i]!);}
  else if(args[i]==='--engineering-python'){if(!args[i+1])throw new Error('ENGINEERING_PYTHON_REQUIRED');engineeringFlags.python=args[++i]!;}
  else if(args[i]==='--linkforge-python'){if(!args[i+1])throw new Error('LINKFORGE_PYTHON_REQUIRED');linkforgeFlags.python=args[++i]!;}
  else if(args[i]==='--linkforge-worker'){if(!args[i+1])throw new Error('LINKFORGE_WORKER_REQUIRED');linkforgeFlags.workerRoot=resolve(args[++i]!);}
  else if(args[i]==='--irsim-python'){if(!args[i+1])throw new Error('IRSIM_PYTHON_REQUIRED');irsimFlags.python=args[++i]!;}
  else if(args[i]==='--irsim-worker'){if(!args[i+1])throw new Error('IRSIM_WORKER_REQUIRED');irsimFlags.workerRoot=resolve(args[++i]!);}
  else if(args[i]==='--irsim-lock'){if(!args[i+1])throw new Error('IRSIM_LOCK_REQUIRED');irsimFlags.lockPath=resolve(args[++i]!);}
  else if(args[i]==='--webots-python'){if(!args[i+1])throw new Error('WEBOTS_PYTHON_REQUIRED');webotsFlags.python=args[++i]!;}
  else if(args[i]==='--webots-worker'){if(!args[i+1])throw new Error('WEBOTS_WORKER_REQUIRED');webotsFlags.workerRoot=resolve(args[++i]!);}
  else if(args[i]==='--webots-lock'){if(!args[i+1])throw new Error('WEBOTS_LOCK_REQUIRED');webotsFlags.lockPath=resolve(args[++i]!);}
  else if(args[i]==='--webots-home'){if(!args[i+1])throw new Error('WEBOTS_HOME_REQUIRED');webotsFlags.home=resolve(args[++i]!);}
  else if(args[i]==='--mujoco-python'){if(!args[i+1])throw new Error('MUJOCO_PYTHON_REQUIRED');mujocoFlags.python=args[++i]!;}
  else if(args[i]==='--mujoco-worker'){if(!args[i+1])throw new Error('MUJOCO_WORKER_REQUIRED');mujocoFlags.workerRoot=resolve(args[++i]!);}
  else if(args[i]==='--mujoco-lock'){if(!args[i+1])throw new Error('MUJOCO_LOCK_REQUIRED');mujocoFlags.lockPath=resolve(args[++i]!);}
  else throw new Error(`UNKNOWN_ARGUMENT:${args[i]}`);
 }
 // PORT (Cloud Run) only when --port is absent
 port??=process.env.PORT!==undefined?portOf(process.env.PORT):4176;
 const gateway=await startLabGateway({port,directory,...bind!==undefined?{bind}:{},publicHosts,allowOrigins,...accessKey!==undefined?{accessKey}:{},sourceCommit:__LAB_SOURCE_COMMIT__,schemaHash:__LAB_SCHEMA_HASH__,prepareV2:async()=>{
 // Native simulation is an explicit server-owned opt-in; the default stays offline/mock.
 const native=nativeConfig?await nativeRuntimeOptions(JSON.parse(await readFile(nativeConfig,'utf8')) as NativeServerConfig):undefined;
 // Engineering is an explicit opt-in too: no catalog and working compiler, no capability.
 // LinkForge shadow validation is a second, independent opt-in (MEKONIQ_LAB_LINKFORGE=1); without it validation reports `not_run`.
 const linkforge=process.env.MEKONIQ_LAB_LINKFORGE==='1'?{python:linkforgeFlags.python??'python3',workerRoot:linkforgeFlags.workerRoot??resolve('robotics/model-validation')}:undefined;
 // The portable IR-SIM provider is a third opt-in (MEKONIQ_LAB_IRSIM=1): it needs engineering bundles, never falls back to mock/native, and stays unavailable (with a code) when its worker does not start.
 const irsimOn=process.env.MEKONIQ_LAB_IRSIM==='1',irsim={python:irsimFlags.python??'python3',workerRoot:irsimFlags.workerRoot??resolve('robotics/navigation-2d')};
 const mujocoOn=process.env.MEKONIQ_LAB_MUJOCO==='1',mujocoRoot=mujocoFlags.workerRoot??resolve('robotics/simulation-mujoco');
 const engineering=await engineeringFromOptions({directory,...engineeringFlags,linkforge,...irsimOn?{portable:irsim}:{},...process.env.MEKONIQ_LAB_WEBOTS==='1'?{webots:true}:{},...mujocoOn?{mujoco:{workerRoot:mujocoRoot}}:{}});
 const legacy=native??{enabledBackends:['mock_amr','mock_coffee','mock_arm']};
 // The Webots 3D provider is a fourth opt-in (MEKONIQ_LAB_WEBOTS=1): a host Webots R2025a (MEKONIQ_WEBOTS_HOME or --webots-home, default /Applications/Webots.app), engineering bundles, no fallback.
 const webotsOn=process.env.MEKONIQ_LAB_WEBOTS==='1',webotsRoot=webotsFlags.workerRoot??resolve('robotics/simulation-3d');
 const webots=webotsOn?await webotsFromOptions({enabled:!!engineering,python:webotsFlags.python??resolve('.venv-webots/bin/python'),workerRoot:webotsRoot,lockPath:webotsFlags.lockPath??resolve(webotsRoot,'requirements.lock'),webotsHome:webotsFlags.home??process.env.MEKONIQ_WEBOTS_HOME??'/Applications/Webots.app',directory,...engineering?{bundleFile:(d:string,p:string)=>engineering.bundleFile(d,p)}:{}}):undefined;
 if(webots&&!webots.plant)console.error(`Webots provider unavailable: ${webots.capability.reason}`);
 // MuJoCo is a fifth opt-in: arm-only needs no engineering bundle; mobile additionally requires the registered engineering service.
 const mujoco=mujocoOn?await mujocoFromOptions({enabled:true,python:mujocoFlags.python??resolve('.venv-mujoco/bin/python'),workerRoot:mujocoRoot,lockPath:mujocoFlags.lockPath??resolve(mujocoRoot,'requirements.lock'),directory,...engineering?{bundleFile:(d:string,p:string)=>engineering.bundleFile(d,p)}:{}}):undefined;
 if(mujoco&&!mujoco.arm.runtime)console.error(`MuJoCo arm provider unavailable: ${mujoco.arm.capability.reason}`);
 const portable=irsimOn||webotsOn||mujocoOn?await portableSimulationFromOptions({enabled:irsimOn&&!!engineering,...irsim,lockPath:irsimFlags.lockPath??resolve(irsim.workerRoot,'requirements.lock'),directory,...native?{nativeFactory:native.simulationFactory,baseCatalog:native.catalog}:{},...engineering?{bundleFile:(d:string,p:string)=>engineering.bundleFile(d,p)}:{},...webots?{webots}:{},...mujoco?{mujoco,...process.env.MEKONIQ_BENCH_IDLE_MS!==undefined?{benchIdleLeaseMs:Number(process.env.MEKONIQ_BENCH_IDLE_MS)}:{}}:{}}):undefined;
 if(irsimOn&&portable?.unavailable)console.error(`IR-SIM provider unavailable: ${portable.catalog.backends.find(b=>b.id==='irsim_2d')?.reason}`);
 const v2=portable?{...legacy,...portable.worldExperiments?{worldExperiments:true}:{},catalog:portable.catalog,enabledBackends:[...legacy.enabledBackends,...portable.enabledBackends],simulationFactory:portable.simulationFactory,...portable.readinessChecks?{portableChecks:portable.readinessChecks}:{},...portable.driveFaultContext?{driveFaultContext:portable.driveFaultContext}:{},benchInfo:portable.benchInfo,...portable.benchCatalog?{benchCatalog:portable.benchCatalog}:{},...portable.modelMaturity?{modelMaturity:portable.modelMaturity,calibrationConfigDigests:portable.calibrationConfigDigests}:{}}:legacy;
 // a mock arm task (ARM-PP01) reads arm-cell-v1 from the MuJoCo worker root, flag or not: the same --mujoco-worker the MuJoCo provider uses
 // A1 (P13): the arm cell feasibility route reads the arm model, arm-cell-v1 and the policy fixture from the named worker root; no engine, no MEKONIQ_LAB_MUJOCO
 return {...v2,armTaskWorkerRoot:mujocoRoot,...mujocoFlags.workerRoot?{armCell:{workerRoot:mujocoFlags.workerRoot}}:{},...engineering?{engineering}:{}};}});
 const close=()=>{void gateway.close().then(()=>process.exit(0),e=>{console.error(`Lab gateway close failed: ${e instanceof Error?e.message:String(e)}`);process.exit(1);});};
 // before the banner: whoever reads it may send a stop signal at once, and without a handler that kills the process with the gateway open
 process.once('SIGINT',close);process.once('SIGTERM',close);
 console.log(`Mekoniq Robot Lab business_sim\nGateway: ${gateway.url}\n${accessKey!==undefined?'Access key: from MEKONIQ_LAB_ACCESS_KEY (no pairing code printed)':`Pairing token (expires in 5 minutes; one use): ${gateway.pairingToken}`}\nSource: ${__LAB_SOURCE_COMMIT__}`);
}
