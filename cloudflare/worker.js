import { DurableObject } from 'cloudflare:workers';
import { Models, ProviderError, languages, imageMime } from './models.js';
import { BOOK_FORMAT, MAX_PANELS, bookDetails } from './comic.js';

const STORY_ID = /^[a-f0-9]{32}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const TOKEN = /^[a-f0-9]{64}$/;
const COOKIE = 'kissa_collection';
const MAX_AUDIO_MS = 300_000;
const collectionKey = (owner, sid) => `collection:${owner}:${sid}`;
const storyKey = sid => `story:${sid}`;
const shareKey = token => `share:${token}`;
const clipKey = (sid,id) => `media:${sid}:clip:${id}`;
const voiceKey = (sid,id) => `media:${sid}:voice:${id}`;
const panelKey = (sid,index) => `media:${sid}:panel:${index}`;
const photoKey = (sid,index) => `media:${sid}:photo:${index}`;
const artKey = sid => `media:${sid}:art`;
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new ApiError(status, message); };
const ok = (data, status=200, extra={}) => Response.json({ ok: true, data }, { status, headers: { ...headers, ...extra } });
const error = (status, message) => Response.json({ ok: false, error: message }, { status, headers });
const randomId = () => crypto.randomUUID().replaceAll('-', '');
const randomToken = () => randomId() + randomId();
function ownerCookie(request) {
  const cookie = (request.headers.get('Cookie') || '').split(';').map(c => c.trim()).find(c => c.startsWith(COOKIE+'='));
  const value = cookie?.split('=')[1];
  return TOKEN.test(value || '') ? value : null;
}
function setOwner(owner, request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return { 'Set-Cookie': `${COOKIE}=${owner}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure}` };
}
async function readBounded(request, limit) {
  if(Number(request.headers.get('Content-Length')||0)>limit) fail(413,'Request is too large.');
  if(!request.body)return new ArrayBuffer(0);
  const reader=request.body.getReader(), chunks=[];
  let length=0;
  try {
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>limit){await reader.cancel();fail(413,'Request is too large.');}
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  const result=new Uint8Array(length);let offset=0;
  for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.byteLength;}
  return result.buffer;
}
async function jsonBody(request) {
  const raw = new TextDecoder().decode(await readBounded(request, 205_000));
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'Invalid request.');
    return data;
  } catch { fail(400, 'Invalid request.'); }
}
function textField(value, max) {
  if (typeof value !== 'string' || value.length > max) fail(422, 'Invalid text field.');
  return value;
}
const clipInfo = clip => ({ ...clip });

