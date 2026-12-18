// SVT10: the two claim layers, the private patterns and the content-bound approved texts. Cases and IDs copied from the build
// probe d7/kiem-van-ban-d7.mjs (62 checks) of evidence-archive/sv0-build-20261218T010606Z.
import {describe,expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {APPROVED_FIXED_TEXT,SAF02,SV10_KEYS,SV10_TEXT,claimHit,contentSha256,fixedTextAllowed,privateHit} from '../../src/safety-trace/text';

const ok=(key:string,locale:string,text:string)=>fixedTextAllowed(key,locale,text)!=='rejected';
const claim=(s:string)=>claimHit(s)!==null,priv=(s:string)=>privateHit(s)!==null;
const [k1,k2,k3]=SV10_KEYS,{vi,ja,en}=SV10_TEXT;
// spec §5.9, written out here, not computed from SV10_TEXT
const SPEC:[string,string,string,string][]=[
 ['safetyTrace.limit.1','vi','Bảng này cho biết các liên kết đã khai và bằng chứng mô phỏng hiện có. Bảng không đánh giá mức độ đáp ứng yêu cầu an toàn.','4f3c28f4fbe9b803a9b13f81030c277cd2fa571ff43639604f456871556711a9'],
 ['safetyTrace.limit.2','vi','Kết quả mô phỏng không chứng minh mạch an toàn của thiết bị thật hoạt động đúng.','be675ca25dfa994e8143ff50dd99486d4128b7bc17c1b7887cdc9fc4e736c35a'],
 ['safetyTrace.limit.3','vi','Chứng nhận của một linh kiện không thay thế chứng nhận của robot.','70b56a78f97f1fa41494562ddf4a37c746916ce63cdad3cd955d948006a5e24f'],
 ['safetyTrace.limit.1','ja','この表は、登録された関連付けと利用可能なシミュレーションの証拠を示します。安全要求への適合性を評価するものではありません。','a04774f60ea6dd9fa7428b23e6e7d33a260b127f9db07e217ec65a812bd410d6'],
 ['safetyTrace.limit.2','ja','シミュレーション結果は、実機の安全回路が正しく動作することを証明するものではありません。','a7cc0c43bba621bb6ee32348fbd1691a3d5ff983759882ab07407bdb43c5e98d'],
 ['safetyTrace.limit.3','ja','部品の認証は、ロボットの認証に代わるものではありません。','75aad9adad088faefa87272d7cf5192c92022f6c0731b2814ba44a1a86b416a4'],
 ['safetyTrace.limit.1','en','This table shows declared links and available simulation evidence. It does not assess whether safety requirements are met.','8b89fa4919cc7b59e3ddf62caadef444d79455a8083cd61985c603468439efbf'],
 ['safetyTrace.limit.2','en','Simulation results do not prove that the safety circuit of a physical device operates correctly.','59751ab06b492b5be1b827e9924fa51ba51afb15765e80e4d00681d030738f39'],
 ['safetyTrace.limit.3','en','Certification of a component does not replace certification of the robot.','b6ee680891beb65e08b6af936c3cdeb62ab55efb766af7b59ee931f3802d36e4'],
];
const R3_EN3="A component's certification does not replace the robot's certification.",R3_JA3='部品の認証は、ロボットの認証の代わりにはなりません。';

describe('SVT10 fixed text bound to approved content',()=>{
 test('SVT10 X01 vi sentence 1, its key',()=>expect(ok(k1,'vi',vi[0])).toBe(true));
 test('SVT10 X02 vi sentence 3, its key',()=>expect(ok(k3,'vi',vi[2])).toBe(true));
 test('SVT10 X03 vi sentence 2 (no claim) is approved too',()=>expect(ok(k2,'vi',vi[1])).toBe(true));
 test('SVT10 X04 same key and locale, one word changed',()=>expect(ok(k1,'vi',vi[0].replace('không đánh giá','có đánh giá'))).toBe(false));
 test('SVT10 X05 same key and locale, trailing space',()=>expect(ok(k3,'vi',vi[2]+' ')).toBe(false));
 test('SVT10 X06 approved content under another key',()=>expect(ok(k2,'vi',vi[0])).toBe(false));
 test('SVT10 X07 approved vi content under locale en',()=>expect(ok(k1,'en',vi[0])).toBe(false));
 test('SVT10 X08 en sentence 3 approved in the build order',()=>expect(ok(k3,'en',en[2])).toBe(true));
 test('SVT10 X09 ja sentence 3 approved in the build order',()=>expect(ok(k3,'ja',ja[2])).toBe(true));
 test('SVT10 X08b B4 the R3 proposal of en sentence 3 is rejected',()=>expect(fixedTextAllowed(k3,'en',R3_EN3)).toBe('rejected'));
 test('SVT10 X09b B4 the R3 proposal of ja sentence 3 is rejected',()=>expect(fixedTextAllowed(k3,'ja',R3_JA3)).toBe('rejected'));
 test('SVT10 X12 B4 en sentence 2 with one word changed (no claim) is rejected: an SV-10 key needs approval',()=>{
  const t=en[1].replace('physical','real');expect(claim(t)).toBe(false);expect(fixedTextAllowed(k2,'en',t)).toBe('rejected');});
 test('SVT10 X13 ja sentence 1 hits 適合 and is allowed by its approved triple',()=>{expect(claim(ja[0])).toBe(true);expect(fixedTextAllowed(k1,'ja',ja[0])).toBe('allowed');});
 test('SVT10 X14 B4 ja sentence 1 under locale en is rejected (no inheritance)',()=>expect(fixedTextAllowed(k1,'en',ja[0])).toBe('rejected'));
 test('SVT10 X15 en sentence 3 with a trailing space is rejected',()=>expect(ok(k3,'en',en[2]+' ')).toBe(false));
 test('SVT10 X16 B4 the NFD form of ja sentence 3 has the same sha256 and is allowed',()=>expect(fixedTextAllowed(k3,'ja',ja[2].normalize('NFD'))).toBe('allowed'));
 test('SVT10 X10 NFC and NFD of one vi sentence give one sha256',()=>expect(contentSha256(vi[2].normalize('NFD'))).toBe(contentSha256(vi[2])));
 test('SVT10 X11 the approved list is exactly the nine SV-10 strings of spec §5.9, each sha256 matching its content',()=>{
  expect(APPROVED_FIXED_TEXT.map(a=>[a.key,a.locale,a.text,a.sha256])).toEqual(SPEC);
  for(const a of APPROVED_FIXED_TEXT)expect(contentSha256(a.text)).toBe(a.sha256);
  expect((['vi','ja','en'] as const).flatMap(l=>SV10_TEXT[l].map((t,i)=>[SV10_KEYS[i],l,t]))).toEqual(SPEC.map(([k,l,t])=>[k,l,t]));
 });
 test('SVT10 X11b approved strings that hit a pattern: vi1, vi3, ja1, ja3, en3',()=>
  expect(APPROVED_FIXED_TEXT.filter(a=>claim(a.text)).map(a=>a.key.slice(-1)+a.locale)).toEqual(['1vi','3vi','1ja','3ja','3en']));
 for(const [l,s] of Object.entries({vi:'Truy vết yêu cầu an toàn ↔ kịch bản',ja:'安全要求とシナリオのトレーサビリティ',en:'Safety requirement ↔ scenario traceability'}))
  test(`SVT10 LB-${l} the approved button label claims nothing and needs no entry`,()=>{expect(claim(s)).toBe(false);expect(fixedTextAllowed('safetyTrace.button',l,s)).toBe('no_claim');});
 test('SVT10 another fixed text that hits a pattern and has no entry is rejected',()=>expect(fixedTextAllowed('safetyTrace.other','en','certified safe')).toBe('rejected'));
});

describe('SVT12 free text claims, negation included (SV-23 (a))',()=>{
 const reject=['SIL 2','PL d','certified safe','IEC 61508 certified','compliant with ISO 13849','safety-rated stop','ASIL D','meets ISO 13849',
  'đạt an toàn','Robot đạt an toàn','ĐẠT AN TOÀN','được chứng nhận IEC 61508','tuân thủ ISO 13849','an toàn tuyệt đối','mức SIL 2','đáp ứng yêu cầu an toàn',
  '安全認証済み','IEC 61508に適合','ISO 13849準拠','この停止は安全である','không đạt an toàn','not compliant','認証なし'];
 const accept=['emergency stop through the safety relay','The cell stops on the light curtain signal','STO on the left drive','stop category 0 in the register',
  'Ca dừng khẩn cắt mô-men khi mất lệnh phanh','Kịch bản dùng mô hình drive HW-C','Tín hiệu estop-chain qua rơ-le an toàn','安全リレー経由の非常停止','ブレーキ指令喪失時のトルク遮断','SILO-free layout'];
 reject.forEach((s,i)=>test(`SVT10 C${String(i+1).padStart(2,'0')} rejects: ${s}`,()=>expect(claim(s)).toBe(true)));
 accept.forEach((s,i)=>test(`SVT10 N${String(i+1).padStart(2,'0')} accepts: ${s}`,()=>expect(claim(s)).toBe(false)));
 test('SVT10 L01 the limits sentence of the real stop reports claims nothing',()=>
  expect(claim('A simulated torque cut does not show that the torque-off circuit of a particular drive meets any safety requirement.')).toBe(false));
 test('SVT10 SAF02 is the verbatim copy of tests/unit/electrical-compile.test.ts, source and flags',()=>{
  const line=readFileSync(`${__dirname}/../../../../tests/unit/electrical-compile.test.ts`,'utf8').split('\n').find(l=>l.includes('SIL ?\\d'))!;
  const m=/\/(.+)\/([a-z]*);\s*$/.exec(line.trim().replace(/^const re=/,''))!;
  expect([SAF02.source,SAF02.flags]).toEqual([m[1],m[2]]);
 });
});

describe('SVT13 private data patterns',()=>{
 test('SVT13 P01 email',()=>expect(priv('liên hệ a.b@example.com')).toBe(true));
 test('SVT13 P02 URL',()=>expect(priv('xem https://example.com/x')).toBe(true));
 test('SVT13 P03 IP address',()=>expect(priv('máy 10.0.0.12')).toBe(true));
 test('SVT13 P04 machine path',()=>expect(priv('/Users/x/raw.json')).toBe(true));
 test('SVT13 P05 known limit: a plain Vietnamese name is not detected (SV-28 review)',()=>expect(priv('Nguyễn Văn An đã kiểm ca này')).toBe(false));
 test('SVT13 P06 known limit: a plain Japanese name is not detected (SV-28 review)',()=>expect(priv('山田太郎が確認')).toBe(false));
});
describe('SVT12 the build status page (plan 03 Task 12 Step 1, SV-23 (c))',()=>{
 const page=readFileSync(`${__dirname}/../../docs/implementation/safety-trace/status.md`,'utf8').split('\n');
 test('SVT12 S01 no line of status.md makes a safety claim or holds private data',()=>{
  expect(page.map((l,i)=>[i+1,claimHit(l),privateHit(l)]).filter(([,c,p])=>c||p)).toEqual([]);
 });
 test('SVT12 S02 status.md names no SIL or PL level',()=>expect(page.filter(l=>/\bSIL\s*\d|\bPL\s*[a-e]\b/i.test(l))).toEqual([]));
});
