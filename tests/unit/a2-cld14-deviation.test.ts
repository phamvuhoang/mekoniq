// CLD14 measuring aid: `a2-cld14-deviation.mjs` as a child process on the shipped mock teach sample (WEB25). Replayed on the platform that recorded it, every tick is compared and
// every difference is zero; an existing output directory is refused before anything runs.
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {afterAll,expect,test} from 'vitest';

const ROOT=resolve(__dirname,'../..'),dir=mkdtempSync(join(tmpdir(),'cld14-deviation-')),record=join(ROOT,'apps/lab/public/samples/arm-teach-replay/record');
const cli=(...a:string[])=>spawnSync(process.execPath,[join(ROOT,'scripts/a2-cld14-deviation.mjs'),...a],{cwd:ROOT,encoding:'utf8',timeout:120000});
afterAll(()=>rmSync(dir,{recursive:true,force:true}));

test('the same platform replays the sample with zero difference at every tick',()=>{
 const out=join(dir,'same'),r=cli('--record',record,'--out',out,'--source','a'.repeat(40));expect(r.status,r.stderr).toBe(0);
 const s=JSON.parse(readFileSync(join(out,'summary.json'),'utf8')),rows=readFileSync(join(out,'deviation.ndjson'),'utf8').trim().split('\n').map(l=>JSON.parse(l));
 expect(s).toMatchObject({accepted:false,compared:{dq:'tickMean',dqRadS:'observation'},ticksCompared:s.record.ticks,stateDigestEqual:true,firstDiscreteDifference:null,replay:{mode:'tolerance',match:true,dqCompared:'tickMean'}});
 expect(s.max.dqTickMeanRadS).toHaveLength(6);
 expect(rows.map(r=>r.tick)).toEqual(Array.from({length:s.record.ticks},(_,i)=>i+1));
 expect(rows.every(r=>[...r.qRad,...r.dqTickMeanRadS,...r.dqRadS,r.gripperM].every(v=>v===0)&&r.heldPropIdsEqual&&r.collisionIdsEqual&&r.propsEqual)).toBe(true);
},150000);

test('an existing output directory is refused',()=>{expect(cli('--record',record,'--out',dir).status).toBe(2);});