function groups(story) {
  const recordings = new Map();
  for (const clip of [...story.clips].sort((a,b) => a.position-b.position)) {
    const id = clip.recording_id || clip.id;
    if (!recordings.has(id)) recordings.set(id, []);
    recordings.get(id).push(clip);
  }
  return [...recordings].map(([id,parts]) => {
    const raw = parts.map(p => p.transcript_raw || '').join('\n');
    const partial = parts.map(p => p.transcript_edited ?? p.transcript_raw ?? '').join('\n');
    const edited = story.edits[id] ?? (parts.some(p=>p.transcript_edited !== null) ? partial : null);
    const pending = parts.filter(p=>p.transcript_raw === null).map(p=>p.id);
    return {id,position:parts[0].position,duration_ms:parts.reduce((n,p)=>n+p.duration_ms,0),
      transcript_raw:pending.length ? null : raw,transcript_edited:edited,partial_transcript:partial,
      clip_ids:parts.map(p=>p.id),pending_clips:pending};
  });
}
function transcriptContext(story) {
  const recordings = groups(story);
  if (!recordings.length || recordings.some(r => r.transcript_raw === null && r.transcript_edited === null))
    fail(409, 'Save a transcript for every recorded clip first.');
  const clips = recordings.map(r=>({id:r.id,position:r.position,text:r.transcript_edited ?? r.transcript_raw}));
  if (!clips.some(c=>c.text.trim())) fail(409,'Record a memory first.');
  return clips;
}
function currentBoard(story) {
  return story.board?.revision === String(story.version) ? story.board : null;
}
function approved(story) {
  const board = currentBoard(story);
  if (!board?.approved) fail(409, 'Approve your current story first.');
  return board;
}
function excerptsFor(clips) {
  const result=[];
  for(const clip of clips) {
    for(const sentence of clip.text.matchAll(/[^.!?।！？\n]+[.!?।！？]*/g)) {
      const words=[...sentence[0].matchAll(/\S+/g)];
      for(let i=0;i<words.length;i+=24) {
        const batch=words.slice(i,i+24);
        const start=sentence.index+batch[0].index;
        const end=Math.min(start+500,sentence.index+batch.at(-1).index+batch.at(-1)[0].length);
        const caption=clip.text.slice(start,end).trimEnd();
        if(caption.trim()) result.push({clip_id:clip.id,caption,source_start:start,source_end:start+caption.length});
      }
    }
  }
  const chosen=result.length>MAX_PANELS ? Array.from({length:MAX_PANELS},(_,i)=>result[Math.round(i*(result.length-1)/(MAX_PANELS-1))]) : result;
  return chosen.map((item,i)=>({...item,excerpt_id:i+1}));
}
function validateApproval(story, body) {
  const saved=currentBoard(story);
  if (!saved || body.revision!==String(story.version)) fail(409,'Transcript changed. Generate a new storyboard.');
  if(story.followups.some(q=>q.status==='pending')) fail(409,'Answer or skip the current question first.');
  const title=textField(body.title,100).trim();
  const maximum=saved.format===BOOK_FORMAT?MAX_PANELS:1;
  if(!title||!Array.isArray(body.panels)||!body.panels.length||body.panels.length>maximum)fail(422,'Provide a title and valid comic panels.');
  const sources=transcriptContext(story);
  let previous=null;
  const panels=body.panels.map(panel=>{
    const caption=textField(panel.caption,500),scene=textField(panel.scene,800);
    const source=sources.find(c=>c.id===panel.clip_id);
    if(!source||!caption.trim()||!scene.trim())fail(400,'Select an exact caption from the transcript.');
    const start=panel.source_start??source.text.indexOf(caption),end=start+caption.length;
    if(!Number.isInteger(start)||start<0||source.text.slice(start,end)!==caption||(panel.source_end!=null&&panel.source_end!==end)||(panel.source_start==null&&source.text.indexOf(caption,start+1)>=0))fail(400,'Caption must be an unambiguous exact transcript excerpt.');
    if(previous&&(source.position<previous.position||(source.position===previous.position&&start<previous.end)))fail(400,'Keep panels in transcript order.');
    previous={position:source.position,end};
    return {clip_id:panel.clip_id,caption,scene,source_start:start,source_end:end};
  });
  return {title,panels,format:saved.format,generation_mode:saved.generation_mode,revision:String(story.version),approved:true};
}
function wavParts(buffer) {
  if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<44||buffer.byteLength>960044) fail(400,'Invalid 16 kHz mono WAV clip.');
  const v=new DataView(buffer);
  const label=(offset)=>String.fromCharCode(...new Uint8Array(buffer,offset,4));
  if(label(0)!=='RIFF'||label(8)!=='WAVE'||label(12)!=='fmt '||label(36)!=='data'||
     v.getUint16(20,true)!==1||v.getUint16(22,true)!==1||v.getUint32(24,true)!==16000||v.getUint16(34,true)!==16||
     v.getUint32(40,true)!==buffer.byteLength-44||(buffer.byteLength-44)%2||buffer.byteLength===44)
    fail(400,'Invalid 16 kHz mono WAV clip.');
  return {duration:Math.round((buffer.byteLength-44)/32),data:new Uint8Array(buffer,44)};
}
export function silentWav(buffer){
  const data=wavParts(buffer).data,view=new DataView(data.buffer,data.byteOffset,data.byteLength);
  let sum=0,peak=0;
  for(let i=0;i<view.byteLength;i+=2){
    const amplitude=Math.abs(view.getInt16(i,true)/32768);
    sum+=amplitude*amplitude;peak=Math.max(peak,amplitude);
  }
  return peak<0.015&&Math.sqrt(sum/(view.byteLength/2))<0.003;
}
function combineWav(buffers) {
  const chunks=buffers.map(wavParts).map(p=>p.data);
  const count=chunks.reduce((n,c)=>n+c.length,0), out=new Uint8Array(44+count);
  out.set(new Uint8Array(buffers[0],0,44));
  const v=new DataView(out.buffer);
  v.setUint32(4,36+count,true);v.setUint32(40,count,true);
  let offset=44;
  for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.length;}
  return out.buffer;
}
const media = (buffer,mime) => {
  if(!buffer) fail(404,'Media not found.');
  return new Response(buffer,{headers:{...headers,'Content-Type':mime,'Content-Length':String(buffer.byteLength)}});
};

