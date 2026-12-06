// WEB37 (S-SCAN plan 04 Task 20): the generated capture sample opens with no runtime, every file read back against the manifest's sha256 before anything is shown,
// and says what it is in three languages. A tampered file is refused by name. Every request outside the page's own origin is blocked.
import {test,expect,type Page} from '@playwright/test';
const openVenuePage=async(page:Page,lang:'VI'|'JA'|'EN'='VI')=>{
 await page.route(url=>!url.href.startsWith('http://127.0.0.1')&&!url.href.startsWith('http://localhost')&&!url.href.startsWith('data:')&&!url.href.startsWith('blob:'),r=>r.abort());
 await page.goto('/#venue');await page.getByRole('button',{name:lang,exact:true}).click();await expect(page.getByTestId('venue-page')).toBeVisible();
};
for(const [lang,label] of [['VI','Dữ liệu sinh, không phải hiện trường'],['JA','生成データ（現場ではありません）'],['EN','Generated data, not a site']] as const)test(`WEB37 the capture sample opens offline and says what it is (${lang})`,async({page})=>{
 await openVenuePage(page,lang);await page.click('[data-action="venue-sample-capture"]');
 await expect(page.getByTestId('venue-capture-generated')).toHaveText(label);await expect(page.getByTestId('venue-capture-report')).toContainText(label);
 await expect(page.locator('#venue-svg .vz-unknown')).toBeVisible();await expect(page.locator('#venue-svg .vz-slice')).toBeVisible();
 await expect(page.getByTestId('venue-report-source')).toBeVisible();await expect(page.locator('[data-testid="vr-q1"] tr[data-reachable="survey"]')).not.toHaveCount(0);
 await expect(page.locator('[data-action="venue-admit"]')).toBeDisabled();await expect(page.locator('[data-action="venue-assess"]')).toBeDisabled();
});
test('WEB37 a tampered sample file is refused by name',async({page})=>{
 await page.route('**/samples/venue-capture/report.json',r=>r.fulfill({body:'{"documentType":"venue-capture-report"}',contentType:'application/json'}));
 await openVenuePage(page);await page.click('[data-action="venue-sample-capture"]');
 await expect(page.getByTestId('venue-message')).toContainText('SAMPLE_CHECKSUM report.json');await expect(page.getByTestId('venue-capture-report')).toHaveCount(0);
});
