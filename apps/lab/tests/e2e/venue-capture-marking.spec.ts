// WEB35 (S-SCAN plan 04 Task 18): open the preview slice, its image and the survey set beside an open design, mark every distance and three anchors by pointer and
// by keyboard, and export sealed marks. No scale and no check error are shown while marking (P20). Offline: every request outside the page's origin is blocked.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test,expect,type Page} from '@playwright/test';
const S=fileURLToPath(new URL('../../public/samples/venue-capture/',import.meta.url));
const openVenuePage=async(page:Page,lang:'VI'|'JA'|'EN'='VI')=>{
 await page.route(url=>!url.href.startsWith('http://127.0.0.1')&&!url.href.startsWith('http://localhost')&&!url.href.startsWith('data:')&&!url.href.startsWith('blob:'),r=>r.abort());
 await page.goto('/#venue');await page.getByRole('button',{name:lang,exact:true}).click();await expect(page.getByTestId('venue-page')).toBeVisible();
};
const openMarking=async(page:Page,lang:'VI'|'JA'|'EN'='VI')=>{
 await openVenuePage(page,lang);
 await page.setInputFiles('#venue-import',join(S,'design.json'));await expect(page.locator('#venue-svg .vz-wall')).toHaveCount(2);   // the page re-renders after each file
 await page.setInputFiles('#venue-capture-open',[join(S,'slice-preview.json'),join(S,'slice-preview.png'),join(S,'survey.json')]);
 await expect(page.getByTestId('venue-capture-marking')).toBeVisible();
 return page.getByTestId('venue-capture-pairs').locator('tbody tr');
};
test('WEB35 mark every distance and three anchors, by pointer and by keyboard, and export sealed marks',async({page})=>{
 const rows=await openMarking(page);
 await expect(page.locator('#venue-svg .vz-wall')).toHaveCount(2);                             // the design is still open
 await expect(rows).toHaveCount(6);
 await expect(rows.nth(0)).toContainText('Hiệu chỉnh');await expect(rows.nth(2)).toContainText('Kiểm');
 await expect(page.locator('[data-action="venue-capture-export-marks"]')).toBeDisabled();
 await expect(page.getByTestId('venue-capture-missing')).toContainText('MARKS_PAIR_MISSING:d01');
 await expect(page.getByTestId('venue-capture-check')).toHaveCount(0);                         // no error table while marking
 const marks=JSON.parse(readFileSync(join(S,'marks.json'),'utf8'));
 await rows.nth(0).locator('[data-action="venue-capture-mark"]').click();                      // d01 by pointer: two clicks
 const svg=page.locator('#venue-capture-svg');await svg.click({position:{x:40,y:40}});await svg.click({position:{x:200,y:40}});
 await expect(page.locator('#venue-capture-svg .vz-mark[data-role="calibration"]')).toHaveCount(1);
 for(const p of marks.pairs)for(const [k,v] of [['au',p.a[0]],['av',p.a[1]],['bu',p.b[0]],['bv',p.b[1]]] as const)await page.fill(`#venue-capture-${p.distanceId}-${k}`,String(v));   // every pair by keyboard (d01 overwritten)
 for(const a of marks.anchors){await page.click('[data-action="venue-capture-anchor-add"]');const r=page.getByTestId('venue-capture-anchors').locator('tbody tr').last();
  for(const [i,v] of [a.scan[0],a.scan[1],a.venue[0],a.venue[1]].entries())await r.locator('input').nth(i).fill(String(v));}
 await expect(page.locator('#venue-capture-svg .vz-mark[data-role="check"]')).toHaveCount(4);
 const [dl]=await Promise.all([page.waitForEvent('download'),page.click('[data-action="venue-capture-export-marks"]')]);
 const out=JSON.parse(readFileSync((await dl.path())!,'utf8'));
 expect(out.documentType).toBe('venue-capture-marks');expect(out.pairs).toEqual(marks.pairs);expect(out.basedOn.digest).toBe(marks.basedOn.digest);expect(out.digest).toMatch(/^[0-9a-f]{64}$/);
 expect(dl.suggestedFilename()).toBe(`marks-${marks.manifest.id}.json`);
});
for(const [lang,cal,chk] of [['JA','較正','検証'],['EN','Calibration','Check']] as const)test(`WEB35 roles are text in ${lang}`,async({page})=>{
 const rows=await openMarking(page,lang);await expect(rows.nth(0)).toContainText(cal);await expect(rows.nth(2)).toContainText(chk);
});
test('WEB35 an image that is not the image of the slice is refused',async({page})=>{
 await openVenuePage(page);await page.setInputFiles('#venue-capture-open',[join(S,'slice-preview.json'),join(S,'slice-final.png')]);
 await expect(page.getByTestId('venue-message')).toContainText('CAPTURE_IMAGE_MISMATCH');await expect(page.getByTestId('venue-capture-marking')).toHaveCount(0);
});

