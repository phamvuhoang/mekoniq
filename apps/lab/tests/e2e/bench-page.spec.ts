import {test,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import axe from 'axe-core';
const fixture=fileURLToPath(new URL('../fixtures/bench-record-sim/',import.meta.url));
const headings={EN:['Kit','Case results','Measured and virtual','Sensors'],VI:['Bộ kit','Nghiệm thu','Thật so với ảo','Cảm biến'],JA:['キット','試験結果','測定と仮想','センサー']};
for(const [lang,labels] of Object.entries(headings))for(const width of [390,1024,1440])test(`KTW03/04 offline bench, ${lang}, ${width}px`,async({page})=>{
 const runtime:string[]=[];page.on('request',req=>{if(/\/lab\/v[12]\//.test(req.url()))runtime.push(req.url());});
 await page.setViewportSize({width,height:900});await page.goto('/#bench');
 await page.getByRole('button',{name:lang,exact:true}).click();
 const input=page.locator('#bench-import');await expect(input).toHaveCount(1,{timeout:2000});
 await input.setInputFiles(fixture);for(const name of labels)await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
 await expect(page.getByTestId('bench-banner')).toContainText(({EN:'Simulated slave',VI:'Slave giả',JA:'模擬スレーブ'})[lang]!);
 await expect(page.getByTestId('bench-parameter-torque')).toContainText('—');
 if(process.env.LAB_BENCH_SCREENS&&lang==='EN'){await page.getByRole('heading',{level:1}).scrollIntoViewIfNeeded();await page.screenshot({path:process.env.LAB_BENCH_SCREENS+'/bench-'+width+'.png'});}
 const caseButton=page.getByRole('button',{name:'KSN01',exact:true});
 await caseButton.focus();await page.keyboard.press('Tab');await page.keyboard.press('Shift+Tab');await expect(caseButton).toBeFocused();
 await page.keyboard.press('Enter');
 await expect(page.getByTestId('bench-case-chart').getByRole('img')).toBeVisible();
 await expect(page.getByTestId('bench-case-chart').locator('polyline[data-series=LiDAR]')).toHaveAttribute('points',/^70[.0-9]*,/);
 await expect(page.getByTestId('bench-case-chart')).toContainText('KSN01');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.addScriptTag({content:axe.source});
 const violations=await page.evaluate(async()=>{const r=await window.axe.run('#bench-page',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});return r.violations.filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>v.id);});
 expect(violations).toEqual([]);expect(runtime).toEqual([]);

});

// Optional independent artifacts copied from the bench operator; the committed fixture always runs above.
if(process.env.LAB_BENCH_COMPARE_DIR)test('opens the operator comparison in the browser, retains failed cases and renders four time-aligned channels',async({page})=>{
 await page.goto('/#bench');await page.getByRole('button',{name:'EN',exact:true}).click();
 await page.setInputFiles('#bench-import',process.env.LAB_BENCH_COMPARE_DIR!);
 await expect(page.getByTestId('bench-banner')).toContainText('Simulated slave');
 await expect(page.locator('#bench-trial option')).toHaveCount(60);
 for(const [id,status] of [['KCL03','Tested'],['KCL04','Not run'],['KSN02','Failed'],['KSN06','Failed'],['KSN07','Not run']]){
  await expect(page.getByRole('button',{name:id,exact:true}).locator('xpath=ancestor::tr')).toContainText(status);
 }
 await page.getByRole('button',{name:'KCL03',exact:true}).click();
 const plot=page.getByTestId('bench-case-chart');
 await expect(plot.locator('polyline')).toHaveCount(4);await expect(plot.getByRole('img')).toBeVisible();
 await expect(page.getByRole('heading',{name:'Estimated reaction distance'})).toBeVisible();
 if(process.env.LAB_BENCH_SCREENS)await plot.screenshot({path:process.env.LAB_BENCH_SCREENS+'/comparison.png'});
});
if(process.env.LAB_BENCH_LEGACY_DIR)for(const name of ['a-record','b-record','c-record'])test('opens historical record '+name,async({page})=>{
 await page.goto('/#bench');await page.getByRole('button',{name:'EN',exact:true}).click();
 await page.setInputFiles('#bench-import',process.env.LAB_BENCH_LEGACY_DIR+'/'+name);
 await expect(page.getByTestId('bench-banner')).toContainText('Simulated slave');
 await expect(page.getByRole('button',{name:'KID02',exact:true})).toBeVisible();
});
