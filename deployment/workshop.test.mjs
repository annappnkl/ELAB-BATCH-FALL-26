import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import handler from './api/index.js';
import {batchPage} from './lib/pages.js';
import {audienceStats,stageSummary} from './lib/workshop.js';
test('workshop password, isolated access, private portraits, and vertical filters',async()=>{
 process.env.SESSION_SECRET='workshop-test-secret-with-at-least-32-characters';
 process.env.APP_ORIGIN='https://workshop.test';
 const call=(path,cookie='',body=null,origin='https://workshop.test')=>handler.fetch(new Request('https://workshop.test'+path,{method:body===null?'GET':'POST',headers:{cookie,...body===null?{}:{origin,'content-type':'application/x-www-form-urlencoded'}},body:body===null?undefined:new URLSearchParams(body)}));
 const gate=await call('/workshop');assert.equal(gate.status,200);const gateHTML=await gate.text();assert.ok(gateHTML.includes('type="password"'));assert.ok(!gateHTML.includes('data-founder='));
 assert.equal((await call('/workshop/founder-assets/portrait-01.jpeg')).status,404);
 assert.equal((await call('/workshop','',{password:'wrong'})).status,401);
 assert.equal((await call('/workshop','',{password:'workshop'},'https://other.test')).status,403);
 const login=await call('/workshop','',{password:'workshop'});assert.equal(login.status,303);
 const setCookie=login.headers.get('set-cookie');assert.ok(setCookie.includes('HttpOnly; Secure; SameSite=Strict; Path=/workshop'));
 const cookie=setCookie.split(';')[0];
 const page=await call('/workshop',cookie);assert.equal(page.status,200);assert.ok(page.headers.get('cache-control').includes('no-store'));
 const html=await page.text();
 for(const text of ['First Look','69.6%','21.7%','8.7%','Backgrounds by vertical','Startups from past batches','Invertix','Spherecast','Tenmin','Tau Robotics','Explaino'])assert.ok(html.includes(text),text);
 for(const text of ['data-founder=','portrait-','Extantia','Disney','3,000+','founder-first-name','Venture Scout','Venture Champion'])assert.ok(!html.includes(text),text);
 const filtered=await(await call('/workshop?vertical=climate',cookie)).text();assert.ok(!filtered.includes('workshop-background-mix'));assert.ok(filtered.includes('EXIST-Women scholarship'));assert.ok(filtered.includes('NVIDIA robotics hackathon'));assert.ok(!filtered.includes('vertical-filter')); 
 assert.equal((await call('/workshop/founder-assets/portrait-01.jpeg',cookie)).status,404);
 assert.equal((await call('/workshop/founder-assets/not-a-profile.jpeg',cookie)).status,404);
 assert.equal((await call('/founder-assets/portrait-01.jpeg',cookie)).status,404);
 assert.equal((await call('/admin',cookie)).status,403);
 assert.equal((await call('/workshop','elab_workshop=forged')).status,200);
 assert.ok(!(await(await call('/workshop','elab_workshop=forged')).text()).includes('data-founder='));
 const payload=Buffer.from(JSON.stringify({purpose:'workshop',expires:Date.now()-1000})).toString('base64url');
 const expired='elab_workshop='+payload+'.'+createHmac('sha256',process.env.SESSION_SECRET).update(payload).digest('base64url');
 assert.ok(!(await(await call('/workshop',expired)).text()).includes('data-founder='));
 assert.equal((await call('/workshop/logout',cookie,{})).headers.get('set-cookie').includes('Max-Age=0'),true);
});

test('lead and partner pages share workshop statistics and curated vertical cards',()=>{
 const workshop=batchPage({partner:true,workshop:true});
 const cards=html=>html.match(/<div class="workshop-background-grid">[\s\S]*?<\/div><\/section>/)?.[0];
 const lead=batchPage();
 for(const page of [lead,batchPage({partner:true}),batchPage({partner:true,package:'final'})]){
  assert.ok(page.includes(audienceStats));
  assert.ok(page.includes(stageSummary));
  assert.equal(cards(page),cards(workshop));
  assert.equal((cards(page).match(/class="workshop-background-card"/g)||[]).length,9);
  assert.ok(page.indexOf(stageSummary)<page.indexOf('Backgrounds by vertical'));
  assert.ok(!page.includes('11 Ideation'));
 }
 for(const text of ['Currently unavailable','Become a keynote speaker','Partner on a hackathon','Keynote%20speaker%20(Midterm%20or%20Final%20Pitch)','A speaking slot does not include a jury seat.','open beyond E-Lab founders'])assert.ok(lead.includes(text),text);
 assert.ok(!lead.includes('Workshop%20host'));
 assert.ok(lead.includes('class="package-cta package-cta-unavailable" aria-disabled="true"'));
 assert.ok(!batchPage({partner:true}).includes('Become a keynote speaker'));
});
