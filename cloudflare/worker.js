import { DurableObject } from 'cloudflare:workers';
import { labsRoute, labsVoiceOrigin } from './labs.js';
import { Models, ProviderError, languages, imageMime, languageHint, recapLanguages } from './models.js';
import { bookDetails } from './comic.js';
import { BOOK_FORMAT, MAX_PANELS, MAX_PANEL_CAPTION, PANELS_PER_PAGE, isPanelBook } from './comicFactory.js';

const STORY_ID = /^[a-f0-9]{32}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const TOKEN = /^[a-f0-9]{64}$/;
const LEGACY_COOKIE = 'kissa_collection';
const SESSION_TTL = 365 * 24 * 60 * 60 * 1000;
const sessionKey = hash => `session:${hash}`;
const recoveryKey = hash => `recovery:${hash}`;
const pendingRecoveryKey = hash => `recovery-pending:${hash}`;
const collectionAuthKey = owner => `collection-auth:${owner}`;
const MAX_AUDIO_MS = 300_000;
const EMPTY_DRAFT_TTL = 48 * 60 * 60 * 1000;
const collectionKey = (owner, sid) => `collection:${owner}:${sid}`;
const storyKey = sid => `story:${sid}`;
const legacyShareKey = token => `share:${token}`;
const shareKey = hash => `share-hash:${hash}`;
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
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('');
const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const contentDigest = async bytes => hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
const digest = value => contentDigest(new TextEncoder().encode(value));
const csrfFor = token => digest('kissa-csrf:'+token);
function sessionCookieName(request) {
  return new URL(request.url).protocol==='https:'?'__Host-kissa_session':'kissa_session';
}
function readCookie(request, name) {
  const values=(request.headers.get('Cookie')||'').split(';').map(c=>c.trim()).filter(c=>c.startsWith(name+'='));
  if(values.length>1)fail(403,'Ambiguous session cookie.');
  const value=values[0]?.slice(name.length+1);
  return TOKEN.test(value||'')?value:null;
}
function setSession(response, token, request) {
  const secure=new URL(request.url).protocol==='https:'?'; Secure':'';
  const headers=new Headers(response.headers);
  headers.append('Set-Cookie',`${sessionCookieName(request)}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL/1000}${secure}`);
  headers.append('Set-Cookie',`${LEGACY_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
  return new Response(response.body,{status:response.status,headers});
}
function checkOrigin(request) {
  if(request.headers.get('Origin')!==new URL(request.url).origin||['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site')))fail(403,'Invalid origin.');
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
      clip_ids:parts.map(p=>p.id),pending_clips:pending,...(Object.hasOwn(parts[0],'question_id')?{question_id:parts[0].question_id}:{})};
  });
}
function transcriptContext(story,allowPartial=false) {
  const recordings = groups(story);
  if (!recordings.length || !allowPartial&&recordings.some(r => r.transcript_raw === null && r.transcript_edited === null))
    fail(409, 'Save a transcript for every recorded clip first.');
  const clips = recordings.map(r=>({id:r.id,position:r.position,text:r.transcript_edited ?? r.transcript_raw ?? r.partial_transcript ?? ''}));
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
      for(let first=0;first<words.length;){
        const start=words[first].index;
        let last=first;
        while(last+1<words.length&&words[last+1].index+words[last+1][0].length-start<=MAX_PANEL_CAPTION)last++;
        const end=words[last].index+words[last][0].length;
        const caption=sentence[0].slice(start,end);
        if(caption.length<=MAX_PANEL_CAPTION&&/[\p{L}\p{N}]/u.test(caption)){
          const source_start=sentence.index+start;
          result.push({clip_id:clip.id,caption,source_start,source_end:source_start+caption.length});
        }
        first=last+1;
      }
    }
  }
  // Once four full pages are possible, use a fifth only when it can also be filled.
  const count=result.length<MAX_PANELS-PANELS_PER_PAGE
    ? result.length : Math.min(MAX_PANELS,Math.floor(result.length/PANELS_PER_PAGE)*PANELS_PER_PAGE);
  const chosen=count===result.length ? result : Array.from({length:count},(_,i)=>result[Math.round(i*(result.length-1)/(count-1))]);
  return chosen.map((item,i)=>({...item,excerpt_id:i+1}));
}
function validateApproval(story, body) {
  const saved=currentBoard(story);
  if (!saved || body.revision!==String(story.version)) fail(409,'Transcript changed. Generate a new storyboard.');
  if(story.followups.some(q=>q.status==='pending')) fail(409,'Answer or skip the current question first.');
  const title=textField(body.title,100).trim();
  const maximum=saved.format===BOOK_FORMAT?MAX_PANELS:isPanelBook(saved.format)?8:1;
  if(!title||!Array.isArray(body.panels)||!body.panels.length||body.panels.length>maximum)fail(422,'Provide a title and valid comic panels.');
  const sources=transcriptContext(story);
  let previous=null;
  const panels=body.panels.map(panel=>{
    const caption=textField(panel.caption,saved.format===BOOK_FORMAT?MAX_PANEL_CAPTION:500),scene=textField(panel.scene,800);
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
export function media(buffer,mime,request) {
  if(!buffer) fail(404,'Media not found.');
  const length=buffer.byteLength;
  const responseHeaders={...headers,'Content-Type':mime,'Content-Length':String(length),'Accept-Ranges':'bytes'};
  const range=request?.headers.get('Range');
  if(!range||request.method==='HEAD')return new Response(request?.method==='HEAD'?null:buffer,{headers:responseHeaders});
  const match=/^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if(!match||(!match[1]&&!match[2]))return new Response(null,{status:416,headers:{...responseHeaders,'Content-Length':'0','Content-Range':`bytes */${length}`}});
  const start=match[1]?Number(match[1]):Math.max(0,length-Number(match[2]));
  const end=match[1]&&match[2]?Math.min(length-1,Number(match[2])):length-1;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=length||end<start)return new Response(null,{status:416,headers:{...responseHeaders,'Content-Length':'0','Content-Range':`bytes */${length}`}});
  return new Response(buffer.slice(start,end+1),{status:206,headers:{...responseHeaders,'Content-Length':String(end-start+1),'Content-Range':`bytes ${start}-${end}/${length}`}});
}

export class MemoryStore extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    this.store=ctx.storage; this.env=env; this.locks=new Map();
    this.models=new Models(env,(kind,provider)=>this.reserve(kind,provider));
  }
  async acquire(key) {
    const previous=this.locks.get(key)||Promise.resolve();
    let release;
    const tail=new Promise(resolve=>{release=resolve;});
    this.locks.set(key,tail);
    await previous;
    return ()=>{release();if(this.locks.get(key)===tail)this.locks.delete(key);};
  }
  async serial(key, operation) {
    let release=await this.acquire(key);
    const lease={outside:async work=>{
      release();
      try{return await work();}
      finally{release=await this.acquire(key);}
    }};
    try{return await operation(lease);}
    finally{release();}
  }
  async inference(story,lease,work,guard=true) {
    const version=story.version, board=JSON.stringify(story.board), questions=JSON.stringify(story.followups), art=JSON.stringify([story.art,story.panel_art]);
    if(lease.session){
      const kind=lease.aiKind||'sarvam';
      await this.rateLimit(lease.request,'ai-'+kind,Number(this.env[kind==='image'?'COLLECTION_IMAGE_DAILY_LIMIT':'COLLECTION_SARVAM_DAILY_LIMIT'])||(kind==='image'?10:40),86400000,story.owner);
    }
    const result=await lease.outside(work);
    const fresh=await this.loadStory(story.id);
    if(!fresh||fresh.owner!==story.owner||lease.session&&!await this.sessionActive(lease.session))fail(404,'Story not found.');
    if(guard&&(fresh.version!==version||JSON.stringify(fresh.board)!==board||JSON.stringify(fresh.followups)!==questions||JSON.stringify([fresh.art,fresh.panel_art])!==art))fail(409,'The memory changed while AI was working. Please retry.');
    Object.assign(story,fresh);
    return result;
  }
  async reviewScenes(story,panels,lease) {
    if(this.env.PRISM_SCENE_REVIEW!=='yes')return [];
    const candidates=panels.filter(panel=>panel.scene.trim()!==panel.caption.trim());
    if(!candidates.length)return [];
    const clips=transcriptContext(story);
    try {
      return await this.inference(story,lease,()=>this.models.reviewScenes(clips,candidates,story.details||{characters:[],place:'',period:''}));
    }catch(err){
      if(err instanceof ApiError)throw err;
      fail(err instanceof ProviderError?err.status:502,'Scene review is temporarily unavailable. Try again.');
    }
  }
  isEmptyDraft(story) {
    return !story.clips.length&&!story.board&&!story.token&&!story.share_cipher&&!story.share_hashes?.length&&!story.share_tokens?.length&&!story.followups.length&&
      !story.details?.place&&!story.details?.period&&!story.details?.characters?.some(person=>Object.values(person).some(Boolean))&&!Object.keys(story.photos||{}).length;
  }
  async expireEmptyDrafts(now=Date.now()) {
    const stories=await this.store.list({prefix:'story:'});
    for(const snapshot of stories.values()){
      if(!this.isEmptyDraft(snapshot)||now-Date.parse(snapshot.created_at)<EMPTY_DRAFT_TTL)continue;
      await this.serial(snapshot.id,async()=>{
        const current=await this.store.get(storyKey(snapshot.id));
        if(current&&this.isEmptyDraft(current)&&now-Date.parse(current.created_at)>=EMPTY_DRAFT_TTL)await this.remove(current);
      });
    }
  }
  async alarm() {
    await this.expireEmptyDrafts();
    const now=Date.now();
    for(const prefix of ['session:','rate:']){
      const records=await this.store.list({prefix});
      const expired=[...records].filter(([,value])=>value.expires<=now).map(([key])=>key);
      for(let i=0;i<expired.length;i+=64)await this.store.delete(expired.slice(i,i+64));
    }
    if(await this.store.get('story-count')||(await this.store.list({prefix:'session:',limit:1})).size)await this.store.setAlarm(now+3600000);
  }
  async reserve(kind,provider) {
    const dailyLimit=Number(this.env[kind==='sarvam'?'SARVAM_DAILY_LIMIT':'IMAGE_DAILY_LIMIT']);
    const totalLimit=Number(this.env[kind==='sarvam'?'SARVAM_TOTAL_LIMIT':'IMAGE_TOTAL_LIMIT']);
    if(!Number.isInteger(dailyLimit)||!Number.isInteger(totalLimit)||dailyLimit<=0||totalLimit<=0)
      fail(503,'Provider budget is unavailable.');
    const day=new Date().toISOString().slice(0,10);
    const dailyKey=`quota:${kind}:daily`,totalKey=`quota:${kind}:total`,rejectedKey=provider?`quota:${kind}:rejected:${provider}`:`quota:${kind}:rejected`;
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
  async resolveSession(request,allowLegacy) {
    const current=readCookie(request,sessionCookieName(request));
    const legacy=current||!allowLegacy?null:readCookie(request,LEGACY_COOKIE);
    const token=current||legacy;
    if(!token)return null;
    const hash=await digest(token);
    return this.store.transaction(async tx=>{
      let session=await tx.get(sessionKey(hash));
      if(!session&&allowLegacy){
        const pending=await tx.get('migrated-session:'+hash);
        if(pending){
          if(!pending.seed)fail(409,'Security session changed. Please retry.');
          const replacement=await digest('kissa-migration:'+token+':'+pending.seed);
          const replacementHash=await digest(replacement),issued=await tx.get(sessionKey(replacementHash));
          const collection=issued&&await tx.get(collectionAuthKey(issued.owner));
          if(!issued||issued.expires<=Date.now()||issued.generation!==collection?.generation)fail(409,'Security session changed. Please retry.');
          return {...issued,hash:replacementHash,token:replacement,upgrade:true};
        }
      }
      if(!session&&legacy){
        // Existing collections were keyed by the cookie itself. Move metadata
        // atomically before accepting the legacy credential as a registered session.
        const records=await tx.list({prefix:`collection:${legacy}:`});
        if(!records.size)return null;
        const owner=randomId();
        const updates={ [collectionAuthKey(owner)]:{generation:0} };
        for(const sid of records.values()){
          const story=await tx.get(storyKey(sid));
          if(!story||story.owner!==legacy)continue;
          updates[storyKey(sid)]={...story,owner};
          updates[collectionKey(owner,sid)]=sid;
        }
        const seed=randomToken(),replacement=await digest('kissa-migration:'+legacy+':'+seed),replacementHash=await digest(replacement);
        session={owner,generation:0,created:Date.now(),last_seen:Date.now(),expires:Date.now()+SESSION_TTL,migration:hash};
        updates[sessionKey(replacementHash)]=session;
        updates['migrated-session:'+hash]={seed};
        await tx.put(updates);
        await tx.delete([...records.keys()]);
        return {...session,hash:replacementHash,token:replacement,upgrade:true};
      }
      if(!session||session.expires<=Date.now())return null;
      const collection=await tx.get(collectionAuthKey(session.owner));
      if(!collection||collection.generation!==session.generation)return null;
      if(session.recovery_migration){
        await tx.delete(pendingRecoveryKey(session.recovery_migration));
        delete session.recovery_migration;
        await tx.put(sessionKey(hash),session);
      }
      if(session.migration){
        await tx.put('migrated-session:'+session.migration,true);
        delete session.migration;
        await tx.put(sessionKey(hash),session);
      }
      if(Date.now()-(session.last_seen||0)>86400000){session.last_seen=Date.now();await tx.put(sessionKey(hash),session);}
      return {...session,hash,token,upgrade:false};
    });
  }
  async rateLimit(request,kind,limit,windowMs,owner='') {
    const ip=request.headers.get('CF-Connecting-IP');
    let scope=owner;
    if(!scope&&ip){
      const day=Math.floor(Date.now()/86400000);
      const salt=await this.store.transaction(async tx=>{
        let record=await tx.get('rate-salt');
        if(record?.day!==day){record={day,salt:randomToken()};await tx.put('rate-salt',record);}
        return record.salt;
      });
      scope=await digest(salt+ip);
    }
    if(!scope)return;
    const key=`rate:${kind}:${scope}`,window=Math.floor(Date.now()/windowMs);
    await this.store.transaction(async tx=>{
      const prior=await tx.get(key),count=prior?.window===window?prior.count:0;
      if(count>=limit)fail(429,'Request rate limit reached. Please retry later.');
      await tx.put(key,{window,count:count+1,expires:(window+1)*windowMs});
    });
  }
  async issueSession(request) {
    await this.rateLimit(request,'sessions',30,3600000);
    const token=randomToken(),hash=await digest(token),owner=randomId();
    const session={owner,generation:0,created:Date.now(),last_seen:Date.now(),expires:Date.now()+SESSION_TTL};
    await this.store.put({[sessionKey(hash)]:session,[collectionAuthKey(owner)]:{generation:0}});
    if(this.store.getAlarm&&!(await this.store.getAlarm()))await this.store.setAlarm(Date.now()+3600000);
    return {...session,hash,token,upgrade:true};
  }
  async sessionActive(session,tx=this.store) {
    const record=await tx.get(sessionKey(session.hash));
    const collection=await tx.get(collectionAuthKey(session.owner));
    return Boolean(record&&record.owner===session.owner&&record.expires>Date.now()&&record.generation===collection?.generation);
  }
  async manageSession(session,parts,request) {
    const method=request.method;
    if(parts.length===2&&method==='GET'){
      session=session||await this.issueSession(request);
      const collection=await this.store.get(collectionAuthKey(session.owner));
      return setSession(ok({csrf:await csrfFor(session.token),has_recovery:Boolean(collection?.recovery)}),session.token,request);
    }
    if(!session)fail(403,'Security session required.');
    if(method!=='POST'||parts.length!==3)fail(404,'Not found.');
    const action=parts[2];
    if(action==='recover'){
      await this.rateLimit(request,'recovery',20,3600000);
      await this.rateLimit(request,'recovery-session',10,3600000,session.owner);
      const {code}=await jsonBody(request);
      if(!TOKEN.test(code||''))fail(404,'Recovery code unavailable.');
      const hash=await digest(code);
      const result=await this.store.transaction(async tx=>{
        if(!await this.sessionActive(session,tx))fail(403,'Security session expired.');
        const pending=await tx.get(pendingRecoveryKey(hash));
        const seed=pending?.seed||randomToken();
        const token=await digest('kissa-recovery-session:'+code+':'+seed),newHash=await digest(token);
        const nextCode=await digest('kissa-recovery-code:'+code+':'+seed),nextHash=await digest(nextCode);
        if(pending){
          const issued=await tx.get(sessionKey(newHash));
          const collection=issued&&await tx.get(collectionAuthKey(issued.owner));
          if(!issued||issued.expires<=Date.now()||issued.generation!==collection?.generation)fail(404,'Recovery code unavailable.');
          return {token,nextCode};
        }
        const owner=await tx.get(recoveryKey(hash));
        const collection=owner&&await tx.get(collectionAuthKey(owner));
        if(!collection||collection.recovery!==hash)fail(404,'Recovery code unavailable.');
        const generation=collection.generation+1;
        const next={owner,generation,created:Date.now(),last_seen:Date.now(),expires:Date.now()+SESSION_TTL,recovery_migration:hash};
        await tx.put({[collectionAuthKey(owner)]:{generation,recovery:nextHash},[recoveryKey(nextHash)]:owner,[sessionKey(newHash)]:next,[pendingRecoveryKey(hash)]:{seed}});
        await tx.delete(recoveryKey(hash));
        return {token,nextCode};
      });
      return setSession(ok({recovery_code:result.nextCode,csrf:await csrfFor(result.token)}),result.token,request);
    }
    if(action==='recovery'||action==='revoke'){
      const code=randomToken(),hash=await digest(code),seed=randomToken(),token=await digest('kissa-migration:'+session.token+':'+seed),newHash=await digest(token);
      await this.store.transaction(async tx=>{
        if(!await this.sessionActive(session,tx))fail(403,'Security session expired.');
        const collection=await tx.get(collectionAuthKey(session.owner));
        if(action==='recovery'){
          if(collection.recovery)await tx.delete(recoveryKey(collection.recovery));
          await tx.put({[collectionAuthKey(session.owner)]:{...collection,recovery:hash},[recoveryKey(hash)]:session.owner});
        }else{
          const generation=collection.generation+1;
          await tx.put({[collectionAuthKey(session.owner)]:{...collection,generation},[sessionKey(newHash)]:{owner:session.owner,generation,created:Date.now(),last_seen:Date.now(),expires:Date.now()+SESSION_TTL,migration:session.hash},['migrated-session:'+session.hash]:{seed}});
          await tx.delete(sessionKey(session.hash));
        }
      });
      return action==='recovery'?ok({recovery_code:code}):setSession(ok({csrf:await csrfFor(token)}),token,request);
    }
    fail(404,'Not found.');
  }
  async fetch(request) {
    try{
      const url=new URL(request.url), method=request.method, parts=url.pathname.split('/').filter(Boolean);
      const mutation=method!=='GET'&&method!=='HEAD';
      if(mutation)checkOrigin(request);
      if(parts[0]!=='api')fail(404,'Not found.');
      if(parts[1]==='health'&&method==='GET')return ok({status:'ready'});
      if(parts[1]==='config'&&method==='GET')return ok({turnstile_required:this.env.TURNSTILE_REQUIRED==='yes',turnstile_site_key:this.env.TURNSTILE_SITE_KEY||null});
      if(parts[1]==='listen'&&!mutation){await this.rateLimit(request,'listen',300,60000);return await this.listen(parts.slice(2),request);}
      let session=await this.resolveSession(request,method==='GET'&&parts.length===2&&['session','stories'].includes(parts[1]));
      if(mutation&&(!session||request.headers.get('X-Kissa-CSRF')!==await csrfFor(session.token)))fail(403,'Security session or CSRF token invalid.');
      if(parts[1]==='session')return await this.manageSession(session,parts,request);
      if(parts[1]==='labs'){
        const action=parts[2]==='orgs'&&parts.length===9&&parts[8]==='url'?'voice':parts.length===3?parts[2]:null;
        const valid=session&&await this.sessionActive(session);
        const csrf=valid&&request.headers.get('X-Kissa-CSRF')===await csrfFor(session.token);
        return await labsRoute({request,action,env:this.env,owner:valid?session.owner:null,store:this.store,readBounded,csrf,ok,fail,
          limit:async kind=>{
            if(kind==='poll')return this.rateLimit(request,'labs-poll',20,60000,session.owner);
            await this.rateLimit(request,'labs-'+kind,4,86400000,session.owner);
            await this.rateLimit(request,'labs-'+kind,8,86400000);
            await this.rateLimit(request,'labs-global-'+kind,20,86400000,'global');
          }});
      }

      if(parts[1]!=='stories')fail(404,'Not found.');
      if(!session&&parts.length===2&&method==='GET')session=await this.issueSession(request);
      if(!session)fail(404,'Story not found.');
      const owner=session.owner;
      let response;
      if(parts.length===2){
        if(method==='GET')response=await this.list(owner,request);
        else if(method==='POST')response=await this.serial('collection:'+owner,async()=>{
          if(!await this.sessionActive(session))fail(403,'Security session expired.');
          return this.create(owner,request,session);
        });
        else fail(404,'Not found.');
      }else if(parts.length===3&&parts[2]==='search'&&method==='POST'){
        response=await this.searchCollection(request,session);
      }else{
        const sid=parts[2];
        if(!STORY_ID.test(sid||''))fail(404,'Story not found.');
        const route=()=>this.serial(sid,async lease=>{
          if(!await this.sessionActive(session))fail(404,'Story not found.');
          const story=await this.loadStory(sid);
          if(!story||story.owner!==owner)fail(404,'Story not found.');
          lease.session=session;lease.request=request;lease.aiKind=parts[3]==='comic'&&parts[4]==='generate'?'image':'sarvam';
          if(this.env.AUTH_SHARE_SECRET&&(story.share_tokens?.length||story.token&&!story.share_cipher))await this.save(story);
          return this.route(story,parts.slice(3),request,lease);
        });
        const [section,action,subaction]=parts.slice(3);
        const ai=method==='POST'&&(section==='followup'||section==='storyboard'||section==='approve'||section==='clips'&&subaction==='transcribe'||section==='followups'&&subaction==='voice'||section==='comic'&&['generate','translate','recap'].includes(action))
          ||method==='PATCH'&&section==='comic'&&action==='panel';
        response=await (ai?this.serial('ai:'+sid,route):route());
      }
      return session.upgrade?setSession(response,session.token,request):response;
    }catch(exc){
      if(exc instanceof ApiError||exc instanceof ProviderError)return error(exc.status,exc.message);
      console.error('Kissa request error:',exc?.name||'unknown');
      return error(500,'Something went wrong. Please retry.');
    }
  }
  async list(owner,request) {
    await this.expireEmptyDrafts();
    const records=await this.store.list({prefix:`collection:${owner}:`});
    const items=[];
    for(const sid of records.values()){
      const s=await this.store.get(storyKey(sid));
      if(s){const b=currentBoard(s);items.push({id:s.id,template_id:s.template_id,language:s.language,created_at:s.created_at,title:b?.title??null,comic_ready:!!b?.approved,art_ready:!!b?.approved&&(!!s.art||!!s.panel_art?.[0])});}
    }
    return ok(items.sort((a,b)=>b.created_at.localeCompare(a.created_at)),200);
  }
  async searchCollection(request,session) {
    if(!await this.sessionActive(session))fail(403,'Security session expired.');
    const {query}=await jsonBody(request);
    const term=textField(query,200).trim();
    if(!term)fail(422,'Enter a memory to search for.');
    const collection=await this.store.list({prefix:`collection:${session.owner}:`,limit:10});
    const loadDocument=async id=>{
      const story=await this.loadStory(id);
      const board=story?.owner===session.owner?currentBoard(story):null;
      return board?.approved?{id,title:board.title,captions:board.panels.map(panel=>panel.caption)}:null;
    };
    const comics=(await Promise.all([...collection.values()].map(loadDocument))).filter(Boolean);
    if(!comics.length)return ok([]);
    await this.rateLimit(request,'memory-search',10,86400000,session.owner);
    const ranked=await this.models.searchComics(term,comics);
    if(!await this.sessionActive(session))fail(403,'Security session expired.');
    // Drop comics changed or removed while the remote request was running.
    const current=await Promise.all(ranked.map(loadDocument));
    const snapshot=new Map(comics.map(comic=>[comic.id,JSON.stringify(comic)]));
    return ok(current.filter(comic=>comic&&JSON.stringify(comic)===snapshot.get(comic.id)).slice(0,5).map(comic=>comic.id));
  }
  async create(owner,request,session) {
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
    await this.expireEmptyDrafts();
    const sid=randomId(), now=new Date().toISOString(),day=now.slice(0,10);
    const ip=request.headers.get('CF-Connecting-IP');
    const story={id:sid,owner,template_id:body.template_id??null,language:body.language,created_at:now,clips:[],edits:{},followups:[],version:0,board:null,art:null,attempts:0,translations:{},token:null};
    await this.store.transaction(async tx=>{
      if(!await this.sessionActive(session,tx))fail(403,'Security session expired.');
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
    if(this.store.getAlarm&&!(await this.store.getAlarm()))await this.store.setAlarm(Date.now()+60*60*1000);
    return ok({id:sid,created_at:now},201);
  }
  async shareEncryptionKey() {
    const secret=this.env.AUTH_SHARE_SECRET;
    if(typeof secret!=='string'||secret.length<32)fail(503,'Sharing security is not configured.');
    return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret)),{name:'AES-GCM'},false,['encrypt','decrypt']);
  }
  async loadStory(sid) {
    const story=await this.store.get(storyKey(sid));
    if(story?.share_cipher){
      const {iv,data}=story.share_cipher;
      const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(iv),additionalData:new TextEncoder().encode(sid)},await this.shareEncryptionKey(),new Uint8Array(data));
      story.token=new TextDecoder().decode(plain);
    }
    return story;
  }
  async storedStory(story) {
    const stored={...story};
    if(story.token&&this.env.AUTH_SHARE_SECRET){
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(story.id)},await this.shareEncryptionKey(),new TextEncoder().encode(story.token));
      stored.share_cipher={iv:[...iv],data:[...new Uint8Array(data)]};
      stored.token=null;
      stored.active_share_hash=await digest(story.token);
    }else if(!story.token){
      delete stored.share_cipher;
      delete stored.active_share_hash;
    }
    return stored;
  }
  async save(story,extra={}) {
    const oldTokens=story.share_tokens||[];
    const hashes=new Set(story.share_hashes||[]);
    const updates={...extra};
    const obsolete=[];
    if(this.env.AUTH_SHARE_SECRET){
      for(const token of new Set([...oldTokens,story.token].filter(Boolean))){
        const hash=await digest(token),oldKey=legacyShareKey(token),prior=await this.store.get(oldKey);
        if(prior&&!Object.hasOwn(updates,shareKey(hash))&&!await this.store.get(shareKey(hash)))updates[shareKey(hash)]=prior;
        hashes.add(hash);obsolete.push(oldKey);
      }
      story.share_hashes=[...hashes];story.share_tokens=[];
    }
    updates[storyKey(story.id)]=await this.storedStory(story);
    await this.store.transaction(async tx=>{
      const entries=Object.entries(updates);
      for(let i=0;i<entries.length;i+=64)await tx.put(Object.fromEntries(entries.slice(i,i+64)));
      for(let i=0;i<obsolete.length;i+=64)await tx.delete(obsolete.slice(i,i+64));
    });
  }
  async shareKeys(story) {
    return [...new Set([...(story.share_hashes||[]).map(shareKey),...await Promise.all([...(story.share_tokens||[]),story.token].filter(Boolean).flatMap(token=>[legacyShareKey(token),digest(token).then(shareKey)]))])];
  }
  async invalidate(story) {
    if(story.token)await this.snapshotShare(story);
    if(story.art)await this.store.delete([artKey(story.id),artKey(story.id)+':previous']);
    for(const key of (await this.store.list({prefix:`media:${story.id}:panel:`})).keys())await this.store.delete(key);
    story.token=null;story.art=null;story.panel_art={};story.panel_previous={};story.panel_attempts={};story.art_previous=null;story.translations={};story.board=null;story.version++;
  }
  async remove(story) {
    const keys=[storyKey(story.id),collectionKey(story.owner,story.id)];
    keys.push(...await this.shareKeys(story));
    const mediaKeys=await this.store.list({prefix:`media:${story.id}:`});
    keys.push(...mediaKeys.keys());
    await this.store.transaction(async tx=>{
      for(let i=0;i<keys.length;i+=64)await tx.delete(keys.slice(i,i+64));
      await tx.put('story-count',Math.max(0,(await tx.get('story-count')||1)-1));
    });
    return ok(null);
  }
  comicState(story,request) {
    const b=approved(story),url=new URL(request.url).origin,modern=isPanelBook(b.format);
    const panel_art=b.panels.map((_,i)=>story.panel_art?.[i]||null);
    const recapHint=languageHint(b.panels.map(panel=>panel.caption).join(' ').replace(/[।॥]/g,' '));
    return {...b,art_ready:modern?panel_art.every(Boolean):!!story.art,art_version:story.art?.version||story.attempts,provider_ready:modern?this.models.bookProviderReady(Boolean(Object.keys(story.photos||{}).length)):!!this.env.AI,
      recap_languages:modern&&this.env.CONTENT_STUDIO_RECAP==='yes'?Object.fromEntries(recapLanguages.map(code=>[code,languages[code==='or-IN'?'od-IN':code]])):null,
      recap_default_language:recapHint==='en'?'en-IN':recapHint==='hi'||recapHint==='hinglish'?'hi-IN':null,
      image_provider:modern?this.models.bookProvider(Boolean(Object.keys(story.photos||{}).length)):'workers-ai-flux',
      panel_art,panel_previous:b.panels.map((_,i)=>story.panel_previous?.[i]||null),art_previous:story.art_previous||null,panel_attempts:story.panel_attempts||{},details:story.details||{characters:[],place:'',period:''},photos:story.photos||{},
      attempts_remaining:Math.max(0,3-story.attempts),token:story.token,has_shared_links:Boolean(story.token||story.share_hashes?.length||story.share_tokens?.length),
      listen_url:story.token?url+'/listen/'+story.token:null,translation_ready:!!this.env.SARVAM_API_KEY,
      translation_languages:languages,translations:this.translations(story)};
  }
  translations(story) {
    const board=currentBoard(story);
    return Object.entries(story.translations).filter(([,v])=>v.title!=null&&(isPanelBook(board?.format)?board.panels.every((_,i)=>v.captions?.[i]!=null):v.caption!=null))
      .map(([language,v])=>({language,label:languages[language],title:v.title,caption:v.caption??v.captions?.join(' '),captions:v.captions}));
  }
  async snapshotShare(story) {
    if(!story.token)return;
    const board=currentBoard(story);
    if(!board?.approved)return;
    const hash=await digest(story.token);
    const prior=await this.store.get(shareKey(hash))||await this.store.get(legacyShareKey(story.token));
    story.share_hashes=[...new Set([...(story.share_hashes||[]),hash])];
    if(!this.env.AUTH_SHARE_SECRET)story.share_tokens=[...new Set([...(story.share_tokens||[]),story.token])];
    if(typeof prior==='object'&&prior.snapshot)return;
    const snapshot={title:board.title,caption:board.panels.map(p=>p.caption).join(' '),recordings:groups(story).map(r=>({id:r.id,duration_ms:r.duration_ms,clip_ids:r.clip_ids})),translations:this.translations(story)};
    await this.save(story,{[shareKey(hash)]:{sid:story.id,snapshot}});
  }
  async audio(story,id,request) {
    const recording=groups(story).find(r=>r.id===id);
    if(!recording)fail(404,'Recording not found.');
    const clips=await Promise.all(recording.clip_ids.map(clip=>this.store.get(clipKey(story.id,clip))));
    if(clips.some(c=>!c))fail(404,'Recording audio not found.');
    return media(combineWav(clips),'audio/wav',request);
  }
  async listen(parts,request) {
    const [token,section,id,action]=parts;
    if(!TOKEN.test(token||''))fail(404,'Listening link unavailable.');
    const hash=await digest(token);
    const lookup=async()=>await this.store.get(shareKey(hash))||await this.store.get(legacyShareKey(token));
    let shared=await lookup();
    const sid=typeof shared==='string'?shared:shared?.sid;
    if(!sid)fail(404,'Listening link unavailable.');
    return this.serial(sid,async()=>{
      shared=await lookup();if(!shared)fail(404,'Listening link unavailable.');
      const story=await this.store.get(storyKey(sid));
      if(!story)fail(404,'Listening link unavailable.');
      if(shared.snapshot){
        const snapshot=shared.snapshot;
        if(section==='recordings'&&action==='audio'){
          const recording=snapshot.recordings.find(r=>r.id===id);
          if(!recording)fail(404,'Recording not found.');
          const buffers=await Promise.all(recording.clip_ids.map(clip=>this.store.get(clipKey(sid,clip))));
          if(buffers.some(b=>!b))fail(404,'Recording audio not found.');
          return media(combineWav(buffers),'audio/wav',request);
        }
        if(parts.length!==1)fail(404,'Not found.');
        return ok({...snapshot,recordings:snapshot.recordings.map(({id,duration_ms})=>({id,duration_ms}))});
      }
      if((story.token!==token&&story.active_share_hash!==hash)||!currentBoard(story)?.approved)fail(404,'Listening link unavailable.');
      if(section==='recordings'&&action==='audio')return this.audio(story,id,request);
      if(parts.length!==1)fail(404,'Not found.');
      const board=approved(story);
      return ok({title:board.title,caption:board.panels[0].caption,
        recordings:groups(story).map(r=>({id:r.id,duration_ms:r.duration_ms})),translations:this.translations(story)});
    });
  }
  async route(story,parts,request,lease) {
    const [section,id,action]=parts,method=request.method;
    if(!section){
      if(method==='GET')return ok({id:story.id,template_id:story.template_id,clips:story.clips.map(clipInfo),recordings:groups(story)});
      if(method==='DELETE')return this.remove(story);
    }
    if(section==='clips'&&UUID.test(id||''))return this.clips(story,id,action,request,lease);
    if(section==='recordings'&&UUID.test(id||'')){
      if(['GET','HEAD'].includes(method)&&action==='audio')return this.audio(story,id,request);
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
        const input=await jsonBody(request);let details;try{details=bookDetails(input);}catch{fail(422,'Invalid character or setting details.');}
        if(JSON.stringify(details)!==JSON.stringify(story.details)){
          if(currentBoard(story)?.approved&&input.confirm_invalidate!==true)fail(409,'Confirm changing approved character details first.');
          await this.invalidate(story);story.details=details;await this.save(story);
        }
        return ok({details:story.details,photos:story.photos||{}});
      }
    }
    if(section==='photo'&&/^[0-3]$/.test(id||'')){
      const index=Number(id);
      if(method==='PUT'){
        if(request.headers.get('X-Photo-Consent')!=='yes')fail(400,'Photo consent is required.');
        if(currentBoard(story)?.approved&&request.headers.get('X-Confirm-Invalidate')!=='yes')fail(409,'Confirm changing approved character details first.');
        if(!story.details?.characters[index])fail(422,'Save the character first.');
        const buffer=await readBounded(request,400000),mime=imageMime(buffer);
        if(mime!=='image/jpeg'&&mime!=='image/png')fail(422,'Use a small JPEG or PNG reference.');
        story.photos={...(story.photos||{}),[index]:{mime}};
        await this.invalidate(story);await this.save(story,{[photoKey(story.id,index)]:buffer});
        return ok(story.photos);
      }
      if(method==='DELETE'){
        if(currentBoard(story)?.approved&&request.headers.get('X-Confirm-Invalidate')!=='yes')fail(409,'Confirm changing approved character details first.');
        delete (story.photos||{})[index];await this.store.delete(photoKey(story.id,index));
        await this.invalidate(story);await this.save(story);return ok(story.photos||{});
      }
    }
    if(section==='followups'){
      if(method==='GET'&&!id)return ok(story.followups);
      if(id)return this.followups(story,id,action,request,lease);
    }
    if(section==='followup'&&method==='POST'){
      const previous=story.followups;
      if(previous.at(-1)?.status==='pending')return ok(previous.at(-1));
      if(previous.length>=3)fail(409,'Three follow-ups already completed.');
      const clips=transcriptContext(story,true);
      const result=await this.inference(story,lease,()=>this.models.followup(clips,previous.map(q=>q.question)));
      await this.invalidate(story);
      const question={id:randomId(),position:story.followups.length,...result,start_position:Math.max(...story.clips.map(c=>c.position))+1,status:'pending',has_audio:false};
      story.followups.push(question); await this.save(story); return ok(question);
    }
    if(section==='storyboard'){
      if(method==='GET')return ok(currentBoard(story));
      if(method==='PATCH'){
        const prior=currentBoard(story);
        if(!prior||prior.approved)fail(409,'Only an unapproved storyboard can be saved as a draft.');
        story.board={...validateApproval(story,await jsonBody(request)),approved:false};
        await this.save(story);return ok(story.board);
      }
      if(method==='POST'){
        const clips=transcriptContext(story), saved=currentBoard(story);
        if(saved)return ok(saved);
        if(story.followups.some(q=>q.status==='pending'))fail(409,'Answer or skip the current question first.');
        const excerpts=excerptsFor(clips);
        if(!excerpts.length)fail(409,'Record or save more story text first.');
        story.board={...await this.inference(story,lease,()=>this.models.storyboard(clips,excerpts,story.details||{characters:[],place:'',period:''})),revision:String(story.version),approved:false};
        await this.save(story);return ok(story.board);
      }
    }
    if(section==='approve'&&method==='POST'){
      const next=validateApproval(story,await jsonBody(request));
      const prior=currentBoard(story);
      const changed=next.panels.map((panel,index)=>({...panel,index}))
        .filter(({index})=>!prior.approved||JSON.stringify(next.panels[index])!==JSON.stringify(prior.panels[index]));
      const flagged=await this.reviewScenes(story,changed,lease);
      if(flagged.length)return ok({scene_review:{flagged}});
      if(prior.title!==next.title||JSON.stringify(prior.panels)!==JSON.stringify(next.panels))await this.invalidate(story);
      story.board={...next,revision:String(story.version)};
      await this.save(story);return ok(story.board);
    }
    if(section==='comic')return this.comic(story,id,request,action,lease);
    if(section==='publish'){
      if(method==='POST'){
        approved(story);
        if((await jsonBody(request)).consent!==true)fail(400,'Listening link requires storyteller consent.');
        if(!groups(story).length)fail(409,'No recording to share.');
        if(!story.token){await this.shareEncryptionKey();story.token=randomToken();await this.snapshotShare(story);}
        return ok(this.comicState(story,request));
      }
      if(method==='DELETE'){
        const keys=await this.shareKeys(story);
        story.token=null;story.share_tokens=[];story.share_hashes=[];delete story.share_cipher;
        await this.store.transaction(async tx=>{
          for(let i=0;i<keys.length;i+=64)await tx.delete(keys.slice(i,i+64));
          await tx.put(storyKey(story.id),await this.storedStory(story));
        });
        return ok(currentBoard(story)?.approved?this.comicState(story,request):null);
      }
    }
    fail(404,'Not found.');
  }
  async clips(story,id,action,request,lease) {
    const method=request.method; let clip=story.clips.find(c=>c.id===id);
    if(method==='PUT'&&!action){
      const params=new URL(request.url).searchParams;
      const position=Number(params.get('position')), recording_id=params.get('recording_id')||null;
      const question_id=params.has('question_id')?(params.get('question_id')||null):undefined;
      if(question_id&&!story.followups.some(q=>q.id===question_id))fail(422,'Invalid follow-up recording.');
      if(!params.has('position')||!Number.isInteger(position)||position<0||position>10000||(recording_id&&!UUID.test(recording_id)))fail(400,'Invalid clip metadata.');
      // Reject oversized bodies before constructing an ArrayBuffer.
      const length=Number(request.headers.get('Content-Length')||0);
      if(length>960044)fail(413,'Clip exceeds 30 seconds.');
      const audio=await readBounded(request,960044), {duration}=wavParts(audio);
      if(clip){
        const prior=await this.store.get(clipKey(story.id,id));
        const a=new Uint8Array(audio), b=new Uint8Array(prior||new ArrayBuffer(0));
        if(clip.position!==position||(recording_id&&clip.recording_id!==recording_id)||(question_id!==undefined&&clip.question_id!==question_id)||a.length!==b.length||a.some((byte,i)=>byte!==b[i]))fail(409,'Clip ID conflict.');
        return ok(clip);
      }
      if(story.clips.some(c=>c.position===position))fail(409,'Clip position conflict.');
      if(story.clips.length>=80||story.clips.reduce((n,c)=>n+c.duration_ms,0)+duration>MAX_AUDIO_MS)fail(413,'This memory has reached the five-minute recording limit.');
      await this.invalidate(story);
      const next={id,story_id:story.id,position,duration_ms:duration,recording_id,...(question_id!==undefined?{question_id}:{}),transcript_raw:null,transcript_edited:null,status:'pending'};
      story.clips.push(next);await this.save(story,{[clipKey(story.id,id)]:audio});return ok(next);
    }
    if(!clip)fail(404,'Clip not found.');
    if(method==='POST'&&action==='transcribe'){
      if(clip.transcript_raw!==null)return ok(clip);
      const buffer=await this.store.get(clipKey(story.id,id));
      if(!buffer)fail(404,'Audio not found.');
      if(silentWav(buffer)){clip.transcript_raw='';clip.status='silent';}
      else{const transcript=await this.inference(story,lease,()=>this.models.transcribe(buffer),false);clip=story.clips.find(c=>c.id===id);if(!clip)fail(404,'Clip not found.');clip.transcript_raw=transcript;clip.status='transcribed';}
      await this.save(story);return ok(clip);
    }
    if(['GET','HEAD'].includes(method)&&action==='audio')return media(await this.store.get(clipKey(story.id,id)),'audio/wav',request);
    if(method==='PATCH'&&!action){
      const value=textField((await jsonBody(request)).transcript,16000);
      if(value!==(clip.transcript_edited??clip.transcript_raw))await this.invalidate(story);
      clip.transcript_edited=value;await this.save(story);return ok(clip);
    }
    fail(404,'Not found.');
  }
  async followups(story,id,action,request,lease) {
    let question=story.followups.find(q=>q.id===id);
    if(!question)fail(404,'Question not found.');
    if(action==='voice'&&request.method==='POST'){
      if(!question.has_audio){
        const buffer=await this.inference(story,lease,()=>this.models.speak(question.question,question.language),false);
        question=story.followups.find(q=>q.id===id);if(!question)fail(404,'Question not found.');
        question.has_audio=true;await this.save(story,{[voiceKey(story.id,id)]:buffer});
      }
      return ok({has_audio:true});
    }
    if(action==='voice'&&['GET','HEAD'].includes(request.method))return media(await this.store.get(voiceKey(story.id,id)),'audio/wav',request);
    if(!action&&request.method==='PATCH'){
      const action=(await jsonBody(request)).action;
      if(!['answer','skip'].includes(action))fail(422,'Invalid follow-up action.');
      if(question.status==='pending'){
        if(action==='answer'&&!groups(story).some(c=>(Object.hasOwn(c,'question_id')?c.question_id===id:c.position>=question.start_position)&&(c.transcript_edited??c.transcript_raw??c.partial_transcript??'').trim()))fail(409,'Record and transcribe your answer first.');
        question.status=action==='answer'?'answered':'skipped';await this.save(story);
      }
      return ok(story.followups);
    }
    fail(404,'Not found.');
  }
  async comic(story,action,request,indexValue,lease) {
    const board=approved(story),method=request.method;
    if(!action&&method==='GET')return ok(this.comicState(story,request));
    if(action==='recap'&&this.env.CONTENT_STUDIO_RECAP==='yes')return this.recap(story,board,request,indexValue,lease);
    if(action==='art'&&method==='GET'){
      if(isPanelBook(board.format)){
        const index=indexValue===undefined?0:Number(indexValue);
        if(!Number.isInteger(index)||index<0||index>=board.panels.length||!story.panel_art?.[index])fail(404,'Illustration not found.');
        return media(await this.store.get(panelKey(story.id,index)),story.panel_art[index].mime);
      }
      if(!story.art)fail(404,'Illustration not found.');
      return media(await this.store.get(artKey(story.id)),story.art.mime);
    }
    if(action==='previous'&&['GET','HEAD'].includes(method)){
      const modern=isPanelBook(board.format),index=Number(indexValue);
      const prior=modern?story.panel_previous?.[index]:story.art_previous;
      if(!prior)fail(404,'Previous illustration not found.');
      return media(await this.store.get(modern?panelKey(story.id,index)+':previous':artKey(story.id)+':previous'),prior.mime,request);
    }
    if(action==='restore'&&method==='POST'){
      const modern=isPanelBook(board.format),index=Number(indexValue);
      if(modern&&(!Number.isInteger(index)||index<0||index>=board.panels.length))fail(422,'Choose a valid panel.');
      const current=modern?story.panel_art?.[index]:story.art,prior=modern?story.panel_previous?.[index]:story.art_previous;
      if(!current||!prior)fail(404,'Previous illustration not found.');
      const key=modern?panelKey(story.id,index):artKey(story.id),previousKey=key+':previous';
      const [currentBytes,priorBytes]=await Promise.all([this.store.get(key),this.store.get(previousKey)]);
      if(!currentBytes||!priorBytes)fail(404,'Previous illustration not found.');
      if(modern){story.panel_art[index]={...prior,version:randomId()};story.panel_previous[index]={...current,version:randomId()};}
      else{story.art={...prior,version:randomId()};story.art_previous={...current,version:randomId()};}
      await this.save(story,{[key]:priorBytes,[previousKey]:currentBytes});
      return ok(this.comicState(story,request));
    }
    if(action==='panel'&&method==='PATCH'&&isPanelBook(board.format)){
      const index=Number(indexValue);
      if(!Number.isInteger(index)||index<0||index>=board.panels.length)fail(422,'Choose a valid panel.');
      const input=await jsonBody(request),old=board.panels[index];
      const next={...old,caption:input.caption,scene:input.scene,source_start:null,source_end:null};
      const candidate={...board,panels:board.panels.map((panel,i)=>i===index?next:panel)};
      const validated=validateApproval(story,candidate);
      if(JSON.stringify(validated.panels[index])!==JSON.stringify(old)){
        const flagged=await this.reviewScenes(story,[{...validated.panels[index],index}],lease);
        if(flagged.length)fail(422,'Scene review flagged unsupported details. Edit the illustration notes to match the transcript.');
        if(story.token)await this.snapshotShare(story);
        story.token=null;
        await this.store.delete([panelKey(story.id,index),panelKey(story.id,index)+':previous']);delete (story.panel_art||{})[index];delete (story.panel_previous||{})[index];
        story.translations={};story.board=validated;await this.save(story);
      }
      return ok(this.comicState(story,request));
    }
    if(action==='generate'&&method==='POST'){
      const input=await jsonBody(request);
      if(input.redraw!==undefined&&typeof input.redraw!=='boolean')fail(422,'Invalid redraw value.');
      if(isPanelBook(board.format)){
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
          result=await this.inference(story,lease,()=>this.models.publicBookImage(board,board.panels[index],details,index));
        }else{
          const referenceKey=panelKey(story.id,'reference');
          let buffer=await this.store.get(referenceKey);
          if(!buffer){
            const anchor=await this.inference(story,lease,()=>this.models.bookImage(board,board.panels[0],details,0,references,448));
            buffer=anchor.buffer;await this.store.put(referenceKey,buffer);
          }
          const anchor={buffer,mime:imageMime(buffer),label:'Identity and clothing character sheet only; do not copy pose or background'};
          const panelReferences=references.length<4?[anchor,...references]:[anchor];
          result=await this.inference(story,lease,()=>this.models.bookImage(board,board.panels[index],details,index,panelReferences));
        }
        const content_hash=await contentDigest(result.buffer);
        for(const [otherIndex,art] of Object.entries(story.panel_art||{})){
          if(!art)continue;
          const existing=art.content_hash?null:await this.store.get(panelKey(story.id,otherIndex));
          const existingHash=art.content_hash||(existing&&await contentDigest(existing));
          if(existingHash===content_hash)fail(502,'The image provider repeated an illustration. Retry this scene for new artwork.');
        }
        const attempts=(story.panel_attempts?.[index]||prior?.attempts||0)+1;
        story.panel_attempts={...(story.panel_attempts||{}),[index]:attempts};
        story.panel_art={...(story.panel_art||{}),[index]:{mime:result.mime,attempts,provider:result.provider||'workers-ai-flux',version:randomId(),content_hash}};
        const key=panelKey(story.id,index),updates={[key]:result.buffer};
        if(prior){const bytes=await this.store.get(key);if(bytes){story.panel_previous={...(story.panel_previous||{}),[index]:prior};updates[key+':previous']=bytes;}}
        await this.save(story,updates);
        return ok(this.comicState(story,request));
      }
      if(story.art&&!input.redraw)return ok(this.comicState(story,request));
      if(story.attempts>=3)fail(429,'Illustration attempt limit reached.');
      const result=await this.inference(story,lease,()=>this.models.image(board.panels[0].scene));
      story.attempts++;
      const key=artKey(story.id),updates={[key]:result.buffer};
      if(story.art){const bytes=await this.store.get(key);if(bytes){story.art_previous=story.art;updates[key+':previous']=bytes;}}
      story.art={mime:result.mime,version:randomId()};await this.save(story,updates);
      return ok(this.comicState(story,request));
    }
    if(action==='translate'&&method==='POST'){
      const {language}=await jsonBody(request);
      if(!Object.hasOwn(languages,language))fail(400,'Please select a supported comic language.');
      let translated=story.translations[language]||{};
      async function translate(text,field,index){
        const value=await this.inference(story,lease,()=>this.models.translate(text,language));
        translated=story.translations[language]||{};
        if(index===undefined)translated[field]=value;
        else{translated.captions=translated.captions||[];translated.captions[index]=value;}
        story.translations[language]=translated;await this.save(story);
      }
      translate=translate.bind(this);
      if(isPanelBook(board.format)){
        if(translated.title==null)await translate(board.title,'title');
        translated.captions=translated.captions||[];
        for(let i=0;i<board.panels.length;i++)if(translated.captions[i]==null){
          await translate(board.panels[i].caption,'captions',i);
        }
        if(story.token){
          const published=await this.store.get(shareKey(await digest(story.token)));
          if(published?.snapshot){published.snapshot.translations=this.translations(story);await this.store.put(shareKey(await digest(story.token)),published);}
        }
        return ok(this.comicState(story,request));
      }
      for(const [field,text] of [['title',board.title],['caption',board.panels[0].caption]]){
        if(translated[field]==null)await translate(text,field);
      }
      if(story.token){
        const published=await this.store.get(shareKey(await digest(story.token)));
        if(published?.snapshot){published.snapshot.translations=this.translations(story);await this.store.put(shareKey(await digest(story.token)),published);}
      }
      return ok(this.comicState(story,request));
    }
    fail(404,'Not found.');
  }
  async recap(story,board,request,action,lease) {
    if(!isPanelBook(board.format)||!board.panels.every((_,index)=>story.panel_art?.[index]))
      fail(409,'Finish the illustrations before exporting a recap.');
    const revision=await digest(JSON.stringify(board));
    const existing=story.recap?.revision===revision&&story.recap.expires>Date.now()?story.recap:null;
    if(request.method==='POST'&&!action){
      const {language,consent}=await jsonBody(request);
      if(!recapLanguages.includes(language)||consent!==true)fail(422,'Choose a recap language and confirm the narration request.');
      if(existing&&existing.language===language&&!existing.failed)return ok({status:'pending',panels:existing.panels});
      if(existing&&!existing.failed&&!existing.ready)fail(409,'Wait for the current recap before starting another.');
      const panels=[...new Set([0,Math.floor((board.panels.length-1)/2),board.panels.length-1])];
      const original={title:board.title,captions:board.panels.map(panel=>panel.caption)};
      const hint=languageHint(original.captions.join(' ').replace(/[।॥]/g,' '));
      const alternate=['en-IN','hi-IN'].find(code=>story.translations[code]?.title&&panels.every(index=>story.translations[code]?.captions?.[index]));
      const source=['en','hi','hinglish'].includes(hint)?(hint==='en'?'en-IN':'hi-IN'):alternate;
      if(!source)fail(422,'Translate the comic to English or Hindi before exporting its recap.');
      const input=source===alternate&&!['en','hi','hinglish'].includes(hint)?story.translations[source]:original;
      const narration=[input.title,...panels.map(index=>input.captions[index])].join('. ').slice(0,560);
      await this.rateLimit(request,'comic-recap',2,86400000,story.owner);
      if(source!==language)await this.rateLimit(request,'comic-dubbing-global',3,86400000,'global');
      const result=await this.inference(story,lease,async()=>{
        const audio=await this.models.recapNarration(narration,source);
        return source===language?{audio}:{id:await this.models.dubRecap(audio,source,language)};
      });
      if(result.audio){
        const bytes=new Uint8Array(result.audio);
        let raw='';
        for(let index=0;index<bytes.length;index+=8192)raw+=String.fromCharCode(...bytes.subarray(index,index+8192));
        return ok({status:'ready',panels,audio:btoa(raw)});
      }
      story.recap={id:result.id,revision,language,panels,expires:Date.now()+86400000};
      await this.save(story);
      return ok({status:'pending',panels});
    }
    if(request.method==='GET'&&(action==='status'||action==='audio')){
      if(!existing)fail(404,'No current recap. Start a new export.');
      await this.rateLimit(request,'comic-recap-poll',60,600000,story.owner);
      const result=await lease.outside(()=>this.models.recapStatus(existing.id,existing.language,action==='audio'));
      const fresh=await this.loadStory(story.id);
      if(!fresh||fresh.recap?.id!==existing.id||JSON.stringify(fresh.board)!==JSON.stringify(board)||!await this.sessionActive(lease.session))
        fail(409,'The comic changed while the recap was preparing.');
      if(result.status==='failed'||result.status==='ready'){
        const property=result.status==='failed'?'failed':'ready';
        if(!fresh.recap[property]){fresh.recap[property]=true;await this.save(fresh);}
      }
      if(action==='audio'){
        if(!result.response)fail(409,'Recap narration is still preparing.');
        return media(await readBounded(result.response,4_000_000),'audio/wav',request);
      }
      return ok({status:result.status,panels:existing.panels});
    }
    fail(404,'Not found.');
  }
}

export default {
  async fetch(request,env) {
    const path=new URL(request.url).pathname;
    if(!path.startsWith('/api/')){
      const response=await env.ASSETS.fetch(request);
      if(!response.headers.get('Content-Type')?.includes('text/html'))return response;
      const h=new Headers(response.headers);
      h.set('Referrer-Policy','no-referrer');
      h.set('X-Frame-Options','DENY');
      h.set('X-Content-Type-Options','nosniff');
      const voiceOrigin=path==='/labs'?labsVoiceOrigin(env):undefined;
      h.set('Content-Security-Policy',"default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'".replace("connect-src 'self' https://challenges.cloudflare.com", "connect-src 'self' https://challenges.cloudflare.com"+(voiceOrigin?' '+voiceOrigin:'')));
      return new Response(response.body,{status:response.status,headers:h});
    }
    const id=env.MEMORIES.idFromName('kissa-public-memories');
    return env.MEMORIES.get(id).fetch(request);
  },
};
