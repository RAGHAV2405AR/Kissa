export const SDXL_MODEL='stabilityai/stable-diffusion-xl-base-1.0';

function base64(buffer){
  const bytes=new Uint8Array(buffer);
  let binary='';
  for(let index=0;index<bytes.length;index+=8192)binary+=String.fromCharCode(...bytes.subarray(index,index+8192));
  return btoa(binary);
}

export function factoryConfigured(env){
  return Boolean(env.COMIC_FACTORY_SPACE_URL&&env.COMIC_FACTORY_HF_TOKEN&&env.COMIC_FACTORY_RENDER_KEY);
}

export async function renderFactory(env,prompt,dimensions,references,fetcher=fetch){
  if(!factoryConfigured(env))throw new Error('Comic Factory is not configured.');
  const origin=new URL(env.COMIC_FACTORY_SPACE_URL);
  if(origin.protocol!=='https:'||!origin.hostname.endsWith('.hf.space')||origin.pathname!=='/'||origin.username||origin.password)throw new Error('Invalid Space URL.');
  const headers={'Authorization':'Bearer '+env.COMIC_FACTORY_HF_TOKEN,'Content-Type':'application/json'};
  const seed=crypto.getRandomValues(new Uint32Array(1))[0];
  const payload={data:[prompt,dimensions.width,dimensions.height,references.map(ref=>base64(ref.buffer)),seed,env.COMIC_FACTORY_RENDER_KEY]};
  const endpoint=origin.origin+'/gradio_api/call/render';
  const signal=AbortSignal.timeout(180000);
  const queued=await fetcher(endpoint,{method:'POST',headers,body:JSON.stringify(payload),signal,redirect:'error'});
  if(!queued.ok){const error=new Error('Comic Factory queue unavailable.');if([400,401,403,404,422,429].includes(queued.status))error.rejectedStatus=queued.status;throw error;}
  const {event_id}=await queued.json();
  if(typeof event_id!=='string'||!/^[-a-zA-Z0-9]+$/.test(event_id))throw new Error('Invalid generation job.');
  const result=await fetcher(endpoint+'/'+event_id,{headers,signal,redirect:'error'});
  if(!result.ok)throw new Error('Comic Factory generation unavailable.');
  const stream=await result.text();
  for(const block of stream.split(/\r?\n\r?\n/)){
    const lines=block.split(/\r?\n/);
    if(!lines.includes('event: complete'))continue;
    const data=JSON.parse(lines.filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trim()).join('\n'))[0];
    if(data?.model!==SDXL_MODEL||data.width!==dimensions.width||data.height!==dimensions.height||typeof data.image!=='string')throw new Error('Incorrect Comic Factory result.');
    return data.image;
  }
  throw new Error('Comic Factory failed to complete the panel.');
}


export const PUBLIC_SDXL_ORIGIN='https://hysts-sdxl.hf.space';

export async function renderPublicFactory(env,prompts,dimensions,fetcher=fetch){
  const {prompt,prompt2}=typeof prompts==='string'?{prompt:prompts,prompt2:prompts}:prompts;
  if(!env.COMIC_FACTORY_PUBLIC_HF_TOKEN||env.COMIC_FACTORY_PUBLIC_HF_TOKEN===env.COMIC_FACTORY_HF_TOKEN)throw new Error('Dedicated public SDXL token is not configured.');
  const headers={'Authorization':'Bearer '+env.COMIC_FACTORY_PUBLIC_HF_TOKEN,'Content-Type':'application/json'};
  const seed=Number.isInteger(prompts.seed)?prompts.seed:crypto.getRandomValues(new Uint32Array(1))[0]&0x7fffffff;
  const payload={
    prompt,negative_prompt:'collage, panel borders, contact sheet, speech bubble, caption, subtitle, text, watermark, orange color cast, distorted anatomy',
    prompt_2:prompt2,negative_prompt_2:'',use_negative_prompt:true,use_prompt_2:true,use_negative_prompt_2:false,
    seed,width:dimensions.width,height:dimensions.height,guidance_scale_base:9,guidance_scale_refiner:5,
    num_inference_steps_base:30,num_inference_steps_refiner:25,apply_refiner:false,
  };
  const signal=AbortSignal.timeout(180000),base=PUBLIC_SDXL_ORIGIN+'/gradio_api/call';
  const queued=await fetcher(base+'/v2/predict',{method:'POST',headers,body:JSON.stringify(payload),signal,redirect:'error'});
  if(!queued.ok){const error=new Error('SDXL queue unavailable.');if([400,401,403,404,422,429].includes(queued.status))error.rejectedStatus=queued.status;throw error;}
  const {event_id}=await queued.json();
  if(typeof event_id!=='string'||!/^[-a-zA-Z0-9]+$/.test(event_id))throw new Error('Invalid SDXL job.');
  const result=await fetcher(base+'/predict/'+event_id,{headers,signal,redirect:'error'});
  if(!result.ok)throw new Error('SDXL generation unavailable.');
  const stream=await result.text();
  for(const block of stream.split(/\r?\n\r?\n/)){
    const lines=block.split(/\r?\n/);
    if(lines.includes('event: error')){
      const payload=lines.filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trim()).join('\n');
      let failure;
      try{failure=JSON.parse(payload);}catch{}
      if(typeof failure?.error==='string'&&/^You have exceeded your ZeroGPU quota\b/i.test(failure.error)){
        const error=new Error('SDXL rejected the request before generation because its free GPU quota is exhausted.');
        error.rejectedStatus=429;
        throw error;
      }
    }
    if(!lines.includes('event: complete'))continue;
    const data=JSON.parse(lines.filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trim()).join('\n'))[0];
    const url=new URL(data?.url||'',PUBLIC_SDXL_ORIGIN);
    if(url.origin!==PUBLIC_SDXL_ORIGIN||!url.pathname.startsWith('/gradio_api/file=')&&!url.pathname.startsWith('/file='))throw new Error('Invalid SDXL result URL.');
    const image=await fetcher(url,{headers:{Authorization:headers.Authorization},signal,redirect:'error'});
    if(!image.ok||Number(image.headers.get('Content-Length')||0)>1900000)throw new Error('SDXL artwork unavailable.');
    const reader=image.body.getReader(),chunks=[];let size=0;
    try{
      while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>1900000){await reader.cancel();throw new Error('SDXL artwork too large.');}chunks.push(value);}
    }finally{reader.releaseLock();}
    const bytes=new Uint8Array(size);let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    return bytes.buffer;
  }
  throw new Error('SDXL free GPU quota exhausted or generation failed.');
}
