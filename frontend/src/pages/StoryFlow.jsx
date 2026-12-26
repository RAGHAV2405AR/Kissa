import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { request } from '../api';
import CharacterDetails from './CharacterDetails';

const copy = {
  en: {
    followups: 'Tell me a little more', ask: 'Ask a follow-up', answer: 'Finish answer', skip: 'Skip question',
    listen: 'Generate spoken question', replay: 'Listen to the question', generate: 'Create storyboard',
    title: 'Your storyboard', caption: 'Exact transcript excerpt', source: 'Source recording', scene: 'Illustration notes',
    approve: 'Bring your memory into your hands', approved: 'Your story is ready for comic creation.',
    question: 'Question', wait: 'Working…',
    review: 'Review each scene of your comic. Its caption must be an exact excerpt from your saved transcript.',
    prompt: 'Record your answer here, or skip the question.',
    unavailable: 'Could not complete this action. Check your transcript and try again.',
    ready: 'Record a memory and save the transcript to begin.',
    fallback: 'A verified draft is ready. Some illustration notes use your transcript because AI scene generation was unavailable. You can edit them before approval.',
    questionFallback: 'AI question generation was unavailable. Here is a question based on your recording.',
    pending: 'Answer or skip your current question before creating the storyboard.',
    edit: 'Edit storyboard', panel: 'Your story illustration', titleLabel: 'Book title', answered: 'Answered', skipped: 'Skipped',
  },
  hi: {
    followups: 'कुछ और बताइए', ask: 'अगला सवाल पूछें', answer: 'जवाब पूरा करें', skip: 'सवाल छोड़ें',
    listen: 'सवाल की आवाज़ बनाएँ', replay: 'सवाल सुनें', generate: 'स्टोरीबोर्ड बनाएँ',
    title: 'आपका स्टोरीबोर्ड', caption: 'लिखित बातचीत का सटीक हिस्सा', source: 'मूल रिकॉर्डिंग', scene: 'चित्र का विवरण',
    approve: 'अपनी याद को हाथों में लाएँ', approved: 'आपकी कहानी कॉमिक बनाने के लिए तैयार है।',
    question: 'सवाल', wait: 'कृपया रुकें…',
    review: 'अपनी कहानी का एक चित्र जाँचें। कैप्शन सहेजी गई बातचीत का सटीक हिस्सा होना चाहिए।',
    prompt: 'यहाँ अपना जवाब रिकॉर्ड करें, या सवाल छोड़ें।',
    unavailable: 'यह काम पूरा नहीं हो सका। बातचीत जाँचकर फिर प्रयास करें।',
    ready: 'शुरू करने के लिए याद रिकॉर्ड करें और सभी हिस्सों की बातचीत सहेजें।',
    fallback: 'सटीक कैप्शन वाला ड्राफ़्ट तैयार है। एआई चित्र विवरण उपलब्ध न होने पर कुछ विवरण आपकी बातचीत से बनाए गए हैं। मंज़ूरी से पहले उन्हें बदल सकते हैं।',
    questionFallback: 'एआई सवाल उपलब्ध नहीं था। यह सवाल आपकी रिकॉर्डिंग पर आधारित है।',
    pending: 'स्टोरीबोर्ड बनाने से पहले मौजूदा सवाल का जवाब दें या उसे छोड़ें।',
    edit: 'स्टोरीबोर्ड बदलें', panel: 'आपकी कहानी का चित्र', titleLabel: 'किताब का नाम', answered: 'जवाब दिया', skipped: 'छोड़ दिया',
  },
};

