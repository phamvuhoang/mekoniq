// WEB23. Guide programs move near each fixture pose. Keyboard jog and Save waypoint supply every point of the program under test.
import {expect,test} from '@playwright/test';
import {mkdir,writeFile,readFile,readdir,cp,stat} from 'node:fs/promises';
import {join,dirname,basename} from 'node:path';
import fixture from '../../../../robotics/simulation-mujoco/fixtures/arm-cell-v1/programs.json' with {type:'json'};
import {execFileSync} from 'node:child_process';
import type {ArmProgramSetV1} from '../../src/shared/navigation2d';
test('WEB23 seven keyboard-taught MuJoCo poses, contact delivery and exact replay',async({page})=>{
 test.setTimeout(300000);await page.goto('/#arm-cell');const button=(a:string)=>page.locator('[data-action="'+a+'"]');
 await page.getByRole('button',{name:'EN',exact:true}).click();await button('arm-cell-teach').click();
 await page.locator('#teach-code').fill(process.env.LAB_TEST_PAIRING_TOKEN!);await button('teach-pair').click();
 await page.locator('#teach-preset').selectOption('arm-teach-mujoco');await button('teach-start').click();
 const session=page.locator('#teach-session');await expect(session).toContainText('MJ-ARM-TEACH01');const id=(await session.innerText()).split(' · ')[1]!;
 const guides=JSON.parse(execFileSync(process.execPath,['--import','tsx','tests/support/arm-teach-guides.mts',id],{encoding:'utf8'})) as Record<string,ArmProgramSetV1>;
 const observed=page.locator('#teach-observed'),jobs=page.locator('#teach-jobs'),tick=async()=>Number(/Tick (\d+)/.exec(await observed.innerText())?.[1]);
 const jogSamples:{waypoint:string;durationMs:number}[]=[];
 let count=0;
 for(const name of ['home','high','placeApproach','place','lift','pickApproach','pick']){
  if(name!=='home'){
   const guide=guides[name]!,program=guide.id;
   await page.locator('#teach-import').setInputFiles({name:'guide.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(guide))});
   await expect(button('teach-import-run')).toHaveText('Run loaded program · '+program);await button('teach-import-run').click();
   await expect(jobs).toContainText(program+' · completed',{timeout:45000});
  }
  await button('teach-jog-plus').focus();const jog=page.waitForResponse(r=>r.url().endsWith('/actions')&&r.request().postDataJSON()?.kind==='jog');
  await page.keyboard.down('ArrowRight');const response=await jog;
  expect(response.status()).toBe(200);expect(await response.finished()).toBeNull();
  const timing=response.request().timing();expect(timing.responseEnd).toBeGreaterThan(0);
  jogSamples.push({waypoint:name,durationMs:timing.responseEnd});await page.keyboard.up('ArrowRight');
  const settle=(await tick())+60;await expect.poll(tick,{timeout:10000}).toBeGreaterThanOrEqual(settle);
  await page.locator('#teach-name').fill('s-'+name);await button('teach-save').press('Enter');await expect(page.locator('#teach-points li')).toHaveCount(++count);
 }
 const steps=[...fixture.programs.choreography['cup-pick'],...fixture.programs.choreography['cup-place']];
 for(const s of steps){await page.locator('#teach-waypoint').selectOption('s-'+s.waypoint);await page.locator('#teach-step-action').selectOption('action' in s?String(s.action):'');await button('teach-add').press('Enter');}
 await expect(page.locator('#teach-steps li')).toHaveCount(steps.length);
 const dir=process.env.LAB_EVIDENCE_DIR; if(dir){await mkdir(dir,{recursive:true});await page.getByTestId('arm-teach').screenshot({path:join(dir,'WEB23-waypoints.png')});}
 const seal=page.waitForResponse(r=>r.url().endsWith('/seal-program-set'));await button('teach-fresh-run').press('Enter');const sealed=await (await seal).json() as ArmProgramSetV1;
 expect(sealed.taughtIn.runId).toBe(id);expect(Object.keys(sealed.waypoints)).toHaveLength(7);
 await expect(jobs).toContainText('demo · completed',{timeout:60000});const runId=(await session.innerText()).split(' · ')[1]!;
 const report=await page.evaluate(async id=>(await (await fetch('/lab/v2/runs/'+id+'/report')).json()).armTask,runId);
 expect(report.jobs.at(-1)).toMatchObject({status:'completed',grip:{objectPresent:true},place:{insideMargin:true,restingOn:'tray'}});
 if(dir){await writeFile(join(dir,'WEB23-program.json'),JSON.stringify(sealed,null,2));await writeFile(join(dir,'WEB23-job.json'),JSON.stringify(report,null,2));}
 await button('teach-replay').press('Enter');await expect(page.getByTestId('teach-replay-result')).toContainText('Digest match',{timeout:80000});
 if(dir){const replayId=(await session.innerText()).split(' · ')[1]!;const replay=await page.evaluate(async id=>(await (await fetch('/lab/v2/runs/'+id+'/report')).json()).armTask.replay,replayId);await writeFile(join(dir,'WEB23-replay.json'),JSON.stringify(replay,null,2));await page.getByTestId('arm-teach').screenshot({path:join(dir,'WEB23-replay.png')});
  const root=process.env.LAB_TEST_RUNS_DIR!;
  const manifests=(await readdir(root,{recursive:true})).filter(p=>basename(p)==='manifest.json'&&basename(dirname(p))==='teach-record');
  const records=[];
  for(const [role,expectedId] of [['teaching',id],['execution',runId]] as const){
   let found=false;
   for(const path of manifests){
    const manifest=JSON.parse(await readFile(join(root,path),'utf8'));
    if(manifest.identity.runId!==expectedId)continue;
    expect(found).toBe(false);found=true;expect(manifest.coverage.complete).toBe(true);
    const target=join(dir,'WEB23-'+role+'-record');await cp(join(root,dirname(path)),target,{recursive:true,errorOnExist:true,force:false});
    const files=await readdir(target);let bytes=0;for(const f of files)bytes+=(await stat(join(target,f))).size;
    records.push({role,runId:expectedId,ticks:manifest.coverage.lastTick,bytes,stateDigest:manifest.stateDigest});
    if(role==='execution'){expect(replay.of.runId).toBe(expectedId);expect(replay.ticks).toBe(manifest.coverage.lastTick);expect(replay.stateDigest).toBe(manifest.stateDigest);}
   }
   expect(found,role+' teach record').toBe(true);
  }
  const sorted=jogSamples.map(s=>s.durationMs).sort((a,b)=>a-b);
  await writeFile(join(dir,'WEB23-measurement.json'),JSON.stringify({accepted:false,platform:process.platform+'-'+process.arch,latency:'Chromium request start to response end for successful keyboard jog POST /actions, milliseconds',jogSamples,medianMs:sorted[3],maxMs:sorted.at(-1),records,replayId},null,2)+'\n');
 }
});
