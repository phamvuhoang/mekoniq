// WEB40: #studies without a runtime. Three samples; a keyboard edit moves the result, the measure-first list and the ladder in one render; the line that this is
// neither a simulation nor a measurement stays visible. Needs no pairing token: it belongs to the default Playwright run.
import {test,expect,type Locator,type Page} from '@playwright/test';
const offline=async(page:Page,baseURL:string|undefined)=>{
 const origin=new URL(baseURL!).origin,answered:string[]=[];
 page.on('response',r=>{if(new URL(r.url()).pathname.startsWith('/lab/'))answered.push(r.url());});
 await page.route(u=>u.protocol!=='data:'&&u.protocol!=='blob:'&&(u.origin!==origin||u.pathname.startsWith('/lab/')),r=>r.abort());
 return answered;
};
const type=async(page:Page,id:string,text:string)=>{await page.locator(`#${id}`).focus();await page.keyboard.press('ControlOrMeta+a');await page.keyboard.type(text);await page.keyboard.press('Tab');};
const ALWAYS='Phép tính trên model giả định. Không phải mô phỏng, không phải số đo.';
test('WEB40 the drive sample: a keyboard edit moves the outputs, the list and the ladder together',async({page,baseURL})=>{
 const answered=await offline(page,baseURL);await page.goto('/#studies');await page.getByRole('button',{name:'VI',exact:true}).click();
 const always=page.getByTestId('study-always'),req=page.getByTestId('study-requirement'),ladder=page.getByTestId('study-ladder'),first=page.getByTestId('study-measure-first').locator('tbody tr').first();
 await expect(always).toHaveText(ALWAYS);await expect(page.getByTestId('study-out-motorTorqueNm')).toContainText('0.0832');
 await expect(page.getByText('Xem thiết kế có đủ không với các con số đang có, và con số nào đáng đo trước.')).toBeVisible();
 await expect(req).toHaveAttribute('data-status','tested');await expect(ladder).toHaveAttribute('data-claim','3');
 await expect(first).toHaveAttribute('data-parameter','slopeRadians');await expect(first).toHaveAttribute('data-group','2');
 await type(page,'study-p-massKg','59');await expect(page.getByTestId('study-out-motorTorqueNm')).toContainText('0.109');
 await type(page,'study-p-continuousMotorTorqueNm','0.1');                                                           // 59 kg needs 0.109 N·m
 await expect(req).toHaveAttribute('data-status','failed');await expect(ladder).toHaveAttribute('data-claim','1');
 await expect(ladder.locator('li[data-rung="3"]')).toHaveAttribute('data-status','failed');await expect(first).toHaveAttribute('data-group','1');
 await expect(always).toBeVisible();expect(await always.locator('xpath=ancestor::details').count()).toBe(0);
 await expect(page.locator('.nav-item[href="#studies"]')).toHaveAttribute('aria-current','page');await expect(page.locator('.nav-item[href="#studies"] .nav-number')).toHaveText('10');
 await page.getByRole('button',{name:'JA',exact:true}).click();await expect(page.getByText('今ある数値で設計が足りるか、そしてどの数値を先に測るべきかを確認します。')).toBeVisible();
 expect(answered).toEqual([]);
});
// The same walk on the two other samples: an edit moves the outputs and the list, a lower or higher limit moves the check and the ladder.
for(const c of [
 {name:'energy',version:'energy-v1',out:'study-out-runtimeHours',before:'9.65',edit:['study-p-drivePowerW','70'],after:'8.79',limit:['study-p-requiredHours','10'],first:'drivePowerW',
  list:async(rows:Locator)=>[rows.nth(1),'data-group','2','1'] as const},
 {name:'stop distance',version:'stop-distance-v1',out:'study-out-distanceM',before:'0.507',edit:['study-p-speedMps','0.85'],after:'0.556',limit:['study-p-clearanceM','0.5'],first:'speedMps',
  list:async(rows:Locator)=>[rows.nth(1).locator('td').first(),'text','0.32','0.34'] as const},
] as const)test(`WEB40 the ${c.name} sample: a keyboard edit moves the outputs, the list and the ladder together`,async({page,baseURL})=>{
 const answered=await offline(page,baseURL);await page.goto('/#studies');await page.getByRole('button',{name:'VI',exact:true}).click();await page.locator('#study-model').selectOption(c.version);
 const always=page.getByTestId('study-always'),req=page.getByTestId('study-requirement'),ladder=page.getByTestId('study-ladder'),rows=page.getByTestId('study-measure-first').locator('tbody tr'),first=rows.first();
 const [moving,what,was,now]=await c.list(rows),shows=(v:string)=>what==='text'?expect(moving).toContainText(v):expect(moving).toHaveAttribute(what,v);
 await expect(always).toHaveText(ALWAYS);await expect(page.getByTestId(c.out)).toContainText(c.before);
 await expect(req).toHaveAttribute('data-status','tested');await expect(ladder).toHaveAttribute('data-claim','3');
 await expect(first).toHaveAttribute('data-parameter',c.first);await expect(first).toHaveAttribute('data-group','1');await shows(was);
 await type(page,c.edit[0],c.edit[1]);await expect(page.getByTestId(c.out)).toContainText(c.after);await shows(now);
 await type(page,c.limit[0],c.limit[1]);
 await expect(req).toHaveAttribute('data-status','failed');await expect(ladder).toHaveAttribute('data-claim','1');
 await expect(ladder.locator('li[data-rung="3"]')).toHaveAttribute('data-status','failed');await expect(first).toHaveAttribute('data-group','1');
 await expect(always).toBeVisible();expect(await always.locator('xpath=ancestor::details').count()).toBe(0);
 await expect(page.locator('.nav-item[href="#studies"]')).toHaveAttribute('aria-current','page');await expect(page.locator('.nav-item[href="#studies"] .nav-number')).toHaveText('10');
 expect(answered).toEqual([]);
});
test('WEB40 the energy and stop distance samples, and a study from the open design',async({page,baseURL})=>{
 await offline(page,baseURL);await page.goto('/#studies');
 await page.locator('#study-model').selectOption('energy-v1');await expect(page.getByTestId('study-out-runtimeHours')).toContainText('9.65');await expect(page.getByTestId('study-always')).toBeVisible();
 await page.locator('#study-model').selectOption('stop-distance-v1');await expect(page.getByTestId('study-out-distanceM')).toContainText('0.507');await expect(page.getByTestId('study-always')).toBeVisible();
 await page.locator('#study-model').selectOption('drive-v1');await page.locator('[data-action="study-from-design"]').focus();await page.keyboard.press('Enter');
 await expect(page.getByTestId('study-requirement')).toHaveAttribute('data-reason','MISSING_INPUT');await expect(page.locator('[data-missing="design"]').first()).toBeVisible();
 await expect(page.getByTestId('study-ladder')).toHaveAttribute('data-claim','1');await expect(page.getByTestId('study-always')).toBeVisible();
});
// ES-91: every change re-renders the page; the keyboard user stays where they are, and a click that ends an edit still lands.
test('WEB40 focus stays with the keyboard user across renders',async({page,baseURL})=>{
 await offline(page,baseURL);await page.goto('/#studies');
 const at=(selector:string)=>expect(page.locator(selector)).toBeFocused(),out=page.getByTestId('study-out-motorTorqueNm');
 await type(page,'study-p-massKg','50');await at('#study-min-massKg');await expect(out).toContainText('0.0925');
 await page.keyboard.press('Shift+Tab');await at('#study-p-massKg');
 await page.keyboard.press('ControlOrMeta+a');await page.keyboard.type('55');await page.keyboard.press('Enter');await at('#study-p-massKg');await expect(out).toContainText('0.102');
 const slider=page.locator('#study-slide-massKg');await slider.focus();
 await page.keyboard.press('ArrowRight');await at('#study-slide-massKg');await expect(page.locator('#study-p-massKg')).toHaveValue('55.25');
 await page.keyboard.press('ArrowRight');await at('#study-slide-massKg');await expect(page.locator('#study-p-massKg')).toHaveValue('55.5');await expect(slider).toHaveValue('55.5');
 await type(page,'study-p-gearRatio','abc');await at('#study-min-gearRatio');                                         // refused: the old value is back in the box
 await expect(page.locator('#study-p-gearRatio')).toHaveValue('20');await expect(page.getByTestId('study-err-gearRatio')).toContainText('VALUE_NOT_FINITE:gearRatio');
 await page.locator('[data-action="study-seek"][data-value="massKg"]').focus();await page.keyboard.press('Enter');
 await at('[data-action="study-seek"][data-value="massKg"]');await expect(page.getByTestId('study-seek-massKg')).toBeVisible();
 await page.locator('#study-p-massKg').fill('45');await page.locator('[data-action="study-seek"][data-value="massKg"]').click();   // the change fires as the button takes the press
 await expect(out).toContainText('0.0832');await expect(page.getByTestId('study-seek-massKg')).toBeVisible();
 // Emptying the second range box removes the slider the Tab was going to: focus goes on to the control after it.
 const empty=async()=>{await page.keyboard.press('ControlOrMeta+a');await page.keyboard.press('Delete');await page.keyboard.press('Tab');};
 await page.locator('#study-min-massKg').focus();await empty();await at('#study-max-massKg');await empty();await expect(page.locator('#study-slide-massKg')).toHaveCount(0);await at('#study-note-massKg');
 await page.locator('#study-model').focus();await page.locator('#study-model').selectOption('energy-v1');await at('#study-model');
 await page.getByRole('button',{name:'EN',exact:true}).click();await expect(page.locator('#study-model')).toHaveValue('energy-v1');
});
test('WEB40 the Assembly page links to #studies from its estimates',async({page,baseURL})=>{
 await offline(page,baseURL);await page.goto('/#assembly');await page.getByTestId('asm-est-studies').click();
 await expect(page).toHaveURL(/#studies$/);await expect(page.getByTestId('studies')).toBeVisible();
 // A real design: its values and the sources it cites come from the same open design, so none is lowered (ES-75).
 await page.locator('.nav-item[href="#assembly"]').click();await page.locator('[data-action="asm-reference"]').click();await page.getByTestId('asm-est-studies').click();
 await page.locator('[data-action="study-from-design"]').click();await expect(page.locator('#study-p-massKg')).not.toHaveValue('');
 await expect(page.locator('[data-parameter="massKg"] .study-source')).not.toBeEmpty();await expect(page.getByTestId('studies')).not.toContainText('SOURCE_NOT_IN_DESIGN');
 await expect(page.getByTestId('studies')).not.toContainText('SOURCE_KIND_LOWERED');
});
// ES-87: the open design is the saved draft, on this page too. Nothing here visits Assembly between the reload and the button.
const saveReference=async(page:Page)=>{
 await page.goto('/#assembly');await page.locator('[data-action="asm-reference"]').click();await expect(page.getByTestId('asm-save-state')).toHaveAttribute('data-state','saved');
 await page.goto('/#studies');
};
test('WEB40 after a reload on #studies, a study from the open design reads the saved draft',async({page,baseURL})=>{
 const answered=await offline(page,baseURL);await saveReference(page);await page.reload();
 await page.locator('[data-action="study-from-design"]').click();
 await expect(page.locator('#study-p-massKg')).toHaveValue(/^29\.(4|39999)/);
 await expect(page.locator('[data-missing="design"]')).toHaveCount(4);
 expect(await page.locator('[data-missing="design"]').evaluateAll(boxes=>boxes.map(b=>b.id.replace('study-p-','')))).toEqual(['accelerationMps2','rollingResistance','slopeRadians','continuousMotorTorqueNm']);
 expect(answered).toEqual([]);
});
test('WEB40 the button pressed before the saved draft is back waits for it; a study chosen meanwhile stays',async({page,baseURL})=>{
 await offline(page,baseURL);await saveReference(page);
 // The draft database answers only when the test lets it.
 await page.addInitScript(()=>{
  const open=indexedDB.open.bind(indexedDB),gate=new Promise<void>(r=>{(window as unknown as {letDraft:()=>void}).letDraft=r;});
  indexedDB.open=(name,version)=>{
   const request=open(name,version);
   if(name==='mekoniq-robot-lab-engineering')Object.defineProperty(request,'onsuccess',{set:(f:(e:Event)=>void)=>request.addEventListener('success',e=>void gate.then(()=>f(e)))});
   return request;
  };
 });
 const letDraft=()=>page.evaluate(()=>(window as unknown as {letDraft:()=>void}).letDraft());
 const button=page.locator('[data-action="study-from-design"]'),mass=page.locator('#study-p-massKg'),digest=page.getByTestId('study-digest');
 await page.reload();await button.click();await expect(mass).toHaveValue('45');          // still the sample: nothing was built from an empty draft
 await letDraft();await expect(mass).toHaveValue(/^29\.(4|39999)/);
 await page.reload();await button.click();await page.locator('#study-model').selectOption('energy-v1');
 const chosen=(await digest.getAttribute('data-digest'))!;await letDraft();
 await page.locator('.nav-item[href="#assembly"]').click();await expect(page.getByTestId('asm-instances').locator('tr')).toHaveCount(7);   // the draft is back
 await page.locator('.nav-item[href="#studies"]').click();await expect(digest).toHaveAttribute('data-digest',chosen);
});
test('WEB40 a redraw that fails when the draft comes back does not leave the button dead',async({page,baseURL})=>{
 await offline(page,baseURL);await saveReference(page);
 await page.addInitScript(()=>{
  const w=window as unknown as {letDraft:()=>void;failNext:boolean};
  const open=indexedDB.open.bind(indexedDB),gate=new Promise<void>(r=>{w.letDraft=r;});
  indexedDB.open=(name,version)=>{
   const request=open(name,version);
   if(name==='mekoniq-robot-lab-engineering')Object.defineProperty(request,'onsuccess',{set:(f:(e:Event)=>void)=>request.addEventListener('success',e=>void gate.then(()=>f(e)))});
   return request;
  };
  const set=Object.getOwnPropertyDescriptor(Element.prototype,'innerHTML')!.set!;   // one drawing error, on the studies page only
  Object.defineProperty(Element.prototype,'innerHTML',{...Object.getOwnPropertyDescriptor(Element.prototype,'innerHTML'),set(v:string){if(w.failNext&&String(v).includes('data-testid="studies"')){w.failNext=false;throw new Error('DRAW_FAILED');}set.call(this,v);}});
 });
 await page.reload();await page.locator('[data-action="study-from-design"]').click();
 await page.evaluate(()=>{const w=window as unknown as {letDraft:()=>void;failNext:boolean};w.failNext=true;w.letDraft();});
 await expect(page.locator('#study-p-massKg')).toHaveValue(/^29\.(4|39999)/);
 expect(await page.evaluate(()=>(window as unknown as {failNext:boolean}).failNext),'the drawing error was thrown').toBe(false);
});
