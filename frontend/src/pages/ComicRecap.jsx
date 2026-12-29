import { useEffect, useRef, useState } from 'react';
import { request, messageFor } from '../api';
import { exportComicRecap, recapVideoFormat } from '../lib/exportComicRecap';

export default function ComicRecap({book,path,title,captions,qr,lang,locked}) {
  const tr=(en,hi)=>lang==='hi'?hi:en;
  const choices=book.recap_languages;
  const [language,setLanguage]=useState(()=>choices[book.recap_default_language]?book.recap_default_language:'');
  const [agreed,setAgreed]=useState(false);
  const [job,setJob]=useState(null);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [download,setDownload]=useState(null);
  const lifetime=useRef(null);
  const endpoint=path+'/comic/recap';
  useEffect(()=>{
    const control=new AbortController();
    lifetime.current=control;
    return ()=>control.abort();
  },[]);
  useEffect(()=>()=>{if(download)URL.revokeObjectURL(download.url);},[download]);

  const polling=job?.status==='pending';
  useEffect(()=>{
    if(!polling)return;
    const control=new AbortController();
    const deadline=Date.now()+6*60000;
    let timer;
    async function poll(){
      try{
        const result=await request(endpoint+'/status',{signal:control.signal});
        if(control.signal.aborted)return;
        if(result.status==='failed'){
          setJob(null);setError(tr('Content Studio could not finish the recap.','Content Studio वीडियो की आवाज़ तैयार नहीं कर सका।'));
        }else if(result.status==='ready')setJob(result);
        else if(Date.now()<deadline)timer=setTimeout(poll,6000);
        else throw new Error(tr('Narration is still processing. Use Prepare narration again to check the same job.','आवाज़ तैयार हो रही है। उसी काम की स्थिति फिर से जाँचें।'));
      }catch(e){
        if(!control.signal.aborted){setJob(null);setError(messageFor(e,lang));}
      }
    }
    timer=setTimeout(poll,2000);
    return ()=>{control.abort();clearTimeout(timer);};
  },[endpoint,polling,lang]);

  async function prepare(){
    setBusy('prepare');setError('');setJob(null);setDownload(null);
    const signal=lifetime.current.signal;
    try{
      const result=await request(endpoint,{method:'POST',signal,body:JSON.stringify({language,consent:agreed})});
      if(!signal.aborted)setJob(result);
    }catch(e){if(!signal.aborted)setError(messageFor(e,lang));}
    finally{if(!signal.aborted)setBusy('');}
  }

  async function renderVideo(){
    setBusy('render');setError('');setDownload(null);
    const signal=lifetime.current.signal;
    try{
      const audio=async()=>{
        if(job.audio)return Uint8Array.from(atob(job.audio),char=>char.charCodeAt(0)).buffer;
        const response=await fetch('/api'+endpoint+'/audio',{signal,credentials:'same-origin'});
        if(!response.ok)throw new Error(tr('Recap audio is unavailable. Try preparing it again.','आवाज़ उपलब्ध नहीं है। फिर से तैयार करें।'));
        return response.arrayBuffer();
      };
      const scenes=job.panels.map(index=>({caption:captions[index],src:'/api'+path+'/comic/art/'+index+'?v='+book.panel_art[index].version}));
      const result=await exportComicRecap({audio,scenes,title,qr,qrLabel:tr('Scan for the original voice','असली आवाज़ के लिए स्कैन करें'),signal});
      if(!signal.aborted)setDownload({url:URL.createObjectURL(result.video),extension:result.extension});
    }catch(e){if(!signal.aborted)setError(messageFor(e,lang));}
    finally{if(!signal.aborted)setBusy('');}
  }

  const unavailable=!recapVideoFormat();
  const disabled=locked||unavailable||Boolean(busy)||polling;
  return <section className="panel keepsake-sharing">
    <h2>{tr('Narrated video recap','आवाज़ के साथ वीडियो झलक')}</h2>
    <p>{tr('Make a short video from up to three comic scenes. Sarvam uses a preset AI voice. If your comic already has a listening QR, it will still link to the original recording.','तीन तक दृश्यों से छोटा वीडियो बनाएँ। Sarvam की तय एआई आवाज़ इस्तेमाल होती है। मौजूदा QR असली रिकॉर्डिंग खोलेगा।')}</p>
    <label>{tr('Narration language','आवाज़ की भाषा')}<select value={language} disabled={disabled} onChange={event=>{setLanguage(event.target.value);setJob(null);setDownload(null);}}>
      <option value="" disabled>{tr('Choose a narration language','आवाज़ की भाषा चुनें')}</option>
      {Object.entries(choices).map(([code,label])=><option key={code} value={code}>{label}</option>)}
    </select></label>
    <label className="checkbox"><input type="checkbox" checked={agreed} disabled={disabled} onChange={event=>setAgreed(event.target.checked)}/>
      {tr('I agree to send the recap text and synthetic narration to Sarvam. Translated narration uses Content Studio credits.','मैं Sarvam को झलक का पाठ और एआई आवाज़ भेजने की अनुमति देता हूँ। अनूदित आवाज़ के लिए Content Studio क्रेडिट लगते हैं।')}
    </label>
    {unavailable&&<p role="status">{tr('This browser cannot record the recap video.','यह ब्राउज़र वीडियो झलक रिकॉर्ड नहीं कर सकता।')}</p>}
    {error&&<p role="alert">{error}</p>}
    {(busy||polling)&&<p role="status">{busy==='render'?tr('Recording the video. Keep this tab open.','वीडियो रिकॉर्ड हो रहा है। टैब खुला रखें।'):tr('Preparing narration…','आवाज़ तैयार हो रही है…')}</p>}
    <div className="clip-actions">
      {job?.status==='ready'?<button className="primary" disabled={disabled||!agreed} onClick={renderVideo}>{tr('Create video','वीडियो बनाएँ')}</button>
        :<button className="primary" disabled={disabled||!agreed||!language} onClick={prepare}>{tr('Prepare narration','आवाज़ तैयार करें')}</button>}
      {download&&<a className="secondary-action" href={download.url} download={'Kissa-recap-'+language+'.'+download.extension}>{tr('Download video','वीडियो डाउनलोड करें')}</a>}
    </div>
  </section>;
}
