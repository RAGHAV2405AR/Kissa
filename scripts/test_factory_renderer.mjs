import assert from 'node:assert/strict';
import {imagePrompt,sdxlPanelPrompts} from '../cloudflare/comic.js';
import {Models} from '../cloudflare/models.js';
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
const quotaFailure=new Response('event: error\ndata: {"error":"You have exceeded your ZeroGPU quota (60s requested vs. 0s left)."}\n\n');
await assert.rejects(
  ()=>renderPublicFactory(env,'panel',dimensions,async(url,options)=>options.method==='POST'?Response.json({event_id:'job'}):quotaFailure),
  error=>error.rejectedStatus===429
);
console.log('Public SDXL payload, file origin restriction and image download passed.');

const scene='Meera laughs over tea at a station.';
const details={characters:[{name:'Meera',gender:'woman',clothing:'teal kurta'},{name:'Kabir',clothing:'red jacket'}],place:'Pune'};
const prompts=sdxlPanelPrompts({scene,caption:scene},details);
assert.ok(prompts.prompt.startsWith(scene));
assert.ok(prompts.prompt2.includes('woman'));
assert.ok(prompts.prompt2.includes('teal kurta'));
assert.ok(!prompts.prompt2.includes('red jacket'));
console.log('SDXL scene-first and second-encoder character prompts passed.');

const panels=[
  {scene,caption:'We shared tea by the station.'},
  {scene:'Kabir arrives as rain breaks over the tracks.',caption:'Kabir arrived as the rain soaked the platform.'},
];
const board={format:'a5-v3',panels};
const originalFetch=globalThis.fetch;
const requests=[];
globalThis.fetch=async(url,options)=>{
  if(options.method==='POST'){
    requests.push(JSON.parse(options.body));
    return Response.json({event_id:'panel-'+requests.length});
  }
  const target=String(url);
  const match=target.match(/\/panel-(\d+)$/);
  if(match)return new Response('event: complete\ndata: '+JSON.stringify([{url:PUBLIC_SDXL_ORIGIN+'/gradio_api/file=/tmp/image-'+match[1]+'.jpg'}])+'\n\n');
  const index=Number(target.match(/image-(\d+)\.jpg$/)[1]);
  return new Response(new Uint8Array([255,216,255,index,0,0,0,0,0,0,0,0]));
};
try{
  const models=new Models(env,async()=>{});
  const results=[];
  for(const [index,panel] of panels.entries()){
    results.push(await models.publicBookImage(board,panel,details,index));
    assert.ok(requests[index].prompt.startsWith(panel.scene));
    assert.ok(requests[index].prompt_2.startsWith(panel.caption));
    assert.equal(requests[index].seed&31,index);
    const flux=imagePrompt(panel,details,index,[]);
    assert.ok(flux.includes(panel.caption));
    assert.ok(!flux.includes(panels[1-index].scene));
  }
  assert.ok(requests[1].prompt_2.includes('red jacket'));
  assert.ok(!requests[1].prompt_2.includes('teal kurta'));
  assert.notEqual(requests[0].seed,requests[1].seed);
  assert.notDeepEqual(results[0].buffer,results[1].buffer);
  let releasedStatus;
  const limited=new Models(env,async()=>status=>{releasedStatus=status;});
  globalThis.fetch=async(url,options)=>options.method==='POST'
    ?Response.json({event_id:'quota-job'})
    :new Response('event: error\ndata: {"error":"You have exceeded your ZeroGPU quota (60s requested vs. 0s left)."}\n\n');
  await assert.rejects(()=>limited.publicBookImage(board,panels[0],details,0),error=>error.status===429);
  assert.equal(releasedStatus,429);
}finally{
  globalThis.fetch=originalFetch;
}
console.log('Distinct scene prompts, seeds and returned artwork verified for two panels.');
