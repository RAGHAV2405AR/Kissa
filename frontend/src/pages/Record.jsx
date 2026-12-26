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
    recordAnswer: 'Record answer', stopAnswer: 'Stop answer', answerBelow: 'Record your answer directly in the follow-up question below.', storyReady: 'Your story recording is saved.',
    live: 'Live transcript', liveWaiting: 'Speak naturally. Your words will appear here every few seconds.',
    recording: 'Recording…', saving: 'Saving audio…', ready: 'Ready to record',
    saved: 'Audio saved', empty: 'Your transcript will appear here as you speak.',
    edit: 'Save transcript', savedTranscript: 'Transcript saved successfully.', retry: 'Retry transcription', retryUploads: 'Retry pending uploads',
    transcript: 'Your transcript', clip: 'Recording', back: 'My memories', loading: 'Loading…',
    error: 'Something went wrong. Please retry.', mic: 'Microphone unavailable. Allow microphone access and try again.',
    pending: 'Audio saved on this device. Retry to upload it.', unavailable: 'Audio saved. Transcription is unavailable; retry when connected.',
    startHint: 'Speak naturally in English, Hindi or Hinglish. You can stop whenever you like.',
    stopHint: 'Finish recording before leaving this page.', saveFailed: 'Audio could not be stored on this device. Please stop and check available storage.',
  },
  hi: {
    title: 'अपनी कहानी सुनाएँ', record: 'रिकॉर्डिंग शुरू करें', stop: 'रिकॉर्डिंग रोकें',
    recordAnswer: 'जवाब रिकॉर्ड करें', stopAnswer: 'जवाब रिकॉर्डिंग रोकें', answerBelow: 'नीचे सवाल के साथ सीधे अपना जवाब रिकॉर्ड करें।', storyReady: 'आपकी कहानी की रिकॉर्डिंग सहेज ली गई है।',
    live: 'लाइव लिखित बातचीत', liveWaiting: 'स्वाभाविक ढंग से बोलें। आपके शब्द यहाँ दिखते रहेंगे।',
    recording: 'रिकॉर्डिंग हो रही है…', saving: 'ऑडियो सहेजा जा रहा है…', ready: 'रिकॉर्ड करने के लिए तैयार',
    saved: 'ऑडियो सहेजा गया', empty: 'बोलते समय आपकी बातचीत यहाँ दिखाई देगी।',
    edit: 'लिखित बातचीत सहेजें', savedTranscript: 'लिखित बातचीत सहेज ली गई।', retry: 'फिर लिखित रूप में बदलें', retryUploads: 'बाकी ऑडियो फिर भेजें',
    transcript: 'आपकी लिखित बातचीत', clip: 'रिकॉर्डिंग', back: 'मेरी यादें', loading: 'लोड हो रहा है…',
    error: 'कुछ गलत हुआ। फिर प्रयास करें।', mic: 'माइक्रोफ़ोन उपलब्ध नहीं है। अनुमति देकर फिर प्रयास करें।',
    pending: 'ऑडियो इस डिवाइस पर सहेजा गया है। फिर भेजने की कोशिश करें।', unavailable: 'ऑडियो सहेजा गया है। लिखित रूप उपलब्ध नहीं है। फिर कोशिश करें।',
    startHint: 'अंग्रेज़ी, हिंदी या हिंग्लिश में स्वाभाविक ढंग से बोलें। जब चाहें रुक सकते हैं।',
    stopHint: 'इस पेज से जाने से पहले रिकॉर्डिंग रोकें।', saveFailed: 'डिवाइस में ऑडियो सहेज नहीं सके। रिकॉर्डिंग रोककर स्टोरेज जाँचें।',
  },
};

