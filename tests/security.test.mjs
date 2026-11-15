import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
const env={OPENAI_API_KEY:'synthetic-test',RATE_LIMITER:{limit:async()=>({success:true})}};
const request=(body,path='/api/debate')=>new Request('https://example.test'+path,{method:'POST',headers:{'CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify(body)});
const good={philosopher:'kant',round:0,topic:'AI ethics'};
test('invalid input never reaches provider',async()=>{
 let calls=0;const old=globalThis.fetch;
 globalThis.fetch=async()=>{calls++;return new Response('data: [DONE]\n\n');};
 try{
 for(const body of [{...good,topic:'a'.repeat(201)},{...good,round:3},{...good,philosopher:'constructor'},{...good,injections:['a'.repeat(301)]},{...good,priorRoundPositions:{invalid:'x'}},{...good,topic:'a'.repeat(70000)}]){
  const r=await worker.fetch(request(body),env);await r.text();
  assert.ok([400,413].includes(r.status),String(r.status));
 }
 assert.equal(calls,0);
 }finally{globalThis.fetch=old;}
});
test('missing or denied limiter fails closed',async()=>{
 let calls=0;const old=globalThis.fetch;globalThis.fetch=async()=>{calls++;return new Response('');};
 try {
  assert.equal((await worker.fetch(request(good),{})).status,503);
  assert.equal((await worker.fetch(request(good),{...env,RATE_LIMITER:{limit:async()=>({success:false})}})).status,429);
  assert.equal(calls,0);
 }finally{globalThis.fetch=old;}
});
test('valid debate streams with capped output and shared IP limiter key',async()=>{
 let sent,key;const old=globalThis.fetch;
 globalThis.fetch=async(_url,options)=>{sent=JSON.parse(options.body);return new Response('data: {"choices":[{"delta":{"content":"hello"}}]}\n\ndata: [DONE]\n\n');};
 try{
 const r=await worker.fetch(request(good),{...env,RATE_LIMITER:{limit:async({key:k})=>{key=k;return {success:true};}}});
 assert.equal(r.status,200);assert.match(await r.text(),/hello/);assert.equal(sent.max_tokens,1600);assert.equal(key,'inquiring-agents:192.0.2.1');
 }finally{globalThis.fetch=old;}
});
