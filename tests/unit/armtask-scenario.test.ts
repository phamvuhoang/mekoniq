// ARS01: the optional armTask scenario field. Every scenario that existed before it keeps its hash (golden table written at 152cb933, before the field).
import {expect,test} from 'vitest';
import {RIG_SCENARIOS} from '../../packages/lab-runtime/src/v2/navigation2d/scenario-fixtures';
import {ARM_TASK_LIMITS,checkScenario,scenarioHash,scenarioRegistry,type ScenarioDefinition} from '../../packages/lab-runtime/src/v2/scenario-registry';
import golden from '../fixtures/armtask/scenario-hashes.json';

const get=(id:string)=>scenarioRegistry.get(id)!;
const fd=get('FD01'),bv=get('BV01'),rig=RIG_SCENARIOS.get('IR-RIG-ZONE')!;
// read lazily, so the golden test still runs while ARM-PP01 is missing
const arm=()=>get('ARM-PP01'),task=()=>arm().armTask!;
const withTask=(t:object)=>({...arm(),armTask:{...task(),...t}});
const withJob=(j:object)=>withTask({jobs:[{...task().jobs[0],...j},...task().jobs.slice(1)]});
const withFeed=(f:object)=>withTask({feeds:[{...task().feeds[0],...f},...task().feeds.slice(1)]});
const manyJobs=(n:number)=>withTask({jobs:Array.from({length:n},(_,i)=>({jobId:`j-${i}`,program:'cup-pick',propId:'cup-1',notBeforeTick:25}))});
const manyFeeds=(n:number)=>withTask({feeds:Array.from({length:n},(_,i)=>({propId:`cup-${i+1}`,supportId:'nozzle-stand',atTick:1}))});
const noCollect=()=>withTask({receiver:{...task().receiver,collect:false}});

test('every scenario that existed before A0 keeps its hash',()=>{expect(Object.keys(golden)).toHaveLength(31);for(const [id,h] of Object.entries(golden))expect(scenarioHash(get(id)),id).toBe(h);});
test('the two arm scenarios are registered and valid',()=>{for(const id of ['ARM-PP01','MJ-ARM-PP01']){const d=get(id);expect(d.robots).toBe(0);expect(()=>checkScenario(d)).not.toThrow();}
 expect(get('MJ-ARM-PP01').basedOn).toEqual({id:'ARM-PP01',revision:1});expect(get('MJ-ARM-PP01').armTask).toEqual(task());});
test('the limits themselves are accepted, and one place needs no collect',()=>{
 for(const d of [manyJobs(ARM_TASK_LIMITS.jobs),manyFeeds(ARM_TASK_LIMITS.feeds),{...arm(),maxTicks:ARM_TASK_LIMITS.maxTicks},{...noCollect(),armTask:{...noCollect().armTask,jobs:task().jobs.slice(0,2)}}])expect(()=>checkScenario(d as ScenarioDefinition)).not.toThrow();});
test.each<[string,()=>object]>([
 ['robots 0 without armTask',()=>({...fd,robots:0})],
 ['armTask with a robot',()=>({...arm(),robots:1})],
 ['armTask with orders',()=>({...arm(),orders:fd.orders})],['armTask with coffee',()=>({...arm(),coffee:bv.coffee})],['armTask with bench',()=>({...arm(),bench:'arm'})],['armTask with rig',()=>({...arm(),rig:rig.rig})],
 ['armTask with fleet',()=>({...arm(),fleet:{}})],['armTask with batch',()=>({...arm(),batch:true})],
 ['unapproved program',()=>withJob({program:'motion-probe'})],['job prop not fed',()=>withJob({propId:'cup-9'})],['duplicate jobId',()=>withJob({jobId:'place-1'})],['duplicate feed prop',()=>withTask({feeds:[...task().feeds,task().feeds[0]]})],
 ['feed tick beyond maxTicks',()=>withFeed({atTick:8001})],['negative tick',()=>withJob({notBeforeTick:-1})],['maxTicks above 30000',()=>({...arm(),maxTicks:30001})],
 ['receiver tick beyond maxTicks',()=>withTask({receiver:{...task().receiver,presentFromTick:8001}})],['receiver wait beyond maxTicks',()=>withTask({receiver:{...task().receiver,waitTicks:8001}})],
 ['no jobs',()=>withTask({jobs:[]})],['17 jobs',()=>manyJobs(17)],['9 feeds',()=>manyFeeds(9)],['two places without collect',noCollect],
])('checkScenario refuses %s',(_,d)=>{expect(()=>checkScenario(d() as ScenarioDefinition)).toThrow('INVALID_SCENARIO');});
