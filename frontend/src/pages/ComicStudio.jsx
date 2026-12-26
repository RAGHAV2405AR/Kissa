import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { request } from '../api';

export default function ComicStudio({ lang }) {
  const { storyId } = useParams();
  const path = '/stories/' + storyId;
  const paper = useRef(null);
  const [book, setBook] = useState(null);
  const [params, setParams] = useSearchParams();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [consent, setConsent] = useState(false);
  const [qr, setQr] = useState('');
  const [qrFailed, setQrFailed] = useState(false);
  const hi = lang === 'hi';
  const wording = (en, hindi) => hi ? hindi : en;
  const requestedLanguage = params.get('language');
  const language = book?.translation_languages?.[requestedLanguage] ? requestedLanguage : 'original';
  const translated = book?.translations?.find(item => item.language === language);
  const bookTitle = translated?.title ?? book?.title;
  const bookCaption = translated?.caption ?? book?.panels[0].caption;
  const translationPending = language !== 'original' && !translated;
  const query = translated ? '?language=' + encodeURIComponent(translated.language) : '';
  const listenPath = book?.token ? '/listen/' + book.token + query : '';
  const listenUrl = book?.token ? (book.listen_url || window.location.origin + '/listen/' + book.token) + query : '';

  useEffect(() => {
    let active = true;
    setBook(null);
    setConsent(false);
    setError('');
    request(path + '/comic').then(data => { if (active) setBook(data); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [path]);

  useEffect(() => {
    let active = true;
    setQr('');
    setQrFailed(false);
    if (listenUrl) QRCode.toDataURL(listenUrl, { width: 320, margin: 4, errorCorrectionLevel: 'M' })
      .then(data => { if (active) setQr(data); })
      .catch(() => { if (active) { setQrFailed(true); setError('Could not create QR code. Reopen the comic to retry.'); } });
    return () => { active = false; };
  }, [listenUrl]);

  async function action(label, endpoint, options) {
    setBusy(label);
    setError('');
    try {
      setBook(await request(path + endpoint, options));
      if (label === 'revoke') setConsent(false);
    } catch (e) {
      setError(e.message);
      if (label === 'generate') {
        try { setBook(await request(path + '/comic')); }
        catch { /* Keep the provider error visible. */ }
      }
    }
    finally { setBusy(''); }
  }

  async function download() {
    setBusy('download');
    setError('');
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
      await document.fonts.ready;
      await Promise.all([...paper.current.querySelectorAll('img')].map(img => img.decode()));
      const canvas = await html2canvas(paper.current, { scale: 3, backgroundColor: '#fffaf5' });
      const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
      const scale = Math.min(190 / canvas.width, 277 / canvas.height);
      const width = canvas.width * scale;
      const height = canvas.height * scale;
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', (210 - width) / 2, (297 - height) / 2, width, height, undefined, 'SLOW');
      pdf.save((bookTitle.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 80) || 'Kissa') + (translated ? '-' + translated.language : '') + '.pdf');
    } catch { setError(wording('Could not export the comic. Please try again.', 'कॉमिक डाउनलोड नहीं हुई। फिर कोशिश करें।')); }
    finally { setBusy(''); }
  }

  return <main className="comic-studio">
    <Link className="back" to={'/record/' + storyId}>← {wording('Back to your story', 'अपनी कहानी पर वापस जाएँ')}</Link>
    <div className="keepsake-heading"><h1>{wording('Your comic book', 'आपकी कॉमिक किताब')}</h1>
      <p>{wording('A little piece of your story, yours to keep.', 'आपकी कहानी का एक छोटा सा हिस्सा, हमेशा आपके पास।')}</p></div>
    {error && <p className="keepsake-error" role="alert">{error}</p>}
    {!book && !error && <p role="status">{wording('Preparing your book…', 'किताब तैयार हो रही है…')}</p>}
    {book && <>
      <div className="comic-toolbar">
        <button className="primary" disabled={!!busy || !book.provider_ready || !book.attempts_remaining}
          onClick={() => action('generate', '/comic/generate', { method: 'POST', body: JSON.stringify({ redraw: book.art_ready }) })}>
          {busy === 'generate' ? wording('Illustrating…', 'चित्र बन रहा है…') : book.art_ready ? wording('Redraw illustration', 'चित्र फिर बनाएँ') : wording('Generate illustration', 'चित्र बनाएँ')} ✦
        </button>
        <button className="secondary-action" disabled={!!busy || translationPending || !!listenUrl && !qr && !qrFailed} onClick={download}>{busy === 'download' ? wording('Exporting…', 'डाउनलोड हो रहा है…') : wording('Download PDF ↓', 'PDF डाउनलोड करें ↓')}</button>
        <button className="secondary-action" disabled={!!busy || translationPending || !!listenUrl && !qr && !qrFailed} onClick={() => window.print()}>{wording('Print', 'प्रिंट करें')}</button>
      </div>
      {!book.provider_ready && !book.art_ready && <p className="comic-hint">{wording('Image generation is awaiting configuration. You can still download a text keepsake.', 'चित्र बनाने की सेटिंग बाकी है। आप अपनी लिखित याद डाउनलोड कर सकते हैं।')}</p>}
      {book.provider_ready && <p className="comic-hint">{book.attempts_remaining} {wording('illustration attempts remaining', 'चित्र बनाने के प्रयास बाकी हैं')}</p>}
      <section className="comic-language" aria-label={wording('Comic language', 'कॉमिक की भाषा')}>
        <div className="comic-language-controls">
          <label htmlFor="comic-language">{wording('Read comic in', 'कॉमिक इस भाषा में पढ़ें')}</label>
          <select id="comic-language" value={language} disabled={!!busy} onChange={e => {
            const next = new URLSearchParams(params);
            if (e.target.value === 'original') next.delete('language');
            else next.set('language', e.target.value);
            setParams(next, { replace: true });
            setError('');
          }}>
            <option value="original">{wording('Original language', 'मूल भाषा')}</option>
            {Object.entries(book.translation_languages || {}).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
          {translationPending && <button className="primary" disabled={!!busy || !book.translation_ready}
            onClick={() => action('translate', '/comic/translate', { method: 'POST', body: JSON.stringify({ language }) })}>
            {busy === 'translate' ? wording('Translating…', 'अनुवाद हो रहा है…') : wording('Translate comic', 'कॉमिक का अनुवाद करें')}
          </button>}
        </div>
        {translationPending && !book.translation_ready
          ? <p role="status">{wording('Translation is temporarily unavailable. Choose the original language to download.', 'अनुवाद अभी उपलब्ध नहीं है। डाउनलोड के लिए मूल भाषा चुनें।')}</p>
          : <p role="status">{translationPending
            ? wording('Translate the title and caption to preview this language.', 'इस भाषा में शीर्षक और कैप्शन का अनुवाद करें।')
            : wording('The original voice recording stays with every language.', 'हर भाषा के साथ असली आवाज़ सुरक्षित रहती है।')}</p>}
      </section>
      <div className="comic-workspace">
        <article className="comic-paper keepsake-paper" ref={paper}>
          <div className="comic-paper-top"><span>Kissa.</span><span>{wording('A memory worth keeping', 'एक याद सँजोने के लिए')}</span></div>
          <h2 lang={translated?.language} dir="auto">{bookTitle}</h2>
          {book.art_ready ? <img className="keepsake-art" src={'/api' + path + '/comic/art?v=' + book.art_version} alt={wording('Illustration of your approved memory', 'आपकी याद का चित्र')}/> :
            <div className="keepsake-text-art"><span aria-hidden="true">✳</span><div>{wording('Moments become memories.', 'पल यादें बन जाते हैं।')}</div><span aria-hidden="true">✦</span></div>}
          <blockquote lang={translated?.language} dir="auto">{bookCaption}</blockquote>
          {translated && <p className="comic-translation-note">{wording('AI translation', 'एआई अनुवाद')} · {translated.label}</p>}
          <div className="comic-paper-footer">{qr ? <><img className="keepsake-qr" src={qr} alt={wording('QR code for original voice recording', 'असली आवाज़ सुनने का QR कोड')}/><div><strong>{wording('Scan to hear the memory', 'याद सुनने के लिए स्कैन करें')}</strong><br/>{wording('The original voice behind these words.', 'इन शब्दों के पीछे की असली आवाज़।')}</div></> : <span>{wording('Made from a real moment. Kept with love.', 'एक असली पल से बनी याद।')}</span>}</div>
        </article>
      </div>
      <section className="keepsake-sharing panel">
        <h2>{wording('Let your memory speak', 'अपनी याद सुनाएँ')}</h2>
        {listenUrl ? <>
          <p>{wording('Anyone with this QR or link can listen to the original recordings.', 'इस QR या लिंक वाला कोई भी व्यक्ति असली रिकॉर्डिंग सुन सकता है।')}</p>
          {!book.listen_url && <p className="comic-hint">{wording('This QR uses the current website address. A public deployment is needed for listening on other devices.', 'यह QR वर्तमान वेबसाइट का पता उपयोग करता है। दूसरे उपकरणों के लिए सार्वजनिक वेबसाइट चाहिए।')}</p>}
          <div className="comic-toolbar"><Link className="primary" to={listenPath} state={{ comicStoryId: storyId }}>{wording('Open listening page →', 'सुनने का पेज खोलें →')}</Link>
            <button className="secondary-action" disabled={!!busy} onClick={() => action('revoke', '/publish', { method: 'DELETE' })}>{wording('Revoke link', 'लिंक हटाएँ')}</button></div>
        </> : <><p>{wording('Add a QR code to your comic so friends and family can hear the original voice.', 'कॉमिक पर QR जोड़ें ताकि दोस्त और परिवार असली आवाज़ सुन सकें।')}</p>
          <label className="checkbox"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/>{wording('The storyteller agrees to share the recordings with anyone who has the QR or link.', 'कहानी सुनाने वाला QR या लिंक से रिकॉर्डिंग साझा करने के लिए सहमत है।')}</label>
          <button className="primary" disabled={!consent || !!busy} onClick={() => action('publish', '/publish', { method: 'POST', body: JSON.stringify({ consent }) })}>{wording('Create listening QR', 'सुनने का QR बनाएँ')}</button></>}
      </section>
    </>}
  </main>;
}
