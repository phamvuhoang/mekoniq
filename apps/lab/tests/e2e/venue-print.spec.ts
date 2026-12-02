// RDY02: the readiness report prints: under print media only the report shows (no editor, no navigation, no buttons) and it renders to a PDF. With
// LAB_R6_ARTIFACT_DIR set the PDF is kept as the run's artifact.
import {test,expect} from '@playwright/test';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
test('the sample report prints alone and renders to a PDF in each language',async({page})=>{
 await page.route(url=>!url.href.startsWith('http://127.0.0.1')&&!url.href.startsWith('http://localhost')&&!url.href.startsWith('data:')&&!url.href.startsWith('blob:'),r=>r.abort());
 for(const lang of ['VI','JA','EN']){
  await page.emulateMedia({media:'screen'});
  await page.goto('/#venue');await page.getByRole('button',{name:lang,exact:true}).click();
  await page.locator('[data-action="venue-sample-model"]').click();await expect(page.locator('#venue-svg')).toBeVisible();
  await page.locator('[data-action="venue-sample-report"]').click();await expect(page.getByTestId('venue-report')).toBeVisible();
  await page.emulateMedia({media:'print'});
  await expect(page.getByTestId('venue-report')).toBeVisible();
  for(const hidden of ['#venue-svg','.sidebar','.topbar','[data-action="venue-print"]','.venue-check'])await expect(page.locator(hidden).first()).toBeHidden();
  const pdf=await page.pdf({format:'A4',printBackground:false});
  expect(pdf.subarray(0,5).toString()).toBe('%PDF-');
  const pages=(pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g)??[]).length;expect(pages).toBeGreaterThan(0);expect(pages).toBeLessThan(8);
  if(process.env.LAB_R6_ARTIFACT_DIR){mkdirSync(process.env.LAB_R6_ARTIFACT_DIR,{recursive:true});writeFileSync(join(process.env.LAB_R6_ARTIFACT_DIR,`venue-report-${lang.toLowerCase()}.pdf`),pdf);}
 }
});
