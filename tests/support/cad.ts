// Shared S-CAD test inputs: a synthetic one-plate manifest, its measure, and the reseal helper.
import {sealMfg} from '../../packages/lab-runtime/src/engineering/manufacturing/contracts';
import type {CadExportManifestV1,CadManifestPart,CadMeasureV1} from '../../packages/lab-runtime/src/engineering/manufacturing/cad-import';

export const h=(c:string)=>c.repeat(64);
export const HOLES:[number,number][]=[[-40,-20],[-40,20],[40,-20],[40,20]];
export const plate=(over:Partial<CadManifestPart>={}):CadManifestPart=>({nodeId:'plate',parentNodeId:'serve',partNumber:'MKQ-PLATE',revision:'A',kind:'make',qty:1,instanceIds:[],
 file:{path:'cad/plate.step',sha256:h('a'),format:'step'},source:{path:'cad/plate.py',sha256:h('b')},
 parameters:[{name:'sizeXMm',value:100,unit:'mm',basis:'assumed',source:null},{name:'thicknessMm',value:3,unit:'mm',basis:'pinned_document',source:{path:'docs/sheet.pdf',sha256:h('c'),locator:'p. 1'}}],
 declared:{bboxMm:[100,60,3],volumeMm3:17809.115,solids:1,holes:HOLES.map(([x,y])=>({diameterMm:4.5,centerMm:[x,y,1.5],axis:[0,0,1]}))},material:null,process:null,...over});
export const manifestOf=(parts:CadManifestPart[],over:Partial<CadExportManifestV1>={}):CadExportManifestV1=>sealMfg<CadExportManifestV1>({schemaVersion:1,documentType:'cad-export-manifest',id:'plate-v1',revision:1,
 tool:{name:'cadquery',version:'2.8.0',kernel:'cadquery-ocp 8.0.1.1.0',authoring:'agent'},units:'mm',parts,...over});
export const MANIFEST=manifestOf([plate()]);
export const reseal=(f:(m:any)=>void,base:CadExportManifestV1=MANIFEST)=>{const d=structuredClone(base) as any;f(d);const {digest:_,...rest}=d;void _;return sealMfg<CadExportManifestV1>(rest);};
export const measureOf=(part:CadManifestPart,over:Partial<CadMeasureV1>={}):CadMeasureV1=>{const d=part.declared!;return sealMfg<CadMeasureV1>({schemaVersion:1,documentType:'cad-measure',file:{sha256:part.file!.sha256,bytes:1000},
 tool:{name:'cad_intake',version:'1',cadquery:'2.8.0',ocp:'8.0.1.1.0',lockSha256:h('d')},units:'mm',solids:d.solids,bboxMinMm:[-d.bboxMm[0]/2,-d.bboxMm[1]/2,0],bboxMm:[...d.bboxMm],volumeMm3:d.volumeMm3,areaMm2:1,
 centroidMm:[0,0,d.bboxMm[2]/2],inertiaUnitDensity:[1,1,1,0,0,0],holes:d.holes.map(x=>({diameterMm:x.diameterMm,axis:[...x.axis],centerMm:[...x.centerMm],lengthMm:d.bboxMm[2]})),partialCylinders:[],...over});};
export const PART=plate(),MEASURE=measureOf(PART);
