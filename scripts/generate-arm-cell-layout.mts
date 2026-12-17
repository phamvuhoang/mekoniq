// Deterministic generator for robotics/simulation-mujoco/fixtures/coffee-bar-cell-v1 (A1 spec §4.2, plan Task 5): the arm cell layout of the feasibility report, every number read from
// arm-cell-v1 (the cell MJ-ARM-PP01 runs), xarm6-g2-v1, the oracle profile or a runtime function; none typed in except the nozzle stand tolerance and the policy, both labelled assumed.
// Run: pnpm exec tsx scripts/generate-arm-cell-layout.mts [--check]   (--check: generate in memory, compare with the committed directory, exit 1 naming each differing file)
// It also writes layout B (robotics/arm-analysis/layouts/coffee-bar-cell-b-v1): coffee-bar-cell-v1 with the release pose moved along the tool axis towards the arm. Layout B lies outside
// the portable tool roots, so the runtime pin does not change; the route and `lab-arm.mjs feasibility --layout` take it as any layout.
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadOracleProfile} from '../packages/lab-runtime/src/v2/algorithm/checker';
import {sealArmCellLayout,sealFeasibilityPolicy} from '../packages/lab-runtime/src/v2/armcell/layout';
import {readArmCellFixture} from '../packages/lab-runtime/src/v2/armtask/fixture';
import {armTaskProgramSet,baseBox} from '../packages/lab-runtime/src/v2/armtask/plant';
import {composePose,qconj,qmul,qrotate,quaternionFromYaw,type Pose,type Quat,type Vec3} from '../packages/lab-runtime/src/v2/frames';
import {forwardKinematics,XARM6_SI} from '../packages/lab-runtime/src/v2/models/arm-kinematics';
import {toStation} from '../packages/lab-runtime/src/v2/simulation3d/handoff-interface';
import {cellSupports} from '../packages/lab-runtime/src/v2/simulation3d/mujoco-arm-ports';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..'),WORKER=join(ROOT,'robotics/simulation-mujoco'),ID='coffee-bar-cell-v1';
/** Assumed: how far (m, per map axis) the cup under the nozzle may sit from its nominal place. Nothing in arm-cell-v1 states it. */
const NOZZLE_TOLERANCE_M=0.005;
const sha=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
const text=(v:unknown)=>Buffer.from(JSON.stringify(v,null,2)+'\n');
const yawOf=(q:readonly number[])=>2*Math.atan2(q[2]!,q[3]!);
const T=(value:number,reason:string)=>({value,basis:'assumed' as const,reason});

