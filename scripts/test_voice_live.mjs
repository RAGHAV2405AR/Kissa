// Opt-in live smoke test against a local Worker. Consumes one Voice Agent session.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ConversationAgent, InteractionType } from '../frontend/src/vendor/sarvam-voice/browser.mjs';

const base = 'http://127.0.0.1:8794';
const audio = await readFile(process.argv[2]);
const log = console.log.bind(console);
// Use the WebSocket implementation supplied by Node 24 with the browser SDK.
globalThis.window = { WebSocket: globalThis.WebSocket };
// The SDK logs signed WebSocket URLs; never expose them in verification output.
console.log = () => {};
console.error = () => {};
console.warn = () => {};
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const sessionResponse = await fetch(base + '/api/session');
assert.equal(sessionResponse.status, 200);
const cookie = sessionResponse.headers.get('set-cookie').split(';')[0];
const { data: session } = await sessionResponse.json();
const { data: { voice } } = await (await fetch(base + '/api/labs/config')).json();
assert.ok(voice);
const messages = [];
let audioChunks = 0;
let lastAudio = 0;
let capture;
const eventTypes = new Set();
const agent = new ConversationAgent({
  apiKey: '', baseUrl: base + '/api/labs/',
  customHeaders: { Cookie: cookie, 'X-Kissa-CSRF': session.csrf, 'X-Kissa-Labs-Consent': 'yes' },
  config: { org_id: voice.org, workspace_id: voice.workspace, app_id: voice.app,
    user_identifier: crypto.randomUUID(), user_identifier_type: 'custom',
    interaction_type: InteractionType.CALL, input_sample_rate: 16000, output_sample_rate: 16000 },
  audioInterface: { start: async callback => { capture = callback; }, stop: async () => {},
    output: async () => { audioChunks++; lastAudio = Date.now(); }, interrupt: async () => {} },
  transcriptCallback: message => { if (typeof message.content === 'string') messages.push(message); },
  eventCallback: message => { if (!eventTypes.has(message.type)) { eventTypes.add(message.type); log('Voice event:', message.type, Object.keys(message).join(',')); } },
  textCallback: message => { log('Voice text event fields:', Object.keys(message).join(',')); },
  telemetryCallback: event => { if (['ws_connected', 'interaction_connected', 'ws_disconnected', 'session_ended', 'ws_error'].includes(event.name)) log('Voice status:', event.name); },
});

async function until(predicate, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (!predicate() && Date.now() < deadline) await delay(100);
  assert.ok(predicate(), 'Timed out waiting for the expected voice event');
}

try {
  await agent.start();
  await until(() => agent.isConnected() && audioChunks > 0 && capture, 30000);
  log('Agent connected and returned greeting audio.');
  const silence = Buffer.alloc(640);
  // Real microphones continuously send frames during the greeting.
  const greetingDeadline = Date.now() + 12000;
  while (Date.now() < greetingDeadline && Date.now() - lastAudio < 1200) {
    await capture(silence, 16000);
    await delay(20);
  }
  for (let offset = 0; offset < audio.length; offset += 640) {
    await capture(audio.subarray(offset, offset + 640), 16000);
    await delay(20);
  }
  for (let frame = 0; frame < 100; frame++) {
    await capture(silence, 16000);
    await delay(20);
  }
  await until(() => messages.some(message => message.role === 'user' && /Mira|station|Pune|tea/i.test(message.content)));
  await until(() => messages.some(message => message.role === 'bot' && /\?/.test(message.content)));
  log('Two-way transcript:', JSON.stringify(messages.map(({ role, content }) => ({ role, content }))));
  assert.ok(audioChunks > 0);
  await agent.stop();
  log('Conversation stopped successfully.');
} catch (error) {
  log('Live voice verification failed:', error.name, 'state:', agent.getState(), 'audio chunks:', audioChunks, 'transcript:', JSON.stringify(messages.map(({ role, content }) => ({ role, content }))));
  process.exitCode = 1;
} finally {
  await agent.stop().catch(() => {});
}
process.exit(process.exitCode || 0);
