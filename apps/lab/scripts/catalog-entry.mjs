// One place that writes public/samples/catalog.json (SV0 plan P6, spec SV-12): a rebuilt sample replaces its own entry where it
// stands and a new one goes last, so rebuilding one sample (WEB25 after every re-pin) never reorders the catalog.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';

/** Replaces the entry with the same id in place, or appends it. */
export const upsertCatalogEntry=(catalog,entry)=>catalog.some(e=>e.id===entry.id)?catalog.map(e=>e.id===entry.id?entry:e):[...catalog,entry];
/** Reads the catalog ([] when it does not exist yet), upserts each entry in order, and writes it back as the builders always did. */
export async function writeCatalogEntries(catalogPath,entries){
 let catalog=[];
 try{catalog=JSON.parse(await readFile(catalogPath,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
 for(const e of entries)catalog=upsertCatalogEntry(catalog,e);
 await mkdir(dirname(catalogPath),{recursive:true});
 await writeFile(catalogPath,JSON.stringify(catalog,null,2)+'\n');
}
