// S-SCAN document fixtures (plan 04): a sealed manifest, a survey set and five distances. Every value is an assumed fixture value, not a site survey.
import {sealCapture,type CaptureManifestV1,type SurveySetV1} from '../../packages/lab-runtime/src/venue/capture/contracts';

export const H='a'.repeat(64);
export const manifest=(o:Partial<CaptureManifestV1>={})=>sealCapture<CaptureManifestV1>({schemaVersion:1,documentType:'venue-capture-manifest',id:'room-a',form:'point_cloud',files:[{path:'scan.ply',sha256:H,bytes:1200}],
 tool:{name:'AnyRecon',version:'1.0',licence:'Apache-2.0',weightsLicence:'Apache-2.0'},capture:{device:'phone',date:'2026-12-10',operator:'kỹ sư A'},declared:{scale:'arbitrary',upAxis:'y',unit:'unitless'},...o});
export const survey=(distances:SurveySetV1['distances'],o:Partial<SurveySetV1>={})=>sealCapture<SurveySetV1>({schemaVersion:1,documentType:'survey-measurement-set',id:'room-a-tape',revision:1,supersedes:null,
 instrument:{kind:'laser_distance_meter',model:'X',statedAccuracyMm:2},operator:'kỹ sư A',measuredAt:'2026-12-10',distances,...o});
export const five=[{id:'d01',label:'tường nam',valueM:10,role:'calibration' as const},{id:'d02',label:'tường tây',valueM:7,role:'calibration' as const},
 {id:'c01',label:'tường đông',valueM:7,role:'check' as const},{id:'c02',label:'cửa',valueM:1.2,role:'check' as const,answers:'opening:D1'},{id:'c03',label:'bàn tới bàn',valueM:1.7,role:'check' as const}];
