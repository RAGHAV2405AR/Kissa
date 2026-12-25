import { useEffect, useState } from 'react';
import { request } from '../api';

const copy = {
  en: {
    followups: 'Tell me a little more', ask: 'Ask a follow-up', answer: 'Finish answer', skip: 'Skip question',
    listen: 'Generate spoken question', replay: 'Listen to the question', generate: 'Create storyboard',
    title: 'Your storyboard', caption: 'Exact transcript excerpt', source: 'Source recording', scene: 'Illustration notes',
    approve: 'Approve storyboard', approved: 'Storyboard approved. Your comic is ready for the illustration step.',
    next: 'Next conversation', date: 'Optional date', question: 'Question', wait: 'Working…',
    review: 'Review the single illustration for your story. Its caption must be an exact excerpt from your saved transcript.',
    prompt: 'Record your answer using the recording controls above, or skip the question.',
    unavailable: 'Could not complete this action. Check your transcript and try again.',
    ready: 'Record a memory and save the transcript to begin.',
    fallback: 'A verified draft is ready. Some illustration notes use your transcript because AI scene generation was unavailable. You can edit them before approval.',
    pending: 'Answer or skip your current question before creating the storyboard.',
    edit: 'Edit storyboard', panel: 'Your story illustration', titleLabel: 'Book title', answered: 'Answered', skipped: 'Skipped',
  },
  hi: {
    followups: 'कुछ और बताइए', ask: 'अगला सवाल पूछें', answer: 'जवाब पूरा करें', skip: 'सवाल छोड़ें',
    listen: 'सवाल की आवाज़ बनाएँ', replay: 'सवाल सुनें', generate: 'स्टोरीबोर्ड बनाएँ',
    title: 'आपका स्टोरीबोर्ड', caption: 'लिखित बातचीत का सटीक हिस्सा', source: 'मूल रिकॉर्डिंग', scene: 'चित्र का विवरण',
    approve: 'स्टोरीबोर्ड मंज़ूर करें', approved: 'स्टोरीबोर्ड मंज़ूर है। आपकी कॉमिक चित्र बनाने के लिए तैयार है।',
    next: 'अगली बातचीत', date: 'वैकल्पिक तारीख़', question: 'सवाल', wait: 'कृपया रुकें…',
    review: 'अपनी कहानी का एक चित्र जाँचें। कैप्शन सहेजी गई बातचीत का सटीक हिस्सा होना चाहिए।',
    prompt: 'ऊपर रिकॉर्डिंग बटन से जवाब दें, या सवाल छोड़ें।',
    unavailable: 'यह काम पूरा नहीं हो सका। बातचीत जाँचकर फिर प्रयास करें।',
    ready: 'शुरू करने के लिए याद रिकॉर्ड करें और सभी हिस्सों की बातचीत सहेजें।',
    fallback: 'सटीक कैप्शन वाला ड्राफ़्ट तैयार है। एआई चित्र विवरण उपलब्ध न होने पर कुछ विवरण आपकी बातचीत से बनाए गए हैं। मंज़ूरी से पहले उन्हें बदल सकते हैं।',
    pending: 'स्टोरीबोर्ड बनाने से पहले मौजूदा सवाल का जवाब दें या उसे छोड़ें।',
    edit: 'स्टोरीबोर्ड बदलें', panel: 'आपकी कहानी का चित्र', titleLabel: 'किताब का नाम', answered: 'जवाब दिया', skipped: 'छोड़ दिया',
  },
};

