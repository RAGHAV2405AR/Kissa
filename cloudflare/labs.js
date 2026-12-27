import { ProviderError, imageMime } from './models.js';

const MAX_UPLOAD = 4_000_000;
const DOCUMENT_STATES = new Set(['pending', 'running', 'completed', 'partially_completed', 'failed', 'rejected']);
const IDENTIFIER = /^[\w-]{1,160}$/;
const VOICE_PATH = 'https://apps.sarvam.ai/api/app-runtime/';

function voiceSettings(env) {
  const { SARVAM_VOICE_ORG_ID: org, SARVAM_VOICE_WORKSPACE_ID: workspace, SARVAM_VOICE_APP_ID: app } = env;
  if (!env.SARVAM_VOICE_API_KEY || ![org, workspace, app].every(value => typeof value === 'string' && IDENTIFIER.test(value))) return null;
  try {
    const url = new URL(env.SARVAM_VOICE_SOCKET_ORIGIN);
    if (url.protocol !== 'wss:' || !url.hostname.endsWith('.sarvam.ai') || url.username || url.password || url.search || url.hash || url.pathname !== '/') return null;
    return { org, workspace, app, origin: url.origin };
  } catch { return null; }
}

export function labsVoiceOrigin(env) {
  return env.KISSA_LABS_ENABLED === 'yes' ? voiceSettings(env)?.origin : undefined;
}

async function provider(url, credential, options = {}, voice = false) {
  if (!credential) throw new ProviderError(503, 'Sarvam Labs is not configured.');
  let response;
  try {
    response = await fetch(url, {
      ...options, redirect: 'error', signal: AbortSignal.timeout(voice ? 15000 : 65000),
      headers: { [voice ? 'X-API-Key' : 'api-subscription-key']: credential },
    });
  } catch { throw new ProviderError(502, 'Sarvam is temporarily unavailable. Please retry.'); }
  if (response.status === 402) throw new ProviderError(402, 'Sarvam credits are exhausted.');
  if (response.status === 429) throw new ProviderError(429, 'Sarvam rate limit reached. Please retry later.');
  if ([400, 413, 415, 422].includes(response.status)) throw new ProviderError(422, 'Sarvam could not read this media. Check the format and try again.');
  if (!response.ok) throw new ProviderError(502, 'Sarvam is temporarily unavailable. Please retry.');
  try { return await response.json(); }
  catch { throw new ProviderError(502, 'Sarvam returned an invalid response.'); }
}

function documentText(result) {
  if (!Array.isArray(result?.documents)) throw new ProviderError(502, 'Sarvam returned an invalid document result.');
  return result.documents.flatMap(document => [...(document.pages || [])].sort((a,b) => a.page_num-b.page_num)
    .map(page => [...(page.blocks || [])].sort((a,b) => a.reading_order-b.reading_order)
      .map(block => typeof block.text === 'string' ? block.text : '').filter(Boolean).join('\n'))).filter(Boolean).join('\n\n').slice(0, 20000);
}

