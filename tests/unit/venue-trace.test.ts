// R6-10 IMP04 (G-IMP1): two-point scale, an independent check dimension with tolerance max(2%, 0.05 m), and a traced venue admitted with the image only as provenance.
import {describe,expect,test} from 'vitest';
import {admitVenue,sealVenue} from '../../packages/lab-runtime/src/venue/contracts';
import {checkScale,traceFrame,traceScale,traceSource} from '../../packages/lab-runtime/src/venue/trace';
import {venue} from '../support/venue';

// a 1000 x 700 px plan at 100 px/m, the outline drawn from (50,30) to (850,630): an 8 x 6 m room
const s=traceScale([50,630],[850,630],8);
describe('IMP04 tracing over a scaled image',()=>{
 test('the scale is real distance over pixel distance; a good check dimension passes',()=>{
  expect(s.mPerPx).toBeCloseTo(0.01,12);
  expect(checkScale(s,[50,30],[50,630],6)).toMatchObject({ok:true,code:null,measuredM:6,errorM:0});
 });
 test.each<[number,boolean]>([[6.11,true],[6.13,false],[1.04,true],[1.06,false]])('check dimension measured %f m against the image -> ok %s (tolerance max(2%%, 0.05 m))',(real,ok)=>{
  const c=checkScale(s,[50,30],[50,30+Math.round(real<2?100:600)],real);
  expect(c.ok).toBe(ok);
  if(!ok){expect(c.code).toBe('TRACE_SCALE_MISMATCH');expect(c.detail).toContain(`measured ${real} m`);}
 });
 test('a scale from a wrongly picked point is caught by the check dimension',()=>{
  const wrong=traceScale([50,630],[800,630],8); // 750 px taken as 8 m
  expect(checkScale(wrong,[50,30],[50,630],6)).toMatchObject({ok:false,code:'TRACE_SCALE_MISMATCH'});
 });
 test.each([[0],[-1],[Number.NaN]])('a real distance of %f is refused',m=>{expect(()=>traceScale([0,0],[100,0],m)).toThrow('TRACE_SCALE_INVALID');});
 test('points closer than 10 px are refused',()=>{expect(()=>traceScale([0,0],[5,5],1)).toThrow('TRACE_SCALE_INVALID');});
 test('pixels map to metres with y up and the outline corner at the origin; the traced venue is admitted with the image only as provenance',()=>{
  const f=traceFrame(s,[[50,30],[850,30],[850,630],[50,630]]);
  expect([f.toVenue([50,630]),f.toVenue([850,30]),f.toVenue([350,330])]).toEqual([[0,0],[8,6],[3,3]]);
  const img={sha256:'b'.repeat(64),bytes:123456,widthPx:1000,heightPx:700,mime:'image/png' as const};
  const base=venue({outline:[[50,630],[850,630],[850,30],[50,30]].map(p=>f.toVenue(p as [number,number]))});
  const v=sealVenue({...base,sources:[traceSource('trace-1',img)],frame:{...base.frame,fromSource:f.fromSource},levels:[{...base.levels[0]!,spaces:base.levels[0]!.spaces.map(x=>({...x,sourceRef:{...x.sourceRef,sourceId:'trace-1'}}))}]});
  expect(admitVenue(v).issues.filter(i=>i.severity==='blocking')).toEqual([]);
  expect(v.sources[0]).toEqual({id:'trace-1',kind:'image_trace',fileSha256:'b'.repeat(64),bytes:123456,schema:'image/png 1000x700px',sourceUnit:'px',importer:null});
  // fromSource maps a pixel to the venue frame (row-major 4x4)
  const m=f.fromSource,apply=(x:number,y:number)=>[m[0]!*x+m[1]!*y+m[3]!,m[4]!*x+m[5]!*y+m[7]!];
  const q=apply(350,330);expect(q[0]).toBeCloseTo(3,9);expect(q[1]).toBeCloseTo(3,9);
 });
});
