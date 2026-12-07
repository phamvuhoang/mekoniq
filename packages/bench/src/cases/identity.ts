// Identity cases (KID, contracts §6.2; spec B1 §7.2), read-only (K07a): KID02–KID05 judge what `scan` read before any write (trace.scan) against the kit and the
// description summary of each axis (trace.descriptions, the DescriptionSummary of scripts/describe-device.py). A script of zero ticks: nothing is sent, no torque.
// KID01 (host), KID06 (inputs) and KID07 (sensor ports, RS232 level) are not here. evaluate() is a pure function of (trace, kit): readback re-runs it.
import {readFileSync} from 'node:fs';
import {dirname,isAbsolute,join,relative} from 'node:path';
import type {DescriptionSummary} from '../../../lab-runtime/src/engineering/catalog';
import type {BenchKitV1} from '../contracts';
import {freezeCases,type BenchCase,type CaseTrace,type CaseVerdict,type ScanSlave} from './types';

type Axis=BenchKitV1['axes'][number];
/** Visible strings `scan` reads for KID02: software (firmware), hardware version, device name. */
export const IDENTITY_STRINGS=['100A:00','1009:00','1008:00'];
/** Relied on by every kit beyond its own PDO entries and SDO writes: supported modes, quick-stop option, statusword, position. */
const ALWAYS=['6502:00','605A:00','6041:00','6064:00'];
const up=(o:string)=>o.toUpperCase();
export const reliedObjects=(a:Axis)=>[...new Set([...a.pdo.rx,...a.pdo.tx,...a.sdoWrites.map(w=>w.object),...(a.watchdogRead?[a.watchdogRead.object]:[]),...ALWAYS].map(up))];
/** What `scan` must read for the identity cases on this kit (startBenchSession(w, objects, {strings, scanOnly: true})). */
export const identityScan=(kit:BenchKitV1)=>({objects:[...new Set(['603F:00',...kit.axes.flatMap(reliedObjects)])].sort(),strings:IDENTITY_STRINGS});
/** 6502h bits, the table of scripts/describe-device.py. */
const MODE_BIT:Record<string,number>={pp:0,pv:2,pt:3,hm:5,csp:7,csv:8,cst:9};
const num=(x:string|number)=>typeof x==='number'?x:x.trim()?Number(x):NaN;   // '0x53494D00', '1' or 1; anything else is NaN and never equal
const hex=(v:number)=>`0x${v.toString(16).toUpperCase().padStart(8,'0')}`;

/** The simulated kit's summary (simSlave.descriptionSummary, relative to the kit file) for every axis; {} when the kit names none. Real kits take theirs from the catalog. */
export function simDescriptions(kit:BenchKitV1,kitPath:string):Record<string,DescriptionSummary>{
 const rel=kit.simSlave?.descriptionSummary;
 if(rel===undefined)return {};
 const base=dirname(kitPath),full=typeof rel==='string'&&rel&&!isAbsolute(rel)?join(base,rel):'',back=full&&relative(base,full);
 if(!back||back.startsWith('..')||isAbsolute(back))throw Object.assign(new Error(`DESCRIPTION_SUMMARY_PATH ${String(rel)}`),{code:'DESCRIPTION_SUMMARY_PATH'});
 const d=JSON.parse(readFileSync(full,'utf8')) as DescriptionSummary;
 return Object.fromEntries(kit.axes.map(a=>[a.axisId,d]));
}

// a failed verdict keeps what was read (P7: a firmware row is contradicted only with the firmware KID02 read for that device)
const seen=(o?:Record<string,string>)=>o&&Object.keys(o).length?{observed:o}:{};
const verdict=(failed:string[],missing:string[],observed?:Record<string,string>):CaseVerdict=>failed.length?{status:'failed',reason:failed[0]!,measurements:[],...seen(observed)}
 :missing.length?{status:'not_run',reason:missing[0]!,measurements:[]}:{status:'tested',reason:null,measurements:[],...observed?{observed}:{}};
