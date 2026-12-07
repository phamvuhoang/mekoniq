import Ajv from 'ajv';
import programSchema from '../shared/engineering-schemas/arm-program-set-v1.schema.json' with {type:'json'};
import {tr} from '../i18n';
import type {RunView} from '../scenarios/controls';
import type {ArmProgramSetV1} from '../shared/navigation2d';
import cell from '../../fixtures/engineering/arm-cell-v1/project.json' with {type:'json'};

export const isArmProgramSet=new Ajv().compile<ArmProgramSetV1>(programSchema);
export type JogMode='joint'|'tcp';
export type TeachWaypoint=ArmProgramSetV1['waypoints'][string]&{name:string};
export interface TeachView {commandedQ:number[];measuredQ:number[];tcp:TeachWaypoint['tcp'];gripperOpeningM:number;jog:{active:boolean;pending:boolean};waypoints:TeachWaypoint[];lastRefusal:{code:string;detail:string}|null}
export type ProgramStep=ArmProgramSetV1['programs'][string]['steps'][number];
type KeyLike={key:string;ctrlKey?:boolean;metaKey?:boolean;altKey?:boolean;shiftKey?:boolean;target?:{tagName?:string;isContentEditable?:boolean}|null};
export const TEACH_KEYMAP:Readonly<Record<string,string>>={m:'teach-mode',ArrowLeft:'teach-jog-minus',ArrowRight:'teach-jog-plus',q:'teach-jog-x-plus',a:'teach-jog-x-minus',w:'teach-jog-y-plus',s:'teach-jog-y-minus',e:'teach-jog-z-plus',d:'teach-jog-z-minus','[':'teach-smaller',']':'teach-larger',o:'teach-open',c:'teach-close',Escape:'teach-stop',...Object.fromEntries(Array.from({length:6},(_,i)=>[String(i+1),'teach-joint-'+i]))};
export function teachKeyAction(e:KeyLike,dialogOpen:boolean){
 if(dialogOpen||e.ctrlKey||e.metaKey||e.altKey||e.target?.isContentEditable||['INPUT','SELECT','TEXTAREA'].includes(e.target?.tagName??''))return null;
 const action=TEACH_KEYMAP[e.key]??TEACH_KEYMAP[e.key.toLowerCase()];
 return action&&e.shiftKey&&/^teach-jog-[xyz]/.test(action)?action.replace('jog-','jog-turn-'):action??null;
}
export function jogPayload(action:string,mode:JogMode,joint:number,step:{jointRad:number;linearM:number;angularRad:number}){
 const sign=action.endsWith('-minus')?-1:1;
 if(mode==='joint')return /^teach-jog-(plus|minus)$/.test(action)?{mode,joint,deltaRad:sign*step.jointRad}:null;
 const m=/^teach-jog-(turn-)?([xyz])-(plus|minus)$/.exec(action);if(!m)return null;
 const linearM=[0,0,0],angularRad=[0,0,0];(m[1]?angularRad:linearM)['xyz'.indexOf(m[2]!)]=sign*(m[1]?step.angularRad:step.linearM);
 return {mode,linearM,angularRad};
}
export function composeProgramSet(view:RunView,points:TeachWaypoint[],program:{name:string;steps:ProgramStep[]},speedFraction:number):Omit<ArmProgramSetV1,'digest'>{
 const {modelId,modelRevision}=cell.armCollisionProfile;
 return {schemaVersion:1,documentType:'arm-program-set',id:program.name,revision:1,modelId,modelRevision,accepted:false,calibration:'not_calibrated',provenance:'taught_in_simulation',
  taughtIn:{runId:view.run.id,scenarioId:view.run.scenarioId,fixture:{id:'arm-cell-v1',revision:1}},waypoints:Object.fromEntries(points.map(({name,...point})=>[name,point])),
  programs:{[program.name]:{steps:structuredClone(program.steps)}},motion:{profile:'quintic-sync-v1',speedFraction}};
}
const reasons:[string,string,string,string][]=[
 ['JOG_COLLISION TAUGHT_SEGMENT_COLLISION','Đường đi chạm vật cản','障害物との干渉','The path intersects an obstacle'],
 ['JOG_SWEEP_UNCERTAIN TAUGHT_SEGMENT_UNCERTAIN','Chưa xác định được khoảng hở','クリアランス未確認','Clearance could not be verified'],
 ['JOG_STEP_TOO_LARGE JOG_SEGMENT_TOO_LONG TAUGHT_SPEED_TOO_HIGH','Giảm bước hoặc tốc độ','ステップか速度を下げてください','Reduce the step or speed'],
 ['JOG_STEP_ZERO ARM_JOG_TARGET_INVALID','Bước jog không hợp lệ','ジョグ量が無効です','Invalid jog increment'],
 ['JOG_JOINT_LIMIT','Đã tới giới hạn khớp','関節の限界です','Joint limit reached'],
 ['JOG_CONDITION_HIGH JOG_BRANCH_JUMP TAUGHT_CONDITION_HIGH','Tư thế khó điều khiển','不安定な姿勢です','The pose is poorly conditioned'],
 ['JOG_QUEUE_FULL WAYPOINT_NOT_AT_REST TAUGHT_START_NOT_AT_REST ARM_BUSY','Chờ tay máy dừng','アームの停止を待ってください','Wait for the arm to settle'],
 ['ARM_STOP_LATCHED ARM_RECONCILE_REQUIRED','Đặt lại và xác nhận sau khi dừng','停止をリセットし、状態を確認してください','Reset and reconcile the stop'],
 ['GRIPPER_OUT_OF_RANGE','Độ mở kẹp ngoài giới hạn','グリッパ開度が範囲外','Gripper opening is out of range'],
 ['WAYPOINT_NAME_RESERVED TAUGHT_PROGRAM_RESERVED TAUGHT_WAYPOINT_RESERVED WAYPOINT_NAME_DUPLICATE','Chọn tên khác','別の名前を指定してください','Choose another name'],
 ['WAYPOINT_LIMIT TAUGHT_LIMIT','Đã vượt giới hạn lưu','保存上限を超えています','Storage limit exceeded'],
 ['TAUGHT_RELEASE_OUTSIDE_RECEIVER','Điểm nhả nằm ngoài khay','解放位置がトレイの外です','Release point is outside the receiver'],
 ['TAUGHT_FEED_NOT_READY','Chưa có cốc trên giá','カップの供給待ち','Wait for a cup on the stand'],
 ['TAUGHT_GRIPPER_NOT_EMPTY','Kẹp đang giữ vật','グリッパが物体を保持中','Gripper is holding an object'],
 ['TAUGHT_DIGEST_MISMATCH TAUGHT_MODEL_MISMATCH','Dữ liệu chương trình không khớp','プログラムの同一性が一致しません','Program identity mismatch'],
 ['TAUGHT_SCHEMA_INVALID TAUGHT_PROGRAM_INVALID TAUGHT_PROGRAM_UNKNOWN INVALID_SEAL_REQUEST','Kiểm tra các điểm và chương trình','点とプログラムを確認してください','Check the points and program'],
 ['TEACH_REPLAY_READ_ONLY TEACH_NOT_TEACH_RUN TEACH_SUBJECT_UNKNOWN ARM_TASK_ACTION_UNSUPPORTED','Phiên này không nhận lệnh đó','このセッションでは使用できません','Action unavailable in this session']
];
export function refusalLabel(code:string){
 if(code.startsWith('JOG_IK_'))return tr('Không tìm được tư thế khớp','関節姿勢を求められません','No joint solution for this pose')+' · '+code;
 const line=reasons.find(([codes])=>codes.split(' ').includes(code));return line?tr(line[1],line[2],line[3])+' · '+code:code;
}
