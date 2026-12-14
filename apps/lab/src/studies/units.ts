// The closed unit table of engineering studies (ES-20). `dim` is mass, length, time, current, angle.
// The angle axis tells rad and deg apart from a plain ratio; N·m is −1 on it, so an energy unit is not a torque.
export type Dim=readonly [mass:number,length:number,time:number,current:number,angle:number];
export const DIMENSIONLESS:Dim=[0,0,0,0,0];
const u=(factor:number,...dim:[number,number,number,number,number])=>({factor,dim:dim as Dim});
// No prototype: a unit string comes from a file, and 'toString' must not be a unit.
export const UNITS:Readonly<Record<string,{factor:number;dim:Dim}>>=Object.assign(Object.create(null),{
 '1':{factor:1,dim:DIMENSIONLESS},kg:u(1,1,0,0,0,0),m:u(1,0,1,0,0,0),mm:u(0.001,0,1,0,0,0),s:u(1,0,0,1,0,0),h:u(3600,0,0,1,0,0),
 A:u(1,0,0,0,1,0),V:u(1,1,2,-3,-1,0),Ah:u(3600,0,0,1,1,0),W:u(1,1,2,-3,0,0),Wh:u(3600,1,2,-2,0,0),
 N:u(1,1,1,-2,0,0),'N·m':u(1,1,2,-2,0,-1),'m/s':u(1,0,1,-1,0,0),'m/s²':u(1,0,1,-2,0,0),
 rad:u(1,0,0,0,0,1),deg:u(Math.PI/180,0,0,0,0,1)});
export const sameDim=(a:Dim,b:Dim)=>a.every((x,i)=>x===b[i]);
const AXES=['M','L','T','I','angle'];
export const dimText=(d:Dim)=>d.map((x,i)=>x===0?'':x===1?AXES[i]!:`${AXES[i]}^${x}`).filter(Boolean).join('·')||'1';
export function convert(value:number,from:string,to:string):number{
 const a=UNITS[from],b=UNITS[to];
 if(!a||!b)throw new Error(`UNIT_UNKNOWN:${a?to:from}`);
 if(!sameDim(a.dim,b.dim))throw new Error(`UNIT_DIMENSION_MISMATCH:${from}->${to}`);
 return value*a.factor/b.factor;
}
