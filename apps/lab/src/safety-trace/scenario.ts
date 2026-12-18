// SV-19 and §5.7: the definition digest of one campaign case, and the closed table of catalogs with their runner in source.
import {hashJson} from '../twin/hash';
import type {Catalog} from './types';

type Campaign={cases:{id:string;repeatOf?:string}[]}&Record<string,unknown>;
/** hashJson({context, case[, repeatOf]}): context is the campaign without note and cases; a repeated case also hashes the case it repeats. */
export function caseDefinitionDigest(campaign:Campaign,caseId:string):string{
 const {note:_n,cases,...context}=campaign,c=cases.find(x=>x.id===caseId);
 if(!c)throw new Error(`CASE_UNKNOWN:${caseId}`);
 return hashJson({context,case:c,...(c.repeatOf?{repeatOf:cases.find(x=>x.id===c.repeatOf)}:{})});
}
/** Closed table (D5): stop-v1 has a summary with per-case reports; fault-v1 has none in Git. */
export const CATALOGS:Record<Catalog,{runner:'runner_in_source';summary:boolean;path:string}>={
 'stop-v1':{runner:'runner_in_source',summary:true,path:'robotics/simulation-mujoco/campaigns/stop-v1.json'},
 'fault-v1':{runner:'runner_in_source',summary:false,path:'robotics/simulation-mujoco/campaigns/fault-v1.json'},
};
export const runnerOf=(catalog:string):{runnable:'runner_in_source'}|{runnable:'no_runner';code:'CATALOG_RUNNER_MISSING'}=>
 Object.hasOwn(CATALOGS,catalog)?{runnable:'runner_in_source'}:{runnable:'no_runner',code:'CATALOG_RUNNER_MISSING'};
