/** Extract the browser-shaped page at a fixed print size and add a searchable text layer. */
let fontPromise;
async function registerFont(pdf) {
  fontPromise ||= fetch('/fonts/Mukta-Regular.ttf').then(async response => {
    if (!response.ok) throw new Error('PDF font unavailable');
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    return btoa(binary);
  }).catch(error => { fontPromise = null; throw error; });
  pdf.addFileToVFS('Mukta-Regular.ttf', await fontPromise);
  pdf.addFont('Mukta-Regular.ttf', 'Mukta', 'normal');
  pdf.setFont('Mukta');
}

// Browser shaping is preserved in the page image. An invisible Unicode layer enables search/copy.
function textLayer(pdf, element, x, y, scale) {
  const origin = element.getBoundingClientRect();
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!node.textContent.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rect = range.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const style = getComputedStyle(node.parentElement);
    const fontSize = Math.max(4, parseFloat(style.fontSize) * scale * 72 / 25.4);
    pdf.setFontSize(fontSize);
    const text = node.textContent.trim();
    // ActualText preserves the underlying Unicode for PDF readers even when a font lacks a script.
    const unicode = 'FEFF' + Array.from({ length: text.length }, (_, index) => text.charCodeAt(index).toString(16).padStart(4, '0')).join('');
    pdf.internal.write(`/Span << /ActualText <${unicode}> >> BDC`);
    const lines = pdf.splitTextToSize(text, Math.max(1, rect.width * scale));
    pdf.text(lines, x + (rect.left - origin.left) * scale, y + (rect.top - origin.top) * scale + fontSize * 25.4 / 72, { renderingMode: 'invisible' });
    pdf.internal.write('EMC');
  }
}

// html2canvas does not consistently honour object-fit. Size the original pixels explicitly.
function containIllustrations(page) {
  for (const image of page.querySelectorAll('.comic-frame img,.book-cover-art')) {
    const slot = image.getBoundingClientRect();
    if (!slot.width || !slot.height || !image.naturalWidth || !image.naturalHeight) continue;
    const factor = Math.min(slot.width / image.naturalWidth, slot.height / image.naturalHeight);
    const frame = document.createElement('div');
    frame.style.cssText = `width:${slot.width}px;height:${slot.height}px;flex:0 0 ${slot.height}px;min-height:0;display:grid;place-items:center;align-self:center;overflow:hidden;`;
    image.replaceWith(frame);
    Object.assign(image.style, { width: `${image.naturalWidth * factor}px`, height: `${image.naturalHeight * factor}px`, flex:'none', minHeight:'0', objectFit:'contain' });
    frame.append(image);
  }
}

export async function exportComicPdf({ paper, modern, title, language, filename }) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
  await document.fonts.ready;
  const pdf = new jsPDF({ unit: 'mm', format: modern ? 'a5' : 'a4', compress: true });
  await registerFont(pdf);
  pdf.setProperties({ title, subject: 'Kissa illustrated memory', creator: 'Kissa', keywords: language || 'original' });
  const sourcePages = modern ? [...paper.querySelectorAll('.book-page')] : [paper];
  if (!sourcePages.length) throw new Error('No comic pages to export');
  const width = modern ? 560 : 794;
  const capture = document.createElement('div');
  capture.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;background:#fffaf5;container-type:inline-size;`;
  document.body.append(capture);
  try {
    for (const [index, page] of sourcePages.entries()) {
      const clone = page.cloneNode(true);
      Object.assign(clone.style, { width: `${width}px`, maxWidth: 'none', minHeight: modern ? '794px' : '0', boxShadow: 'none', containerType: 'inline-size' });
      capture.replaceChildren(clone);
      await Promise.all([...clone.querySelectorAll('img')].map(image => image.decode()));
      if (modern) containIllustrations(clone);
      const bounds = clone.getBoundingClientRect();
      const canvas = await html2canvas(clone, { scale: 3.2, backgroundColor: '#fffaf5', width, height: Math.ceil(bounds.height) });
      if (index) pdf.addPage(modern ? 'a5' : 'a4');
      const pageWidth = pdf.internal.pageSize.getWidth(), pageHeight = pdf.internal.pageSize.getHeight();
      const margin = modern ? 0 : 10;
      const scale = Math.min((pageWidth - margin * 2) / bounds.width, (pageHeight - margin * 2) / bounds.height);
      const imageWidth = bounds.width * scale, imageHeight = bounds.height * scale;
      const x = (pageWidth - imageWidth) / 2, y = (pageHeight - imageHeight) / 2;
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', x, y, imageWidth, imageHeight, undefined, 'FAST');
      textLayer(pdf, clone, x, y, scale);
    }
    pdf.save(filename);
  } finally { capture.remove(); }
}
