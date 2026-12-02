// CLD06 re-scored in R6 (scripts/cloud-run-qualification.mjs R6_CLD06): reads the R5 supplement and its R5 record bytes, writes the re-score once, then reads it back.
//   node scripts/record-r6-cld06.mjs <R5 supplement dir (extracted, with physics/)> <R5 qualification.json> <out .json>
import {readFileSync,writeFileSync} from 'node:fs';
import {boundedEvidenceRead} from './r2b-readback.mjs';
import {checkedSupplementFiles,rescoreCld06,checkCld06Rescore} from './cloud-run-qualification.mjs';
const [dir,record,out]=process.argv.slice(2);
if(!dir||!record||!out){console.error('usage: record-r6-cld06.mjs <supplement dir> <r5 qualification.json> <out.json>');process.exit(2);}
const read=p=>boundedEvidenceRead(dir,p),r5=readFileSync(record),{files,issues}=checkedSupplementFiles(read,r5);
if(issues.length){console.error(issues.join('\n'));process.exit(1);}
const v=rescoreCld06(JSON.parse(r5),r5,files,read('checksums.json')),bytes=JSON.stringify(v,null,1)+'\n';
writeFileSync(out,bytes,{flag:'wx'});
const back=checkCld06Rescore(read,r5,readFileSync(out));
console.log(JSON.stringify({out,status:v.cld06.status,peak10:v.cld06.comparison.peakDecelerationMps2,peak5:v.diagnostic.peakDecelerationMps2,readback:back}));
process.exit(back.length?1:0);
