// SV-18 step 1/7, SV-17 and P7 (hardening of 2026-12-18): every SV0 input is read as strict JSON. A key twice in one object,
// compared after its escapes are decoded, makes the bytes unreadable, even with equal values. Errors are codes, never exceptions.
import {describe,expect,test} from 'vitest';
import {strictJson} from '../../src/safety-trace/strict-json';

const ok=(t:string)=>strictJson(new TextEncoder().encode(t));
const code=(t:string|Uint8Array)=>{const r=strictJson(t);return 'code' in r?r.code:'ok';};

describe('strict JSON: duplicate keys',()=>{
 test('SVT17 J01 a duplicate at the top, nested in an object, and in an object inside an array',()=>{
  expect(code('{"a":1,"a":2}')).toBe('JSON_DUPLICATE_KEY');
  expect(code('{"x":{"b":true,"c":0,"b":false}}')).toBe('JSON_DUPLICATE_KEY');
  expect(code('[1,{"k":[{"z":1,"z":1}]}]')).toBe('JSON_DUPLICATE_KEY');
 });
 test('SVT17 J02 equal values are still a duplicate',()=>{expect(code('{"accepted":false,"accepted":false}')).toBe('JSON_DUPLICATE_KEY');});
 test('SVT17 J03 two keys that are equal after a \\u escape is decoded, also for a lone surrogate in two spellings',()=>{
  expect(code('{"accepted":false,"\\u0061ccepted":true}')).toBe('JSON_DUPLICATE_KEY');
  expect(code('{"\\ud800":1,"\\uD800":2}')).toBe('JSON_DUPLICATE_KEY');
  expect(code('{"a\\/b":1,"a/b":2}')).toBe('JSON_DUPLICATE_KEY');
 });
 test('SVT17 J04 the same key in two different objects, in sibling and nested objects, is allowed',()=>{
  expect(ok('{"a":{"a":{"a":1}},"b":{"a":2},"c":[{"a":1},{"a":1}]}')).toEqual({value:{a:{a:{a:1}},b:{a:2},c:[{a:1},{a:1}]}});
 });
 test('SVT17 J05 brackets, commas, colons, escaped quotes and key-like text inside strings are not structure',()=>{
  expect(ok('{"a":"}{,\\"a\\":1,[","b":["\\"b\\":2","{\\"b\\":3}"],"c":"\\\\"}')).toEqual({value:{a:'}{,"a":1,[',b:['"b":2','{"b":3}'],c:'\\'}});
  expect(code('{"k\\"":1,"k":2}')).toBe('ok');
  expect(code('{"k\\\\":1,"k":2}')).toBe('ok');
  expect(code('{"k\\\\":1,"k\\\\":2}')).toBe('JSON_DUPLICATE_KEY');
 });
 test('SVT17 J06 a value after a key is never read as a key: {"a":"b","b":1} is fine',()=>{expect(code('{"a":"b","b":1}')).toBe('ok');expect(code('{"a":{},"b":[],"c":"a"}')).toBe('ok');});
 test('SVT17 J07 __proto__ is an ordinary key, kept as own data and checked for duplicates',()=>{
  const r=ok('{"__proto__":{"x":1}}');expect('value' in r&&Object.hasOwn(r.value as object,'__proto__')).toBe(true);
  expect(code('{"__proto__":1,"__proto__":1}')).toBe('JSON_DUPLICATE_KEY');
 });
});

describe('strict JSON: other errors are codes',()=>{
 test('SVT17 J08 syntax errors, empty input, NaN, a trailing comma and two documents',()=>{
  for(const t of ['','{','{"a":1,}','NaN','{"a":1}{"b":2}','{a:1}',"{'a':1}",'[1,]'])expect(code(t),t).toBe('JSON_SYNTAX');
 });
 test('SVT17 J09 bytes that are not UTF-8',()=>{expect(code(new Uint8Array([0x7b,0x22,0xff,0x22,0x3a,0x31,0x7d]))).toBe('JSON_NOT_UTF8');});
 test('SVT17 J10 scalars and very deep nesting give a value or a code, never an exception',()=>{
  expect(ok('1')).toEqual({value:1});expect(ok(' "x" ')).toEqual({value:'x'});expect(ok('null')).toEqual({value:null});
  expect(()=>strictJson('['.repeat(200000)+']'.repeat(200000))).not.toThrow();expect(()=>strictJson(undefined as unknown as string)).not.toThrow();
 });
 test('SVT17 J11 a document without a duplicate gives the same value as JSON.parse',()=>{
  const t='{"schemaVersion":1,"links":[],"outOfScope":[],"register":{"id":"r","revision":1}}';expect(ok(t)).toEqual({value:JSON.parse(t)});
 });
});
