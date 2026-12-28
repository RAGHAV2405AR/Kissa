import Turnstile from './pages/Turnstile';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom';
import { templates } from './templates';
import { request, messageFor } from './api';
import { pendingFor, removePending } from './lib/audio/pending';
import Record from './pages/Record.jsx';
import ComicStudio from './pages/ComicStudio.jsx';
import Listen from './pages/Listen.jsx';
import Labs from './pages/Labs.jsx';

const content = {
  en: { how:'How it works', memories:'My memories', headline:'Good times. Great stories.', subtitle:'Turn conversations with friends and loved ones into comics you can hear.', start:'Start a memory', stories:'What’s your story?', pick:'Pick a prompt to bring a memory back.', consent:'Before we begin', consentText:'Ask the storyteller if they agree to have this memory recorded and used to create a comic.', agree:'The storyteller agrees to recording and creating a comic.', continue:'Save and continue', empty:'Your stories will live here.', emptyText:'Start with a moment you share with a friend or a family member.', steps:['Tell a memory in your own voice.', 'Answer a few questions and approve your story.', 'Read your illustrated keepsake and hear the original voice.'], saved:'Your memory draft is ready.', next:'Recording arrives in Part 2.', retry:'Try again', error:'Could not connect. Please try again.', free:'Tell us about a moment you still remember.', draft:'Draft', loading:'Loading memories…' },
  hi: { how:'कैसे काम करता है', memories:'मेरी यादें', headline:'अच्छे पल। शानदार कहानियाँ।', subtitle:'दोस्तों और अपनों के साथ बातचीत को ऐसी कॉमिक्स में बदलें जिन्हें आप सुन सकें।', start:'याद शुरू करें', stories:'आपकी कहानी क्या है?', pick:'अपनी याद ताज़ा करने के लिए एक सवाल चुनें।', consent:'शुरू करने से पहले', consentText:'कहानी सुनाने वाले से पूछें कि क्या वे रिकॉर्डिंग और कॉमिक बनाने से सहमत हैं।', agree:'कहानी सुनाने वाला रिकॉर्डिंग और कॉमिक बनाने के लिए सहमत है।', continue:'सहेजें और आगे बढ़ें', empty:'आपकी कहानियाँ यहाँ मिलेंगी।', emptyText:'किसी दोस्त या परिवार के सदस्य के साथ बिताए पल से शुरू करें।', steps:['अपनी आवाज़ में एक याद सुनाएँ।','कुछ सवालों के जवाब दें और कहानी मंज़ूर करें।','अपनी कॉमिक पढ़ें और असली आवाज़ सुनें।'], saved:'आपकी याद का ड्राफ़्ट तैयार है।', next:'रिकॉर्डिंग भाग 2 में आएगी।', retry:'फिर कोशिश करें', error:'कनेक्ट नहीं हो पाया। फिर कोशिश करें।', free:'कोई ऐसा पल बताइए जो आज भी याद है।', draft:'ड्राफ़्ट', loading:'यादें लोड हो रही हैं…' }
};

