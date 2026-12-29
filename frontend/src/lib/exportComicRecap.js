const formats=['video/webm;codecs=vp8,opus','video/webm','video/mp4'];

export function recapVideoFormat() {
  if(typeof MediaRecorder==='undefined'||typeof AudioContext==='undefined'||!HTMLCanvasElement.prototype.captureStream)return '';
  return formats.find(format=>MediaRecorder.isTypeSupported(format))||'';
}

async function loadImage(src) {
  const image=new Image();
  image.src=src;
  await image.decode();
  return image;
}

function textLines(context,text,x,y,width) {
  let line='';
  for(const word of text.split(/\s+/)){
    const next=line?line+' '+word:word;
    if(line&&context.measureText(next).width>width){
      context.fillText(line,x,y,width);
      y+=32;
      line=word;
    }else line=next;
  }
  if(line)context.fillText(line,x,y,width);
}

export async function exportComicRecap({audio,scenes,title,qr,qrLabel,signal}) {
  const format=recapVideoFormat();
  if(!format)throw new Error('This browser does not support recap video export.');
  const context=new AudioContext();
  let stream, recorder, animation, tail, startupTimeout;
  try{
    await context.resume();
    const [decoded,images,voiceQr]=await Promise.all([
      context.decodeAudioData(await audio()),
      Promise.all(scenes.map(scene=>loadImage(scene.src))),
      qr?loadImage(qr):null,
    ]);
    signal?.throwIfAborted();
    if(!images.length||decoded.duration<1||decoded.duration>65)throw new Error('Invalid recap media.');
    const canvas=document.createElement('canvas');
    canvas.width=960;
    canvas.height=540;
    const paint=canvas.getContext('2d');
    const destination=context.createMediaStreamDestination();
    const source=context.createBufferSource();
    source.buffer=decoded;
    source.connect(destination);
    stream=canvas.captureStream(24);
    destination.stream.getAudioTracks().forEach(track=>stream.addTrack(track));
    recorder=new MediaRecorder(stream,{mimeType:format,videoBitsPerSecond:2_000_000});

    const draw=index=>{
      const image=images[index];
      paint.fillStyle='#f8eee8';paint.fillRect(0,0,960,540);
      paint.fillStyle='#261c17';paint.fillRect(0,0,960,64);
      paint.fillStyle='#fffaf4';paint.font='bold 29px system-ui';paint.fillText(title,26,42,795);
      paint.fillStyle='#ff925a';paint.fillText('Kissa',855,42,80);
      const scale=Math.min(604/image.naturalWidth,438/image.naturalHeight);
      const width=image.naturalWidth*scale,height=image.naturalHeight*scale;
      paint.fillStyle='#261c17';paint.fillRect(26,82,604,438);
      paint.drawImage(image,26+(604-width)/2,82+(438-height)/2,width,height);
      paint.fillStyle='#261c17';paint.font='bold 25px system-ui';
      textLines(paint,scenes[index].caption,653,119,281);
      if(voiceQr){
        paint.drawImage(voiceQr,717,290,151,151);
        paint.font='18px system-ui';
        textLines(paint,qrLabel,653,474,281);
      }
    };
    draw(0);
    let startRecording;
    const started=new Promise(resolve=>{startRecording=resolve;});
    const completed=new Promise((resolve,reject)=>{
      const chunks=[];
      recorder.onstart=startRecording;
      recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
      recorder.onstop=()=>chunks.length?resolve(new Blob(chunks,{type:format})):reject(new Error('Empty recap video.'));
      recorder.onerror=()=>reject(new Error('Could not record the recap.'));
    });
    const stop=()=>{if(recorder.state!=='inactive')recorder.stop();};
    signal?.addEventListener('abort',stop,{once:true});
    try{
      recorder.start(500);
      const videoTrack=stream.getVideoTracks()[0];
      const submitFrame=index=>{
        draw(index);
        videoTrack.requestFrame?.();
      };
      let start=null;
      // Chrome may wait for its first encoded canvas frame before firing start.
      // Prime it immediately and keep submitting frames while the encoder starts.
      submitFrame(0);
      animation=setInterval(()=>{
        const elapsed=start===null?0:Math.max(0,context.currentTime-start);
        submitFrame(Math.min(images.length-1,Math.floor(elapsed/decoded.duration*images.length)));
      },42);
      await Promise.race([started,completed,new Promise((_,reject)=>{
        startupTimeout=setTimeout(()=>reject(new Error('Video encoder could not start. Please retry.')),8000);
      })]);
      clearTimeout(startupTimeout);
      signal?.throwIfAborted();
      start=context.currentTime;
      source.onended=()=>{tail=setTimeout(stop,300);};
      source.start();
      const video=await completed;
      signal?.throwIfAborted();
      return {video,extension:format.startsWith('video/mp4')?'mp4':'webm'};
    }finally{
      signal?.removeEventListener('abort',stop);
    }
  }finally{
    clearInterval(animation);
    clearTimeout(tail);
    clearTimeout(startupTimeout);
    if(recorder&&recorder.state!=='inactive')recorder.stop();
    stream?.getTracks().forEach(track=>track.stop());
    await context.close();
  }
}
