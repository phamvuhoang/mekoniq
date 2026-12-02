// WEB16: the shipped venue sample with no runtime: every request outside the page's own origin is blocked; the model and the report are read back against the
// manifest's sha256 before they are shown, and a tampered file is refused. Building by hand works offline (no admission or report without a runtime).
import {test,expect,type Page} from '@playwright/test';
const open=async(page:Page)=>{
 await page.route(url=>!url.href.startsWith('http://127.0.0.1')&&!url.href.startsWith('http://localhost')&&!url.href.startsWith('data:')&&!url.href.startsWith('blob:'),r=>r.abort());
 await page.goto('/#venue');await page.getByRole('button',{name:'EN',exact:true}).click();await expect(page.getByTestId('venue-page')).toBeVisible();
};
test('sample report: Q1-Q4, the one-versus-two comparison and the limitations, marked as the offline sample',async({page})=>{
 await open(page);
 await page.getByRole('button',{name:'Sample report'}).click();
 await expect(page.getByTestId('venue-report-source')).toHaveText('Sample report (offline)');
 const r=page.getByTestId('venue-report');
 await expect(r.getByTestId('vr-q1').locator('tbody tr')).toHaveCount(4);
 await expect(r.getByTestId('vr-q1')).toContainText('Reachable');
 await expect(r.getByTestId('vr-q2')).toContainText('Limiting elements: D1 (door “D1”) both sides');
 await expect(r.getByTestId('vr-q4').locator('tbody tr')).toHaveCount(2);
 await expect(r.getByTestId('vr-q4')).toContainText('COMMAND_EXPIRED');
 await expect(r.getByTestId('vr-limitations').locator('li')).toHaveCount(6);
 await expect(r.getByTestId('vr-limitations')).toContainText('says nothing about safety with people');
 const dl=page.waitForEvent('download');await page.getByRole('button',{name:'Export HTML'}).click();
 expect((await dl).suggestedFilename()).toMatch(/^venue-readiness-venue-r6-sample-rev1\.html$/);
});
test('sample model opens in the editor; without a runtime the check and the assessment stay disabled',async({page})=>{
 await open(page);
 await page.getByRole('button',{name:'Sample model'}).click();
 await expect(page.locator('#venue-svg .vz-wall')).toHaveCount(2);
 await expect(page.locator('#venue-svg .vz-obstacle')).toHaveCount(4);
 await expect(page.getByTestId('venue-elements')).toContainText('D1');
 await expect(page.getByRole('button',{name:'Check on the runtime'})).toBeDisabled();
 await expect(page.getByRole('button',{name:'Assess with this robot'})).toBeDisabled();
});
test('a sample file that does not match its checksum is not shown',async({page})=>{
 await open(page);
 await page.route('**/samples/venue-report/report.json',async r=>{const res=await r.fetch();const body=Buffer.from(await res.body());body[20]=body[20]!^1;await r.fulfill({response:res,body});});
 await page.getByRole('button',{name:'Sample report'}).click();
 await expect(page.getByTestId('venue-message')).toContainText('SAMPLE_CHECKSUM report.json');
 await expect(page.getByTestId('venue-report')).toHaveCount(0);
});
test('building by hand offline: a wall by two clicks, a door and a table by numbers, a saved revision',async({page})=>{
 await open(page);
 await page.locator('#venue-w').fill('8');await page.locator('#venue-h').fill('6');
 await page.getByRole('button',{name:'Build by hand'}).click();
 const svg=page.locator('#venue-svg'),at=async(fx:number,fy:number)=>{await svg.scrollIntoViewIfNeeded();const b=(await svg.boundingBox())!;await svg.click({position:{x:b.width*fx,y:b.height*fy}});};
 await at(0.4,0.02);await expect(page.locator('#venue-svg .vz-click')).toHaveCount(1);await at(0.42,0.45);
 await expect(page.locator('#venue-svg .vz-wall')).toHaveCount(1);
 await page.getByRole('radio',{name:'Door'}).click();
 for(const [k,v] of [['x0','3.3'],['y0','2.7'],['x1','3.3'],['y1','3.6']])await page.locator(`#venue-n-${k}`).fill(v);
 await page.getByRole('button',{name:'Add',exact:true}).click();
 await expect(page.getByTestId('venue-elements')).toContainText('D1');
 await page.getByRole('radio',{name:'Table/obstacle'}).click();
 for(const [k,v] of [['x0','5'],['y0','1'],['x1','5.8'],['y1','1.8']])await page.locator(`#venue-n-${k}`).fill(v);
 await page.getByRole('button',{name:'Add',exact:true}).click();
 await expect(page.locator('#venue-svg .vz-obstacle')).toHaveCount(1);
 await page.getByRole('button',{name:'Save revision'}).click();
 await expect(page.getByTestId('venue-message')).toHaveText('Saved rev 1.');
});
