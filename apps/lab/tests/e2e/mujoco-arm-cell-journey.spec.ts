// WEB20 (A1): the arm cell page against the real pinned runtime (scripts/test-irsim-e2e.mjs --provider mujoco tests/e2e/mujoco-arm-cell-journey.spec.ts; the feasibility route
// needs no engine, only the launcher's --mujoco-worker). Pair, open #arm-cell, import coffee-bar-cell-v1, compute: the nozzle stand reachable, the handoff needs measuring (CLEARANCE_LOW, link 6 13.7 mm from the tray); set the nozzle stand's x to
// 1,2, compute: not reachable with its reason; export the sealed layout and import it back: the same numbers. Without the pairing code it FAILS (never skipped).
import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const token=process.env.LAB_TEST_PAIRING_TOKEN,runtime=process.env.LAB_TEST_RUNTIME_URL,dir=process.env.LAB_EVIDENCE_DIR??process.env.LAB_IRSIM_SCREENSHOTS;
const shot=async(page:Page,name:string)=>{if(dir)await page.screenshot({path:`${dir}/WEB20-${name}.png`,fullPage:true});};
const fixture=resolve('../../robotics/simulation-mujoco/fixtures/coffee-bar-cell-v1/layout.json'),X='#arm-cell-n-stations-0-tcp-position-0';

test('the arm cell page: import, compute, edit out of reach, export and import back',async({browser},info)=>{
 expect(token,'Run scripts/test-irsim-e2e.mjs --provider mujoco tests/e2e/mujoco-arm-cell-journey.spec.ts: it supplies the one-use pairing code').toBeTruthy();
 test.setTimeout(300000);
 const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true}),page=await context.newPage();
 await page.goto('/#twin');
 const box=page.getByTestId('runtime-popover');await expect(box).toBeVisible();if(runtime)await page.locator('#twin-runtime-url').fill(runtime);
 await page.locator('#twin-pair-token').fill(token!);await page.locator('#twin-pair-form button[type="submit"]').click();await expect(box).toBeHidden();
 await page.goto('/#arm-cell');await expect(page.getByTestId('arm-cell-page')).toBeVisible();
 await expect(page.getByTestId('arm-cell-no-capability')).toHaveCount(0,{timeout:60000});
 await page.locator('#arm-cell-import').setInputFiles(fixture);
 const digest=JSON.parse(readFileSync(fixture,'utf8')).digest as string;await expect(page.getByTestId('arm-cell-digest')).toHaveText(digest.slice(0,12));
 const run=page.locator('[data-action="arm-cell-run"]');await expect(run).toBeEnabled();await run.click();
 const rows=page.locator('[data-testid="arm-cell-report"] tr[data-station]');
 await expect(rows).toHaveCount(2,{timeout:60000});await expect(rows.nth(0)).toHaveAttribute('data-verdict','reachable');await expect(rows.nth(1)).toHaveAttribute('data-verdict','needs_measurement');
 await expect(rows.nth(1).locator('li[data-code]')).toHaveAttribute('data-code','CLEARANCE_LOW');
 await expect(page.getByTestId('arm-cell-report-source')).toHaveText('Từ runtime');await shot(page,'reachable');

 await page.locator(X).fill('1,2');await page.locator(X).press('Tab');
 await expect(page.getByTestId('arm-cell-digest')).not.toHaveText(digest.slice(0,12));await expect(page.locator('[data-action="arm-cell-export-json"]')).toBeDisabled();
 await run.click();
 const nozzle=page.locator('[data-testid="arm-cell-report"] tr[data-station="nozzle-stand"]');
 await expect(nozzle).toHaveAttribute('data-verdict','unreachable',{timeout:60000});await expect(nozzle.locator('li[data-code]').first()).toHaveAttribute('data-code',/^IK_|CORNER_UNREACHABLE/);
 await expect(page.locator(X)).toHaveValue('1.2');await shot(page,'unreachable');

 const exported=page.locator('[data-action="arm-cell-export-json"]');await expect(exported).toBeEnabled();
 const [download]=await Promise.all([page.waitForEvent('download'),exported.click()]);const saved=info.outputPath('layout.json');await download.saveAs(saved);
 const doc=JSON.parse(readFileSync(saved,'utf8'));expect(doc.stations[0].tcp.position[0]).toBe(1.2);expect(doc.digest).toMatch(/^[0-9a-f]{64}$/);expect(doc.digest).not.toBe(digest);
 await page.goto('/#twin');await page.goto('/#arm-cell');
 await page.locator('#arm-cell-import').setInputFiles(saved);await expect(page.locator(X)).toHaveValue('1.2');await expect(page.getByTestId('arm-cell-digest')).toHaveText(doc.digest.slice(0,12));
 await shot(page,'reimported');await context.close();
});
