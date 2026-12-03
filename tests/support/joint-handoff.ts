import type {RunReport} from '../../packages/lab-runtime/src/v2/report';
import type {LabWorldSceneV1} from '../../packages/lab-runtime/src/v2/navigation2d/contracts';
import type {WorldEvidenceRecord} from '../../packages/contracts/generated/navigation2d';
import {openCell,cellUntil,cellCampaign} from './mujoco-cell';
/** One full MJ-CELL-BV01 run, closed and read back from disk. The joint path is only observed. */
export async function runJointNominal(seed:number=cellCampaign.nominalSeeds[0]!):Promise<{report:RunReport;records:WorldEvidenceRecord[];scene:LabWorldSceneV1;complete:boolean;issues:string[];directory:string}>{
 const h=await openCell(seed,'joint');let report!:RunReport;
 try{await h.run.start();await cellUntil(h.run,()=>false,cellCampaign.maxTicks,50);({report}=await h.save('joint'));}
 finally{await h.run.close();}
 // after the finally, so a leftover never replaces the error of a failed run
 const left=h.processes.processes();if(left.length)throw Error(`JOINT_RUN_PROCESSES_LEFT ${JSON.stringify(left)}`);
 const {records,scene,complete,issues}=await h.readback();
 return {report,records,scene,complete,issues,directory:h.directory};
}
