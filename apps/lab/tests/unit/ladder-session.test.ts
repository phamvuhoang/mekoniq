// S-LADDER pre-merge: what the session has really shown or run. A venue draft restored from localStorage is not drawn until the Venue page draws it; the drive ladder
// names the control profile the bench ran (its draft), not the profile the draft was made from.
import {readFileSync} from 'node:fs';
import {expect,test,vi} from 'vitest';
vi.hoisted(()=>{const s=new Map<string,string>([['mekoniq-locale','vi']]);(globalThis as Record<string,unknown>).localStorage={getItem:(k:string)=>s.get(k)??null,setItem:(k:string,v:string)=>s.set(k,v)};(globalThis as Record<string,unknown>).document={documentElement:{lang:'vi'}};});
const venue=JSON.parse(readFileSync(new URL('../../public/samples/venue-report/venue.json',import.meta.url),'utf8')) as {digest:string};
localStorage.setItem('mekoniq.venue.v1',JSON.stringify({draft:venue,history:[]}));
const {VenueWorkspace}=await import('../../src/ui/venue-page');
const {ControlPanel}=await import('../../src/ui/control-panel');
const {evidenceLadder}=await import('../../src/reports/ladder');
const {serveProject}=await import('../../src/design/assembly');

test('a restored venue draft is not drawn until the Venue page draws it; after that rung 2 is tested for that digest only',()=>{
 const w=new VenueWorkspace(()=>{},{} as never,()=>serveProject(),()=>{},()=>null);
 expect(w.ladderInputs().drawnDigest).toBeNull();
 expect(evidenceLadder('venue',w.ladderInputs()).rungs[1]).toMatchObject({status:'not_run',reason:'NOT_DRAWN_HERE'});
 expect(w.html()).toContain('id="venue-svg"');
 expect(w.ladderInputs().drawnDigest).toBe(venue.digest);
});
test('the drive ladder names the control profile the bench ran, not its base',()=>{
 const p=new ControlPanel({} as never),base={id:'xarm6-control-v1',revision:1,digest:'a'.repeat(64)},ran={id:'xarm6-control-v1',revision:2,digest:'b'.repeat(64)};
 (p as unknown as {history:unknown[]}).history=[{runId:'bench-1',driveDigest:'1'.repeat(64),base,request:{bench:{controlProfile:ran}},scenarioId:'MJ-BENCH-ARM',tuning:{status:'completed'}}];
 expect(p.lastBench()).toMatchObject({controlProfile:{id:ran.id,revision:2,digest:ran.digest}});
});
