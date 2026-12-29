import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
const sid='1'.repeat(32),clip='2'.repeat(8)+'-2222-4222-8222-'+'2'.repeat(12),question='q1';
const captions=[
  'We met at the park gate.','We bought two cups of tea.','We sat beneath a neem tree.','We watched a kite overhead.',
  'Meera spotted a small turtle.','We walked around the pond.','We crossed the wooden bridge.','We found a bench by the water.',
  'Clouds gathered in the west.','The first drops hit the pond.','We hurried to the gazebo.','We finished our tea inside.',
  'We listened to rain on the roof.','The rain eased before sunset.','We watched a rainbow appear.','We took a photo of the sky.',
  'We returned to the front gate.','We stopped for fresh samosas.','We walked toward home.','We planned another park visit.',
];
const hindiCaptions=[
  'हम पार्क के गेट पर मिले।','हमने दो कप चाय ली।','हम नीम के पेड़ के नीचे बैठे।','हमने ऊपर एक पतंग देखी।',
  'मीरा ने एक छोटा कछुआ देखा।','हम तालाब के चारों ओर चले।','हमने लकड़ी का पुल पार किया।','पानी के पास एक बेंच मिली।',
  'पश्चिम में बादल छा गए।','पहली बूँदें तालाब में गिरीं।','हम दौड़कर मंडप में पहुँचे।','हमने अंदर चाय खत्म की।',
  'हमने छत पर बारिश की आवाज़ सुनी।','सूर्यास्त से पहले बारिश थम गई।','हमने इंद्रधनुष देखा।','हमने आसमान की तस्वीर ली।',
  'हम मुख्य गेट पर लौट आए।','हम गरम समोसे लेने रुके।','हम घर की ओर चल पड़े।','हमने फिर पार्क आने की योजना बनाई।',
];
const original=captions.join(' ');

async function fixture(page,{completed=false}={}){
  let transcript=original,asked=completed,answered=completed,board=null,details={characters:[],place:'',period:''},published=false,paused=false;
  const art=captions.map(()=>null),previous=captions.map(()=>null),counts=captions.map(()=>0);
  const questions=()=>asked?[{id:question,position:0,question:'What did you see?',language:'en',start_position:1,status:answered?'skipped':'pending',has_audio:false}]:[];
  const recording=()=>({id:clip,position:0,duration_ms:2000,question_id:null,transcript_raw:original,transcript_edited:transcript,partial_transcript:transcript,clip_ids:[clip],pending_clips:[]});
  const format=()=>({title:'A day at the park',revision:'1',approved:false,format:'a5-v3',generation_mode:'sarvam',panels:captions.map(caption=>{
    const start=original.indexOf(caption);
    return {clip_id:clip,caption,scene:caption,source_start:start,source_end:start+caption.length};
  })});
  const comic=()=>({...board,panel_art:art,panel_previous:previous,panel_attempts:counts,art_ready:art.every(Boolean),provider_ready:true,image_provider:'workers-ai-flux',translation_ready:true,translation_languages:{'hi-IN':'Hindi'},translations:[{language:'hi-IN',title:'पार्क में एक दिन',captions:hindiCaptions}],token:published?'a'.repeat(64):null,listen_url:published?'http://127.0.0.1:4175/listen/'+'a'.repeat(64):null});
  await page.route('**/api/**',async route=>{
    const {pathname}=new URL(route.request().url()); const method=route.request().method(),data=route.request().postDataJSON?.()||{};
    const reply=(value,status=200)=>route.fulfill({status,json:{ok:status<400,...(status<400?{data:value}:{error:value})}});
    if(pathname==='/api/session')return reply({csrf:'test-csrf'});
    if(pathname==='/api/config')return reply({turnstile_required:false});
    if(pathname==='/api/stories'&&method==='POST')return reply({id:sid},201);
    const path=pathname.replace('/api/stories/'+sid,'');
    if(path==='')return reply({id:sid,clips:[recording()],recordings:[recording()]});
    if(path==='/followups')return reply(questions());
    if(path==='/followup'){asked=true;return reply(questions()[0]);}
    if(path==='/followups/'+question+'/voice')return reply('Sarvam is temporarily unavailable.',502);
    if(path==='/followups/'+question&&method==='PATCH'){answered=true;return reply(questions());}
    if(path.startsWith('/recordings/')&&method==='PATCH'){transcript=data.transcript;board=null;return reply(recording());}
    if(path.endsWith('/audio'))return route.fulfill({status:404,body:''});
    if(path==='/details'){if(method==='PUT')details=data;return reply({details,photos:{}});}
    if(path==='/storyboard'){if(method==='POST')board=format();if(method==='PATCH')board={...board,...data};return reply(board);}
    if(path==='/approve'){
      if(data.panels[0].scene==='We boarded a spaceship.')return reply({scene_review:{flagged:[0]}});
      board={...board,...data,approved:true};return reply(board);
    }
    if(path==='/comic')return reply(comic());
    if(path==='/comic/generate'){
      const i=data.panel;
      if(i===10&&!paused){paused=true;return reply('The shared AI generation limit has been reached. Please try again later.',429);}
      if(art[i]&&!data.redraw)return reply('Client tried to regenerate a completed panel.',409);
      previous[i]=art[i];counts[i]++;art[i]={version:String(counts[i]),mime:'image/webp',attempts:counts[i]};return reply(comic());
    }
    if(path.startsWith('/comic/restore/')){const i=Number(path.split('/').pop());[art[i],previous[i]]=[previous[i],art[i]];return reply(comic());}
    if(path.startsWith('/comic/art/')||path.startsWith('/comic/previous/')){
      const directory=process.env.KISSA_TEST_ART_DIR;
      const index=Number(path.split('/').pop());
      return route.fulfill(directory?{contentType:'image/jpeg',body:await readFile(join(directory,`panel-${index%4+1}.jpg`))}:{contentType:'image/webp',body:await readFile(new URL('../public/kissa-hero.webp',import.meta.url))});
    }
    if(path==='/publish'){published=true;return reply(comic());}
    return reply('Unexpected fixture request',404);
  });
}