// fix-0cf75f79 (review s-scan-review-0cf75f79): marks keep their sources, and a refused batch leaves the session as it was. Each case runs by a multi-file batch and
// by single files.
const canon=(v:unknown):unknown=>v&&typeof v==='object'?Array.isArray(v)?v.map(canon):Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon((v as Record<string,unknown>)[k])])):v;
const reseal=<T extends {digest:string}>(v:T):T=>{const {digest:_,...b}=v;void _;return {...v,digest:createHash('sha256').update(JSON.stringify(canon(b))).digest('hex')};};
const json=(name:string,body:unknown)=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(body))});
const sample=(n:string)=>JSON.parse(readFileSync(join(S,n),'utf8'));
const rev2=()=>{const s=sample('survey.json');s.revision=2;s.distances[0].valueM+=1;return json('survey-rev2.json',reseal(s));};
const exportBtn=(page:Page)=>page.locator('[data-action="venue-capture-export-marks"]');
const exportMarks=async(page:Page)=>{await expect(exportBtn(page)).toBeEnabled();const [dl]=await Promise.all([page.waitForEvent('download'),exportBtn(page).click()]);return JSON.parse(readFileSync((await dl.path())!,'utf8'));};
const withDesign=async(page:Page,lang:'VI'|'JA'|'EN'='EN')=>{await openVenuePage(page,lang);await page.setInputFiles('#venue-import',join(S,'design.json'));await expect(page.locator('#venue-svg .vz-wall')).toHaveCount(2);};
const opened=(page:Page,n:number)=>expect(page.getByTestId('venue-message')).toContainText(`Opened ${n} capture file`);
test('fix-0cf75f79 points made under survey rev 1 are not sealed under rev 2 (batch); the same inputs export the same marks',async({page})=>{
 const marks=sample('marks.json');await withDesign(page);
 await page.setInputFiles('#venue-capture-open',['slice-preview.json','slice-preview.png','survey.json','marks.json'].map(f=>join(S,f)));
 expect(await exportMarks(page)).toEqual(marks);
 await page.setInputFiles('#venue-capture-open',[rev2()]);await expect(page.getByTestId('venue-capture-marking')).toContainText('rev 2');
 await expect(exportBtn(page)).toBeDisabled();await expect(page.getByTestId('venue-capture-missing')).toContainText('MARKS_STALE:survey');
 await expect(page.getByTestId('venue-capture-anchors').locator('tbody tr')).toHaveCount(4);                         // the points stay, unsealed
 await page.setInputFiles('#venue-capture-open',join(S,'survey.json'));await expect(page.getByTestId('venue-capture-marking')).toContainText('rev 1');
 expect(await exportMarks(page)).toEqual(marks);
 const edited=sample('design.json');edited.name+=' (edited)';await page.setInputFiles('#venue-import',json('design-edited.json',reseal(edited)));
 await expect(exportBtn(page)).toBeDisabled();await expect(page.getByTestId('venue-capture-missing')).toContainText('MARKS_STALE:basedOn');
 await page.getByRole('button',{name:'Clear the old points'}).focus();await page.keyboard.press('Enter');                         // by keyboard
 await expect(page.locator('#venue-capture-svg .vz-mark')).toHaveCount(0);await expect(page.getByTestId('venue-capture-missing')).not.toContainText('MARKS_STALE');
});
test('fix-0cf75f79 old marks are refused in a session on survey rev 2 (single files); reopening the right inputs exports them',async({page})=>{
 const marks=sample('marks.json');await withDesign(page);
 await page.setInputFiles('#venue-capture-open',['slice-preview.json','slice-preview.png'].map(f=>join(S,f)));await opened(page,2);
 await page.setInputFiles('#venue-capture-open',[rev2()]);await opened(page,1);
 await page.setInputFiles('#venue-capture-open',join(S,'marks.json'));
 await expect(page.getByTestId('venue-message')).toContainText('MARKS_STALE:survey');
 await expect(page.locator('#venue-capture-svg .vz-mark')).toHaveCount(0);await expect(page.getByTestId('venue-capture-anchors').locator('tbody tr')).toHaveCount(0);
 await expect(exportBtn(page)).toBeDisabled();
 await page.setInputFiles('#venue-capture-open',join(S,'survey.json'));await opened(page,1);
 await page.setInputFiles('#venue-capture-open',join(S,'marks.json'));await opened(page,1);
 expect(await exportMarks(page)).toEqual(marks);
 const moved=sample('marks.json');moved.pairs[0].a[0]+=1;await page.setInputFiles('#venue-capture-open',[json('marks-moved.json',moved)]);
 await expect(page.getByTestId('venue-message')).toContainText('MARKS_DIGEST_MISMATCH');expect(await exportMarks(page)).toEqual(marks);
});
for(const how of ['batch','single'] as const)test(`fix-0cf75f79 a refused ${how} keeps the session: image, design, pairs and four anchors, and the same marks`,async({page})=>{
 await withDesign(page);
 await page.setInputFiles('#venue-capture-open',['slice-preview.json','slice-preview.png','survey.json','marks.json'].map(f=>join(S,f)));
 const before=await exportMarks(page),href=await page.locator('#venue-capture-svg image').getAttribute('href');
 const bad=json('invalid-report.json',{documentType:'venue-capture-report',schemaVersion:2});
 await page.setInputFiles('#venue-capture-open',how==='batch'?[...['slice-preview.json','slice-preview.png','survey.json'].map(f=>({name:f,mimeType:f.endsWith('.png')?'image/png':'application/json',buffer:readFileSync(join(S,f))})),bad]:[bad]);
 await expect(page.getByTestId('venue-message')).toContainText('CAPTURE_REPORT_SCHEMA_UNKNOWN');
 await expect(page.locator('#venue-capture-svg image')).toHaveAttribute('href',href!);
 expect(await page.evaluate(async h=>(await fetch(h)).ok,href!)).toBe(true);                                         // the image URL was not revoked
 await expect(page.locator('#venue-svg .vz-wall')).toHaveCount(2);await expect(page.locator('#venue-capture-svg .vz-mark')).toHaveCount(6);
 await expect(page.getByTestId('venue-capture-anchors').locator('tbody tr')).toHaveCount(4);
 const after=await exportMarks(page);expect(after).toEqual(before);expect(after.digest).toBe(before.digest);
});

