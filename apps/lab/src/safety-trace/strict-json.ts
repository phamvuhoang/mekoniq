// Strict JSON for every SV0 input (SV-18 steps 1 and 7, SV-17, P7). JSON.parse keeps the last of two equal keys, so a record could say
// "accepted": true and then "accepted": false and pass. Here a key twice in one object, compared after its escapes are decoded, is an error,
// even with equal values. Never throws: UTF-8 is checked (fatal), JSON.parse checks the syntax, then one pass over the now valid text
// tracks the keys of each open object. Strings are skipped as a whole, so brackets, commas or quotes inside them are not structure.
export type StrictJson={value:unknown}|{code:'JSON_NOT_UTF8'|'JSON_SYNTAX'|'JSON_DUPLICATE_KEY'};
const decoder=new TextDecoder('utf-8',{fatal:true});

/** True when one object of the valid JSON text has a key twice. Iterative, so deep nesting cannot overflow the stack. */
function duplicateKey(t:string):boolean{
 const open:(Set<string>|null)[]=[];let wantKey=false;
 for(let i=0;i<t.length;i++){const c=t[i];
  if(c==='"'){let j=i+1;while(t[j]!=='"')j+=t[j]==='\\'?2:1;
   if(wantKey){const k=JSON.parse(t.slice(i,j+1)) as string,keys=open[open.length-1]!;if(keys.has(k))return true;keys.add(k);wantKey=false;}
   i=j;}
  else if(c==='{'){open.push(new Set());wantKey=true;}
  else if(c==='['){open.push(null);}
  else if(c==='}'||c===']')open.pop();
  else if(c===',')wantKey=open[open.length-1] instanceof Set;
 }
 return false;
}
export function strictJson(input:Uint8Array|string):StrictJson{
 let text:string;
 try{text=typeof input==='string'?input:decoder.decode(input);}catch{return {code:'JSON_NOT_UTF8'};}
 let value:unknown;
 try{value=JSON.parse(text);}catch{return {code:'JSON_SYNTAX'};}
 return duplicateKey(text)?{code:'JSON_DUPLICATE_KEY'}:{value};
}