export class MemoryStore extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    this.store=ctx.storage; this.env=env; this.locks=new Map();
    this.models=new Models(env,kind=>this.reserve(kind));
  }
  async serial(key, operation) {
    const previous=this.locks.get(key)||Promise.resolve();
    let release;
    const tail=new Promise(resolve=>{release=resolve;});
    this.locks.set(key,tail);
    await previous;
    try{return await operation();}
    finally{release();if(this.locks.get(key)===tail)this.locks.delete(key);}
  }
  async reserve(kind) {
    const dailyLimit=Number(this.env[kind==='sarvam'?'SARVAM_DAILY_LIMIT':'IMAGE_DAILY_LIMIT']);
    const totalLimit=Number(this.env[kind==='sarvam'?'SARVAM_TOTAL_LIMIT':'IMAGE_TOTAL_LIMIT']);
    if(!Number.isInteger(dailyLimit)||!Number.isInteger(totalLimit)||dailyLimit<=0||totalLimit<=0)
      fail(503,'Provider budget is unavailable.');
    const day=new Date().toISOString().slice(0,10);
    const dailyKey=`quota:${kind}:daily`,totalKey=`quota:${kind}:total`,rejectedKey=`quota:${kind}:rejected`;
    await this.store.transaction(async tx=>{
      const rejected=await tx.get(rejectedKey);
      if(rejected?.day===day&&(rejected.count>=dailyLimit||rejected.cooldown>Date.now()))fail(429,'The provider is temporarily unavailable. Try again later.');
      const daily=await tx.get(dailyKey), count=daily?.day===day?daily.count:0;
      const total=await tx.get(totalKey)||0;
      if(count>=dailyLimit||total>=totalLimit) fail(429,'The shared AI generation limit has been reached. Please try again later.');
      await tx.put({[dailyKey]:{day,count:count+1},[totalKey]:total+1});
    });
    // Only explicit upstream rejection before inference may be refunded.
    let released=false;
    return async (status=0)=>{
      if(released)return;released=true;
      await this.store.transaction(async tx=>{
        const daily=await tx.get(dailyKey),total=await tx.get(totalKey)||0;
        const rejected=await tx.get(rejectedKey),count=rejected?.day===day?rejected.count:0;
        const updates={[totalKey]:Math.max(0,total-1),[rejectedKey]:{day,count:count+1,cooldown:status===429?Date.now()+60000:0}};
        if(daily?.day===day)updates[dailyKey]={day,count:Math.max(0,daily.count-1)};
        await tx.put(updates);
      });
    };
  }
  async fetch(request) {
    try{
      const url=new URL(request.url), method=request.method, parts=url.pathname.split('/').filter(Boolean);
      if(method!=='GET'&&method!=='HEAD'){
        const origin=request.headers.get('Origin');
        if(origin&&origin!==url.origin) fail(403,'Invalid origin.');
      }
      if(parts[0]!=='api') fail(404,'Not found.');
      if(parts[1]==='health'&&method==='GET') return ok({status:'ready'});
      if(parts[1]==='config'&&method==='GET') return ok({turnstile_required:this.env.TURNSTILE_REQUIRED==='yes',turnstile_site_key:this.env.TURNSTILE_SITE_KEY||null});
      if(parts[1]==='listen'&&method==='GET') return await this.listen(parts.slice(2));
      if(parts[1]!=='stories') fail(404,'Not found.');
      const owner=ownerCookie(request);
      if(parts.length===2){
        const session=owner||randomToken();
        if(method==='GET') return await this.list(session,request);
        if(method==='POST') return await this.serial('collection:'+session,()=>this.create(session,request));
      }
      const sid=parts[2];
      if(!owner||!STORY_ID.test(sid||'')) fail(404,'Story not found.');
      return await this.serial(sid,async()=>{
        const story=await this.store.get(storyKey(sid));
        if(!story||story.owner!==owner) fail(404,'Story not found.');
        return this.route(story,parts.slice(3),request);
      });
    }catch(exc){
      if(exc instanceof ApiError||exc instanceof ProviderError) return error(exc.status,exc.message);
      console.error('Kissa request error:',exc?.name||'unknown');
      return error(500,'Something went wrong. Please retry.');
    }
  }
  async list(owner,request) {
    const records=await this.store.list({prefix:`collection:${owner}:`});
    const items=[];
    for(const sid of records.values()){
      const s=await this.store.get(storyKey(sid));
      if(s){const b=currentBoard(s);items.push({id:s.id,template_id:s.template_id,language:s.language,created_at:s.created_at,title:b?.title??null,comic_ready:!!b?.approved,art_ready:!!b?.approved&&(!!s.art||!!s.panel_art?.[0])});}
    }
    return ok(items.sort((a,b)=>b.created_at.localeCompare(a.created_at)),200,setOwner(owner,request));
  }
  async create(owner,request) {
    const body=await jsonBody(request);
    if(body.consent!==true) fail(400,'Consent is required.');
    if(!['en','hi'].includes(body.language)||![null,undefined,'trip','college','laughter'].includes(body.template_id)) fail(422,'Invalid story details.');
    if(this.env.TURNSTILE_REQUIRED==='yes'){
      if(!this.env.TURNSTILE_SECRET||!this.env.TURNSTILE_SITE_KEY)fail(503,'Story creation protection is unavailable.');
      if(typeof body.turnstile_token!=='string'||!body.turnstile_token||body.turnstile_token.length>2048)fail(403,'Complete the security verification.');
      let verification;
      try{
        const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret:this.env.TURNSTILE_SECRET,response:body.turnstile_token,remoteip:request.headers.get('CF-Connecting-IP')||undefined}),signal:AbortSignal.timeout(10000)});
        if(!response.ok)fail(503,'Security verification is unavailable.');
        verification=await response.json();
      }catch{fail(503,'Security verification is unavailable. Please retry.');}
      if(!verification.success||verification.hostname!==new URL(request.url).hostname||verification.action!=='create-story')fail(403,'Security verification expired or failed. Please retry.');
    }
    const sid=randomId(), now=new Date().toISOString(),day=now.slice(0,10);
    const ip=request.headers.get('CF-Connecting-IP');
    const story={id:sid,owner,template_id:body.template_id??null,language:body.language,created_at:now,clips:[],edits:{},followups:[],version:0,board:null,art:null,attempts:0,translations:{},token:null};
    await this.store.transaction(async tx=>{
      const count=await tx.get('story-count')||0;
      if(count>=200) fail(429,'Kissa’s shared story capacity has been reached.');
      const active=await tx.list({prefix:`collection:${owner}:`});
      if(active.size>=10) fail(429,'Delete an old memory before starting another.');
      const updates={[storyKey(sid)]:story,[collectionKey(owner,sid)]:sid,'story-count':count+1};
      if(ip){
        const stored=await tx.get('creation-rate');
        const rate=stored?.day===day?stored:{day,salt:randomToken(),counts:{}};
        const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(rate.salt+ip)));
        const key=Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
        const previous=rate.counts[key]||0;
        if(previous>=10)fail(429,'Daily memory creation limit reached. Please try tomorrow.');
        rate.counts[key]=previous+1;updates['creation-rate']=rate;
      }
      await tx.put(updates);
    });
    return ok({id:sid,created_at:now},201,setOwner(owner,request));
  }
  async save(story,extra={}) {
    await this.store.put({[storyKey(story.id)]:story,...extra});
  }
  async invalidate(story) {
    if(story.token)await this.snapshotShare(story);
    if(story.art)await this.store.delete(artKey(story.id));
    for(const key of (await this.store.list({prefix:`media:${story.id}:panel:`})).keys())await this.store.delete(key);
    story.token=null;story.art=null;story.panel_art={};story.panel_attempts={};story.translations={};story.board=null;story.version++;
  }
  async remove(story) {
    const keys=[storyKey(story.id),collectionKey(story.owner,story.id)];
    for(const token of new Set([...(story.share_tokens||[]),story.token].filter(Boolean)))keys.push(shareKey(token));
    const mediaKeys=await this.store.list({prefix:`media:${story.id}:`});
    keys.push(...mediaKeys.keys());
    await this.store.transaction(async tx=>{
      await tx.delete(keys);
      await tx.put('story-count',Math.max(0,(await tx.get('story-count')||1)-1));
    });
    return ok(null);
  }
  comicState(story,request) {
    const b=approved(story),url=new URL(request.url).origin,modern=b.format===BOOK_FORMAT;
    const panel_art=b.panels.map((_,i)=>story.panel_art?.[i]||null);
    return {...b,art_ready:modern?panel_art.every(Boolean):!!story.art,art_version:story.attempts,provider_ready:modern?this.models.bookProviderReady(Boolean(Object.keys(story.photos||{}).length)):!!this.env.AI,
      image_provider:modern?this.models.bookProvider(Boolean(Object.keys(story.photos||{}).length)):'workers-ai-flux',
      panel_art,panel_attempts:story.panel_attempts||{},details:story.details||{characters:[],place:'',period:''},photos:story.photos||{},
      attempts_remaining:Math.max(0,3-story.attempts),token:story.token,has_shared_links:Boolean(story.token||story.share_tokens?.length),
      listen_url:story.token?url+'/listen/'+story.token:null,translation_ready:!!this.env.SARVAM_API_KEY,
      translation_languages:languages,translations:this.translations(story)};
  }
  translations(story) {
    const board=currentBoard(story);
    return Object.entries(story.translations).filter(([,v])=>v.title!=null&&(board?.format===BOOK_FORMAT?board.panels.every((_,i)=>v.captions?.[i]!=null):v.caption!=null))
      .map(([language,v])=>({language,label:languages[language],title:v.title,caption:v.caption??v.captions?.join(' '),captions:v.captions}));
  }
  async snapshotShare(story) {
    if(!story.token)return;
    const board=currentBoard(story);
    if(!board?.approved)return;
    const prior=await this.store.get(shareKey(story.token));
    if(typeof prior==='object'&&prior.snapshot)return;
    const snapshot={title:board.title,caption:board.panels.map(p=>p.caption).join(' '),recordings:groups(story).map(r=>({id:r.id,duration_ms:r.duration_ms,clip_ids:r.clip_ids})),translations:this.translations(story)};
    story.share_tokens=[...new Set([...(story.share_tokens||[]),story.token])];
    await this.store.put(shareKey(story.token),{sid:story.id,snapshot});
  }
  async audio(story,id) {
    const recording=groups(story).find(r=>r.id===id);
    if(!recording)fail(404,'Recording not found.');
    const clips=await Promise.all(recording.clip_ids.map(clip=>this.store.get(clipKey(story.id,clip))));
    if(clips.some(c=>!c))fail(404,'Recording audio not found.');
    return media(combineWav(clips),'audio/wav');
  }
  async listen(parts) {
    const [token,section,id,action]=parts;
    if(!TOKEN.test(token||''))fail(404,'Listening link unavailable.');
    const shared=await this.store.get(shareKey(token));
    const sid=typeof shared==='string'?shared:shared?.sid;
    if(!sid)fail(404,'Listening link unavailable.');
    return this.serial(sid,async()=>{
      const story=await this.store.get(storyKey(sid));
      if(!story)fail(404,'Listening link unavailable.');
      if(shared.snapshot){
        const snapshot=shared.snapshot;
        if(section==='recordings'&&action==='audio'){
          const recording=snapshot.recordings.find(r=>r.id===id);
          if(!recording)fail(404,'Recording not found.');
          const buffers=await Promise.all(recording.clip_ids.map(clip=>this.store.get(clipKey(sid,clip))));
          if(buffers.some(b=>!b))fail(404,'Recording audio not found.');
          return media(combineWav(buffers),'audio/wav');
        }
        if(parts.length!==1)fail(404,'Not found.');
        return ok({...snapshot,recordings:snapshot.recordings.map(({id,duration_ms})=>({id,duration_ms}))});
      }
      if(story.token!==token||!currentBoard(story)?.approved)fail(404,'Listening link unavailable.');
      if(section==='recordings'&&action==='audio')return this.audio(story,id);
      if(parts.length!==1)fail(404,'Not found.');
      const board=approved(story);
      return ok({title:board.title,caption:board.panels[0].caption,
        recordings:groups(story).map(r=>({id:r.id,duration_ms:r.duration_ms})),translations:this.translations(story)});
    });
  }
  async route(story,parts,request) {
    const [section,id,action]=parts,method=request.method;
    if(!section){
      if(method==='GET')return ok({id:story.id,template_id:story.template_id,clips:story.clips.map(clipInfo),recordings:groups(story)});
      if(method==='DELETE')return this.remove(story);
    }
    if(section==='clips'&&UUID.test(id||''))return this.clips(story,id,action,request);
    if(section==='recordings'&&UUID.test(id||'')){
      if(method==='GET'&&action==='audio')return this.audio(story,id);
      if(method==='PATCH'&&!action){
        const recording=groups(story).find(r=>r.id===id);
        if(!recording)fail(404,'Recording not found.');
        const value=textField((await jsonBody(request)).transcript,20000);
        if(value!==(recording.transcript_edited??recording.transcript_raw))await this.invalidate(story);
        story.edits[id]=value; await this.save(story);
        return ok(groups(story).find(r=>r.id===id));
      }
    }
    if(section==='details'){
      if(method==='GET')return ok({details:story.details||{characters:[],place:'',period:''},photos:story.photos||{}});
      if(method==='PUT'){
        let details;try{details=bookDetails(await jsonBody(request));}catch{fail(422,'Invalid character or setting details.');}
        if(JSON.stringify(details)!==JSON.stringify(story.details)){
          if(currentBoard(story)?.approved)fail(409,'Edit details before approving the storyboard.');
          await this.invalidate(story);story.details=details;await this.save(story);
        }
        return ok({details:story.details,photos:story.photos||{}});
      }
    }
    if(section==='photo'&&/^[0-3]$/.test(id||'')){
      const index=Number(id);
      if(method==='PUT'){
        if(request.headers.get('X-Photo-Consent')!=='yes')fail(400,'Photo consent is required.');
        if(currentBoard(story)?.approved)fail(409,'Add photos before approving the storyboard.');
        if(!story.details?.characters[index])fail(422,'Save the character first.');
        const buffer=await readBounded(request,400000),mime=imageMime(buffer);
        if(mime!=='image/jpeg'&&mime!=='image/png')fail(422,'Use a small JPEG or PNG reference.');
        story.photos={...(story.photos||{}),[index]:{mime}};
        await this.invalidate(story);await this.save(story,{[photoKey(story.id,index)]:buffer});
        return ok(story.photos);
      }
      if(method==='DELETE'){
        if(currentBoard(story)?.approved)fail(409,'Edit photos before approving the storyboard.');
        delete (story.photos||{})[index];await this.store.delete(photoKey(story.id,index));
        await this.invalidate(story);await this.save(story);return ok(story.photos||{});
      }
    }
    if(section==='followups'){
      if(method==='GET'&&!id)return ok(story.followups);
      if(id)return this.followups(story,id,action,request);
    }
    if(section==='followup'&&method==='POST'){
      const previous=story.followups;
      if(previous.at(-1)?.status==='pending')return ok(previous.at(-1));
      if(previous.length>=3)fail(409,'Three follow-ups already completed.');
      const clips=transcriptContext(story);
      const result=await this.models.followup(clips,previous.map(q=>q.question));
      await this.invalidate(story);
      const question={id:randomId(),position:previous.length,...result,start_position:Math.max(...story.clips.map(c=>c.position))+1,status:'pending',has_audio:false};
      story.followups.push(question); await this.save(story); return ok(question);
    }
    if(section==='storyboard'){
      if(method==='GET')return ok(currentBoard(story));
      if(method==='POST'){
        const clips=transcriptContext(story), saved=currentBoard(story);
        if(saved)return ok(saved);
        if(story.followups.some(q=>q.status==='pending'))fail(409,'Answer or skip the current question first.');
        const excerpts=excerptsFor(clips);
        if(!excerpts.length)fail(409,'Record or save more story text first.');
        story.board={...await this.models.storyboard(clips,excerpts,story.details||{characters:[],place:'',period:''}),revision:String(story.version),approved:false};
        await this.save(story);return ok(story.board);
      }
    }
    if(section==='approve'&&method==='POST'){
      const next=validateApproval(story,await jsonBody(request));
      const prior=currentBoard(story);
      if(prior.title!==next.title||JSON.stringify(prior.panels)!==JSON.stringify(next.panels))await this.invalidate(story);
      story.board={...next,revision:String(story.version)};
      await this.save(story);return ok(story.board);
    }
    if(section==='comic')return this.comic(story,id,request,action);
    if(section==='publish'){
      if(method==='POST'){
        approved(story);
        if((await jsonBody(request)).consent!==true)fail(400,'Listening link requires storyteller consent.');
        if(!groups(story).length)fail(409,'No recording to share.');
        if(!story.token){story.token=randomToken();await this.snapshotShare(story);await this.save(story);}
        return ok(this.comicState(story,request));
      }
      if(method==='DELETE'){
        for(const token of new Set([...(story.share_tokens||[]),story.token].filter(Boolean)))await this.store.delete(shareKey(token));
        story.token=null;story.share_tokens=[];await this.save(story);
        return ok(currentBoard(story)?.approved?this.comicState(story,request):null);
      }
    }
    fail(404,'Not found.');
  }
  async clips(story,id,action,request) {
    const method=request.method, clip=story.clips.find(c=>c.id===id);
    if(method==='PUT'&&!action){
      const params=new URL(request.url).searchParams;
      const position=Number(params.get('position')), recording_id=params.get('recording_id')||null;
      if(!params.has('position')||!Number.isInteger(position)||position<0||position>10000||(recording_id&&!UUID.test(recording_id)))fail(400,'Invalid clip metadata.');
      // Reject oversized bodies before constructing an ArrayBuffer.
      const length=Number(request.headers.get('Content-Length')||0);
      if(length>960044)fail(413,'Clip exceeds 30 seconds.');
      const audio=await readBounded(request,960044), {duration}=wavParts(audio);
      if(clip){
        const prior=await this.store.get(clipKey(story.id,id));
        const a=new Uint8Array(audio), b=new Uint8Array(prior||new ArrayBuffer(0));
        if(clip.position!==position||(recording_id&&clip.recording_id!==recording_id)||a.length!==b.length||a.some((byte,i)=>byte!==b[i]))fail(409,'Clip ID conflict.');
        return ok(clip);
      }
      if(story.clips.some(c=>c.position===position))fail(409,'Clip position conflict.');
      if(story.clips.length>=80||story.clips.reduce((n,c)=>n+c.duration_ms,0)+duration>MAX_AUDIO_MS)fail(413,'This memory has reached the five-minute recording limit.');
      await this.invalidate(story);
      const next={id,story_id:story.id,position,duration_ms:duration,recording_id,transcript_raw:null,transcript_edited:null,status:'pending'};
      story.clips.push(next);await this.save(story,{[clipKey(story.id,id)]:audio});return ok(next);
    }
    if(!clip)fail(404,'Clip not found.');
    if(method==='POST'&&action==='transcribe'){
      if(clip.transcript_raw!==null)return ok(clip);
      const buffer=await this.store.get(clipKey(story.id,id));
      if(!buffer)fail(404,'Audio not found.');
      if(silentWav(buffer)){clip.transcript_raw='';clip.status='silent';}
      else{clip.transcript_raw=await this.models.transcribe(buffer);clip.status='transcribed';}
      await this.save(story);return ok(clip);
    }
    if(method==='GET'&&action==='audio')return media(await this.store.get(clipKey(story.id,id)),'audio/wav');
    if(method==='PATCH'&&!action){
      const value=textField((await jsonBody(request)).transcript,16000);
      if(value!==(clip.transcript_edited??clip.transcript_raw))await this.invalidate(story);
      clip.transcript_edited=value;await this.save(story);return ok(clip);
    }
    fail(404,'Not found.');
  }
  async followups(story,id,action,request) {
    const question=story.followups.find(q=>q.id===id);
    if(!question)fail(404,'Question not found.');
    if(action==='voice'&&request.method==='POST'){
      if(!question.has_audio){
        const buffer=await this.models.speak(question.question,question.language);
        question.has_audio=true;await this.save(story,{[voiceKey(story.id,id)]:buffer});
      }
      return ok({has_audio:true});
    }
    if(action==='voice'&&request.method==='GET')return media(await this.store.get(voiceKey(story.id,id)),'audio/wav');
    if(!action&&request.method==='PATCH'){
      const action=(await jsonBody(request)).action;
      if(!['answer','skip'].includes(action))fail(422,'Invalid follow-up action.');
      if(question.status==='pending'){
        if(action==='answer'&&!transcriptContext(story).some(c=>c.position>=question.start_position&&c.text.trim()))fail(409,'Record and transcribe your answer first.');
        question.status=action==='answer'?'answered':'skipped';await this.save(story);
      }
      return ok(story.followups);
    }
    fail(404,'Not found.');
  }
  async comic(story,action,request,indexValue) {
    const board=approved(story),method=request.method;
    if(!action&&method==='GET')return ok(this.comicState(story,request));
    if(action==='art'&&method==='GET'){
      if(board.format===BOOK_FORMAT){
        const index=indexValue===undefined?0:Number(indexValue);
        if(!Number.isInteger(index)||index<0||index>=board.panels.length||!story.panel_art?.[index])fail(404,'Illustration not found.');
        return media(await this.store.get(panelKey(story.id,index)),story.panel_art[index].mime);
      }
      if(!story.art)fail(404,'Illustration not found.');
      return media(await this.store.get(artKey(story.id)),story.art.mime);
    }
    if(action==='panel'&&method==='PATCH'&&board.format===BOOK_FORMAT){
      const index=Number(indexValue);
      if(!Number.isInteger(index)||index<0||index>=board.panels.length)fail(422,'Choose a valid panel.');
      const input=await jsonBody(request),old=board.panels[index];
      const next={...old,caption:input.caption,scene:input.scene,source_start:null,source_end:null};
      const candidate={...board,panels:board.panels.map((panel,i)=>i===index?next:panel)};
      const validated=validateApproval(story,candidate);
      if(JSON.stringify(validated.panels[index])!==JSON.stringify(old)){
        if(story.token)await this.snapshotShare(story);
        story.token=null;
        await this.store.delete(panelKey(story.id,index));delete (story.panel_art||{})[index];
        story.translations={};story.board=validated;await this.save(story);
      }
      return ok(this.comicState(story,request));
    }
    if(action==='generate'&&method==='POST'){
      const input=await jsonBody(request);
      if(input.redraw!==undefined&&typeof input.redraw!=='boolean')fail(422,'Invalid redraw value.');
      if(board.format===BOOK_FORMAT){
        const index=input.panel;
        if(!Number.isInteger(index)||index<0||index>=board.panels.length)fail(422,'Choose a valid panel.');
        const prior=story.panel_art?.[index];
        if(prior&&!input.redraw)return ok(this.comicState(story,request));
        if((story.panel_attempts?.[index]||prior?.attempts||0)>=3)fail(429,'Panel redraw limit reached.');
        const details=story.details||{characters:[],place:'',period:''},references=[];
        for(const [n,photo] of Object.entries(story.photos||{})){
          const buffer=await this.store.get(photoKey(story.id,n));
          if(buffer)references.push({...photo,buffer,label:'Approved photo for character '+(Number(n)+1)});
        }
        let result;
        if(this.models.bookProvider(references.length>0)==='comic-factory-public-sdxl'){
          if(input.consent_public!==true)fail(400,'Consent to the public SDXL service is required.');
          result=await this.models.publicBookImage(board,board.panels[index],details,index,story.id,story.panel_attempts?.[index]||0);
        }else{
          const referenceKey=panelKey(story.id,'reference');
          let buffer=await this.store.get(referenceKey);
          if(!buffer){
            const anchor=await this.models.bookImage(board,board.panels[0],details,0,references,448);
            buffer=anchor.buffer;await this.store.put(referenceKey,buffer);
          }
          const anchor={buffer,mime:imageMime(buffer),label:'Identity and clothing character sheet only; do not copy pose or background'};
          const panelReferences=references.length<4?[anchor,...references]:[anchor];
          result=await this.models.bookImage(board,board.panels[index],details,index,panelReferences);
        }
        const attempts=(story.panel_attempts?.[index]||prior?.attempts||0)+1;
        story.panel_attempts={...(story.panel_attempts||{}),[index]:attempts};
        story.panel_art={...(story.panel_art||{}),[index]:{mime:result.mime,attempts,provider:result.provider||'workers-ai-flux',version:randomId()}};
        await this.save(story,{[panelKey(story.id,index)]:result.buffer});
        return ok(this.comicState(story,request));
      }
      if(story.art&&!input.redraw)return ok(this.comicState(story,request));
      if(story.attempts>=3)fail(429,'Illustration attempt limit reached.');
      const result=await this.models.image(board.panels[0].scene);
      story.attempts++;
      story.art={mime:result.mime};await this.save(story,{[artKey(story.id)]:result.buffer});
      return ok(this.comicState(story,request));
    }
    if(action==='translate'&&method==='POST'){
      const {language}=await jsonBody(request);
      if(!Object.hasOwn(languages,language))fail(400,'Please select a supported comic language.');
      const translated=story.translations[language]||{};
      story.translations[language]=translated;
      if(board.format===BOOK_FORMAT){
        if(translated.title==null){translated.title=await this.models.translate(board.title,language);await this.save(story);}
        translated.captions=translated.captions||[];
        for(let i=0;i<board.panels.length;i++)if(translated.captions[i]==null){
          translated.captions[i]=await this.models.translate(board.panels[i].caption,language);await this.save(story);
        }
        if(story.token){
          const published=await this.store.get(shareKey(story.token));
          if(published?.snapshot){published.snapshot.translations=this.translations(story);await this.store.put(shareKey(story.token),published);}
        }
        return ok(this.comicState(story,request));
      }
      for(const [field,text] of [['title',board.title],['caption',board.panels[0].caption]]){
        if(translated[field]==null){translated[field]=await this.models.translate(text,language);await this.save(story);}
      }
      if(story.token){
        const published=await this.store.get(shareKey(story.token));
        if(published?.snapshot){published.snapshot.translations=this.translations(story);await this.store.put(shareKey(story.token),published);}
      }
      return ok(this.comicState(story,request));
    }
    fail(404,'Not found.');
  }
}

export default {
  async fetch(request,env) {
    const path=new URL(request.url).pathname;
    if(!path.startsWith('/api/'))return env.ASSETS.fetch(request);
    const id=env.MEMORIES.idFromName('kissa-public-memories');
    return env.MEMORIES.get(id).fetch(request);
  },
};
