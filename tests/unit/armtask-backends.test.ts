// Spec TA §6.2/§6.5: the two arm-only sets, how an armTask scenario is routed to them, and the scenario groups the server reports.
import {expect,test} from 'vitest';
import {ARM_ONLY_SET_ID,defaultCatalog,MOCK_ARM_SET_ID,type CapabilityCatalog} from '../../packages/lab-runtime/src/v2/capabilities';
import {admitScenario,offeredScenarios,requirementsByBackendSet,resolveBackends,scenarioGroup,scenarioGroups,scenarioMatrix,scenarioOffered} from '../../packages/lab-runtime/src/v2/scenario-matrix';
import {scenarioRegistry} from '../../packages/lab-runtime/src/v2/scenario-registry';
import {hashJson} from '../../packages/lab-runtime/src/v2/hash';

const arm=scenarioRegistry.get('ARM-PP01')!,mjArm=scenarioRegistry.get('MJ-ARM-PP01')!;
const mujocoOn:CapabilityCatalog={...defaultCatalog,backends:defaultCatalog.backends.map(b=>{if(b.id!=='mujoco_arm'&&b.id!=='mujoco_3d')return b;const on={...b,installed:true,compatible:true,reachable:true};delete on.reason;return on;})};

test('the two arm-only sets are exactly these',()=>{
 expect([MOCK_ARM_SET_ID,ARM_ONLY_SET_ID]).toEqual(['mock-arm','engineering-mujoco-arm-only-v1']);
 expect(defaultCatalog.sets['mock-arm']).toEqual({mode:'mock',access:'simulated',backends:['mock_arm'],providers:{arm:'mock_arm'},bundle:false,scenarioIds:['ARM-PP01','ARM-TEACH01']});
 expect(defaultCatalog.sets[ARM_ONLY_SET_ID]).toEqual({mode:'simulation',access:'simulated',backends:['mujoco_arm'],providers:{arm:'mujoco_arm'},bundle:false,scenarioIds:['MJ-ARM-PP01','MJ-ARM-TEACH01'],execution:{host:'portable_python',clock:'source_fixed_step',manualStep:false,speedMultipliers:[1,4,16,64]}});
});
test('an arm task resolves only on a set that lists it, to the arm backend alone',()=>{
 expect(resolveBackends(arm,'mock','mock-arm')).toEqual({ok:true,required:['mock_arm'],reasonCodes:[]});
 expect(resolveBackends(mjArm,'simulation',ARM_ONLY_SET_ID)).toEqual({ok:true,required:['mujoco_arm'],reasonCodes:[]});
 for(const [d,mode,set] of [[arm,'mock',undefined],[arm,'mock','mock-default'],[arm,'mock','mock-amr'],[mjArm,'simulation','engineering-mujoco-arm-v1'],[arm,'simulation',ARM_ONLY_SET_ID]] as const)
  expect(resolveBackends(d,mode,set).ok).toBe(false);
 expect(resolveBackends(arm,'mock','mock-default').reasonCodes).toEqual(['SCENARIO_UNSUPPORTED_BY_SET']);
 expect(resolveBackends(arm,'mock').reasonCodes).toEqual(['SCENARIO_UNSUPPORTED_BY_SET']);
 expect(resolveBackends(arm,'simulation','mock-arm').reasonCodes).toEqual(['MODE_BACKEND_MISMATCH']);
 expect(resolveBackends(arm,'mock','nope').reasonCodes).toEqual(['BACKEND_SET_UNKNOWN']);
 const noArm:CapabilityCatalog={...defaultCatalog,sets:{...defaultCatalog.sets,'mock-arm':{...defaultCatalog.sets['mock-arm']!,providers:{}}}};
 expect(resolveBackends(arm,'mock','mock-arm',noArm).reasonCodes).toEqual(['SCENARIO_BACKEND_MISSING']);
});
test('a matrix row of an arm task is routed like its scenario, never by the mode formula',async()=>{
 const row=scenarioMatrix.find(r=>r.id==='ARM-PP01')!;
 expect(resolveBackends(row,'mock').reasonCodes).toEqual(['SCENARIO_UNSUPPORTED_BY_SET']);
 expect(resolveBackends(row,'mock','mock-arm').required).toEqual(['mock_arm']);
 expect(await admitScenario('ARM-PP01',{mode:'mock',backendSetId:'mock-arm',available:['mock_arm']})).toMatchObject({status:'admitted',required:['mock_arm']});
 expect(await admitScenario('MJ-ARM-PP01',{mode:'simulation',backendSetId:ARM_ONLY_SET_ID,available:['mujoco_arm']})).toMatchObject({status:'admitted',required:['mujoco_arm']});
});
test('no existing scenario runs on the arm-only sets',()=>{for(const [id,d] of scenarioRegistry)if(!d.armTask)for(const s of ['mock-arm',ARM_ONLY_SET_ID])expect(resolveBackends(d,defaultCatalog.sets[s]!.mode as 'mock',s).ok,id).toBe(false);});
test('requirements of every earlier scenario on every earlier set are what they were',()=>{
 const old={...defaultCatalog,sets:Object.fromEntries(Object.entries(defaultCatalog.sets).filter(([k])=>k!=='mock-arm'&&k!==ARM_ONLY_SET_ID))};
 for(const eng of [false,true]){const now=requirementsByBackendSet(defaultCatalog,{engineering:eng}),was=requirementsByBackendSet(old,{engineering:eng});
  for(const [id,row] of Object.entries(was))for(const [set,v] of Object.entries(row))expect(now[id]![set],`${id}/${set}`).toEqual(v);}
});
// the 31 scenarios and 13 mock/simulation sets that existed at 3f8123f0, before the arm sets, and the digest of their table computed with that code (MuJoCo on, so MJ-* are offered).
// Selected by name: later scenarios and sets stay outside it.
const EARLIER_IDS=['FD01','FD07','FD02','FD03','FD04','FD04-blocked','FD04-reopen','FD05-payload','FD05-battery','FD05-capability','FD05-binding','BV01','FD02-cups','CAMPAIGN-FD02-FD07-BV01-BV03','IR-FD01','IR-FD03','IR-FD04','IR-FD04-blocked','IR-FD07','IR-VEN-FD01','IR-VEN01','IR-VEN02','MJ-FD01','WB-FD01','WB-FD07','WB-BV01','MJ-CELL-BV01','MJ-BV01','MJ-TRAY01','MJ-BENCH-WHEEL','MJ-BENCH-ARM'];
const EARLIER_SETS=['mock-default','mock-amr','simulation-default','coffee-simulation','engineering-rigid-v1','engineering-contact-v1','engineering-irsim-2d-v1','engineering-webots-3d-v1','engineering-webots-arm-v1','engineering-mujoco-arm-v1','engineering-mujoco-cell-v1','engineering-mujoco-bench-v1','engineering-mujoco-3d-v1'];
test.each([[false,'86b2c118463b3db0e2abf11b6d1eaee2cfde7c6531dc2408cb516b93b80a9846'],[true,'ec8a12b89aa2d0960afb4d378eb319c8a8d43aca8ecdb3addbc3bbc423775756']])('the table of earlier scenarios on earlier sets is the frozen one (engineering %s)',(engineering,digest)=>{
 const now=requirementsByBackendSet(mujocoOn,{engineering}),ECR={supported:false,required:[],reasonCodes:['ENGINEERING_CAPABILITY_REQUIRED']};
 // R29 changed only the bundle:false simulation rows without engineering (they used to read ECR although the gateway admits them); read back that way, the frozen digest holds
 const was=(set:string,v:unknown)=>{const s=mujocoOn.sets[set]!;return !engineering&&s.scenarioIds&&s.mode!=='mock'&&s.bundle===false?ECR:v;};
 expect(hashJson(Object.fromEntries(EARLIER_IDS.map(id=>[id,Object.fromEntries(EARLIER_SETS.map(set=>[set,was(set,now[id]![set]!)]))])))).toBe(digest);
});
// R29 (WEB17): the engineering gate of a health row is the gateway's own create gate (scenarioIds and a bundle): a set that runs from the request's project (bundle:false) is
// admitted without the engineering service, so its row must not say ENGINEERING_CAPABILITY_REQUIRED; a set that needs a compiled bundle still does
test('without the engineering capability a bundle:false set reads as its backends allow, a bundle set stays ENGINEERING_CAPABILITY_REQUIRED',()=>{
 const off=requirementsByBackendSet(mujocoOn,{engineering:false}),on=requirementsByBackendSet(mujocoOn,{engineering:true});
 expect(off['MJ-ARM-PP01']![ARM_ONLY_SET_ID]).toEqual({supported:true,required:['mujoco_arm'],reasonCodes:[]});
 expect(off['MJ-BV01']!['engineering-mujoco-arm-v1']).toMatchObject({supported:true,reasonCodes:[]});
 const ECR={supported:false,required:[],reasonCodes:['ENGINEERING_CAPABILITY_REQUIRED']};
 for(const [id,set] of [['IR-FD01','engineering-irsim-2d-v1'],['FD01','engineering-rigid-v1'],['BV01','engineering-contact-v1'],['MJ-FD01','engineering-mujoco-3d-v1'],['WB-FD01','engineering-webots-3d-v1']])expect(off[id]![set],`${id}/${set}`).toEqual(ECR);
 for(const [id,row] of Object.entries(off))for(const [setId,v] of Object.entries(row)){const s=mujocoOn.sets[setId]!;
  expect(v,`${id}/${setId}`).toEqual(s.scenarioIds&&s.mode!=='mock'&&s.bundle!==false?ECR:on[id]![setId]);}
});
test('ARM-PP01 on mock-arm is supported without the engineering capability',()=>{expect(requirementsByBackendSet(defaultCatalog)['ARM-PP01']!['mock-arm']).toEqual({supported:true,required:['mock_arm'],reasonCodes:[]});});
test('scenario groups',()=>{const g=(id:string)=>scenarioGroup(scenarioRegistry.get(id)!,mujocoOn);
 for(const id of ['ARM-PP01','MJ-ARM-PP01','MJ-BENCH-ARM'])expect(g(id),id).toBe('arm');
 for(const id of ['BV01','MJ-BV01','WB-BV01','MJ-CELL-BV01'])expect(g(id),id).toBe('joint');
 for(const id of ['FD01','IR-FD01','WB-FD01','MJ-FD01','MJ-TRAY01','MJ-BENCH-WHEEL'])expect(g(id),id).toBe('serve');
 for(const c of [defaultCatalog,mujocoOn]){const all=scenarioGroups(c);expect(Object.keys(all)).toEqual(offeredScenarios(c).map(([id])=>id));expect(all.BV01).toBe('joint');}
});
test('MJ-ARM-PP01 is offered only with the MuJoCo arm on',()=>{expect(scenarioOffered('MJ-ARM-PP01',defaultCatalog)).toBe(false);expect(scenarioOffered('MJ-ARM-PP01',mujocoOn)).toBe(true);expect(scenarioOffered('ARM-PP01',defaultCatalog)).toBe(true);});
