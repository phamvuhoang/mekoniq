// WEB18 (A0): the scenario picker groups presets by the track the runtime names (scenarioGroups in health): arm, joint, serve; runnable first inside each group.
// A runtime without scenarioGroups keeps today's single list, and the two arm presets say why they cannot run there.
import {expect,test,vi} from 'vitest';
vi.hoisted(()=>{(globalThis as Record<string,unknown>).localStorage={getItem:()=>'vi',setItem:()=>{}};(globalThis as Record<string,unknown>).document={documentElement:{lang:'vi'}};});
import {setLocale} from '../../src/i18n';
import type {TwinHealth} from '../../src/scenarios/controls';
import {presets,presetById} from '../../src/scenarios/catalog';
import {pickerGroups,pickerItems,scenarioPicker} from '../../src/ui/run-bar';
const live=(id:string,modes=['mock'])=>({id,modes,installed:true,compatible:true,reachable:true,commissioned:true,enabled:true});
/** A mock runtime: today's one (mock-default, mock-amr) unless `scenarioGroups` is given, then also the arm-only mock set and ARM-PP01. */
const health=(o:{scenarioGroups?:TwinHealth['scenarioGroups']}):TwinHealth=>({protocolMajors:[2],sourceCommit:'a'.repeat(40),schemaHash:'b'.repeat(64),
 scenarioIds:['BV01','FD01','FD02-cups','CAMPAIGN-FD02-FD07-BV01-BV03',...o.scenarioGroups?['ARM-PP01']:[]],backends:[live('mock_amr'),live('mock_coffee'),live('mock_arm')],
 backendSets:[{id:'mock-default',mode:'mock',access:'simulated',backends:['mock_amr','mock_coffee','mock_arm']},{id:'mock-amr',mode:'mock',access:'simulated',backends:['mock_amr']},...o.scenarioGroups?[{id:'mock-arm',mode:'mock',access:'simulated',backends:['mock_arm']}]:[]],
 ...o.scenarioGroups?{scenarioGroups:o.scenarioGroups}:{}});

