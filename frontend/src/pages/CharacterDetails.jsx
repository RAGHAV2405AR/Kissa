import { useState } from 'react';
import { request } from '../api';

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

export default function CharacterDetails({path, value, photos, disabled, onSave, onPhotos, onError}) {
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  function update(index, field, text) {
    onSave({...value, characters:value.characters.map((person,i)=>i===index?{...person,[field]:text}:person)});
  }
  async function upload(index, file) {
    setBusy(true);
    try {
      await request(path+'/details',{method:'PUT',body:JSON.stringify(value)});
      onPhotos(await request(path+'/photo/'+index,{method:'PUT',headers:{'Content-Type':'image/jpeg','X-Photo-Consent':'yes'},body:await photoBlob(file)}));
    } catch(error) {onError(error.message);}
    finally {setBusy(false);}
  }
  async function remove(index) {
    setBusy(true);
    try {onPhotos(await request(path+'/photo/'+index,{method:'DELETE'}));}
    catch(error){onError(error.message);}
    finally{setBusy(false);}
  }
  return <section className="panel character-details">
    <h3>Who was there?</h3>
    <p>All details are optional. Add only what you remember and want illustrated.</p>
    <label>Place<input maxLength={240} value={value.place} disabled={disabled||busy} onChange={e=>onSave({...value,place:e.target.value})}/></label>
    <label>Time period<input maxLength={240} value={value.period} disabled={disabled||busy} onChange={e=>onSave({...value,period:e.target.value})}/></label>
    {value.characters.map((person,index)=><fieldset key={index} disabled={disabled||busy}>
      <legend>Character {index+1}</legend>
      <div className="character-fields">{fields.map(field=><label key={field}>{labels[field]}<input maxLength={240} value={person[field]||''} onChange={e=>update(index,field,e.target.value)}/></label>)}</div>
      {photos[index]?<p>Reference photo saved. <button type="button" className="secondary-action" onClick={()=>remove(index)}>Remove photo</button></p>:<label>Optional reference photo<input type="file" accept="image/jpeg,image/png,image/webp" disabled={!consent||disabled||busy} onChange={e=>{if(e.target.files[0])upload(index,e.target.files[0]);}}/></label>}
    </fieldset>)}
    {value.characters.length<4&&<button type="button" className="secondary-action" disabled={disabled||busy} onClick={()=>onSave({...value,characters:[...value.characters,{}]})}>Add character +</button>}
    {value.characters.length>0&&<label className="checkbox"><input type="checkbox" checked={consent} disabled={disabled||busy} onChange={e=>setConsent(e.target.checked)}/>I have permission from the people pictured to use their photos for AI illustrations.</label>}
  </section>;
}