export function generateArmCellLayout(root:string):Map<string,Uint8Array>{
 const cell=readArmCellFixture(root),profile=cell.project.armCollisionProfile!,base:Pose={position:profile.baseInMap.position as Vec3,quaternionXyzw:profile.baseInMap.quaternionXyzw as Quat};
 if(Math.abs(base.quaternionXyzw[0])>1e-12||Math.abs(base.quaternionXyzw[1])>1e-12)throw Error('ARM_BASE_NOT_UPRIGHT');
 const inMap=(p:{position:readonly number[];quaternionXyzw:readonly number[]})=>{const m=composePose(base,{position:p.position as Vec3,quaternionXyzw:p.quaternionXyzw as Quat});return {position:[...m.position],quaternionXyzw:[...m.quaternionXyzw]};};
 const pointInMap=(p:readonly number[])=>inMap({position:p,quaternionXyzw:[0,0,0,1]}).position;
 const {grasp,cup}=cell.layout,mount=cell.standin.mount,mountMap={originM:pointInMap(mount.originM),yawRad:mount.yawRad+yawOf(base.quaternionXyzw)};
 const oracle=loadOracleProfile().profile.mujocoArm!,contact=armTaskProgramSet(cell,oracle).contact!,motion=cell.programs.motion;
 const box=(b:{id:string;min:readonly number[];max:readonly number[]})=>({id:b.id,min:pointInMap(b.min),max:pointInMap(b.max),basis:'assumed' as const});
 const high=forwardKinematics(XARM6_SI,cell.programs.waypoints.high!).tcp;
 const layout=sealArmCellLayout({schemaVersion:1,documentType:'arm-cell-layout',id:ID,revision:1,accepted:false,calibration:'not_calibrated',
  arm:{modelId:'xarm6-reference',modelRevision:XARM6_SI.revision,baseInMap:{positionM:[...base.position],yawRad:yawOf(base.quaternionXyzw)},homeJointsRad:[...cell.programs.waypoints.home!],basis:'assumed'},
  payload:{massKg:cup.emptyMassKg+cup.drinkMassKg,comInToolM:[0,0,0],heldCup:{radiusM:cup.radiusM,heightM:cup.heightM},basis:'assumed'},
  stations:[
   {id:'nozzle-stand',role:'pick',tcp:inMap(grasp.pick),approachM:grasp.approachM,liftM:grasp.liftM,toleranceM:[NOZZLE_TOLERANCE_M,NOZZLE_TOLERANCE_M,NOZZLE_TOLERANCE_M],supportId:'nozzle-stand',basis:'assumed'},
   {id:'handoff',role:'place',interfaceRef:{id:cell.handoff.id,digest:cell.handoff.digest},mount:{...mountMap,basis:'assumed'},
    tcp:{position:toStation(mount,grasp.place.position),quaternionXyzw:[...qmul(qconj(quaternionFromYaw(mount.yawRad)),grasp.place.quaternionXyzw as Quat)]},approachM:grasp.approachM,supportId:'tray',basis:'assumed'}],
  via:[{id:'high',tcp:inMap(high),basis:'assumed'}],
  statics:[...cellSupports(cell.layout).map(o=>o.kind==='box'?box(o):(()=>{throw Error('ARM_CELL_STATIC_NOT_BOX');})()),...cell.standin.body.map(b=>{const o=baseBox(mount,b);if(o.kind!=='box')throw Error('ARM_CELL_STATIC_NOT_BOX');return box(o);})],
  motion:{speedFraction:motion.speedFraction,maxAccelerationRadS2:[...motion.maxAccelerationRadS2],gripWaitTicks:contact.gripSettleTicks,releaseWaitTicks:contact.releaseSettleTicks??contact.gripSettleTicks,basis:'assumed'},
  sequence:['home','nozzle-stand','high','handoff','high','home'],
  derivedFrom:{fixture:{id:cell.cell.id,revision:cell.cell.revision,manifestSha256:cell.cell.manifestSha256}}});
 const policy=sealFeasibilityPolicy({schemaVersion:1,documentType:'arm-feasibility-policy',id:'coffee-bar-cell-policy',revision:1,accepted:false,calibration:'not_calibrated',
  ik:{positionM:T(XARM6_SI.tolerances.ikPositionM,'The IK position threshold the xarm6-g2-v1 fixture was generated with.'),
   angleRad:T(XARM6_SI.tolerances.ikAngleRad,'The IK orientation threshold the xarm6-g2-v1 fixture was generated with.'),
   maxCondition:T(1000,'The condition number above which solvePose refuses (MAX_CONDITION).'),
   maxBranchJumpRad:T(1,'Plan 02 proposal: along a straight move at a station (approach, station, lift, retreat) no joint steps more than 1 rad between neighbouring IK solutions; a larger step is a change of IK branch. Joint moves between targets are not judged by it.')},
  marginal:{jointMarginRad:T(0.0873,'5 degrees: below it a base mounting error of a few millimetres can push a joint onto its limit.'),
   condition:T(100,'One decade below the refusal ceiling of 1000.'),
   clearanceM:T(0.02,'The radius of the default gripper capsule (plan 02 proposal).'),
   staticLoadFraction:T(0.5,'Half of the torque limit, leaving the other half for the inertial torque the report does not compute.')},
  // fixed by the user on 2026-12-06 after five MJ-ARM-PP01 seed-7 runs (645 ticks each against 553 predicted, -14.26 %): chosen after seeing the data
  comparison:{scenarioId:'MJ-ARM-PP01',chosenAfterData:true,cycleFraction:{value:0.15,basis:'derived',reason:'Five MJ-ARM-PP01 seed-7 runs measured 645 ticks each against 553 predicted (-14.26 %, grip and release settling the prediction counts as 25/25 ticks). Fixed by the user after seeing the data.'}}});
 const files=new Map<string,Uint8Array>([['layout.json',text(layout)],['arm-feasibility-policy-v1.json',text(policy)],['README.md',Buffer.from(README)]]);
 files.set('manifest.json',text({schemaVersion:1,id:ID,revision:1,accepted:false,calibration:'not_calibrated',derivedFrom:layout.derivedFrom,
  files:[...files].sort(([a],[b])=>a<b?-1:1).map(([path,b])=>({path,sha256:sha(b),bytes:b.byteLength}))}));
 return files;
}
/** Layout B, chosen 2026-12-10 after seeing the v1 report (link 6 13.7 mm from the tray at release, policy 20 mm): the release TCP sits this far from the tray centre along the
 * horizontal tool axis (negative: towards the arm; v1 has +0.022 m). Picked so the nominal clearance margin over 20 mm (17.1 mm) and the place slack left to
 * giver.placeToleranceM (42.3 - 25 = 17.3 mm) are about equal, rounded to 5 mm. Assumed, before any measurement and before U. */
