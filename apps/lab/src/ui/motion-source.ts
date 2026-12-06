// S-LADDER VL-43: one small fixed label on the 3D viewer saying where the motion comes from. It sits beside the stage, never inside it (mountTwin3d replaces the stage's children).
// The backend ids are printed as they are: physics or not is not guessed from a name.
import {tr} from '../i18n';
import {esc} from './icons';
import {LEVEL_WORDS,type MaturityLevel} from '../reports/calibration';
export type MotionSource={kind:'none'}|{kind:'kinematic'}|{kind:'replay';runId:string;model:MaturityLevel|null}|{kind:'live';backends:readonly string[]};
/** Replay first (the run on screen is a recording), then a live run, then a kinematic preview, else nothing. */
export function motionSourceOf(i:{replay:{runId:string;model:MaturityLevel|null}|null;run:{backends:string[]}|null;preview:boolean}):MotionSource{
 return i.replay?{kind:'replay',runId:i.replay.runId,model:i.replay.model}:i.run?{kind:'live',backends:[...i.run.backends]}:i.preview?{kind:'kinematic'}:{kind:'none'};
}
export function motionSourceHtml(s:MotionSource):string{
 if(s.kind==='none')return '';
 const body=s.kind==='live'?`${tr('Trực tiếp từ runtime','ランタイムからライブ','Live from the runtime')} · ${s.backends.map(b=>`<code>${esc(b)}</code>`).join(' ')}`
  :s.kind==='replay'?`${tr('Phát lại run','実行の再生','Replay of run')} <code>${esc(s.runId)}</code> · ${s.model?`${tr('model','モデル','model')} ${esc(LEVEL_WORDS[s.model]().toLocaleLowerCase())}`:tr('mức model không ghi','モデルレベル未記録','model level not recorded')}`
  :tr('Động học, không có run','運動学のみ、実行なし','Kinematics only, no run');
 return `<p class="motion-source" data-testid="motion-source" data-source="${s.kind}">${body}</p>`;
}
