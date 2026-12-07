// A1 (P12): the IK continuity check along a straight move at a station. The solver is the real one, except that it refuses the poses strictly inside one move's line: the two
// ends stay solved and close (≤ 1 rad apart), so only the continuity check can see that the move was never followed.
import {afterEach,expect,test,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';

const refuse=vi.hoisted(()=>({inside:null as null|((p:readonly number[])=>boolean)}));
vi.mock('../../packages/lab-runtime/src/v2/models/arm-kinematics',async real=>{
 const m=await real<typeof import('../../packages/lab-runtime/src/v2/models/arm-kinematics')>();
 return {...m,solvePose:(...a:Parameters<typeof m.solvePose>)=>refuse.inside?.(a[1].position)?{ok:false,reason:'UNREACHABLE'}:m.solvePose(...a)};
});
const {readArmCellFixture}=await import('../../packages/lab-runtime/src/v2/armtask/fixture');
const {readArmAnalysisModel}=await import('../../packages/lab-runtime/src/v2/armcell/layout');
const {analyseCell}=await import('../../packages/lab-runtime/src/v2/armcell/feasibility');

const root=resolve('robotics/simulation-mujoco'),dir=join(root,'fixtures/coffee-bar-cell-v1');
const ctx={model:readArmAnalysisModel(root),handoff:readArmCellFixture(root).handoff};
const fx=JSON.parse(readFileSync(join(dir,'layout.json'),'utf8')),policy=JSON.parse(readFileSync(join(dir,'arm-feasibility-policy-v1.json'),'utf8'));
afterEach(()=>{refuse.inside=null;});
const target=(a:ReturnType<typeof analyseCell>,id:string)=>a.targets.find(t=>t.targetId===id)!;

test('an IK that fails inside a station move whose two ends are solved and close is reported as continuity not verified, on that move',()=>{
 const before=analyseCell(fx,policy,ctx),from=target(before,'1/nozzle-stand'),to=target(before,'1/nozzle-stand/lift');
 const gap=Math.max(...from.q!.map((v,i)=>Math.abs(v-to.q![i]!)));expect(gap).toBeLessThanOrEqual(1);
 const pick=fx.stations.find((s:{id:string})=>s.id==='nozzle-stand').tcp.position as number[],liftM=fx.stations.find((s:{id:string})=>s.id==='nozzle-stand').liftM as number;
 // the lift line runs straight up from the station: refuse every pose strictly between its ends
 refuse.inside=p=>Math.hypot(p[0]!-pick[0]!,p[1]!-pick[1]!)<1e-6&&p[2]!>pick[2]!+1e-6&&p[2]!<pick[2]!+liftM-1e-6;
 const a=analyseCell(fx,policy,ctx),s=a.stations.find(x=>x.stationId==='nozzle-stand')!;
 expect(target(a,'1/nozzle-stand').q).toEqual(from.q);expect(target(a,'1/nozzle-stand/lift').q).toEqual(to.q);
 expect(s.reasons.find(r=>r.code==='CONTINUITY_UNVERIFIED')).toMatchObject({segment:['1/nozzle-stand','1/nozzle-stand/lift'],targetId:'1/nozzle-stand/lift',fraction:1/16});
 expect(s.verdict).not.toBe('reachable');
});
test('without a refused pose the fixture has no continuity reason, and the large joint move between stations is not judged',()=>{
 const a=analyseCell(fx,policy,ctx);
 expect(a.stations.flatMap(s=>s.reasons.map(r=>r.code)).filter(c=>c==='CONTINUITY_UNVERIFIED'||c==='IK_BRANCH_JUMP')).toEqual([]);
 expect(Math.max(...a.targets.map(t=>t.maxJointDeltaRad??0))).toBeGreaterThan(1.3);
});
