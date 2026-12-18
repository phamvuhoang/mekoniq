// Strict JSON for evidence readers. JSON.parse keeps the last of two equal keys, so `{"accepted":true,"accepted":false}` reads as accepted:false and a reader that checks the parsed value never sees the first one.
// This parser reads the same grammar as JSON.parse and returns the same values, and it refuses a document in which any object repeats a key (compared after the escapes are decoded, so "accepted" and "\u0061ccepted"
// are the same key, whatever the values and at any depth). It is a recursive descent parser over the characters of the text, not a pattern match: strings are delimited by scanning for the closing quote, and a
// quote, brace, comma or colon inside a string is data. Token validity (string escapes, control characters, number grammar) is decided by JSON.parse on the delimited token.
// Errors have one of three messages and are never TypeError or RangeError: JSON_SYNTAX, JSON_DUPLICATE_KEY, JSON_DEPTH (more than 64 nested arrays or objects; evidence documents are four deep).
const MAX_DEPTH=64,WHITESPACE=' \t\n\r',NUMBER_CHARS='+-.0123456789eE';
export function parseStrictJson(text){
 if(typeof text!=='string')throw Error('JSON_SYNTAX');
 let i=0;
 const syntax=()=>{throw Error('JSON_SYNTAX');};
 const skip=()=>{while(i<text.length&&WHITESPACE.includes(text[i]))i++;};
 const token=(end)=>{const t=text.slice(i,end);i=end;try{return JSON.parse(t);}catch{return syntax();}};
 const string=()=>{ // text[i] is the opening quote
  let j=i+1;
  for(;;){if(j>=text.length)syntax();const c=text[j];if(c==='"')break;j+=c==='\\'?2:1;}
  return token(j+1);
 };
 const number=()=>{let j=i;while(j<text.length&&NUMBER_CHARS.includes(text[j]))j++;const v=token(j);if(typeof v!=='number')syntax();return v;};
 const literal=(word,value)=>{if(!text.startsWith(word,i))syntax();i+=word.length;return value;};
 const own=(o,k,v)=>Object.defineProperty(o,k,{value:v,enumerable:true,writable:true,configurable:true}); // an own "__proto__" key stays data
 const value=depth=>{
  skip();
  const c=text[i];
  if(c==='{'||c==='['){
   if(depth>=MAX_DEPTH)throw Error('JSON_DEPTH');
   i++;skip();
   const close=c==='{'?'}':']',out=c==='{'?{}:[],keys=new Set();
   if(text[i]===close){i++;return out;}
   for(;;){
    skip();
    if(c==='{'){
     if(text[i]!=='"')syntax();
     const k=string();if(keys.has(k))throw Error('JSON_DUPLICATE_KEY');keys.add(k);
     skip();if(text[i]!==':')syntax();i++;
     own(out,k,value(depth+1));
    }else out.push(value(depth+1));
    skip();
    if(text[i]===','){i++;continue;}
    if(text[i]===close){i++;return out;}
    return syntax();
   }
  }
  if(c==='"')return string();
  if(c==='t')return literal('true',true);
  if(c==='f')return literal('false',false);
  if(c==='n')return literal('null',null);
  if(c!==undefined&&(c==='-'||(c>='0'&&c<='9')))return number();
  return syntax();
 };
 const result=value(0);
 skip();
 if(i!==text.length)syntax();
 return result;
}