function RecordingEditor({ clip, number, storyId, text, onUpdate, onRefresh, disabled }) {
  const sourceText = clip.transcript_edited ?? clip.transcript_raw ?? clip.partial_transcript ?? '';
  const [value, setValue] = useState(sourceText);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) setValue(sourceText);
  }, [sourceText, dirty]);

  async function action(transcription) {
    setBusy(true); setError(''); setSaved(false);
    try {
      const path = '/stories/' + storyId;
      if (transcription) {
        for (const id of clip.pending_clips) {
          await request(path + '/clips/' + id + '/transcribe', { method: 'POST' });
        }
        await onRefresh();
      } else {
        const result = await request(path + '/recordings/' + clip.id, {
          method: 'PATCH', body: JSON.stringify({ transcript: value }),
        });
        onUpdate(result);
        setDirty(false);
        setSaved(true);
      }
    } catch (failure) { setError(failure.message || text.error); }
    finally { setBusy(false); }
  }
  return <article className="panel clip-editor">
    <h3>{text.clip} {number}</h3>
    <audio controls preload="none" src={'/api/stories/' + storyId + '/recordings/' + clip.id + '/audio?parts=' + clip.clip_ids.length}/>
    {clip.pending_clips.length > 0 && <p className="clip-note">{text.unavailable}</p>}
    <textarea aria-label={text.clip + ' ' + number + ' transcript'} value={value} disabled={busy || disabled}
      onChange={event => { setValue(event.target.value); setDirty(true); setSaved(false); }} rows={4}/>
    <div className="clip-actions">
      <button className="primary" disabled={busy || disabled} onClick={() => action(false)}>{text.edit}</button>
      {clip.pending_clips.length > 0 && <button className="secondary-action" disabled={busy || disabled} onClick={() => action(true)}>{text.retry}</button>}
    </div>
    {saved && <p role="status" className="notice">{text.savedTranscript}</p>}
    {error && <p role="alert">{error}</p>}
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
  const [questions, setQuestions] = useState([]);
  const [recordingTarget, setRecordingTarget] = useState(null);
  const [activeRecordingId, setActiveRecordingId] = useState(null);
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

  async function refreshRecordings() {
    const data = await request('/stories/' + storyId);
    if (mounted.current) setClips(data.recordings);
  }

  async function deliver(clip) {
    const path = '/stories/' + storyId + '/clips/' + clip.id;
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await request(path + '?position=' + clip.position + (clip.recordingId ? '&recording_id=' + clip.recordingId : ''), {
            method: 'PUT', headers: { 'Content-Type': 'audio/wav' }, body: clip.audio,
          });
          break;
        } catch (error) { if (attempt === 1) throw error; }
      }
      await removePending(clip.id);
      failedStorage.current.delete(clip.id);
      setQueued(count => Math.max(0, count - 1));
      await refreshRecordings();
      try { await request(path + '/transcribe', { method: 'POST' }); await refreshRecordings(); }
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
        setStory(data); setClips(data.recordings);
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

  async function begin(target = 'story') {
    setState('starting'); setError(''); setSeconds(0);
    setRecordingTarget(target);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone unavailable');
      const recordingId = crypto.randomUUID();
      setActiveRecordingId(recordingId);
      capture.current = await startCapture(audio => {
        const clip = { id: crypto.randomUUID(), storyId, recordingId, position: position.current++, audio };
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
    } catch { setError('mic'); setState('ready'); setRecordingTarget(null); setActiveRecordingId(null); }
  }

  async function stop() {
    setState('saving');
    try {
      await capture.current?.stop();
    } catch {
      if (mounted.current) setError('mic');
    } finally {
      capture.current = null;
      await Promise.allSettled(pendingWrites.current);
      await uploads.current;
      if (mounted.current) { setState('ready'); setRecordingTarget(null); setActiveRecordingId(null); }
    }
  }

  const active = ['starting', 'recording', 'saving'].includes(state);
  const template = templates.find(item => item.id === story?.template_id);
  const questionFor = clip => [...questions].reverse().find(question => clip.position >= question.start_position)?.id;
  const liveClip = clips.find(clip => clip.id === activeRecordingId);
  const liveText = liveClip?.transcript_edited ?? liveClip?.transcript_raw ?? liveClip?.partial_transcript ?? '';

  function recordingControls(target) {
    const here = active && recordingTarget === target;
    const main = target === 'story';
    if (main && questions.length > 0 && !here) {
      return <p className="clip-note">{questions.some(question => question.status === 'pending') ? text.answerBelow : text.storyReady}</p>;
    }
    return <div className={'recording-controls ' + (main ? '' : 'inline-recorder')}>
      <div role="status" className={'recording-state ' + (here && state === 'recording' ? 'live' : '')}>
        <span className="record-dot"/> {here ? state === 'recording' ? text.recording : state === 'saving' ? text.saving : text.loading : text.ready}
      </div>
      <div className="recording-clock">{here ? Math.floor(seconds / 60) : 0}:{here ? String(seconds % 60).padStart(2, '0') : '00'}</div>
      <button className="primary" onClick={here && state === 'recording' ? stop : () => begin(target)}
        disabled={active && (!here || state !== 'recording')}>
        {here && state === 'recording' ? (main ? text.stop : text.stopAnswer) : here && state === 'saving' ? text.saving : main ? text.record : text.recordAnswer}
      </button>
      {here && <div className="live-transcript">
        <strong>{text.live}</strong>
        <p aria-live="polite">{liveText || text.liveWaiting}</p>
        {queued > 0 && <small>{queued} {text.saving}</small>}
      </div>}
    </div>;
  }

  function renderRecordings(target) {
    return clips.filter(clip => (!active || clip.id !== activeRecordingId) &&
      (target === 'story' ? !questionFor(clip) : questionFor(clip) === target)).map((clip, index) =>
      <RecordingEditor key={clip.id} clip={clip} number={index + 1} storyId={storyId} text={text}
        onUpdate={update} onRefresh={refreshRecordings} disabled={active || queued > 0}/>);
  }
  return <main className="inner recording-page">
    {!active && <Link className="back" to="/memories">← {text.back}</Link>}
    <h1>{text.title}</h1>
    <p className="question">{template ? template.question[lang] : text.startHint}</p>
    {state === 'loading' ? <p>{text.loading}</p> : state !== 'error' && <section className="panel recording-controls">
      {recordingControls('story')}
      {active && recordingTarget === 'story' && <p>{text.stopHint}</p>}
      {queued > 0 && <p>{queued} {text.saving}</p>}
      {!active && queued > 0 && <button className="secondary-action" onClick={retryPending}>{text.retryUploads}</button>}
    </section>}
    {error && <p role="alert" className="notice">{text[error]}</p>}
    <h2>{text.transcript}</h2>
    {clips.length === 0 && <p>{text.empty}</p>}
    {renderRecordings('story')}
    {story && <StoryFlow storyId={storyId} lang={lang} clips={clips} disabled={active || queued > 0}
      questions={questions} setQuestions={setQuestions} renderAnswerControls={recordingControls}
      renderAnswerRecordings={renderRecordings}/>}
  </main>;
}
