import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { request } from '../api';

export default function Listen({ lang }) {
  const { token } = useParams();
  const { state } = useLocation();
  const [params, setParams] = useSearchParams();
  const language = params.get('language') || 'original';
  const [memory, setMemory] = useState(null);
  const [failed, setFailed] = useState(false);
  const hi = lang === 'hi';
  const translated = memory?.translations?.find(item => item.language === language);
  useEffect(() => {
    window.scrollTo(0, 0);
    let active = true;
    setFailed(false);
    setMemory(null);
    request('/listen/' + token).then(data => { if (active) setMemory(data); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [token]);
  return <main className="inner listening-page">
    <div className="panel">
      {state?.comicStoryId && <Link className="back listen-back" to={'/comic/' + state.comicStoryId + (translated ? '?language=' + encodeURIComponent(translated.language) : '')} onClick={() => window.scrollTo(0, 0)}>
        ← {hi ? 'कॉमिक किताब पर वापस जाएँ' : 'Back to comic book'}
      </Link>}
      <p className="listen-brand">Kissa. ✦</p>
      {failed ? <h1>{hi ? 'यह याद उपलब्ध नहीं है।' : 'This memory is unavailable.'}</h1> : memory ? <>
        {memory.translations?.length > 0 && <div className="comic-language-controls">
          <label htmlFor="listen-language">{hi ? 'पढ़ने की भाषा' : 'Reading language'}</label>
          <select id="listen-language" value={translated?.language || 'original'} onChange={event => {
            const next = new URLSearchParams(params);
            if (event.target.value === 'original') next.delete('language');
            else next.set('language', event.target.value);
            setParams(next, { replace: true, state });
          }}>
            <option value="original">{hi ? 'मूल भाषा' : 'Original language'}</option>
            {memory.translations.map(item => <option value={item.language} key={item.language}>{item.label}</option>)}
          </select>
        </div>}
        <h1 lang={translated?.language} dir="auto">{translated?.title ?? memory.title}</h1>
        <blockquote lang={translated?.language} dir="auto">{translated?.caption ?? memory.caption}</blockquote>
        {translated && <p className="comic-translation-note">{hi ? 'एआई अनुवाद' : 'AI translation'} · {translated.label}</p>}
        <h2>{hi ? 'असली आवाज़ सुनें' : 'Hear the original voice'}</h2>
        {memory.recordings.map((recording, index) => <div className="listen-track" key={recording.id}>
          <p>{index === 0 ? (hi ? 'मूल याद' : 'Original memory') : (hi ? 'और यादें' : 'More of the story') + ' ' + index}</p>
          <audio controls preload="metadata" src={'/api/listen/' + token + '/recordings/' + recording.id + '/audio'}/>
        </div>)}
      </> : <p role="status">{hi ? 'याद लोड हो रही है…' : 'Loading your memory…'}</p>}
    </div>
  </main>;
}
