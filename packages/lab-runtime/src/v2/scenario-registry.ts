// Server-owned scenario catalog. Definitions are declarative data (orders, confirmation policy); there is no user-supplied script.
import type {LabProjectV2} from '../../../contracts/generated/lab-v2';
import {hashJson} from './hash';
/** Approved arm programs an armTask job may name, and the bounds of one armTask. */
export const ARM_TASK_PROGRAMS=['cup-pick','cup-place'] as const;
export const ARM_TASK_LIMITS={feeds:8,jobs:16,maxTicks:30000} as const;
export interface ArmTaskDefinition {
 teach?:true;
 /** Props entering the cell: spawned on a named support at a tick. */
 feeds:readonly {propId:string;supportId:string;atTick:number}[];
 /** Jobs given to the arm, in order; each is one approved program on a fed prop. */
 jobs:readonly {jobId:string;program:typeof ARM_TASK_PROGRAMS[number];propId:string;notBeforeTick:number}[];
 /** Stand-in receiver: present from a tick, how long a place job waits for it, and whether it takes the prop away so the tray is empty for the next cycle. */
 receiver:{presentFromTick:number;waitTicks:number;collect:boolean};
}
export interface ScenarioDefinition {
 id:string;revision:number;title:string;
 /** AMR entities used, taken in entity-id order; each gets the parking point at the same index (point-id order). */
 robots:number;
 /** Scripted guests. `table` indexes the project's table points in id order; `atTick` is an inclusive range drawn from the actor's own PRNG stream. */
 orders:readonly {actor:string;table:number;quantity:number;atTick:readonly [number,number]}[];
 /** scripted: staff confirms load/handoff `delayTicks` after the observed arrival; human: the run waits for a `confirm` action. */
 confirm:{mode:'scripted'|'human';delayTicks:number};
 /** Return to the robot's own parking point (never a dock/charger) after its last delivery. */
 park:boolean;
 maxTicks:number;
 /** Coffee orders served by the project's coffee cell (first coffee_machine + first arm entity, its coffee_pickup point is the bar station). */
 coffee?:{orders:readonly {actor:string;table:number;recipe:string;atTick:readonly [number,number]}[]};
 /** One mission carries every food order (all allocations), created once the last order is placed: load once, one handoff stop per table. */
 batch?:boolean;
 /** Batch the food allocations with the first verified coffee cup on the same mission. */
 mixFoodCoffee?:boolean;
 /** Scheduled world obstacles (person, chair, closed lane) in world metres: present from `atTick` until before `untilTick` (or the end). */
 obstacles?:readonly {id:string;x:number;y:number;width:number;height:number;atTick:number;untilTick?:number}[];
 /** Robot venue configuration of this scenario (admission inputs): battery %, claimed capabilities, and whether table waypoints are taught. */
 fleet?:{battery?:number;capabilities?:readonly string[];unbindTables?:boolean};
 /** Mission payload (grams, integer string) checked against the robot's maxLoadMinor at admission. */
 loadMinor?:string;
 /** Request the first robot by id, so admission answers with that robot's own first reason instead of NO_CAPABLE_ROBOT. */
 requestRobot?:boolean;
 /** A provider variant of a business template (IR-*): the template's business rules (roles, confirmations, parking), recorded under its own id; a workload or
 * duration that differs from the template is pinned in the variant's own definition (and so its hash), never changed under the template's id. */
 basedOn?:{id:string;revision:number};
 /** Contention rig (campaign-only, never in this registry): goals given to the IR-SIM controller directly at `atTick`, no orders or missions, so the
  * venue-movement serialization does not apply; `note` says so in every report. */
 rig?:{goals:readonly {robot:number;pointId:string;atTick:number}[];note:string};
 /** A single-axis bench (R4-A §6, `bench:true` of plan V06): no orders, no missions, no custody; the plant is built by the server from its fixture. The value names the provider role
  * (catalog `providers`) whose plant the bench drives, so a set needs only that backend. The request's BenchRequestV1 says which axis and which signal. */
 bench?:'amr'|'arm';
 /** An arm-only task (spec TA §6.2): jobs for one arm, no AMR, orders, coffee, rig, bench, fleet or batch. `robots` may be 0 only with this. */
 armTask?:ArmTaskDefinition;
}
// FD03/FD04 obstacles are world coordinates of the fixture layouts (restaurant-v2: kitchen lane x~1, table T01 at 3,1.1; corridor: gap at x 4.5-5.5,
// y 2.5-3.5). On another layout they land elsewhere; the run still reports what the model did, but the scenario intent then does not hold.
const FD01={orders:[{actor:'guest-1',table:0,quantity:1,atTick:[25,500] as const}],confirm:{mode:'scripted' as const,delayTicks:50},park:true};
const FD07={orders:[{actor:'guest-1',table:0,quantity:1,atTick:[10,10] as const},{actor:'guest-2',table:1,quantity:1,atTick:[12,12] as const}],confirm:{mode:'scripted' as const,delayTicks:50},park:true};
const fixedOrder={robots:1,orders:[{actor:'guest-1',table:0,quantity:1,atTick:[10,10] as const}],confirm:{mode:'scripted' as const,delayTicks:50},park:true,maxTicks:90000};
/** BV01's script, roles and bound; WB-BV01 and MJ-BV01 are exactly this on the Webots and the MuJoCo arm. */
const bv01={robots:1,orders:[],coffee:{orders:[{actor:'guest-1',table:0,recipe:'espresso',atTick:[10,10] as const},{actor:'guest-2',table:0,recipe:'iced-milk-coffee',atTick:[20,20] as const}]},confirm:{mode:'scripted' as const,delayTicks:50},park:true,maxTicks:180000};
/** Two pick-and-place cycles, BV01's share of the arm without orders or an AMR; MJ-ARM-PP01 is exactly this on the MuJoCo xArm 6. */
const armPP01={robots:0,orders:[],confirm:{mode:'scripted' as const,delayTicks:0},park:false,maxTicks:8000,armTask:{
 feeds:[{propId:'cup-1',supportId:'nozzle-stand',atTick:1},{propId:'cup-2',supportId:'nozzle-stand',atTick:1}],
 jobs:[{jobId:'pick-1',program:'cup-pick' as const,propId:'cup-1',notBeforeTick:25},{jobId:'place-1',program:'cup-place' as const,propId:'cup-1',notBeforeTick:25},
  {jobId:'pick-2',program:'cup-pick' as const,propId:'cup-2',notBeforeTick:25},{jobId:'place-2',program:'cup-place' as const,propId:'cup-2',notBeforeTick:25}],
 receiver:{presentFromTick:0,waitTicks:500,collect:true}}};
