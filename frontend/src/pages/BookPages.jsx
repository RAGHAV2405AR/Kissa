import { useRef, useState } from 'react';

import { BOOK_FORMAT, MAX_PANEL_CAPTION, comicPageGroups } from '../../../cloudflare/comicFactory.js';

export function BookPages({book,title,captions,qr,path,language,lang}) {
  const tr=(en,hi)=>lang==='hi'?hi:en;
  const pageText=(en,hi)=>(language?.startsWith('hi')||!language&&lang==='hi')?hi:en;
  const [page,setPage]=useState(0);
  const [direction,setDirection]=useState('forward');
  const gesture=useRef(null);
  const art=index=>'/api'+path+'/comic/art/'+index+'?v='+book.panel_art[index]?.version;
  const groups=comicPageGroups(book.panels,captions,book.format);
  const total=groups.length+2;
  const current=Math.min(page,total-1);
  function turn(delta){
    setDirection(delta>0?'forward':'backward');
    setPage(Math.max(0,Math.min(total-1,current+delta)));
  }
  function start(event){
    if(event.button!==0)return;
    gesture.current={id:event.pointerId,x:event.clientX,y:event.clientY};
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function end(event){
    const origin=gesture.current;gesture.current=null;
    if(!origin||origin.id!==event.pointerId)return;
    const dx=event.clientX-origin.x,dy=event.clientY-origin.y;
    if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.25)turn(dx>0?1:-1);
  }
  const pages=[
    <article className="book-page book-cover" key="cover">
      <div className="comic-cover-brand">Kissa<span>✦</span></div>
      <div className="comic-cover-title"><h2 lang={language} dir="auto">{title}</h2><span>{pageText('MEMORIES IN MOTION','यादें जीवंत')}</span></div>
      {book.panel_art[0]?<img className="book-cover-art" src={art(0)} alt={pageText('Cover illustration','मुखपृष्ठ चित्र')} draggable="false"/>:<div className="book-art-empty">{pageText('Cover illustration pending','मुखपृष्ठ चित्र बाकी')}</div>}
      <div className="book-cover-footer">{pageText('A story worth keeping.','एक याद सँजोने के लिए।')}</div>
    </article>,
    ...groups.map((indices,index)=><article className={'book-page book-story-page'+(book.format===BOOK_FORMAT?' square-panels':'')} key={'story-'+index}>
      <header className="comic-page-heading"><span>KISSA</span><span lang={language}>{title}</span></header>
      <div className={'comic-panel-grid layout-'+indices.length}>
        {indices.map((panel,i)=><figure className="comic-frame" key={panel}>
          {book.panel_art[panel]?<img src={art(panel)} alt={'Illustration for scene '+(panel+1)} draggable="false"/>:<div className="book-art-empty">{pageText('Illustration pending','चित्र बाकी है')}</div>}
          <figcaption lang={language} dir="auto">{captions[panel]}</figcaption>
        </figure>)}
      </div>
      <div className="book-page-number">{index+2}</div>
    </article>),
    <article className="book-page book-voice-page" key="voice">
      <div className="comic-cover-brand">Kissa<span>✦</span></div>
      <div className="comic-voice-content"><h2>{pageText('Hear the memory.','याद सुनें।')}</h2>
        {qr?<><img className="book-voice-qr" src={qr} alt="Original voice listening QR" draggable="false"/><p>{pageText('Scan to listen to the storyteller’s original recording.','असली आवाज़ सुनने के लिए स्कैन करें।')}</p></>:<p>{pageText('Enable sharing to add the original voice QR code.','असली आवाज़ का QR जोड़ने के लिए साझा करें।')}</p>}
      </div>
      <div className="book-cover-footer">{pageText('Good times. Great stories.','अच्छे पल। शानदार कहानियाँ।')}</div>
    </article>
  ];
  return <section className="book-reader" aria-label="Comic book reader" onKeyDown={event=>{
    if(event.key==='ArrowRight'||event.key==='ArrowLeft'){event.preventDefault();turn(event.key==='ArrowRight'?1:-1);}
  }}>
    <div className="reader-navigation">
      <button type="button" aria-label="Previous page" disabled={current===0} onClick={()=>turn(-1)}>←</button>
      <span role="status" aria-live="polite">{tr('Page','पृष्ठ')} {current+1} {tr('of','/')} {total}</span>
      <button type="button" aria-label="Next page" disabled={current===total-1} onClick={()=>turn(1)}>→</button>
    </div>
    <div className="book-stage" tabIndex={0} aria-label="Swipe right for next page, left for previous page" onPointerDown={start} onPointerUp={end} onPointerCancel={()=>{gesture.current=null;}}>
      {pages.map((content,index)=><div key={content.key} className={'reader-sheet '+(index===current?'page-turn-'+direction:'')} hidden={index!==current}>{content}</div>)}
    </div>
    <div className="reader-dots" aria-label="Select page">{pages.map((_,index)=><button key={index} type="button" aria-label={'Go to page '+(index+1)} aria-current={current===index?'page':undefined} onClick={()=>turn(index-current)}/>)}</div>
    <p className="reader-hint">{tr('Swipe right to turn forward · swipe left to go back','आगे जाने के लिए दाएँ और वापस जाने के लिए बाएँ स्वाइप करें')}</p>
  </section>;
}

