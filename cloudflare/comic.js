import { factoryComicStyle } from './comicFactory.js';
export const BOOK_FORMAT = 'a5-v2';
export const MAX_PANELS = 8;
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

export function imagePrompt(board, panel, details, index, references) {
  const cast = details.characters.map((person, i) => {
    const fields = CHARACTER_FIELDS.filter(key => person[key]).map(key => key + ': ' + person[key]);
    return fields.length ? 'Character ' + (i + 1) + ': ' + fields.join(', ') : '';
  }).filter(Boolean);
  const context = board.panels.map((item, i) => (i + 1) + '. ' + (item.scene || item.caption)).join('\n');
  const referenceText = references.map((ref, i) => 'Image ' + i + ': ' + ref.label).join('; ');
  return [
    factoryComicStyle,
    'Realistic anatomy, natural skin tones, clothing and environment, detailed expressive faces, believable lighting and anatomy, full-color editorial ink and paint. No orange tint. No words, letters, speech balloons, borders or QR. Illustrate only the current approved event; do not add events, people or dialogue. If details are unspecified, leave them visually ambiguous. Maintain character identity, clothing and visual style only. Completely change background, setting, action and camera composition to match the current scene. Never copy the reference composition.',
    'Current scene ' + (index + 1) + ': ' + panel.scene,
    'Exact source caption: ' + panel.caption,
    cast.join('; '), details.place && 'Place: ' + details.place, details.period && 'Time period: ' + details.period,
    referenceText && 'Reference roles: ' + referenceText,
    'Other approved scenes for continuity only: ' + context.slice(0, 900),
  ].filter(Boolean).join('\n').slice(0, 3900);
}

export function characterReferencePrompt(details, board) {
  const cast=details.characters.map((person,i)=>'Person '+(i+1)+': '+CHARACTER_FIELDS.filter(key=>person[key]).map(key=>key+': '+person[key]).join(', ')).join('; ');
  return 'Create a full-color realistic editorial graphic novel character reference sheet. Show the story participants individually standing side by side against a plain neutral white background, full faces visible, consistent linework, no props, no environment, no words, no labels. Natural skin tones and clothing. The reference is for identity and style only. Use only supplied character traits, visually neutral where unspecified. '+(cast||'Participants mentioned in the approved memory: '+board.panels[0].caption);
}


/** SDXL uses short CLIP input sequences. Put the actual event and cast before style. */
export function sdxlPanelPrompts(panel,details) {
  const compact=(text,limit)=>text.trim().split(/\s+/).slice(0,limit).join(' ');
  const cast=details.characters.map(person=>[person.name,person.gender,person.age&&person.age+' years old',person.appearance,person.clothing].filter(Boolean).join(', ')).filter(Boolean).join('; ');
  const scene=compact(panel.scene||panel.caption,29);
  const characters=compact(cast,24);
  const setting=[details.place&&compact(details.place,5),details.period&&compact(details.period,4)].filter(Boolean).join(', ');
  const exactEvent=panel.caption!==panel.scene&&/^[\x20-\x7e]+$/.test(panel.caption||'')?compact(panel.caption,12):'';
  return {
    prompt:[scene,setting,characters&&'Characters: '+characters,'full-color natural comic illustration, inked linework'].filter(Boolean).join('. '),
    prompt2:[characters&&'Characters: '+characters,scene,exactEvent,'realistic graphic novel, natural colors, no text'].filter(Boolean).join('. '),
  };
}
