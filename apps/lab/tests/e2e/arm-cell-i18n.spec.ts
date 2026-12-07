// WEB21 (A1): the Arm cell page on the shipped sample at three widths and three languages under reduced motion: no serious or critical axe violation, no horizontal
// overflow, every number field labelled, and Tab reaches every field and button of the page.
import {test,expect,type Page} from '@playwright/test';
import axe from 'axe-core';
declare global { interface Window { axe: typeof axe } }
const serious=(page:Page)=>page.evaluate(async()=>{const r=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}});return r.violations.filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>({id:v.id,nodes:v.nodes.slice(0,3).map(n=>n.target.join(' '))}));});
const noOverflow=(page:Page)=>page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1);
for(const width of [390,768,1440])for(const lang of ['VI','JA','EN'])test(`Arm cell page at ${width}px in ${lang}`,async({page})=>{
 await page.route(url=>url.pathname.startsWith('/lab/')||!['127.0.0.1','localhost'].includes(url.hostname)&&!url.href.startsWith('data:')&&!url.href.startsWith('blob:'),r=>r.abort());
 await page.setViewportSize({width,height:900});await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto('/#arm-cell');await page.getByRole('button',{name:lang,exact:true}).click();await page.evaluate(()=>document.fonts.ready);await page.addScriptTag({content:axe.source});
 expect(await serious(page),'empty').toEqual([]);expect(await noOverflow(page),'overflow (empty)').toBe(true);
 await page.locator('[data-action="arm-cell-sample"]').click();await expect(page.getByTestId('arm-cell-report')).toBeVisible();
 expect(await serious(page),'sample').toEqual([]);expect(await noOverflow(page),'overflow (sample)').toBe(true);
 // every number field has a label of its own
 const fields=page.locator('[data-testid="arm-cell-fields"] input');expect(await fields.count()).toBe(14);
 for(const f of await fields.all())expect((await f.evaluate((e:HTMLInputElement)=>e.labels?.[0]?.textContent??'')).trim()).not.toBe('');
});
test('Tab reaches every field and button of the page',async({page})=>{
 await page.route(url=>url.pathname.startsWith('/lab/'),r=>r.abort());
 await page.goto('/#arm-cell');await page.getByRole('button',{name:'EN',exact:true}).click();await page.locator('[data-action="arm-cell-sample"]').click();await expect(page.getByTestId('arm-cell-report')).toBeVisible();
 const want=await page.locator('[data-testid="arm-cell-page"]').evaluate(p=>[...p.querySelectorAll('input:not([disabled]),button:not([disabled])')].map(e=>e.id||e.getAttribute('data-action')||''));
 await page.locator('#arm-cell-import').focus();const seen=new Set<string>();
 for(let i=0;i<want.length*2&&seen.size<want.length;i++){const id=await page.evaluate(()=>{const e=document.activeElement as HTMLElement|null;return e?.closest('[data-testid="arm-cell-page"]')?(e.id||e.getAttribute('data-action')||''):'';});if(id)seen.add(id);await page.keyboard.press('Tab');}
 expect(want.filter(w=>!seen.has(w))).toEqual([]);
});