export function PanelEditor({panel,index,art,previous,path,lang,format,attempts,disabled,generationDisabled,onGenerate,onSave,onRestore}) {
  const tr=(en,hi)=>lang==='hi'?hi:en;
  const [editing,setEditing]=useState(false);
  const [caption,setCaption]=useState(panel.caption);
  const [scene,setScene]=useState(panel.scene);
  return <article className="panel book-panel-editor">
    <h3>{tr('Scene','दृश्य')} {index+1}</h3>
    {editing?<><label>{tr('Exact transcript caption','सटीक कैप्शन')}<textarea value={caption} maxLength={format===BOOK_FORMAT?MAX_PANEL_CAPTION:500} onChange={e=>setCaption(e.target.value)}/></label><label>{tr('Illustration notes','चित्र विवरण')}<textarea value={scene} maxLength={800} onChange={e=>setScene(e.target.value)}/></label>
      <button className="secondary-action" disabled={disabled} onClick={async()=>{if(await onSave(index,caption,scene))setEditing(false);}}>{tr('Save panel','चित्र सहेजें')}</button>
      <button className="secondary-action" disabled={disabled} onClick={()=>setEditing(false)}>{tr('Cancel','रद्द करें')}</button></>:<>
      <p>{panel.caption}</p><div className="clip-actions"><button className="secondary-action" disabled={disabled} onClick={()=>{setCaption(panel.caption);setScene(panel.scene);setEditing(true);}}>{tr('Edit panel','चित्र बदलें')}</button>
      <button className="primary" disabled={disabled||generationDisabled||attempts>=3} onClick={()=>onGenerate(index,!!art)}>{art?tr('Redraw panel','चित्र फिर बनाएँ'):tr('Generate panel','चित्र बनाएँ')}</button></div>{previous&&art&&<details className="art-comparison"><summary>{tr('Compare current and previous','मौजूदा और पिछले चित्र की तुलना करें')}</summary><div className="comparison-grid"><figure><img src={'/api'+path+'/comic/art/'+index+'?v='+art.version} alt={tr('Current','मौजूदा')}/><figcaption>{tr('Current','मौजूदा')}</figcaption></figure><figure><img src={'/api'+path+'/comic/previous/'+index+'?v='+previous.version} alt={tr('Previous','पिछला')}/><figcaption>{tr('Previous','पिछला')}</figcaption></figure></div><button className="secondary-action" disabled={disabled} onClick={()=>onRestore(index)}>{tr('Restore previous illustration','पिछला चित्र वापस लाएँ')}</button></details>}</>}
  </article>;
}
