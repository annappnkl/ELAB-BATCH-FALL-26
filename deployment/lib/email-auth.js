import {randomBytes,randomInt,createHmac} from 'node:crypto';
import {redis} from './store.js';
const digest=(id,code)=>createHmac('sha256',process.env.SESSION_SECRET).update(id+':'+code).digest('hex');
export async function sendCode(binding,context,recipient){
 if(!process.env.RESEND_API_KEY)throw Error('Email verification is not configured');
 const limited=await redis('SET','elab:email-cooldown:'+binding,'1','NX','EX',60);
 if(!limited){
  const pending=await redis('GET','elab:email-pending:'+binding+':'+context.nonce);
  const raw=pending&&await redis('GET','elab:email-code:'+pending);
  const record=raw?JSON.parse(raw):null;
  if(record&&record.expires>Date.now()&&record.attempts<5&&JSON.stringify(record.context)===JSON.stringify(context))return pending;
  throw Error('Wait a minute before requesting another code');
 }
 const count=await redis('INCR','elab:email-hour:'+binding);
 if(count===1)await redis('EXPIRE','elab:email-hour:'+binding,3600);
 if(count>5)throw Error('Too many code requests. Try again in an hour');
 const id=randomBytes(24).toString('hex'),code=String(randomInt(100000,1000000));
 await redis('SET','elab:email-code:'+id,JSON.stringify({hash:digest(id,code),context,expires:Date.now()+600000,attempts:0}),'EX',600);
 try{
 const result=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:process.env.AUTH_EMAIL_FROM||'E-Lab <access@elab.tum-ai.com>',to:[recipient],subject:'Your E-Lab access code',text:`Your E-Lab access code is ${code}.\n\nIt expires in 10 minutes. Enter it in the browser where you requested access.\n\nIf you did not request this code, ignore this email. Do not share the code.`}),signal:AbortSignal.timeout(10000)});
 if(!result.ok)throw Error('Email delivery failed');
 }catch{await redis('DEL','elab:email-code:'+id);throw Error('Could not send the code. Please try again later');}
 await redis('SET','elab:email-pending:'+binding+':'+context.nonce,id,'EX',600);
 return id;
}
export async function verifyCode(id,code,nonce,invitationId){
 if(!/^[a-f0-9]{48}$/.test(id)||!/^\d{6}$/.test(code))return null;
 const result=await redis('EVAL',`-- elab-email-verify
 local value=redis.call('GET',KEYS[1]); if not value then return '' end
 local record=cjson.decode(value)
 if record.expires<=tonumber(ARGV[2]) or record.attempts>=5 then redis.call('DEL',KEYS[1]); return '' end
 if record.context.nonce~=ARGV[3] or record.context.id~=ARGV[4] then return '' end
 record.attempts=record.attempts+1
 if record.hash~=ARGV[1] then redis.call('SET',KEYS[1],cjson.encode(record),'KEEPTTL'); return '' end
 redis.call('DEL',KEYS[1]); return cjson.encode(record.context)`,1,'elab:email-code:'+id,digest(id,code),Date.now(),nonce,invitationId);
 return result?JSON.parse(result):null;
}
