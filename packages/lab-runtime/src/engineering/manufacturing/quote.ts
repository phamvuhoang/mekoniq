// R7.1 configured quote (spec 5.5): options → BOM delta → dated prices → labour → overhead and margin rules → validity. No default price and no currency conversion:
// one line without a usable price makes every total null. Prices are the ones frozen in the candidate's BOM or written in the options file, never the live catalog.
// ponytail: VND only (zero minor digits); add an ISO 4217 minor-digit table when a quote in another currency is real.
import {LIMIT} from '../electrical/documents';
import {cmp,problem,sealMfg,type ConfigOptionsV1,type EbomLine,type MbomPlanV1,type OptionAdd,type Problem,type QuotePolicyV1,type QuoteLineProblem,type QuoteV1} from './contracts';
import {subassembliesOf} from './mbom';

type Delta=QuoteV1['delta'];
const addDays=(iso:string,days:number)=>{const [y,m,d]=iso.split('-').map(Number);return new Date(Date.UTC(y!,m!-1,d!+days)).toISOString().slice(0,10);};
// float noise (100000*1.1 = 110000.00000000001) must not push a rounding up or a .5 rounding by a step
const exact=(x:number)=>Number(x.toFixed(6));
const md=(s:string)=>s.replace(/\|/g,'\\|').replace(/\r?\n/g,' ');

export function configureEbom(base:readonly EbomLine[],options:ConfigOptionsV1|null,selected:readonly string[],mbom:MbomPlanV1):{lines:EbomLine[];added:OptionAdd[];delta:Delta;problems:Problem[]}{
 const problems:Problem[]=[],bad=(path:string,d:string)=>problems.push(problem('OPTION_INVALID',path,d));
 const lines=new Map(base.map(l=>[l.ebomLineId,{...l,instanceIds:[...l.instanceIds]}])),subs=new Set(subassembliesOf(mbom).map(s=>s.id)),added:OptionAdd[]=[];
 selected.forEach((id,k)=>{if(selected.indexOf(id)!==k)bad('/options',`option ${id} is selected twice`);});
 for(const id of new Set(selected)){
  const o=options?.options.find(x=>x.id===id);
  if(!o){bad('/options',`option ${id} is not in the options file`);continue;}
  o.remove.forEach((r,i)=>{const l=lines.get(r.ebomLineId);
   if(!l)bad(`/options/${id}/remove/${i}`,`${r.ebomLineId} is not in the configuration`);
   else if(r.qty>l.qty)bad(`/options/${id}/remove/${i}`,`removes ${r.qty} of ${r.ebomLineId} but there are ${l.qty}`);
   else if((l.qty-=r.qty)===0)lines.delete(r.ebomLineId);});
  o.add.forEach((a,i)=>{
   if(!subs.has(a.mbomSubassembly))return bad(`/options/${id}/add/${i}`,`sub-assembly ${a.mbomSubassembly} is not in the MBOM`);
   const key=`opt/${id}/${a.componentId}`,have=lines.get(key);added.push(a);
   if(have)have.qty+=a.qty;
   else lines.set(key,{ebomLineId:key,origin:'option',partNumber:null,componentId:a.componentId,componentDigest:a.componentDigest,kind:'buy',qty:a.qty,
    price:a.price?{amount:a.price.amount,currency:a.price.currency,quotedOn:a.price.quotedOn}:null,instanceIds:[],realises:null});
  });
 }
 if(problems.length)return {lines:[],added:[],delta:{added:[],removed:[]},problems};
 const before=new Map(base.map(l=>[l.ebomLineId,l.qty])),delta:Delta={added:[],removed:[]};
 for(const [id,l] of lines){const q=before.get(id)??0;if(l.qty>q)delta.added.push({ebomLineId:id,qty:l.qty-q});}
 for(const [id,q] of before){const now=lines.get(id)?.qty??0;if(now<q)delta.removed.push({ebomLineId:id,qty:q-now});}
 delta.added.sort((a,b)=>cmp(a.ebomLineId,b.ebomLineId));delta.removed.sort((a,b)=>cmp(a.ebomLineId,b.ebomLineId));
 return {lines:[...lines.values()].sort((a,b)=>cmp(a.ebomLineId,b.ebomLineId)),added,delta,problems};
}

