import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { request } from '../api';

const copy = {
  en: {
    title: 'Your comic book', back: 'Back to your story', loading: 'Preparing your book…',
    intro: 'Your words, your voice, your memory. Here is the beginning of your keepsake.',
    artwork: 'Illustration pending', artHelp: 'This is your approved scene. Your artwork will appear here when it is created.',
    scene: 'Illustration direction', voice: 'Listen to your original memory',
    ready: 'Your story is ready for illustration.', noBoard: 'Finish reviewing your story first.',
    error: 'Could not load your comic. Return to your story and try again.',
    page: 'A Kissa keepsake', qr: 'Listening QR pending',
  },
  hi: {
    title: 'आपकी कॉमिक किताब', back: 'अपनी कहानी पर वापस जाएँ', loading: 'किताब तैयार हो रही है…',
    intro: 'आपके शब्द, आपकी आवाज़, आपकी याद। पेश है आपकी यादगार किताब की शुरुआत।',
    artwork: 'चित्र बनना बाकी है', artHelp: 'यह आपका मंज़ूर किया हुआ दृश्य है। चित्र तैयार होने पर यहाँ दिखेगा।',
    scene: 'चित्र का विवरण', voice: 'अपनी असली याद सुनें',
    ready: 'आपकी कहानी चित्र के लिए तैयार है।', noBoard: 'पहले अपनी कहानी की समीक्षा पूरी करें।',
    error: 'कॉमिक लोड नहीं हो पाई। कहानी पर लौटकर फिर कोशिश करें।',
    page: 'किस्सा की यादगार किताब', qr: 'सुनने का QR बाकी है',
  },
};

export default function ComicStudio({ lang }) {
  const { storyId } = useParams();
  const text = copy[lang];
  const [book, setBook] = useState(null);
  const [recordings, setRecordings] = useState([]);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    let current = true;
    const path = '/stories/' + storyId;
    Promise.all([request(path + '/storyboard'), request(path)])
      .then(([board, story]) => {
        if (!current) return;
        if (!board?.approved) { setStatus('unapproved'); return; }
        setBook(board);
        setRecordings(story.recordings);
        setStatus('ready');
      })
      .catch(() => { if (current) setStatus('error'); });
    return () => { current = false; };
  }, [storyId]);

  return <main className="comic-studio">
    <Link className="back" to={'/record/' + storyId}>← {text.back}</Link>
    <h1>{text.title}</h1>
    {status === 'loading' && <p role="status">{text.loading}</p>}
    {status === 'unapproved' && <p role="status">{text.noBoard}</p>}
    {status === 'error' && <p role="alert">{text.error}</p>}
    {status === 'ready' && <div className="comic-workspace">
      <div className="comic-paper">
        <div className="comic-paper-top"><span>Kissa</span><span>{text.page}</span></div>
        <h2>{book.title}</h2>
        <div className="comic-art-placeholder">
          <div className="comic-art-symbol" aria-hidden="true">✦</div>
          <strong>{text.artwork}</strong>
          <p>{text.artHelp}</p>
        </div>
        <blockquote>{book.panels[0].caption}</blockquote>
        <div className="comic-paper-footer"><span>{text.qr}</span></div>
      </div>
      <aside className="comic-details">
        <p className="comic-intro">{text.intro}</p>
        <div className="panel">
          <h2>{text.scene}</h2>
          <p>{book.panels[0].scene}</p>
          <p className="notice" role="status">{text.ready}</p>
        </div>
        <div className="panel">
          <h2>{text.voice}</h2>
          {recordings.map(recording => <audio key={recording.id} controls preload="none"
            src={'/api/stories/' + storyId + '/recordings/' + recording.id + '/audio'}/>)}
        </div>
      </aside>
    </div>}
  </main>;
}
