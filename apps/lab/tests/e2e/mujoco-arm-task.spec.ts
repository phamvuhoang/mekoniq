// WEB17 (A0): the arm-only cell from the Lab UI against the real pinned runtime and the real MuJoCo worker (scripts/test-irsim-e2e.mjs --provider mujoco
// tests/e2e/mujoco-arm-task.spec.ts). Pair, choose the "Cell tay máy" MuJoCo preset under the Arm group, run MJ-ARM-PP01 to completed, read the job count on the
// run bar, the job list in the details, the AMR layers disabled with their reason, then the arm task report: four completed jobs and the not_calibrated label.
// Ignored by the default Playwright config; without the launcher's pairing code it FAILS (never skipped). Screenshots are candidate evidence only.
import {test,expect,type Page} from '@playwright/test';
import {openDisplayMenu,openInspector,openScenarioPicker} from '../support/twin';
const token=process.env.LAB_TEST_PAIRING_TOKEN,runtime=process.env.LAB_TEST_RUNTIME_URL,dir=process.env.LAB_EVIDENCE_DIR??process.env.LAB_IRSIM_SCREENSHOTS;
const shot=async(page:Page,name:string)=>{if(dir)await page.screenshot({path:`${dir}/WEB17-${name}.png`});};
interface Report {outcome:{status:string;served:string};manifest:{scenario:{id:string};backends:{id:string}[]};armTask?:{jobs:{jobId:string;status:string}[];calibration:string;receiver:{envelope:string};plant:{id:string;grip:string}}}

