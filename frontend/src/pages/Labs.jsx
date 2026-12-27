import { useEffect, useRef, useState } from 'react';
import { request, messageFor } from '../api';
import { startCapture } from '../lib/audio/capture';
import './Labs.css';

const maxSize = 4_000_000;
const terminal = new Set(['completed', 'partially_completed', 'failed', 'rejected']);

function upload(path, file, lang) {
  if (!file.size || file.size > maxSize) throw new Error('Choose a nonempty file under 4 MB.');
  return request('/labs/' + path, {
    method: 'POST', body: file,
    headers: { 'Content-Type': file.type, 'X-Kissa-Labs-Consent': 'yes', 'X-Kissa-Labs-Language': lang },
  });
}

function DocumentTool({ enabled, lang, tr }) {
  const [file, setFile] = useState(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState(null);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (!file || !consent || busy) return;
    setBusy(true); setError(''); setResult(''); setJob(null);
    try { setJob(await upload('document', file, lang)); }
    catch (failure) { setError(messageFor(failure, lang)); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (!job || terminal.has(job.status) || error) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const next = await request('/labs/document', { headers: { 'X-Kissa-Labs-Job': job.handle } });
        if (active) { setJob(next); setResult(next.text || ''); }
      } catch (failure) { if (active) setError(messageFor(failure, lang)); }
    }, 3500);
    return () => { active = false; clearTimeout(timer); };
  }, [job, error, lang]);

  const running = job && !terminal.has(job.status) && !error;
  return <section className="panel labs-card">
    <h2>Document AI</h2>
    <p>{tr('Extract text from one photographed letter or diary page.', 'किसी पत्र या डायरी के एक पन्ने की फोटो से पाठ निकालें।')}</p>
    <form onSubmit={submit}>
      <label>{tr('JPEG or PNG image (up to 4 MB)', 'JPEG या PNG चित्र (4 MB तक)')}
        <input type="file" accept="image/jpeg,image/png" disabled={!enabled || busy || running} onChange={e => setFile(e.target.files[0] || null)}/>
      </label>
      <label className="checkbox"><input type="checkbox" checked={consent} disabled={!enabled || busy} onChange={e => setConsent(e.target.checked)}/>{tr('I have permission to send this page to Sarvam.', 'मुझे यह पन्ना सर्वम को भेजने की अनुमति है।')}</label>
      <button className="primary" disabled={!enabled || !file || !consent || busy || running}>{tr('Extract text', 'पाठ निकालें')}</button>
    </form>
    {(busy || running) && <p role="status">{tr('Reading the document…', 'दस्तावेज़ पढ़ा जा रहा है…')}</p>}
    {job?.status === 'partially_completed' && <p role="status">{tr('Only part of the page was read. Check the preview.', 'पन्ने का कुछ हिस्सा ही पढ़ा गया। पूर्वावलोकन जाँचें।')}</p>}
    {job && ['failed', 'rejected'].includes(job.status) && <p role="alert">{tr('Sarvam could not read this page. Try a clearer photo.', 'सर्वम यह पन्ना पढ़ नहीं सका। साफ़ फोटो आज़माएँ।')}</p>}
    {job && ['completed', 'partially_completed'].includes(job.status) && !job.text && <p role="status">{tr('No text was found.', 'कोई पाठ नहीं मिला।')}</p>}
    {error && <p role="alert">{error}</p>}
    {error && job && <button className="secondary-action" onClick={() => setError('')}>{tr('Retry status check', 'स्थिति दोबारा जाँचें')}</button>}
    {!!job?.text && <label>{tr('Extracted text preview', 'निकाले गए पाठ का पूर्वावलोकन')}<textarea value={result} onChange={e => setResult(e.target.value)} rows={6}/></label>}
  </section>;
}

function combineAudio(chunks) {
  const size = chunks.reduce((sum, chunk) => sum + chunk.size - 44, 0);
  return chunks[0].slice(0, 44).arrayBuffer().then(header => {
    const view = new DataView(header);
    view.setUint32(4, size + 36, true); view.setUint32(40, size, true);
    return new Blob([header, ...chunks.map(chunk => chunk.slice(44))], { type: 'audio/wav' });
  });
}

