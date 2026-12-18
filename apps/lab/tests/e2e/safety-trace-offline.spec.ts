// WEB43 (SV-12–SV-15, G-WEB14): the shipped safety trace sample with no runtime. Every request outside the page's own origin is blocked, under reduced motion.
// Expected records are read from the shipped safety-trace.json through the page, never written here (spec F1).
// SV0_SHOT_DIR=<dir>: also save a screenshot of the block per language at 390 and 1440 px (evidence runs).
import {test,expect,type Page} from '@playwright/test';
import axe from 'axe-core';
declare global { interface Window { axe: typeof axe } }
const LABEL={VI:'Truy vết yêu cầu an toàn ↔ kịch bản',JA:'安全要求とシナリオのトレーサビリティ',EN:'Safety requirement ↔ scenario traceability'} as const;
const SV10={
 JA:['この表は、登録された関連付けと利用可能なシミュレーションの証拠を示します。安全要求への適合性を評価するものではありません。','シミュレーション結果は、実機の安全回路が正しく動作することを証明するものではありません。','部品の認証は、ロボットの認証に代わるものではありません。'],
 EN:['This table shows declared links and available simulation evidence. It does not assess whether safety requirements are met.','Simulation results do not prove that the safety circuit of a physical device operates correctly.','Certification of a component does not replace certification of the robot.'],
};
const R3_EN3="A component's certification does not replace the robot's certification.";
const open=async(page:Page,lang:keyof typeof LABEL='EN')=>{
 await page.route(url=>!url.href.startsWith('http://127.0.0.1')&&!url.href.startsWith('http://localhost')&&!url.href.startsWith('data:')&&!url.href.startsWith('blob:'),r=>r.abort());
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/#assembly');await page.getByRole('button',{name:lang,exact:true}).click();
 await expect(page.getByTestId('samples')).toBeVisible();await page.evaluate(()=>document.fonts.ready);await page.addScriptTag({content:axe.source});
};
const openTrace=async(page:Page,lang:keyof typeof LABEL='EN')=>{await page.getByRole('button',{name:LABEL[lang],exact:true}).click();await expect(page.getByTestId('safety-trace')).toBeVisible();};
const shipped=(page:Page)=>page.evaluate(async()=>(await fetch('/samples/safety-trace/safety-trace.json')).json());
const serious=(page:Page)=>page.evaluate(async()=>{const r=await window.axe.run('[data-testid=safety-trace]',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}});
 return r.violations.filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>`${v.id}: ${v.nodes.length}`);});
const noOverflow=(page:Page)=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth);
const scenarioRows=(page:Page)=>page.getByTestId('safety-trace-scenarios').locator('tbody tr');

test('WEB43 the trace opens with no runtime',async({page})=>{
 await open(page);await openTrace(page);
 await expect(page.getByTestId('sample-verify')).toHaveAttribute('data-ok','true');
 await expect(page.getByTestId('safety-trace-limits').locator('[data-key]')).toHaveCount(3);
 await expect(page.locator('[data-gap="NO_SCENARIO"]')).toHaveCount(2);
 await expect(page.locator('tr[data-scope="unclassified"]')).toHaveCount(39);
 const t=await shipped(page);
 for(const c of ['stop-v1','fault-v1']){const r=t.records[c],row=page.locator(`[data-testid="safety-trace-record"][data-catalog="${c}"]`);
  await expect(row).toHaveAttribute('data-result',r.result);
  if(r.result==='selected'){await expect(row.getByTestId('safety-trace-candidate')).toHaveText(r.candidateId);await expect(row.getByTestId('safety-trace-relation')).toContainText(r.relation);}}
 await expect(page.getByTestId('safety-trace')).not.toContainText('accepted: true');
});
test('WEB43 approved translations are shown',async({page})=>{
 for(const lang of ['JA','EN'] as const){
  await open(page,lang);await openTrace(page,lang);
  const limits=page.getByTestId('safety-trace-limits');
  for(const s of SV10[lang])await expect(limits).toContainText(s);
  await expect(limits).not.toContainText(R3_EN3);
  await expect(page.locator('[data-code="SV10_TRANSLATION_PENDING"]')).toHaveCount(0);
 }
});
for(const width of [390,1024,1440])for(const lang of ['VI','JA','EN'] as const)test(`WEB43 ${lang} at ${width}px: no serious accessibility violation, no horizontal overflow`,async({page})=>{
 await page.setViewportSize({width,height:900});await open(page,lang);await openTrace(page,lang);
 expect(await serious(page),'safety trace block').toEqual([]);expect(await noOverflow(page),'overflow').toBe(true);
 if(process.env.SV0_SHOT_DIR&&width!==1024)await page.getByTestId('safety-trace').screenshot({path:`${process.env.SV0_SHOT_DIR}/safety-trace-${lang.toLowerCase()}-${width}.png`});
});
test('WEB43 keyboard: Tab reaches the scroll region and the four filters; Space hides the unclassified scenarios',async({page})=>{
 await open(page);await openTrace(page);
 await page.getByRole('button',{name:LABEL.EN,exact:true}).focus();
 const seen:string[]=[];
 for(let i=0;i<12&&!seen.includes('asm-st-scope-unclassified');i++){await page.keyboard.press('Tab');
  seen.push(await page.evaluate(()=>{const e=document.activeElement as HTMLElement|null;return e?.id||e?.getAttribute('role')||e?.tagName||'';}));}
 expect(seen.indexOf('region')).toBeGreaterThanOrEqual(0);
 expect(seen.filter(s=>s.startsWith('asm-st-scope-'))).toEqual(['asm-st-scope-linked','asm-st-scope-out_of_scope','asm-st-scope-review_needed','asm-st-scope-unclassified']);
 await expect(scenarioRows(page)).toHaveCount(39);
 await page.keyboard.press('Space');
 await expect(scenarioRows(page)).toHaveCount(0);
 await expect(page.locator('#asm-st-scope-unclassified')).toBeFocused();await expect(page.locator('#asm-st-scope-unclassified')).not.toBeChecked();
 await page.keyboard.press('Space');await expect(scenarioRows(page)).toHaveCount(39);
});
test('WEB43 a changed byte is refused',async({page})=>{
 await open(page);
 await page.route('**/samples/safety-trace/safety-trace.json',async r=>{const res=await r.fetch();const body=Buffer.from(await res.body());body[5]=body[5]!^1;await r.fulfill({response:res,body});});
 await page.getByRole('button',{name:LABEL.EN,exact:true}).click();
 await expect(page.getByTestId('sample-verify')).toHaveAttribute('data-ok','false');
 await expect(page.getByTestId('sample-verify')).toContainText('safety-trace.json');
 await expect(page.getByTestId('safety-trace')).toHaveCount(0);
});
