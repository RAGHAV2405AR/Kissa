import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const code=(await readFile('cloudflare/worker.js','utf8'))
  .replace("import { DurableObject } from 'cloudflare:workers';","class DurableObject {}")
  .replace("'./models.js'",JSON.stringify(pathToFileURL(resolve('cloudflare/models.js')).href))
  .replace("'./labs.js'",JSON.stringify(pathToFileURL(resolve('cloudflare/labs.js')).href))
  .replace("'./comic.js'",JSON.stringify(pathToFileURL(resolve('cloudflare/comic.js')).href))
  .replace("'./comicFactory.js'",JSON.stringify(pathToFileURL(resolve('cloudflare/comicFactory.js')).href));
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
