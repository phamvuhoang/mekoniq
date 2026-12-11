import {test,expect,type Locator} from '@playwright/test';
import axe from 'axe-core';
const token=process.env.LAB_TEST_PAIRING_TOKEN;
test('WEB24 keyboard teaching on the paired mock in three languages and widths',async({page})=>{
 test.skip(!token,'Requires the real exported runtime launcher.');test.setTimeout(180000);
 await page.goto('/#arm-cell');
 const b=(a:string)=>page.locator('[data-action="'+a+'"]');
 const tabTo=async(target:Locator)=>{for(let i=0;i<120;i++){if(await target.evaluate(el=>el===document.activeElement))return;await page.keyboard.press('Tab');}throw Error('Control unreachable by Tab');};
 await tabTo(b('arm-cell-teach'));await page.keyboard.press('Enter');
 await tabTo(page.locator('#teach-code'));await page.keyboard.insertText(token!);await page.keyboard.press('Tab');await page.keyboard.press('Enter');
 await expect(b('teach-start')).toBeEnabled();await tabTo(b('teach-start'));await page.keyboard.press('Enter');
 await expect(page.locator('#teach-observed')).toContainText('rad');const receipt=page.waitForResponse(r=>r.url().endsWith('/actions')&&r.request().postDataJSON()?.kind==='jog');await page.keyboard.down('ArrowRight');await receipt;await page.keyboard.up('ArrowRight');
 await expect(page.locator('#teach-observed')).toContainText('0.0010');
 await page.keyboard.press('Tab');expect(await page.evaluate(()=>document.activeElement?.matches(':focus-visible'))).toBe(true);
 await tabTo(b('teach-save'));await page.keyboard.press('Enter');await expect(page.locator('#teach-points')).toContainText('point-1');
 await tabTo(b('teach-add'));await page.keyboard.press('Space');await expect(page.locator('#teach-steps li')).toHaveCount(1);
 await tabTo(b('teach-store'));await page.keyboard.press('Enter');await expect(b('teach-restore')).toContainText('demo');
 await tabTo(b('teach-restore'));await page.keyboard.press('Enter');await expect(b('teach-import-run')).toContainText('demo');
 await tabTo(b('teach-run'));await page.keyboard.press('Enter');await expect(page.locator('#teach-jobs')).toContainText('completed',{timeout:30000});
 await page.addScriptTag({content:axe.source});
 for(const width of [390,768,1440])for(const lang of ['VI','JA','EN']){
  await page.setViewportSize({width,height:900});await page.getByRole('button',{name:lang,exact:true}).click();
  expect(await page.evaluate(async()=>{const r=await window.axe.run('[data-testid="arm-teach"]',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});return r.violations.filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}));}),lang+' '+width).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),lang+' '+width).toBe(true);
 }
 await b('teach-end').click();
});
