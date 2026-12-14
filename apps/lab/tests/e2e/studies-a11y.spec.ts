// WEB42: the studies page at three widths in three languages: no serious axe violation on the document, none at all inside the page, no horizontal overflow; every control is reached with Tab.
import {test,expect,type Page} from '@playwright/test';
import axe from 'axe-core';
declare global { interface Window { axe: typeof axe } }
const violations=(page:Page,selector?:string)=>page.evaluate(async sel=>{const r=await window.axe.run(sel?document.querySelector(sel)!:document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}});return r.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.slice(0,3).map(n=>n.target.join(' '))}));},selector);
const serious=async(page:Page)=>(await violations(page)).filter(v=>v.impact==='serious'||v.impact==='critical');
const noOverflow=(page:Page)=>page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1);
const lines=new Map<string,string>();
for(const width of [390,1024,1440])for(const lang of ['VI','JA','EN'])test(`WEB42 studies at ${width}px in ${lang}: no serious accessibility violation, no horizontal overflow`,async({page})=>{
 await page.route(u=>!u.href.startsWith('http://127.0.0.1')&&!u.href.startsWith('http://localhost')&&!u.href.startsWith('data:')&&!u.href.startsWith('blob:'),r=>r.abort());
 await page.setViewportSize({width,height:900});await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto('/#studies');await page.getByRole('button',{name:lang,exact:true}).click();await page.evaluate(()=>document.fonts.ready);await page.addScriptTag({content:axe.source});
 for(const model of ['drive-v1','energy-v1','stop-distance-v1']){
  await page.locator('#study-model').selectOption(model);await page.locator('[data-action="study-seek"]').first().click();await page.locator('.ladder-rungs > li[data-rung="3"] summary').click();
  expect(await serious(page),model).toEqual([]);expect(await violations(page,'[data-testid="studies"]'),`inside the page (${model})`).toEqual([]);expect(await noOverflow(page),`overflow (${model})`).toBe(true);
 }
 const line=(await page.getByTestId('study-always').textContent())!.trim();expect(line.length).toBeGreaterThan(10);
 if(width===390){for(const other of lines.values())expect(line).not.toBe(other);lines.set(lang,line);}
});
test('WEB42 every control of the page is reached with Tab alone',async({page})=>{
 await page.goto('/#studies');await page.getByRole('button',{name:'EN',exact:true}).click();
 type K={__k:(e:Element)=>string};
 // one name per control: its id, else its action and value, else the rung of its <summary>
 await page.evaluate(()=>{(window as unknown as K).__k=e=>e.id||`${e.getAttribute('data-action')??e.tagName}:${e.getAttribute('data-value')??e.closest('[data-rung]')?.getAttribute('data-rung')??''}`;});
 const wanted=await page.getByTestId('studies').locator('input:not([disabled]),select,button:not([disabled]),summary').evaluateAll(els=>els.map(e=>(window as unknown as K).__k(e)));
 await page.locator('#study-model').focus();const seen=new Set(['study-model']);
 for(let i=0;i<wanted.length+5;i++){
  await page.keyboard.press('Tab');
  const k=await page.evaluate(()=>{const e=document.activeElement;return e&&e.closest('[data-testid="studies"]')?(window as unknown as K).__k(e):null;});
  if(k===null)break;seen.add(k);
 }
 expect(wanted.length).toBeGreaterThan(20);expect(wanted.filter(w=>!seen.has(w))).toEqual([]);
});
