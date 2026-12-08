import {expect,test} from 'vitest';
import {ArmTeachPanel} from '../../src/ui/arm-teach-panel';
import type {TwinRuntime} from '../../src/scenarios/controls';
test('unpaired screen describes simulation and has a reachable sample',()=>{
 const p=new ArmTeachPanel(()=>{}, {paired:false} as TwinRuntime,()=>{});
 expect(p.html()).toContain('Tay máy mô phỏng');expect(p.html()).toContain('teach-sample');
});

import sampleProgram from '../../public/samples/arm-teach-replay/program-set.json' with {type:'json'};
import {afterEach,vi} from 'vitest';
import type {ActionKind,RunView} from '../../src/scenarios/controls';
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
async function setup(){
 vi.useFakeTimers();
 const doc=Object.assign(new EventTarget(),{hidden:false,querySelector:()=>null,getElementById:()=>null});
 const win=new EventTarget();vi.stubGlobal('document',doc);vi.stubGlobal('window',win);
 const sent:string[]=[],pending=new Map<ActionKind,()=>void>();
 const view={run:{id:'run',scenarioId:'ARM-TEACH01',status:'running'},armTask:{jobs:[],teach:{measuredQ:[],jog:{active:false},waypoints:[]}}} as unknown as RunView;
 const rt={paired:true,health:async()=>({capabilities:['arm_teach_v1'],scenarioIds:['ARM-TEACH01'],backendSets:[{id:'mock-arm',mode:'mock',backends:['mock_arm']}],backends:[{id:'mock_arm',enabled:true}]}),create:async()=>view,action:async(_:RunView,k:ActionKind,payload?:Record<string,unknown>)=>{
  sent.push(k==='injectFault'?`injectFault:${payload?.faultId}`:k);
  if(k==='step'||k==='jog'||k==='injectFault')await new Promise<void>(resolve=>pending.set(k,resolve));
  return view;
 }} as unknown as TwinRuntime;
 const p=new ArmTeachPanel(()=>{},rt,()=>{});p.mounted();p.click('teach-start');await vi.advanceTimersByTimeAsync(0);
 const key=(down:boolean,repeat=false)=>p.key({key:'ArrowRight',repeat,preventDefault(){}} as KeyboardEvent,down);
 return {p,doc,win,sent,pending,key};
}
test('a slow jog has only one request even when key events repeat',async()=>{
 const {p,sent,pending,key}=await setup();for(let i=0;i<30;i++)key(true,i>0);await vi.advanceTimersByTimeAsync(0);
 expect(sent.filter(k=>k==='jog')).toHaveLength(1);key(false);pending.get('jog')!();await vi.advanceTimersByTimeAsync(0);expect(sent.filter(k=>k==='jog')).toHaveLength(1);p.unmounted();
});
test.each(['keyup','blur','visibilitychange','unmount'])('%s cancels a held jog waiting for a step receipt',async event=>{
 const {p,doc,win,sent,pending,key}=await setup();await vi.advanceTimersByTimeAsync(20);expect(sent.at(-1)).toBe('step');key(true);
 if(event==='keyup')key(false);else if(event==='blur')win.dispatchEvent(new Event('blur'));else if(event==='visibilitychange'){doc.hidden=true;doc.dispatchEvent(new Event(event));}else p.unmounted();
 pending.get('step')!();await vi.advanceTimersByTimeAsync(100);expect(sent).not.toContain('jog');
 if(event!=='keyup')expect(sent.filter(k=>k==='step')).toHaveLength(1);p.unmounted();
});

function pressStop(panel:ArmTeachPanel,trigger:'button'|'Escape'){
 if(trigger==='button')panel.click('teach-stop');
 else panel.key({key:'Escape',preventDefault(){}} as KeyboardEvent,true);
}

for(const trigger of ['button','Escape'] as const){
 test.each(['jog','step'] as const)(`${trigger} sends one stop after a pending %s receipt`,async action=>{
  const {p,sent,pending}=await setup();
  try{
   if(action==='jog')p.click('teach-jog-plus');
   else await vi.advanceTimersToNextTimerAsync();
   await vi.advanceTimersByTimeAsync(0);
   pressStop(p,trigger);
   await vi.advanceTimersByTimeAsync(50);
   expect(sent).toEqual(['start',action]);

   pending.get(action)!();
   await vi.advanceTimersByTimeAsync(0);
   expect(sent).toEqual(['start',action,'injectFault:arm-stop']);
   pending.get('injectFault')!();
   await vi.advanceTimersToNextTimerAsync();
   expect(sent).toEqual(['start',action,'injectFault:arm-stop','step']);
  }finally{p.unmounted();}
 });
 test(`${trigger} sends a stop when idle`,async()=>{
  const {p,sent,pending}=await setup();
  try{
   pressStop(p,trigger);
   await vi.advanceTimersByTimeAsync(0);
   expect(sent).toEqual(['start','injectFault:arm-stop']);
   pending.get('injectFault')!();
   await vi.advanceTimersToNextTimerAsync();
   expect(sent).toEqual(['start','injectFault:arm-stop','step']);
  }finally{p.unmounted();}
 });
}

test('repeated stop input during jog and stop receipts is coalesced',async()=>{
 const {p,sent,pending}=await setup();
 try{
  p.click('teach-jog-plus');
  await vi.advanceTimersByTimeAsync(0);
  pressStop(p,'button');
  pressStop(p,'Escape');
  pending.get('jog')!();
  await vi.advanceTimersByTimeAsync(0);
  expect(sent).toEqual(['start','jog','injectFault:arm-stop']);
  pressStop(p,'button');
  pending.get('injectFault')!();
  await vi.advanceTimersToNextTimerAsync();
  expect(sent).toEqual(['start','jog','injectFault:arm-stop','step']);
 }finally{p.unmounted();}
});

test('stop cancels a held jog that has not yet reached the runtime',async()=>{
 const {p,sent,pending,key}=await setup();
 try{
  await vi.advanceTimersToNextTimerAsync();
  key(true);
  pressStop(p,'button');
  pending.get('step')!();
  await vi.advanceTimersByTimeAsync(0);
  expect(sent).toEqual(['start','step','injectFault:arm-stop']);
 }finally{p.unmounted();}
});

test('choosing another file immediately clears the previous run target and a slow read cannot replace a newer selection',async()=>{
 const {p}=await setup();
 const doc=(id:string)=>JSON.stringify({...sampleProgram,id});
 await p.file(new File([doc('guide-placeApproach')],'guide.json'));
 expect(p.html()).toContain('guide-placeApproach');
 let release!:(v:string)=>void;
 const pending=p.file({size:100,text:()=>new Promise<string>(r=>{release=r;})} as File);
 expect(p.html()).not.toContain('guide-placeApproach');
 await p.file(new File([doc('guide-place')],'guide.json'));release(doc('stale'));await pending;
 expect(p.html()).toContain('guide-place');expect(p.html()).not.toContain('stale');p.unmounted();
});
