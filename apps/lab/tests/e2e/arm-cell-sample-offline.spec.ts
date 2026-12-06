// WEB22 (A1): the shipped arm cell report sample with every runtime request refused: the station table, a printed PDF in each language naming both stations, and a
// sample whose report.json lost a byte on the way refused with its hash error (no report shown).
import {test,expect,type Page} from '@playwright/test';
const offline=(page:Page)=>page.route(url=>url.pathname.startsWith('/lab/')||!['127.0.0.1','localhost'].includes(url.hostname)&&!url.href.startsWith('data:')&&!url.href.startsWith('blob:'),r=>r.abort());
// under the plan policy the fixture's handoff needs measuring: link 6 passes 13.7 mm from the tray (limit 20 mm)
const STATIONS=[['nozzle-stand','reachable'],['handoff','needs_measurement']];

for(const lang of ['VI','JA','EN'])test(`the sample opens without a runtime and prints in ${lang}`,async({page,browserName},info)=>{
 test.skip(browserName!=='chromium','page.pdf is Chromium only');
 await offline(page);await page.goto('/#arm-cell');await page.getByRole('button',{name:lang,exact:true}).click();
 await page.locator('[data-action="arm-cell-sample"]').click();
 const rows=page.locator('[data-testid="arm-cell-report"] tr[data-station]');await expect(rows).toHaveCount(2);
 for(const [i,[s,v]] of STATIONS.entries()){await expect(rows.nth(i)).toHaveAttribute('data-station',s!);await expect(rows.nth(i)).toHaveAttribute('data-verdict',v!);}
 await expect(rows.nth(1).locator('li[data-code]')).toHaveAttribute('data-code','CLEARANCE_LOW');
 await expect(page.getByTestId('arm-cell-report-source')).toBeVisible();await expect(page.locator('[data-action="arm-cell-run"]')).toBeDisabled();
 await page.emulateMedia({media:'print'});const pdf=await page.pdf({format:'A4'});expect(pdf.length).toBeGreaterThan(10_000);
 await info.attach(`arm-cell-${lang}.pdf`,{body:pdf,contentType:'application/pdf'});
 // the printed text: the report article as it prints (the PDF stream itself is compressed)
 const printed=await page.getByTestId('arm-cell-report').innerText();for(const [s] of STATIONS)expect(printed).toContain(s);
});
test('a report.json changed on the way is refused with its hash error and no report',async({page})=>{
 await offline(page);
 await page.route('**/samples/arm-cell-report/report.json',async r=>{const res=await r.fetch(),b=Buffer.from(await res.body());b[b.length-2]^=1;await r.fulfill({response:res,body:b});});
 await page.goto('/#arm-cell');await page.getByRole('button',{name:'EN',exact:true}).click();await page.locator('[data-action="arm-cell-sample"]').click();
 await expect(page.getByTestId('arm-cell-message')).toContainText('SAMPLE_CHECKSUM report.json');await expect(page.getByTestId('arm-cell-report')).toHaveCount(0);
});
