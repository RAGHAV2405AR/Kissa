import assert from 'node:assert/strict';
import { fixtureStore, fixtureClient } from './worker_fixture.mjs';

const { worker } = fixtureStore();
const owner = await fixtureClient(worker);
const other = await fixtureClient(worker);
const root = '/api/labs/';
const media = new Uint8Array([255, 216, 255, 224, 0, 0, 0, 0, 0, 0, 0, 0]);
const send = (action, type, body = media) => owner.send(root + action, 'POST', body, { 'Content-Type': type, 'X-Kissa-Labs-Consent': 'yes' });
let calls = [];
let throttled = false;
let documentStatus = 'running';
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  calls.push(url);
  assert.equal(options.redirect, 'error');
  if (url.startsWith('https://apps.sarvam.ai/')) {
    assert.equal(options.headers['X-API-Key'], 'mock');
    assert.match(url, /orgs\/org\/workspaces\/workspace\/apps\/app\/url\?interaction_type=call$/);
    return Response.json({ url: 'wss://apps.sarvam.ai/ws', reference_id: 'test-ref' });
  }
  assert.equal(options.headers['api-subscription-key'], 'mock');
  if (url.endsWith('/v2/dictate')) {
    assert.equal(options.body.get('file').name, 'note.wav');
    return throttled ? Response.json({}, { status: 429 }) : Response.json({ text: 'The railway station.', transcript: 'the railway station' });
  }
  if (url.endsWith('/job/parse')) {
    assert.equal(options.body.get('file').name, 'page.jpg');
    assert.equal(options.body.get('output_format'), 'json');
    return Response.json({ job_id: 'document-job', status: 'pending' });
  }
  if (url.endsWith('/document-job/status')) return Response.json({ status: documentStatus });
  if (url.endsWith('/document-job/results')) return Response.json({ documents: [{ pages: [{ page_num: 1, blocks: [{ reading_order: 2, text: 'Second line' }, { reading_order: 1, text: 'First line' }] }] }] });
  throw new Error('Unexpected provider request');
};
try {
  assert.equal((await (await owner.send(root + 'config')).json()).data.enabled, false);
  assert.equal((await send('document', 'image/jpeg')).status, 404);
  worker.env.KISSA_LABS_ENABLED = 'yes';
  assert.equal((await owner.send(root + 'dictate', 'POST', media, { 'Content-Type': 'audio/wav' })).status, 400);
  assert.equal((await send('document', 'image/png', new Uint8Array([1,2,3]))).status, 422);
  assert.equal(calls.length, 0);
  const voicePath = root + 'orgs/org/workspaces/workspace/apps/app/url';
  assert.equal((await owner.send(voicePath)).status, 403);
  Object.assign(worker.env, { SARVAM_VOICE_API_KEY:'mock', SARVAM_VOICE_ORG_ID:'org', SARVAM_VOICE_WORKSPACE_ID:'workspace', SARVAM_VOICE_APP_ID:'app', SARVAM_VOICE_SOCKET_ORIGIN:'wss://apps.sarvam.ai' });
  assert.deepEqual((await (await owner.send(root + 'config')).json()).data.voice, {org:'org', workspace:'workspace', app:'app'});
  assert.equal((await owner.send(voicePath, 'GET', undefined, {'X-Kissa-CSRF':'wrong'})).status, 403);
  assert.equal((await owner.send(voicePath)).status, 400);
  assert.equal((await owner.send(root+'orgs/org/workspaces/workspace/apps/other/url', 'GET', undefined, {'X-Kissa-Labs-Consent':'yes'})).status, 404);
  assert.equal(calls.length, 0);
  assert.equal((await (await owner.send(voicePath, 'GET', undefined, {'X-Kissa-Labs-Consent':'yes'})).json()).reference_id, 'test-ref');
  worker.env.SARVAM_API_KEY = '';
  assert.equal((await send('dictate', 'audio/wav')).status, 503);
  assert.equal((await send('document', 'image/jpeg')).status, 503);
  assert.equal(calls.length, 1);
  worker.env.SARVAM_API_KEY = 'mock';
  const doc = await send('document', 'image/jpeg'); assert.equal(doc.status, 202);
  const { handle } = (await doc.json()).data;
  const headers = { 'X-Kissa-Labs-Job': handle };
  assert.equal((await other.send(root + 'document', 'GET', undefined, headers)).status, 404);
  assert.equal((await (await owner.send(root + 'document', 'GET', undefined, headers)).json()).data.status, 'running');
  documentStatus = 'partially_completed';
  assert.equal((await (await owner.send(root + 'document', 'GET', undefined, headers)).json()).data.text, 'First line\nSecond line');
  assert.equal((await (await send('dictate', 'audio/wav')).json()).data.text, 'The railway station.');
  throttled = true;
  assert.equal((await send('dictate', 'audio/wav')).status, 429);
  assert.equal((await send('dictate', 'audio/wav')).status, 429);
  const before = calls.length;
  assert.equal((await send('dictate', 'audio/wav')).status, 429);
  assert.equal(calls.length, before);
} finally { globalThis.fetch = originalFetch; }
console.log('Labs passed feature gating, consent, request formats, document ownership and polling, dictation errors, signed Voice Agent setup and independent limits.');
