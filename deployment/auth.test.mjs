import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import handler from './api/index.js';
const hash=s=>createHash('sha256').update(s).digest('hex');
test('invitation access, admin controls, tier previews, expiry, and revocation',async()=>{
 process.env.SESSION_SECRET='test-session-secret-with-at-least-32-characters';
 process.env.APP_ORIGIN='https://example.test';
 delete process.env.UPSTASH_REDIS_REST_URL;
 delete process.env.UPSTASH_REDIS_REST_TOKEN;
 process.env.KV_REST_API_URL='https://redis.test';
 process.env.KV_REST_API_TOKEN='test';
 const adminToken='a'.repeat(43),partnerToken='p'.repeat(43);
 process.env.PARTNER_INVITATIONS=JSON.stringify({[hash(adminToken)]:{email:'anna.papanakli@tum-ai.com',role:'admin',expires:Date.now()+86400000},[hash(partnerToken)]:{email:'david.hamala@osborneclarke.com',role:'partner',end:Date.now()+86400000,expires:Date.now()+86400000}});
 const db=new Map(),sets=new Map(),lists=new Map();const oldFetch=globalThis.fetch;
 globalThis.fetch=async(url,options)=>{assert.equal(url,'https://redis.test');const [command,...args]=JSON.parse(options.body);let result=null;
 if(command==='GET')result=db.get(args[0])??null;
 if(command==='SET'){db.set(args[0],args[1]);result='OK';}
 if(command==='SADD'){const set=sets.get(args[0])||new Set();set.add(args[1]);sets.set(args[0],set);result=1;}
 if(command==='SMEMBERS')result=[...(sets.get(args[0])||[])];
 if(command==='LRANGE')result=lists.get(args[0])||[];
 if(command==='LPUSH'){const list=lists.get(args[0])||[];list.unshift(args[1]);lists.set(args[0],list);result=list.length;}
 if(command==='LREM'){lists.set(args[0],(lists.get(args[0])||[]).filter(x=>x!==args[2]));result=1;}
 if(command==='EVAL'){const [,count,used,grant,index,invite,value,now,expires,id]=args;assert.equal(count,4);const record=db.get(invite);if(db.has(used)||Number(expires)<=Number(now)||(record&&JSON.parse(record).revoked))result=0;else{db.set(used,'used');db.set(grant,value);const set=sets.get(index)||new Set();set.add(id);sets.set(index,set);result=1;}}
 return Response.json({result});};
 const call=(path,cookie='',body,extra={})=>handler.fetch(new Request('https://example.test'+path,{method:body?'POST':'GET',headers:{cookie,origin:'https://example.test',...extra},body:body?JSON.stringify(body):undefined}));
 const enter=async token=>{const first=await call('/invite?token='+token);assert.equal(first.status,200);assert.equal(first.headers.get('referrer-policy'),'same-origin');const html=await first.text();const csrf=html.match(/name="csrf" value="([^" ]+)"/)[1];const cookie=first.headers.get('set-cookie').split(';')[0];const res=await handler.fetch(new Request('https://internal.vercel.test/redeem',{method:'POST',headers:{origin:'https://example.test',cookie},body:new URLSearchParams({token,csrf})}));assert.equal(res.status,303);return res.headers.get('set-cookie').split(';')[0];};
 try{
 const publicHTML=await(await call('/')).text();assert.ok(publicHTML.includes('38 founders'));assert.ok(publicHTML.includes('founder-card'));assert.ok(!publicHTML.includes('class="founder-portrait"'));assert.ok(publicHTML.includes('Meet the 38 founders'));assert.ok(publicHTML.includes('Become a Venture Scout'));assert.ok(!publicHTML.includes('available here from 18 November'));
 const adminCookie=await enter(adminToken),partnerCookie=await enter(partnerToken);
 assert.equal((await call('/invite?token='+partnerToken)).status,410);
 assert.equal((await call('/admin',partnerCookie)).status,403);
 assert.ok((await(await call('/',partnerCookie)).text()).includes('38 founders'));
 const adminHTML=await(await call('/admin',adminCookie)).text();const csrf=adminHTML.match(/const csrf="([^" ]+)"/)[1];
 const api=(action,body,cookie=adminCookie)=>call('/admin/api/'+action,cookie,body,{'X-CSRF-Token':csrf});
 assert.equal((await api('invite',{email:'stranger@example.test',role:'admin',inviteDate:'2099-01-01'})).status,400);
 const inv=await(await api('invite',{email:'guest@example.test',role:'teaser',inviteDate:'2099-01-01'})).json();assert.ok(inv.link);
 const teaserCookie=await enter(new URL(inv.link).searchParams.get('token'));
 const leadHTML=await(await call('/',teaserCookie)).text();assert.ok(leadHTML.includes('founder-card'));assert.ok(leadHTML.includes('Meet the 38 founders'));assert.ok(leadHTML.includes('Venture Champion'));assert.ok(leadHTML.includes('Week of 23 November 2026'));assert.ok(!leadHTML.includes('available here from 18 November'));
 const midtermHTML=await(await call('/',partnerCookie)).text();assert.ok(midtermHTML.includes('available here from 18 November'));assert.ok(midtermHTML.includes('class="founder-portrait"'));assert.ok(!midtermHTML.includes('The Final lineup and detailed pitch preview will appear here when confirmed.'));
 assert.ok(!adminHTML.includes('value="both"'));
 assert.equal((await api('invite',{email:'both@example.test',role:'partner',package:'both',signedPaid:true,endDate:'2099-02-01',inviteDate:'2099-01-01'})).status,400);
 assert.ok(!midtermHTML.includes('Founders from past batches'));
 assert.ok(midtermHTML.includes('<details><summary>Past E-Lab highlights</summary>'));
 assert.ok(leadHTML.includes('Founders from past batches'));
 const finalInvite=await(await api('invite',{email:'final@example.test',role:'partner',package:'final',signedPaid:true,endDate:'2099-02-01',inviteDate:'2099-01-01'})).json();
 const finalCookie=await enter(new URL(finalInvite.link).searchParams.get('token'));
 const finalHTML=await(await call('/',finalCookie)).text();assert.ok(finalHTML.includes('The Final lineup and detailed pitch preview will appear here when confirmed.'));assert.ok(!finalHTML.includes('available here from 18 November'));
 const tamperedHTML=await(await call('/?preview=partner&package=both',partnerCookie)).text();assert.ok(!tamperedHTML.includes('The Final lineup and detailed pitch preview will appear here when confirmed.'));
 assert.equal((await api('invite',{email:'unpaid@example.test',role:'partner',endDate:'2027-02-28',inviteDate:'2026-10-21'})).status,400);
 assert.equal((await api('update',{title:'Update <script>',body:'Partner-only detail'},partnerCookie)).status,403);
 await api('update',{title:'Update <script>',body:'Partner-only detail'});
 assert.ok((await(await call('/',partnerCookie)).text()).includes('Update &lt;script&gt;'));
 assert.ok(!(await(await call('/',teaserCookie)).text()).includes('Partner-only detail'));
 assert.ok(!(await(await call('/?preview=teaser',adminCookie)).text()).includes('Partner-only detail'));
 const draft=await(await api('preview-update',{tier:'teaser',title:'Secret',body:'Draft detail'})).json();assert.ok(!draft.html.includes('Draft detail'));
 const partnerDraft=await(await api('preview-update',{tier:'partner',title:'Secret',body:'Draft detail'})).json();assert.ok(partnerDraft.html.includes('Draft detail'));
 const listing=await(await api('list')).json();const david=listing.people.find(p=>p.email==='david.hamala@osborneclarke.com');
 await api('extend',{id:david.id,endDate:'2027-02-28'});assert.equal(JSON.parse(db.get('elab:grant:'+david.id)).end,Date.parse('2027-02-28T23:59:59.999+01:00'));
 await api('revoke',{id:david.id});assert.ok((await(await call('/',partnerCookie)).text()).includes('Become a Venture Scout'));
 const guest=listing.people.find(p=>p.email==='guest@example.test');const record=JSON.parse(db.get('elab:grant:'+guest.id));record.end=Date.now()-1;db.set('elab:grant:'+guest.id,JSON.stringify(record));assert.ok((await(await call('/',teaserCookie)).text()).includes('Become a Venture Scout'));
 globalThis.fetch=async()=>{throw Error('offline');};assert.equal((await call('/',adminCookie)).status,503);
 }finally{globalThis.fetch=oldFetch;}
});
