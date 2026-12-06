// S-LADDER on the pinned runtime's mock arm (ARM-PP01, scripts/test-mock-e2e.mjs ladder-mock.spec.ts). Two things the final review found that the offline specs cannot see:
// rung 2 of the arm ladder follows the viewer after it is mounted again (3D → 2D → 3D with the mesh already cached), and the motion label is not covered by the
// viewport's overlay notes. Without the launcher's pairing code the runtime part is skipped, like twin-workspace.spec.ts.
import {test,expect} from '@playwright/test';
import {openDisplayMenu,openInspector,openScenarioPicker} from '../support/twin';
const token=process.env.LAB_TEST_PAIRING_TOKEN;

test('arm task on the mock arm: rung 2 follows the 3D viewer across a remount, and the motion label is not covered',async({page})=>{
 test.skip(!token,'Run scripts/test-mock-e2e.mjs ladder-mock.spec.ts: it starts the pinned source runtime and supplies its one-time token.');
 test.setTimeout(300000);
 await page.setViewportSize({width:1440,height:900});
 await page.goto('/#twin');await page.locator('#twin-pair-token').fill(token!);await page.locator('#twin-pair-form button[type="submit"]').click();
 await expect(page.getByTestId('runtime-popover')).toBeHidden();
 await openScenarioPicker(page);
 const preset=page.locator('#twin-picker [data-value="arm-mock"]');await expect(preset).toBeEnabled();await preset.click();
 await page.getByTestId('primary-action').click();
 await page.locator('#twin-run-speed').selectOption('64');
 const play=page.locator('#twin-transport [data-action="twin-play"]');if(await play.isVisible())await play.click();
 await expect(page.getByTestId('run-status')).toContainText('Hoàn thành',{timeout:240000});
 await expect(page.getByTestId('report-pending')).toHaveCount(0,{timeout:60000});
 await openInspector(page,'report');
 const ladder=page.getByTestId('arm-ladder'),two=ladder.locator('li[data-rung="2"]'),canvas=page.locator('#twin-stage canvas');
 // the mock arm is drawn as the joint chain (no mesh without an observed MuJoCo arm): rung 2 is an illustration, so the claim stays at 1 (D1 option A)
 await expect(canvas).toHaveAttribute('data-arm-model','chain',{timeout:60000});
 await expect(two).toHaveAttribute('data-status','not_run');await expect(two.locator('.ladder-reason')).toHaveText('Hình minh họa, không phải model đang kiểm');
 await expect(ladder).toHaveAttribute('data-claim','1');await expect(ladder.locator('li[data-rung="4"]')).toHaveAttribute('data-status','not_run');
 // remount: 2D drops the viewer (nothing drawn here), 3D mounts a new one that draws at once; rung 2 must follow it without any other re-render
 await openDisplayMenu(page);await page.getByRole('button',{name:'2D',exact:true}).click();
 await expect(two.locator('.ladder-reason')).toHaveText('Trang này không vẽ model');
 await page.getByRole('button',{name:'3D',exact:true}).click();
 await expect(canvas).toHaveAttribute('data-arm-model','chain',{timeout:60000});
 await expect(two.locator('.ladder-reason')).toHaveText('Hình minh họa, không phải model đang kiểm',{timeout:10000});
 // the motion label sits in the viewport's overlay column, and no other overlay note covers it
 await page.locator('[data-action="twin-display-toggle"]').click();
 await page.getByRole('button',{name:'Xem lại (chỉ đọc)'}).click();
 const motion=page.locator('.twin-overlay [data-testid="motion-source"]');
 await expect(motion).toHaveAttribute('data-source','replay');
 const overlaps=await motion.evaluate(m=>{const a=m.getBoundingClientRect();return [...m.parentElement!.children].filter(o=>o!==m).map(o=>o.getBoundingClientRect()).filter(b=>b.width&&b.height&&a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom).length;});
 expect(overlaps).toBe(0);
});
