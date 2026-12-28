import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { request, messageFor } from '../api';
import { BookPages, PanelEditor } from './BookPages';
import ComicRecap from './ComicRecap';
import { isPanelBook } from '../../../cloudflare/comicFactory.js';

export default function ComicStudio({ lang }) {
  const { storyId } = useParams();
  const path = '/stories/' + storyId;
  const paper = useRef(null);
  const [book, setBook] = useState(null);
  const [params, setParams] = useSearchParams();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [consent, setConsent] = useState(false);
  const [publicConsent,setPublicConsent]=useState(false);
  const [qr, setQr] = useState('');
  const [qrFailed, setQrFailed] = useState(false);
  const hi = lang === 'hi';
  const wording = (en, hindi) => hi ? hindi : en;
  const requestedLanguage = params.get('language');
  const language = book?.translation_languages?.[requestedLanguage] ? requestedLanguage : 'original';
  const translated = book?.translations?.find(item => item.language === language);
  const bookTitle = translated?.title ?? book?.title;
  const modern=isPanelBook(book?.format);
  const completedPanels=modern?book.panel_art.filter(Boolean).length:0;
  const publicSDXL=book?.image_provider==='comic-factory-public-sdxl';
  const generationLocked=!!busy||!book?.provider_ready||(publicSDXL&&!publicConsent);
  const captions=translated?.captions??book?.panels.map(panel=>panel.caption)??[];
  const bookCaption = translated?.caption ?? book?.panels[0].caption;
  const translationPending = language !== 'original' && !translated;
  const query = translated ? '?language=' + encodeURIComponent(translated.language) : '';
  const listenPath = book?.token ? '/listen/' + book.token + query : '';
  const listenUrl = book?.token ? (book.listen_url || window.location.origin + '/listen/' + book.token) + query : '';

  useEffect(() => {
    let active = true;
    setBook(null);
    setConsent(false);setPublicConsent(false);
    setError('');
    request(path + '/comic').then(data => { if (active) setBook(data); })
      .catch(e => { if (active) setError(messageFor(e,lang)); });
    return () => { active = false; };
  }, [path]);

  useEffect(() => {
    let active = true;
    setQr('');
    setQrFailed(false);
    if (listenUrl) QRCode.toDataURL(listenUrl, { width: 600, margin: 4, errorCorrectionLevel: 'M' })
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
      setError(messageFor(e,lang));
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
      const {exportComicPdf}=await import('../lib/exportComicPdf');
      const filename=(bookTitle.replace(/[<>:"/\\|?*\x00-\x1f]/g,'').trim().slice(0,80)||'Kissa')+(translated?'-'+translated.language:'')+'.pdf';
      await exportComicPdf({paper:paper.current,modern,title:bookTitle,language:translated?.language,filename});
    } catch { setError(wording('Could not export the comic. Please try again.', 'कॉमिक डाउनलोड नहीं हुई। फिर कोशिश करें।')); }
    finally { setBusy(''); }
  }

  async function generatePanels(){
    setBusy('generate');setError('');
    try{
      for(let index=0;index<book.panels.length;index++){
        if(book.panel_art[index])continue;
        setBook(await request(path+'/comic/generate',{method:'POST',body:JSON.stringify({panel:index,consent_public:publicConsent})}));
      }
    }catch(e){setError(messageFor(e,lang));}
    finally{setBusy('');}
  }
  async function generatePanel(index,redraw){
    await action('generate','/comic/generate',{method:'POST',body:JSON.stringify({panel:index,redraw,consent_public:publicConsent})});
  }
  async function savePanel(index,caption,scene){
    setBusy('edit');setError('');
    try{setBook(await request(path+'/comic/panel/'+index,{method:'PATCH',body:JSON.stringify({caption,scene})}));return true;}
    catch(e){setError(messageFor(e,lang));return false;}
    finally{setBusy('');}
  }
  const exportLocked=!!busy||translationPending||(!!listenUrl&&!qr)||modern&&!book.art_ready;
  return <main className={modern?"comic-studio modern-studio":"comic-studio"}>
    <Link className="back" to={'/record/' + storyId}>← {wording('Back to your story', 'अपनी कहानी पर वापस जाएँ')}</Link>
    <div className="keepsake-heading"><h1>{wording('Your comic book', 'आपकी कॉमिक किताब')}</h1>
      <p>{wording('A little piece of your story, yours to keep.', 'आपकी कहानी का एक छोटा सा हिस्सा, हमेशा आपके पास।')}</p></div>
    {error && <p className="keepsake-error" role="alert">{error}</p>}
    {!book && !error && <p role="status">{wording('Preparing your book…', 'किताब तैयार हो रही है…')}</p>}
    {book && <>
      <div className="comic-toolbar">
        {modern?<button className="primary" disabled={generationLocked||book.art_ready} onClick={generatePanels}>{busy==='generate'?wording('Illustrating…','चित्र बन रहे हैं…'):book.art_ready?wording('All panels ready','सभी चित्र तैयार हैं'):completedPanels?wording('Continue illustrating','बाकी चित्र बनाएँ'):wording('Generate comic illustrations','कॉमिक चित्र बनाएँ')} ✦</button>:<button className="primary" disabled={!!busy || !book.provider_ready || !book.attempts_remaining}
          onClick={() => action('generate', '/comic/generate', { method: 'POST', body: JSON.stringify({ redraw: book.art_ready }) })}>
          {busy === 'generate' ? wording('Illustrating…', 'चित्र बन रहा है…') : book.art_ready ? wording('Redraw illustration', 'चित्र फिर बनाएँ') : wording('Generate illustration', 'चित्र बनाएँ')} ✦
        </button>}
        <button className="secondary-action" disabled={exportLocked} onClick={download}>{busy === 'download' ? wording('Exporting…', 'डाउनलोड हो रहा है…') : wording('Download PDF ↓', 'PDF डाउनलोड करें ↓')}</button>
        <button className="secondary-action" disabled={exportLocked} onClick={() => window.print()}>{wording('Print', 'प्रिंट करें')}</button>
      </div>
      {modern&&!book.art_ready&&<p className="comic-hint" role="status">{wording(
        `${completedPanels} of ${book.panels.length} illustrations ready. Progress is saved as each finishes.`,
        `${book.panels.length} में से ${completedPanels} चित्र तैयार हैं। हर चित्र पूरा होने पर सहेजा जाता है।`
      )}</p>}
      {modern&&<section className="comic-language" aria-label="Image provider">
        <strong>{publicSDXL?'Comic Factory · SDXL':book.image_provider==='comic-factory-sdxl'?'Comic Factory · private SDXL':'FLUX · character references'}</strong>
        {publicSDXL?<><p>{wording('Free shared GPU allowance. Approved text and character descriptions are sent to the public Hugging Face SDXL service. Photos and recordings are never sent to it.','साझा मुफ़्त GPU सेवा। मंज़ूर किए गए पाठ और चरित्र विवरण सार्वजनिक SDXL सेवा को भेजे जाते हैं। फोटो और रिकॉर्डिंग नहीं भेजे जाते।')}</p><label className="checkbox"><input type="checkbox" checked={publicConsent} disabled={!!busy} onChange={e=>setPublicConsent(e.target.checked)}/>{wording('I agree to send the approved visual story text to this service.','मैं मंज़ूर किए गए कहानी पाठ को इस सेवा को भेजने की अनुमति देता हूँ।')}</label></>:null}
      </section>}
      {!book.provider_ready && !book.art_ready && <p className="comic-hint">{wording('Image generation is awaiting configuration. You can still download a text keepsake.', 'चित्र बनाने की सेटिंग बाकी है। आप अपनी लिखित याद डाउनलोड कर सकते हैं।')}</p>}
      {!modern && book.provider_ready && <p className="comic-hint">{book.attempts_remaining} {wording('illustration attempts remaining', 'चित्र बनाने के प्रयास बाकी हैं')}</p>}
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
      {modern?<><div className="comic-workspace modern-book" ref={paper}><BookPages book={book} title={bookTitle} captions={captions} qr={qr} path={path} language={translated?.language} lang={lang}/></div>
      <details className="book-editors"><summary>{wording('Refine individual panels','अलग-अलग चित्र बदलें')}</summary>{book.panels.map((panel,index)=><PanelEditor key={index} panel={panel} index={index} art={book.panel_art[index]} previous={book.panel_previous?.[index]} path={path} lang={lang} format={book.format} onRestore={index=>action('restore','/comic/restore/'+index,{method:'POST'})} attempts={book.panel_attempts?.[index]||book.panel_art[index]?.attempts||0} disabled={!!busy} generationDisabled={generationLocked} onGenerate={generatePanel} onSave={savePanel}/>)}</details>
      {!book.art_ready?<p className="comic-hint">{wording('Generate all illustrations before downloading the A5 book.','A5 किताब डाउनलोड करने से पहले सभी चित्र बनाएँ।')}</p>:!qr?<p className="comic-hint">{wording('Enable sharing if you want to include a listening QR in the book.','किताब में सुनने का QR जोड़ने के लिए साझा करें।')}</p>:null}</>:<div className="comic-workspace">
        <article className="comic-paper keepsake-paper" ref={paper}>
          <div className="comic-paper-top"><span>Kissa.</span><span>{wording('A memory worth keeping', 'एक याद सँजोने के लिए')}</span></div>
          <h2 lang={translated?.language} dir="auto">{bookTitle}</h2>
          {book.art_ready ? <img className="keepsake-art" src={'/api' + path + '/comic/art?v=' + book.art_version} alt={wording('Illustration of your approved memory', 'आपकी याद का चित्र')}/> :
            <div className="keepsake-text-art"><span aria-hidden="true">✳</span><div>{wording('Moments become memories.', 'पल यादें बन जाते हैं।')}</div><span aria-hidden="true">✦</span></div>}
          <blockquote lang={translated?.language} dir="auto">{bookCaption}</blockquote>
          {book.art_previous&&<details className="art-comparison"><summary>{wording('Compare illustrations','चित्रों की तुलना करें')}</summary><div className="comparison-grid"><figure><img src={'/api'+path+'/comic/art?v='+book.art_version} alt={wording('Current','मौजूदा')}/><figcaption>{wording('Current','मौजूदा')}</figcaption></figure><figure><img src={'/api'+path+'/comic/previous?v='+book.art_previous.version} alt={wording('Previous','पिछला')}/><figcaption>{wording('Previous','पिछला')}</figcaption></figure></div><button className="secondary-action" disabled={!!busy} onClick={()=>action('restore','/comic/restore',{method:'POST'})}>{wording('Restore previous illustration','पिछला चित्र वापस लाएँ')}</button></details>}{translated && <p className="comic-translation-note">{wording('AI translation', 'एआई अनुवाद')} · {translated.label}</p>}
          <div className="comic-paper-footer">{qr ? <><img className="keepsake-qr" src={qr} alt={wording('QR code for original voice recording', 'असली आवाज़ सुनने का QR कोड')}/><div><strong>{wording('Scan to hear the memory', 'याद सुनने के लिए स्कैन करें')}</strong><br/>{wording('The original voice behind these words.', 'इन शब्दों के पीछे की असली आवाज़।')}</div></> : <span>{wording('Made from a real moment. Kept with love.', 'एक असली पल से बनी याद।')}</span>}</div>
        </article>
      </div>}
      {modern&&book.art_ready&&book.recap_languages&&<ComicRecap
        key={JSON.stringify([storyId,book.revision,book.panel_art.map(art=>art?.version),language,qr])}
        book={book} path={path} title={bookTitle} captions={captions} qr={qr} lang={lang} locked={exportLocked}/>}
      <section className="keepsake-sharing panel">
        <h2>{wording('Let your memory speak', 'अपनी याद सुनाएँ')}</h2>
        {listenUrl ? <>
          <p>{wording('Anyone with this QR or link can listen to the original recordings.', 'इस QR या लिंक वाला कोई भी व्यक्ति असली रिकॉर्डिंग सुन सकता है।')}</p>
          {!book.listen_url && <p className="comic-hint">{wording('This QR uses the current website address. A public deployment is needed for listening on other devices.', 'यह QR वर्तमान वेबसाइट का पता उपयोग करता है। दूसरे उपकरणों के लिए सार्वजनिक वेबसाइट चाहिए।')}</p>}
          <div className="comic-toolbar"><Link className="primary" to={listenPath} state={{ comicStoryId: storyId }}>{wording('Open listening page →', 'सुनने का पेज खोलें →')}</Link>
            <button className="secondary-action" disabled={!!busy} onClick={() => action('revoke', '/publish', { method: 'DELETE' })}>{wording('Revoke all listening links', 'लिंक हटाएँ')}</button></div>
        </> : <><p>{wording('Add a QR code to your comic so friends and family can hear the original voice.', 'कॉमिक पर QR जोड़ें ताकि दोस्त और परिवार असली आवाज़ सुन सकें।')}</p>
          <label className="checkbox"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/>{wording('The storyteller agrees to share the recordings with anyone who has the QR or link.', 'कहानी सुनाने वाला QR या लिंक से रिकॉर्डिंग साझा करने के लिए सहमत है।')}</label>
          <button className="primary" disabled={!consent || !!busy} onClick={() => action('publish', '/publish', { method: 'POST', body: JSON.stringify({ consent }) })}>{wording('Create listening QR', 'सुनने का QR बनाएँ')}</button></>}
        {!listenUrl&&book.has_shared_links&&<button className="secondary-action" disabled={!!busy} onClick={()=>action('revoke','/publish',{method:'DELETE'})}>{wording('Revoke all previous listening links','सभी पुराने सुनने के लिंक हटाएँ')}</button>}
      </section>
    </>}
  </main>;
}
