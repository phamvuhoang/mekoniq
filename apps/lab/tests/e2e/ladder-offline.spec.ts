// S-LADDER WEB38 (offline part): the evidence ladder strip on the arm task sample (#assembly), the venue sample (#venue) and the deployment page, with every request outside
// the page's own origin and every runtime request aborted. Seven rungs in reading order, each with its status in words; a rung opens by pointer and by keyboard; three widths
// by three languages with no serious axe violation, no page overflow and no overflowing rung (Review Focus 5).
import {test,expect,type Page} from '@playwright/test';
import axe from 'axe-core';
declare global { interface Window { axe: typeof axe } }
const serious=(page:Page)=>page.evaluate(async()=>{const r=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}});return r.violations.filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>({id:v.id,nodes:v.nodes.slice(0,3).map(n=>n.target.join(' '))}));});
const noOverflow=(page:Page)=>page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1);
const rungOverflow=(page:Page)=>page.locator('.ladder-rungs > li').evaluateAll(els=>els.filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>`${e.closest('[data-testid]')?.getAttribute('data-testid')}:${e.getAttribute('data-rung')}`));
const offline=async(page:Page,baseURL:string|undefined)=>{
 const origin=new URL(baseURL!).origin,blocked:string[]=[];
 page.on('response',r=>{if(new URL(r.url()).pathname.startsWith('/lab/'))blocked.push(`ANSWERED ${r.url()}`);});
 await page.route(url=>url.protocol!=='data:'&&url.protocol!=='blob:'&&(url.origin!==origin||url.pathname.startsWith('/lab/')),r=>{blocked.push(r.request().url());return r.abort();});
 await page.emulateMedia({reducedMotion:'reduce'});
 return blocked;
};
const go=async(page:Page,hash:string,lang:string)=>{await page.goto(`/#${hash}`);await page.getByRole('button',{name:lang,exact:true}).click();};
const armSample=async(page:Page)=>{await page.locator('[data-action="el-sample"][data-value="arm-task"]').click();await expect(page.getByTestId('sample-verify')).toHaveAttribute('data-ok','true');await expect(page.getByTestId('arm-ladder')).toBeVisible();};
const venueSamples=async(page:Page,model:boolean)=>{
 if(model){await page.locator('[data-action="venue-sample-model"]').click();await expect(page.locator('#venue-svg')).toBeVisible();}
 await page.locator('[data-action="venue-sample-report"]').click();await expect(page.getByTestId('venue-ladder')).toBeVisible();
};

