import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import handler from './api/index.js';
const hash=s=>createHash('sha256').update(s).digest('hex');
test('invitation access, admin controls, tier previews, expiry, and revocation',async()=>{
 process.env.SESSION_SECRET='test-session-secret-with-at-least-32-characters';
 process.env.APP_ORIGIN='https://example.test';
 process.env.RESEND_API_KEY='test-resend-key';
 process.env.AUTH_EMAIL_FROM='E-Lab <access@elab.tum-ai.com>';
 const deliveries=[];
 delete process.env.UPSTASH_REDIS_REST_URL;
 delete process.env.UPSTASH_REDIS_REST_TOKEN;
 process.env.KV_REST_API_URL='https://redis.test';
 process.env.KV_REST_API_TOKEN='test';
 const adminToken='a'.repeat(43),partnerToken='p'.repeat(43);
 process.env.PARTNER_INVITATIONS=JSON.stringify({[hash(adminToken)]:{email:'anna.papanakli@tum-ai.com',role:'admin',expires:Date.now()+86400000},[hash(partnerToken)]:{email:'david.hamala@osborneclarke.com',role:'partner',end:Date.now()+86400000,expires:Date.now()+86400000}});
 const db=new Map(),sets=new Map(),lists=new Map();const oldFetch=globalThis.fetch;
 globalThis.fetch=async(url,options)=>{if(url==='https://api.resend.com/emails'){deliveries.push(JSON.parse(options.body));return Response.json({id:'test-email'});}assert.equal(url,'https://redis.test');const [command,...args]=JSON.parse(options.body);let result=null;
 if(command==='GET')result=db.get(args[0])??null;
 if(command==='SET'){if(args.includes('NX')&&db.has(args[0]))result=null;else{db.set(args[0],args[1]);result='OK';}}
 if(command==='INCR'){result=Number(db.get(args[0])||0)+1;db.set(args[0],String(result));}
 if(command==='EXPIRE')result=1;
 if(command==='DEL'){result=db.delete(args[0])?1:0;}
 if(command==='SADD'){const set=sets.get(args[0])||new Set();set.add(args[1]);sets.set(args[0],set);result=1;}
 if(command==='SMEMBERS')result=[...(sets.get(args[0])||[])];
 if(command==='LRANGE')result=lists.get(args[0])||[];
 if(command==='LPUSH'){const list=lists.get(args[0])||[];list.unshift(args[1]);lists.set(args[0],list);result=list.length;}
 if(command==='LREM'){lists.set(args[0],(lists.get(args[0])||[]).filter(x=>x!==args[2]));result=1;}
 if(command==='EVAL'&&args[0].includes('-- elab-email-verify')){const [,count,key,digest,now,nonce,invitationId]=args;assert.equal(count,1);const raw=db.get(key);result='';if(raw){const record=JSON.parse(raw);if(record.expires<=Number(now)||record.attempts>=5)db.delete(key);else if(record.context.nonce===nonce&&record.context.id===invitationId){record.attempts++;if(record.hash===digest){db.delete(key);result=JSON.stringify(record.context);}else db.set(key,JSON.stringify(record));}}}
 else if(command==='EVAL'){const [,count,used,grant,index,invite,value,now,expires,id]=args;assert.equal(count,4);const record=db.get(invite);if(db.has(used)||Number(expires)<=Number(now)||(record&&JSON.parse(record).revoked))result=0;else{db.set(used,'used');db.set(grant,value);const set=sets.get(index)||new Set();set.add(id);sets.set(index,set);result=1;}}
 return Response.json({result});};
 const call=(path,cookie='',body,extra={})=>handler.fetch(new Request('https://example.test'+path,{method:body?'POST':'GET',headers:{cookie,origin:'https://example.test',...extra},body:body?JSON.stringify(body):undefined}));
 const enter=async token=>{
  const first=await call('/invite?token='+token);assert.equal(first.status,200);assert.equal(first.headers.get('referrer-policy'),'same-origin');
  const html=await first.text();assert.ok(html.includes('Send verification code'));const csrf=html.match(/name="csrf" value="([^" ]+)"/)[1],cookie=first.headers.get('set-cookie').split(';')[0];
  const post=(path,body,extra={})=>handler.fetch(new Request('https://internal.vercel.test'+path,{method:'POST',headers:{origin:'https://example.test',cookie,...extra},body:new URLSearchParams(body)}));
  const sent=await post('/redeem',{token,csrf,email:'attacker@example.test'});assert.equal(sent.status,200);assert.equal(sent.headers.get('set-cookie'),null);assert.equal(db.has('elab:used:'+hash(token)),false);
  const form=await sent.text(),verification=form.match(/name="verification" value="([^" ]+)"/)[1],delivery=deliveries.at(-1),code=delivery.text.match(/code is (\d{6})/)[1];
  const invite=JSON.parse(db.get('elab:invite:'+hash(token))||'null')||JSON.parse(process.env.PARTNER_INVITATIONS)[hash(token)];assert.deepEqual(delivery.to,[invite.email]);
  const codeBody={token,csrf,verification,code};
  assert.equal((await post('/verify',codeBody,{cookie:''})).status,403);
  assert.equal((await post('/verify',{...codeBody,code:code==='000000'?'111111':'000000'})).status,400);
  assert.equal((await post('/verify',{token,csrf,code})).status,400);
  const res=await post('/verify',codeBody);assert.equal(res.status,303);assert.ok(JSON.parse(db.get('elab:grant:'+JSON.parse(Buffer.from(res.headers.get('set-cookie').split('.')[0].split('=')[1],'base64url')).id)).emailVerifiedAt);
  assert.equal((await post('/verify',codeBody)).status,410);return res.headers.get('set-cookie').split(';')[0];
 };
 try{
 const publicHTML=await(await call('/')).text();assert.ok(publicHTML.includes('38 founders'));assert.ok(publicHTML.includes('founder-card'));assert.ok(!publicHTML.includes('class="founder-portrait"'));assert.ok(publicHTML.includes('Meet the 38 founders'));assert.ok(publicHTML.includes('Become a Venture Scout'));assert.ok(!publicHTML.includes('available here from 18 November'));
 const adminCookie=await enter(adminToken),partnerCookie=await enter(partnerToken);
 assert.equal((await call('/invite?token='+partnerToken)).status,410);
 assert.equal((await call('/admin',partnerCookie)).status,403);
 assert.ok((await(await call('/',partnerCookie)).text()).includes('38 founders'));
 const startLogin=async email=>{
  const page=await call('/login'),html=await page.text(),cookie=page.headers.get('set-cookie').split(';')[0],csrf=html.match(/name="csrf" value="([^" ]+)"/)[1];
  const post=(path,body,extra={})=>handler.fetch(new Request('https://example.test'+path,{method:'POST',headers:{origin:'https://example.test',cookie,...extra},body:new URLSearchParams(body)}));
  const sent=await post('/login',{email,csrf});assert.equal(sent.status,200);const codeHTML=await sent.text();return {post,csrf:codeHTML.match(/name="csrf" value="([^" ]+)"/)[1],verification:codeHTML.match(/name="verification" value="([^" ]+)"/)[1]};
 };
 const adminCount=sets.get('elab:grants').size,login=await startLogin('anna.papanakli@tum-ai.com');
 assert.deepEqual(deliveries.at(-1).to,['anna.papanakli@tum-ai.com']);const loginCode=deliveries.at(-1).text.match(/code is (\d{6})/)[1],loginBody={csrf:login.csrf,verification:login.verification,code:loginCode};
 assert.equal((await login.post('/login/verify',loginBody,{cookie:''})).status,403);
 assert.equal((await login.post('/login/verify',{...loginBody,code:'000000'})).status,400);
 const signedIn=await login.post('/login/verify',loginBody);assert.equal(signedIn.status,303);assert.equal(signedIn.headers.get('location'),'/admin');assert.equal(sets.get('elab:grants').size,adminCount);
 assert.equal((await call('/admin',signedIn.headers.get('set-cookie').split(';')[0])).status,200);
 assert.equal((await login.post('/login/verify',loginBody)).status,400);
 const sentCount=deliveries.length,unknown=await startLogin('unknown@example.test');assert.equal(deliveries.length,sentCount);assert.equal((await unknown.post('/login/verify',{csrf:unknown.csrf,verification:unknown.verification,code:'123456'})).status,400);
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
 assert.equal((midtermHTML.match(/data-founder=/g)||[]).length,26);
 assert.ok(midtermHTML.includes('Browse 26 founder profiles by vertical'));
 assert.ok(midtermHTML.includes('aria-label="26 founder profiles">26</span>'));
 assert.ok(midtermHTML.includes('Robot learning and factory automation<span class="filter-count" aria-label="5 founder profiles">5</span>'));
 assert.ok(midtermHTML.includes('class="batch-stats"'));
 assert.ok(midtermHTML.indexOf('aria-label="Stage distribution"')<midtermHTML.indexOf('aria-label="Batch verticals"'));
 const roboticsHTML=await(await call('/?vertical=robotics',partnerCookie)).text();
 assert.equal((roboticsHTML.match(/data-founder=/g)||[]).length,5);
 assert.ok(roboticsHTML.includes('data-founder="founder-03"'));
 const climateHTML=await(await call('/?vertical=climate',partnerCookie)).text();
 assert.equal((climateHTML.match(/data-founder=/g)||[]).length,4);
 assert.ok(climateHTML.includes('data-founder="founder-21"'));
 assert.ok(climateHTML.includes('data-founder="founder-19"'));
 assert.ok(climateHTML.includes('data-founder="founder-22"'));
 assert.ok(climateHTML.includes('data-founder="founder-23"'));
 const supplyHTML=await(await call('/?vertical=supply',partnerCookie)).text();
 assert.equal((supplyHTML.match(/data-founder=/g)||[]).length,3);
 assert.ok(supplyHTML.includes('data-founder="founder-28"'));
 assert.ok(supplyHTML.includes('data-founder="founder-29"'));
 assert.ok(!roboticsHTML.includes('data-founder="founder-06"'));
 assert.ok(roboticsHTML.includes('Show all founders'));
 assert.ok(!roboticsHTML.includes('id="final"'));
 const invalidFilterHTML=await(await call('/?vertical=unknown',partnerCookie)).text();
 assert.equal((invalidFilterHTML.match(/data-founder=/g)||[]).length,26);
 const adminFilterHTML=await(await call('/?preview=partner&package=final&vertical=robotics',adminCookie)).text();
 assert.ok(adminFilterHTML.includes('preview=partner&amp;package=final&amp;vertical=trade#current-founders'));
 assert.ok(adminFilterHTML.includes('id="final"'));
 assert.ok(midtermHTML.includes('id="midterm"'));
 assert.ok(!midtermHTML.includes('id="final"'));
 assert.ok(!midtermHTML.includes('Venture Champion'));
 assert.ok(!midtermHTML.includes('Winner Dinner'));
 assert.ok(!midtermHTML.includes('Jan Olsson'));
 assert.ok(!midtermHTML.includes('Internal note'));
 assert.ok(!publicHTML.includes('data-founder='));
 assert.equal((await call('/founder-assets/portrait-01.jpeg')).status,404);
 assert.equal((await call('/founder-assets/portrait-01.jpeg',teaserCookie)).status,404);
 const portrait=await call('/founder-assets/portrait-01.jpeg',partnerCookie);assert.equal(portrait.status,200);assert.equal(portrait.headers.get('content-type'),'image/jpeg');
 const finalInvite=await(await api('invite',{email:'final@example.test',role:'partner',package:'final',signedPaid:true,endDate:'2099-02-01',inviteDate:'2099-01-01'})).json();
 const finalCookie=await enter(new URL(finalInvite.link).searchParams.get('token'));
 const finalHTML=await(await call('/',finalCookie)).text();assert.ok(finalHTML.includes('The Final lineup and detailed pitch preview will appear here when confirmed.'));assert.ok(!finalHTML.includes('available here from 18 November'));
 assert.equal((finalHTML.match(/data-founder=/g)||[]).length,26);
 assert.ok(finalHTML.includes('id="final"'));
 assert.ok(!finalHTML.includes('id="midterm"'));
 assert.ok(!finalHTML.includes('Venture Scout'));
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
 const revokedLogin=await startLogin('david.hamala@osborneclarke.com'),revokedCode=deliveries.at(-1).text.match(/code is (\d{6})/)[1];
 await api('revoke',{id:david.id});assert.equal((await revokedLogin.post('/login/verify',{csrf:revokedLogin.csrf,verification:revokedLogin.verification,code:revokedCode})).status,403);assert.ok((await(await call('/',partnerCookie)).text()).includes('Become a Venture Scout'));
 const guest=listing.people.find(p=>p.email==='guest@example.test');const record=JSON.parse(db.get('elab:grant:'+guest.id));record.end=Date.now()-1;db.set('elab:grant:'+guest.id,JSON.stringify(record));assert.ok((await(await call('/',teaserCookie)).text()).includes('Become a Venture Scout'));
 globalThis.fetch=async()=>{throw Error('offline');};assert.equal((await call('/',adminCookie)).status,503);
 }finally{globalThis.fetch=oldFetch;}
});
