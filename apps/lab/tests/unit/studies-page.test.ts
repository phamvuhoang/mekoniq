import {expect,test,vi} from 'vitest';
vi.hoisted(()=>{(globalThis as Record<string,unknown>).localStorage={getItem:()=>'vi',setItem:()=>{}};(globalThis as Record<string,unknown>).document={documentElement:{lang:'vi'}};});
import {StudiesWorkspace} from '../../src/ui/studies-page';

const ws=()=>new StudiesWorkspace(()=>{},()=>{},()=>null);
test('the page opens on the drive sample; choosing a model loads its sample',()=>{
 const w=ws();expect(w.study().id).toBe('drive-example');expect(w.result().requirement.status).toBe('tested');
 w.change('study-model','energy-v1');expect(w.study().id).toBe('energy-example');w.change('study-model','nope');expect(w.study().id).toBe('energy-example');
});
test('Review Focus 5: an emptied box is a missing input, never zero; text, a one-sided range and a value outside the domain are refused',()=>{
 const w=ws();w.change('study-p-massKg','');
 expect(w.study().parameters.massKg).toMatchObject({value:null});expect(w.study().parameters.massKg!.range).toBeUndefined();
 expect(w.result().requirement).toMatchObject({status:'not_run',reason:'MISSING_INPUT',missing:['massKg']});
 w.change('study-p-gearRatio','abc');expect(w.study().parameters.gearRatio!.value).toBe(20);expect(w.fieldError('gearRatio')).toBe('VALUE_NOT_FINITE:gearRatio');
 w.change('study-p-gearRatio','0');expect(w.study().parameters.gearRatio!.value).toBe(20);expect(w.fieldError('gearRatio')).toBe('VALUE_OUT_OF_DOMAIN:gearRatio');
 w.change('study-min-gearRatio','10');expect(w.study().parameters.gearRatio!.range).toBeUndefined();expect(w.fieldError('gearRatio')).toBe('RANGE_INCOMPLETE:gearRatio');
 w.change('study-max-gearRatio','30');expect(w.study().parameters.gearRatio!.range).toEqual({min:10,max:30});expect(w.fieldError('gearRatio')).toBeNull();
 w.change('study-max-gearRatio','15');expect(w.study().parameters.gearRatio!.range).toEqual({min:10,max:30});expect(w.fieldError('gearRatio')).toBe('RANGE_INVALID:gearRatio');   // 20 is not in 10…15
 w.change('study-min-gearRatio','');w.change('study-max-gearRatio','');expect(w.study().parameters.gearRatio!.range).toBeUndefined();expect(w.fieldError('gearRatio')).toBeNull();
});
test('a box with only spaces is empty, never zero; a refused new range keeps what was typed',()=>{
 const w=ws();w.change('study-p-massKg','  ');expect(w.study().parameters.massKg!.value).toBeNull();
 w.change('study-min-gearRatio','30');w.change('study-max-gearRatio','10');
 expect(w.study().parameters.gearRatio!.range).toBeUndefined();expect(w.fieldError('gearRatio')).toBe('RANGE_INVALID:gearRatio');
 expect(w.html()).toMatch(/id="study-min-gearRatio"[^>]*value="30"/);expect(w.html()).toMatch(/id="study-max-gearRatio"[^>]*value="10"/);
});
test('ES-83 a manual edit of a sourced value turns its source into assumed; ES-88 draftedBy never changes',()=>{
 const w=ws(),s=w.study();s.draftedBy='tool';s.parameters.gearRatio!.source={kind:'manufacturer',refs:[{kind:'manufacturer',documentId:'ds',revision:'r3',locator:'4.2',contentSha256:'a'.repeat(64)}]};
 w.change('study-p-gearRatio','25');
 expect(w.study().parameters.gearRatio).toEqual({value:25,unit:'1',source:{kind:'assumed',note:'EDITED_ON_PAGE'}});expect(w.study().draftedBy).toBe('tool');
 w.change('study-note-gearRatio','ước lượng khung v2');w.change('study-p-gearRatio','26');
 expect(w.study().parameters.gearRatio!.source).toEqual({kind:'assumed',note:'ước lượng khung v2'});                 // a note a person wrote stays
 w.change('study-p-massKg','50');expect(w.study().parameters.massKg!.source).toEqual({kind:'assumed',note:'EDITED_ON_PAGE'});   // an edited example is no longer the example
});
test('a value typed into an input the design did not state is entered, not edited',()=>{
 const w=ws();w.click('study-from-design');w.change('study-p-massKg',' ');expect(w.study().parameters).toEqual({});
 w.change('study-p-massKg','40');expect(w.study().parameters.massKg).toEqual({value:40,unit:'kg',source:{kind:'assumed',note:'ENTERED_ON_PAGE'}});
});
test('ES-86 seek shows a status and never edits the parameter; ES-92 page studies carry the default requirement',()=>{
 const w=ws();w.click('study-seek','massKg');expect(w.html()).toMatch(/data-testid="study-seek-massKg"[^>]*data-status="met_at_both_ends"/);expect(w.study().parameters.massKg!.value).toBe(45);
 w.click('study-from-design');expect(w.study().requirement).toEqual({output:'motorTorqueNm',op:'<=',limit:'continuousMotorTorqueNm'});
});
