import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { request } from '../api';

export default function ComicStudio({ lang }) {
  const { storyId } = useParams();
  const path = '/stories/' + storyId;
  const paper = useRef(null);
  const [book, setBook] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [consent, setConsent] = useState(false);
  const [qr, setQr] = useState('');
  const [qrFailed, setQrFailed] = useState(false);
  const hi = lang === 'hi';
  const wording = (en, hindi) => hi ? hindi : en;
  const listenUrl = book?.token ? book.listen_url || window.location.origin + '/listen/' + book.token : '';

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
      pdf.save((book.title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 80) || 'Kissa') + '.pdf');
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
        <button className="secondary-action" disabled={!!busy || !!listenUrl && !qr && !qrFailed} onClick={download}>{busy === 'download' ? wording('Exporting…', 'डाउनलोड हो रहा है…') : wording('Download PDF ↓', 'PDF डाउनलोड करें ↓')}</button>
        <button className="secondary-action" disabled={!!busy || !!listenUrl && !qr && !qrFailed} onClick={() => window.print()}>{wording('Print', 'प्रिंट करें')}</button>
      </div>
      {!book.provider_ready && !book.art_ready && <p className="comic-hint">{wording('Image generation is awaiting configuration. You can still download a text keepsake.', 'चित्र बनाने की सेटिंग बाकी है। आप अपनी लिखित याद डाउनलोड कर सकते हैं।')}</p>}
      {book.provider_ready && <p className="comic-hint">{book.attempts_remaining} {wording('illustration attempts remaining', 'चित्र बनाने के प्रयास बाकी हैं')}</p>}
      <div className="comic-workspace">
        <article className="comic-paper keepsake-paper" ref={paper}>
          <div className="comic-paper-top"><span>Kissa.</span><span>{wording('A memory worth keeping', 'एक याद सँजोने के लिए')}</span></div>
          <h2>{book.title}</h2>
          {book.art_ready ? <img className="keepsake-art" src={'/api' + path + '/comic/art?v=' + book.art_version} alt={wording('Illustration of your approved memory', 'आपकी याद का चित्र')}/> :
            <div className="keepsake-text-art"><span aria-hidden="true">✳</span><div>{wording('Moments become memories.', 'पल यादें बन जाते हैं।')}</div><span aria-hidden="true">✦</span></div>}
          <blockquote>{book.panels[0].caption}</blockquote>
          <div className="comic-paper-footer">{qr ? <><img className="keepsake-qr" src={qr} alt={wording('QR code for original voice recording', 'असली आवाज़ सुनने का QR कोड')}/><div><strong>{wording('Scan to hear the memory', 'याद सुनने के लिए स्कैन करें')}</strong><br/>{wording('The original voice behind these words.', 'इन शब्दों के पीछे की असली आवाज़।')}</div></> : <span>{wording('Made from a real moment. Kept with love.', 'एक असली पल से बनी याद।')}</span>}</div>
        </article>
      </div>
      <section className="keepsake-sharing panel">
        <h2>{wording('Let your memory speak', 'अपनी याद सुनाएँ')}</h2>
        {listenUrl ? <>
          <p>{wording('Anyone with this QR or link can listen to the original recordings.', 'इस QR या लिंक वाला कोई भी व्यक्ति असली रिकॉर्डिंग सुन सकता है।')}</p>
          {!book.listen_url && <p className="comic-hint">{wording('This QR uses the current website address. A public deployment is needed for listening on other devices.', 'यह QR वर्तमान वेबसाइट का पता उपयोग करता है। दूसरे उपकरणों के लिए सार्वजनिक वेबसाइट चाहिए।')}</p>}
          <div className="comic-toolbar"><Link className="primary" to={'/listen/' + book.token} state={{ comicStoryId: storyId }}>{wording('Open listening page →', 'सुनने का पेज खोलें →')}</Link>
            <button className="secondary-action" disabled={!!busy} onClick={() => action('revoke', '/publish', { method: 'DELETE' })}>{wording('Revoke link', 'लिंक हटाएँ')}</button></div>
        </> : <><p>{wording('Add a QR code to your comic so friends and family can hear the original voice.', 'कॉमिक पर QR जोड़ें ताकि दोस्त और परिवार असली आवाज़ सुन सकें।')}</p>
          <label className="checkbox"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/>{wording('The storyteller agrees to share the recordings with anyone who has the QR or link.', 'कहानी सुनाने वाला QR या लिंक से रिकॉर्डिंग साझा करने के लिए सहमत है।')}</label>
          <button className="primary" disabled={!consent || !!busy} onClick={() => action('publish', '/publish', { method: 'POST', body: JSON.stringify({ consent }) })}>{wording('Create listening QR', 'सुनने का QR बनाएँ')}</button></>}
      </section>
    </>}
  </main>;
}
