// R6-09 cross-runtime check of the IFC importer (G-IMP1, beside pytest IMP01-IMP03): the model the Python tool writes is admitted by the runtime with the SAME
// digest the TypeScript sealVenue computes, keeps the IFC GlobalIds, and the clearance check names the IFC door. Skipped, with the reason, without .venv-spatial.
import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {afterAll,expect,test} from 'vitest';
import {projectNavigationModel,robotHeightBandM} from '../../packages/lab-runtime/src/engineering/navigation-model';
import {projectPhysicalModel} from '../../packages/lab-runtime/src/engineering/physical-model';
import {defaultNavigationPolicy,NAVIGATION_SCHEMA_HASH} from '../../packages/lab-runtime/src/v2/navigation2d/contracts';
import {assessClearance} from '../../packages/lab-runtime/src/venue/clearance';
import {admitVenue,reviseVenue,sealVenue,type VenueSpatialModelV1} from '../../packages/lab-runtime/src/venue/contracts';
import {navigationFixture} from '../support/navigation2d';
import {station} from '../support/venue';

const py=resolve('.venv-spatial/bin/python'),tool=resolve('robotics/venue-import'),available=existsSync(py);
const dirs:string[]=[];afterAll(()=>Promise.all(dirs.map(d=>rm(d,{recursive:true,force:true}))));
async function importIfc(...gen:string[]):Promise<VenueSpatialModelV1>{
 const d=await mkdtemp(join(tmpdir(),'venue-ifc-'));dirs.push(d);
 const env={...process.env,PYTHONDONTWRITEBYTECODE:'1'};
 execFileSync(py,['-I','-B',join(tool,'fixtures/gen_tiny_ifc.py'),join(d,'v.ifc'),...gen],{env});
 execFileSync(py,['-B','-E','-s','-m','venue_import',join(d,'v.ifc'),'--out',join(d,'v.json'),'--id','tiny','--name','Tiny'],{cwd:tool,env});
 return JSON.parse(readFileSync(join(d,'v.json'),'utf8')) as VenueSpatialModelV1;
}

test.skipIf(!available)('IMP01 the imported model is admitted with the digest TypeScript computes, and the clearance check names the IFC door',async()=>{
 const v=await importIfc('--door-width','0.78');
 const {digest,...rest}=v;expect(sealVenue(rest as never).digest).toBe(digest);
 expect(admitVenue(v).issues.filter(i=>i.severity==='blocking')).toEqual([]);
 const L=v.levels[0]!,door=L.openings[0]!,[kitchen,dining]=['Kitchen','Dining'].map(n=>L.spaces.find(s=>s.name===n)!);
 expect(door.sourceRef).toMatchObject({sourceId:'ifc-1',elementClass:'IfcDoor'});
 // the importer gives no stations: the engineer adds them in a new revision based on the imported one
 const r2=reviseVenue([v],{...rest,basedOn:{id:v.id,revision:v.revision,digest:v.digest},levels:[{...L,stations:[station('pass','kitchen',[0.8,2.2],[1.6,2.2],0),station('t-01','table',[5.4,2.2],[4.8,2.2],0)]}]} as never);
 expect([r2.revision,admitVenue(r2).ok]).toEqual([2,true]);
 expect(kitchen&&dining).toBeTruthy();
 const policy=defaultNavigationPolicy(),{input}=navigationFixture('serve'),ph=projectPhysicalModel(input,'amr-1',NAVIGATION_SCHEMA_HASH);
 const p=assessClearance(r2,projectNavigationModel(ph,policy),policy,robotHeightBandM(ph)).pairs[0]!;
 expect(p.portal).toMatchObject({openingId:door.id,clearWidthM:0.78,basis:'nominal'});
 // the IFC opening is exactly the door width, so no jamb narrows it: the two pieces of the host wall either side are the limiting elements, the door is the portal
 const host=L.walls.find(w=>w.id===door.hostWallId)!;
 expect(p.limitingElements.map(e=>[e.sourceRef?.elementId,e.sourceRef?.elementClass])).toEqual([[host.sourceRef.elementId,'IfcWall'],[host.sourceRef.elementId,'IfcWall']]);
 expect(p.bottleneckWidthM!).toBeCloseTo(0.78,1);
 expect(p.outcome).toBe('aligned_only');
},120_000);
