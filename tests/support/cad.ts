/* eslint-disable @typescript-eslint/no-explicit-any -- tests edit documents into shapes the types forbid */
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
 tool:{name:'cadquery',version:'2.8.0',kernel:'cadquery-ocp 7.9.3.1.1',authoring:'agent'},units:'mm',parts,...over});
export const MANIFEST=manifestOf([plate()]);
export const reseal=(f:(m:any)=>void,base:CadExportManifestV1=MANIFEST)=>{const d=structuredClone(base) as any;f(d);const {digest:_,...rest}=d;void _;return sealMfg<CadExportManifestV1>(rest);};
export const measureOf=(part:CadManifestPart,over:Partial<CadMeasureV1>={}):CadMeasureV1=>{const d=part.declared!;return sealMfg<CadMeasureV1>({schemaVersion:1,documentType:'cad-measure',file:{sha256:part.file!.sha256,bytes:1000},
 tool:{name:'cad_intake',version:'1',cadquery:'2.8.0',ocp:'7.9.3.1.1',lockSha256:h('d')},units:'mm',solids:d.solids,bboxMinMm:[-d.bboxMm[0]/2,-d.bboxMm[1]/2,0],bboxMm:[...d.bboxMm],volumeMm3:d.volumeMm3,areaMm2:1,
 centroidMm:[0,0,d.bboxMm[2]/2],inertiaUnitDensity:[1,1,1,0,0,0],holes:d.holes.map(x=>({diameterMm:x.diameterMm,axis:[...x.axis],centerMm:[...x.centerMm],lengthMm:d.bboxMm[2]})),partialCylinders:[],...over});};
export const PART=plate(),MEASURE=measureOf(PART);

export const tray=plate({nodeId:'tray',partNumber:'MKQ-SRV-TRAY',qty:3,instanceIds:['tray-1','tray-2','tray-3'],file:{path:'cad/tray.step',sha256:h('1'),format:'step'},source:{path:'cad/tray.py',sha256:h('2')}});
export const bracket=plate({nodeId:'lidar-bracket',partNumber:'MKQ-SRV-LIDAR-BRACKET',file:{path:'cad/lidar-bracket.step',sha256:h('3'),format:'step'},source:{path:'cad/lidar-bracket.py',sha256:h('4')}});
export const TRAY_AND_BRACKET=manifestOf([tray,bracket],{id:'serve-cad-poc-v1'});
export const digestsFor=(m:CadExportManifestV1)=>Object.fromEntries(m.parts.flatMap(p=>[p.file,p.source].flatMap(f=>f?[[f.path,f.sha256]]:[])));
/** Covers every make and assembly node of the reference tree, so the result may call itself a CAD export. */
const made=(nodeId:string,qty:number,instanceIds:string[],c:string)=>plate({nodeId,partNumber:'MKQ-SRV-'+nodeId.toUpperCase(),qty,instanceIds,file:{path:`cad/${nodeId}.step`,sha256:h(c),format:'step'},source:null});
export const FULL_COVER=manifestOf([plate({nodeId:'serve',parentNodeId:null,partNumber:'MKQ-SRV',kind:'assembly',file:null,source:null,declared:null,parameters:[]}),
 made('chassis',1,['chassis'],'5'),made('support',2,['support-left','support-right'],'6'),made('tray',3,['tray-1','tray-2','tray-3'],'7')],{id:'serve-cad-full-v1'});
