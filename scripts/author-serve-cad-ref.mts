// Writes robotics/manufacturing/fixtures/serve-cad-ref-v1.json from the Serve assembly (R7.1 spec 4.1). --check compares bytes instead and exits 1 when they differ.
//   pnpm exec tsx scripts/author-serve-cad-ref.mts [--check]
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {serveReferenceTree} from '../packages/lab-runtime/src/engineering/manufacturing/cad-tree';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),out=join(root,'robotics/manufacturing/fixtures/serve-cad-ref-v1.json');
const text=JSON.stringify(await serveReferenceTree(root),null,2)+'\n';
if(process.argv.includes('--check')){
 const have=await readFile(out,'utf8').catch(()=>null);
 if(have!==text){console.error(`DIFFERS ${out}`);process.exit(1);}
 console.log('reference CAD tree matches the assembly');
}else{await mkdir(dirname(out),{recursive:true});await writeFile(out,text);console.log(`wrote ${out}`);}
