// WEB36 (S-SCAN plan 04 Task 19): the Venue page with a capture, in two states (marking a preview slice; an observed revision with its final slice, capture report
// and readiness report) at three widths and three languages under reduced motion: no serious axe violation, no horizontal overflow; the unknown layer, the legend,
// the generated-data label, the model issues and the capture report are shown, and a scan-born draft takes door widths and bases from the scan, by keyboard too.
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test,expect,type Page} from '@playwright/test';
import axe from 'axe-core';
declare global { interface Window { axe: typeof axe } }
const S=fileURLToPath(new URL('../../public/samples/venue-capture/',import.meta.url));
const serious=(page:Page)=>page.evaluate(async()=>{const r=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}});return r.violations.filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>({id:v.id,nodes:v.nodes.slice(0,3).map(n=>n.target.join(' '))}));});
const noOverflow=(page:Page)=>page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1);
const open=async(page:Page,lang:string,width=1440)=>{
 await page.route(url=>!url.href.startsWith('http://127.0.0.1')&&!url.href.startsWith('http://localhost')&&!url.href.startsWith('data:')&&!url.href.startsWith('blob:'),r=>r.abort());
 await page.setViewportSize({width,height:900});await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto('/#venue');await page.getByRole('button',{name:lang,exact:true}).click();await page.evaluate(()=>document.fonts.ready);await page.addScriptTag({content:axe.source});
 await page.setInputFiles('#venue-import',join(S,'design.json'));await expect(page.locator('#venue-svg .vz-wall')).toHaveCount(2);
};
const observed=async(page:Page)=>{
 await page.setInputFiles('#venue-capture-open',['observed.json','slice-final.json','slice-final.png','report.json','readiness.json'].map(f=>join(S,f)));
 await expect(page.getByTestId('venue-capture-report')).toBeVisible();
};
for(const width of [390,1024,1440])for(const lang of ['VI','JA','EN'])test(`WEB36 capture states at ${width}px in ${lang}: no serious accessibility violation, no horizontal overflow`,async({page})=>{
 await open(page,lang,width);
 await page.setInputFiles('#venue-capture-open',['slice-preview.json','slice-preview.png','survey.json'].map(f=>join(S,f)));await expect(page.getByTestId('venue-capture-marking')).toBeVisible();
 expect(await serious(page),'marking').toEqual([]);expect(await noOverflow(page),'overflow (marking)').toBe(true);
 await observed(page);
 expect(await serious(page),'observed').toEqual([]);expect(await noOverflow(page),'overflow (observed)').toBe(true);
 await expect(page.locator('#venue-svg .vz-unknown')).toBeVisible();await expect(page.getByTestId('venue-legend').locator('li')).toHaveCount(3);
 await expect(page.getByTestId('venue-capture-generated')).toBeVisible();await expect(page.getByTestId('venue-model-issues')).toContainText('CAPTURE_SYNTHETIC');
 await expect(page.locator('[data-testid="vc-check"] tbody tr')).toHaveCount(4);await expect(page.locator('[data-testid="vc-survey"] li[data-state="measured"]')).toHaveCount(1);
 await expect(page.getByTestId('vc-differences')).toContainText('W-mid-n');
 await expect(page.locator('select[id^="venue-op-basis-"]').first()).toBeDisabled();
 await page.check('#venue-show-design');await expect(page.locator('#venue-svg .vz-design').first()).toBeVisible();
});
test('WEB36 keyboard only on an observed revision: the door tool adds a door whose width and basis come from the scan',async({page})=>{
 await open(page,'EN');await observed(page);
 await expect(page.locator('#venue-svg .vz-slice')).toBeVisible();
 const door=page.getByRole('radio',{name:'Door'});await door.focus();await page.keyboard.press('Enter');await expect(page.getByRole('radio',{name:'Door'})).toHaveAttribute('aria-checked','true');
 await expect(page.locator('#venue-clear')).toHaveCount(0);await expect(page.getByTestId('venue-scan-door')).toContainText('Width and basis come from the scan');
 for(const [k,v] of [['x0','3.6'],['y0','0.5'],['x1','3.6'],['y1','1.3']]){await page.locator(`#venue-n-${k}`).focus();await page.keyboard.type(v);}
 await page.getByRole('button',{name:'Add',exact:true}).focus();await page.keyboard.press('Enter');
 await expect(page.locator('#venue-op-basis-D2')).toHaveValue('derived');await expect(page.locator('#venue-op-clear-D2')).toHaveValue('0.8');
 await expect(page.getByTestId('venue-check')).toHaveCount(0);await expect(page.locator('#venue-kind')).toHaveValue('as_observed');
});