/** A read-only case: every kit axis with the slave found at its position and its summary; problems are collected, a contradiction wins over a missing read. */
type Out={failed:string[];missing:string[];observed:Record<string,string>};
function idCase(id:string,needsDescription:boolean,judge:(a:Axis,s:ScanSlave,d:DescriptionSummary|undefined,out:Out,t:CaseTrace,kit:BenchKitV1)=>void,finish?:(out:Out)=>void):BenchCase{
 return {id,needsTorque:false,requires:[],script:()=>({ticks:0,commandsAt:()=>[]}),evaluate(t,kit){
  if(!t.scan)return verdict([],['SCAN_NOT_RECORDED']);
  const out={failed:[] as string[],missing:[] as string[],observed:{} as Record<string,string>};
  for(const a of kit.axes){
   const s=t.scan.slaves.find(x=>x.position===a.slavePosition),d=t.descriptions?.[a.axisId];
   if(!s){out.failed.push(`SLAVE_MISSING ${a.axisId} at position ${a.slavePosition}`);continue;}
   if(needsDescription&&!d){out.missing.push(`DESCRIPTION_SUMMARY_MISSING ${a.axisId}`);continue;}
   judge(a,s,d,out,t,kit);
  }
  finish?.(out);
  return verdict(out.failed,out.missing,out.observed);
 }};
}

/** Why `o` was not read on `s`, for a reason: ' (<code> <detail>)' when the slave refused the read (P7), '' when it was not asked. */
const why=(s:ScanSlave,o:string)=>s.readErrors?.[o]?` (${s.readErrors[o]})`:'';
/** P7: where KID02 files an axis's firmware: /devices/<drive device id> of the kit's electrical design (the R5 checklist path), or /axes/<axisId> when the kit names no
 * design (an axis id is never passed off as a device id). A kit with a design and no map in the trace is not judged; an axis the design does not have fails. */
const firmwarePath=(a:Axis,t:CaseTrace,kit:BenchKitV1,out:{failed:string[];missing:string[]}):string|null=>{
 if(!kit.electricalDesign)return `/axes/${a.axisId}`;
 if(!t.deviceIds){out.missing.push(`ELECTRICAL_DESIGN_NOT_LOADED ${a.axisId}`);return null;}
 const id=t.deviceIds[a.axisId];
 if(!id){out.failed.push(`AXIS_NOT_IN_ELECTRICAL_DESIGN ${a.axisId}`);return null;}
 return `/devices/${id}`;
};
/** Slave count and order; vendor, product and revision against the kit's `expect` and the summary; a serial on every slave, none twice; the firmware string (observed
 * under the electrical design's device id; two axes of one drive must read the same firmware). */
const BUS_WIDE=/^(SLAVE_COUNT|SERIAL_DUPLICATE|SLAVE_MISSING)/;
const KID02=idCase('KID02',true,(a,s,d,out,t,kit)=>{
 const f=out.failed;
 if(a===kit.axes[0]){
  if(t.scan!.slaves.length!==kit.axes.length)f.push(`SLAVE_COUNT ${t.scan!.slaves.length} on the bus, ${kit.axes.length} in the kit`);
  if(new Set(t.scan!.slaves.map(x=>x.serial)).size!==t.scan!.slaves.length)f.push('SERIAL_DUPLICATE');
 }
 const before=f.length;
 if(s.axisId!==a.axisId)f.push(`SLAVE_ORDER ${a.axisId} at position ${a.slavePosition}`);
 for(const k of ['vendorId','productCode','revision'] as const)if(a.expect[k]!==null&&num(s[k])!==num(a.expect[k]))f.push(`IDENTITY_MISMATCH ${a.axisId} ${k}`);
 for(const k of ['vendorId','productCode','revision'] as const)if(num(s[k])!==num(d![k]))f.push(`DESCRIPTION_MISMATCH ${a.axisId} ${k}`);
 if(!s.serial)f.push(`SERIAL_MISSING ${a.axisId}`);
 const fw=s.strings?.['100A:00'],path=firmwarePath(a,t,kit,out);
 if(!fw)out.missing.push(`FIRMWARE_NOT_READ ${a.axisId}${why(s,'100A:00')}`);
 else if(path&&out.observed[path]!==undefined&&out.observed[path]!==fw)f.push(`FIRMWARE_CONFLICT ${path.slice('/devices/'.length)}`);
 else if(path)out.observed[path]=fw;
 // review cbc3b36b: the device's own judgement for its checklist row: contradicted by a failure of one of its axes; confirmed only when every axis of it read clean
 if(!path?.startsWith('/devices/'))return;   // a checklist row exists only for a device of the design
 const r=`${path}#result`;
 if(f.length>before&&f.slice(before).some(x=>!BUS_WIDE.test(x)))out.observed[r]='contradicted';
 else if(!fw)out.observed[r]=out.observed[r]==='contradicted'?'contradicted':'not_measured';
 else out.observed[r]??='confirmed';
},out=>{   // a bus-wide failure (count, a missing slave, a serial twice) judges no device
 if(out.failed.some(x=>BUS_WIDE.test(x)))for(const k of Object.keys(out.observed))if(k.endsWith('#result'))delete out.observed[k];
});

