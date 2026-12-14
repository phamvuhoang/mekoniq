// WEB41: export and import of a study file without a runtime. The same digest comes back; a refused file leaves the study on screen; markup in a file stays
// text and a tool-drafted study keeps its label. Needs no pairing token: it belongs to the default Playwright run.
import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
const offline=async(page:Page,baseURL:string|undefined)=>{
 const origin=new URL(baseURL!).origin,answered:string[]=[];
 page.on('response',r=>{if(new URL(r.url()).pathname.startsWith('/lab/'))answered.push(r.url());});
 await page.route(u=>u.protocol!=='data:'&&u.protocol!=='blob:'&&(u.origin!==origin||u.pathname.startsWith('/lab/')),r=>r.abort());
 return answered;
};
const exported=async(page:Page)=>{
 const [download]=await Promise.all([page.waitForEvent('download'),page.locator('[data-action="study-export"]').click()]);
 const path=await download.path(),text=await readFile(path,'utf8');
 return {name:download.suggestedFilename(),path,text,doc:JSON.parse(text)};
};
const json=(name:string,doc:unknown)=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});
test('WEB41 export, then import the downloaded file: the same digest and model, also the second time the same file is chosen',async({page,baseURL})=>{
 const answered=await offline(page,baseURL);await page.goto('/#studies');
 const digest=page.getByTestId('study-digest'),input=page.locator('#study-import'),before=(await digest.getAttribute('data-digest'))!;
 const file=await exported(page);expect(file.name).toBe(`study-drive-example-r1-${before.slice(0,12)}.json`);
 for(let i=0;i<2;i++){
  await page.locator('#study-model').selectOption('energy-v1');await expect(digest).not.toHaveAttribute('data-digest',before);
  await input.setInputFiles(file.path);
  await expect(digest).toHaveAttribute('data-digest',before);await expect(page.locator('#study-model')).toHaveValue('drive-v1');await expect(input).toHaveValue('');
 }
 expect(answered).toEqual([]);
});
test('WEB41 a wrong unit is refused with its code and path; the study stays; the same file is checked again when chosen again',async({page,baseURL})=>{
 await offline(page,baseURL);await page.goto('/#studies');
 const digest=page.getByTestId('study-digest'),input=page.locator('#study-import'),list=page.getByTestId('study-import-problems'),before=(await digest.getAttribute('data-digest'))!;
 const {doc}=await exported(page);doc.parameters.massKg.unit='lb';
 for(let i=0;i<2;i++){
  await input.setInputFiles(json('bad.json',doc));
  await expect(list).toContainText('UNIT_UNKNOWN:massKg');await expect(list).toContainText('/parameters/massKg/unit');
  await expect(digest).toHaveAttribute('data-digest',before);await expect(page.getByTestId('study-always')).toBeVisible();await expect(input).toHaveValue('');
  await page.locator('[data-action="study-sample"]').click();await expect(list).toHaveCount(0);
 }
});
test('WEB41 markup in a file stays text; a tool-drafted study keeps its label through an edit and an export',async({page,baseURL})=>{
 const XSS='<img src=x onerror="window.__x=1">';
 await offline(page,baseURL);await page.goto('/#studies');
 const {doc}=await exported(page);doc.title=XSS;doc.parameters.massKg.source.note=XSS;doc.draftedBy='tool';
 await page.locator('#study-import').setInputFiles(json('tool.json',doc));
 const label=page.getByTestId('study-tool-label');
 await expect(label).toBeVisible();await expect(page.getByTestId('studies')).toContainText('<img src=x');await expect(page.locator('#study-note-massKg')).toHaveValue(XSS);
 await page.locator('#study-p-massKg').focus();await page.keyboard.press('ControlOrMeta+a');await page.keyboard.type('50');await page.keyboard.press('Tab');
 await expect(page.getByTestId('study-out-motorTorqueNm')).toContainText('0.0925');await expect(label).toBeVisible();
 expect((await exported(page)).text).toContain('"draftedBy": "tool"');
 await expect(page.locator('img[src="x"]')).toHaveCount(0);expect(await page.evaluate(()=>(window as unknown as {__x?:number}).__x)).toBeUndefined();
});
