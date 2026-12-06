// A1 Task 9 (WEB20): the arm cell page's model: number edits, labels in three languages, and the page's run button without the capability.
import {beforeEach,expect,test,vi} from 'vitest';
vi.hoisted(()=>{(globalThis as Record<string,unknown>).localStorage={getItem:()=>'en',setItem:()=>{}};(globalThis as Record<string,unknown>).document={documentElement:{lang:'en'}};});
import {setLocale} from '../../src/i18n';
import {editLayout,isArmCellLayout,noteLabel,reasonLabel,verdictLabel} from '../../src/armcell/model';
import {ArmCellWorkspace} from '../../src/ui/arm-cell-page';
import type {TwinRuntime} from '../../src/scenarios/controls';
import {layout} from './arm-cell-fixtures';
beforeEach(()=>setLocale('en'));

test('an edit drops the digest and a non-number is refused',()=>{
 const e=editLayout(layout(),'/arm/baseInMap/positionM/0','0.5');expect(e).not.toHaveProperty('digest');expect(e!.arm.baseInMap.positionM[0]).toBe(0.5);
 expect(editLayout(layout(),'/arm/baseInMap/positionM/0','abc')).toBeNull();expect(editLayout(layout(),'/arm/baseInMap/positionM/0','Infinity')).toBeNull();expect(editLayout(layout(),'/arm/baseInMap/positionM/0','')).toBeNull();
});
test('an edit accepts a comma decimal and leaves the original untouched',()=>{const l=layout(),e=editLayout(l,'/stations/0/tcp/position/0','1,2');expect(e!.stations[0]!.tcp.position[0]).toBe(1.2);expect(l.stations[0]!.tcp.position[0]).not.toBe(1.2);});
test('an edit of a path that is not a number of the layout is refused',()=>{expect(editLayout(layout(),'/id','1')).toBeNull();expect(editLayout(layout(),'/stations/9/tcp/position/0','1')).toBeNull();expect(editLayout(layout(),'/__proto__/x','1')).toBeNull();});
test('isArmCellLayout reads the document type',()=>{expect(isArmCellLayout(layout())).toBe(true);expect(isArmCellLayout({documentType:'venue-spatial-model'})).toBe(false);expect(isArmCellLayout(null)).toBe(false);});
test.each(['vi','ja','en'] as const)('every verdict has a label in %s',lang=>{setLocale(lang);for(const v of ['reachable','marginal','unreachable','collision','needs_measurement'])expect(verdictLabel(v)).not.toBe(v);});
test('an unknown reason code is shown as the code',()=>{expect(reasonLabel('SOMETHING_NEW')).toBe('SOMETHING_NEW');expect(reasonLabel('SEGMENT_COLLISION')).not.toBe('SEGMENT_COLLISION');expect(reasonLabel('IK_NEAR_SINGULARITY')).not.toBe('IK_NEAR_SINGULARITY');expect(reasonLabel('IK_UNREACHABLE')).toBe('No IK solution: out of reach');});
test('review focus 5: without the capability the run button is disabled with a reason and the sample still opens',()=>{
 const w=new ArmCellWorkspace(()=>{},{} as TwinRuntime,()=>{},()=>[]);
 expect(w.html()).toMatch(/data-action="arm-cell-run"[^>]*disabled/);expect(w.html()).toContain('This runtime has no arm data');expect(w.html()).toContain('data-action="arm-cell-sample"');
 const on=new ArmCellWorkspace(()=>{},{} as TwinRuntime,()=>{},()=>['arm_cell_feasibility_v1']);expect(on.html()).not.toContain('This runtime has no arm data');
});
test('review: markup inside an imported layout or an unknown code is shown as text',async()=>{
 const w=new ArmCellWorkspace(()=>{},{} as TwinRuntime,()=>{},()=>[]),evil='<img src=x onerror=alert(1)>',l={...layout(),revision:evil as unknown as number};
 await w.file('arm-cell-import',new File([JSON.stringify(l)],'l.json'));expect(w.html()).not.toContain('<img');
 expect(reasonLabel(evil)).not.toContain('<img');expect(reasonLabel('IK_'+evil)).not.toContain('<img');expect(verdictLabel(evil)).not.toContain('<img');expect(noteLabel(evil)).not.toContain('<img');
});
test('review: a layout without an arm base is refused at import, the page still renders',async()=>{
 const w=new ArmCellWorkspace(()=>{},{} as TwinRuntime,()=>{},()=>[]),l={...layout(),arm:{}};
 await w.file('arm-cell-import',new File([JSON.stringify(l)],'l.json'));expect(()=>w.html()).not.toThrow();expect(w.html()).toContain('ARM_CELL_LAYOUT_EXPECTED');
});
test('CONTINUITY_UNVERIFIED has its own words in each language, never read as a missing IK solution',()=>{
 for(const l of ['vi','ja','en'] as const){setLocale(l);const t=reasonLabel('CONTINUITY_UNVERIFIED');expect(t).not.toBe('CONTINUITY_UNVERIFIED');expect(t).not.toBe(reasonLabel('IK_UNREACHABLE'));}
});
