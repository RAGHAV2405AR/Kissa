import assert from 'node:assert/strict';
import { fixtureClient, fixtureStore } from './worker_fixture.mjs';

const {worker,storage}=fixtureStore();
const owner='a'.repeat(64),other='b'.repeat(64);
const [train,tea,draft,foreign]=['1','2','3','4'].map(value=>value.repeat(32));
for(const [id,ownerId,title,caption,approved] of [
  [train,owner,'Train day','Rain fell on the tracks.',true],
  [tea,owner,'Sunday tea','We sat in the kitchen.',true],
  [draft,owner,'Private draft','Draft words.',false],
  [foreign,other,'Other household','Unrelated private story.',true],
]){
  await storage.put('story:'+id,{id,owner:ownerId,version:0,board:{revision:'0',title,approved,panels:[{caption}]}});
  await storage.put(`collection:${ownerId}:${id}`,id);
}
const client=await fixtureClient(worker,owner);
const search=query=>client.send('/api/stories/search','POST',JSON.stringify({query}),{'Content-Type':'application/json'});
const makeVector=first=>[first,Math.sqrt(1-first*first),...Array(766).fill(0)];
let requests=0,broken=false;
const fetchBefore=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
  requests++;
  assert.equal(url,'https://api.sarvam.ai/v2/embeddings');
  assert.equal(options.headers['api-subscription-key'],'mock');
  const body=JSON.parse(options.body);
  assert.equal(body.model,'embeddinggemma-2');
  assert.deepEqual(body.input.slice(0,2).sort(),['title: Sunday tea | text: We sat in the kitchen.','title: Train day | text: Rain fell on the tracks.']);
  assert.equal(body.input[2],'task: search result | query: a wet journey');
  if(broken)return Response.json({data:[]});
  return Response.json({data:body.input.map((input,index)=>({index,embedding:makeVector(input.includes('Sunday tea')?0.2:1)})).reverse()});
};
try{
  const unauthorized=await worker.fetch(new Request('http://local/api/stories/search',{method:'POST',headers:{Origin:'http://local'},body:'{}'}));
  assert.equal(unauthorized.status,403);
  assert.equal((await search('   ')).status,422);
  assert.equal(requests,0);
  const good=await search('a wet journey');
  assert.deepEqual((await good.json()).data,[train,tea]);
  broken=true;
  assert.equal((await search('a wet journey')).status,502);
  assert.equal(requests,2);
}finally{
  globalThis.fetch=fetchBefore;
}
console.log('Token Factory search ranking, owner isolation, draft exclusion and unavailable provider handling passed.');
