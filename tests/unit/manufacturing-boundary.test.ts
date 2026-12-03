import {expect,test} from 'vitest';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';

const walk=(d:string):string[]=>readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(d,e.name)):e.name.endsWith('.ts')?[join(d,e.name)]:[]);

test('nothing the runtime ships imports the manufacturing package',()=>{
 const offenders=walk('packages/lab-runtime/src').filter(f=>!f.includes('engineering/manufacturing/'))
  .filter(f=>/(from\s+|import\()\s*['"][^'"]*manufacturing\//.test(readFileSync(f,'utf8')));
 expect(offenders).toEqual([]);
 expect(readFileSync('scripts/export-lab-runtime.mjs','utf8')).not.toMatch(/manufacturing/);
});
