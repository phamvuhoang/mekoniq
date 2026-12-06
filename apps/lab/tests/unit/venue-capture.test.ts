// S-SCAN Task 17 (plan 04, P20, SC-34): capture marking in the browser and the unknown layer.
import {readFileSync} from 'node:fs';
import {expect,test,vi} from 'vitest';
vi.hoisted(()=>{(globalThis as Record<string,unknown>).localStorage={getItem:()=>'vi',setItem:()=>{}};(globalThis as Record<string,unknown>).document={documentElement:{lang:'vi'}};});
import {addCoverageRect,addScanDoor,checkMarksDoc,classifyCaptureFile,marksReady,marksStale,stampMarks,venueSealed,pxToScan,scanBorn,scanToPx,sealMarks,unknownPath,type MarkSession,type SliceDoc} from '../../src/venue/capture';
import {sealVenue,type P,type Venue} from '../../src/venue/model';
import {canonicalJson,sha256Hex} from '../../src/twin/hash';
import {captureReportHtml,isCaptureReport} from '../../src/venue/capture-view';
import {readinessReportHtml} from '../../src/venue/report-view';
import {setLocale} from '../../src/i18n';

const dir=new URL('../../public/samples/venue-capture/',import.meta.url),load=(n:string)=>JSON.parse(readFileSync(new URL(n,dir),'utf8'));
test('the browser seals marks to the same digest as the source CLI',async()=>{
 const marks=load('marks.json'),session:MarkSession={slice:load('slice-preview.json'),survey:load('survey.json'),pairs:Object.fromEntries(marks.pairs.map((p:{distanceId:string;a:P;b:P})=>[p.distanceId,{a:p.a,b:p.b}])),anchors:marks.anchors};
 expect(marksReady(session,load('design.json'))).toEqual([]);
 expect(await sealMarks(session,load('design.json'),marks.id)).toEqual(marks);
});
test('pixels and scan coordinates round-trip, with the image origin at its lower-left corner',()=>{
 const s={...load('slice-preview.json'),grid:{unitsPerPx:0.01,unit:'scan',origin:[-2,3]},image:{path:'p',sha256:'',widthPx:400,heightPx:300}} as SliceDoc;
 expect(pxToScan(s,[0,300])).toEqual([-2,3]);expect(pxToScan(s,[400,0])).toEqual([2,6]);expect(scanToPx(s,pxToScan(s,[123,45]))).toEqual([123,45]);
});
test('what is still missing is listed by name',()=>{
 const s:MarkSession={slice:load('slice-preview.json'),survey:load('survey.json'),pairs:{d01:{a:[0,0],b:[1,0]},d02:{a:[0,0],b:null}},anchors:[{id:'a1',scan:[0,0],venue:null}]};
 expect(marksReady(s,null)).toEqual(['MARKS_PAIR_MISSING:d02','MARKS_PAIR_MISSING:c01','MARKS_PAIR_MISSING:c02','MARKS_PAIR_MISSING:c03','MARKS_PAIR_MISSING:c04','MARKS_ANCHORS_TOO_FEW','MARKS_ANCHOR_INCOMPLETE:a1','MARKS_DESIGN_REQUIRED']);
 expect(marksReady({...s,survey:null},null)[0]).toBe('MARKS_SURVEY_REQUIRED');
 expect(marksReady(s,load('observed.json'))).toContain('MARKS_DESIGN_REQUIRED');
});
test('files are told apart by documentType',()=>{
 expect(['slice-preview.json','survey.json','marks.json','report.json','observed.json','readiness.json'].map(n=>classifyCaptureFile(load(n)))).toEqual(['slice','survey','marks','capture_report','venue','readiness_report']);
 expect(classifyCaptureFile({documentType:'venue-capture-manifest'})).toBeNull();expect(classifyCaptureFile('x')).toBeNull();
});
test('the unknown layer is the outline minus the observed regions, holes filled again',()=>{
 const v=load('observed.json') as Venue,d=unknownPath(v.levels[0]!.outline as P[],v.coverage!,p=>[p[0]*50,(7-p[1])*50]);
 expect(d.match(/M/g)).toHaveLength(1+v.coverage!.regions.length+v.coverage!.regions.reduce((n,r)=>n+r.holes.length,0));expect(d.match(/Z/g)).toHaveLength(d.match(/M/g)!.length);
});
test('SC-34 a door drawn on a scan takes its width from the trace and its basis from the scan',()=>{
 const v=load('observed.json') as Venue,w=addScanDoor(v,[1,1],[1,1.8]),o=w.levels[0]!.openings.at(-1)!;
 expect(o.clearWidthM).toEqual({value:0.8,basis:v.capture!.basis});expect(scanBorn(v)).toBe(true);expect(scanBorn(load('design.json'))).toBe(false);
 expect(()=>addCoverageRect(v,[0,0],[1,1])).toThrow('COVERAGE_NOT_OPERATOR');
});

