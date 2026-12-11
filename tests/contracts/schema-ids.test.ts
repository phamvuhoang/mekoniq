import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {expect,test} from 'vitest';
// Every contract schema carries a unique $id: Python consumers register each schema under its file name and its $id (robotics/simulation-mujoco
// tests/test_compile.py), and the A2 schemas without one broke that loader (release chain 7525e01f-2, 06-r2a: KeyError '$id').
// The form is mekoniq.<name>.v<N> after the file name. Three older schemas keep the $id they shipped with: changing it would change what refers to them.
const dir='packages/contracts/schemas';
const LEGACY_IDS:Record<string,string>={'native-handoff-v1.schema.json':'native-handoff-v1.schema.json','physical-target-dossier-v1.schema.json':'https://mekoniq.app/schemas/physical-target-dossier-v1.schema.json','web-replay-package-v1.schema.json':'web-replay-package-v1.schema.json'};
const expected=(file:string)=>{if(Object.hasOwn(LEGACY_IDS,file))return LEGACY_IDS[file];const m=/^(.+?)(?:-v(\d+))?\.schema\.json$/.exec(file)!;return m[2]?`mekoniq.${m[1]}.v${m[2]}`:/^mekoniq\.[a-z0-9-]+\.v\d+$/;};
test('every contract schema has a unique $id of the form mekoniq.<name>.v<N> (three legacy ids kept as shipped)',()=>{
 const files=readdirSync(dir).filter(f=>f.endsWith('.schema.json')).sort(),ids=new Map<string,string>();
 expect(files.length).toBeGreaterThan(80);
 const wrong=[];for(const f of files){const id=JSON.parse(readFileSync(join(dir,f),'utf8')).$id,e=expected(f);
  if(typeof id!=='string'||(typeof e==='string'?id!==e:!e.test(id)))wrong.push(`${f}: ${id}`);
  if(typeof id==='string'){if(ids.has(id))wrong.push(`${f}: duplicate ${id} (${ids.get(id)})`);ids.set(id,f);}}
 expect(wrong).toEqual([]);
});
