import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { request } from '../api';
import { templates } from '../templates';
import { startCapture } from '../lib/audio/capture';
import { savePending, removePending, pendingFor } from '../lib/audio/pending';
import StoryFlow from './StoryFlow';

const words = {
  en: {
    title: 'Tell your story', record: 'Start recording', stop: 'Stop recording',
    recording: 'Recording…', saving: 'Saving audio…', ready: 'Ready to record',
    saved: 'Audio saved', empty: 'Your transcript will appear here as you speak.',
    edit: 'Save transcript', retry: 'Retry transcription', retryUploads: 'Retry pending uploads',
    transcript: 'Your transcript', clip: 'Clip', back: 'My memories', loading: 'Loading…',
    error: 'Something went wrong. Please retry.', mic: 'Microphone unavailable. Allow microphone access and try again.',
    pending: 'Audio saved on this device. Retry to upload it.', unavailable: 'Audio saved. Transcription is unavailable; retry when connected.',
    startHint: 'Speak naturally in Hindi or Hinglish. You can stop whenever you like.',
    stopHint: 'Finish recording before leaving this page.', saveFailed: 'Audio could not be stored on this device. Please stop and check available storage.',
  },
  hi: {
    title: 'अपनी कहानी सुनाएँ', record: 'रिकॉर्डिंग शुरू करें', stop: 'रिकॉर्डिंग रोकें',
    recording: 'रिकॉर्डिंग हो रही है…', saving: 'ऑडियो सहेजा जा रहा है…', ready: 'रिकॉर्ड करने के लिए तैयार',
    saved: 'ऑडियो सहेजा गया', empty: 'बोलते समय आपकी बातचीत यहाँ दिखाई देगी।',
    edit: 'लिखित बातचीत सहेजें', retry: 'फिर लिखित रूप में बदलें', retryUploads: 'बाकी ऑडियो फिर भेजें',
    transcript: 'आपकी लिखित बातचीत', clip: 'हिस्सा', back: 'मेरी यादें', loading: 'लोड हो रहा है…',
    error: 'कुछ गलत हुआ। फिर प्रयास करें।', mic: 'माइक्रोफ़ोन उपलब्ध नहीं है। अनुमति देकर फिर प्रयास करें।',
    pending: 'ऑडियो इस डिवाइस पर सहेजा गया है। फिर भेजने की कोशिश करें।', unavailable: 'ऑडियो सहेजा गया है। लिखित रूप उपलब्ध नहीं है। फिर कोशिश करें।',
    startHint: 'हिंदी या हिंग्लिश में स्वाभाविक ढंग से बोलें। जब चाहें रुक सकते हैं।',
    stopHint: 'इस पेज से जाने से पहले रिकॉर्डिंग रोकें।', saveFailed: 'डिवाइस में ऑडियो सहेज नहीं सके। रिकॉर्डिंग रोककर स्टोरेज जाँचें।',
  },
};

