import {expect,test} from 'vitest';
import {teachKeyAction,jogPayload,composeProgramSet,refusalLabel} from '../../src/armcell/teach';
import type {RunView} from '../../src/scenarios/controls';
test('shortcut scope, rotation and finite jog increments',()=>{
 for(const e of [{ctrlKey:true},{metaKey:true},{altKey:true},{target:{tagName:'INPUT'}},{target:{isContentEditable:true}}])expect(teachKeyAction({key:'q',...e},false)).toBeNull();
 expect(teachKeyAction({key:'q'},true)).toBeNull();
 expect(teachKeyAction({key:'q'},false)).toBe('teach-jog-x-plus');
 const step={jointRad:.001,linearM:.002,angularRad:.003};
 expect(jogPayload('teach-jog-plus','joint',2,step)).toEqual({mode:'joint',joint:2,deltaRad:.001});
 expect(jogPayload(teachKeyAction({key:'Q',shiftKey:true},false)!,'tcp',0,step)).toEqual({mode:'tcp',linearM:[0,0,0],angularRad:[.003,0,0]});
 expect(refusalLabel('UNKNOWN_CODE')).toBe('UNKNOWN_CODE');expect(refusalLabel('JOG_COLLISION')).not.toBe('JOG_COLLISION');
});
test('program retains source session and fixture identity',()=>{
 const d=composeProgramSet({run:{id:'source-run',scenarioId:'ARM-TEACH01'}} as RunView,[],{name:'demo',steps:[]},.5);
 expect(d).toMatchObject({accepted:false,modelId:'xarm6-reference',taughtIn:{runId:'source-run',fixture:{id:'arm-cell-v1',revision:1}}});expect(d).not.toHaveProperty('digest');
});