export default function StoryFlow({ storyId, lang, clips, disabled }) {
  const text = copy[lang];
  const [questions, setQuestions] = useState([]);
  const [board, setBoard] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const path = '/stories/' + storyId;
  const ready = clips.some(clip => (clip.transcript_edited ?? clip.transcript_raw ?? '').trim()) &&
    clips.every(clip => clip.transcript_raw !== null || clip.transcript_edited !== null);
  const signature = JSON.stringify(clips.map(clip => [clip.id, clip.transcript_raw, clip.transcript_edited]));
  const pending = questions.find(question => question.status === 'pending');

  useEffect(() => {
    let current = true;
    setLoading(true);
    Promise.all([request(path + '/followups'), request(path + '/storyboard')])
      .then(([savedQuestions, savedBoard]) => {
        if (current) {
          setQuestions(savedQuestions); setBoard(savedBoard);
          setEditing(Boolean(savedBoard && !savedBoard.approved));
        }
      })
      .catch(() => { if (current) setError(text.unavailable); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [path, signature]);

  async function run(action) {
    setBusy(true); setError('');
    try { await action(); }
    catch (failure) { setError(failure.message || text.unavailable); }
    finally { setBusy(false); }
  }

  async function voice(question) {
    await request(path + '/followups/' + question.id + '/voice', { method: 'POST' });
    setQuestions(current => current.map(item => item.id === question.id ? { ...item, has_audio: true } : item));
  }

  function ask() {
    return run(async () => {
      const question = await request(path + '/followup', { method: 'POST' });
      setQuestions(current => [...current.filter(item => item.id !== question.id), question]);
      if (!question.has_audio) await voice(question);
    });
  }

  function resolve(action) {
    return run(async () => {
      setQuestions(await request(path + '/followups/' + pending.id, {
        method: 'PATCH', body: JSON.stringify({ action }),
      }));
    });
  }

  function updatePanel(index, field, value) {
    setBoard(current => ({ ...current, panels: current.panels.map((panel, i) =>
      i !== index ? panel : {
        ...panel, [field]: value,
        ...(['clip_id', 'caption'].includes(field) ? { source_start: null, source_end: null } : {}),
      }) }));
  }

  function approve() {
    return run(async () => {
      const payload = {
        revision: board.revision, title: board.title, next_question: board.next_question,
        next_date: board.next_date || null,
        panels: board.panels.map(({ clip_id, caption, scene, source_start, source_end }) =>
          ({ clip_id, caption, scene, source_start, source_end })),
      };
      setBoard(await request(path + '/approve', { method: 'POST', body: JSON.stringify(payload) }));
      setEditing(false);
    });
  }

  const locked = busy || disabled || loading;
  const canAnswer = pending && clips.some(clip => clip.position >= pending.start_position &&
    (clip.transcript_edited ?? clip.transcript_raw ?? '').trim());

  return <section className="story-flow">
    <h2>{text.followups}</h2>
    <div className="panel followup-panel">
      {!ready && <p>{text.ready}</p>}
      {questions.map(item => <article className="followup-question" key={item.id}>
        <strong>{text.question} {item.position + 1}</strong>
        <p>{item.question}</p>
        {item.status !== 'pending' && <span className="question-status"> · {item.status === 'answered' ? text.answered : text.skipped}</span>}
        {item.has_audio && !disabled
          ? <audio controls preload="none" aria-label={text.replay} src={'/api' + path + '/followups/' + item.id + '/voice'}/>
          : !item.has_audio && <button className="secondary-action" disabled={locked} onClick={() => run(() => voice(item))}>{text.listen}</button>}
        {item.status === 'pending' && <>
          <p>{text.prompt}</p>
          <div className="clip-actions">
            <button className="primary" disabled={locked || !ready || !canAnswer} onClick={() => resolve('answer')}>{text.answer}</button>
            <button className="secondary-action" disabled={locked} onClick={() => resolve('skip')}>{text.skip}</button>
          </div>
        </>}
      </article>)}
      {!pending && questions.length < 3 && !board?.approved && <button className="primary" disabled={locked || !ready} onClick={ask}>{busy ? text.wait : text.ask}</button>}
    </div>
    <h2>{text.title}</h2>
    {pending && <p className="clip-note">{text.pending}</p>}
    {!board ? <button className="primary" disabled={locked || !ready || !!pending} onClick={() => run(async () => {
      setBoard(await request(path + '/storyboard', { method: 'POST' }));
      setEditing(true);
    })}>{busy ? text.wait : text.generate}</button> : <>
      <p>{text.review}</p>
      {['fallback', 'partial'].includes(board.generation_mode) && <p role="status" className="clip-note">{text.fallback}</p>}
      <div className="panel storyboard-title">
        <label>{text.titleLabel}<input disabled={!editing || locked} value={board.title} onChange={event => setBoard({ ...board, title: event.target.value })}/></label>
      </div>
      <div className="storyboard-grid">
        {board.panels.map((panel, index) => <article className="panel storyboard-panel" key={index}>
          <h3>{text.panel}</h3>
          <label>{text.source}<select disabled={!editing || locked} value={panel.clip_id} onChange={event => updatePanel(index, 'clip_id', event.target.value)}>
            {clips.map((clip, index) => <option key={clip.id} value={clip.id}>{text.source} {index + 1}</option>)}
          </select></label>
          {editing && <p className="clip-note">{(() => {
            const source = clips.find(clip => clip.id === panel.clip_id);
            return source?.transcript_edited ?? source?.transcript_raw ?? '';
          })()}</p>}
          <label>{text.caption}<textarea rows={3} disabled={!editing || locked} value={panel.caption} onChange={event => updatePanel(index, 'caption', event.target.value)}/></label>
          <label>{text.scene}<textarea rows={4} disabled={!editing || locked} value={panel.scene} onChange={event => updatePanel(index, 'scene', event.target.value)}/></label>
        </article>)}
      </div>
      <div className="panel storyboard-title">
        <h3>{text.next}</h3>
        <label>{text.question}<textarea rows={2} disabled={!editing || locked} value={board.next_question} onChange={event => setBoard({ ...board, next_question: event.target.value })}/></label>
        <label>{text.date}<input type="date" disabled={!editing || locked} value={board.next_date || ''} onChange={event => setBoard({ ...board, next_date: event.target.value })}/></label>
      </div>
      {editing ? <button className="primary" disabled={locked || !ready} onClick={approve}>{busy ? text.wait : text.approve}</button>
        : <><p className="notice" role="status">{board.approved ? text.approved : text.review}</p><button className="secondary-action" disabled={locked} onClick={() => setEditing(true)}>{text.edit}</button></>}
    </>}
    {error && <p className="notice" role="alert">{error}</p>}
  </section>;
}