const armTeach={...armPP01,maxTicks:ARM_TASK_LIMITS.maxTicks,armTask:{...armPP01.armTask,teach:true as const,jobs:[]}};
const corridorGap={x:4.5,y:2.5,width:1,height:1};
const irOrder={...fixedOrder,maxTicks:30000};
const VEN4={orders:[0,1,2,3].map(k=>({actor:`guest-${k+1}`,table:k,quantity:1,atTick:[10+2*k,10+2*k] as const})),confirm:{mode:'scripted' as const,delayTicks:50},park:true};
export const scenarioRegistry:ReadonlyMap<string,ScenarioDefinition>=new Map<string,ScenarioDefinition>([
 ['FD01',{id:'FD01',revision:1,title:'One order, one robot: kitchen -> table -> parking',robots:1,...FD01,maxTicks:90000}],
 ['FD07',{id:'FD07',revision:1,title:'Two robots contend for one narrow corridor',robots:2,...FD07,maxTicks:180000}],
 ['FD02',{id:'FD02',revision:1,title:'Two tables on one batched mission: each handoff transfers only its own allocation',robots:1,batch:true,orders:[{actor:'guest-1',table:0,quantity:1,atTick:[10,200]},{actor:'guest-2',table:1,quantity:2,atTick:[10,200]}],confirm:{mode:'scripted',delayTicks:50},park:true,maxTicks:90000}],
 // a person (0.4 m) walks across the kitchen lane in 0.2 m steps every 15 ticks (0.67 m/s) while the robot drives up it
 ['FD03',{id:'FD03',revision:1,title:'A person crosses the route; the robot waits or replans in the model and resumes',...fixedOrder,obstacles:Array.from({length:12},(_,i)=>({id:`person-${i}`,x:i*0.2,y:5.6,width:0.4,height:0.4,atTick:375+i*15,untilTick:390+i*15}))}],
 ['FD04',{id:'FD04',revision:1,title:'A chair blocks the destination table: no false arrival',...fixedOrder,obstacles:[{id:'chair',x:2.75,y:0.85,width:0.5,height:0.5,atTick:0}]}],
 ['FD04-blocked',{id:'FD04-blocked',revision:1,title:'The only lane closes while the robot travels: hold, then no path',...fixedOrder,park:false,obstacles:[{id:'lane-closed',...corridorGap,atTick:400}]}],
 ['FD04-reopen',{id:'FD04-reopen',revision:1,title:'The only lane closes and reopens inside the hold window: resume by policy',...fixedOrder,obstacles:[{id:'lane-closed',...corridorGap,atTick:400,untilTick:590}]}],
 ['FD05-payload',{id:'FD05-payload',revision:1,title:'Payload above the robot limit is refused before native start',...fixedOrder,requestRobot:true,loadMinor:'20000'}],
 ['FD05-battery',{id:'FD05-battery',revision:1,title:'Battery below admission is refused before native start',...fixedOrder,requestRobot:true,fleet:{battery:10}}],
 ['FD05-capability',{id:'FD05-capability',revision:1,title:'Missing delivery capability is refused before native start',...fixedOrder,requestRobot:true,fleet:{capabilities:[]}}],
 ['FD05-binding',{id:'FD05-binding',revision:1,title:'Missing target binding is refused before native start',...fixedOrder,requestRobot:true,fleet:{unbindTables:true}}],
 ['BV01',{id:'BV01',revision:1,title:'Espresso and iced milk coffee: recipe -> verify -> arm -> robot -> table',...bv01}],
 ['FD02-cups',{id:'FD02-cups',revision:1,title:'One mission loads food and an identified coffee cup, then hands off both allocations',robots:1,batch:true,mixFoodCoffee:true,orders:[{actor:'food-guest',table:0,quantity:1,atTick:[10,10]}],coffee:{orders:[{actor:'coffee-guest',table:0,recipe:'espresso',atTick:[12,12]}]},confirm:{mode:'scripted',delayTicks:50},park:true,maxTicks:180000}],
 ['CAMPAIGN-FD02-FD07-BV01-BV03',{id:'CAMPAIGN-FD02-FD07-BV01-BV03',revision:1,title:'Concurrent food, corridor and coffee deliveries (ends after customer handoffs)',robots:2,orders:[{actor:'food-a',table:0,quantity:1,atTick:[10,10]},{actor:'food-b',table:1,quantity:1,atTick:[12,12]}],coffee:{orders:[{actor:'coffee-a',table:0,recipe:'espresso',atTick:[10,10]},{actor:'coffee-b',table:0,recipe:'iced-milk-coffee',atTick:[12,12]}]},confirm:{mode:'scripted',delayTicks:50},park:false,maxTicks:180000}],
 // IR-SIM 2D variant of FD01 (same business template); capped at the provider's 30,000-tick (10 min sim) run quota
 ['IR-FD01',{id:'IR-FD01',revision:1,title:'One order, one robot on the IR-SIM 2D plant: kitchen -> table -> parking',robots:1,...FD01,maxTicks:30000,basedOn:{id:'FD01',revision:1}}],
 // C02 IR-SIM variants: the business template of their FD scenario under the 30,000-tick provider quota; actors and reservation zones are the server-owned
 // scenario fixture (navigation2d/scenario-fixtures.ts), pinned into the run's configuration hash; never the legacy obstacle schedules
 ['IR-FD03',{id:'IR-FD03',revision:1,title:'A person crosses the route on the IR-SIM 2D plant: the robot holds or replans on LiDAR and resumes',...irOrder,basedOn:{id:'FD03',revision:1}}],
 ['IR-FD04',{id:'IR-FD04',revision:1,title:'The destination handoff is walled in on the IR-SIM 2D plant: no_path, no false arrival, nothing served',...irOrder,basedOn:{id:'FD04',revision:1}}],
 ['IR-FD04-blocked',{id:'IR-FD04-blocked',revision:1,title:'A person stands on the destination handoff on the IR-SIM 2D plant: blocked after the no-progress window, never no_path',...irOrder,park:false,basedOn:{id:'FD04-blocked',revision:1}}],
 // the FD07 template exactly (two robots, T01/T02, scripted confirmations, park) under the 12,000-tick campaign bound (verification.md IR04 override, in this hash)
 ['IR-FD07',{id:'IR-FD07',revision:1,title:'Two robots with their own drives and LiDARs take turns through a reserved aisle on the IR-SIM 2D plant (movers serialized by the source; a customer walks elsewhere)',robots:2,...FD07,maxTicks:12000,basedOn:{id:'FD07',revision:1}}],
 // R6 venue variants (plan P-15): laid out on any venue model, so no fixture world is pinned (scenario-fixtures has no entry for them). IR-VEN-FD01 is FD01 exactly;
 // IR-VEN01/IR-VEN02 run the SAME four orders (tables 0-3, fixed ticks, scripted confirmations) with one and with two robots for the fleet comparison.
 ['IR-VEN-FD01',{id:'IR-VEN-FD01',revision:1,title:'One order, one robot on a venue model on the IR-SIM 2D plant: kitchen -> table -> parking',robots:1,...FD01,maxTicks:30000,basedOn:{id:'FD01',revision:1}}],
 ['IR-VEN01',{id:'IR-VEN01',revision:1,title:'Four orders to tables 0-3 on a venue model with one robot (IR-SIM 2D)',robots:1,...VEN4,maxTicks:30000}],
 ['IR-VEN02',{id:'IR-VEN02',revision:1,title:'The same four orders on the same venue model with two robots (IR-SIM 2D)',robots:2,...VEN4,maxTicks:30000}],
 // Webots 3D variants: the same FD01 / FD07 business templates and tick bounds on the rigid-body plant. Its worker takes no scripted actors, so WB-FD07 has no customer walking elsewhere.
 ['MJ-FD01',{id:'MJ-FD01',revision:1,title:'One order, one payload AMR on MuJoCo: kitchen -> table -> parking',robots:1,...FD01,maxTicks:30000,basedOn:{id:'FD01',revision:1}}],
 ['WB-FD01',{id:'WB-FD01',revision:1,title:'One order, one robot on the Webots 3D plant: kitchen -> table -> parking',robots:1,...FD01,maxTicks:30000,basedOn:{id:'FD01',revision:1}}],
 ['WB-FD07',{id:'WB-FD07',revision:1,title:'Two robots with their own drives and LiDARs take turns through a reserved aisle on the Webots 3D plant (movers serialized by the source)',robots:2,...FD07,maxTicks:12000,basedOn:{id:'FD07',revision:1}}],
 // Webots arm (R1.1): the BV01 business template with the arm as a Webots plant under position servo; the AMR and the coffee machine stay mocks, gripping is an event. Only engineering-webots-arm-v1 runs it.
 ['WB-BV01',{id:'WB-BV01',revision:1,title:'Espresso and iced milk coffee on the Webots arm: recipe -> verify -> arm (position servo) -> robot -> table',...bv01,basedOn:{id:'BV01',revision:1}}],
 // MuJoCo arm (R2a): the BV01 business template with the arm as a MuJoCo xArm 6 that grips the cup by contact; the AMR and the coffee machine stay mocks. Only engineering-mujoco-arm-v1 runs it,
 // and only a runtime given MEKONIQ_LAB_MUJOCO=1 offers it (scenario-matrix.ts scenarioOffered).
 ['MJ-CELL-BV01',{id:'MJ-CELL-BV01',revision:1,title:'Two coffees through one continuous MuJoCo world with Source custody',...bv01,basedOn:{id:'BV01',revision:1}}],
 ['MJ-BV01',{id:'MJ-BV01',revision:1,title:'Espresso and iced milk coffee on the MuJoCo arm: recipe -> verify -> arm (contact grip) -> robot -> table',...bv01,basedOn:{id:'BV01',revision:1}}],
 // R4.3 (V10): one AMR carries a tray of three cups from the kitchen to the eighth table (table points in id order), stops, waits for the confirmation and parks. The five registered tray experiments run on it;
 // only engineering-mujoco-3d-v1 offers it, and only with a tray experiment compiled into the project.
 ['MJ-TRAY01',{id:'MJ-TRAY01',revision:1,title:'Three cups on one tray: kitchen -> eighth table -> parking',robots:1,orders:[{actor:'guest-1',table:7,quantity:3,atTick:[25,25]}],confirm:{mode:'scripted',delayTicks:50},park:true,maxTicks:30000}],
 // R4.2 bench runs (V06): the AMR's two wheels on the serve-payload-v1 plant (load empty, empty floor) and one axis of the xArm 6 at home with no cup in play; at most 500 ticks. Only engineering-mujoco-bench-v1 runs them.
 ['MJ-BENCH-WHEEL',{id:'MJ-BENCH-WHEEL',revision:1,title:'Bench: both wheels of the payload AMR on one test signal (straight line)',robots:1,orders:[],confirm:{mode:'scripted',delayTicks:0},park:false,maxTicks:500,bench:'amr'}],
 ['MJ-BENCH-ARM',{id:'MJ-BENCH-ARM',revision:1,title:'Bench: one xArm 6 axis (J1-J6 or the gripper) on one test signal, the others holding',robots:1,orders:[],confirm:{mode:'scripted',delayTicks:0},park:false,maxTicks:500,bench:'arm'}],
 // Arm only (A0): the same arm task on the kinematic mock (gripping is an event) and on the MuJoCo xArm 6.
 ['ARM-TEACH01',{id:'ARM-TEACH01',revision:1,title:'Arm cell: teach session (mock)',...armTeach}],
 ['MJ-ARM-TEACH01',{id:'MJ-ARM-TEACH01',revision:1,title:'Arm cell: teach session (MuJoCo)',...armTeach,basedOn:{id:'ARM-TEACH01',revision:1}}],
 ['ARM-PP01',{id:'ARM-PP01',revision:1,title:'Arm cell: two pick-and-place cycles onto a receiver stand-in (mock)',...armPP01}],
 ['MJ-ARM-PP01',{id:'MJ-ARM-PP01',revision:1,title:'Arm cell: two pick-and-place cycles onto a receiver stand-in on the MuJoCo xArm 6, contact grip',...armPP01,basedOn:{id:'ARM-PP01',revision:1}}],
]);
export const scenarioHash=(d:ScenarioDefinition)=>hashJson(d);
const ID=/^[A-Za-z0-9_.:-]{1,200}$/,int=(n:unknown,min:number,max:number)=>Number.isSafeInteger(n)&&(n as number)>=min&&(n as number)<=max;
/** armTask rules: no AMR or other workload, bounded arrays, every tick inside maxTicks, jobs only on fed props. Without `collect` a second place would land on the first prop. */
function armTaskOk(d:ScenarioDefinition,t:ArmTaskDefinition){
 const fed=new Set(t.feeds.map(f=>f.propId));
 return d.robots===0&&!d.orders.length&&!d.coffee&&!d.rig&&!d.bench&&!d.fleet&&!d.batch&&d.maxTicks<=ARM_TASK_LIMITS.maxTicks
  &&t.feeds.length<=ARM_TASK_LIMITS.feeds&&fed.size===t.feeds.length&&t.feeds.every(f=>ID.test(f.propId)&&ID.test(f.supportId)&&int(f.atTick,0,d.maxTicks))
  &&(t.teach===true?t.jobs.length===0:t.teach===undefined&&t.jobs.length>=1)&&t.jobs.length<=ARM_TASK_LIMITS.jobs&&new Set(t.jobs.map(j=>j.jobId)).size===t.jobs.length
  &&t.jobs.every(j=>ID.test(j.jobId)&&ARM_TASK_PROGRAMS.includes(j.program)&&fed.has(j.propId)&&int(j.notBeforeTick,0,d.maxTicks))
  &&int(t.receiver.presentFromTick,0,d.maxTicks)&&int(t.receiver.waitTicks,0,d.maxTicks)&&typeof t.receiver.collect==='boolean'
  &&(t.receiver.collect||t.jobs.filter(j=>j.program==='cup-place').length<=1);
}
/** Shape check for definitions handed in by in-process providers (tests); the built-in ones pass it too. Mock duration is capped at 8 h sim. */
export function checkScenario(d:ScenarioDefinition):void {
 const ok=ID.test(d.id)&&int(d.revision,1,2**31)&&int(d.maxTicks,1,1440000)&&['scripted','human'].includes(d.confirm.mode)&&int(d.confirm.delayTicks,0,1440000)&&typeof d.park==='boolean'
  &&(d.armTask?armTaskOk(d,d.armTask):int(d.robots,1,8)&&(d.orders.length+(d.coffee?.orders.length??0)>=1||(d.bench==='amr'||d.bench==='arm')&&!d.orders.length&&!d.coffee&&!d.rig&&d.maxTicks<=500||!!d.rig&&!d.orders.length&&!d.coffee&&d.rig.goals.length>=1&&d.rig.goals.length<=8&&d.rig.goals.every(g=>int(g.robot,0,d.robots-1)&&ID.test(g.pointId)&&int(g.atTick,0,d.maxTicks))&&typeof d.rig.note==='string'))&&d.orders.length<=50&&(d.coffee?.orders.length??0)<=20
  &&d.orders.every(o=>ID.test(o.actor)&&int(o.table,0,199)&&int(o.quantity,1,10)&&int(o.atTick[0],0,d.maxTicks)&&int(o.atTick[1],o.atTick[0],d.maxTicks))
  &&(d.coffee?.orders??[]).every(o=>ID.test(o.actor)&&ID.test(o.recipe)&&int(o.table,0,199)&&int(o.atTick[0],0,d.maxTicks)&&int(o.atTick[1],o.atTick[0],d.maxTicks))
  &&(d.batch===undefined||typeof d.batch==='boolean')&&(d.mixFoodCoffee===undefined||typeof d.mixFoodCoffee==='boolean'&&(!d.mixFoodCoffee||!!d.batch&&!!d.coffee&&d.orders.length>0))&&(d.requestRobot===undefined||typeof d.requestRobot==='boolean')&&(d.loadMinor===undefined||/^[0-9]{1,12}$/.test(d.loadMinor))
  &&(d.obstacles??[]).length<=50&&(d.obstacles??[]).every(o=>ID.test(o.id)&&[o.x,o.y].every(n=>Number.isFinite(n)&&n>=0&&n<=1000)&&[o.width,o.height].every(n=>Number.isFinite(n)&&n>0&&n<=1000)&&int(o.atTick,0,d.maxTicks)&&(o.untilTick===undefined||int(o.untilTick,o.atTick+1,d.maxTicks)))
  &&(!d.fleet||(d.fleet.battery===undefined||int(d.fleet.battery,0,100))&&(d.fleet.capabilities===undefined||d.fleet.capabilities.length<=10&&d.fleet.capabilities.every(c=>ID.test(c)))&&(d.fleet.unbindTables===undefined||typeof d.fleet.unbindTables==='boolean'));
 if(!ok)throw new Error('INVALID_SCENARIO');
}
export interface Roles {robots:{id:string;parkingId:string}[];stationId:string;tables:string[];coffee?:{stationId:string;cellId:string;armId:string}}
/** Bind scenario roles to this project's entities and points; nothing depends on fixed names such as kitchen/table-1/sim-1. */
export function resolveRoles(d:ScenarioDefinition,p:LabProjectV2):Roles {
 const byId=(a:{id:string},b:{id:string})=>a.id<b.id?-1:a.id>b.id?1:0,points=(k:string)=>p.world.points.filter(x=>x.kind===k).sort(byId).map(x=>x.id);
 const amrs=p.entities.filter(e=>e.kind==='amr').sort(byId).slice(0,d.robots),parking=points('parking'),stations=points('kitchen'),tables=points('table');
 const first=(k:string)=>p.entities.filter(e=>e.kind===k).sort(byId)[0]?.id,bar=points('coffee_pickup')[0],cellId=first('coffee_machine'),armId=first('arm');
 const coffee=d.coffee?(bar&&cellId&&armId?{stationId:bar,cellId,armId}:null):undefined;
 if(amrs.length<d.robots||parking.length<d.robots||(d.orders.length&&!stations.length)||coffee===null||[...d.orders,...d.coffee?.orders??[]].some(o=>o.table>=tables.length))throw new Error('SCENARIO_ROLE_UNBOUND');
 return {robots:amrs.map((e,i)=>({id:e.id,parkingId:parking[i]!})),stationId:stations[0]??coffee!.stationId,tables,...coffee?{coffee}:{}};
}