/** Every object the kit relies on was read on the bus and is in the summary with the access and PDO mapping the kit uses it for. */
const KID03=idCase('KID03',true,(a,s,d,out)=>{
 const desc=new Map(d!.objects.map(o=>[`${up(o.index)}:${o.subindex.toString(16).toUpperCase().padStart(2,'0')}`,o]));
 const rx=new Set(a.pdo.rx.map(up)),tx=new Set(a.pdo.tx.map(up)),sdo=new Set(a.sdoWrites.map(w=>up(w.object)));
 for(const o of reliedObjects(a)){
  const e=desc.get(o);
  if(!Object.hasOwn(s.objects,o))out.missing.push(`OBJECT_NOT_READ ${a.axisId} ${o}${why(s,o)}`);
  if(!e){out.failed.push(`OBJECT_NOT_IN_DESCRIPTION ${a.axisId} ${o}`);continue;}
  if(a.watchdogRead&&o===up(a.watchdogRead.object)&&Object.hasOwn(s.objects,o)){
   out.observed[`/watchdog/${a.axisId}/${o}`]=String(s.objects[o]);
  }
  if(rx.has(o)&&(!e.pdoMappable||e.access==='ro'))out.failed.push(`RX_NOT_MAPPABLE ${a.axisId} ${o}`);
  if(tx.has(o)&&!e.pdoMappable)out.failed.push(`TX_NOT_MAPPABLE ${a.axisId} ${o}`);
  if(sdo.has(o)&&e.access==='ro')out.failed.push(`SDO_NOT_WRITABLE ${a.axisId} ${o}`);
 }
});

/** The PDO maps the slave booted with (read by scan before any write), and whether configure must remap them to the kit's: an observation, never a failure. */
const KID04=idCase('KID04',false,(a,s,_d,out)=>{
 if(!Array.isArray(s.rxPdo)||!Array.isArray(s.txPdo)){   // P7: the map object scan could not read, and why
  const o=Object.keys(s.readErrors??{}).find(k=>/^1[6A]00:/.test(k));
  out.failed.push(`PDO_SNAPSHOT_MISSING ${a.axisId}${o?` ${o}${why(s,o)}`:''}`);return;}
 const same=(x:string[],y:string[])=>x.join()===y.map(up).join();
 out.observed[`/pdo/${a.axisId}/default`]=`rx ${s.rxPdo.join(',')}; tx ${s.txPdo.join(',')}`;
 out.observed[`/pdo/${a.axisId}/remapNeeded`]=String(!same(s.rxPdo,a.pdo.rx)||!same(s.txPdo,a.pdo.tx));
});

/** 6502h read on the bus supports the kit's bus.mode; so does the summary when there is one. */
const KID05=idCase('KID05',false,(a,s,d,out,_t,kit)=>{
 const v=s.objects['6502:00'],mode=kit.bus.mode;
 if(v===undefined){out.missing.push(`OBJECT_NOT_READ ${a.axisId} 6502:00`);return;}
 out.observed[`/modes/${a.axisId}`]=Object.keys(MODE_BIT).filter(m=>v>>MODE_BIT[m]!&1).join(',');
 if(!(v>>MODE_BIT[mode]!&1))out.failed.push(`MODE_NOT_SUPPORTED ${a.axisId} ${mode} (6502h ${hex(v)})`);
 if(d&&!d.supportedModes.includes(mode))out.failed.push(`DESCRIPTION_MODE_MISSING ${a.axisId} ${mode}`);
});

export const IDENTITY_CASES:readonly BenchCase[]=freezeCases([KID02,KID03,KID04,KID05]);   // frozen with its requires and reads: no code can add, drop or edit a case
