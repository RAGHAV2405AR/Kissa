import assert from 'node:assert/strict';
import {fixtureStore,fixtureClient} from './test_comic_worker.mjs';
const {worker,storage}=fixtureStore();
const owner='b'.repeat(64), sid='2'.repeat(32), clipId=crypto.randomUUID();
const base='http://local/api/stories/'+sid;
const send=(path='',method='GET',body,headers={})=>client.send('/api/stories/'+sid+path,method,body===undefined?undefined:JSON.stringify(body),{'Content-Type':'application/json',...headers});
const story={id:sid,owner,created_at:new Date().toISOString(),clips:[{id:clipId,position:0,duration_ms:1000,transcript_raw:'We visited a park.',transcript_edited:null}],edits:{},followups:[],version:0,board:null,art:null,attempts:0,translations:{},token:null};
await storage.put('story:'+sid,story);
await storage.put(`collection:${owner}:${sid}`,sid);
const client=await fixtureClient(worker,owner);
const collection=(await storage.get('story:'+sid)).owner;
let release,started;const hold=new Promise(r=>release=r),entered=new Promise(r=>started=r);
worker.models.followup=async()=>{started();await hold;return {question:'What happened next?',language:'en'};};
const pending=send('/followup','POST');await entered;
assert.equal(await Promise.race([send().then(r=>r.status),new Promise(r=>setTimeout(()=>r('blocked'),100))]),200);
assert.equal((await send('/recordings/'+clipId,'PATCH',{transcript:'We visited a garden.'})).status,200);
release();assert.equal((await pending).status,409);
const fresh=await storage.get('story:'+sid);assert.equal(fresh.edits[clipId],'We visited a garden.');assert.equal(fresh.followups.length,0);
// A pending clip can supply partial story context without losing its audio.
const missing=crypto.randomUUID();fresh.clips.push({id:missing,position:1,duration_ms:1000,transcript_raw:null,transcript_edited:null});await storage.put('story:'+sid,fresh);
worker.models.followup=async()=>({question:'Where was the garden?',language:'en'});
assert.equal((await send('/followup','POST')).status,200);
// Audio range: inclusive bounds, suffix, open-ended, unsatisfiable and HEAD.
const wav=new Uint8Array(44+32000);const v=new DataView(wav.buffer);
for(const [offset,label] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])wav.set(Buffer.from(label),offset);
v.setUint32(4,wav.length-8,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);v.setUint32(40,wav.length-44,true);
await storage.put(`media:${sid}:clip:${clipId}`,wav.buffer);
for(const [range,start,end] of [['bytes=0-1023',0,1023],['bytes=-10',wav.length-10,wav.length-1],['bytes=20-',20,wav.length-1]]){
 const r=await send('/recordings/'+clipId+'/audio','GET',undefined,{Range:range});assert.equal(r.status,206);assert.equal(r.headers.get('Content-Range'),`bytes ${start}-${end}/${wav.length}`);assert.equal((await r.arrayBuffer()).byteLength,end-start+1);
}
assert.equal((await send('/recordings/'+clipId+'/audio','GET',undefined,{Range:'bytes=999999-'})).status,416);
assert.equal((await send('/recordings/'+clipId+'/audio','HEAD')).headers.get('Content-Length'),String(wav.length));
// Empty drafts only. A memory with a character profile or audio is retained.
const older=new Date(Date.now()-49*3600000).toISOString(), empty='3'.repeat(32), profiled='4'.repeat(32);
for(const [id,details] of [[empty,undefined],[profiled,{characters:[{name:'Mira'}]}]]){
 await storage.put('story:'+id,{...story,owner:collection,id,created_at:older,clips:[],details});await storage.put(`collection:${collection}:${id}`,id);
}
await storage.put('story-count',3);await worker.expireEmptyDrafts();assert.equal(await storage.get('story:'+empty),undefined);assert.ok(await storage.get('story:'+profiled));assert.ok(await storage.get('story:'+sid));assert.equal(await storage.get('story-count'),2);
console.log('Concurrent AI stale-state rejection, partial follow-up, byte-range audio, HEAD and 48-hour empty draft cleanup passed.');
// A successful redraw stores one previous version and restores it without inference.
const stable=await storage.get('story:'+sid);stable.clips=stable.clips.slice(0,1);stable.followups=[];stable.version=3;
stable.board={title:'Garden',format:'a5-v2',revision:'3',approved:true,panels:[{clip_id:clipId,caption:'We visited a garden.',scene:'Garden',source_start:0,source_end:20}]};
await storage.put('story:'+sid,stable);let images=0;worker.models.bookImage=async()=>({mime:'image/jpeg',buffer:new Uint8Array([255,216,255,++images,0,0,0,0,0,0,0,0]).buffer});
assert.equal((await send('/comic/generate','POST',{panel:0})).status,200);
const original=await (await send('/comic/art/0')).arrayBuffer();
assert.equal((await send('/comic/generate','POST',{panel:0,redraw:true})).status,200);
const changed=await (await send('/comic/art/0')).arrayBuffer();assert.notDeepEqual(new Uint8Array(original),new Uint8Array(changed));
assert.deepEqual(new Uint8Array(await (await send('/comic/previous/0')).arrayBuffer()),new Uint8Array(original));
const calls=images;assert.equal((await send('/comic/restore/0','POST')).status,200);assert.equal(images,calls);
assert.deepEqual(new Uint8Array(await (await send('/comic/art/0')).arrayBuffer()),new Uint8Array(original));
assert.deepEqual(new Uint8Array(await (await send('/comic/previous/0')).arrayBuffer()),new Uint8Array(changed));
assert.equal((await (await send('/comic')).json()).data.panel_attempts[0],2);
console.log('Panel comparison and restore preserve prior bytes without additional AI usage.');
// Editing an approved profile requires explicit consent and keeps already published voice links.
const publication=await (await send('/publish','POST',{consent:true})).json();assert.ok(publication.data.token);
const profile={characters:[{name:'Meera',appearance:'Black hair'}],place:'Pune',period:'2020'};
assert.equal((await send('/details','PUT',profile)).status,409);
assert.equal((await send('/details','PUT',{...profile,confirm_invalidate:true})).status,200);
assert.equal((await send('/storyboard')).status,200);
assert.equal((await (await send('/storyboard')).json()).data,null);
assert.equal((await worker.fetch(new Request('http://local/api/listen/'+publication.data.token))).status,200);
console.log('Approved character edits require confirmation and preserve published QR snapshots.');
