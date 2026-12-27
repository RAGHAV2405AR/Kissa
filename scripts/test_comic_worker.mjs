import assert from 'node:assert/strict';
import {comicPageGroups, comicPanelDimensions} from '../cloudflare/comicFactory.js';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const code=(await readFile('cloudflare/worker.js','utf8'))
  .replace("import { DurableObject } from 'cloudflare:workers';","class DurableObject {}")
  .replace("'./models.js'",JSON.stringify(pathToFileURL(resolve('cloudflare/models.js')).href))
  .replace("'./labs.js'",JSON.stringify(pathToFileURL(resolve('cloudflare/labs.js')).href))
  .replace("'./comic.js'",JSON.stringify(pathToFileURL(resolve('cloudflare/comic.js')).href));
const {MemoryStore}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
export function fixtureStore(){
  const values=new Map();
  const storage={
    get:async key=>structuredClone(values.get(key)),
    put:async (key,value)=>{for(const [k,v] of typeof key==='string'?[[key,value]]:Object.entries(key))values.set(k,structuredClone(v));},
    list:async ({prefix})=>new Map([...values].filter(([k])=>k.startsWith(prefix))),
    delete:async key=>{for(const k of Array.isArray(key)?key:[key])values.delete(k);},
    transaction:async fn=>fn(storage)
  };
  const worker=new MemoryStore({storage},{AUTH_SHARE_SECRET:'test-only-share-encryption-key-with-32-bytes',SARVAM_API_KEY:'mock',AI:{},SARVAM_DAILY_LIMIT:'120',SARVAM_TOTAL_LIMIT:'600',IMAGE_DAILY_LIMIT:'30',IMAGE_TOTAL_LIMIT:'120'});
  return {worker,storage,values};
}
export async function fixtureClient(worker, legacy=null, origin='http://local', headers={}) {
  const response=await worker.fetch(new Request(origin+'/api/session',{headers:{...headers,...(legacy?{cookie:'kissa_collection='+legacy}:{})}}));
  assert.equal(response.status,200);
  let cookie=response.headers.get('set-cookie').split(';')[0];
  let csrf=(await response.json()).data.csrf;
  return {get cookie(){return cookie;},get csrf(){return csrf;},async send(path,method='GET',body,extra={}){
    const result=await worker.fetch(new Request(origin+path,{method,headers:{...headers,cookie,Origin:origin,'X-Kissa-CSRF':csrf,...extra},body}));
    if(result.headers.get('set-cookie'))cookie=result.headers.get('set-cookie').split(';')[0];
    return result;
  }};
}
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
worker.models.bookImage=async()=>{calls++;if(shouldFail)throw new Error('provider failure');return {mime:'image/jpeg',buffer:new Uint8Array([255,216,255,0,0,0,0,0,0,0,0,0]).buffer};};
const url='http://local/api/stories/'+storyId;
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
assert.deepEqual(comicPageGroups(shortPanels,shortPanels.map(panel=>panel.caption)),[[0,1,2,3]]);
assert.deepEqual(comicPanelDimensions(shortPanels,0),{width:1024,height:768});
assert.deepEqual(comicPanelDimensions(shortPanels,1),{width:768,height:1024});
assert.deepEqual(comicPageGroups(shortPanels,['Short','x'.repeat(150),'Short','Short']),[[0],[1],[2,3]]);
worker.env.COMIC_FACTORY_PUBLIC='yes';worker.env.COMIC_FACTORY_PUBLIC_HF_TOKEN='mock';
assert.equal(worker.models.bookProvider(false),'comic-factory-public-sdxl');
assert.equal(worker.models.bookProvider(true),'workers-ai-flux');
let publicRequests=0;
worker.models.publicBookImage=async()=>{publicRequests++;return {mime:'image/jpeg',provider:'comic-factory-public-sdxl',buffer:new Uint8Array([255,216,255,0,0,0,0,0,0,0,0,0]).buffer};};
assert.equal((await request('/comic/generate','POST',{panel:1})).status,400);
assert.equal(publicRequests,0);
assert.equal((await request('/comic/generate','POST',{panel:1,consent_public:true})).status,200);
assert.equal(publicRequests,1);
assert.equal((await request('/comic')).body.data.panel_art[1].provider,'comic-factory-public-sdxl');
console.log('Comic generation, retry, independent redraw, caption grounding, stable QR, revocation, layout and provider consent passed.');
