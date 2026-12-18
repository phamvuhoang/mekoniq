import {expect,test} from 'vitest';
import {ROLES} from '../../src/safety-trace/types';

test('SVT01 D3: the declarant roles are exactly the two role codes, no free-form name',()=>{expect([...ROLES]).toEqual(['role:project-owner','role:safety-owner']);});