function DictateTool({ enabled, lang, tr, voiceActive, onActive }) {
  const [file, setFile] = useState(null);
  const [consent, setConsent] = useState(false);
  const [phase, setPhase] = useState('idle');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const capture = useRef(null);
  const active = useRef(false);
  const timer = useRef(null);
  const chunks = useRef([]);
  const busy = phase !== 'idle';
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; clearTimeout(timer.current); void capture.current?.stop().catch(() => {}); };
  }, []);

  async function stop() {
    const current = capture.current;
    if (!current) return;
    capture.current = null; clearTimeout(timer.current);
    setPhase('stopping');
    try {
      await current.stop();
      if (active.current && chunks.current.length) setFile(await combineAudio(chunks.current));
    } catch { if (active.current) setError(tr('Could not finish recording.', 'रिकॉर्डिंग पूरी नहीं हुई।')); }
    finally { if (active.current) { setPhase('idle'); onActive(false); } }
  }

  async function record() {
    onActive(true); setPhase('starting'); setError(''); setFile(null); chunks.current = [];
    try {
      const current = await startCapture(chunk => chunks.current.push(chunk), 20000, () => { void stop(); });
      if (!active.current) { await current.stop(); return; }
      capture.current = current;
      setPhase('recording'); timer.current = setTimeout(stop, 20000);
    } catch {
      if (active.current) { setError(tr('Microphone unavailable.', 'माइक्रोफ़ोन उपलब्ध नहीं है।')); setPhase('idle'); onActive(false); }
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (!file || !consent || busy) return;
    setPhase('sending'); setError(''); setResult(null);
    try { setResult(await upload('dictate', file, lang)); }
    catch (failure) { setError(messageFor(failure, lang)); }
    finally { setPhase('idle'); }
  }

  return <section className="panel labs-card">
    <h2>Dictate</h2>
    <p>{tr('Speak a correction and review the suggested text.', 'सुधार बोलें और सुझाया गया पाठ जाँचें।')}</p>
    <form onSubmit={submit}>
      <label>{tr('Audio clip up to 30 seconds', '30 सेकंड तक की ऑडियो क्लिप')}
        <input type="file" accept="audio/wav,audio/mpeg,audio/webm,audio/mp4,.m4a" disabled={!enabled || busy} onChange={e => setFile(e.target.files[0] || null)}/>
      </label>
      {file && <p>{file.name || tr('Recorded clip ready', 'रिकॉर्ड की गई क्लिप तैयार है')}</p>}
      <button className="secondary-action" type="button" disabled={!enabled || voiceActive || busy && phase !== 'recording'} onClick={phase === 'recording' ? stop : record}>{phase === 'recording' ? tr('Stop recording', 'रिकॉर्डिंग रोकें') : tr('Record up to 20 seconds', '20 सेकंड तक रिकॉर्ड करें')}</button>
      <label className="checkbox"><input type="checkbox" checked={consent} disabled={!enabled || busy} onChange={e => setConsent(e.target.checked)}/>{tr('I have permission to send this clip to Sarvam.', 'मुझे यह क्लिप सर्वम को भेजने की अनुमति है।')}</label>
      <button className="primary" disabled={!enabled || !file || !consent || busy}>{tr('Preview dictation', 'डिक्टेशन का पूर्वावलोकन')}</button>
    </form>
    {phase === 'sending' && <p role="status">{tr('Preparing dictation…', 'डिक्टेशन तैयार हो रहा है…')}</p>}
    {error && <p role="alert">{error}</p>}
    {result && <>
      {result.degraded && <p role="status">{tr('Text cleanup was unavailable. Review the raw transcription.', 'पाठ सुधार उपलब्ध नहीं है। मूल लिखित रूप जाँचें।')}</p>}
      <label>{tr('Suggested text', 'सुझाया गया पाठ')}<textarea rows={4} value={result.text} onChange={e => setResult({ ...result, text: e.target.value })}/></label>
      <details><summary>{tr('Raw transcription', 'मूल लिखित रूप')}</summary><p>{result.transcript}</p></details>
    </>}
  </section>;
}

