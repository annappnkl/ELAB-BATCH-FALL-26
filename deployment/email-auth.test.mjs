import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sendCode,verifyCode} from './lib/email-auth.js';

test('email codes expire, lock after five failures, bind to one invitation/browser, and cannot be reused',async()=>{
 const oldFetch=globalThis.fetch;
 Object.assign(process.env,{SESSION_SECRET:'test-secret-for-email-code-verification',KV_REST_API_URL:'https://redis.test',KV_REST_API_TOKEN:'test',RESEND_API_KEY:'test',AUTH_EMAIL_FROM:'E-Lab <access@elab.tum-ai.com>'});
 const db=new Map();let email,failSend=false;
 globalThis.fetch=async(url,options)=>{
  if(url==='https://api.resend.com/emails'){email=JSON.parse(options.body);return new Response('{}',{status:failSend?503:200});}
  const [command,...args]=JSON.parse(options.body);let result=null;
  if(command==='SET'){if(!args.includes('NX')||!db.has(args[0])){db.set(args[0],args[1]);result='OK';}}
  if(command==='GET')result=db.get(args[0])??null;
  if(command==='INCR'){result=Number(db.get(args[0])||0)+1;db.set(args[0],String(result));}
  if(command==='DEL')result=db.delete(args[0])?1:0;
  if(command==='EXPIRE')result=1;
  if(command==='EVAL'){
   const [script,,key,digest,now,nonce,invitationId]=args;assert.ok(script.includes('record.context.id~=ARGV[4]'));
   result='';const raw=db.get(key);
   if(raw){const record=JSON.parse(raw);if(record.expires<=Number(now)||record.attempts>=5)db.delete(key);else if(record.context.nonce===nonce&&record.context.id===invitationId){record.attempts++;if(record.hash===digest){db.delete(key);result=JSON.stringify(record.context);}else db.set(key,JSON.stringify(record));}}
  }
  return Response.json({result});
 };
 const context={id:'invite-a',nonce:'browser-a',email:'recipient@example.test'};
 const create=async binding=>{const id=await sendCode(binding,context,context.email);return {id,code:email.text.match(/code is (\d{6})/)[1]};};
 try{
  const first=await create('first');
  assert.equal(await sendCode('first',context,context.email),first.id);
  await assert.rejects(()=>sendCode('first',{...context,nonce:'another-browser'},context.email),/Wait a minute/);assert.deepEqual(email.to,['recipient@example.test']);assert.ok(!JSON.stringify([...db.values()]).includes(first.code));
  assert.equal(await verifyCode(first.id,first.code,'browser-b',context.id),null);
  assert.equal(await verifyCode(first.id,first.code,context.nonce,'invite-b'),null);
  assert.deepEqual(await verifyCode(first.id,first.code,context.nonce,context.id),context);
  assert.equal(await verifyCode(first.id,first.code,context.nonce,context.id),null);
  const expired=await create('expired'),key='elab:email-code:'+expired.id,record=JSON.parse(db.get(key));record.expires=Date.now()-1;db.set(key,JSON.stringify(record));assert.equal(await verifyCode(expired.id,expired.code,context.nonce,context.id),null);
  const locked=await create('locked');for(let i=0;i<5;i++)assert.equal(await verifyCode(locked.id,'000000',context.nonce,context.id),null);assert.equal(await verifyCode(locked.id,locked.code,context.nonce,context.id),null);
  await assert.rejects(()=>sendCode('first',context,context.email),/Wait a minute/);
  const before=[...db.keys()].filter(k=>k.startsWith('elab:email-code:')).length;failSend=true;await assert.rejects(()=>create('delivery-failure'),/Could not send/);assert.equal([...db.keys()].filter(k=>k.startsWith('elab:email-code:')).length,before);
  delete process.env.RESEND_API_KEY;await assert.rejects(()=>create('missing-configuration'),/not configured/);assert.equal(db.has('elab:email-cooldown:missing-configuration'),false);
 }finally{globalThis.fetch=oldFetch;}
});