test('MJ-ARM-PP01 from the Lab UI: the Arm group\'s "Cell tay máy" preset to completed, the job list, the AMR layers off with a reason and the arm task report',async({browser})=>{
 expect(token,'Run scripts/test-irsim-e2e.mjs --provider mujoco tests/e2e/mujoco-arm-task.spec.ts: it starts lab:mujoco with the real MuJoCo worker and supplies the one-use pairing code').toBeTruthy();
 test.setTimeout(600000);
 const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage();
 await page.goto('/#twin');
 const box=page.getByTestId('runtime-popover');
 await expect(box).toBeVisible();if(runtime)await page.locator('#twin-runtime-url').fill(runtime);// alternate ports without --same-origin: a direct bearer session
 await page.locator('#twin-pair-token').fill(token!);await page.locator('#twin-pair-form button[type="submit"]').click();
 await expect(box).toBeHidden();

 // the picker: three track groups from the runtime, arm first; the MuJoCo arm cell is runnable on this runtime
 await openScenarioPicker(page);
 const groups=page.locator('#twin-picker .picker-group h3');
 await expect(groups).toHaveText(['Tay máy','Ghép','Robot phục vụ']);
 const armGroup=page.locator('#twin-picker .picker-group').first();
 await expect(armGroup.locator('[data-action="twin-preset"]')).toHaveCount(2);
 await shot(page,'picker-groups');
 const preset=armGroup.getByRole('button',{name:'MuJoCo · Cell tay máy'});await expect(preset).toBeEnabled();await preset.click();
 await expect(page.locator('#twin-run-speed')).toHaveValue('1');// the preset starts at 1×
 const primary=page.getByTestId('primary-action');
 await expect(primary).toHaveText('Chạy MuJoCo (tay máy)',{timeout:180000});await expect(primary).toBeEnabled();
 // before the run: the AMR layers are off with their reason
 await openDisplayMenu(page);await expect(page.getByTestId('layers-no-amr')).toContainText('Run này không có AMR');
 await expect(page.locator('[data-action="twin-layer"][data-value="path"]')).toBeDisabled();
 await page.locator('[data-action="twin-display-toggle"]').click();
 await primary.click();
 await expect(page.getByTestId('mode-badge')).toHaveText('Mô phỏng · chưa hiệu chuẩn');
 await expect(page.getByTestId('run-jobs').locator('b')).toHaveText('0/4',{timeout:60000});await expect(page.getByTestId('run-served')).toHaveCount(0);
 await shot(page,'run-start');

 // 16× to completed
 const T=page.locator('#twin-transport'),status=page.getByTestId('run-status');
 await page.locator('#twin-run-speed').selectOption('16');
 if(await T.locator('[data-action="twin-play"]').isVisible())await T.locator('[data-action="twin-play"]').click();
 await expect(status).toContainText('Hoàn thành',{timeout:480000});
 await expect(page.getByTestId('report-pending')).toHaveCount(0,{timeout:60000});
 await expect(page.getByTestId('run-jobs').locator('b')).toHaveText('4/4');
 await shot(page,'completed');

 // the details: the job list with each job's state, the receiver and the cups; no current-cup row
 await openInspector(page,'objects');
 const live=page.getByTestId('arm-task-live');
 await expect(live.locator('li[data-status="completed"]')).toHaveCount(4);await expect(live.getByTestId('arm-task-receiver')).toBeVisible();
 await expect(page.getByTestId('cup-owner')).toHaveCount(0);
 await shot(page,'details-jobs');

 // the display menu: the AMR layers stay off with their reason on the run
 await openDisplayMenu(page);await expect(page.getByTestId('layers-no-amr')).toContainText('Run này không có AMR');
 await shot(page,'layers-no-amr');await page.locator('[data-action="twin-display-toggle"]').click();

 // the report tab: the arm task report in place of the serving blocks
 await openInspector(page,'report');
 const rep=page.getByTestId('arm-task-report');
 await expect(rep.getByTestId('arm-task-jobs').locator('li[data-status="completed"]')).toHaveCount(4);
 await expect(rep.getByTestId('arm-task-calibration')).toHaveText('not_calibrated');
 await expect(rep).toContainText('22/22');await expect(rep.getByTestId('arm-task-envelope')).toHaveCount(0);
 // S-LADDER WEB38: the ladder strip above the report; the mesh is drawn by this page's 3D viewer, so rungs 1–5 stand and the claim is 5, named with the badge's model level
 const ladder=page.getByTestId('arm-ladder');
 await expect(ladder).toHaveAttribute('data-claim','5');await expect(ladder.locator('li[data-rung="2"]')).toHaveAttribute('data-status','tested');
 const level=await page.getByTestId('report-model-maturity').getAttribute('data-level');
 await expect(page.getByTestId('arm-ladder-summary')).toContainText(`model ${({illustrative:'minh họa',assumed:'giả định',nominal:'danh định',calibrated:'đã hiệu chuẩn'} as Record<string,string>)[level!]}`);
 // final review: after a 3D remount the cached mesh is dressed at once; rung 2 follows it (2D: not drawn here; 3D again: tested, claim 5)
 await openDisplayMenu(page);await page.getByRole('button',{name:'2D',exact:true}).click();
 await expect(ladder.locator('li[data-rung="2"]')).toHaveAttribute('data-status','not_run');await expect(ladder).toHaveAttribute('data-claim','1');
 await page.getByRole('button',{name:'3D',exact:true}).click();await page.locator('[data-action="twin-display-toggle"]').click();
 await expect(page.locator('#twin-stage canvas')).toHaveAttribute('data-arm-model','mesh',{timeout:60000});
 await expect(ladder.locator('li[data-rung="2"]')).toHaveAttribute('data-status','tested',{timeout:10000});await expect(ladder).toHaveAttribute('data-claim','5');
 await rep.scrollIntoViewIfNeeded();await shot(page,'report');

 // the report as the runtime gave it (same origin: the launcher's UI proxies /lab; a direct bearer session reads it through the UI above only)
 if(!runtime){
 const id=(await page.evaluate(()=>document.querySelector('[data-testid="run-id"]')?.textContent??'')).trim();
 const r=await page.evaluate(async x=>(await fetch(`/lab/v2/runs/${x}/report`,{credentials:'same-origin'})).json(),id) as Report;
 expect(r.manifest.scenario.id).toBe('MJ-ARM-PP01');expect(r.manifest.backends.map(b=>b.id)).toEqual(['mujoco_arm']);
 expect(r.outcome.status).toBe('completed');
 expect(r.armTask).toMatchObject({calibration:'not_calibrated',receiver:{envelope:'inside'},plant:{id:'mujoco_arm',grip:'contact'}});
 expect(r.armTask!.jobs.map(j=>[j.jobId,j.status])).toEqual([['pick-1','completed'],['place-1','completed'],['pick-2','completed'],['place-2','completed']]);
 }
 await context.close();
});