export const LAYOUT_B_RELEASE_ALONG_TOOL_M=-0.025;
export const LAYOUT_B_ID='coffee-bar-cell-b-v1',LAYOUT_B_DIR=`robotics/arm-analysis/layouts/${LAYOUT_B_ID}`;
export function generateArmCellLayoutB(root:string):Map<string,Uint8Array>{
 const v1=JSON.parse(Buffer.from(generateArmCellLayout(root).get('layout.json')!).toString('utf8')),h=v1.stations[1];delete v1.digest;
 if(h?.id!=='handoff')throw Error('ARM_CELL_LAYOUT_B_NO_HANDOFF');
 const axis=qrotate(h.tcp.quaternionXyzw as Quat,[0,0,1]);if(Math.abs(axis[2])>1e-9)throw Error('ARM_CELL_LAYOUT_B_TOOL_NOT_HORIZONTAL');
 const n=Math.hypot(axis[0],axis[1]),s=LAYOUT_B_RELEASE_ALONG_TOOL_M;
 h.tcp.position=[axis[0]/n*s,axis[1]/n*s,h.tcp.position[2]];
 const layout=sealArmCellLayout({...v1,id:LAYOUT_B_ID});
 const files=new Map<string,Uint8Array>([['layout.json',text(layout)],['README.md',Buffer.from(README_B)]]);
 files.set('manifest.json',text({schemaVersion:1,id:LAYOUT_B_ID,revision:1,accepted:false,calibration:'not_calibrated',derivedFrom:{layout:{id:ID,revision:v1.revision},...layout.derivedFrom},
  files:[...files].sort(([a],[b])=>a<b?-1:1).map(([path,b])=>({path,sha256:sha(b),bytes:b.byteLength}))}));
 return files;
}
const README_B=`# coffee-bar-cell-b-v1 (bố trí B)

Revision bảo thủ của \`coffee-bar-cell-v1\` cho báo cáo khả thi A1. Sinh cùng \`scripts/generate-arm-cell-layout.mts\` (\`--check\` so byte). \`accepted:false\`, \`calibration:not_calibrated\`, mọi \`basis\` là \`assumed\`.

- Chỉ khác \`coffee-bar-cell-v1\` ở \`id\` và \`/stations/1/tcp/position\`: pose nhả dời dọc trục dụng cụ (nằm ngang) về phía tay máy, tới ${-LAYOUT_B_RELEASE_ALONG_TOOL_M*1000} mm kể từ tâm khay (v1: 22 mm về phía xa tay máy). Độ cao, hướng, khay, bên nhận giả và chính sách giữ nguyên.
- Dời khay không giúp: TCP và trục dụng cụ khai trong hệ trạm, nên khoảng cách link 6 tới khay không đổi khi dời mount.
- Chính sách là \`coffee-bar-cell-v1/arm-feasibility-policy-v1.json\`; ngưỡng 20 mm không đổi.
- Nằm ngoài gốc portable, nên không đổi pin runtime. \`arm-cell-v1\`, \`coffee-bar-cell-v1\` và giao diện \`coffee-bar-handoff-v1\` không đổi. Muốn chạy bố trí này trong MuJoCo hay trên cell thật thì \`giver.placeInStation\` của giao diện phải có revision mới; việc đó chờ chủ dự án.
`;
const README=`# coffee-bar-cell-v1

Bố trí cell tay máy cho báo cáo khả thi A1 (spec MKQ-ENG-A1-01 §4.2). Sinh bằng \`pnpm exec tsx scripts/generate-arm-cell-layout.mts\`; \`--check\` so byte. \`accepted:false\`, \`calibration:not_calibrated\`; mọi \`basis\` là \`assumed\`, trừ ngưỡng so chu kỳ (\`derived\`, người dùng chốt 0,15 ngày 06/12/2026 sau năm run \`MJ-ARM-PP01\`, \`chosenAfterData:true\`).

| Phần | Lấy từ |
|---|---|
| \`arm.baseInMap\`, \`homeJointsRad\` | \`armCollisionProfile.baseInMap\` của \`arm-cell-v1/project.json\`; waypoint \`home\` của \`programs.json\` |
| Trạm \`nozzle-stand\` (gắp) | \`grasp.pick\`, \`approachM\`, \`liftM\` của \`arm-cell-v1/cell-layout.json\`; dung sai ±${NOZZLE_TOLERANCE_M} m theo mỗi trục, giả định |
| Trạm \`handoff\` (đặt) | id và digest của \`handoff-interface.json\`, \`mount\` của \`receiver-standin.json\`, \`grasp.place\` trong hệ trạm |
| Via \`high\` | FK của waypoint \`high\` |
| \`statics\` | \`cellSupports\` (bệ vòi, khay) cộng các hộp thân của bên nhận giả |
| \`motion\` | \`programs.motion\`; chờ kẹp và chờ nhả là \`gripSettleTicks\` và \`releaseSettleTicks\` của bộ chương trình MuJoCo |
| \`payload\` | khối lượng cốc rỗng cộng đồ uống, kích thước cốc |
| \`arm-feasibility-policy-v1.json\` | bảng giá trị của plan 02 (người dùng giữ 1 rad và 0,02 m), mỗi ngưỡng có lý do; ngưỡng so chu kỳ 0,15 |
`;
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const sets:[string,Map<string,Uint8Array>][]=[[join(WORKER,'fixtures',ID),generateArmCellLayout(WORKER)],[join(ROOT,LAYOUT_B_DIR),generateArmCellLayoutB(WORKER)]];
 if(process.argv.includes('--check')){
  const differ=sets.flatMap(([dir,out])=>{let present:string[]=[];try{present=readdirSync(dir);}catch{/* no directory: every file differs */}
   return [...new Set([...out.keys(),...present])].sort().filter(p=>{try{return !out.has(p)||!Buffer.from(out.get(p)!).equals(readFileSync(join(dir,p)));}catch{return true;}}).map(p=>join(dir,p));});
  for(const p of differ)console.error(`ARM_CELL_LAYOUT_STALE: ${p}`);
  process.exit(differ.length?1:0);
 }
 for(const [dir,out] of sets){mkdirSync(dir,{recursive:true});for(const [p,b] of out)writeFileSync(join(dir,p),b);console.log(`${dir}: ${out.size} files`);}
}
