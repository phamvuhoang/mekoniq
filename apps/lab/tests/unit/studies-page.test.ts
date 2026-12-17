import {expect,test,vi} from 'vitest';
vi.hoisted(()=>{(globalThis as Record<string,unknown>).localStorage={getItem:()=>'vi',setItem:()=>{}};(globalThis as Record<string,unknown>).document={documentElement:{lang:'vi'}};});
import {exportName,StudiesWorkspace} from '../../src/ui/studies-page';
import {AssemblyWorkspace} from '../../src/ui/assembly-page';
import {MAX_STUDY_BYTES,studyDigest} from '../../src/studies/document';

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
const asFile=(text:string)=>({size:new TextEncoder().encode(text).length,text:async()=>text}) as unknown as File;
test('ES-89 the export is the document on screen, with its digest in the file name',()=>{
 const saved:[string,string][]=[],w=new StudiesWorkspace(()=>{},(n,d)=>saved.push([n,String(d)]),()=>null);
 w.change('study-p-massKg','50');w.click('study-export');
 expect(saved[0]![0]).toBe(`study-drive-example-r1-${studyDigest(w.study()).slice(0,12)}.json`);expect(exportName(w.study())).toBe(saved[0]![0]);
 expect(studyDigest(JSON.parse(saved[0]![1]))).toBe(studyDigest(w.study()));expect(saved[0]![0]).toMatch(/^study-[a-z0-9-]+-r\d+-[0-9a-f]{12}\.json$/);   // Review Focus 4
});
test('ES-89 an accepted file that would outgrow the limit when indented is exported compact, so it imports again',async()=>{
 const saved:string[]=[],w=new StudiesWorkspace(()=>{},(_n,d)=>saved.push(String(d)),()=>null),doc=w.study();
 doc.parameters.massKg!.source.designPaths=Array<string>(10000).fill('a');
 const text=JSON.stringify(doc);expect(text.length).toBeLessThan(MAX_STUDY_BYTES);expect(JSON.stringify(doc,null,1).length).toBeGreaterThan(MAX_STUDY_BYTES);
 w.click('study-export');w.change('study-model','energy-v1');await w.file(asFile(saved[0]!));expect(studyDigest(w.study())).toBe(studyDigest(doc));
});
test('ES-88 import: the same digest back; a bad file keeps the study on screen; a tool-drafted file keeps its label',async()=>{
 const w=ws(),before=studyDigest(w.study()),text=JSON.stringify(w.study());
 w.change('study-model','energy-v1');await w.file(asFile(text));expect(studyDigest(w.study())).toBe(before);
 await w.file(asFile(text.replace('"unit":"kg"','"unit":"lb"')));expect(studyDigest(w.study())).toBe(before);expect(w.html()).toContain('UNIT_UNKNOWN:massKg');expect(w.html()).toContain('/parameters/massKg/unit');
 await w.file({size:64*1024+1,text:async()=>{throw new Error('must not be read');}} as unknown as File);expect(w.html()).toContain('FILE_TOO_LARGE');
 await w.file(asFile(text.replace('"draftedBy":"person"','"draftedBy":"tool"')));expect(w.study().draftedBy).toBe('tool');expect(w.html()).not.toContain('study-import-problems');
 w.change('study-p-massKg','50');w.click('study-export');expect(w.study().draftedBy).toBe('tool');
});
test('a file that cannot be read is a problem code, not a rejection',async()=>{
 const w=ws(),before=studyDigest(w.study());
 await w.file({size:10,text:()=>Promise.reject(new Error('NotReadableError'))} as unknown as File);
 expect(studyDigest(w.study())).toBe(before);expect(w.html()).toContain('FILE_UNREADABLE');
});
test('a note longer than 500 characters typed on the page is refused and the old note stays',()=>{
 const w=ws();w.change('study-note-massKg','x'.repeat(500));expect(w.fieldError('massKg')).toBeNull();
 w.change('study-note-massKg','y'.repeat(501));
 expect(w.fieldError('massKg')).toBe('SOURCE_INVALID:massKg');expect(w.study().parameters.massKg!.source.note).toBe('x'.repeat(500));
});
test('a draft that opens but cannot be drawn is not swallowed with the storage errors',async()=>{
 vi.useFakeTimers();   // the autosave after the open must not draw again
 try {
  const saved=new AssemblyWorkspace(()=>{},{} as never).studyInput().archive;
  const a=new AssemblyWorkspace(()=>{throw new Error('DRAW_FAILED');},{} as never);
  Object.assign(a,{repository:{loadActive:async()=>saved}});
  await expect(a.restoreDraft()).rejects.toThrow('DRAW_FAILED');
 } finally {vi.useRealTimers();}
});
test('no stored draft, or no storage, still starts fresh',async()=>{
 const a=new AssemblyWorkspace(()=>{},{} as never);Object.assign(a,{repository:{loadActive:async()=>{throw new Error('NO_STORAGE');}}});
 await expect(a.restoreDraft()).resolves.toBeUndefined();
});
test('a slider writes 12 significant digits and never leaves its range',()=>{
 const w=ws();w.change('study-slide-massKg','55.25000000000001');expect(w.study().parameters.massKg!.value).toBe(55.25);
 const p=w.study().parameters.massKg!;p.range={min:35,max:59.99999999999999};
 w.change('study-slide-massKg','59.99999999999999');expect(w.fieldError('massKg')).toBeNull();expect(w.study().parameters.massKg!.value).toBe(59.99999999999999);
 w.change('study-p-massKg','50.00000000000001');expect(w.study().parameters.massKg!.value).toBe(50.00000000000001);   // a typed value is kept as typed
});
