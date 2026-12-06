import {expect,test,vi} from 'vitest';
vi.hoisted(()=>{(globalThis as Record<string,unknown>).localStorage={getItem:()=>'vi',setItem:()=>{}};(globalThis as Record<string,unknown>).document={documentElement:{lang:'vi'}};});
import {setLocale} from '../../src/i18n';
import {motionSourceHtml,motionSourceOf} from '../../src/ui/motion-source';
test('WEB39 the three states and their precedence',()=>{
 expect(motionSourceOf({replay:{runId:'r1',model:'assumed'},run:{backends:['mujoco_arm']},preview:true})).toEqual({kind:'replay',runId:'r1',model:'assumed'});
 expect(motionSourceOf({replay:null,run:{backends:['mock_amr','mock_arm']},preview:true})).toEqual({kind:'live',backends:['mock_amr','mock_arm']});
 expect(motionSourceOf({replay:null,run:null,preview:true})).toEqual({kind:'kinematic'});
 expect(motionSourceOf({replay:null,run:null,preview:false})).toEqual({kind:'none'});
});
test('WEB39 each state has its own words and data-source; none draws nothing',()=>{
 expect(motionSourceHtml({kind:'none'})).toBe('');
 expect(motionSourceHtml({kind:'live',backends:['mock_arm']})).toMatch(/data-source="live"[^>]*>Trực tiếp từ runtime · <code>mock_arm<\/code>/);
 expect(motionSourceHtml({kind:'replay',runId:'run-7',model:null})).toMatch(/data-source="replay"[^>]*>Phát lại run <code>run-7<\/code> · mức model không ghi/);
 expect(motionSourceHtml({kind:'kinematic'})).toMatch(/data-source="kinematic"[^>]*>Động học, không có run/);
});
test('runtime text is escaped',()=>{expect(motionSourceHtml({kind:'replay',runId:'<img>',model:null})).not.toContain('<img>');expect(motionSourceHtml({kind:'live',backends:['<b>']})).not.toContain('<b>');});
test.each(['vi','ja','en'] as const)('every string exists in %s',lang=>{
 setLocale(lang);for(const s of [{kind:'live',backends:['a']},{kind:'replay',runId:'r',model:'assumed'},{kind:'replay',runId:'r',model:null},{kind:'kinematic'}] as const)expect(motionSourceHtml(s)).not.toContain('undefined');
 expect(motionSourceHtml({kind:'kinematic'})).toContain({vi:'Động học',ja:'運動学',en:'Kinematics'}[lang]);setLocale('vi');
});
