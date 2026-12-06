// Checklist closures (spec B1 §7.2): each R5 checklist row of the kit that a bench case can settle gets the case's answer; every other row stays not_measured.
import type {CaseVerdict} from './cases/types';
import type {BenchKitV1,BenchRecordV1} from './contracts';

/** Rule id -> the identity case that measures it. */
export const CLOSING_CASES:Readonly<Record<string,string>>={UNVERIFIED_FIRMWARE:'KID02',UNVERIFIED_BUS_EXPOSURE:'KID03'};
/** tested: confirmed; failed: contradicted (the device disagrees with its documents); anything else, or no case: not_measured. `observed` is what the case read at
 * that checklist path (CaseVerdict.observed). */
export function closuresFor(checks:{ruleId:string;path:string;detail:string}[],results:Map<string,CaseVerdict>,_kit:BenchKitV1):BenchRecordV1['closures']{
 return checks.map(({ruleId,path})=>{
  const caseId=Object.hasOwn(CLOSING_CASES,ruleId)?CLOSING_CASES[ruleId]!:null,v=caseId?results.get(caseId):undefined;
  // P7: a firmware row is settled only by what KID02 read for that device; a row it read nothing for (another device id, no design) stays not_measured
  const read=ruleId!=='UNVERIFIED_FIRMWARE'||v?.observed?.[path]!==undefined;
  const result=!read?'not_measured':v?.status==='tested'?'confirmed':v?.status==='failed'?'contradicted':'not_measured';
  return {ruleId,path,result,caseId,observed:result==='not_measured'?null:v?.observed?.[path]??null};
 });
}
