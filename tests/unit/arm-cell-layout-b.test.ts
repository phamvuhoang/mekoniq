// A1 layout B: a conservative revision of coffee-bar-cell-v1 that moves only the release pose along the tool axis, towards the arm, so link 6 clears the tray by the
// policy clearance on approach, release and retreat. coffee-bar-cell-v1 and arm-cell-v1 stay as they are (A2 and W0 read them); the policy and its 20 mm are not changed.
import {expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {readArmCellFixture} from '../../packages/lab-runtime/src/v2/armtask/fixture';
import {admitArmCellLayout,readArmAnalysisModel,type ArmCellLayoutV1,type ArmFeasibilityPolicyV1} from '../../packages/lab-runtime/src/v2/armcell/layout';
import {analyseCell} from '../../packages/lab-runtime/src/v2/armcell/feasibility';
import {qrotate,type Quat} from '../../packages/lab-runtime/src/v2/frames';

const root=resolve('robotics/simulation-mujoco'),v1Dir=join(root,'fixtures/coffee-bar-cell-v1'),bDir=resolve('robotics/arm-analysis/layouts/coffee-bar-cell-b-v1');
const cell=readArmCellFixture(root),ctx={model:readArmAnalysisModel(root),handoff:cell.handoff};
const read=(p:string)=>JSON.parse(readFileSync(p,'utf8'));
const v1:ArmCellLayoutV1=read(join(v1Dir,'layout.json')),b:ArmCellLayoutV1=read(join(bDir,'layout.json')),policy:ArmFeasibilityPolicyV1=read(join(v1Dir,'arm-feasibility-policy-v1.json'));
const HANDOFF_PHASES=[['3/handoff/approach','3/handoff'],['3/handoff','3/handoff/retreat']];

test('the generator reproduces the committed layout B bytes',()=>{
 const r=spawnSync('pnpm',['exec','tsx','scripts/generate-arm-cell-layout.mts','--check'],{encoding:'utf8'});expect(r.status,r.stderr+r.stdout).toBe(0);
 expect(read(join(bDir,'manifest.json')).files.map((f:{path:string})=>f.path)).toEqual(['README.md','layout.json']);});

test('layout B is admitted and differs from coffee-bar-cell-v1 only in its id and the release position',()=>{
 expect(admitArmCellLayout(b,ctx).ok).toBe(true);
 const strip=(l:ArmCellLayoutV1)=>{const d:Partial<ArmCellLayoutV1>=structuredClone(l);delete d.digest;delete d.id;d.stations![1]!.tcp.position=[];return d;};
 expect(strip(b)).toEqual(strip(v1));expect(b.id).not.toBe(v1.id);expect(b.accepted).toBe(false);
 // the move is along the horizontal tool axis only: same height, same orientation, and the cup stays inside the place tolerance of the interface
 const s0=v1.stations[1]!.tcp,s1=b.stations[1]!.tcp,axis=qrotate(s0.quaternionXyzw as Quat,[0,0,1]),d=s1.position.map((v,i)=>v-s0.position[i]!);
 expect(d[2]).toBe(0);expect(Math.abs(d[0]!*axis[1]!-d[1]!*axis[0]!)).toBeLessThan(1e-12);expect(d[0]!*axis[0]!+d[1]!*axis[1]!).toBeLessThan(0);
 expect(Math.hypot(s1.position[0]!,s1.position[1]!)).toBeLessThanOrEqual(cell.handoff.giver.placeToleranceM);});

test('coffee-bar-cell-v1 still reports its 13.7 mm handoff clearance as needs_measurement',()=>{
 const h=analyseCell(v1,policy,ctx).stations.find(s=>s.stationId==='handoff')!;
 expect(h.verdict).toBe('needs_measurement');expect(h.reasons[0]).toMatchObject({code:'CLEARANCE_LOW',pair:'link-6:tray',limit:0.02});expect(h.reasons[0]!.value).toBeCloseTo(0.013702875906,9);});

test('layout B clears the policy clearance on approach, release and retreat, every station reachable, at a cycle no longer than v1',()=>{
 expect(policy.marginal.clearanceM.value).toBe(0.02);
 const a=analyseCell(b,policy,ctx),base=analyseCell(v1,policy,ctx);
 expect(Object.fromEntries(a.stations.map(s=>[s.stationId,s.verdict]))).toEqual({'nozzle-stand':'reachable',handoff:'reachable'});
 for(const s of a.stations)expect(s.corners).toEqual({tested:8,reached:8});
 for(const [from,to] of HANDOFF_PHASES){const s=a.segments.find(x=>x.from===from&&x.to===to)!;expect(s.sweep).toBe('clear');expect(s.minClearanceM!).toBeGreaterThanOrEqual(policy.marginal.clearanceM.value);}
 expect(Math.min(...a.segments.map(s=>s.minClearanceM!))).toBeGreaterThanOrEqual(policy.marginal.clearanceM.value);
 expect(a.cycle.complete).toBe(true);expect(a.cycle.ticks).toBeLessThanOrEqual(base.cycle.ticks);});
