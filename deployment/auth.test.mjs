import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import handler from './api/index.mjs';
test('server protects content, authenticates, and rejects forged/revoked sessions',async()=>{
 process.env.SESSION_SECRET='test-secret-that-is-at-least-32-characters';
 process.env.PARTNER_CREDENTIALS=JSON.stringify({hamala:{salt:'test-salt',hash:scryptSync('test-password','test-salt',32).toString('hex')}});
 const get=(path='/',cookie='')=>handler.fetch(new Request('https://example.test'+path,{headers:{cookie}}));
 for(const path of ['/','/index.html','/private/index.html','/api/index']){const text=await(await get(path)).text();assert.ok(text.includes('Partner access'));assert.ok(!text.includes('37 founders'));}
 const post=async(password,origin='https://example.test')=>handler.fetch(new Request('https://example.test/login',{method:'POST',headers:{origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({name:'hamala',password})}));
 assert.equal((await post('wrong')).status,401);
 assert.equal((await post('test-password','https://evil.test')).status,403);
 const success=await post('test-password');assert.equal(success.status,303);
 const cookie=success.headers.get('set-cookie').split(';')[0];
 assert.ok((await(await get('/',cookie)).text()).includes('37 founders'));
 assert.ok(!(await(await get('/',cookie+'x')).text()).includes('37 founders'));
 process.env.PARTNER_CREDENTIALS='{}';assert.equal((await get('/',cookie)).status,503);
});
