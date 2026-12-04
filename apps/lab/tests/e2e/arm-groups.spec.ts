// WEB18 (A0): the scenario picker's three track groups (Arm, Joint, Serve robot) as the runtime names them, in three languages at three widths under reduced motion:
// headed groups in that order, no serious axe violation, no horizontal overflow. A second pass with a runtime that predates scenarioGroups gives today's one list.
// No runtime needed: /lab/v2/health is answered by a Playwright route (a mock runtime's shape); nothing else of the runtime is called before pairing.
import {test,expect,type Page} from '@playwright/test';
import axe from 'axe-core';
import {openScenarioPicker} from '../support/twin';
declare global { interface Window { axe: typeof axe } }
const dir=process.env.LAB_EVIDENCE_DIR;
const serious=(page:Page)=>page.evaluate(async()=>{const r=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}});return r.violations.filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>({id:v.id,nodes:v.nodes.slice(0,3).map(n=>n.target.join(' '))}));});
const noOverflow=(page:Page)=>page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1);
const live=(id:string)=>({id,modes:['mock'],installed:true,compatible:true,reachable:true,commissioned:true,enabled:true});
const GROUPS={'ARM-PP01':'arm',BV01:'joint','FD02-cups':'joint','CAMPAIGN-FD02-FD07-BV01-BV03':'joint',FD01:'serve',FD07:'serve'} as const;
/** A mock runtime; without groups it is one from before A0 (no mock-arm set, no ARM-PP01). */
const health=(groups:boolean)=>({protocolMajors:[1,2],sourceCommit:'a'.repeat(40),schemaHash:'b'.repeat(64),scenarioIds:Object.keys(GROUPS).filter(id=>groups||id!=='ARM-PP01'),features:{readiness:false},
 backends:[live('mock_amr'),live('mock_coffee'),live('mock_arm')],
 backendSets:[{id:'mock-default',mode:'mock',access:'simulated',backends:['mock_amr','mock_coffee','mock_arm']},{id:'mock-amr',mode:'mock',access:'simulated',backends:['mock_amr']},...groups?[{id:'mock-arm',mode:'mock',access:'simulated',backends:['mock_arm']}]:[]],
 ...groups?{scenarioGroups:GROUPS}:{}});
const open=async(page:Page,groups:boolean,width:number,lang:string)=>{
 await page.route(url=>!url.href.startsWith('http://127.0.0.1')&&!url.href.startsWith('http://localhost')&&!url.href.startsWith('data:')&&!url.href.startsWith('blob:'),r=>r.abort());
 await page.route('**/lab/v2/health',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(health(groups))}));
 await page.setViewportSize({width,height:900});await page.emulateMedia({reducedMotion:'reduce'});
 const answered=page.waitForResponse('**/lab/v2/health');
 await page.goto('/#twin');await answered;await page.getByRole('button',{name:lang,exact:true}).click();await page.evaluate(()=>document.fonts.ready);
 await openScenarioPicker(page);
};
const HEADINGS={VI:['Tay máy','Ghép','Robot phục vụ'],JA:['アーム','連携','配膳ロボット'],EN:['Arm','Joint','Serve robot']} as const;
for(const width of [390,768,1440])for(const lang of ['VI','JA','EN'] as const)test(`scenario groups at ${width}px in ${lang}: three headed groups, arm first, no serious accessibility violation, no horizontal overflow`,async({page})=>{
 await open(page,true,width,lang);
 await expect(page.locator('#twin-picker .picker-group h3')).toHaveText([...HEADINGS[lang]]);
 const arm=page.locator('#twin-picker .picker-group').first().locator('[data-action="twin-preset"]');
 expect(await arm.evaluateAll(b=>b.map(x=>x.getAttribute('data-value')))).toEqual(['arm-mock','arm-mujoco']);
 await expect(arm.first()).toBeEnabled();await expect(arm.nth(1)).toBeDisabled();await expect(arm.nth(1).getByTestId('picker-reasons')).toContainText(/[A-Z_]{6,}/);
 await page.addScriptTag({content:axe.source});
 expect(await serious(page)).toEqual([]);expect(await noOverflow(page),'overflow').toBe(true);
 if(dir)await page.screenshot({path:`${dir}/WEB18-groups-${width}-${lang}.png`});
});
test('a runtime without scenarioGroups: one list in today\'s order, no group headings; the arm presets say why they cannot run',async({page})=>{
 await open(page,false,1440,'VI');
 await expect(page.locator('#twin-picker .picker-group')).toHaveCount(0);await expect(page.locator('#twin-picker .picker-list')).toHaveCount(1);
 const states=await page.locator('#twin-picker [data-action="twin-preset"]').evaluateAll(b=>b.map(x=>(x as HTMLButtonElement).disabled));
 expect(states[0]).toBe(false);expect(states.slice(states.indexOf(true)).every(Boolean)).toBe(true);
 for(const id of ['arm-mock','arm-mujoco']){const b=page.locator(`#twin-picker [data-value="${id}"]`);await expect(b).toBeDisabled();await expect(b.getByTestId('picker-reasons')).toContainText(/[A-Z_]{6,}/);}
 if(dir)await page.screenshot({path:`${dir}/WEB18-no-groups-1440-VI.png`});
});
