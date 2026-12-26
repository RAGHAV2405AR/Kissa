import {useEffect,useRef} from 'react';

let scriptPromise;
function loadTurnstile(){
  if(window.turnstile)return Promise.resolve();
  if(!scriptPromise)scriptPromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async=true;script.defer=true;
    script.onload=()=>window.turnstile?resolve():reject(new Error('Security widget unavailable'));
    script.onerror=()=>{script.remove();scriptPromise=null;reject(new Error('Security widget could not load'));};
    document.head.appendChild(script);
  });
  return scriptPromise;
}
export default function Turnstile({siteKey,attempt,onToken,onError}){
  const container=useRef(null);
  useEffect(()=>{
    let active=true,id;
    loadTurnstile().then(()=>{
      if(!active||!container.current)return;
      id=window.turnstile.render(container.current,{
        sitekey:siteKey,action:'create-story',theme:'light',
        callback:token=>{if(active)onToken(token);},
        'expired-callback':()=>{if(active)onToken('');},
        'error-callback':()=>{if(active){onToken('');onError('Security verification failed. Please retry.');}},
      });
    }).catch(error=>{if(active)onError(error.message);});
    return()=>{active=false;if(id!==undefined)window.turnstile?.remove(id);};
  },[siteKey,attempt,onToken,onError]);
  return <div ref={container} aria-label="Security verification"/>;
}
