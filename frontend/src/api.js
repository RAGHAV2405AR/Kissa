/** Call the same-origin API and validate its response envelope. */
let sessionRequest;
async function fetchSession() {
  for(let attempt=0;attempt<3;attempt++){
    const response=await fetch('/api/session',{credentials:'same-origin'});
    const result=await response.json();
    if(response.ok&&result?.ok)return result.data.csrf;
    if(response.status!==409||attempt===2)throw new Error(result?.error||'Security session unavailable.');
    await new Promise(resolve=>setTimeout(resolve,50*(attempt+1)));
  }
}
async function csrfToken() {
  if(!sessionRequest)sessionRequest=fetchSession().finally(()=>{sessionRequest=null;});
  return sessionRequest;
}
export async function request(path, options = {}) {
  const mutation=!['GET','HEAD'].includes((options.method||'GET').toUpperCase());
  const token=(mutation||path==='/stories'||path.startsWith('/stories/'))?await csrfToken():null;
  const security=mutation?{'X-Kissa-CSRF':token}:{};
  const response = await fetch('/api' + path, { credentials: 'same-origin', ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers, ...security } });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.ok) {
    const error = new Error(result?.error || 'Request failed. Please retry.');
    error.status = response.status;
    throw error;
  }
  return result.data;
}

// Keep server diagnostics meaningful in both interface languages.
export function messageFor(error, lang = document.documentElement.lang) {
  const message = typeof error === 'string' ? error : error?.message;
  if (lang !== 'hi') return message || 'Request failed. Please retry.';
  const translations = [
    [/shared story capacity/i, 'किस्सा की साझा कहानी क्षमता पूरी हो गई है। बाद में प्रयास करें।'],
    [/daily memory creation/i, 'आज की याद बनाने की सीमा पूरी हो गई है। कल फिर प्रयास करें।'],
    [/delete an old memory/i, 'नई याद बनाने से पहले एक पुरानी याद हटाएँ।'],
    [/five-minute|30 seconds|too large/i, 'रिकॉर्डिंग या फ़ाइल की आकार सीमा पूरी हो गई है।'],
    [/security|verification|widget/i, 'सुरक्षा सत्यापन पूरा नहीं हुआ। फिर प्रयास करें।'],
    [/shared AI|quota|provider.*temporarily|rate limit/i, 'साझा एआई सीमा पूरी हो गई है या सेवा उपलब्ध नहीं है। बाद में प्रयास करें।'],
    [/redraw|attempt limit/i, 'चित्र बनाने के प्रयासों की सीमा पूरी हो गई है।'],
    [/story not found|listening link unavailable|recording not found/i, 'यह याद या रिकॉर्डिंग अब उपलब्ध नहीं है।'],
    [/memory changed|transcript changed/i, 'याद में बदलाव हुआ है। फिर प्रयास करें।'],
    [/scene review flagged/i, 'दृश्य में ऐसे विवरण हैं जो लिखित बातचीत में नहीं हैं। चित्र के विवरण बदलें।'],
    [/scene review is temporarily unavailable/i, 'दृश्य की जाँच अभी उपलब्ध नहीं है। फिर प्रयास करें।'],
    [/exact.*caption|caption.*exact|transcript order/i, 'कैप्शन सहेजी गई बातचीत का सटीक हिस्सा और सही क्रम में होना चाहिए।'],
    [/save a transcript|record.*first|transcription unavailable/i, 'पहले रिकॉर्डिंग करें और लिखित बातचीत सहेजें।'],
    [/answer or skip|follow-up.*completed/i, 'मौजूदा सवाल का जवाब दें या उसे छोड़ें।'],
    [/consent|permission/i, 'आगे बढ़ने के लिए अनुमति ज़रूरी है।'],
    [/photo|jpeg|png/i, 'एक मान्य छोटी फोटो चुनें और फिर प्रयास करें।'],
    [/repeated an illustration/i, 'चित्र सेवा ने वही चित्र दोबारा भेजा। इस दृश्य के लिए फिर से प्रयास करें।'],
    [/SDXL|Comic Factory|illustration/i, 'चित्र बनाने की सेवा उपलब्ध नहीं है। बाद में प्रयास करें।'],
    [/Sarvam|provider|translation/i, 'एआई सेवा अभी उपलब्ध नहीं है। फिर प्रयास करें।'],
  ];
  return translations.find(([pattern])=>pattern.test(message||''))?.[1] || 'काम पूरा नहीं हुआ। फिर प्रयास करें।';
}
