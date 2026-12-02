// WEB15: the Venue page (editor with the sample model, then the sample report) at three widths and three languages under reduced motion: no serious axe violation,
// no horizontal overflow; the drawing tools are reachable by keyboard and the numeric form adds elements without a pointer.
import {test,expect,type Page} from '@playwright/test';
import axe from 'axe-core';
declare global { interface Window { axe: typeof axe } }
const serious=(page:Page)=>page.evaluate(async()=>{const r=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}});return r.violations.filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>({id:v.id,nodes:v.nodes.slice(0,3).map(n=>n.target.join(' '))}));});
const noOverflow=(page:Page)=>page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1);
for(const width of [390,1024,1440])for(const lang of ['VI','JA','EN'])test(`Venue page at ${width}px in ${lang}: no serious accessibility violation, no horizontal overflow`,async({page})=>{
 await page.route(url=>!url.href.startsWith('http://127.0.0.1')&&!url.href.startsWith('http://localhost')&&!url.href.startsWith('data:')&&!url.href.startsWith('blob:'),r=>r.abort());
 await page.setViewportSize({width,height:900});await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto('/#venue');await page.getByRole('button',{name:lang,exact:true}).click();await page.evaluate(()=>document.fonts.ready);await page.addScriptTag({content:axe.source});
 expect(await serious(page),'empty').toEqual([]);expect(await noOverflow(page),'overflow (empty)').toBe(true);
 await page.locator('[data-action="venue-sample-model"]').click();await expect(page.locator('#venue-svg')).toBeVisible();
 expect(await serious(page),'editor').toEqual([]);expect(await noOverflow(page),'overflow (editor)').toBe(true);
 await page.locator('[data-action="venue-sample-report"]').click();await expect(page.getByTestId('venue-report')).toBeVisible();
 expect(await serious(page),'report').toEqual([]);expect(await noOverflow(page),'overflow (report)').toBe(true);
});
test('keyboard only: choose the wall tool and add a wall by numbers',async({page})=>{
 await page.goto('/#venue');await page.getByRole('button',{name:'EN',exact:true}).click();
 await page.getByRole('button',{name:'Build by hand'}).focus();await page.keyboard.press('Enter');
 const wall=page.getByRole('radio',{name:'Wall'});await wall.focus();await page.keyboard.press('Enter');await expect(page.getByRole('radio',{name:'Wall'})).toHaveAttribute('aria-checked','true');
 for(const [k,v] of [['x0','2'],['y0','0'],['x1','2.2'],['y1','3']]){await page.locator(`#venue-n-${k}`).focus();await page.keyboard.type(v);}
 await page.getByRole('button',{name:'Add',exact:true}).focus();await page.keyboard.press('Enter');
 await expect(page.getByTestId('venue-elements')).toContainText('W1');
});