// fix-fcfa7fc3 (review s-scan-review-fcfa7fc3/edges.json): stale points cannot be edited by any path until the right inputs are back or the person clears them,
// and a design whose content does not match its digest is refused before anything changes, both alone and in a batch with marks.
const exportBytes=async(page:Page)=>{await expect(exportBtn(page)).toBeEnabled();const [dl]=await Promise.all([page.waitForEvent('download'),exportBtn(page).click()]);return readFileSync((await dl.path())!);};
const loaded=async(page:Page)=>{await withDesign(page);await page.setInputFiles('#venue-capture-open',['slice-preview.json','slice-preview.png','survey.json','marks.json'].map(f=>join(S,f)));await expect(exportBtn(page)).toBeEnabled();};
test('fix-fcfa7fc3 stale points are locked against typing, image clicks and anchor add/remove, by mouse and keyboard; rev 1 exports the same bytes; cleared points are marked anew on rev 2',async({page})=>{
 await loaded(page);const before=await exportBytes(page),svg=page.locator('#venue-capture-svg');
 await page.click('[data-action="venue-capture-mark"][data-value="d01"]');                                           // a pick armed before the survey changes
 await page.setInputFiles('#venue-capture-open',[rev2()]);await expect(page.getByTestId('venue-capture-missing')).toContainText('MARKS_STALE:survey');
 await expect(page.getByTestId('venue-capture-locked')).toContainText('locked');
 await svg.click({position:{x:30,y:30}});await svg.click({position:{x:60,y:60}});                                    // image clicks change nothing
 for(const sel of ['#venue-capture-d01-au','#venue-capture-anchor-0-su','#venue-capture-anchor-0-vx'])await expect(page.locator(sel)).toBeDisabled();
 for(const a of ['venue-capture-mark','venue-capture-anchor-pick','venue-capture-anchor-remove','venue-capture-anchor-add'])await expect(page.locator(`[data-action="${a}"]`).first()).toBeDisabled();
 await page.locator('[data-action="venue-capture-anchor-add"]').click({force:true});await page.locator('[data-action="venue-capture-anchor-remove"]').first().click({force:true});
 await page.locator('[data-action="venue-capture-anchor-add"]').focus().catch(()=>{});expect(await page.evaluate(()=>document.activeElement?.getAttribute('data-action')??null)).not.toBe('venue-capture-anchor-add');await page.keyboard.press('Enter');
 await page.evaluate(()=>{const i=document.querySelector<HTMLInputElement>('#venue-capture-d01-au')!;i.disabled=false;i.value='9';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));});
 await expect(page.getByTestId('venue-capture-anchors').locator('tbody tr')).toHaveCount(4);
 await page.setInputFiles('#venue-capture-open',join(S,'survey.json'));await expect(page.getByTestId('venue-capture-marking')).toContainText('rev 1');
 expect((await exportBytes(page)).equals(before)).toBe(true);                                                         // byte for byte
 await page.setInputFiles('#venue-capture-open',[rev2()]);await expect(page.getByTestId('venue-capture-missing')).toContainText('MARKS_STALE:survey');
 await page.getByRole('button',{name:'Clear the old points'}).focus();await page.keyboard.press('Enter');
 await expect(page.locator('#venue-capture-d01-au')).toBeEnabled();await expect(page.getByTestId('venue-capture-locked')).toHaveCount(0);
 for(const [k,v] of [['au','1'],['av','1'],['bu','2'],['bv','1']])await page.fill(`#venue-capture-d01-${k}`,v);
 await page.click('[data-action="venue-capture-mark"][data-value="d02"]');await svg.click({position:{x:40,y:40}});await svg.click({position:{x:90,y:40}});
 await page.locator('[data-action="venue-capture-anchor-add"]').focus();await page.keyboard.press('Enter');
 await expect(page.getByTestId('venue-capture-anchors').locator('tbody tr')).toHaveCount(1);await expect(page.locator('#venue-capture-svg .vz-mark')).toHaveCount(2);
 await expect(page.getByTestId('venue-capture-missing')).not.toContainText('MARKS_STALE');
});
for(const how of ['alone','batch'] as const)test(`fix-fcfa7fc3 a design whose content does not match its digest is refused (${how}); image, draft and marks stay usable`,async({page})=>{
 await loaded(page);const before=await exportBytes(page),href=await page.locator('#venue-capture-svg image').getAttribute('href');
 const forged=sample('design.json');forged.name+=' (locally edited)';const f=json('changed-design.json',forged);
 if(how==='alone')await page.setInputFiles('#venue-import',[f]);else await page.setInputFiles('#venue-capture-open',[f,{name:'marks.json',mimeType:'application/json',buffer:readFileSync(join(S,'marks.json'))}]);
 await expect(page.getByTestId('venue-message')).toContainText('VENUE_DIGEST_MISMATCH');
 await expect(page.getByTestId('venue-message')).toContainText('changed-design.json');
 await expect(page.locator('#venue-capture-svg image')).toHaveAttribute('href',href!);await expect(page.locator('#venue-svg .vz-wall')).toHaveCount(2);
 expect((await exportBytes(page)).equals(before)).toBe(true);
});
test('fix-fcfa7fc3 the digest refusal reads in Japanese',async({page})=>{
 await withDesign(page,'JA');const forged=sample('design.json');forged.name+='x';await page.setInputFiles('#venue-import',[json('d.json',forged)]);
 await expect(page.getByTestId('venue-message')).toContainText('内容がダイジェストと一致しません');
});
