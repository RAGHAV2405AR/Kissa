import assert from 'node:assert/strict';
import { fixtureClient, fixtureStore } from './worker_fixture.mjs';

const {worker,storage}=fixtureStore();
worker.env.CONTENT_STUDIO_RECAP='yes';
const owner='a'.repeat(64), id='b'.repeat(32);
const token='c'.repeat(64);
const board={revision:'0',approved:true,format:'a5-v3',title:'The train ride',panels:[{caption:'We took the train.'}]};
const story={id,owner,version:0,board,clips:[],panel_art:{0:{version:'art'}},translations:{},token};
await storage.put('story:'+id,story);
await storage.put(`collection:${owner}:${id}`,id);
const client=await fixtureClient(worker,owner);
const base='/api/stories/'+id+'/comic/recap';
const wav=Buffer.alloc(32044);
wav.write('RIFF');wav.writeUInt32LE(32036,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);
wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(32000,40);
const job='6d0fa055-3fe3-4e96-9be8-b3a70fd01e8a';
const bucket='https://saas-prod-studio-app.s3.amazonaws.com';
const uploads='/test/narration.wav?X-Amz-Signature=test';
const exports='/dubbing/exports/'+job+'/hi-IN/audio?sig=test';
const calls=[];
let pending=true,invalidUpload=false;
const restore=globalThis.fetch;
globalThis.fetch=async(input,options)=>{
  const url=new URL(input),name=url.pathname;
  assert.equal(url.origin,name===uploads.split('?')[0]?bucket:'https://api.sarvam.ai');
  calls.push(name);
  if(name===uploads.split('?')[0]){
    assert.equal(options.method,'PUT');
    assert.equal(options.headers['x-ms-blob-type'],'BlockBlob');
    assert.equal(options.headers['api-subscription-key'],undefined);
    assert.deepEqual(Buffer.from(options.body),wav);
    return new Response(null,{status:201});
  }
  if(name===exports.split('?')[0]){
    assert.equal(options.headers,undefined);
    return new Response(wav,{headers:{'Content-Type':'audio/wav'}});
  }
  assert.equal(options.headers['api-subscription-key'],'mock');
  if(name==='/text-to-speech'){
    const {text}=JSON.parse(options.body);
    assert.match(text,/We took the train/);
    return Response.json({audios:[wav.toString('base64')]});
  }
  if(name==='/dubbing/jobs'){
    const body=JSON.parse(options.body);
    assert.equal(body.voice_cloning,false);
    assert.deepEqual(body.target_langs,['hi-IN']);
    assert.deepEqual(body.export_options,['audio']);
    return Response.json({data:{job_id:job,upload_url:invalidUpload?'https://invalid.example/upload':bucket+uploads}});
  }
  if(name.endsWith('/start'))return Response.json({data:{status:'queued'}});
  if(name.endsWith('/live-status'))return Response.json({data:{status:pending?'in_progress':'completed'}});
  if(name.endsWith('/export-status'))return Response.json({data:{exports:[{target_language:'hi-IN',export_type:'audio',status:'completed',download_url:'https://api.sarvam.ai'+exports}]}});
  assert.fail('Unexpected Content Studio request');
};
const create=(consent,language='hi-IN')=>client.send(base,'POST',JSON.stringify({consent,language}),{'Content-Type':'application/json'});
try{
  const comicResponse=await client.send('/api/stories/'+id+'/comic');
  assert.equal((await comicResponse.json()).data.recap_default_language,'en-IN');
  const storedStory=await storage.get('story:'+id);
  for(const [caption,expected] of [['हम ट्रेन में गए।','hi-IN'],['हम train में गए थे।','hi-IN'],['আমরা বাজারে গেলাম।',null]]){
    await storage.put('story:'+id,{...storedStory,board:{...board,panels:[{caption}]}});
    assert.equal((await (await client.send('/api/stories/'+id+'/comic')).json()).data.recap_default_language,expected);
  }
  await storage.put('story:'+id,storedStory);
  assert.equal((await create(false)).status,422);
  assert.equal(calls.length,0);
  assert.deepEqual((await (await create(true)).json()).data,{status:'pending',panels:[0]});
  assert.equal((await create(true)).status,200);
  assert.equal(calls.filter(call=>call==='/dubbing/jobs').length,1);
  assert.equal((await (await client.send(base+'/status')).json()).data.status,'pending');
  pending=false;
  assert.equal((await (await client.send(base+'/status')).json()).data.status,'ready');
  const audio=await client.send(base+'/audio');
  assert.equal(audio.status,200);
  assert.deepEqual(Buffer.from(await audio.arrayBuffer()),wav);
  const ownerStory=await storage.get('story:'+id);
  assert.equal((await (await client.send('/api/stories/'+id+'/comic')).json()).data.token,token);
  const stranger=await fixtureClient(worker,'d'.repeat(64));
  assert.equal((await stranger.send(base+'/audio')).status,404);
  await storage.put('story:'+id,{...ownerStory,board:{...board,title:'Changed story'}});
  assert.equal((await client.send(base+'/audio')).status,404);
  invalidUpload=true;
  assert.equal((await create(true)).status,502);
  assert.equal(calls.filter(call=>call.endsWith('/start')).length,1);
}finally{globalThis.fetch=restore;}
console.log('Content Studio consent, signed upload, preset voice, job reuse, polling, owner-only audio and QR preservation passed.');

const shared=fixtureStore();
shared.worker.env.CONTENT_STUDIO_RECAP='yes';
let submitted=0;
shared.worker.models.recapNarration=async()=>wav;
shared.worker.models.dubRecap=async()=>{submitted++;return 'dub_'+submitted;};
for(let index=0;index<4;index++){
  const ownerId=String(index+1).repeat(64);
  const storyId=String(index+1).repeat(32);
  await shared.storage.put('story:'+storyId,{...story,id:storyId,owner:ownerId,token:null});
  await shared.storage.put(`collection:${ownerId}:${storyId}`,storyId);
  const account=await fixtureClient(shared.worker,ownerId);
  const result=await account.send(`/api/stories/${storyId}/comic/recap`,'POST',JSON.stringify({language:'hi-IN',consent:true}),{'Content-Type':'application/json'});
  assert.equal(result.status,index<3?200:429);
}
assert.equal(submitted,3);
console.log('The fourth dubbed recap across four different collections was blocked before provider submission.');
