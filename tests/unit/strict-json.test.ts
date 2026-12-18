// Strict JSON for evidence readers: JSON.parse silently keeps the last of two equal keys, so a reader that checks `accepted:false` after JSON.parse never sees a duplicate that put `accepted:true` first.
import {describe,expect,test} from 'vitest';
// @ts-expect-error plain ESM script
import {parseStrictJson} from '../../scripts/strict-json.mjs';

const fails=(text:string,code:string)=>{try{parseStrictJson(text);}catch(e){expect(e).not.toBeInstanceOf(TypeError);expect(e).not.toBeInstanceOf(RangeError);expect((e as Error).message).toBe(code);return;}throw new Error('parsed: '+text.slice(0,60));};

describe('strict JSON: same values as JSON.parse for every valid document',()=>{
 test.each(['null','true','false','0','-0','1.5e-7','"x"','"\\u00e9\\ud83d\\ude00 \\" \\\\ \\/"','[]','{}','[1,[2,[3]],{"a":[{"b":null}]}]','{"a":1,"b":{"a":2},"c":[{"a":3},{"a":4}]}',' \n\t\r{"a" : 1 , "b" :[ 1 , 2 ]}\n',
   '{"__proto__":1,"constructor":2}','{"a":"{\\"x\\":1,\\"x\\":2}","b":"\\"accepted\\": true, \\"accepted\\": false"}','{"k,":1,"k:":2,"k{":3,"k}":4,"k]":5,"k[":6}'])('%s',(t)=>{
  expect(parseStrictJson(t)).toEqual(JSON.parse(t));
 });
 test('negative zero and exponents keep their value',()=>{expect(Object.is(parseStrictJson('-0'),-0)).toBe(true);expect(parseStrictJson('1E3')).toBe(1000);});
 test('the same key name in two different objects is not a duplicate',()=>{expect(parseStrictJson('{"a":{"a":1},"b":{"a":2},"c":[{"a":3},{"a":4}]}')).toEqual({a:{a:1},b:{a:2},c:[{a:3},{a:4}]});});
 test('an own __proto__ key is kept as data and does not touch the prototype',()=>{const x=parseStrictJson('{"__proto__":{"polluted":true}}');expect(Object.getPrototypeOf(x)).toBe(Object.prototype);expect(({} as Record<string,unknown>).polluted).toBeUndefined();expect(Object.keys(x)).toEqual(['__proto__']);});
});

describe('strict JSON: duplicate keys are refused whatever the values',()=>{
 test.each([
  ['{"a":1,"a":2}'],['{"a":1,"a":1}'],['{"accepted":true,"accepted":false}'],['{"accepted":false,"accepted":true}'],['{"accepted":false,"accepted":false}'],
  ['{"x":{"a":1,"a":2}}'],['{"x":[{"a":1,"a":1}]}'],['[{"a":1},{"b":1,"b":2}]'],['{"a":1,"b":2,"c":3,"a":4}'],['{"a":{},"a":{}}'],
  ['{"a":1,"\\u0061":2}'],['{"accepted":false,"\\u0061ccepted":true}'],['{"\\u0061ccepted":true,"accepted":false}'],['{"acc\\u0065pted":1,"accepted":1}'],['{"\\u0061\\u0063":1,"ac":1}'],['{"a\\/b":1,"a/b":2}'],['{"\\ud83d\\ude00":1,"\u{1F600}":2}'],
 ])('%s',(t)=>fails(t,'JSON_DUPLICATE_KEY'));
});

describe('strict JSON: syntax errors have one code and never a TypeError or RangeError',()=>{
 test.each([[''],[' '],['{'],['}'],['{"a"}'],['{"a":}'],['{"a":1,}'],['[1,]'],['[1 2]'],["{'a':1}"],['{a:1}'],['{"a":1}x'],['{"a":1} {"b":2}'],['NaN'],['Infinity'],['01'],['1.'],['.5'],['+1'],['-'],['1e'],['"\\x41"'],['"\\u12"'],['"a\nb"'],['"unterminated'],['tru'],['nul'],['// c\n{}'],['/* c */{}'],['\uFEFF{}'],['{"a":1}\u0000']])('%j',(t)=>fails(t,'JSON_SYNTAX'));
 test('a very deep document is refused by depth, not by a stack overflow',()=>{fails('['.repeat(100000)+']'.repeat(100000),'JSON_DEPTH');fails('{"a":'.repeat(100000)+'1'+'}'.repeat(100000),'JSON_DEPTH');});
 test('a document at the depth limit still parses',()=>{const n=60;expect(parseStrictJson('['.repeat(n)+']'.repeat(n))).toBeInstanceOf(Array);});
 test('a non-string input is a syntax error, not a coercion',()=>{for(const v of [null,undefined,5,{},['{}']])fails(v as unknown as string,'JSON_SYNTAX');});
});
