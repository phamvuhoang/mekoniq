import {afterEach,expect,test} from 'vitest';
import {mkdtemp,rm,readFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openTeachRecord,readTeachRecord,stateDigestOf,type TeachTick} from '../../packages/lab-runtime/src/v2/armtask/teach-record';
const dirs:string[]=[],q=[0,0,0,0,0,0],digest='a'.repeat(64);
afterEach(async()=>{for(const d of dirs.splice(0))await rm(d,{recursive:true,force:true});});
async function create(maxBytes=65536){const d=await mkdtemp(join(tmpdir(),'teach-chunks-'));dirs.push(d);
 const recorder=await openTeachRecord(d,{runId:'a',scenario:{id:'ARM-TEACH01',revision:1,hash:digest},seed:42,fixture:{id:'arm-cell-v1',revision:1},policyDigest:digest,sceneDigest:digest,plant:{id:'mock_arm',engineVersion:null},platform:'test'}, {q,gripperOpeningM:.09,props:[]},{maxBytes,chunkTicks:2});return {d,recorder};}
const row=(tick:number):TeachTick=>({tick,targets:{q,gripperOpeningM:.09},command:null,placements:[],state:{q,dq:q,dqBasis:'derived',heldPropIds:[],collisionIds:[],props:[],gripperOpeningM:.09}});
test('a sealed chunk stays immutable; a missing chunk fails disk readback',async()=>{const {d,recorder}=await create();
 await recorder.append(row(1));await recorder.append(row(2));const first=await readFile(join(d,'ticks-000001.ndjson.gz'));await recorder.append(row(3));await recorder.close('RUN_CANCELLED');
 const r=await readTeachRecord(d);expect(r.manifest.coverage).toEqual({firstTick:1,lastTick:3,complete:true});expect(r.ticks).toHaveLength(3);expect(r.manifest.stateDigest).toBe(stateDigestOf(r.ticks.map(t=>t.state)));
 expect(await readFile(join(d,r.manifest.chunks[0]!.path))).toEqual(first);await unlink(join(d,r.manifest.chunks[0]!.path));await expect(readTeachRecord(d)).rejects.toThrow('TRACE_CHUNK_MISSING');
});
test('an exhausted quota seals a readable incomplete prefix',async()=>{const {d,recorder}=await create(4096);
 await expect((async()=>{for(let i=1;i<=500;i++)await recorder.append(row(i));})()).rejects.toThrow('TRACE_QUOTA_EXCEEDED');await recorder.close('TRACE_QUOTA_EXCEEDED');
 await expect(readTeachRecord(d)).rejects.toThrow('TEACH_RECORD_INCOMPLETE');expect((await readTeachRecord(d,{allowIncomplete:true})).manifest.coverage.complete).toBe(false);
});
test('a resealed imported tick with the wrong joint count is rejected before replay',async()=>{
 const {d,recorder}=await create();await recorder.append(row(1));const manifest=await recorder.close('RUN_CANCELLED'),chunk=manifest.chunks[0]!;
 const {gzipSync}=await import('node:zlib'),{createHash}=await import('node:crypto'),{writeFile}=await import('node:fs/promises');
 const bad=row(1);bad.targets={q:[0],gripperOpeningM:.08};const bytes=gzipSync(JSON.stringify(bad)+'\n');chunk.bytes=bytes.length;chunk.sha256=createHash('sha256').update(bytes).digest('hex');
 await writeFile(join(d,chunk.path),bytes);await writeFile(join(d,'manifest.json'),JSON.stringify(manifest));
 await expect(readTeachRecord(d)).rejects.toThrow('TEACH_RECORD_TICK_INVALID');
});
