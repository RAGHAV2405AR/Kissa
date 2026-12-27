import assert from 'node:assert/strict';
import {sdxlPanelPrompts} from '../cloudflare/comic.js';
import {renderFactory, factoryConfigured, SDXL_MODEL, renderPublicFactory, PUBLIC_SDXL_ORIGIN} from '../cloudflare/factoryRenderer.js';
const env={COMIC_FACTORY_SPACE_URL:'https://example.hf.space',COMIC_FACTORY_HF_TOKEN:'test-token',COMIC_FACTORY_PUBLIC_HF_TOKEN:'public-test-token',COMIC_FACTORY_RENDER_KEY:'test-key'};
const dimensions={width:1024,height:768};
assert.equal(factoryConfigured(env),true);
assert.equal(factoryConfigured({}),false);
let calls=[];
const fetcher=async(url,options)=>{
  calls.push({url,options});
  if(options.method==='POST')return Response.json({event_id:'mock-job'});
  return new Response('event: heartbeat\ndata: null\n\nevent: complete\ndata: '+JSON.stringify([{model:SDXL_MODEL,width:1024,height:768,image:'test-image'}])+'\n\n');
};
assert.equal(await renderFactory(env,'A grounded panel',dimensions,[{buffer:new Uint8Array([1,2,3]).buffer}],fetcher),'test-image');
assert.equal(calls.length,2);
assert.equal(calls[0].options.headers.Authorization,'Bearer test-token');
assert.equal(JSON.parse(calls[0].options.body).data[3][0],'AQID');
await assert.rejects(()=>renderFactory({...env,COMIC_FACTORY_SPACE_URL:'https://untrusted.example'},'panel',dimensions,[],fetcher));
await assert.rejects(()=>renderFactory(env,'panel',dimensions,[],async(url,options)=>options.method==='POST'?Response.json({event_id:'job'}):new Response('event: error\ndata: null\n\n')));
console.log('Private Comic Factory endpoint, structured response, references and failures passed.');

let publicCalls=[];
const publicFetch=async(url,options)=>{
  publicCalls.push({url:String(url),options});
  if(options.method==='POST')return Response.json({event_id:'public-job'});
  if(String(url).endsWith('/public-job'))return new Response('event: complete\ndata: '+JSON.stringify([{url:PUBLIC_SDXL_ORIGIN+'/gradio_api/file=/tmp/panel.webp'}])+'\n\n');
  return new Response(new Uint8Array([1,2,3]));
};
const publicBytes=await renderPublicFactory(env,'Synthetic panel',dimensions,publicFetch);
assert.deepEqual([...new Uint8Array(publicBytes)],[1,2,3]);
const payload=JSON.parse(publicCalls[0].options.body);
assert.equal(payload.num_inference_steps_base,30);
assert.equal(payload.guidance_scale_base,9);
assert.equal(Object.hasOwn(payload,'references'),false);
assert.equal(publicCalls.length,3);
assert.ok(publicCalls.every(call=>call.options.headers.Authorization==='Bearer public-test-token'));
await assert.rejects(()=>renderPublicFactory({...env,COMIC_FACTORY_PUBLIC_HF_TOKEN:undefined},'panel',dimensions,publicFetch));
await assert.rejects(()=>renderPublicFactory({...env,COMIC_FACTORY_PUBLIC_HF_TOKEN:env.COMIC_FACTORY_HF_TOKEN},'panel',dimensions,publicFetch));
await assert.rejects(()=>renderPublicFactory(env,'panel',dimensions,async(url,options)=>options.method==='POST'?Response.json({event_id:'job'}):new Response('event: complete\ndata: [{"url":"https://foreign.example/steal"}]\n\n')));
console.log('Public SDXL payload, file origin restriction and image download passed.');

const scene='Two friends laugh over tea at a station.';
const prompts=sdxlPanelPrompts({scene,caption:scene},{characters:[{gender:'woman',clothing:'teal kurta'}],place:'Pune'});
assert.ok(prompts.prompt.startsWith(scene));
assert.ok(prompts.prompt2.includes('woman'));
assert.ok(prompts.prompt2.includes('teal kurta'));
console.log('SDXL scene-first and second-encoder character prompts passed.');
