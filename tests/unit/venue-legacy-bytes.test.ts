// R6-01 / VEN01 (legacy half): a project without a venue keeps every byte. Golden values were captured at main 12d2f086, before any R6 code existed.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {expect,test} from 'vitest';
import {validateEngineeringProject} from '../../packages/lab-runtime/src/engineering/contracts';
import {hashJson} from '../../packages/lab-runtime/src/v2/hash';
import {navigationFixture,navigationScene,type NavigationFixtureName} from '../support/navigation2d';

const golden=JSON.parse(readFileSync(new URL('../fixtures/venue/legacy-golden.json',import.meta.url),'utf8')) as {fixtures:Record<string,{projectDigest:string;sceneDigest:string}>;fd01ProjectDigest:string;schemaSha256:Record<string,string>};

test.each(Object.keys(golden.fixtures))('legacy fixture %s keeps its project digest and scene digest',name=>{
 const {input}=navigationFixture(name as NavigationFixtureName);
 expect('venue' in input.project).toBe(false);
 expect(validateEngineeringProject(input.project).ok).toBe(true);
 expect(hashJson(input.project)).toBe(golden.fixtures[name]!.projectDigest);
 expect(navigationScene(name as NavigationFixtureName).sceneDigest).toBe(golden.fixtures[name]!.sceneDigest);
});
test('FD01 reference project is admitted unchanged',()=>{
 const p=JSON.parse(readFileSync(new URL('../fixtures/engineering/fd01.project.json',import.meta.url),'utf8'));
 expect(validateEngineeringProject(p).ok).toBe(true);
 expect(hashJson(p)).toBe(golden.fd01ProjectDigest);
});
test.each(Object.keys(golden.schemaSha256))('frozen schema %s is byte-identical',name=>{
 expect(createHash('sha256').update(readFileSync(new URL(`../../packages/contracts/schemas/${name}`,import.meta.url))).digest('hex')).toBe(golden.schemaSha256[name]);
});