export function priceQuote(input:{lines:readonly EbomLine[];added:readonly OptionAdd[];delta:Delta;mbom:MbomPlanV1;policy:QuotePolicyV1;date:string;candidateManifestSha256:string;options:readonly string[]}):QuoteV1{
 const {policy,date}=input;
 const lines=input.lines.map(l=>{
  const p=l.price,problem:QuoteLineProblem|null=!p?'PRICE_MISSING':p.currency!==policy.currency||!Number.isInteger(p.amount)?'CURRENCY_MISMATCH':addDays(p.quotedOn,policy.maxQuoteAgeDays)<date?'QUOTE_STALE':null;
  return {ebomLineId:l.ebomLineId,qty:l.qty,unitPrice:p,problem};
 });
 const missingLineIds=lines.filter(l=>l.problem==='PRICE_MISSING'||l.problem==='CURRENCY_MISMATCH').map(l=>l.ebomLineId);
 const minutes=subassembliesOf(input.mbom).flatMap(s=>s.steps).reduce((n,s)=>n+s.labourMinutes.value,0);
 const labour=Math.round(minutes*policy.labourPerHour.value/60);
 let materials:number|null=null,cost:number|null=null,price:number|null=null,validUntil:string|null=null;
 if(!missingLineIds.length&&lines.length){
  materials=lines.reduce((n,l)=>n+l.unitPrice!.amount*l.qty,0);
  cost=materials+labour+Math.round(exact(policy.overheadFraction.value*(materials+labour)));
  price=Math.ceil(exact(cost*(1+policy.marginFraction.value))/policy.roundTo)*policy.roundTo;
  const oldest=lines.map(l=>l.unitPrice!.quotedOn).sort()[0]!,a=addDays(oldest,policy.maxQuoteAgeDays),b=addDays(date,policy.validityDays);
  validUntil=a<b?a:b;
 }
 const status=missingLineIds.length||!lines.length?'incomplete':lines.some(l=>l.problem==='QUOTE_STALE')?'stale':'firm';
 return sealMfg<QuoteV1>({schemaVersion:1,documentType:'manufacturing-quote',date,currency:policy.currency,configuration:{candidateManifestSha256:input.candidateManifestSha256,options:[...input.options]},
  delta:input.delta,lines,materials,labour,cost,price,validUntil,status,missingLineIds});
}

const money=(n:number|null)=>n===null?'—':`${n.toLocaleString('en-US')} VND`;
export const renderQuoteMarkdown=(q:QuoteV1)=>[LIMIT,'',`# Báo giá theo cấu hình / Configured quote — ${q.date}`,'',
 `Trạng thái / Status: **${q.status}**. Tùy chọn / Options: ${q.configuration.options.length?q.configuration.options.join(', '):'none'}.`,'',
 '| | VND |','|---|---|',`| Vật tư / Materials | ${money(q.materials)} |`,`| Công / Labour | ${money(q.labour)} |`,`| Giá vốn / Cost | ${money(q.cost)} |`,`| Giá chào / Price | ${money(q.price)} |`,
 `| Hiệu lực tới / Valid until | ${q.validUntil??'—'} |`,'',
 '## Chênh lệch so với cấu hình nền / Delta from the base configuration','',...(q.delta.added.length||q.delta.removed.length?[...q.delta.added.map(d=>`- + ${d.qty} \`${d.ebomLineId}\``),...q.delta.removed.map(d=>`- − ${d.qty} \`${d.ebomLineId}\``)]:['- none']),'',
 '## Dòng / Lines','','| EBOM | SL / Qty | Đơn giá / Unit price | Ngày báo giá / Quoted on | Vấn đề / Problem |','|---|---|---|---|---|',
 ...q.lines.map(l=>`| \`${md(l.ebomLineId)}\` | ${l.qty} | ${l.unitPrice?`${l.unitPrice.amount} ${l.unitPrice.currency}`:'—'} | ${l.unitPrice?.quotedOn??'—'} | ${l.problem??''} |`),'',
 'Giá lấy từ BOM đã đóng băng trong gói ứng viên R5 (theo `componentDigest` và `quotedOn`) hoặc từ file tùy chọn; không có giá mặc định, không quy đổi tiền tệ. / Prices come from the BOM frozen in the R5 candidate package (by `componentDigest` and `quotedOn`) or from the options file; no default price, no currency conversion.','',LIMIT,''].join('\n');
