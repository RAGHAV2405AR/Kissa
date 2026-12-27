import { useState } from 'react';
import { request, messageFor } from '../api';

const fields = ['name', 'relationship', 'age', 'gender', 'appearance', 'clothing'];
const labels = {name:'Name',relationship:'Relationship',age:'Age at the time',gender:'Gender',appearance:'Appearance',clothing:'Clothing'};

async function photoBlob(file) {
  if (!file || file.size > 15 * 1024 * 1024) throw new Error('Choose a photo under 15 MB.');
  const image = await createImageBitmap(file);
  const ratio = Math.min(1, 480 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * ratio));
  canvas.height = Math.max(1, Math.round(image.height * ratio));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not prepare photo.')), 'image/jpeg', .87));
}

export default function CharacterDetails({path, value, photos, disabled, onSave, onPhotos, onError, lang, approved}) {
  const tr=(en,hi)=>lang==='hi'?hi:en;
  const hindi={name:'नाम',relationship:'रिश्ता',age:'उस समय की उम्र',gender:'लिंग',appearance:'रूप-रंग',clothing:'कपड़े'};
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  function update(index, field, text) {
    onSave({...value, characters:value.characters.map((person,i)=>i===index?{...person,[field]:text}:person)});
  }
  function confirmChange(){return !approved||window.confirm(tr('Changing reference photos requires new artwork. Previously published listening links stay valid. Continue?','संदर्भ फोटो बदलने पर नए चित्र बनाने होंगे। पुराने प्रकाशित सुनने के लिंक चलते रहेंगे। जारी रखें?'));}
  async function upload(index, file) {
    if(!confirmChange())return;
    setBusy(true);
    try {
      await request(path+'/details',{method:'PUT',body:JSON.stringify({...value,confirm_invalidate:!!approved})});
      onPhotos(await request(path+'/photo/'+index,{method:'PUT',headers:{'Content-Type':'image/jpeg','X-Photo-Consent':'yes','X-Confirm-Invalidate':approved?'yes':'no'},body:await photoBlob(file)}));
    } catch(error) {onError(messageFor(error,lang));}
    finally {setBusy(false);}
  }
  async function remove(index) {
    if(!confirmChange())return;
    setBusy(true);
    try {onPhotos(await request(path+'/photo/'+index,{method:'DELETE',headers:{'X-Confirm-Invalidate':approved?'yes':'no'}}));}
    catch(error){onError(messageFor(error,lang));}
    finally{setBusy(false);}
  }
  return <section className="panel character-details">
    <h3>{tr('Who was there?','वहाँ कौन था?')}</h3>
    <p>{tr('All details are optional. Add only what you remember and want illustrated.','सभी विवरण वैकल्पिक हैं। केवल याद के अनुसार विवरण जोड़ें।')}</p>
    <label>{tr('Place','स्थान')}<input maxLength={240} value={value.place} disabled={disabled||busy} onChange={e=>onSave({...value,place:e.target.value})}/></label>
    <label>{tr('Time period','समय काल')}<input maxLength={240} value={value.period} disabled={disabled||busy} onChange={e=>onSave({...value,period:e.target.value})}/></label>
    {value.characters.map((person,index)=><fieldset key={index} disabled={disabled||busy}>
      <legend>{tr('Character','चरित्र')} {index+1}</legend>
      <div className="character-fields">{fields.map(field=><label key={field}>{lang==='hi'?hindi[field]:labels[field]}<input maxLength={240} value={person[field]||''} onChange={e=>update(index,field,e.target.value)}/></label>)}</div>
      {photos[index]?<p>{tr('Reference photo saved.','संदर्भ फोटो सहेजी गई।')} <button type="button" className="secondary-action" onClick={()=>remove(index)}>{tr('Remove photo','फोटो हटाएँ')}</button></p>:<label>{tr('Optional reference photo','वैकल्पिक संदर्भ फोटो')}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={!consent||disabled||busy} onChange={e=>{if(e.target.files[0])upload(index,e.target.files[0]);}}/></label>}
    </fieldset>)}
    {value.characters.length<4&&<button type="button" className="secondary-action" disabled={disabled||busy} onClick={()=>onSave({...value,characters:[...value.characters,{}]})}>{tr('Add character +','चरित्र जोड़ें +')}</button>}
    {value.characters.length>0&&<label className="checkbox"><input type="checkbox" checked={consent} disabled={disabled||busy} onChange={e=>setConsent(e.target.checked)}/>{tr('I have permission from the people pictured to use their photos for AI illustrations.','चित्रित लोगों ने एआई चित्रों के लिए अपनी फोटो उपयोग करने की अनुमति दी है।')}</label>}
  </section>;
}
