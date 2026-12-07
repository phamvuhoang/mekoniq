import {expect,test} from 'vitest';
import {ArmTeachPanel} from '../../src/ui/arm-teach-panel';
import type {TwinRuntime} from '../../src/scenarios/controls';
test('unpaired screen describes simulation and has a reachable sample',()=>{
 const p=new ArmTeachPanel(()=>{}, {paired:false} as TwinRuntime,()=>{});
 expect(p.html()).toContain('Tay máy mô phỏng');expect(p.html()).toContain('teach-sample');
});

import {afterEach,vi} from 'vitest';
import type {ActionKind,RunView} from '../../src/scenarios/controls';
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
async function setup(){
 vi.useFakeTimers();
 const doc=Object.assign(new EventTarget(),{hidden:false,querySelector:()=>null,getElementById:()=>null});
 const win=new EventTarget();vi.stubGlobal('document',doc);vi.stubGlobal('window',win);
 const sent:ActionKind[]=[],pending=new Map<ActionKind,()=>void>();
 const view={run:{id:'run',scenarioId:'ARM-TEACH01',status:'running'},armTask:{jobs:[],teach:{measuredQ:[],jog:{active:false},waypoints:[]}}} as unknown as RunView;
 const rt={paired:true,health:async()=>({capabilities:['arm_teach_v1']}),create:async()=>view,action:async(_:RunView,k:ActionKind)=>{sent.push(k);if(k==='step'||k==='jog')await new Promise<void>(r=>pending.set(k,r));return view;}} as unknown as TwinRuntime;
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
