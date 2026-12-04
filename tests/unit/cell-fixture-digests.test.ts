// JNT03 (A0/X0 spec §8): the four fixtures of T-D06 hash as they did on main 318a5cbf, before A0 (every file their manifest lists, blobs included, plus manifest.json).
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {expect,test} from 'vitest';
import baseline from '../fixtures/armtask/cell-fixture-digests.json';
const root=resolve('robotics/simulation-mujoco'),sha256=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
test('the baseline covers the four fixtures and every file their manifests list',()=>{
 expect(Object.keys(baseline).sort()).toEqual(['coffee-delivery-cell-v1','coffee-delivery-world-v1','pick-rig-v1','xarm6-g2-v1']);
 for(const [fixture,files] of Object.entries(baseline)){const m=JSON.parse(readFileSync(join(root,'fixtures',fixture,'manifest.json'),'utf8')) as {files:{path:string}[];blobs?:{sha256:string}[]};
  expect(Object.keys(files).sort(),fixture).toEqual([...m.files.map(f=>f.path),...(m.blobs??[]).map(b=>`blobs/${b.sha256}.stl`),'manifest.json'].sort());}
});
test('the four cell fixtures are byte for byte what they were before A0',()=>{for(const [fixture,files] of Object.entries(baseline))for(const [path,sha] of Object.entries(files))expect(sha256(readFileSync(join(root,'fixtures',fixture,path))),`${fixture}/${path}`).toBe(sha);});
