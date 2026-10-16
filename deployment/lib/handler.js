import {readFileSync} from 'node:fs';
import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {redis,read,write,grantKey,redeem} from './store.js';
import {adminPage,isAdmin,isSuperAdmin,adminEmails,superAdminEmail} from './admin.js';
import {batchPage,packages} from './pages.js';
import {sendCode,verifyCode} from './email-auth.js';
import {workshopGate} from './workshop.js';
const internalInvitations=JSON.parse(readFileSync(new URL('../private/admin-invitations.json',import.meta.url),'utf8'));
const fallbackInvitations=()=>{try{return {...internalInvitations,...JSON.parse(process.env.PARTNER_INVITATIONS||'{}')};}catch{return internalInvitations;}};
const invitation=async id=>(await read('elab:invite:'+id))||fallbackInvitations()[id];
const hash=value=>createHash('sha256').update(value).digest('hex');
const sign=(value,secret)=>createHmac('sha256',secret).update(value).digest('base64url');
const equal=(a,b)=>typeof a==='string' && typeof b==='string' && Buffer.byteLength(a)===Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a),Buffer.from(b));
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pack=(data,secret)=>{const payload=Buffer.from(JSON.stringify(data)).toString('base64url');return payload+'.'+sign(payload,secret);};
const unpack=(token,secret)=>{const [payload,signature]=(token||'').split('.');if(!equal(signature,sign(payload||'',secret)))return null;try{return JSON.parse(Buffer.from(payload,'base64url').toString());}catch{return null;}};
const active=grant=>grant && grant.active!==false && (!grant.end || grant.end>Date.now());
const endDate=value=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))throw Error('Select an end date.');const midday=new Date(value+'T12:00:00Z');const zone=new Intl.DateTimeFormat('en',{timeZone:'Europe/Berlin',timeZoneName:'shortOffset'}).formatToParts(midday).find(p=>p.type==='timeZoneName').value;const offset=Number(zone.match(/GMT\+(\d+)/)?.[1]||1);const date=Date.parse(value+'T23:59:59.999Z')-offset*3600000;if(!Number.isFinite(date)||date<=Date.now())throw Error('Select a future date.');return date;};
export function createHandler(accessPage){return {async fetch(request){
 const url=new URL(request.url),secret=process.env.SESSION_SECRET,origin=process.env.APP_ORIGIN;
 const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; img-src 'self'; style-src 'self' 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
 const response=(body,status=200,extra={})=>new Response(request.method==='HEAD'?'':body,{status,headers:{...headers,...extra}});
 const page=(message,form='',status=200,extra={})=>response(accessPage(message,form),status,{'Content-Type':'text/html; charset=utf-8',...extra});
 const json=(data,status=200)=>response(JSON.stringify(data),status,{'Content-Type':'application/json'});
 const publicPage=()=>response(batchPage(),200,{'Content-Type':'text/html; charset=utf-8'});
 if(['GET','HEAD'].includes(request.method)&&['/','/index.html','/api','/api/index'].includes(url.pathname)&&!(request.headers.get('cookie')||'').includes('elab_session='))return publicPage();
 if(!secret || secret.length<32 || !origin)return page('Partner access is being configured. Please try again later.','',503);
 const cookies=Object.fromEntries((request.headers.get('cookie')||'').split(';').map(s=>s.trim().split(/=(.*)/s)).filter(s=>s[0]).map(s=>[s[0],s[1]||'']));
 const session=unpack(cookies.elab_session,secret);
 try {
  if(url.pathname==='/workshop'||url.pathname.startsWith('/workshop/')){
   const workshopSession=unpack(cookies.elab_workshop,secret);
   const workshopAccess=workshopSession?.purpose==='workshop'&&workshopSession.expires>Date.now();
   const gate=(error=false)=>response(workshopGate(error),error?401:200,{'Content-Type':'text/html; charset=utf-8'});
   if(request.method==='POST'){
    if(request.headers.get('origin')!==origin)return response('Please open the workshop page on this site.',403);
    if(url.pathname==='/workshop/logout')return response('',303,{'Location':'/workshop','Set-Cookie':'elab_workshop=; HttpOnly; Secure; SameSite=Strict; Path=/workshop; Max-Age=0'});
    if(url.pathname!=='/workshop')return response('Not found',404);
    const body=await request.text();if(body.length>1024)return response('Request too large',413);
    if(!equal(new URLSearchParams(body).get('password'),'workshop'))return gate(true);
    const token=pack({purpose:'workshop',expires:Date.now()+7*86400000},secret);
    return response('',303,{'Location':'/workshop','Set-Cookie':`elab_workshop=${token}; HttpOnly; Secure; SameSite=Strict; Path=/workshop; Max-Age=604800`});
   }
   if(!['GET','HEAD'].includes(request.method))return response('Method not allowed',405);
   if(url.pathname==='/workshop')return workshopAccess?response(batchPage({partner:true,workshop:true,vertical:url.searchParams.get('vertical')}),200,{'Content-Type':'text/html; charset=utf-8'}):gate();
   if(!workshopAccess)return response('Not found',404);
   return response('Not found',404);
  }
  let grant=null;
  if(session?.expires>Date.now())grant=await read(grantKey(session.id));
  if(!active(grant))grant=null;
  const admin=isAdmin(grant);
  const csrf=session?sign('admin:'+session.id,secret):'';
  const loginForm=challenge=>`<form method="post" action="/login"><input type="hidden" name="csrf" value="${escape(challenge)}"><label>Email address<input name="email" type="email" autocomplete="email" required></label><button>Send sign-in code</button></form><p>Use the email address associated with your invitation.</p>`;
  const loginCodeForm=(challenge,verification)=>`<form method="post" action="/login/verify"><input type="hidden" name="csrf" value="${escape(challenge)}"><input type="hidden" name="verification" value="${escape(verification)}"><label>Email verification code<input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" minlength="6" maxlength="6" required autofocus></label><button>Sign in</button></form><p>Code expires in 10 minutes. <a href="/login?new=1">Request a new code</a></p>`;
  if(url.pathname==='/login'&&request.method==='GET'){
   const pending=unpack(cookies.elab_login_pending,secret);
   if(!url.searchParams.has('new')&&pending?.purpose==='login'&&pending.expires>Date.now()&&equal(pending.nonce,cookies.elab_login)){
    const record=await read('elab:email-code:'+pending.verification);
    if(record&&record.expires>Date.now()&&record.attempts<5&&record.context.nonce===pending.nonce&&record.context.id===pending.id)return page('Enter the sign-in code sent to your email. Check your inbox and spam folder.',loginCodeForm(pack(pending,secret),pending.verification));
   }
   const nonce=/^[A-Za-z0-9_-]{32}$/.test(cookies.elab_login||'')?cookies.elab_login:randomBytes(24).toString('base64url'),challenge=pack({purpose:'login',nonce,expires:Date.now()+900000},secret);
   return page('Sign in to your existing E-Lab access with an email verification code.',loginForm(challenge),200,{'Set-Cookie':`elab_login=${nonce}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=900`});
  }
  if(['/login','/login/verify'].includes(url.pathname)&&request.method==='POST'){
   if(request.headers.get('origin')!==origin)return page('Please sign in on the partner site.','',403);
   const text=await request.text();if(text.length>4096)return response('Request too large',413);
   const form=new URLSearchParams(text),challenge=unpack(form.get('csrf'),secret);
   if(!challenge||challenge.purpose!=='login'||challenge.expires<=Date.now()||!equal(challenge.nonce,cookies.elab_login))return page('Your sign-in request expired. <a href="/login">Start again</a>.','',403);
   if(url.pathname==='/login'){
    const email=String(form.get('email')||'').trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return page('Enter a valid email address.',loginForm(form.get('csrf')),400);
    const ids=await redis('SMEMBERS','elab:grants'),grants=await Promise.all(ids.map(id=>read(grantKey(id))));
    const existing=grants.filter(g=>active(g)&&g.email===email&&['admin','partner','teaser'].includes(g.role)&&(g.role!=='admin'||isAdmin(g))).sort((a,b)=>Number(isAdmin(b))-Number(isAdmin(a))||(b.activated||0)-(a.activated||0))[0];
    const id=hash('login:'+email),verificationContext={id,nonce:challenge.nonce,email,grantId:existing?.id||'',purpose:'login'};
    let verification=randomBytes(24).toString('hex');
    if(existing){try{verification=await sendCode(id,verificationContext,email);}catch(error){if(error.message==='Storage unavailable'||error.message==='Storage is not configured')throw error;return page(escape(error.message),loginForm(form.get('csrf')),400);}}
    const next=pack({...verificationContext,expires:Date.now()+600000},secret);
    return page('If this email has active access, a sign-in code has been sent. Check your inbox and spam folder. For first-time access, use your invitation link.',loginCodeForm(next,verification),200,{'Set-Cookie':`elab_login_pending=${pack({...verificationContext,verification,expires:Date.now()+600000},secret)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=600`});
   }
   const verified=await verifyCode(form.get('verification')||'',(form.get('code')||'').trim(),challenge.nonce,challenge.id||'');
   if(!verified||verified.purpose!=='login'||verified.grantId!==challenge.grantId||verified.email!==challenge.email)return page('The code is incorrect, expired, or has too many attempts. Try again or request a new code.',loginCodeForm(form.get('csrf'),form.get('verification')||''),400);
   const existing=await read(grantKey(verified.grantId));
   if(!active(existing)||existing.email!==verified.email||(existing.role==='admin'&&!isAdmin(existing)))return page('This access has ended. Please request a new invitation.','',403);
   existing.emailVerifiedAt=Date.now();await write(grantKey(existing.id),existing);
   const tokenSession=pack({id:existing.id,expires:Date.now()+365*86400000},secret);
   return response('',303,{'Location':isAdmin(existing)?'/admin':'/','Set-Cookie':`elab_session=${tokenSession}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=31536000`});
  }
  if(url.pathname.startsWith('/admin')){
   if(!admin)return page('Sign in with your administrator email to continue.','<p><a href="/login">Sign in</a></p>',403);
   if(url.pathname==='/admin')return response(adminPage(csrf,isSuperAdmin(grant)),200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':headers['Content-Security-Policy']+`; script-src 'nonce-${csrf}'; connect-src 'self'`});
   if(url.pathname.startsWith('/admin/api/')){
    const action=url.pathname.slice(11);
    if(action==='list' && request.method==='GET'){
     const ids=await redis('SMEMBERS','elab:grants');const inviteIds=[...new Set([...(await redis('SMEMBERS','elab:invites')),...Object.keys(fallbackInvitations())])];
     const grants=await Promise.all(ids.map(id=>read(grantKey(id))));
     const pending=await Promise.all(inviteIds.map(async id=>{const inv=await invitation(id);const used=await redis('GET','elab:used:'+id);return inv&&!used?{id,email:inv.email,role:inv.role,end:inv.expires,pending:true,active:!inv.revoked&&inv.expires>Date.now()}:null;}));
     const updateIds=await redis('LRANGE','elab:updates',0,-1);const updates=await Promise.all(updateIds.map(id=>read('elab:update:'+id)));
     return json({people:[...grants,...pending].filter(Boolean),updates:updates.filter(Boolean)});
    }
    if(request.method!=='POST')return json({error:'Method not allowed'},405);
    if(request.headers.get('origin')!==origin || !equal(request.headers.get('x-csrf-token'),csrf))return json({error:'Please reload the admin area.'},403);
    if(Number(request.headers.get('content-length'))>16384)return json({error:'Request too large'},413);
    const text=await request.text();if(text.length>16384)return json({error:'Request too large'},413);
    let body;try{body=JSON.parse(text);}catch{return json({error:'Invalid request'},400);}
    try {
     if(action==='invite'){
      const email=String(body.email||'').trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw Error('Enter a valid email.');
      if(!['partner','teaser','admin'].includes(body.role))throw Error('Select an access type.');
      if(body.role==='partner' && body.signedPaid!=='on' && body.signedPaid!==true)throw Error('Confirm the contract is signed and payment received before granting partner access.');
      if(body.role==='admin'&&!isSuperAdmin(grant))throw Error('Only the super admin can invite administrators.');
      if(email===superAdminEmail)throw Error('Super admin access is protected.');
      if(body.role!=='admin'&&adminEmails.includes(email))throw Error('Internal admins use their administrator invitations.');
      const partnerPackage=body.package||'midterm';if(body.role==='partner'&&!packages.includes(partnerPackage))throw Error('Select a partnership package.');
      const expires=endDate(body.inviteDate),end=body.role==='partner'?endDate(body.endDate):null;
      if(end && expires>end)throw Error('The invitation deadline must be before partnership access ends.');
      const token=randomBytes(32).toString('base64url'),id=hash(token);
      await write('elab:invite:'+id,{email,role:body.role,package:body.role==='partner'?partnerPackage:null,expires,end,createdBy:grant.email});await redis('SADD','elab:invites',id);
      const link=origin+'/invite?token='+token;
      return json({link,message:`You’re invited to the TUM.ai E-Lab Fall 2026 ${body.role==='admin'?'internal admin area':body.role==='partner'?'partner preview':'teaser'}.\n\n${link}\n\nAccept by ${body.inviteDate}. Activate this link once by verifying your email. After activation, sign in anytime at ${origin}/login. ${end?'Your access lasts through '+body.endDate+'.':body.role==='admin'?'Your internal admin access is ongoing.':'Teaser access lasts one week from activation.'}\n\nPlease keep this personal invitation private.`});
     }
     if(action==='revoke'){
      const key=body.pending?'elab:invite:'+body.id:grantKey(body.id),record=(await read(key))||(body.pending?fallbackInvitations()[body.id]:null);if(!record)throw Error('Access record not found.');
      if(record.email===superAdminEmail)throw Error('Super admin access is protected.');
      if(record.role==='admin'&&!isSuperAdmin(grant))throw Error('Only the super admin can remove administrators.');
      if(body.pending)record.revoked=true;else record.active=false;await write(key,record);return json({ok:true});
     }
     if(action==='extend'){
      const key=grantKey(body.id),record=await read(key);if(record?.role!=='partner')throw Error('Select a partner access record.');record.end=endDate(body.endDate);await write(key,record);return json({ok:true});
     }
     if(action==='preview-update'){
      const tier=body.tier==='teaser'?'teaser':'partner';
      let html=batchPage({partner:tier==='partner',package:'midterm'});
      html=html.replace('<main class="page">',`<div class="updates-banner">Draft preview · ${tier==='teaser'?'Lead — this update will not be visible':'Partner — not published'}</div><main class="page">`);
      if(tier==='partner')html=html.replace('  </main>',`<section><h2>Partner updates</h2><article class="midterm-placeholder"><h3>${escape(String(body.title||'').slice(0,120))}</h3><p style="white-space:pre-wrap">${escape(String(body.body||'').slice(0,5000))}</p></article></section>  </main>`);
      return json({html});
     }
     if(action==='update'){
      const title=String(body.title||'').trim(),text=String(body.body||'').trim();if(!title||title.length>120||!text||text.length>5000)throw Error('Add a title and update within the length limits.');
      const id=randomBytes(16).toString('hex');await write('elab:update:'+id,{id,title,body:text,date:Date.now(),author:grant.email});await redis('LPUSH','elab:updates',id);return json({ok:true});
     }
     if(action==='remove-update'){await redis('LREM','elab:updates',0,body.id);return json({ok:true});}
     return json({error:'Unknown action'},404);
    }catch(error){if(error.message==='Storage unavailable'||error.message==='Storage is not configured')throw error;return json({error:error.message},400);}
   }
   return json({error:'Not found'},404);
  }
  const validInvite=invite=>invite&&!invite.revoked&&invite.expires>Date.now()&&['partner','teaser','admin'].includes(invite.role)&&(invite.role!=='admin'||isAdmin(invite))&&(invite.role!=='partner'||!invite.end||invite.end>Date.now());
  const sendForm=(token,challenge,verification='')=>`<form method="post" action="/redeem"><input type="hidden" name="token" value="${escape(token)}"><input type="hidden" name="csrf" value="${escape(challenge)}"><input type="hidden" name="verification" value="${escape(verification)}"><button>${verification?'Send a new code':'Send verification code'}</button></form>`;
  const codeForm=(token,challenge,verification)=>`<form method="post" action="/verify"><input type="hidden" name="token" value="${escape(token)}"><input type="hidden" name="csrf" value="${escape(challenge)}"><input type="hidden" name="verification" value="${escape(verification)}"><label>Email verification code<input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" minlength="6" maxlength="6" required autofocus></label><button>Verify email and open preview</button></form><p>Code expires in 10 minutes.</p>${sendForm(token,challenge,verification)}`;
  if(url.pathname==='/invite' && request.method==='GET'){
   const token=url.searchParams.get('token')||'',id=hash(token),invite=await invitation(id);
   if(!/^[A-Za-z0-9_-]{43}$/.test(token)||!validInvite(invite))return page('This invitation has expired or is invalid. Please request a new link.','',410);
   if(await redis('GET','elab:used:'+id))return page('This invitation has already been used. <a href="/login">Sign in with your email</a> to access your account.','',410);
   const nonce=randomBytes(24).toString('base64url'),challenge=pack({id,nonce,expires:Date.now()+900000},secret);
   return page('Verify your email to activate your invitation. We will send a code to the invited email address.',sendForm(token,challenge),200,{'Set-Cookie':`elab_invite=${nonce}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=900`});
  }
  if(['/redeem','/verify'].includes(url.pathname) && request.method==='POST'){
   if(request.headers.get('origin')!==origin)return page('Please reopen your invitation on the partner site.','',403);
   const text=await request.text();if(text.length>4096)return response('Request too large',413);
   const form=new URLSearchParams(text),token=form.get('token')||'',id=hash(token),challenge=unpack(form.get('csrf'),secret);
   if(!/^[A-Za-z0-9_-]{43}$/.test(token)||!challenge||challenge.id!==id||challenge.expires<=Date.now()||!equal(challenge.nonce,cookies.elab_invite))return page('Please reopen your invitation and try again.','',403);
   const invite=await invitation(id);
   if(!validInvite(invite))return page('This invitation has expired or is invalid.','',410);
   if(await redis('GET','elab:used:'+id))return page('This invitation has already been used. <a href="/login">Sign in with your email</a> to access your account.','',410);
   if(url.pathname==='/redeem'){
    try{
     const verification=await sendCode(id,{id,nonce:challenge.nonce,email:invite.email},invite.email);
     return page('A verification code has been sent to the invited email address. Enter it below to activate access.',codeForm(token,form.get('csrf'),verification));
    }catch(error){
     if(error.message==='Storage unavailable'||error.message==='Storage is not configured')throw error;
     return page(escape(error.message),form.get('verification')?codeForm(token,form.get('csrf'),form.get('verification')):sendForm(token,form.get('csrf')),400);
    }
   }
   const verification=form.get('verification')||'',code=(form.get('code')||'').trim();
   const verified=await verifyCode(verification,code,challenge.nonce,id);
   if(!verified||verified.email!==invite.email)return page('The code is incorrect, expired, or has too many attempts. Try again or request a new code.',codeForm(token,form.get('csrf'),verification),400);
   const now=Date.now(),newGrant={id:randomBytes(24).toString('hex'),email:invite.email,role:invite.role,createdBy:invite.createdBy||null,package:invite.package||'midterm',active:true,activated:now,emailVerifiedAt:now,end:invite.role==='teaser'?now+7*86400000:invite.role==='admin'?null:invite.end};
   if(!active(newGrant))return page('This access period has ended.','',410);
   if(await redeem(id,newGrant,now,invite.expires)!==1)return page('This invitation has already been used. <a href="/login">Sign in with your email</a>.','',410);
   const tokenSession=pack({id:newGrant.id,expires:now+365*86400000},secret);
   return response('',303,{'Location':newGrant.role==='admin'?'/admin':'/','Set-Cookie':`elab_session=${tokenSession}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=31536000`});
  }
  if(!['GET','HEAD'].includes(request.method))return response('Method not allowed',405);
  if(url.pathname.startsWith('/founder-assets/')){
   if(!grant || grant.role==='teaser')return response('Not found',404);
   const filename=url.pathname.slice('/founder-assets/'.length);
   const founders=JSON.parse(readFileSync(new URL('../private/selected-founders.json',import.meta.url),'utf8'));
   const found=founders.find(f=>f.photo===filename && (admin || f.packages?.includes(grant.package||'midterm')));
   if(!found || !/^portrait-\d{2}\.jpeg$/.test(filename))return response('Not found',404);
   return response(readFileSync(new URL('../private/portraits/'+filename,import.meta.url)),200,{'Content-Type':'image/jpeg'});
  }
  if(!grant)return ['/', '/index.html','/api','/api/index'].includes(url.pathname)?publicPage():response('Not found',404);
  if(!['/','/index.html','/api','/api/index'].includes(url.pathname))return response('Not found',404);
  const preview=admin?url.searchParams.get('preview'):null,role=preview==='teaser'?'teaser':preview==='partner'?'partner':grant.role;
  const requestedPackage=url.searchParams.get('package');
  const partnerPackage=admin?(packages.includes(requestedPackage)?requestedPackage:'midterm'):(grant.package||'midterm');
  let html=batchPage({partner:role!=='teaser',package:partnerPackage,vertical:url.searchParams.get('vertical'),preview:preview==='partner'});
  if(role!=='teaser'){
   const ids=await redis('LRANGE','elab:updates',0,-1),updates=(await Promise.all(ids.map(id=>read('elab:update:'+id)))).filter(Boolean);
   if(updates.length)html=html.replace('  </main>',`<section class="partner-updates"><h2>Partner updates</h2>${updates.map(update=>`<article class="midterm-placeholder"><h3>${escape(update.title)}</h3><p style="white-space:pre-wrap">${escape(update.body)}</p></article>`).join('')}</section>  </main>`);
  }
  if(admin)html=html.replace('<main class="page">','<nav class="updates-banner" aria-label="Admin preview"><a href="/admin">Manage access and updates</a> · <a href="/?preview=teaser">Preview as Lead</a> · <a href="/?preview=partner">Preview as Partner</a>'+ (preview?` · Viewing ${preview==='teaser'?'Lead':'Partner'} preview`:'')+'</nav><main class="page">');
  return response(html,200,{'Content-Type':'text/html; charset=utf-8'});
 }catch{return url.pathname.startsWith('/admin/api/')?json({error:'Storage is temporarily unavailable. Please try again.'},503):page('Access is temporarily unavailable. Please try again shortly.','',503);}
}};}
