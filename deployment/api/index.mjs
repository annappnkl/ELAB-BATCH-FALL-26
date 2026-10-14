import {readFileSync} from 'node:fs';
import {createHmac, timingSafeEqual, scryptSync} from 'node:crypto';

const equal = (a,b) => a.length === b.length && timingSafeEqual(Buffer.from(a),Buffer.from(b));
const sign = (value,secret) => createHmac('sha256',secret).update(value).digest('base64url');
const login = (error='') => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Partner access · TUM.ai E-Lab</title><link rel="stylesheet" href="/styles.css"><style>body{background:#f5f0fc}.access{max-width:480px;margin:12vh auto;padding:36px;background:white;border:1px solid #e0daec;border-radius:24px}h1{font-size:42px;letter-spacing:-2px;font-weight:400;margin:0 0 24px}p{color:#756b82;line-height:1.6}label{display:block;margin-top:20px}input,button{box-sizing:border-box;width:100%;padding:14px 18px;border-radius:12px;font:inherit}input{margin-top:8px;border:1px solid #ddd5e9}button{margin-top:24px;border:0;background:#1a0843;color:white;cursor:pointer}@media(max-width:540px){.access{margin:40px 20px;padding:28px}}</style><main class="access"><h1>Partner access</h1><p>Updates on teams and individuals will appear here throughout the batch.</p>${error ? '<p role="alert">Name or password incorrect.</p>' : ''}<form method="post" action="/login"><label>Name<input name="name" autocomplete="username" required maxlength="80"></label><label>Password<input type="password" name="password" autocomplete="current-password" required maxlength="256"></label><button>Sign in</button></form></main></html>`;

export default {async fetch(request) {
 const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'self' 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
 const response=(body,status=200,extra={})=>new Response(body,{status,headers:{...headers,...extra}});
 const url=new URL(request.url);
 const secret=process.env.SESSION_SECRET;
 let partners;
 try {partners=JSON.parse(process.env.PARTNER_CREDENTIALS || '{}');} catch {partners={};}
 if(!secret || secret.length<32 || !Object.keys(partners).length) return response('Partner access is being configured.',503);
 let authenticated=false;
 try {
  const token=(request.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('elab_session='))?.slice(13);
  if(token){const [payload,signature]=token.split('.'); const session=JSON.parse(Buffer.from(payload,'base64url').toString()); authenticated=equal(signature||'',sign(payload,secret)) && session.expires>Date.now() && session.expires<Date.now()+86400001 && !!partners[session.name] && session.version===sign(JSON.stringify(partners[session.name]),secret);}
 } catch {}
 if(url.pathname==='/login' && request.method==='POST'){
  if(request.headers.get('origin')!==url.origin) return response('Forbidden',403);
  if(Number(request.headers.get('content-length'))>4096) return response('Request too large',413);
  const text=await request.text(); if(text.length>4096)return response('Request too large',413);
  const form=new URLSearchParams(text); const name=(form.get('name')||'').trim().toLowerCase(); const password=form.get('password')||'';
  const record=partners[name]; const salt=record?.salt || 'unknown-account';
  const hash=scryptSync(password.slice(0,256),salt,32).toString('hex');
  if(!record || !equal(hash,record.hash||''))return response(login(true),401,{'Content-Type':'text/html; charset=utf-8'});
  const payload=Buffer.from(JSON.stringify({name,expires:Date.now()+86400000,version:sign(JSON.stringify(record),secret)})).toString('base64url');
  return response('',303,{'Location':'/','Set-Cookie':`elab_session=${payload}.${sign(payload,secret)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=86400`});
 }
 if(!['GET','HEAD'].includes(request.method))return response('Method not allowed',405);
 if(!authenticated) return response(login(),200,{'Content-Type':'text/html; charset=utf-8'});
 if(!['/','/index.html','/api/index'].includes(url.pathname))return response('Not found',404);
 return response(request.method==='HEAD'?'':readFileSync(new URL('../private/index.html',import.meta.url)),200,{'Content-Type':'text/html; charset=utf-8'});
}};
