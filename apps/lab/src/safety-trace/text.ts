// SV-11, SV-23: the two claim layers, the private-data patterns, and the fixed texts the owner approved by content (spec §5.9, D7).
import {sha256Hex} from '../twin/hash';

/** Layer 1: verbatim copy of SAF02 (source tests/unit/electrical-compile.test.ts); a Lab test compares source and flags. */
export const SAF02=/\b(SIL ?\d|PL ?[a-e]\b|compliant|certified safe|đạt an toàn|an toàn tuyệt đối)/i;
const w=(name:string,s:string):[string,RegExp]=>[name,new RegExp(`(?<![\\p{L}\\p{N}])(?:${s})(?![\\p{L}\\p{N}])`,'iu')];
/** Layer 2: Lab patterns for VI, JA and EN with Unicode boundaries; Japanese has no word boundary and is matched as substrings. */
const LAYER2:[string,RegExp][]=[
 w('sil','SIL ?[1-4]'),w('pl','PL ?[a-e]'),w('asil','ASIL ?[a-d]'),w('certified','certified|certification|certify'),w('compliance','complian(?:t|ce)|conform(?:s|ity|ant)?'),
 w('safety-rated','safety[- ]rated|guaranteed safe|fully safe|inherently safe'),w('meets-standard','meets (?:ISO|IEC|EN)'),
 w('vi-safe','đạt an toàn|an toàn tuyệt đối|đảm bảo an toàn|hoàn toàn an toàn'),w('vi-certified','chứng nhận|đạt chuẩn|tuân thủ|phù hợp (?:với )?(?:ISO|IEC|EN)'),
 w('vi-meets','đáp ứng (?:ISO|IEC|EN|tiêu chuẩn|yêu cầu an toàn)'),
 ['ja',/認証|適合|準拠|安全性を保証|安全である|完全に安全|安全が保証/u],
];
/** The name of the first pattern that matches (a safety claim, negated or not), or null. */
export function claimHit(text:string):string|null{if(SAF02.test(text))return 'saf02';for(const [n,r] of LAYER2)if(r.test(text))return n;return null;}
const PRIVATE:[string,RegExp][]=[['email',/[^\s@]+@[^\s@]+\.[^\s@]+/u],['url',/https?:\/\//iu],['ip',/\b\d{1,3}(?:\.\d{1,3}){3}\b/u],['path',/(?:\/Users\/|\/home\/|[A-Za-z]:\\)/u]];
/** Email, URL, IP address or machine path. A plain personal name is not detectable here (SV-28 review owns it). */
export function privateHit(text:string):string|null{for(const [n,r] of PRIVATE)if(r.test(text))return n;return null;}
export const contentSha256=(text:string)=>sha256Hex(new TextEncoder().encode(text.normalize('NFC')));

export const SV10_KEYS=['safetyTrace.limit.1','safetyTrace.limit.2','safetyTrace.limit.3'] as const;
export type Locale='vi'|'ja'|'en';
/** SV-10, approved verbatim: VI by the owner (D7, 18/12/2026), JA and EN in the SV0 Build order of the same day. */
export const SV10_TEXT:Record<Locale,[string,string,string]>={
 vi:['Bảng này cho biết các liên kết đã khai và bằng chứng mô phỏng hiện có. Bảng không đánh giá mức độ đáp ứng yêu cầu an toàn.',
  'Kết quả mô phỏng không chứng minh mạch an toàn của thiết bị thật hoạt động đúng.',
  'Chứng nhận của một linh kiện không thay thế chứng nhận của robot.'],
 ja:['この表は、登録された関連付けと利用可能なシミュレーションの証拠を示します。安全要求への適合性を評価するものではありません。',
  'シミュレーション結果は、実機の安全回路が正しく動作することを証明するものではありません。',
  '部品の認証は、ロボットの認証に代わるものではありません。'],
 en:['This table shows declared links and available simulation evidence. It does not assess whether safety requirements are met.',
  'Simulation results do not prove that the safety circuit of a physical device operates correctly.',
  'Certification of a component does not replace certification of the robot.'],
};
/** The approved list, bound to content: (key, locale, sha256 of the NFC UTF-8 text). Only content the owner approved goes here. */
export const APPROVED_FIXED_TEXT:readonly {key:string;locale:Locale;text:string;sha256:string}[]=[
 {key:'safetyTrace.limit.1',locale:'vi',text:SV10_TEXT.vi[0],sha256:'4f3c28f4fbe9b803a9b13f81030c277cd2fa571ff43639604f456871556711a9'},
 {key:'safetyTrace.limit.2',locale:'vi',text:SV10_TEXT.vi[1],sha256:'be675ca25dfa994e8143ff50dd99486d4128b7bc17c1b7887cdc9fc4e736c35a'},
 {key:'safetyTrace.limit.3',locale:'vi',text:SV10_TEXT.vi[2],sha256:'70b56a78f97f1fa41494562ddf4a37c746916ce63cdad3cd955d948006a5e24f'},
 {key:'safetyTrace.limit.1',locale:'ja',text:SV10_TEXT.ja[0],sha256:'a04774f60ea6dd9fa7428b23e6e7d33a260b127f9db07e217ec65a812bd410d6'},
 {key:'safetyTrace.limit.2',locale:'ja',text:SV10_TEXT.ja[1],sha256:'a7cc0c43bba621bb6ee32348fbd1691a3d5ff983759882ab07407bdb43c5e98d'},
 {key:'safetyTrace.limit.3',locale:'ja',text:SV10_TEXT.ja[2],sha256:'75aad9adad088faefa87272d7cf5192c92022f6c0731b2814ba44a1a86b416a4'},
 {key:'safetyTrace.limit.1',locale:'en',text:SV10_TEXT.en[0],sha256:'8b89fa4919cc7b59e3ddf62caadef444d79455a8083cd61985c603468439efbf'},
 {key:'safetyTrace.limit.2',locale:'en',text:SV10_TEXT.en[1],sha256:'59751ab06b492b5be1b827e9924fa51ba51afb15765e80e4d00681d030738f39'},
 {key:'safetyTrace.limit.3',locale:'en',text:SV10_TEXT.en[2],sha256:'b6ee680891beb65e08b6af936c3cdeb62ab55efb766af7b59ee931f3802d36e4'},
];
/** SV-23 (b): an SV-10 key needs its approved (key, locale, sha256) triple even when the text claims nothing; any other fixed text needs one only when it hits a pattern. No locale inherits another's entry. */
export function fixedTextAllowed(key:string,locale:string,text:string):'allowed'|'no_claim'|'rejected'{
 const sha=contentSha256(text);
 if(APPROVED_FIXED_TEXT.some(a=>a.key===key&&a.locale===locale&&a.sha256===sha))return 'allowed';
 if((SV10_KEYS as readonly string[]).includes(key))return 'rejected';
 return claimHit(text)?'rejected':'no_claim';
}
