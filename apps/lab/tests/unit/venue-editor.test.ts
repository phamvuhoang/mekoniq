// R6 Venue page logic: the browser's seal reproduces the runtime's venue digest (the shipped sample was sealed by the source); drawing, revisions, the image-trace
// scale check and attaching a venue to the Serve project; the report view in three languages with the one fixed sentence about safety.
import {expect,test,vi} from 'vitest';
vi.hoisted(()=>{const s=new Map<string,string>([['mekoniq-locale','en']]);(globalThis as Record<string,unknown>).localStorage={getItem:(k:string)=>s.get(k)??null,setItem:(k:string,v:string)=>s.set(k,v)};(globalThis as Record<string,unknown>).document={documentElement:{}};});
import {readFileSync} from 'node:fs';
import {addDoor,addStation,addWall,attachVenue,blankVenue,checkScale,nextRevision,removeElement,sealVenue,setOpening,traceScale,tracedVenue,type Venue} from '../../src/venue/model';
import {isReadinessReport,readinessReportDocument,readinessReportHtml} from '../../src/venue/report-view';
import {setLocale} from '../../src/i18n';
import {serveProject} from '../../src/design/assembly';

const sample=(f:string)=>JSON.parse(readFileSync(new URL(`../../public/samples/venue-report/${f}`,import.meta.url),'utf8')) as unknown;
const venue=sample('venue.json') as Venue,report=sample('report.json');

test('the browser seal gives the digest the runtime sealed the sample venue with; any edit changes it',()=>{
 expect(sealVenue(venue).digest).toBe(venue.digest);
 expect(setOpening(venue,'D1',{clear:0.85}).digest).not.toBe(venue.digest);
});
test('drawing by hand: ids, rectangles in metres, doors keep their basis, removal; a saved revision is based on the previous one',()=>{
 let v=blankVenue('v1','Cafe',8,6);
 v=addWall(v,[3,0],[3.2,2.5]);v=addWall(v,[3.2,3.5],[3,6]);v=addDoor(v,[3.1,2.5],[3.1,3.5],0.9,'nominal');v=addStation(v,'table',[6,3],[5.2,3],Math.PI);
 const L=v.levels[0]!;
 expect(L.walls.map(w=>w.id)).toEqual(['W1','W2']);
 expect(L.walls[1]!.polygon).toEqual([[3,3.5],[3.2,3.5],[3.2,6],[3,6]]);
 expect(L.openings[0]).toMatchObject({id:'D1',clearWidthM:{value:0.9,basis:'nominal'},defaultState:'open'});
 expect(L.stations[0]).toMatchObject({id:'t-1',kind:'table',handoff:{position:[5.2,3],yawRad:3.1416}});
 expect(removeElement(v,'W1').levels[0]!.walls.map(w=>w.id)).toEqual(['W2']);
 const r1=nextRevision([],v),r2=nextRevision([r1],setOpening(r1,'D1',{state:'closed'}),'as_observed');
 expect([r1.revision,r1.basedOn,r2.revision,r2.kind,r2.basedOn]).toEqual([1,null,2,'as_observed',{id:'v1',revision:1,digest:r1.digest}]);
 expect(sealVenue(r2).digest).toBe(r2.digest);
});
test('image trace: a scale from two points, a check dimension within max(2%, 0.05 m), the frame from pixels (y down) to metres (y up)',()=>{
 const s=traceScale([100,100],[600,100],5);
 expect(s.mPerPx).toBe(0.01);
 expect(checkScale(s,[100,100],[100,500],4.04)).toMatchObject({ok:true,code:null});
 expect(checkScale(s,[100,100],[100,500],4.2)).toMatchObject({ok:false,code:'TRACE_SCALE_MISMATCH',measuredM:4,errorM:0.2,toleranceM:0.084});
 expect(()=>traceScale([0,0],[5,0],1)).toThrow('TRACE_SCALE_INVALID');
 expect(()=>traceScale([0,0],[50,0],0)).toThrow('TRACE_SCALE_INVALID');
 const {venue:t,toVenue}=tracedVenue('tr','Traced',s,[[100,100],[900,100],[900,700],[100,700]],{sha256:'a'.repeat(64),bytes:1234,widthPx:1000,heightPx:800,mime:'image/png'});
 expect(toVenue([100,700])).toEqual([0,0]);expect(toVenue([900,100])).toEqual([8,6]);
 expect(t.sources).toEqual([{id:'trace-1',kind:'image_trace',fileSha256:'a'.repeat(64),bytes:1234,schema:'image/png 1000x800px',sourceUnit:'px',importer:null}]);
 expect(t.frame.fromSource).toEqual([0.01,0,0,-1,0,-0.01,0,7,0,0,0.01,0,0,0,0,1]);
 expect(t.levels[0]!.outline).toEqual([[0,0],[8,0],[8,6],[0,6]]);
});
test('attaching a venue to the Serve project places the chassis on the first parking handoff and carries the admitted world',()=>{
 const world={id:'w',revision:1};
 const p=attachVenue(serveProject(),venue,world) as ReturnType<typeof serveProject>&{venue:Venue};
 const bay=venue.levels[0]!.stations.filter(s=>s.kind==='parking').sort((a,b)=>a.id<b.id?-1:1)[0]!;
 const chassis=p.assembly.instances.find(i=>i.id.endsWith('chassis'))!;
 expect(chassis.pose.xyzM.slice(0,2)).toEqual(bay.handoff!.position);
 expect(p.venue.digest).toBe(venue.digest);expect((p.runtimeProject as unknown as {world:unknown}).world).toBe(world);
});
test('report view: Q1-Q4 in each language from the runtime codes; only the fixed limitation speaks of safety; the export has no script',()=>{
 expect(isReadinessReport(report)).toBe(true);
 if(!isReadinessReport(report))return;
 for(const [lang,q1,safety] of [['en','Which tables are reachable from the kitchen?','safety with people'],['vi','Bàn nào tới được từ bếp?','an toàn với người'],['ja','厨房からどのテーブルに届くか','人に対する安全']] as const){
  setLocale(lang);const h=readinessReportHtml(report);
  expect(h).toContain(q1);
  for(const s of ['vr-q1','vr-q2','vr-q3','vr-q4','vr-assumptions','vr-limitations'])expect(h).toContain(`data-testid="${s}"`);
  expect(h.split(safety).length-1).toBe(1);
  expect(h).toContain('COMMAND_EXPIRED');
 }
 setLocale('en');
 const doc=readinessReportDocument(report);
 expect(doc.startsWith('<!DOCTYPE html>')).toBe(true);expect(doc).not.toMatch(/<script|https?:\/\//);
 expect(doc).not.toMatch(/\bsafe\b|guarantee/i);
});