test('arm task sample in EN: the strip, claim 1 (rung 2 not drawn here), rungs 3–5 floating, nothing reaches the runtime',async({page,baseURL})=>{
 const blocked=await offline(page,baseURL);await go(page,'assembly','EN');await expect(page.getByTestId('samples')).toBeVisible();
 await page.getByRole('button',{name:'Arm task report'}).click();
 const l=page.getByTestId('arm-ladder');await expect(l).toHaveAttribute('data-claim','1');await expect(l.locator('li[data-rung]')).toHaveCount(7);
 for(const n of ['3','4','5'])await expect(l.locator(`li[data-rung="${n}"]`)).toHaveAttribute('data-note','floating');
 await expect(page.getByTestId('arm-ladder-summary')).toContainText('Declared.');await expect(page.getByTestId('arm-ladder-summary')).toContainText('Not accepted by a person.');
 // the Lab still probes its runtime; every probe was aborted and none was answered
 expect(blocked.filter(u=>u.startsWith('ANSWERED'))).toEqual([]);
});
test('a rung opens by pointer and by keyboard, with its evidence and what it does not prove',async({page,baseURL})=>{
 await offline(page,baseURL);await go(page,'assembly','EN');await armSample(page);
 const l=page.getByTestId('arm-ladder'),four=l.locator('li[data-rung="4"]');
 await four.locator('summary').click();
 await expect(four.locator('details')).toHaveAttribute('open','');await expect(four).toContainText('Does not prove: That the model matches the device');await expect(four).toContainText('mujoco 3.17.0');
 await four.locator('summary').click();await expect(four.locator('details')).not.toHaveAttribute('open','');
 await l.locator('li[data-rung="3"] summary').focus();await page.keyboard.press('Tab');
 await expect(four.locator('summary')).toBeFocused();await page.keyboard.press('Enter');
 await expect(four.locator('details')).toHaveAttribute('open','');await expect(four).toContainText('Does not prove: That the model matches the device');
});
test('reading order: seven rungs 1 to 7, each with its status visible in words',async({page,baseURL})=>{
 await offline(page,baseURL);await go(page,'assembly','EN');await armSample(page);
 const items=page.getByTestId('arm-ladder').locator('li[data-rung]');
 expect(await items.evaluateAll(els=>els.map(e=>e.getAttribute('data-rung')))).toEqual(['1','2','3','4','5','6','7']);
 for(let i=0;i<7;i++)await expect(items.nth(i).locator('.state-text')).toBeVisible();
 await expect(items.nth(5).locator('.state-text')).toHaveText('not run');await expect(items.nth(2).locator('.state-text')).toHaveText('tested, not connected downward');
});
test('venue in EN, sample model then sample report: claim 3, the site gates blocked externally',async({page,baseURL})=>{
 await offline(page,baseURL);await go(page,'venue','EN');await venueSamples(page,true);
 const l=page.getByTestId('venue-ladder');await expect(l).toHaveAttribute('data-claim','3');await expect(l.locator('li[data-rung="6"]')).toHaveAttribute('data-status','blocked_external');
});
test('venue in EN, the sample report alone: claim 1, rung 2 says this page does not draw the model',async({page,baseURL})=>{
 await offline(page,baseURL);await go(page,'venue','EN');await venueSamples(page,false);
 const l=page.getByTestId('venue-ladder'),two=l.locator('li[data-rung="2"]');await expect(l).toHaveAttribute('data-claim','1');
 await two.locator('summary').click();await expect(two.locator('.ladder-reason')).toHaveText('This page does not draw the model');
});
test('deployment in EN: three ladders beside the readiness list, all claiming nothing with nothing loaded; the five readiness rows stay',async({page,baseURL})=>{
 await offline(page,baseURL);await go(page,'deployment','EN');
 const d=page.getByTestId('deployment-ladders');await expect(d).toBeVisible();
 for(const s of ['arm_task','venue','drive'])await expect(d.getByTestId(`deployment-ladder-${s}`)).toHaveAttribute('data-claim','0');
 await expect(d.locator('section.ladder')).toHaveCount(3);await expect(d.locator('h3')).toHaveText(['Arm task','Venue','Drive']);await expect(page.locator('.readiness-row')).toHaveCount(5);
 await expect(d.getByTestId('deployment-ladder-drive').locator('li[data-rung="2"]')).toHaveAttribute('data-status','not_applicable');
});
test('deployment after a venue draft restored from localStorage, the Venue page never opened: rung 2 of the venue is not drawn; drawing it on #venue makes it tested',async({page,baseURL})=>{
 const venue=await (await page.request.get('/samples/venue-report/venue.json')).json();
 await page.addInitScript(v=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem('mekoniq.venue.v1',JSON.stringify({draft:v,history:[]}));sessionStorage.setItem('seeded','1');}},venue);
 await offline(page,baseURL);await go(page,'deployment','EN');
 const two=page.getByTestId('deployment-ladder-venue').locator('li[data-rung="2"]');
 await expect(two).toHaveAttribute('data-status','not_run');await expect(two.locator('.ladder-reason')).toHaveText('This page does not draw the model');
 await page.goto('/#venue');await expect(page.locator('#venue-svg')).toBeVisible();
 await page.goto('/#deployment');await expect(two).toHaveAttribute('data-status','tested');
});
for(const width of [390,1024,1440])for(const lang of ['VI','JA','EN'])for(const where of ['assembly','venue','deployment'] as const)
 test(`ladder on ${where} at ${width}px in ${lang}: no serious accessibility violation, no overflow of the page or of a rung`,async({page,baseURL})=>{
  await page.setViewportSize({width,height:900});await offline(page,baseURL);await go(page,where,lang);
  if(where==='assembly')await armSample(page);else if(where==='venue')await venueSamples(page,true);else await expect(page.getByTestId('deployment-ladders')).toBeVisible();
  await page.locator('.ladder-rungs > li[data-rung="1"] summary').first().click();
  await page.evaluate(()=>document.fonts.ready);await page.addScriptTag({content:axe.source});
  expect(await serious(page)).toEqual([]);expect(await noOverflow(page)).toBe(true);expect(await rungOverflow(page)).toEqual([]);
 });
