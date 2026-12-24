// Plain text from a resume file, read inside the extension (nothing is
// uploaded anywhere for this): PDF with pdf.js, Word .docx by unzipping it,
// .txt and .rtf directly. Old binary .doc files and scanned PDFs (pictures of
// text) have no readable text; the caller says so.
import * as pdfjs from 'pdfjs-dist/build/pdf.mjs';
import { unzipSync, strFromU8 } from 'fflate';

const MAX_CHARS = 60000;

pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('options/pdf.worker.min.mjs');

function tidy(text) {
  return String(text || '')
    .replace(/\r/g, '')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_CHARS);
}

async function pdfText(bytes) {
  const task = pdfjs.getDocument({
    data: bytes,
    isEvalSupported: false, // extension pages do not allow eval
    cMapUrl: chrome.runtime.getURL('options/cmaps/'),
    cMapPacked: true,
    useSystemFonts: false,
  });
  const doc = await task.promise;
  const pages = [];
  for (let i = 1; i <= Math.min(doc.numPages, 12); i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let line = '';
    const lines = [];
    let lastY = null;
    for (const item of content.items) {
      if (!('str' in item)) continue;
      const y = item.transform ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && line.trim()) {
        lines.push(line);
        line = '';
      }
      line += item.str + (item.hasEOL ? '\n' : '');
      if (item.str && !/\s$/.test(item.str) && !item.hasEOL) line += ' ';
      lastY = y;
    }
    if (line.trim()) lines.push(line);
    pages.push(lines.join('\n'));
  }
  try {
    await task.destroy();
  } catch {
    /* already closed */
  }
  return pages.join('\n\n');
}

const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeXml = (s) => s.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
  return XML_ENTITIES[e.toLowerCase()] || m;
});

function docxText(bytes) {
  const files = unzipSync(bytes, { filter: (f) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(f.name) });
  const order = Object.keys(files).sort((a, b) => (a.includes('document') ? -1 : 1) - (b.includes('document') ? -1 : 1));
  const out = [];
  for (const name of order) {
    const xml = strFromU8(files[name]);
    const paras = xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || [];
    for (const p of paras) {
      const text = p
        .replace(/<w:tab\/>/g, '<w:t>\t</w:t>')
        .replace(/<w:br[^>]*\/>/g, '<w:t>\n</w:t>')
        .match(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g);
      if (text) out.push(decodeXml(text.map((t) => t.replace(/<[^>]+>/g, '')).join('')));
    }
  }
  return out.join('\n');
}

function rtfText(bytes) {
  return new TextDecoder('latin1')
    .decode(bytes)
    .replace(/\\par[d]?/g, '\n')
    .replace(/\{\\[^{}]*\}|\\[a-z]+-?\d* ?|[{}]/gi, '');
}

/** Returns { text, kind } or throws an Error with a message for the person. */
export async function readResumeText(bytes, fileName) {
  const ext = String(fileName).toLowerCase().split('.').pop();
  let text = '';
  if (ext === 'pdf') text = await pdfText(bytes);
  else if (ext === 'docx') text = docxText(bytes);
  else if (ext === 'txt') text = new TextDecoder().decode(bytes);
  else if (ext === 'rtf') text = rtfText(bytes);
  else throw new Error('This file type cannot be read. Save your resume as PDF or .docx');
  text = tidy(text);
  if (text.replace(/\s/g, '').length < 40) {
    throw new Error(ext === 'pdf' ? 'This PDF has no text in it (it may be a scan or picture). Export your resume from Word or Google Docs as PDF and upload that' : 'No text was found in this file');
  }
  return { text, kind: ext };
}