// S-SCAN Task 19 (WEB36): the capture report and the new clearance reason
test.each(['vi','ja','en'] as const)('the capture report in %s shows three survey states, the generated label and no number of its own',lang=>{
 setLocale(lang);const r=load('report.json'),html=captureReportHtml(r);
 expect(html).toContain({vi:'Dữ liệu sinh, không phải hiện trường',ja:'生成データ（現場ではありません）',en:'Generated data, not a site'}[lang]);
 expect(html).toContain({vi:'Đã có số đo',ja:'実測あり',en:'Measured'}[lang]);
 expect((html.match(/<tr data-role="check"/g)??[])).toHaveLength(r.check.lines.length);
 expect(html).toContain(String(r.check.errorBandM));expect(html).not.toMatch(/<script|https?:\/\//);
 expect(isCaptureReport(r)).toBe(true);expect(isCaptureReport(load('readiness.json'))).toBe(false);
});
test('the new clearance reason has a label in three languages',()=>{for(const [l,t] of [['vi','Lộ trình đi qua vùng chưa quan sát'],['ja','未観測の領域を通る経路'],['en','Route crosses unobserved floor']] as const){setLocale(l);expect(readinessReportHtml(load('readiness.json'))).toContain(t);}});

// fix-0cf75f79: marks keep their sources. A marks file is checked by its own digest and by what it names (the source checkMarks rule); points made under one survey
// set or design are never sealed under another.
const reseal=<T extends {digest:string}>(v:T):T=>{const {digest:_,...b}=v;void _;return {...v,digest:sha256Hex(new TextEncoder().encode(canonicalJson(b)))} as T;};
const rev2=()=>{const s=structuredClone(load('survey.json'));s.revision=2;s.distances[0].valueM+=1;return reseal(s);};
const sessionFrom=(m:{pairs:{distanceId:string;a:P;b:P}[];anchors:{id:string;scan:P;venue:P}[]}):MarkSession=>({slice:load('slice-preview.json'),survey:load('survey.json'),pairs:Object.fromEntries(m.pairs.map(p=>[p.distanceId,{a:p.a,b:p.b}])),anchors:structuredClone(m.anchors)});
test('a marks file is checked by its own digest and by the manifest, survey set, slice and design it names',()=>{
 const marks=load('marks.json'),ctx={slice:load('slice-preview.json'),survey:load('survey.json'),design:load('design.json')};
 expect(checkMarksDoc(marks,ctx)).toEqual([]);
 expect(checkMarksDoc(marks,{...ctx,survey:rev2()})).toEqual(['MARKS_STALE:survey']);
 expect(checkMarksDoc(marks,{...ctx,survey:null})).toEqual(['MARKS_STALE:survey']);
 expect(checkMarksDoc(marks,{...ctx,slice:load('slice-final.json')})).toEqual(expect.arrayContaining(['MARKS_STALE:slice']));
 expect(checkMarksDoc(marks,{...ctx,design:load('observed.json')})).toEqual(['MARKS_STALE:basedOn','MARKS_BASE_NOT_DESIGN']);
 const moved=structuredClone(marks);moved.pairs[0].a[0]+=1;expect(checkMarksDoc(moved,ctx)).toEqual(['MARKS_DIGEST_MISMATCH']);
 const other=reseal({...structuredClone(marks),manifest:{...marks.manifest,digest:'0'.repeat(64)}});expect(checkMarksDoc(other,ctx)).toEqual(['MARKS_STALE:manifest']);
 const unknown=reseal({...structuredClone(marks),pairs:[...marks.pairs.slice(1),{distanceId:'zz',a:[0,0],b:[1,1]}]});expect(checkMarksDoc(unknown,ctx)).toEqual(['MARKS_PAIR_UNKNOWN:zz','MARKS_PAIR_MISSING:d01']);
 expect(checkMarksDoc({documentType:'venue-capture-marks'},ctx)).toEqual(['MARKS_INVALID']);
});
test('points made under survey rev 1 are not sealed under rev 2, nor under another design; the same inputs seal again',async()=>{
 const marks=load('marks.json'),design=load('design.json') as Venue,s=sessionFrom({pairs:[],anchors:[]});
 stampMarks(s,design);s.pairs=sessionFrom(marks).pairs;s.anchors=structuredClone(marks.anchors);
 expect(marksReady(s,design)).toEqual([]);
 s.survey=rev2();expect(marksReady(s,design)).toEqual(['MARKS_STALE:survey']);await expect(sealMarks(s,design,marks.id)).rejects.toThrow('MARKS_STALE:survey');
 s.survey=load('survey.json');expect(await sealMarks(s,design,marks.id)).toEqual(marks);
 const other=sealVenue({...structuredClone(design),name:`${design.name} (edited)`});expect(marksReady(s,other)).toEqual(['MARKS_STALE:basedOn']);
 const empty=sessionFrom({pairs:[],anchors:[]});stampMarks(empty,design);empty.survey=rev2();expect(marksReady(empty,design)).not.toContain('MARKS_STALE:survey');   // nothing marked yet: nothing stale
 stampMarks(empty,design);expect(empty.madeOn?.survey?.revision).toBe(2);
});

// fix-fcfa7fc3: stale points are locked, and a design is taken only when its content matches its digest (sealVenue).
test('stale points are named by marksStale; nothing marked is never stale',()=>{
 const marks=load('marks.json'),design=load('design.json') as Venue,s=sessionFrom({pairs:[],anchors:[]});
 stampMarks(s,design);s.pairs=sessionFrom(marks).pairs;expect(marksStale(s,design)).toEqual([]);
 s.survey=rev2();expect(marksStale(s,design)).toEqual(['MARKS_STALE:survey']);
 expect(marksStale(s,sealVenue({...structuredClone(design),name:'x'}))).toEqual(['MARKS_STALE:survey','MARKS_STALE:basedOn']);
 expect(marksStale(sessionFrom({pairs:[],anchors:[]}),design)).toEqual([]);
});
test('a design is sealed only when its recomputed digest matches',()=>{
 for(const n of ['design.json','observed.json'])expect(venueSealed(load(n))).toBe(true);
 const d=load('design.json');d.name+=' (edited)';expect(venueSealed(d)).toBe(false);expect(venueSealed(sealVenue(d))).toBe(true);
 expect(venueSealed({...load('design.json'),digest:undefined})).toBe(false);
});