export default function StoryFlow({ storyId, lang, clips, disabled, questions, setQuestions,
                                    renderAnswerControls, renderAnswerRecordings }) {
  const text = copy[lang];
  const navigate = useNavigate();
  const [board, setBoard] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [details,setDetails]=useState({characters:[],place:'',period:''});
  const [photos,setPhotos]=useState({});
  const [editingDetails,setEditingDetails]=useState(false);
  const automaticallyAsked=useRef(null);
  const [voiceError,setVoiceError]=useState('');
  const path = '/stories/' + storyId;
  const ready = clips.some(clip => (clip.transcript_edited ?? clip.transcript_raw ?? '').trim()) &&
    clips.every(clip => clip.transcript_raw !== null || clip.transcript_edited !== null);
  const signature = JSON.stringify(clips.map(clip => [clip.id, clip.transcript_raw, clip.transcript_edited]));
  const pending = questions.find(question => question.status === 'pending');

  useEffect(() => {
    let current = true;
    setLoading(true);
    Promise.all([request(path + '/followups'), request(path + '/storyboard'), request(path + '/details')])
      .then(([savedQuestions, savedBoard, profile]) => {
        if (current) {
          setQuestions(savedQuestions); setBoard(savedBoard); setDetails(profile.details); setPhotos(profile.photos);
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
    setVoiceError('');
    try{await request(path + '/followups/' + question.id + '/voice', { method: 'POST' });}
    catch{setVoiceError(lang==='hi'?'आवाज़ उपलब्ध नहीं है। सवाल नीचे पढ़ें।':'Question audio is unavailable. You can read the question and answer or skip it.');return;}
    setQuestions(current => current.map(item => item.id === question.id ? { ...item, has_audio: true } : item));
  }

  function ask() {
    return run(async () => {
      const question = await request(path + '/followup', { method: 'POST' });
      setQuestions(current => [...current.filter(item => item.id !== question.id), question]);
      if (!question.has_audio) await voice(question);
    });
  }

  useEffect(()=>{
    if(loading||disabled||busy||!ready||questions.length||board?.approved||automaticallyAsked.current===storyId)return;
    automaticallyAsked.current=storyId;
    ask();
  },[loading,disabled,busy,ready,questions.length,storyId,board?.approved]);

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
        revision: board.revision, title: board.title,
        panels: board.panels.map(({ clip_id, caption, scene, source_start, source_end }) =>
          ({ clip_id, caption, scene, source_start, source_end })),
      };
      setBoard(await request(path + '/approve', { method: 'POST', body: JSON.stringify(payload) }));
      setEditing(false);
      navigate('/comic/' + storyId);
    });
  }

  const locked = busy || disabled || loading;
  const canAnswer = pending && clips.some(clip => clip.position >= pending.start_position &&
    (clip.transcript_edited ?? clip.transcript_raw ?? '').trim());

  return <section className="story-flow">
    <h2>{text.followups}</h2>
    <div className="panel followup-panel">
      {!ready && <p>{text.ready}</p>}
      {voiceError&&<p role="status" className="notice">{voiceError}</p>}
      {error&&!board&&<p role="alert" className="notice">{error}</p>}
      {questions.map(item => <article className="followup-question" key={item.id}>
        <strong>{text.question} {item.position + 1}</strong>
        <p>{item.question}</p>
        {item.generation_mode === 'fallback' && <p className="clip-note">{text.questionFallback}</p>}
        {item.status !== 'pending' && <span className="question-status"> · {item.status === 'answered' ? text.answered : text.skipped}</span>}
        {item.has_audio && !disabled
          ? <audio controls preload="none" aria-label={text.replay} src={'/api' + path + '/followups/' + item.id + '/voice'}/>
          : !item.has_audio && <button className="secondary-action" disabled={locked} onClick={() => run(() => voice(item))}>{text.listen}</button>}
        {item.status === 'pending' && <>
          <p>{text.prompt}</p>
          {renderAnswerControls(item.id)}
          {renderAnswerRecordings(item.id)}
          <div className="clip-actions">
            <button className="primary" disabled={locked || !ready || !canAnswer} onClick={() => resolve('answer')}>{text.answer}</button>
            <button className="secondary-action" disabled={locked} onClick={() => resolve('skip')}>{text.skip}</button>
          </div>
        </>}
        {item.status !== 'pending' && renderAnswerRecordings(item.id)}
      </article>)}
      {!pending && questions.length < 3 && !board?.approved && <button className="primary" disabled={locked || !ready} onClick={ask}>{busy ? text.wait : text.ask}</button>}
    </div>
    <h2>{text.title}</h2>
    {(!board||editingDetails) && <CharacterDetails path={path} value={details} photos={photos} disabled={locked} onSave={setDetails} onPhotos={value=>{setPhotos(value);setBoard(null);setEditingDetails(false);}} onError={setError}/>}
    {board && !board.approved && <button className="secondary-action" disabled={locked} onClick={()=>setEditingDetails(!editingDetails)}>{editingDetails?'Hide character details':'Edit character details'}</button>}
    {board && editingDetails && <button className="primary" disabled={locked} onClick={()=>run(async()=>{
      await request(path+'/details',{method:'PUT',body:JSON.stringify(details)});
      setBoard(await request(path+'/storyboard',{method:'GET'}));
      setEditingDetails(false);
    })}>Save character details</button>}
    {pending && <p className="clip-note">{text.pending}</p>}
    {!board ? <button className="primary" disabled={locked || !ready || !!pending} onClick={() => run(async () => {
      await request(path + '/details', {method:'PUT',body:JSON.stringify(details)});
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
          <h3>{text.panel} {index+1}</h3>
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
      {editing ? <button className="primary" disabled={locked || !ready || !!pending || editingDetails} onClick={approve}>{busy ? text.wait : text.approve}</button>
        : <><p className="notice" role="status">{board.approved ? text.approved : text.review}</p>
          <div className="clip-actions">
            {board.approved && <button className="primary" disabled={locked || !ready} onClick={() => navigate('/comic/' + storyId)}>{text.approve}</button>}
            <button className="secondary-action" disabled={locked} onClick={() => setEditing(true)}>{text.edit}</button>
          </div></>}
    </>}
    {error && <p className="notice" role="alert">{error}</p>}
  </section>;
}