export async function labsRoute({ request, action, env, owner, store, readBounded, limit, csrf, ok, fail }) {
  const method = request.method;
  const enabled = env.KISSA_LABS_ENABLED === 'yes';
  const voice = enabled ? voiceSettings(env) : null;
  if (method === 'GET' && action === 'config') return ok({ enabled, media: enabled && Boolean(env.SARVAM_API_KEY), voice: voice && { org: voice.org, workspace: voice.workspace, app: voice.app } });
  if (!enabled) fail(404, 'Kissa Labs is disabled.');
  if (!owner) fail(403, 'A security session is required.');

  const api = (path, options) => provider('https://api.sarvam.ai' + path, env.SARVAM_API_KEY, options);
  if (method === 'GET' && action === 'voice') {
    if (!voice || !csrf) fail(403, 'The Voice Agent is unavailable.');
    if (request.headers.get('X-Kissa-Labs-Consent') !== 'yes') fail(400, 'Consent is required to start a voice conversation.');
    const path = `orgs/${voice.org}/workspaces/${voice.workspace}/apps/${voice.app}/url`;
    if (new URL(request.url).pathname !== '/api/labs/' + path) fail(404, 'Voice Agent not found.');
    await limit('voice');
    const data = await provider(VOICE_PATH + path + '?interaction_type=call', env.SARVAM_VOICE_API_KEY, {}, true);
    let socket;
    try { socket = new URL(data.url); } catch { fail(502, 'Sarvam returned an invalid voice session.'); }
    if (socket.origin !== voice.origin || socket.username || socket.password || typeof data.reference_id !== 'string') fail(502, 'Sarvam returned an invalid voice session.');
    return Response.json({ url: data.url, reference_id: data.reference_id }, { headers: { 'Cache-Control': 'private, no-store' } });
  }

  const jobKey = `labs:document:${owner}`;
  if (method === 'GET' && action === 'document') {
    if (!env.SARVAM_API_KEY) fail(503, 'Sarvam Labs is not configured.');
    const job = await store.get(jobKey);
    if (!job || job.handle !== request.headers.get('X-Kissa-Labs-Job') || job.expires <= Date.now()) fail(404, 'No recent document job was found.');
    await limit('poll');
    const path = '/doc-ai/v1/job/' + encodeURIComponent(job.id);
    const { status } = await api(path + '/status');
    if (!DOCUMENT_STATES.has(status)) fail(502, 'Sarvam returned an unknown document job status.');
    if (status !== 'completed' && status !== 'partially_completed') return ok({ status, handle: job.handle });
    return ok({ status, handle: job.handle, text: documentText(await api(path + '/results')) });
  }

  if (method !== 'POST' || !['dictate', 'document'].includes(action)) fail(404, 'Not found.');
  if (!env.SARVAM_API_KEY) fail(503, 'Sarvam Labs is not configured.');
  if (request.headers.get('X-Kissa-Labs-Consent') !== 'yes') fail(400, 'Consent is required to send this media to Sarvam.');
  const bytes = await readBounded(request, MAX_UPLOAD);
  if (!bytes.byteLength) fail(422, 'Choose a file or record some audio.');
  const form = new FormData();
  if (action === 'document') {
    const mime = imageMime(bytes);
    if (mime !== 'image/png' && mime !== 'image/jpeg') fail(422, 'Choose a single JPEG or PNG document image.');
    form.set('file', new Blob([bytes], { type: mime }), `page.${mime === 'image/png' ? 'png' : 'jpg'}`);
    form.set('output_format', 'json');
    form.set('language', request.headers.get('X-Kissa-Labs-Language') === 'hi' ? 'hi-IN' : 'en-IN');
    await limit('submit');
    const job = await api('/doc-ai/v1/job/parse', { method: 'POST', body: form });
    if (typeof job?.job_id !== 'string' || !IDENTIFIER.test(job.job_id)) fail(502, 'Sarvam returned an invalid document job.');
    const handle = crypto.randomUUID();
    await store.put(jobKey, { id: job.job_id, handle, expires: Date.now() + 3600000 });
    return ok({ status: 'pending', handle }, 202);
  }

  const mime = (request.headers.get('Content-Type') || '').split(';')[0];
  const extensions = { 'audio/wav': 'wav', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3' };
  if (!Object.hasOwn(extensions, mime)) fail(422, 'Choose WAV, WebM, M4A or MP3 audio.');
  form.set('file', new Blob([bytes], { type: mime }), `note.${extensions[mime]}`);
  await limit('submit');
  const result = await api('/v2/dictate', { method: 'POST', body: form });
  if (typeof result?.text !== 'string' || typeof result.transcript !== 'string') fail(502, 'Sarvam returned an invalid dictation.');
  return ok({ text: result.text, transcript: result.transcript, degraded: Boolean(result.degraded) });
}
