"""Verify the fictional browser test export without contacting any AI provider."""
from pathlib import Path
from pypdf import PdfReader

pdf = next(Path('frontend/test-results').rglob('hindi-comic.pdf'))
reader = PdfReader(pdf)
assert len(reader.pages) == 3, 'Expected cover, story page, voice page'
for page in reader.pages:
    assert abs(float(page.mediabox.width) - 419.53) < 1
    assert abs(float(page.mediabox.height) - 595.28) < 1
    assert len(page.images) > 0, 'Missing illustrated page'
text = ' '.join(' '.join(page.extract_text().split()) for page in reader.pages)
assert '\u092a\u093e\u0930\u094d\u0915 \u092e\u0947\u0902 \u090f\u0915 \u0926\u093f\u0928' in text, 'Hindi title missing from text layer'
assert '\u0939\u092e \u092a\u093e\u0930\u094d\u0915 \u0917\u090f\u0964' in text, 'Hindi caption missing from text layer'
assert '\u092f\u093e\u0926 \u0938\u0941\u0928\u0947\u0902\u0964' in text, 'Voice page text missing'
print('Three illustrated A5 pages and selectable Hindi text verified.')
