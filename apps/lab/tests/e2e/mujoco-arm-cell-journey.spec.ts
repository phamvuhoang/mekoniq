// WEB20 (A1): the arm cell page against the real pinned runtime (scripts/test-irsim-e2e.mjs --provider mujoco tests/e2e/mujoco-arm-cell-journey.spec.ts; the feasibility route
// needs no engine, only the launcher's --mujoco-worker). Pair, open #arm-cell, import coffee-bar-cell-v1, compute: the nozzle stand reachable, the handoff needs measuring (CLEARANCE_LOW, link 6 13.7 mm from the tray); set the nozzle stand's x to
// 1,2, compute: not reachable with its reason; export the sealed layout and import it back: the same numbers. Then one real MJ-ARM-PP01 run on the MuJoCo worker from the
// Arm preset, to completed; its run id in "so với run", compute the fixture again: the comparison names that run, 553 predicted against the run's simulated cycle, within the
// policy's 15 %. Without the pairing code it FAILS (never skipped).
import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {openScenarioPicker} from '../support/twin';
const token=process.env.LAB_TEST_PAIRING_TOKEN,runtime=process.env.LAB_TEST_RUNTIME_URL,dir=process.env.LAB_EVIDENCE_DIR??process.env.LAB_IRSIM_SCREENSHOTS;
const shot=async(page:Page,name:string)=>{if(dir)await page.screenshot({path:`${dir}/WEB20-${name}.png`,fullPage:true});};
const fixture=resolve('../../robotics/simulation-mujoco/fixtures/coffee-bar-cell-v1/layout.json'),X='#arm-cell-n-stations-0-tcp-position-0';

test('the arm cell page: import, compute, edit out of reach, export and import back, then compare with a real MJ-ARM-PP01 run',async({browser},info)=>{
 expect(token,'Run scripts/test-irsim-e2e.mjs --provider mujoco tests/e2e/mujoco-arm-cell-journey.spec.ts: it supplies the one-use pairing code').toBeTruthy();
 test.setTimeout(900000);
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
 await shot(page,'reimported');

 // a real MJ-ARM-PP01 run of this session (the Arm group's MuJoCo preset), to completed
 await page.goto('/#twin');await openScenarioPicker(page);
 await page.locator('#twin-picker .picker-group').first().getByRole('button',{name:'MuJoCo · Cell tay máy'}).click();
 const primary=page.getByTestId('primary-action');await expect(primary).toHaveText('Chạy MuJoCo (tay máy)',{timeout:180000});await expect(primary).toBeEnabled();await primary.click();
 await expect(page.getByTestId('run-jobs').locator('b')).toHaveText('0/4',{timeout:60000});
 await page.locator('#twin-run-speed').selectOption('16');const play=page.locator('#twin-transport [data-action="twin-play"]');if(await play.isVisible())await play.click();
 await expect(page.getByTestId('run-status')).toContainText('Hoàn thành',{timeout:480000});await expect(page.getByTestId('run-jobs').locator('b')).toHaveText('4/4');
 const runId=(await page.getByTestId('run-id').textContent()??'').trim();expect(runId).toMatch(/^[0-9a-f-]{36}$/);
 const simulated=await page.evaluate(async x=>(await (await fetch(`/lab/v2/runs/${x}/report`,{credentials:'same-origin'})).json()).armTask.cycles.map((c:{ticks:number})=>c.ticks),runId) as number[];
 expect(simulated.length).toBeGreaterThan(0);

 // "so với run": that run's id, the fixture computed again; the comparison row names the run and its numbers
 await page.goto('/#arm-cell');await page.locator('#arm-cell-import').setInputFiles(fixture);await expect(page.getByTestId('arm-cell-digest')).toHaveText(digest.slice(0,12));
 await page.locator('#arm-cell-run-id').fill(runId);await page.locator('#arm-cell-run-id').press('Tab');await run.click();
 const cmp=page.getByTestId('ac-comparison');await expect(cmp).toContainText(runId.slice(0,8),{timeout:60000});
 const mean=simulated.reduce((a,b)=>a+b,0)/simulated.length;
 for(const t of ['MJ-ARM-PP01','dự đoán 553',`mô phỏng ${mean.toFixed(1)} tick`,'ngưỡng 15.0%','trong ngưỡng'])await expect(cmp).toContainText(t);
 await expect(rows.nth(1)).toHaveAttribute('data-verdict','needs_measurement');
 await cmp.scrollIntoViewIfNeeded();await shot(page,'compared');await context.close();
});
