import assert from 'node:assert/strict';
import { fixtureClient, fixtureStore } from './worker_fixture.mjs';
import { BOOK_FORMAT } from '../cloudflare/comicFactory.js';

const {worker,storage}=fixtureStore();
worker.env.PRISM_SCENE_REVIEW='yes';
const owner='a'.repeat(64), id='b'.repeat(32), clipId=crypto.randomUUID();
const first='We shared tea.', second='We took the train home.';
const transcript=first+' '+second;
const firstPanel={clip_id:clipId,caption:first,scene:'We boarded a spaceship.',source_start:0,source_end:first.length};
const secondPanel={clip_id:clipId,caption:second,scene:'The friends ride the train home.',source_start:first.length+1,source_end:transcript.length};
const board={title:'Tea before the train',revision:'0',format:BOOK_FORMAT,approved:false,panels:[firstPanel,secondPanel]};
await storage.put('story:'+id,{id,owner,clips:[{id:clipId,position:0,transcript_raw:transcript,transcript_edited:null}],edits:{},followups:[],version:0,board,translations:{}});
await storage.put(`collection:${owner}:${id}`,id);
const client=await fixtureClient(worker,owner);
const request=(path,method='GET',body)=>client.send('/api/stories/'+id+path,method,JSON.stringify(body),{'Content-Type':'application/json'});
let calls=0, unavailable=false;
const fetchBefore=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
  calls++;
  assert.equal(url,'https://api.sarvam.ai/v2/systemone');
  assert.equal(options.headers['api-subscription-key'],'mock');
  const body=JSON.parse(options.body);
  assert.equal(body.model,'sarvam-prism');
  assert.deepEqual(body.state.transcript,[transcript]);
  if(unavailable)return new Response(null,{status:503});
  const answers={};
  for(const [key,question] of Object.entries(body.questions)){
    assert.equal(question.type,'noul');
    const index=Number(key.split('_').at(-1));
    const scene=body.state.scenes.find(item=>item.index===index+1);
    answers[key]={type:'noul',noul:scene.scene.includes('spaceship')?0.03:0.97};
  }
  return Response.json({model:'sarvam-prism',answers});
};
try{
  const rejected=await request('/approve','POST',board);
  assert.deepEqual((await rejected.json()).data,{scene_review:{flagged:[0]}});
  assert.equal((await request('/comic/generate','POST',{panel:0})).status,409);
  unavailable=true;
  const corrected={...board,panels:[{...firstPanel,scene:first},secondPanel]};
  assert.equal((await request('/approve','POST',corrected)).status,502);
  assert.equal((await (await request('/storyboard')).json()).data.approved,false);
  unavailable=false;
  const approved=await request('/approve','POST',corrected);
  assert.equal((await approved.json()).data.approved,true);
  worker.models.bookImage=async()=>({mime:'image/jpeg',buffer:new Uint8Array([255,216,255,0,0,0,0,0,0,0,0,0]).buffer});
  assert.equal((await request('/comic/generate','POST',{panel:0})).status,200);
  const existing=(await (await request('/comic')).json()).data.panel_art[0];
  assert.equal((await request('/comic/panel/0','PATCH',{caption:first,scene:firstPanel.scene})).status,422);
  assert.deepEqual((await (await request('/comic')).json()).data.panel_art[0],existing);
  assert.equal(calls,4);
}finally{
  globalThis.fetch=fetchBefore;
}
console.log('Prism approval, provider failure, corrected scene, art generation and preservation passed.');
