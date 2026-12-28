import { factoryComicStyle } from './comicFactory.js';
export const CHARACTER_FIELDS = ['name', 'relationship', 'age', 'gender', 'appearance', 'clothing'];

export function bookDetails(input = {}) {
  const value = field => {
    if (typeof field !== 'string' || field.length > 240) throw new Error('Invalid character or setting details.');
    return field.trim();
  };
  if (!Array.isArray(input.characters) || input.characters.length > 4) throw new Error('Provide up to four characters.');
  return {
    characters: input.characters.map(person => Object.fromEntries(CHARACTER_FIELDS.map(key => [key, value(person[key] ?? '')]))),
    place: value(input.place ?? ''),
    period: value(input.period ?? ''),
  };
}

function sceneCharacters(panel, details) {
  const words=text=>String(text||'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)?.join(' ')||'';
  const scene=' '+words(panel.caption+' '+panel.scene)+' ';
  return details.characters.filter(person=>{
    const name=words(person.name);
    return name&&scene.includes(' '+name+' ');
  });
}

export function imagePrompt(panel, details, index, references) {
  const cast = sceneCharacters(panel,details).map((person, i) => {
    const fields = CHARACTER_FIELDS.filter(key => person[key]).map(key => key + ': ' + person[key]);
    return fields.length ? 'Character ' + (i + 1) + ': ' + fields.join(', ') : '';
  }).filter(Boolean);
  const referenceText = references.map((ref, i) => 'Image ' + i + ': ' + ref.label).join('; ');
  return [
    'Exact source caption for scene ' + (index + 1) + ': ' + panel.caption,
    'Illustration direction for this scene: ' + panel.scene,
    factoryComicStyle,
    'Show only the participants and action of this scene. Use references only for the identity and clothing of participants present in this scene. Preserve known outfits unless the scene explicitly depicts a change. Do not copy a reference setting or pose. Keep unspecified details ambiguous. Natural skin tones and lighting, no text, speech bubbles, or QR.',
    cast.join('; '), details.place && 'Overall setting, when relevant to this scene: ' + details.place, details.period && 'Time period: ' + details.period,
    referenceText && 'Reference roles: ' + referenceText,
  ].filter(Boolean).join('\n').slice(0, 3900);
}

export function characterReferencePrompt(details, board) {
  const cast=details.characters.map((person,i)=>'Person '+(i+1)+': '+CHARACTER_FIELDS.filter(key=>person[key]).map(key=>key+': '+person[key]).join(', ')).join('; ');
  return 'Create a full-color realistic editorial graphic novel character reference sheet. Show the story participants individually standing side by side against a plain neutral white background, full faces visible, consistent linework, no props, no environment, no words, no labels. Natural skin tones and clothing. The reference is for identity and style only. Use only supplied character traits, visually neutral where unspecified. '+(cast||'Participants mentioned in the approved memory: '+board.panels[0].caption);
}


/** SDXL uses short CLIP input sequences. Put the actual event and cast before style. */
export function sdxlPanelPrompts(panel,details) {
  const compact=(text,limit)=>text.trim().split(/\s+/).slice(0,limit).join(' ');
  const cast=sceneCharacters(panel,details).map(person=>[person.name,person.clothing,person.appearance,person.gender,person.age&&person.age+' years old'].filter(Boolean).join(', ')).join('; ');
  const scene=compact(panel.scene||panel.caption,24);
  const characters=compact(cast,20);
  const setting=[details.place&&compact(details.place,5),details.period&&compact(details.period,4)].filter(Boolean).join(', ');
  const exactEvent=panel.caption!==panel.scene?compact(panel.caption,18):'';
  return {
    prompt:[scene,characters&&'Characters: '+characters,setting,'one full-frame comic illustration, natural colors, inked linework'].filter(Boolean).join('. '),
    prompt2:[exactEvent,characters&&'Characters wearing: '+characters,scene,'realistic graphic novel, natural colors, no text'].filter(Boolean).join('. '),
  };
}
