import assert from 'node:assert/strict';
import {fixtureStore,fixtureClient} from './worker_fixture.mjs';
import {Models} from '../cloudflare/models.js';
const {worker,storage}=fixtureStore();
function wav(seconds,silent=true){
  const b=new ArrayBuffer(44+seconds*32000),v=new DataView(b),bytes=new Uint8Array(b);
  for(const [offset,label] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])bytes.set(Buffer.from(label),offset);
  v.setUint32(4,b.byteLength-8,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);v.setUint32(40,b.byteLength-44,true);
  if(!silent)v.setInt16(44,16000,true);
  return b;
}
let requests=0;
worker.models.transcribe=async()=>{requests++;return 'Spoken words';};
const client=await fixtureClient(worker);
const created=await client.send('/api/stories','POST',JSON.stringify({language:'en',consent:true}),{'Content-Type':'application/json'});
const sid=(await created.json()).data.id,base='http://local/api/stories/'+sid,rec=crypto.randomUUID();
async function call(route,method='GET',body){
  return client.send('/api/stories/'+sid+route,method,body);
}
let first;
for(let i=0;i<10;i++){
  const clip=crypto.randomUUID();if(i===0)first=clip;
  assert.equal((await call('/clips/'+clip+'?position='+i+'&recording_id='+rec,'PUT',wav(30))).status,200);
}
assert.equal((await call('/clips/'+crypto.randomUUID()+'?position=10&recording_id='+rec,'PUT',wav(1))).status,413);
const silence=await call('/clips/'+first+'/transcribe','POST');
assert.equal((await silence.json()).data.status,'silent');assert.equal(requests,0);
assert.equal((await call('/recordings/'+rec+'/audio')).status,200);
const refund=await worker.reserve('sarvam');
assert.equal(await storage.get('quota:sarvam:total'),1);await refund(400);await refund(400);
assert.equal(await storage.get('quota:sarvam:total'),0);
const model=new Models({},async()=>{});
model.structured=async()=>({title:'Tea with friends',scenes:[{excerpt_id:1,scene:'Two people drink tea.'},{excerpt_id:2,scene:'...'}]});
const excerpts=[{excerpt_id:1,caption:'We drank tea.',clip_id:'one',source_start:0,source_end:13},{excerpt_id:2,caption:'We went home.',clip_id:'one',source_start:14,source_end:27}];
const board=await model.storyboard([{text:'We drank tea. We went home.'}],excerpts,{});
assert.equal(board.panels.length,2);assert.equal(board.panels[1].scene,excerpts[1].caption);assert.equal(board.generation_mode,'partial');
model.structured=async()=>({title:'Tea with friends',scenes:[{excerpt_id:1,scene:'Friends sitting.'},{excerpt_id:2,scene:'friends sitting!'}]});
const repeated=await model.storyboard([{text:'We drank tea. We went home.'}],excerpts,{});
assert.deepEqual(repeated.panels.map(panel=>panel.scene),excerpts.map(excerpt=>excerpt.caption));
worker.env.TURNSTILE_REQUIRED='yes';worker.env.TURNSTILE_SECRET='mock';worker.env.TURNSTILE_SITE_KEY='mock-site';
let verified=0;
const oldFetch=globalThis.fetch;
globalThis.fetch=async()=>{verified++;return Response.json({success:true,hostname:'local',action:'create-story'});};
try{
  async function create(token,ip='192.0.2.1'){
    const visitor=await fixtureClient(worker,null,'http://local',{'CF-Connecting-IP':ip});
    return visitor.send('/api/stories','POST',JSON.stringify({language:'en',consent:true,turnstile_token:token}),{'Content-Type':'application/json'});
  }
  assert.equal((await create('')).status,403);
  assert.equal(verified,0);
  for(let i=0;i<10;i++)assert.equal((await create('test-'+i)).status,201);
  assert.equal((await create('test-final')).status,429);
  assert.equal((await create('other-ip','192.0.2.2')).status,201);
}finally{globalThis.fetch=oldFetch;}
console.log('Five-minute server limit, silent audio preservation, refund, partial storyboard, Turnstile and per-network creation limits passed.');