function Home({ text, lang }) {
  const english = lang === 'en';
  useEffect(() => {
    const section = document.getElementById(window.location.hash.slice(1));
    section?.scrollIntoView();
  }, []);
  return <main className="home">
    <section className="hero">
      <div className="hero-copy">
        <p className="hero-intro">{english ? 'Every good story deserves to be remembered.' : 'हर अच्छी कहानी याद रखे जाने के लायक है।'}</p>
        <h1>{english ? <>Good times.<br/>Great stories.</> : text.headline}</h1>
        <p>{text.subtitle}</p>
      </div>
      <img className="hero-illustration" src="/kissa-hero.webp" alt="Friends and family sharing stories, connected by an illustrated comic book"/>
      <a className="scroll-link" href="#how-it-works">{english ? 'Discover how it works' : 'जानें कैसे काम करता है'} <span aria-hidden="true">↓</span></a>
    </section>
    <section className="how-section" id="how-it-works">
      <h2>{text.how}</h2>
      <div className="how-grid">
        {text.steps.map((step, index) => <article className="how-card" key={step}>
          <span className="step-number">0{index + 1}</span>
          <h3>{(english ? ['Tell it.', 'Make it yours.', 'Keep it forever.'] : ['सुनाएँ।', 'अपना बनाएँ।', 'सहेजकर रखें।'])[index]}</h3>
          <p>{step}</p>
        </article>)}
      </div>
    </section>
    <section className="create-section" id="create-memory">
      <div className="create-copy">
        <h2>{english ? 'Bring your memories to pages.' : 'अपनी यादों को पन्नों पर लाएँ।'}</h2>
        <p>{english ? 'From spontaneous road trips to stories over chai, turn the moments you share into something you can hold.' : 'सफ़र से लेकर चाय पर हुई बातचीत तक, अपने साथ बिताए पलों को एक यादगार किताब में बदलें।'}</p>
        <Link className="primary" to="/start">{text.start}<span aria-hidden="true">↗</span></Link>
      </div>
    <section className="prompts" aria-labelledby="prompts-heading">
      <h3 id="prompts-heading">{text.stories}</h3>
      <p>{text.pick}</p>
      <div className="template-grid">
        {templates.map(template => <Link className="template" key={template.id} to={'/start?template=' + template.id}>
          <div aria-hidden="true" className={'template-art ' + template.id}/>
          <div className="template-copy"><strong>{template[lang]}</strong><span aria-hidden="true">→</span></div>
        </Link>)}
      </div>
    </section>
    </section>
    <footer className="about-section" id="about-us">
      <h2>{english ? 'About us' : 'हमारे बारे में'}</h2>
      <p>{english ? 'Kissa brings friends and family together through real stories, original voices and illustrated keepsakes.' : 'किस्सा दोस्तों और परिवार को असली कहानियों, आवाज़ों और चित्रों के ज़रिए जोड़ता है।'}</p>
      <div className="creator">
        <h3>{english ? 'Meet Raghav Bhardwaj' : 'राघव भारद्वाज से मिलें'}</h3>
        <p>{english ? 'I’m a student and the creator of Kissa, built for the Call Family More track of the Sarvam AI Year-End Hackathon.' : 'मैं एक छात्र और किस्सा का निर्माता हूँ। मैंने इसे सर्वम एआई ईयर-एंड हैकाथॉन के Call Family More ट्रैक के लिए बनाया है।'}</p>
        <div className="creator-links">
          <a href="https://github.com/RAGHAV2405AR" target="_blank" rel="noopener noreferrer" aria-label="Raghav's GitHub profile" title="GitHub">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.87c-2.78.6-3.37-1.18-3.37-1.18-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.99 1.03-2.69-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.03A9.58 9.58 0 0 1 12 6.82c.85 0 1.7.11 2.5.33 1.91-1.3 2.75-1.03 2.75-1.03.55 1.38.2 2.4.1 2.65.64.7 1.03 1.6 1.03 2.69 0 3.84-2.34 4.69-4.57 4.94.36.31.68.92.68 1.85v2.76c0 .27.18.58.69.48A10 10 0 0 0 12 2Z"/></svg>
          </a>
          <a href="https://www.linkedin.com/in/raghav-bhardwaj-a89013318" target="_blank" rel="noopener noreferrer" aria-label="Raghav's LinkedIn profile" title="LinkedIn">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M20.5 2h-17A1.5 1.5 0 0 0 2 3.5v17A1.5 1.5 0 0 0 3.5 22h17a1.5 1.5 0 0 0 1.5-1.5v-17A1.5 1.5 0 0 0 20.5 2ZM8 19H5V10h3v9ZM6.5 8.7a1.75 1.75 0 1 1 0-3.5 1.75 1.75 0 0 1 0 3.5ZM19 19h-3v-4.7c0-1.1-.02-2.5-1.55-2.5-1.55 0-1.79 1.2-1.79 2.42V19h-3v-9h2.88v1.23h.04a3.15 3.15 0 0 1 2.83-1.55c3.03 0 3.59 2 3.59 4.6V19Z"/></svg>
          </a>
          <a href="https://x.com/RAGHAVB24" target="_blank" rel="noopener noreferrer" aria-label="Raghav's X profile" title="X">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-4.9-7.4L5.5 22H2.3l7.4-8.4L2 2h6.5l4.4 6.7L18.9 2Zm-1.1 18h1.7L7.4 4H5.6l12.2 16Z"/></svg>
          </a>
        </div>
      </div>
    </footer>
  </main>;
}

