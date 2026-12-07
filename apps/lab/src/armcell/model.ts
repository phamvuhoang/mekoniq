// A1 arm cell page model: number edits of an ArmCellLayoutV1 and the words for the runtime's codes. Nothing is computed here: admission, the digest and the
// report are the runtime's (POST /lab/v2/arm-cell/feasibility seals an edited layout and sends it back).
import {tr} from '../i18n';
import {esc} from '../ui/icons';
import type {ArmCellFeasibilityReportV1,ArmCellLayoutV1} from '../shared/navigation2d';

export type {ArmCellFeasibilityReportV1,ArmCellLayoutV1} from '../shared/navigation2d';
export const ARM_CELL_CAPABILITY='arm_cell_feasibility_v1';
export const isArmCellLayout=(v:unknown):v is ArmCellLayoutV1=>!!v&&typeof v==='object'&&(v as ArmCellLayoutV1).documentType==='arm-cell-layout'&&Array.isArray((v as ArmCellLayoutV1).stations)&&Array.isArray((v as ArmCellLayoutV1).via)
 &&Array.isArray((v as ArmCellLayoutV1).arm?.baseInMap?.positionM);
export const isFeasibilityReport=(v:unknown):v is ArmCellFeasibilityReportV1=>!!v&&typeof v==='object'&&(v as ArmCellFeasibilityReportV1).documentType==='arm-cell-feasibility-report'&&(v as ArmCellFeasibilityReportV1).schemaVersion===1&&Array.isArray((v as ArmCellFeasibilityReportV1).stations);

/** Đặt một ô số vào bố trí và bỏ digest; chuỗi không phải số hữu hạn, hoặc đường dẫn không chỉ vào một số có sẵn, trả null. Dấu phẩy thập phân được nhận. */
export function editLayout(l:ArmCellLayoutV1,path:string,text:string):Omit<ArmCellLayoutV1,'digest'>|null{
 const t=text.trim().replace(',','.'),n=t===''?NaN:Number(t);if(!Number.isFinite(n))return null;
 const keys=path.split('/').slice(1);if(!keys.length||keys.some(k=>k==='__proto__'||k==='constructor'||k==='prototype'))return null;
 const copy:Partial<ArmCellLayoutV1>=structuredClone(l);delete copy.digest;let at:Record<string,unknown>=copy as Record<string,unknown>;
 for(const k of keys.slice(0,-1)){const next=at[k];if(!next||typeof next!=='object')return null;at=next as Record<string,unknown>;}
 const last=keys.at(-1)!;if(!Object.hasOwn(at,last)||typeof at[last]!=='number')return null;at[last]=n;return copy as Omit<ArmCellLayoutV1,'digest'>;
}
export const verdictLabel=(v:string)=>({
 reachable:tr('Tới được','到達可','Reachable'),
 marginal:tr('Tới được, sát ngưỡng','到達可（余裕小）','Reachable, near a limit'),
 unreachable:tr('Không tới được','到達不可','Not reachable'),
 collision:tr('Va chạm','干渉','Collision'),
 needs_measurement:tr('Chưa kết luận, cần đo lại','未確定（再測定）','Undecided, needs measuring'),
} as Record<string,string>)[v]??esc(v);
const IK:Record<string,()=>string>={
 UNREACHABLE:()=>tr('ngoài tầm với','到達範囲外','out of reach'),
 NEAR_SINGULARITY:()=>tr('gần điểm kỳ dị','特異点に近い','near a singularity'),
 VELOCITY_LIMIT:()=>tr('vượt giới hạn khớp','関節限界を超える','beyond a joint limit'),
 SEED_OUT_OF_LIMITS:()=>tr('tư thế khởi đầu ngoài giới hạn','初期姿勢が範囲外','start pose out of limits'),
 TARGET_NOT_FINITE:()=>tr('đích không phải số hữu hạn','目標が有限値でない','target not finite'),
 TARGET_QUATERNION_INVALID:()=>tr('hướng đích không hợp lệ','目標の姿勢が不正','target orientation invalid'),
};
/** tr(vi,ja,en) cho từng mã lý do; IK_<x> là lời giải IK bị từ chối vì x; mã lạ hiện nguyên mã (đã escape). */
export const reasonLabel=(code:string):string=>{
 const ik=/^IK_(.+)$/.exec(code);
 if(ik&&code!=='IK_BRANCH_JUMP'){const why=IK[ik[1]!];return `${tr('Không có lời giải IK','IK解なし','No IK solution')}${why?`: ${why()}`:` (${esc(ik[1]!)})`}`;}
 return ({
  IK_BRANCH_JUMP:tr('Khớp đổi nhánh: bước giữa hai đích quá lớn','分岐の跳躍：目標間の関節移動が大きい','Branch jump: a joint moves too far between targets'),
  CONTINUITY_UNVERIFIED:tr('Chưa xác nhận được tính liên tục: IK không có lời giải giữa đoạn','連続性を確認できない：区間の途中でIK解なし','Continuity not verified: no IK solution inside the move'),
  CORNER_UNREACHABLE:tr('Một góc của vùng dung sai không tới được','許容範囲の角に届かない','A corner of the tolerance envelope is not reachable'),
  SEGMENT_COLLISION:tr('Đoạn di chuyển va chạm','移動区間で干渉','A motion segment collides'),
  SEGMENT_SWEEP_UNCERTAIN:tr('Kiểm tra quét chưa chắc chắn','掃引判定が不確か','The sweep check is uncertain'),
  JOINT_MARGIN_LOW:tr('Khớp sát giới hạn','関節が限界に近い','A joint is close to its limit'),
  CONDITION_HIGH:tr('Số điều kiện Jacobian cao','ヤコビアン条件数が高い','High Jacobian condition number'),
  CLEARANCE_LOW:tr('Khoảng hở với vật cố định nhỏ','固定物とのすき間が小さい','Small clearance to a fixed object'),
  STATIC_LOAD_HIGH:tr('Mô-men tĩnh cao so với giới hạn','静的トルクが限界に対して高い','High static torque against the limit'),
 } as Record<string,string>)[code]??esc(code);
};
export const noteLabel=(c:string)=>({
 INERTIAL_TORQUE_NOT_COMPUTED:tr('Mô-men quán tính khi tăng tốc không được tính; chỉ có mô-men tĩnh.','加速時の慣性トルクは計算していません（静的トルクのみ）。','Inertial torque under acceleration is not computed; static torque only.'),
 NO_HUMAN_SAFETY_CONCLUSION:tr('Báo cáo không kết luận gì về an toàn với người.','本レポートは人の安全について何も結論しません。','The report concludes nothing about the safety of people.'),
 STATIC_BOX_INFLATED:tr('Hộp vật cố định xoay lệch trục được nới thành hộp bao.','軸に沿わない固定物の箱は外接箱に広げています。','Fixed boxes not aligned with the axes are inflated to their bounding box.'),
 CYCLE_INCOMPLETE:tr('Chu kỳ chưa tính được vì có đích không tới được.','届かない目標があるためサイクルは未算出。','No cycle: a target is not reachable.'),
} as Record<string,string>)[c]??esc(c);