function VoiceTool({ config, tr, micActive, onActive }) {
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState('idle');
  const [messages, setMessages] = useState([]);
  const [error, setError] = useState('');
  const agent = useRef(null);
  const attempt = useRef(0);
  const timer = useRef(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; clearTimeout(timer.current); void agent.current?.stop().catch(() => {}); };
  }, []);

  function reset() {
    clearTimeout(timer.current);
    if (mounted.current) { setState('idle'); onActive(false); }
  }

  async function stop() {
    attempt.current++;
    const current = agent.current;
    agent.current = null;
    try { await current?.stop(); } finally { reset(); }
  }

  async function start() {
    if (!config || !consent || micActive || state !== 'idle') return;
    const generation = ++attempt.current;
    onActive(true); setState('connecting'); setMessages([]); setError('');
    let current;
    try {
      const [{ ConversationAgent, BrowserAudioInterface, InteractionType }, session] = await Promise.all([
        import('../vendor/sarvam-voice/browser.mjs'), request('/session'),
      ]);
      if (!mounted.current || generation !== attempt.current) return;
      current = new ConversationAgent({
        apiKey: '', baseUrl: '/api/labs/', customHeaders: { 'X-Kissa-CSRF': session.csrf, 'X-Kissa-Labs-Consent': 'yes' },
        config: { org_id: config.org, workspace_id: config.workspace, app_id: config.app, user_identifier: crypto.randomUUID(), user_identifier_type: 'custom', interaction_type: InteractionType.CALL, input_sample_rate: 16000, output_sample_rate: 16000 },
        audioInterface: new BrowserAudioInterface(),
        transcriptCallback: message => {
          if (mounted.current && agent.current === current && typeof message.content === 'string') setMessages(items => [...items.slice(-49), message]);
        },
        telemetryCallback: event => {
          if (event.name === 'session_ended' && agent.current === current) void stop().catch(() => {});
        },
        endCallback: () => { if (agent.current === current) { void stop().catch(() => {}); } },
      });
      agent.current = current;
      await current.start();
      if (agent.current !== current || !mounted.current) { await current.stop(); return; }
      if (!await current.waitForConnect(30)) throw new Error('Connection timed out');
      if (mounted.current && agent.current === current) { setState('connected'); timer.current = setTimeout(() => { void stop().catch(() => {}); }, 60000); }
    } catch {
      if (generation !== attempt.current || current && agent.current !== current) return;
      try { await stop(); } catch { /* Local UI resets even if the connection failed. */ }
      if (mounted.current) setError(tr('Could not connect to the Voice Agent. Check microphone permission and try again.', 'वॉइस एजेंट से संपर्क नहीं हुआ। माइक्रोफ़ोन अनुमति जाँचकर फिर प्रयास करें।'));
    }
  }

  return <section className="panel labs-card">
    <h2>Voice Agents</h2>
    <p>{tr('Try a one-minute guided storytelling conversation.', 'एक मिनट की निर्देशित कहानी-बातचीत आज़माएँ।')}</p>
    {!config ? <p>{tr('Voice Agent setup is pending.', 'वॉइस एजेंट का सेटअप बाकी है।')}</p> : <>
      <label className="checkbox"><input type="checkbox" disabled={state !== 'idle'} checked={consent} onChange={e => setConsent(e.target.checked)}/>{tr('I agree to stream my microphone audio to Sarvam for this conversation.', 'मैं इस बातचीत के लिए अपना माइक्रोफ़ोन ऑडियो सर्वम को भेजने की अनुमति देता हूँ।')}</label>
      {state === 'idle' ? <button className="primary" disabled={!consent || micActive} onClick={start}>{tr('Start guided conversation', 'निर्देशित बातचीत शुरू करें')}</button> : <button className="secondary-action" onClick={() => { void stop().catch(() => {}); }}>{tr('End conversation', 'बातचीत समाप्त करें')}</button>}
      {state !== 'idle' && <p role="status">{state === 'connecting' ? tr('Connecting…', 'जुड़ रहा है…') : tr('Conversation active', 'बातचीत जारी है')}</p>}
    </>}
    {error && <p role="alert">{error}</p>}
    {!!messages.length && <ol className="labs-transcript">{messages.map((message, index) => <li key={index}><strong>{message.role === 'user' ? tr('You', 'आप') : tr('Guide', 'सहायक')}</strong> {message.content}</li>)}</ol>}
  </section>;
}

export default function Labs({ lang }) {
  const [config, setConfig] = useState(null);
  const [error, setError] = useState('');
  const [micActive, setMicActive] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const tr = (en, hi) => lang === 'hi' ? hi : en;
  useEffect(() => {
    let current = true;
    request('/labs/config').then(value => { if (current) setConfig(value); }).catch(failure => { if (current) setError(messageFor(failure, lang)); });
    return () => { current = false; };
  }, [lang]);
  return <main className="inner labs-page">
    <h1>Kissa Labs</h1>
    <p>{tr('Preview the results here before copying them into a memory.', 'किसी याद में जोड़ने से पहले नतीजे यहाँ जाँचें।')}</p>
    {error && <p role="alert">{error}</p>}
    {config && !config.enabled && <p role="status">{tr('Labs is disabled on this deployment.', 'इस डिप्लॉयमेंट पर लैब्स बंद है।')}</p>}
    <VoiceTool config={config?.voice} tr={tr} micActive={micActive} onActive={setVoiceActive}/>
    <DocumentTool enabled={config?.media} lang={lang} tr={tr}/>
    <DictateTool enabled={config?.media} lang={lang} tr={tr} voiceActive={voiceActive} onActive={setMicActive}/>
  </main>;
}