function Start({ text, lang }) {
  const [params] = useSearchParams();
  const template = templates.find(item => item.id === params.get('template'));
  const [agreed, setAgreed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [config,setConfig]=useState(null);
  const [challenge,setChallenge]=useState('');
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{let active=true;request('/config').then(value=>{if(active)setConfig(value);}).catch(()=>{if(active)setError(messageFor('Could not load security verification. Refresh and retry.',lang));});return()=>{active=false;};},[]);
  const navigate = useNavigate();
  async function submit(event) {
    event.preventDefault();
    setPending(true); setError('');
    try {
      const story = await request('/stories', { method:'POST', body:JSON.stringify({ template_id:template?.id ?? null, language:lang, consent:agreed, turnstile_token:challenge }) });
      navigate('/record/' + story.id);
    } catch(failure) { setError(messageFor(failure,lang)); setPending(false);setChallenge('');setAttempt(value=>value+1); }
  }
  return <main className="inner"><Link className="back" to="/">← Kissa</Link>
    <h1>{template ? template[lang] : text.start}</h1>
    <p className="question">{template ? template.question[lang] : text.free}</p>
    <form className="panel" onSubmit={submit}>
      <h2>{text.consent}</h2><p>{text.consentText}</p>
      <label className="checkbox"><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)}/>{text.agree}</label>
      {config?.turnstile_required&&config.turnstile_site_key&&<Turnstile siteKey={config.turnstile_site_key} attempt={attempt} onToken={setChallenge} onError={setError} lang={lang}/>}
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={!agreed || pending || !config || config.turnstile_required&&!challenge}>{pending ? '…' : text.continue}</button>
    </form>
  </main>;
}

function CollectionSecurity({english,onRecovered}) {
  const [code,setCode]=useState('');
  const [input,setInput]=useState('');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const t=(en,hi)=>english?en:hi;
  async function action(name) {
    if(name==='recover'&&!window.confirm(t('Restore this collection and replace the current device session? Save a recovery code for your current collection first if you need it.','यह संग्रह वापस पाएँ और वर्तमान डिवाइस सत्र बदलें? आवश्यकता हो तो वर्तमान संग्रह का रिकवरी कोड पहले सुरक्षित रखें।')))return;
    if(name==='revoke'&&!window.confirm(t('Disconnect all other devices?','अन्य सभी डिवाइस हटाएँ?')))return;
    if(name==='recovery'&&!window.confirm(t('Create a new recovery code? Any previous code will stop working.','नया रिकवरी कोड बनाएँ? पुराना कोड काम नहीं करेगा।')))return;
    setBusy(true);setStatus('');setCode('');
    try {
      const result=await request('/session/'+name,{method:'POST',...(name==='recover'?{body:JSON.stringify({code:input.trim().toLowerCase()})}:{})});
      if(result.recovery_code)setCode(result.recovery_code);
      setInput('');
      setStatus(name==='revoke'?t('Other sessions disconnected.','अन्य सत्र हटा दिए गए।'):t('Save your new recovery code somewhere private.','अपना नया रिकवरी कोड सुरक्षित रखें।'));
      if(name==='recover')onRecovered();
    }catch(error){setStatus(messageFor(error,english?'en':'hi'));}
    finally{setBusy(false);}
  }
  return <details className="memory-drafts"><summary>{t('Collection access and recovery','संग्रह की सुरक्षा और रिकवरी')}</summary>
    <div className="panel">
      <p>{t('A private recovery code lets you restore these memories on another device. Keep it somewhere safe.','निजी रिकवरी कोड से दूसरे डिवाइस पर अपनी यादें वापस पा सकते हैं। इसे सुरक्षित रखें।')}</p>
      <button className="secondary-action" disabled={busy} onClick={()=>action('recovery')}>{t('Create recovery code','रिकवरी कोड बनाएँ')}</button>
      {code&&<><label>{t('Recovery code','रिकवरी कोड')}<input readOnly value={code}/></label><button className="secondary-action" onClick={()=>navigator.clipboard.writeText(code)}>{t('Copy code','कोड कॉपी करें')}</button></>}
      <form onSubmit={event=>{event.preventDefault();action('recover');}}><label>{t('Restore an existing collection','पुराना संग्रह वापस पाएँ')}<input value={input} onChange={event=>setInput(event.target.value)} autoComplete="off" spellCheck={false}/></label><button className="secondary-action" disabled={busy||!input.trim()}>{t('Restore memories','यादें वापस पाएँ')}</button></form>
      <button className="secondary-action" disabled={busy} onClick={()=>action('revoke')}>{t('Disconnect other devices','अन्य डिवाइस हटाएँ')}</button>
      {status&&<p role="status">{status}</p>}
    </div>
  </details>;
}

