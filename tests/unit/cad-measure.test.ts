/* eslint-disable @typescript-eslint/no-explicit-any -- tests edit documents into shapes the types forbid */
import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {compareMeasure,modelledMassKg,type CadIntakePolicyV1} from '../../packages/lab-runtime/src/engineering/manufacturing/cad-import';
import {MEASURE,PART} from '../support/cad';

const policy=JSON.parse(readFileSync('robotics/manufacturing/fixtures/cad-intake-policy-v1.json','utf8')) as CadIntakePolicyV1;
const found=(mutate:(p:any)=>void,measure=MEASURE)=>{const p=structuredClone(PART) as any;mutate(p);return compareMeasure(p,measure,policy);};
const paths=(mutate:(p:any)=>void,measure=MEASURE)=>found(mutate,measure).map(x=>x.path);

test('CIN03: a measure that equals the declaration has no mismatch',()=>{expect(compareMeasure(PART,MEASURE,policy)).toEqual([]);});
test('CIN03: one hole spacing changed in the declaration is a mismatch at that hole',()=>{
 expect(found(p=>{p.declared.holes[2].centerMm[0]+=0.5;})).toEqual([expect.objectContaining({code:'CAD_MEASURE_MISMATCH',path:'declared/holes/2/centerMm',blocking:true})]);
});
test.each<[string,(p:any)=>void,string]>([['bbox',p=>{p.declared.bboxMm[1]+=0.02;},'declared/bboxMm/1'],['volume',p=>{p.declared.volumeMm3*=1.001;},'declared/volumeMm3'],['solids',p=>{p.declared.solids=2;},'declared/solids'],
 ['hole diameter',p=>{p.declared.holes[0].diameterMm=4.6;},'declared/holes/0/diameterMm'],['hole axis',p=>{p.declared.holes[0].axis=[0,1,0];},'declared/holes/0/axis'],['undeclared hole',p=>{p.declared.holes.pop();},'declared/holes'],
 ['hole that is not there',p=>{p.declared.holes.push({diameterMm:4.5,centerMm:[0,0,1.5],axis:[0,0,1]});},'declared/holes/4'],['hole declared twice in place of another',p=>{p.declared.holes[1]=structuredClone(p.declared.holes[0]);},'declared/holes/1/centerMm'],
 ['missing declaration',p=>{p.declared=null;},'declared']])(
 'a wrong %s is found at its path',(_,mutate,path)=>{expect(paths(mutate)).toContain(path);});
test('an undeclared hole says so',()=>{expect(found(p=>{p.declared.holes.pop();})).toEqual([expect.objectContaining({path:'declared/holes',detail:expect.stringContaining('HOLE_UNDECLARED')})]);});
test('a difference inside the tolerance is not a mismatch',()=>{
 expect(paths(p=>{p.declared.bboxMm[0]+=0.009;p.declared.volumeMm3*=1.00009;p.declared.holes[0].centerMm[1]+=0.009;p.declared.holes[1].diameterMm+=0.009;})).toEqual([]);
});
test('the centre of a through hole may sit anywhere along its axis, and the axis may point either way',()=>{
 expect(paths(p=>{p.declared.holes[0].centerMm[2]+=1.5;p.declared.holes[1].axis=[0,0,-1];})).toEqual([]);
});
test('two coaxial holes in two walls each take one declared hole',()=>{
 const wall=(z:number)=>({diameterMm:5,axis:[0,0,1] as [number,number,number],centerMm:[0,0,z] as [number,number,number],lengthMm:2});
 const p={...PART,declared:{...PART.declared!,holes:[wall(39),wall(1)]}};
 expect(compareMeasure(p,{...MEASURE,holes:[wall(1),wall(39)]},policy)).toEqual([]);
 expect(compareMeasure(p,{...MEASURE,holes:[wall(1)]},policy).map(x=>x.path)).toEqual(['declared/holes/1']);
});
test('a measure of another file is a mismatch, never a pass',()=>{expect(compareMeasure(PART,{...MEASURE,file:{...MEASURE.file,sha256:'0'.repeat(64)}},policy).map(x=>x.path)).toEqual(['file/sha256']);});
test('modelled mass is volume times density',()=>{expect(modelledMassKg({...MEASURE,volumeMm3:1e6},2700)).toBeCloseTo(2.7,12);});
