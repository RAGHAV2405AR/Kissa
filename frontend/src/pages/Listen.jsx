import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { request } from '../api';

export default function Listen({ lang }) {
  const { token } = useParams();
  const { state } = useLocation();
  const [memory, setMemory] = useState(null);
  const [failed, setFailed] = useState(false);
  const hi = lang === 'hi';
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
      {state?.comicStoryId && <Link className="back listen-back" to={'/comic/' + state.comicStoryId} onClick={() => window.scrollTo(0, 0)}>
        ← {hi ? 'कॉमिक किताब पर वापस जाएँ' : 'Back to comic book'}
      </Link>}
      <p className="listen-brand">Kissa. ✦</p>
      {failed ? <h1>{hi ? 'यह याद उपलब्ध नहीं है।' : 'This memory is unavailable.'}</h1> : memory ? <>
        <h1>{memory.title}</h1>
        <blockquote>{memory.caption}</blockquote>
        <h2>{hi ? 'असली आवाज़ सुनें' : 'Hear the original voice'}</h2>
        {memory.recordings.map((recording, index) => <div className="listen-track" key={recording.id}>
          <p>{index === 0 ? (hi ? 'मूल याद' : 'Original memory') : (hi ? 'और यादें' : 'More of the story') + ' ' + index}</p>
          <audio controls preload="metadata" src={'/api/listen/' + token + '/recordings/' + recording.id + '/audio'}/>
        </div>)}
      </> : <p role="status">{hi ? 'याद लोड हो रही है…' : 'Loading your memory…'}</p>}
    </div>
  </main>;
}
