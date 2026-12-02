// WEB14 (R6-11) against the real pinned runtime and IR-SIM worker (scripts/test-irsim-e2e.mjs, lab:irsim): pair, open the Serve robot, open the sample venue,
// have the runtime admit it, compile robot + venue on the runtime and read the readiness report the runtime builds. A model the runtime refuses (a station
// outside the outline) shows the runtime's blocking codes and cannot be assessed. Without the pairing code this FAILS (never skipped).
import {test,expect} from '@playwright/test';
const token=process.env.LAB_TEST_PAIRING_TOKEN;
test('Venue journey on the real runtime: admit, compile with the Serve robot, report Q1-Q3 from the runtime; a refused model gives no report',async({browser})=>{
 expect(token,'Run scripts/test-irsim-e2e.mjs -- irsim-venue-journey.spec.ts: it starts lab:irsim and supplies the one-use pairing code').toBeTruthy();
 test.setTimeout(600000);
 const page=await(await browser.newContext({viewport:{width:1440,height:900}})).newPage();
 await page.goto('/#twin');await page.getByRole('button',{name:'EN',exact:true}).click();
 await page.locator('#twin-pair-token').fill(token!);await page.getByRole('button',{name:'Pair runtime'}).click();
 await expect(page.getByTestId('preflight')).toContainText('v2 session paired');
 await page.goto('/#assembly');await page.getByRole('button',{name:'Open Serve robot (IR-SIM 2D)'}).click();
 await expect(page.getByTestId('asm-meta')).toContainText('engineering-irsim-2d-v1');

 await page.goto('/#venue');
 await page.getByRole('button',{name:'Sample model'}).click();
 await expect(page.getByRole('button',{name:'Check on the runtime'})).toBeEnabled({timeout:30000});
 await page.getByRole('button',{name:'Check on the runtime'}).click();
 await expect(page.getByTestId('venue-admission')).toHaveAttribute('data-ok','true',{timeout:30000});
 await page.getByRole('button',{name:'Assess with this robot'}).click();
 const r=page.getByTestId('venue-report');
 await expect(r).toBeVisible({timeout:180000});
 await expect(page.getByTestId('venue-report-source')).toHaveText('From the runtime');
 await expect(r.getByTestId('vr-q1').locator('tbody tr')).toHaveCount(4);
 await expect(r.getByTestId('vr-q1').locator('tr[data-reachable="yes"]')).toHaveCount(4);
 await expect(r.getByTestId('vr-q2')).toContainText('Limiting elements: D1 (door “D1”) both sides; opening D1 0.90 m measured');
 await expect(r.getByTestId('vr-q4-none')).toBeVisible();
 await expect(r.getByTestId('vr-kind')).toHaveText('as_designed');
 await expect(page.locator('#venue-svg .vz-restriction').first()).toBeVisible();

 // a station outside the outline: the runtime refuses the model; the page shows its codes and keeps no report
 await page.getByRole('radio',{name:'Station'}).click();
 for(const [k,v] of [['x0','12'],['y0','3'],['x1','11.5'],['y1','3']])await page.locator(`#venue-n-${k}`).fill(v);
 await page.getByRole('button',{name:'Add',exact:true}).click();
 await page.getByRole('button',{name:'Check on the runtime'}).click();
 await expect(page.getByTestId('venue-admission')).toHaveAttribute('data-ok','false',{timeout:30000});
 await expect(page.getByTestId('venue-admission').locator('li[data-severity="blocking"]').first()).toBeVisible();
 await expect(page.getByRole('button',{name:'Assess with this robot'})).toBeDisabled();
});