test('the two arm presets: the brief\'s ids, scenarios, sets and seeds, on the synced arm-cell-v1 project',()=>{
 expect(presetById('arm-mock')).toMatchObject({scenarioId:'ARM-PP01',backendSetId:'mock-arm',seed:42,names:{'arm-1':'Arm-1'},roles:{entities:['arm'],points:['coffee_pickup']}});
 expect(presetById('arm-mujoco')).toMatchObject({mode:'simulation',scenarioId:'MJ-ARM-PP01',backendSetId:'engineering-mujoco-arm-only-v1',seed:7,speed:1,view:'arm_cell'});
 for(const id of ['arm-mock','arm-mujoco']){const p=presetById(id)!;expect(p.project.id).toBe('arm-cell-v1');expect(p.project.entities.map(e=>e.kind)).toEqual(['arm']);expect(p.mode??'mock').toBe(id==='arm-mock'?'mock':'simulation');}
});
test('three groups in the order arm, joint, serve, runnable first inside each',()=>{const g=pickerGroups(presets,health({scenarioGroups:{'ARM-PP01':'arm','MJ-ARM-PP01':'arm',BV01:'joint','MJ-BV01':'joint',FD01:'serve'}}));
 expect(g.map(x=>x.group)).toEqual(['arm','joint','serve']);expect(g[0]!.items.map(i=>i.id)).toEqual(['arm-mock','arm-mujoco']);
 for(const x of g){const first=x.items.findIndex(i=>!i.runnable);if(first>=0)expect(x.items.slice(first).every(i=>!i.runnable),x.label).toBe(true);}
 expect(g[0]!.items[0]!.runnable).toBe(true);expect(g[0]!.items[1]!.runnable).toBe(false);
 expect(g.flatMap(x=>x.items).map(i=>i.id).sort()).toEqual(presets.map(p=>p.id).sort());// every preset listed exactly once
 expect(g.find(x=>x.group==='serve')!.items.map(i=>i.id)).toContain('delivery');expect(g.find(x=>x.group==='joint')!.items.map(i=>i.id)).toContain('coffee');
});
test('a runtime without scenarioGroups gives one unlabelled group in today\'s order, and the arm presets say why they cannot run',()=>{const g=pickerGroups(presets,health({}));
 expect(g).toHaveLength(1);expect(g[0]!.group).toBeNull();expect(g[0]!.items.map(i=>i.id)).toEqual(pickerItems(presets,health({})).map(i=>i.id));
 expect(g[0]!.items.find(i=>i.id==='arm-mock')).toMatchObject({runnable:false});expect(g[0]!.items.find(i=>i.id==='arm-mock')!.reasons.length).toBeGreaterThan(0);
 expect(scenarioPicker(g,'coffee',true)).not.toContain('picker-group');
});
test('a runtime that cannot read arm-cell-v1 (lab:irsim, lab:webots, offline) disables the arm mock preset with the server\'s reason',()=>{
 const h=health({scenarioGroups:{'ARM-PP01':'arm',BV01:'joint',FD01:'serve'}}),off={...h,scenarioRequirementsByBackendSet:{'ARM-PP01':{'mock-arm':{supported:false,required:['mock_arm'],reasonCodes:['ARM_CELL_FIXTURE_UNAVAILABLE']}}}};
 expect(pickerItems(presets,h).find(i=>i.id==='arm-mock')).toMatchObject({runnable:true,reasons:[]});
 expect(pickerItems(presets,off).find(i=>i.id==='arm-mock')).toMatchObject({runnable:false,reasons:['ARM_CELL_FIXTURE_UNAVAILABLE']});
 expect(scenarioPicker(pickerGroups(presets,off),'coffee',true)).toContain('<code>ARM_CELL_FIXTURE_UNAVAILABLE</code>');
 expect(pickerItems(presets,off).find(i=>i.id==='delivery')!.runnable).toBe(pickerItems(presets,h).find(i=>i.id==='delivery')!.runnable); // nothing else moves
});
test('no health answer: every preset listed, nothing claimed',()=>{expect(pickerGroups(presets,null)).toHaveLength(1);expect(pickerGroups(presets,null)[0]!.items.every(i=>i.runnable)).toBe(true);});
test('the picker draws one headed list per group; each preset button keeps its action and disabled state',()=>{
 const g=pickerGroups(presets,health({scenarioGroups:{'ARM-PP01':'arm',BV01:'joint',FD01:'serve'}})),html=scenarioPicker(g,'arm-mock',true);
 expect(html.match(/class="picker-group"/g)).toHaveLength(3);
 expect(html.indexOf('Tay máy')).toBeLessThan(html.indexOf('Ghép'));expect(html.indexOf('Ghép')).toBeLessThan(html.indexOf('Robot phục vụ'));
 expect(/<button[^>]*data-value="arm-mock"[^>]*>/.exec(html)![0]).toContain('aria-pressed="true"');expect(/<button[^>]*data-value="arm-mujoco"[^>]*>/.exec(html)![0]).toMatch(/\sdisabled/);
});
test.each(['vi','ja','en'] as const)('every new string exists in %s',lang=>{
 setLocale(lang);
 const want={vi:['Tay máy','Ghép','Robot phục vụ','Cell tay máy'],ja:['アーム','連携','配膳ロボット','アームセル'],en:['Arm','Joint','Serve robot','Arm cell']}[lang];
 const g=pickerGroups(presets,health({scenarioGroups:{'ARM-PP01':'arm',BV01:'joint',FD01:'serve'}}));
 expect(g.map(x=>x.label)).toEqual(want.slice(0,3));
 for(const id of ['arm-mock','arm-mujoco']){const i=g[0]!.items.find(x=>x.id===id)!;expect(i.title).toContain(want[3]);expect(i.summary.length).toBeGreaterThan(20);}
 const html=scenarioPicker(g,'coffee',true);expect(html).not.toContain('undefined');for(const l of want.slice(0,3))expect(html).toContain(`>${l}</h3>`);
 setLocale('vi');
});
