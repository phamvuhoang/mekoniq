import {expect,test} from 'vitest';
import {spawnSync} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,symlinkSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {importCad} from '../../packages/lab-runtime/src/engineering/manufacturing/cad-import';
import {digestsFor,manifestOf,tray} from '../support/cad';

const BASE='robotics/manufacturing/fixtures/serve-cad-ref-v1.json',sha=(s:string)=>createHash('sha256').update(s).digest('hex');
const cli=(...a:string[])=>spawnSync(process.execPath,['scripts/lab-manufacturing.mjs',...a],{encoding:'utf8'});
/** A folder with one STEP stand-in and a source script that would leave a marker if anything ran it. */
const folder=()=>{
 const t=mkdtempSync(join(tmpdir(),'cad-import-')),files=join(t,'files'),marker=join(t,'ran');mkdirSync(join(files,'cad'),{recursive:true});
 const step='step bytes\n',script=`#!/usr/bin/env python3\nopen(${JSON.stringify(marker)},'w')\n`;
 writeFileSync(join(files,'cad/tray.step'),step);writeFileSync(join(files,'cad/tray.py'),script,{mode:0o755});
 const manifest=manifestOf([{...tray,file:{...tray.file!,sha256:sha(step)},source:{path:'cad/tray.py',sha256:sha(script)}}],{id:'serve-cad-poc-v1'});
 writeFileSync(join(t,'manifest.json'),JSON.stringify(manifest));
 return {t,files,marker,manifest,args:['--base',BASE,'--manifest',join(t,'manifest.json'),'--files',files]};
};

test('the CLI writes the tree importCad builds, never runs the source script, and refuses an existing --out',()=>{
 const f=folder(),out=join(f.t,'tree.json'),r=cli('import-cad',...f.args,'--out',out);
 expect(r.status,r.stderr).toBe(0);expect(r.stdout).toContain('filled tray');expect(r.stdout).toContain('origin.kind=reference_from_assembly');
 const built=importCad(JSON.parse(readFileSync(BASE,'utf8')),f.manifest,digestsFor(f.manifest));if(!built.ok)throw new Error('refused');
 expect(readFileSync(out,'utf8')).toBe(JSON.stringify(built.tree,null,2)+'\n');
 expect(existsSync(f.marker)).toBe(false);// T-D22: a source script is hashed and never run
 const again=cli('import-cad',...f.args,'--out',out);expect(again.status).toBe(2);expect(again.stderr).toContain('REFUSED OUT_EXISTS');
},60_000);
test('review focus 2: a symlink out of --files is refused and nothing is written',()=>{
 const f=folder(),secret=join(f.t,'secret.step'),out=join(f.t,'tree.json');writeFileSync(secret,'step bytes\n');
 const link=join(f.files,'cad/tray.step');spawnSync('rm',[link]);symlinkSync(secret,link);
 const r=cli('import-cad',...f.args,'--out',out);expect(r.status).toBe(2);expect(r.stderr).toContain('REFUSED FILE_PATH_OUTSIDE cad/tray.step');expect(existsSync(out)).toBe(false);
},60_000);
test('review focus 2: a manifest path with .. is refused before any file is read',()=>{
 const f=folder(),out=join(f.t,'tree.json');writeFileSync(join(f.t,'manifest.json'),JSON.stringify(manifestOf([{...tray,source:{path:'../manifest.json',sha256:sha('x')}}],{id:'serve-cad-poc-v1'})));
 const r=cli('import-cad',...f.args,'--out',out);expect(r.status).toBe(2);expect(r.stderr).toContain('REFUSED FILE_PATH_OUTSIDE ../manifest.json');
},60_000);
test('a file that differs from the manifest is refused with its code',()=>{
 const f=folder();writeFileSync(join(f.files,'cad/tray.step'),'other\n');
 const r=cli('import-cad',...f.args,'--out',join(f.t,'tree.json'));expect(r.status).toBe(2);expect(r.stderr).toContain('REFUSED CAD_FILE_HASH_MISMATCH');
},60_000);