function ClipEditor({ clip, storyId, text, onUpdate }) {
  const [value, setValue] = useState(clip.transcript_edited ?? clip.transcript_raw ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) setValue(clip.transcript_edited ?? clip.transcript_raw ?? '');
  }, [clip.transcript_edited, clip.transcript_raw, dirty]);

  async function action(transcription) {
    setBusy(true); setError(false);
    try {
      const path = '/stories/' + storyId + '/clips/' + clip.id;
      const result = await request(path + (transcription ? '/transcribe' : ''), {
        method: transcription ? 'POST' : 'PATCH',
        ...(transcription ? {} : { body: JSON.stringify({ transcript: value }) }),
      });
      onUpdate(result);
      if (!transcription) setDirty(false);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  return <article className="panel clip-editor">
    <h3>{text.clip} {clip.position + 1}</h3>
    <audio controls preload="none" src={'/api/stories/' + storyId + '/clips/' + clip.id + '/audio'}/>
    {clip.transcript_raw === null && <p className="clip-note">{text.unavailable}</p>}
    <textarea aria-label={text.clip + ' ' + (clip.position + 1)} value={value} disabled={busy}
      onChange={event => { setValue(event.target.value); setDirty(true); }} rows={4}/>
    <div className="clip-actions">
      <button className="primary" disabled={busy || !dirty} onClick={() => action(false)}>{text.edit}</button>
      {clip.transcript_raw === null && <button className="secondary-action" disabled={busy} onClick={() => action(true)}>{text.retry}</button>}
    </div>
    {error && <p role="alert">{text.error}</p>}
  </article>;
}

export default function Record({ lang }) {
  const { storyId } = useParams();
  const text = words[lang];
  const [story, setStory] = useState(null);
  const [clips, setClips] = useState([]);
  const [state, setState] = useState('loading');
  const [error, setError] = useState('');
  const [queued, setQueued] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const capture = useRef(null);
  const position = useRef(0);
  const uploads = useRef(Promise.resolve());
  const pendingWrites = useRef(new Set());
  const mounted = useRef(true);
  const failedStorage = useRef(new Map());
  const queuedIds = useRef(new Set());

  function update(clip) {
    if (!mounted.current) return;
    setClips(current => [...current.filter(item => item.id !== clip.id), clip].sort((a, b) => a.position - b.position));
  }

  async function deliver(clip) {
    const path = '/stories/' + storyId + '/clips/' + clip.id;
    try {
      let result;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          result = await request(path + '?position=' + clip.position, {
            method: 'PUT', headers: { 'Content-Type': 'audio/wav' }, body: clip.audio,
          });
          break;
        } catch (error) { if (attempt === 1) throw error; }
      }
      await removePending(clip.id);
      failedStorage.current.delete(clip.id);
      update(result);
      setQueued(count => Math.max(0, count - 1));
      try { update(await request(path + '/transcribe', { method: 'POST' })); }
      catch { /* The saved clip exposes its own retry control. */ }
    } catch { if (mounted.current) setError('pending'); }
  }

  function enqueue(clip) {
    if (queuedIds.current.has(clip.id)) return;
    queuedIds.current.add(clip.id);
    uploads.current = uploads.current.then(async () => {
      try { await deliver(clip); }
      finally { queuedIds.current.delete(clip.id); }
    });
  }

  async function retryPending() {
    setError('');
    try {
      const pending = await pendingFor(storyId);
      const combined = new Map(pending.map(clip => [clip.id, clip]));
      for (const [id, clip] of failedStorage.current) combined.set(id, clip);
      setQueued(combined.size);
      for (const clip of combined.values()) enqueue(clip);
      await uploads.current;
    } catch { setError('saveFailed'); }
  }

  useEffect(() => {
    mounted.current = true;
    async function load() {
      try {
        const data = await request('/stories/' + storyId);
        const pending = await pendingFor(storyId);
        if (!mounted.current) return;
        setStory(data); setClips(data.clips);
        position.current = Math.max(-1, ...data.clips.map(clip => clip.position), ...pending.map(clip => clip.position)) + 1;
        setQueued(pending.length); setState('ready');
        for (const clip of pending) enqueue(clip);
      } catch { if (mounted.current) { setState('error'); setError('error'); } }
    }
    load();
    return () => { mounted.current = false; capture.current?.stop(); };
  }, [storyId]);

  useEffect(() => {
    if (state !== 'recording') return;
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 250);
    const prevent = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', prevent);
    return () => { clearInterval(timer); window.removeEventListener('beforeunload', prevent); };
  }, [state]);

  async function begin() {
    setState('starting'); setError(''); setSeconds(0);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone unavailable');
      capture.current = await startCapture(audio => {
        const clip = { id: crypto.randomUUID(), storyId, position: position.current++, audio };
        setQueued(count => count + 1);
        // Persist immediately, independently of the network queue.
        const write = savePending(clip).then(() => enqueue(clip)).catch(() => {
          failedStorage.current.set(clip.id, clip);
          setError('saveFailed');
          enqueue(clip);
        });
        pendingWrites.current.add(write);
        write.finally(() => pendingWrites.current.delete(write));
      });
      if (!mounted.current) {
        await capture.current.stop();
        capture.current = null;
        return;
      }
      setState('recording');
    } catch { setError('mic'); setState('ready'); }
  }

  async function stop() {
    setState('saving');
    await capture.current?.stop();
    capture.current = null;
    await Promise.all(pendingWrites.current);
    await uploads.current;
    if (mounted.current) setState('ready');
  }

  const active = ['starting', 'recording', 'saving'].includes(state);
  const template = templates.find(item => item.id === story?.template_id);
  return <main className="inner recording-page">
    {!active && <Link className="back" to="/memories">← {text.back}</Link>}
    <h1>{text.title}</h1>
    <p className="question">{template ? template.question[lang] : text.startHint}</p>
    {state === 'loading' ? <p>{text.loading}</p> : state !== 'error' && <section className="panel recording-controls">
      <div role="status" className={'recording-state ' + (state === 'recording' ? 'live' : '')}>
        <span className="record-dot"/> {state === 'recording' ? text.recording : state === 'saving' ? text.saving : state === 'starting' ? text.loading : text.ready}
      </div>
      <div className="recording-clock">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</div>
      <button className="primary" onClick={state === 'recording' ? stop : begin} disabled={state === 'starting' || state === 'saving'}>
        {state === 'recording' ? text.stop : state === 'saving' ? text.saving : text.record}
      </button>
      {active && <p>{text.stopHint}</p>}
      {queued > 0 && <p>{queued} {text.saving}</p>}
      {!active && queued > 0 && <button className="secondary-action" onClick={retryPending}>{text.retryUploads}</button>}
    </section>}
    {error && <p role="alert" className="notice">{text[error]}</p>}
    <h2>{text.transcript}</h2>
    {clips.length === 0 && <p>{text.empty}</p>}
    {clips.map(clip => <ClipEditor key={clip.id} clip={clip} storyId={storyId} text={text} onUpdate={update}/>)}
    {story && <StoryFlow storyId={storyId} lang={lang} clips={clips} disabled={active || queued > 0}/>}
  </main>;
}