test('recording, automatic text follow-up, draft recovery, comparison, A5 PDF',async({page},testInfo)=>{
  await fixture(page);
  await page.goto('/start');await page.getByRole('checkbox').check();await page.getByRole('button',{name:'Save and continue'}).click();
  await expect(page.getByText('What did you see?')).toBeVisible();
  await expect(page.getByText('Question audio is unavailable.',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'Skip question'}).click();
  await expect(page.getByRole('button',{name:'Start recording'})).toBeEnabled();
  const editor=page.getByRole('textbox',{name:'Recording 1 transcript'});
  await editor.fill(original+' ');await expect(page.getByRole('button',{name:'Create storyboard'})).toBeDisabled();
  await page.reload();await expect(editor).toHaveValue(original+' ');
  await page.getByRole('button',{name:'Save transcript'}).click();
  await page.getByRole('button',{name:'Create storyboard'}).click();
  await page.getByRole('textbox',{name:'Book title'}).fill('A Park Memory');
  await page.reload();await expect(page.getByRole('textbox',{name:'Book title'})).toHaveValue('A Park Memory');
  await page.getByRole('button',{name:'Save storyboard draft'}).click();
  await page.getByLabel('Illustration notes').first().fill('We boarded a spaceship.');
  await page.getByRole('button',{name:'Bring your memory into your hands'}).click();
  await expect(page.getByRole('alert')).toContainText('Sarvam Prism flagged scenes');
  await expect(page.getByRole('heading',{name:'Your comic book'})).toHaveCount(0);
  await page.getByRole('button',{name:'Use transcript excerpt for this scene'}).click();
  await expect(page.getByLabel('Illustration notes').first()).toHaveValue(captions[0]);
  await page.getByRole('button',{name:'Bring your memory into your hands'}).click();
  await expect(page.getByRole('heading',{name:'Your comic book'})).toBeVisible();
  await page.getByRole('button',{name:'Generate comic illustrations'}).click();
  await expect(page.getByRole('alert')).toContainText('generation limit');
  await page.reload();
  await expect(page.getByText('10 of 20 illustrations ready.',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'Continue illustrating'}).click();
  await expect(page.getByRole('button',{name:'All panels ready'})).toBeVisible();
  await page.getByText('Refine individual panels').click();
  await page.getByRole('button',{name:'Redraw panel'}).first().click();
  await page.getByText('Compare current and previous').first().click();
  await expect(page.getByRole('button',{name:'Restore previous illustration'})).toBeVisible();
  await page.getByRole('button',{name:'Restore previous illustration'}).click();
  await page.getByRole('checkbox').check();await page.getByRole('button',{name:'Create listening QR'}).click();
  await page.locator('#comic-language').selectOption('hi-IN');
  const activePage=page.locator('.reader-sheet:not([hidden])');
  await expect(page.getByText('Page 1 of 7')).toBeVisible();
  for(let index=0;index<hindiCaptions.length;index+=4){
    await page.getByRole('button',{name:'Next page'}).click();
    await expect(activePage.locator('figcaption')).toHaveText(hindiCaptions.slice(index,index+4));
    await expect(activePage.getByRole('img')).toHaveCount(4);
  }
  await page.getByRole('button',{name:'Next page'}).click();
  await expect(activePage.getByRole('img',{name:'Original voice listening QR'})).toBeVisible();
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'Download PDF'}).click();
  const pdf=await download;await pdf.saveAs(testInfo.outputPath('hindi-comic.pdf'));
  const contents=await readFile(testInfo.outputPath('hindi-comic.pdf'));
  expect(contents.subarray(0,5).toString()).toBe('%PDF-');
  expect(contents.toString('latin1')).toMatch(/\/Count 7\b/);
  await page.setViewportSize({width:390,height:844});await expect(page.getByRole('heading',{name:'Your comic book'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('Hindi capacity error is localized',async({page})=>{
  await page.route('**/api/session',route=>route.fulfill({json:{ok:true,data:{csrf:'test-csrf'}}}));
  await page.route('**/api/config',route=>route.fulfill({json:{ok:true,data:{turnstile_required:false}}}));
  await page.route('**/api/stories',route=>route.fulfill({status:429,json:{ok:false,error:'Kissa’s shared story capacity has been reached.'}}));
  await page.goto('/start');await page.getByRole('button',{name:'हिंदी',exact:true}).click();await page.getByRole('checkbox').check();await page.getByRole('button',{name:'सहेजें और आगे बढ़ें'}).click();
  await expect(page.getByRole('alert')).toContainText('साझा कहानी क्षमता');
});

test('memory search ranks approved comics and clears back to the collection',async({page})=>{
  const stories=[
    {id:'a'.repeat(32),title:'Sunday Tea',created_at:'2026-12-20',comic_ready:true},
    {id:'b'.repeat(32),title:'Train Day',created_at:'2026-12-19',comic_ready:true},
  ];
  await page.route('**/api/session',route=>route.fulfill({json:{ok:true,data:{csrf:'fixture'}}}));
  await page.route('**/api/stories',route=>route.fulfill({json:{ok:true,data:stories}}));
  await page.route('**/api/stories/search',route=>{
    expect(route.request().postDataJSON()).toEqual({query:'wet journey'});
    return route.fulfill({json:{ok:true,data:[stories[1].id]}});
  });
  await page.goto('/memories');
  const query=page.getByRole('searchbox',{name:'Search your comics by memory'});
  await query.fill('wet journey');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await expect(page.getByRole('status')).toHaveText('Closest matches');
  await expect(page.getByRole('heading',{name:'Train Day'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Sunday Tea'})).toHaveCount(0);
  await page.getByRole('button',{name:'Clear search'}).click();
  await expect(page.getByRole('heading',{name:'Sunday Tea'})).toBeVisible();
});

test('Content Studio recap downloads a narrated video and retains the original QR link',async({page},testInfo)=>{
  const narrationFile=process.env.KISSA_RECAP_TEST_WAV;
  const listenToken='a'.repeat(64),caption=narrationFile?'We drank tea by the station. Then we took the train home.':'We watched the sunset.';
  const wave=Buffer.alloc(38444);
  wave.write('RIFF');wave.writeUInt32LE(38436,4);wave.write('WAVEfmt ',8);wave.writeUInt32LE(16,16);
  wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22);wave.writeUInt32LE(16000,24);wave.writeUInt32LE(32000,28);
  wave.writeUInt16LE(2,32);wave.writeUInt16LE(16,34);wave.write('data',36);wave.writeUInt32LE(38400,40);
  const sound=narrationFile?await readFile(narrationFile):wave;
  const cover=await readFile(process.env.KISSA_RECAP_TEST_ART||new URL('../public/kissa-hero.webp',import.meta.url));
  let polls=0,preparations=0;
  await page.route('**/api/**',route=>{
    const target=new URL(route.request().url()).pathname;
    const reply=data=>route.fulfill({json:{ok:true,data}});
    if(target==='/api/session')return reply({csrf:'fixture'});
    if(target.endsWith('/comic'))return reply({title:narrationFile?'Tea by the Station':'Sunset',revision:'1',format:'a5-v3',panels:[{caption}],panel_art:[{version:'test'}],art_ready:true,provider_ready:true,recap_languages:{'en-IN':'English','hi-IN':'Hindi','bn-IN':'Bengali'},recap_default_language:'en-IN',token:listenToken});
    if(target.endsWith('/comic/art/0'))return route.fulfill({body:cover,contentType:'image/webp'});
    if(target.endsWith('/recap')){
      preparations++;
      expect(route.request().postDataJSON()).toEqual({language:'bn-IN',consent:true});
      return reply({status:'pending',panels:[0]});
    }
    if(target.endsWith('/recap/status')){
      polls++;
      return reply({status:polls===1?'pending':'ready',panels:[0]});
    }
    if(target.endsWith('/recap/audio'))return route.fulfill({body:sound,contentType:'audio/wav'});
    return route.fulfill({status:404});
  });
  await page.goto('/comic/'+sid);
  await expect(page.getByRole('button',{name:'Prepare narration'})).toBeDisabled();
  await expect(page.getByLabel('Narration language')).toHaveValue('en-IN');
  await page.getByLabel('Narration language').selectOption('bn-IN');
  await page.getByRole('checkbox',{name:/send the recap text/}).check();
  await page.getByRole('button',{name:'Prepare narration'}).click();
  await page.getByRole('button',{name:'Create video'}).click();
  const downloadReady=page.waitForEvent('download');
  await page.getByRole('link',{name:'Download video'}).click();
  const download=await downloadReady;
  const saved=testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(saved);
  const bytes=await readFile(saved);
  expect(bytes.length).toBeGreaterThan(1000);
  expect(bytes.subarray(0,4).toString('hex')==='1a45dfa3'||bytes.subarray(4,8).toString()==='ftyp').toBeTruthy();
  expect(preparations).toBe(1);
  await expect(page.getByRole('link',{name:'Open listening page'})).toHaveAttribute('href','/listen/'+listenToken);
});

test('collection recovery and device revocation require session CSRF',async({page})=>{
  let restored=false,revoked=false;
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    const method=route.request().method();
    const reply=data=>route.fulfill({json:{ok:true,data}});
    if(path==='/api/stories')return reply([]);
    if(path==='/api/session')return reply({csrf:'test-csrf'});
    if(method==='POST')expect(route.request().headers()['x-kissa-csrf']).toBe('test-csrf');
    if(path==='/api/session/recovery')return reply({recovery_code:'a'.repeat(64)});
    if(path==='/api/session/recover'){
      expect(route.request().postDataJSON().code).toBe('a'.repeat(64));
      restored=true;return reply({recovery_code:'b'.repeat(64),csrf:'next-csrf'});
    }
    if(path==='/api/session/revoke'){revoked=true;return reply({csrf:'next-csrf'});}
    return route.fulfill({status:404,json:{ok:false,error:'Unknown fixture route'}});
  });
  page.on('dialog',dialog=>dialog.accept());
  await page.goto('/memories');
  await page.getByText('Collection access and recovery').click();
  await page.getByRole('button',{name:'Create recovery code'}).click();
  await expect(page.getByLabel('Recovery code',{exact:true})).toHaveValue('a'.repeat(64));
  await page.getByLabel('Restore an existing collection').fill('a'.repeat(64));
  await page.getByRole('button',{name:'Restore memories'}).click();
  await expect(page.getByLabel('Recovery code',{exact:true})).toHaveValue('b'.repeat(64));
  expect(restored).toBe(true);
  await page.getByRole('button',{name:'Disconnect other devices'}).click();
  await expect(page.getByText('Other sessions disconnected.')).toBeVisible();
  expect(revoked).toBe(true);
});
