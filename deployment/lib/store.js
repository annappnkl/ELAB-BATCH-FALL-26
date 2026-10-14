export async function redis(...command) {
 const url=process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL, token=process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
 if(!url || !token)throw new Error('Storage is not configured');
 const response=await fetch(url,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(command),signal:AbortSignal.timeout(8000)});
 const data=await response.json();
 if(!response.ok || data.error)throw new Error('Storage unavailable');
 return data.result;
}
export const read=async key=>{const value=await redis('GET',key);return value?JSON.parse(value):null;};
export const write=(key,value)=>redis('SET',key,JSON.stringify(value));
export const grantKey=id=>'elab:grant:'+id;
export async function saveGrant(grant){await write(grantKey(grant.id),grant);await redis('SADD','elab:grants',grant.id);}
// Check and consume the invitation, create the grant and index it in one transaction.
export async function redeem(id,grant,now,expires){
 return redis('EVAL',`if tonumber(ARGV[3]) <= tonumber(ARGV[2]) then return 0 end
 if redis.call('EXISTS',KEYS[1]) == 1 then return 0 end
 local current=redis.call('GET',KEYS[4])
 if current then local inv=cjson.decode(current); if inv.revoked then return 0 end end
 redis.call('SET',KEYS[1],'used','PX',tonumber(ARGV[3])-tonumber(ARGV[2]))
 redis.call('SET',KEYS[2],ARGV[1]); redis.call('SADD',KEYS[3],ARGV[4]); return 1`,4,'elab:used:'+id,grantKey(grant.id),'elab:grants','elab:invite:'+id,JSON.stringify(grant),now,expires,grant.id);
}
