import assert from 'node:assert/strict';
import {BOOK_FORMAT, MAX_PANELS, comicPageGroups, comicPanelDimensions} from '../cloudflare/comicFactory.js';
import {fixtureStore,fixtureClient} from './worker_fixture.mjs';
const {worker,storage}=fixtureStore();
const clipId=crypto.randomUUID(),storyId=crypto.randomUUID().replaceAll('-',''),owner='a'.repeat(64);
const text='We boarded a train. We watched the sunset.';
const board={title:'The train',format:'a5-v2',generation_mode:'sarvam',revision:'0',approved:true,panels:[
  {clip_id:clipId,caption:'We boarded a train.',scene:'Boarding a train',source_start:0,source_end:19},
  {clip_id:clipId,caption:'We watched the sunset.',scene:'Sunset from train',source_start:20,source_end:42}
]};
const story={id:storyId,owner,clips:[{id:clipId,position:0,duration_ms:1000,transcript_raw:text,transcript_edited:null}],edits:{},followups:[],version:0,board,art:null,attempts:0,translations:{},token:null};
await storage.put('story:'+storyId,story);
await storage.put(`collection:${owner}:${storyId}`,storyId);
const client=await fixtureClient(worker,owner);
let calls=0,shouldFail=true;
worker.models.bookImage=async()=>{calls++;if(shouldFail)throw new Error('provider failure');return {mime:'image/jpeg',buffer:new Uint8Array([255,216,255,calls,0,0,0,0,0,0,0,0]).buffer};};
async function request(path='',method='GET',body){
  const response=await client.send('/api/stories/'+storyId+path,method,body?JSON.stringify(body):undefined,{'Content-Type':'application/json'});
  return {status:response.status,body:await response.json()};
}
assert.equal((await request('/comic/generate','POST',{panel:0})).status,500);
assert.equal((await request('/comic')).body.data.panel_art[0],null);
shouldFail=false;
assert.equal((await request('/comic/generate','POST',{panel:0})).status,200);
assert.equal((await request('/comic/generate','POST',{panel:1})).body.data.art_ready,true);
const before=(await request('/comic')).body.data.panel_art;
assert.equal((await request('/comic/generate','POST',{panel:1,redraw:true})).status,200);
const after=(await request('/comic')).body.data.panel_art;
assert.equal(before[0].version,after[0].version);
assert.notEqual(before[1].version,after[1].version);
assert.equal((await request('/comic/panel/1','PATCH',{caption:'Invented event',scene:'Invented'})).status,400);
const publication=(await request('/publish','POST',{consent:true})).body.data;
assert.equal((await worker.fetch(new Request('http://local/api/listen/'+publication.token))).status,200);
assert.equal((await request('/comic/panel/1','PATCH',{caption:'We watched the sunset.',scene:'Sunset from a new angle'})).status,200);
assert.equal((await request('/comic')).body.data.panel_art[0].version,before[0].version);
assert.equal((await request('/comic')).body.data.panel_art[1],null);
assert.equal((await worker.fetch(new Request('http://local/api/listen/'+publication.token))).status,200);
assert.equal((await request('/publish','DELETE')).status,200);
assert.equal((await worker.fetch(new Request('http://local/api/listen/'+publication.token))).status,404);
const shortPanels=Array.from({length:4},()=>({caption:'Short caption'}));
assert.deepEqual(comicPageGroups(shortPanels,['Short','x'.repeat(150),'Short','Short'],'a5-v2'),[[0],[1],[2,3]]);
assert.deepEqual(comicPanelDimensions(shortPanels,0,'a5-v2'),{width:1024,height:768});
assert.deepEqual(comicPanelDimensions(shortPanels,0,BOOK_FORMAT),{width:1024,height:1024});
worker.env.COMIC_FACTORY_PUBLIC='yes';worker.env.COMIC_FACTORY_PUBLIC_HF_TOKEN='mock';
assert.equal(worker.models.bookProvider(false),'comic-factory-public-sdxl');
assert.equal(worker.models.bookProvider(true),'workers-ai-flux');
let publicRequests=0;
worker.models.publicBookImage=async()=>{publicRequests++;return {mime:'image/jpeg',provider:'comic-factory-public-sdxl',buffer:new Uint8Array([255,216,255,0,0,0,0,0,0,0,0,0]).buffer};};
assert.equal((await request('/comic/generate','POST',{panel:1})).status,400);
assert.equal(publicRequests,0);
assert.equal((await request('/comic/generate','POST',{panel:1,consent_public:true})).status,200);
assert.equal(publicRequests,1);
const rendered=(await request('/comic')).body.data.panel_art;
assert.equal(rendered[1].provider,'comic-factory-public-sdxl');
const secondImage=await client.send('/api/stories/'+storyId+'/comic/art/1').then(response=>response.arrayBuffer());
worker.models.publicBookImage=async()=>({mime:'image/jpeg',provider:'comic-factory-public-sdxl',buffer:secondImage});
const duplicate=await request('/comic/generate','POST',{panel:0,redraw:true,consent_public:true});
assert.equal(duplicate.status,502);
assert.match(duplicate.body.error,/repeated an illustration/);
assert.deepEqual((await request('/comic')).body.data.panel_art[0],rendered[0]);
const replacement=new Uint8Array([255,216,255,90,0,0,0,0,0,0,0,0]).buffer;
worker.models.publicBookImage=async()=>({mime:'image/jpeg',provider:'comic-factory-public-sdxl',buffer:replacement});
const retry=await request('/comic/generate','POST',{panel:0,redraw:true,consent_public:true});
assert.equal(retry.status,200);
assert.equal(retry.body.data.panel_art[0].attempts,rendered[0].attempts+1);
// Exercise generation and approval using real transcript offsets and a mocked Sarvam result.
worker.models.structured=async(prompt,{excerpts},name,schema)=>{
  assert.equal(schema.properties.scenes.maxItems,MAX_PANELS);
  return {title:'A long afternoon',scenes:excerpts.map(item=>({excerpt_id:item.excerpt_id,scene:item.caption}))};
};
const savedStory=await storage.get('story:'+storyId);
for(const [given,expected] of [[3,3],[18,16],[25,20]]){
  const transcript=Array.from({length:given},(_,i)=>`We reached stop ${i+1} along the way.`).join(' ');
  await storage.put('story:'+storyId,{...savedStory,board:null,clips:[{...savedStory.clips[0],transcript_raw:transcript}]});
  const result=await request('/storyboard','POST');
  assert.equal(result.status,200);
  const generated=result.body.data;
  assert.equal(generated.format,BOOK_FORMAT);
  assert.equal(generated.panels.length,expected);
  assert.equal(generated.panels[0].source_start,0);
  assert.equal(generated.panels.at(-1).source_end,transcript.length);
  generated.panels.forEach((panel,index)=>{
    assert.equal(transcript.slice(panel.source_start,panel.source_end),panel.caption);
    if(index>0)assert.ok(panel.source_start>=generated.panels[index-1].source_end);
  });
  const pages=comicPageGroups(generated.panels,Array(expected).fill('x'.repeat(155)),generated.format);
  assert.deepEqual(pages.map(page=>page.length),expected===3?[3]:Array(expected/4).fill(4));
  assert.equal((await request('/approve','POST',generated)).status,200);
}
const laterImage=new Uint8Array([255,216,255,19,0,0,0,0,0,0,0,0]).buffer;
worker.models.publicBookImage=async(board,panel,details,index)=>{
  assert.equal(index,19);
  assert.equal(panel.caption,'We reached stop 25 along the way.');
  return {buffer:laterImage,mime:'image/jpeg',provider:'comic-factory-public-sdxl'};
};
assert.equal((await request('/comic/generate','POST',{panel:19,consent_public:true})).status,200);
const served=await client.send('/api/stories/'+storyId+'/comic/art/19');
assert.equal(served.status,200);
assert.deepEqual(await served.arrayBuffer(),laterImage);
worker.env.COMIC_TEXT_RENDERER='flux';
worker.env.COLLECTION_IMAGE_DAILY_LIMIT='21';
assert.equal((await request('/comic')).body.data.image_provider,'workers-ai-flux');
assert.equal((await request('/comic/generate','POST',{panel:0})).status,200);
assert.deepEqual(await (await client.send('/api/stories/'+storyId+'/comic/art/19')).arrayBuffer(),laterImage);
console.log('Comic generation, retry, independent redraw, caption grounding, stable QR, revocation, layout and provider consent passed.');
