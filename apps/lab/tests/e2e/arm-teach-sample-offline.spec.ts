import {expect,test,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {resolve} from 'node:path';
const sample=resolve('public/samples/arm-teach-replay');

async function openSample(page:Page){
 await page.route(url=>url.port==='4176'||url.pathname.startsWith('/lab/'),r=>r.abort());
 await page.goto('/#arm-cell');await page.getByRole('button',{name:'EN',exact:true}).click();
 await page.locator('[data-action="arm-cell-teach"]').click();
 await page.locator('[data-action="teach-sample"]').click();
}
test('WEB25 views recorded joints offline and reports the independent runtime replay',async({page},info)=>{
 await openSample(page);
 const result=JSON.parse(readFileSync(resolve(sample,'replay-result.json'),'utf8'));
 const record=JSON.parse(readFileSync(resolve(sample,'record/manifest.json'),'utf8'));
 const rows=gunzipSync(readFileSync(resolve(sample,'record',record.chunks.at(-1).path))).toString().trimEnd().split('\n');
 const last=JSON.parse(rows.at(-1)!);
 const slider=page.getByRole('slider',{name:'Viewing recorded states'});await slider.focus();await slider.press('End');
 await expect(page.getByTestId('teach-sample-joints').locator('td')).toHaveText(last.state.q.map(String));
 await expect(page.getByTestId('teach-sample-result')).toContainText(result.stateDigest);
 await expect(page.getByTestId('teach-sample-result')).toContainText('match');
 await expect(page.getByTestId('teach-sample-commands')).toContainText('jog');
 await expect(page.getByTestId('teach-sample-stage').locator('canvas')).toHaveCount(1);
 await info.attach('offline-recorded-state',{body:await page.getByTestId('teach-sample-view').screenshot(),contentType:'image/png'});
 await expect(page.getByTestId('teach-sample-view').getByRole('button',{name:/replay/i})).toHaveCount(0);
});
test('WEB25 names an altered chunk before showing its states',async({page})=>{
 await page.route('**/arm-teach-replay/record/*.ndjson.gz.bin',async r=>{const response=await r.fetch(),b=Buffer.from(await response.body());b[2]^=1;await r.fulfill({response,body:b});});
 await openSample(page);
 await expect(page.getByTestId('teach-sample-error')).toContainText('SAMPLE_HASH_MISMATCH: record/ticks-000001.ndjson.gz');
 await expect(page.getByTestId('teach-sample-view')).toHaveCount(0);
});
