// WEB19 (A0): the shipped arm task sample with no runtime. Every request whose origin is not the page's own is aborted (fonts, anything), and so is the runtime API; the manifest and the
// report are read back against their sha256 before they are shown, and a tampered report is refused. Also the accessibility and overflow check of the open sample.
import {test,expect,type Page} from '@playwright/test';
import axe from 'axe-core';
declare global { interface Window { axe: typeof axe } }
const open=async(page:Page,baseURL:string|undefined,lang='EN')=>{
 const origin=new URL(baseURL!).origin,blocked:string[]=[],samples:string[]=[];
 // outside the origin, and the runtime API the dev server proxies under /lab/: neither is reachable
 await page.route(url=>url.protocol!=='data:'&&url.protocol!=='blob:'&&(url.origin!==origin||url.pathname.startsWith('/lab/')),r=>{blocked.push(r.request().url());return r.abort();});
 page.on('request',r=>{if(r.url().includes('/samples/'))samples.push(r.url());});
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/#assembly');await page.getByRole('button',{name:lang,exact:true}).click();
 await expect(page.getByTestId('samples')).toBeVisible();
 return {blocked,samples,origin};
};
test('arm task sample: four completed jobs and the not_calibrated label, read back with everything outside the origin blocked',async({page,baseURL})=>{
 const {blocked,samples,origin}=await open(page,baseURL);
 await page.getByRole('button',{name:'Arm task report'}).click();
 await expect(page.getByTestId('sample-verify')).toHaveAttribute('data-ok','true');
 const s=page.getByTestId('samples'),jobs=s.getByTestId('arm-task-jobs').locator('li[data-job]');
 await expect(jobs).toHaveCount(4);await expect(s.getByTestId('arm-task-jobs').locator('li[data-status="completed"]')).toHaveCount(4);
 await expect(jobs).toHaveText([/pick-1.*completed/,/place-1.*completed/,/pick-2.*completed/,/place-2.*completed/]);
 await expect(s.getByTestId('arm-task-calibration')).toHaveText('not_calibrated');
 await expect(page.getByTestId('sample-arm-source')).toContainText(/MJ-ARM-PP01 · seed 7 · accepted: false/);
 await expect(s.getByTestId('arm-task-report')).toContainText('22/22');
 // the sample came from the page's own origin; nothing that left it got through
 expect(samples.some(u=>u.endsWith('/samples/arm-task/arm-task-report.json'))).toBe(true);expect(samples.every(u=>u.startsWith(origin+'/'))).toBe(true);
 expect(blocked.filter(u=>u.includes('/samples/'))).toEqual([]);
});
test('an arm task report that does not match its checksum is not shown',async({page,baseURL})=>{
 await open(page,baseURL);
 await page.route('**/samples/arm-task/arm-task-report.json',async r=>{const res=await r.fetch();const body=Buffer.from(await res.body());body[5]=body[5]!^1;await r.fulfill({response:res,body});});
 await page.getByRole('button',{name:'Arm task report'}).click();
 await expect(page.getByTestId('sample-verify')).toHaveAttribute('data-ok','false');
 await expect(page.getByTestId('sample-verify')).toContainText('arm-task-report.json');
 await expect(page.getByTestId('arm-task-report')).toHaveCount(0);
});
for(const lang of ['VI','JA','EN'])test(`arm task sample at 390px in ${lang}: no serious accessibility violation, no horizontal overflow`,async({page,baseURL})=>{
 await page.setViewportSize({width:390,height:900});await open(page,baseURL,lang);
 await page.locator('[data-action="el-sample"][data-value="arm-task"]').click();await expect(page.getByTestId('samples').getByTestId('arm-task-report')).toBeVisible();
 await page.evaluate(()=>document.fonts.ready);await page.addScriptTag({content:axe.source});
 const serious=await page.evaluate(async()=>{const r=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}});return r.violations.filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>({id:v.id,nodes:v.nodes.slice(0,3).map(n=>n.target.join(' '))}));});
 expect(serious).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1)).toBe(true);
});