function Memories({ text, lang }) {
  const [params] = useSearchParams();
  const [stories, setStories] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [deleting, setDeleting] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const searchRun=useRef(0);
  useEffect(() => {
    let active = true;
    request('/stories').then(data => { if (active) setStories(data); }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [attempt]);
  const comics = stories?.filter(story => story.comic_ready) ?? [];
  const comicsById=new Map(comics.map(story=>[story.id,story]));
  const visibleComics=matches===null?comics:matches.map(id=>comicsById.get(id)).filter(Boolean);
  const drafts = stories?.filter(story => !story.comic_ready) ?? [];
  const english = lang === 'en';

  function clearSearch() {
    searchRun.current++;
    setQuery('');
    setMatches(null);
    setSearching(false);
    setSearchError('');
  }

  async function searchMemories(event) {
    event.preventDefault();
    const term=query.trim();
    if(!term||searching)return;
    const run=++searchRun.current;
    setSearching(true);
    setSearchError('');
    setMatches(null);
    try{
      const data=await request('/stories/search',{method:'POST',body:JSON.stringify({query:term})});
      if(run===searchRun.current)setMatches(data);
    }catch{
      if(run===searchRun.current)setSearchError(english?'Memory search is unavailable. Your comics are still below.':'अभी यादों की खोज उपलब्ध नहीं है। आपकी कॉमिक्स नीचे हैं।');
    }finally{
      if(run===searchRun.current)setSearching(false);
    }
  }

  async function deleteMemory(id) {
    if (!window.confirm(english
      ? 'Permanently delete this memory, its recordings, comic and listening link?'
      : 'इस याद, उसकी रिकॉर्डिंग, कॉमिक और सुनने के लिंक को हमेशा के लिए हटाएँ?')) return;
    setDeleting(id);
    setDeleteError('');
    try {
      const pending = await pendingFor(id);
      await request('/stories/' + id, { method: 'DELETE' });
      setStories(current => current.filter(story => story.id !== id));
      await Promise.all(pending.map(clip => removePending(clip.id)));
    } catch {
      setDeleteError(english ? 'Could not complete deletion. Please retry or reload.' : 'याद पूरी तरह नहीं हट सकी। फिर कोशिश करें।');
    } finally {
      setDeleting(null);
    }
  }

  function deleteButton(story) {
    return <button className="memory-delete" disabled={deleting !== null}
      onClick={() => deleteMemory(story.id)} aria-label={(english ? 'Delete memory ' : 'याद हटाएँ ') + (story.title || '')}>
      {deleting === story.id ? '…' : english ? 'Delete memory' : 'याद हटाएँ'}
    </button>;
  }

  return <main className="inner memory-library"><h1>{text.memories}</h1>
    {deleteError && <p role="alert">{deleteError}</p>}
    <CollectionSecurity english={english} onRecovered={()=>{clearSearch();setStories(null);setError(false);setAttempt(value=>value+1);}}/>
    {params.get('created') === '1' && <p className="notice" role="status">{text.saved}</p>}
    {error ? <><p role="alert">{text.error}</p><button className="primary" onClick={() => { setError(false); setAttempt(attempt + 1); }}>{text.retry}</button></> : stories === null ? <p role="status">{text.loading}</p> : <>
      {comics.length>0&&<form className="panel memory-search" onSubmit={searchMemories} role="search">
        <label htmlFor="memory-search">{english?'Search your comics by memory':'याद के विवरण से कॉमिक खोजें'}</label>
        <div className="clip-actions">
          <input id="memory-search" type="search" maxLength={200} value={query} disabled={searching}
            onChange={event=>{setQuery(event.target.value);setMatches(null);setSearchError('');}}
            placeholder={english?'The trip where it rained':'वह सफ़र जिसमें बारिश हुई थी'}/>
          <button className="primary" disabled={searching||!query.trim()}>{searching?(english?'Searching…':'खोज रहे हैं…'):(english?'Search':'खोजें')}</button>
          {query&&<button type="button" className="secondary-action" onClick={clearSearch}>{english?'Clear search':'खोज मिटाएँ'}</button>}
        </div>
        <p>{english?'Search sends your query and approved comic titles and captions to Sarvam.':'खोज के लिए आपका सवाल और मंज़ूर कॉमिक शीर्षक व कैप्शन Sarvam को भेजे जाते हैं।'}</p>
        {searchError&&<p role="alert">{searchError}</p>}
        {matches!==null&&<p role="status">{visibleComics.length?(english?'Closest matches':'सबसे मिलते-जुलते नतीजे'):(english?'No matching comics.':'कोई मिलती-जुलती कॉमिक नहीं मिली।')}</p>}
      </form>}
      {comics.length ? <div className="comic-library-grid">
        {visibleComics.map(story => <article className="library-book-item" key={story.id}><Link className="library-book" to={'/comic/' + story.id}>
          <div className={"library-book-cover" + (story.art_ready ? " has-art" : "")}>
            {story.art_ready && <img src={'/api/stories/' + story.id + '/comic/art'} alt=""/>}
            <span className="library-book-brand">Kissa</span>
            <h2>{story.title}</h2>
            <span className="library-book-mark" aria-hidden="true">✦</span>
          </div>
          <div className="library-book-meta">
            <span>{new Date(story.created_at).toLocaleDateString(lang)}</span>
            <strong>{english ? 'Open comic' : 'कॉमिक खोलें'} →</strong>
          </div>
        </Link>{deleteButton(story)}</article>)}
      </div> : <div className="panel">
        <h2>{english ? 'Your comics will appear here.' : 'आपकी कॉमिक्स यहाँ दिखाई देंगी।'}</h2>
        <p>{english ? 'Finish a story to add its comic to your collection.' : 'अपनी कॉमिक संग्रह में जोड़ने के लिए कहानी पूरी करें।'}</p>
        {!drafts.length && <Link to="/start" className="primary">{english ? 'Create your first comic' : 'अपनी पहली कॉमिक बनाएँ'} →</Link>}
      </div>}
      {drafts.length > 0 && <details className="memory-drafts">
        <summary>{english ? 'Unfinished drafts' : 'अधूरी कहानियाँ'} ({drafts.length})</summary>
        <div className="draft-list">{drafts.map(story => <article className="draft-row" key={story.id}>
          <div><h3>{story.title || templates.find(item => item.id === story.template_id)?.[lang] || (english ? 'Untitled draft' : 'बिना नाम की कहानी')}</h3>
            <p>{new Date(story.created_at).toLocaleDateString(lang)}</p></div>
          <div className="draft-actions"><Link className="secondary-action" to={'/record/' + story.id}>{english ? 'Continue draft' : 'कहानी जारी रखें'} →</Link>{deleteButton(story)}</div>
        </article>)}</div>
      </details>}
    </>}
  </main>;
}

export default function App() {
  const [lang, setLang] = useState(() => localStorage.getItem('kissa-language') === 'hi' ? 'hi' : 'en');
  const text = content[lang];
  useEffect(() => { document.documentElement.lang = lang; localStorage.setItem('kissa-language', lang); }, [lang]);
  return <>
    <header><Link className="brand" to="/" aria-label="Kissa home"><span className="brand-mark" aria-hidden="true">•••</span>Kissa</Link>
      <nav aria-label="Main navigation"><a href="/#about-us">{lang === 'en' ? 'About us' : 'हमारे बारे में'}</a><a href="/#how-it-works">{text.how}</a><NavLink to="/memories">{text.memories}</NavLink><a href="/labs">{lang === 'en' ? 'Kissa Labs' : 'किस्सा लैब्स'}</a>
        <div className="languages"><button className={lang === 'en' ? 'selected' : ''} aria-pressed={lang === 'en'} onClick={() => setLang('en')}>English</button><span>/</span><button className={lang === 'hi' ? 'selected' : ''} aria-pressed={lang === 'hi'} onClick={() => setLang('hi')}>हिंदी</button></div>
      </nav>
    </header>
    <Routes><Route path="/" element={<Home text={text} lang={lang}/>}/><Route path="/labs" element={<Labs lang={lang}/>}/><Route path="/start" element={<Start text={text} lang={lang}/>}/><Route path="/record/:storyId" element={<Record lang={lang}/>}/><Route path="/comic/:storyId" element={<ComicStudio lang={lang}/>}/><Route path="/listen/:token" element={<Listen lang={lang}/>}/><Route path="/memories" element={<Memories text={text} lang={lang}/>}/><Route path="/how-it-works" element={<main className="inner"><h1>{text.how}</h1><ol className="steps">{text.steps.map(step => <li className="panel" key={step}>{step}</li>)}</ol><Link className="primary" to="/start">{text.start} →</Link></main>}/><Route path="*" element={<Home text={text} lang={lang}/>}/></Routes>
  </>;
}
