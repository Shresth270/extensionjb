// Test helpers: the mock career portal, the React fixture page and a Chrome
// with the unpacked extension (dist/) loaded. Fictional data only.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..', '..');
const { chromium } = require(path.join(ROOT, 'backend', 'node_modules', 'playwright'));
const { start: startPortal } = require(path.join(ROOT, 'mock-portal', 'server'));
const { PROFILE, samplePdf } = require(path.join(ROOT, 'backend', 'tests', 'helpers', 'fixtures'));

const DIST = path.join(__dirname, '..', 'dist');
const { zipSync, strToU8 } = require('fflate');

// A fictional student's resume, as a real PDF (printed by Chrome) and .docx.
const RESUME_LINES = [
  'Riya Kapoor',
  'riya.kapoor@example.com | +91 90000 00002 | github.com/riya-kapoor-example',
  'Education',
  'B.Tech in Information Technology, Example Institute of Technology, 2023 - 2027. CGPA: 8.9. No active backlogs.',
  'Experience',
  'Software Engineering Intern, Sample Labs, Pune (May 2025 - July 2025). Built React dashboards.',
  'Skills',
  'Skills: React (2 years), Node.js, MongoDB',
];
const RESUME_TEXT = RESUME_LINES.join('\n');

async function makeResumePdf(context) {
  const p = await context.newPage();
  await p.setContent(`<html><body style="font-family:Arial;font-size:13px">${RESUME_LINES.map((l, i) => (i === 0 ? `<h1>${l}</h1>` : /^(Education|Experience|Skills)$/.test(l) ? `<h2>${l}</h2>` : `<p>${l}</p>`)).join('')}</body></html>`);
  const buf = await p.pdf({ format: 'A4' });
  await p.close();
  return buf;
}

function makeDocx(lines = RESUME_LINES) {
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const body = lines.map((l) => `<w:p><w:r><w:t xml:space="preserve">${esc(l)}</w:t></w:r></w:p>`).join('');
  return Buffer.from(
    zipSync({
      '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
      '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
      'word/document.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`),
    })
  );
}

// Pages copying the common resume-upload styles. Each prints what it got.
const UPLOAD_PAGES = {
  dynamic: `<h1>Apply</h1><h3>Resume/CV *</h3><button id="up" type="button">Upload Resume</button><div id="st"></div>
<script>document.getElementById('up').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.pdf,.docx';
  i.onchange = () => { document.getElementById('st').textContent = 'Uploaded: ' + i.files[0].name; }; i.click(); };</script>`,
  modal: `<form id="app"><h1>Apply</h1>
<div class="field"><label for="fn">First Name *</label><input id="fn" required></div>
<div class="field"><label for="ln">Last Name *</label><input id="ln" required></div>
<div class="field"><label for="em">Email *</label><input id="em" type="email" required></div>
<div class="field"><label for="ph">Phone Number *</label><input id="ph" type="tel" required></div>
<h3>Resume</h3><a href="#" id="openUp">Upload a Resume</a><div id="resumeName"></div>
<button type="submit">Submit</button></form>
<div id="dlg" role="dialog" style="display:none;border:1px solid #888;padding:10px"><h4>Upload your resume</h4><input type="file" id="f"><button type="button" id="doUpload">Upload</button><button type="button" id="cancel">Cancel</button></div>
<script>
openUp.onclick = (e) => { e.preventDefault(); dlg.style.display = 'block'; };
doUpload.onclick = () => { if (f.files[0]) { resumeName.textContent = 'Attached: ' + f.files[0].name; dlg.style.display = 'none'; } };
cancel.onclick = () => { dlg.style.display = 'none'; };
app.onsubmit = (e) => { e.preventDefault(); document.title = 'SUBMITTED'; };
</script>`,
  drop: `<h1>Apply</h1><h3>Resume</h3><div id="zone" style="border:2px dashed #888;padding:24px">Drag and drop your resume here</div><div id="st"></div>
<script>zone.addEventListener('dragover', (e) => e.preventDefault()); zone.addEventListener('drop', (e) => { e.preventDefault(); st.textContent = 'Received ' + e.dataTransfer.files[0].name; });</script>`,
  shadow: `<h1>Apply</h1><h3>Resume/CV</h3><resume-upload></resume-upload><div id="st"></div>
<script>customElements.define('resume-upload', class extends HTMLElement { connectedCallback() { const r = this.attachShadow({ mode: 'open' });
  r.innerHTML = '<label>Attach resume <input type="file" accept=".pdf"></label>';
  r.querySelector('input').addEventListener('change', (e) => { document.getElementById('st').textContent = 'Got ' + e.target.files[0].name; }); } });</script>`,
  wrongtype: `<h1>Apply</h1><h3>Resume</h3><input type="file" id="rf" accept=".docx">`,
};

const TEST_PROFILE = {
  ...PROFILE,
  contact: { ...PROFILE.contact, email: 'asha.verma@example.com', linkedinUrl: 'https://www.linkedin.com/in/asha-verma-example', githubUrl: 'https://github.com/asha-verma-example', portfolioUrl: 'https://asha.example.dev' },
  address: { ...PROFILE.address, line1: '12 Example Lane' },
  education: { college: 'Example Institute of Technology', degree: 'B.Tech', branch: 'Information Technology', cgpa: '8.6', graduationDate: '2027-05', class12: '92%', class10: '95%' },
  skills: ['Node.js', 'Express', 'MongoDB', 'React'],
};
TEST_PROFILE.address.city = 'Vellore';
TEST_PROFILE.address.state = 'Tamil Nadu';

function resumeDoc() {
  const buf = samplePdf();
  return { name: 'Asha_Verma_Resume.pdf', mimeType: 'application/pdf', size: buf.length, dataBase64: buf.toString('base64') };
}

async function bundle(file) {
  const out = await esbuild.build({
    entryPoints: [path.join(__dirname, 'fixtures', file)],
    bundle: true,
    write: false,
    format: 'iife',
    jsx: 'automatic',
    nodePaths: [path.join(__dirname, '..', 'node_modules'), path.join(ROOT, 'frontend', 'node_modules')],
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
  });
  return out.outputFiles[0].text;
}

const page = (title, script, extraCss = '') => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<meta property="og:site_name" content="Acme Robotics">
<style>body{font-family:sans-serif;max-width:760px;margin:20px auto}.field{margin:12px 0;display:flex;flex-direction:column;gap:4px}input,select,textarea,button{padding:6px;font:inherit}${extraCss}</style>
</head><body><div id="root"></div><script src="${script}"></script></body></html>`;

const LAB_CSS = `.mui-select,.sapMSlt{border:1px solid #888;min-height:30px;padding:4px 8px;cursor:pointer}.menu,[role=listbox]{background:#fff;border:1px solid #888;list-style:none;margin:0;padding:0;z-index:5}
[role=option]{padding:6px 10px;cursor:pointer}.pill{display:inline-block;border:1px solid #888;padding:4px 14px;margin-right:6px;cursor:pointer}.pill[aria-checked=true]{background:#2563eb;color:#fff}
button[aria-pressed=true]{background:#2563eb;color:#fff}.dropzone{border:2px dashed #999;padding:18px;cursor:pointer}.opts{display:flex;gap:6px;align-items:center}`;

async function fixtureServer() {
  const [quick, lab] = await Promise.all([bundle('quick-apply.jsx'), bundle('widgets-lab.jsx')]);
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/embed?')) {
      // A careers page that shows the application form from another origin in an iframe.
      const src = new URL(req.url, 'http://x').searchParams.get('src');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(`<!doctype html><html><head><meta charset="utf-8"><title>Careers — Acme Robotics</title></head><body><h1>Apply</h1><iframe id="form" src="${src.replace(/"/g, '')}" style="width:900px;height:700px"></iframe></body></html>`);
    }
    if (req.url.startsWith('/upload/')) {
      const kind = req.url.split('/')[2];
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(`<!doctype html><html><head><meta charset="utf-8"><title>Apply — Acme Robotics</title></head><body>${UPLOAD_PAGES[kind] || 'unknown'}</body></html>`);
    }
    if (req.url.startsWith('/app.js') || req.url.startsWith('/lab.js')) {
      res.writeHead(200, { 'content-type': 'text/javascript' });
      return res.end(req.url.startsWith('/lab.js') ? lab : quick);
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    // A copy of a Google Form's structure (roles, labels, pop-ups)
    if (req.url.startsWith('/gform')) return res.end(fs.readFileSync(path.join(__dirname, 'fixtures', 'gform.html')));
    // A careers application page with Material-style selects, an upload menu and a skills chips box
    if (req.url.startsWith('/careers')) return res.end(fs.readFileSync(path.join(__dirname, 'fixtures', 'careers.html')));
    if (req.url.startsWith('/lab')) return res.end(page('Apply — Acme Robotics', '/lab.js', LAB_CSS));
    return res.end(page('Apply — Acme Robotics', '/app.js'));
  });
  // A file picker on another origin, shown in a frame (like Google's picker).
  const picker = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(path.join(__dirname, 'fixtures', 'picker.html')));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  await new Promise((r) => picker.listen(0, r)); // all addresses: localhost may be ::1
  const url = `http://127.0.0.1:${server.address().port}`;
  // localhost is another origin than 127.0.0.1
  const pickerUrl = `http://localhost:${picker.address().port}`;
  return {
    server: { close: () => (server.close(), picker.close()) },
    url,
    pickerUrl,
    gformUrl: (mode = 'static', start = 'upload') =>
      mode === 'inpage' ? `${url}/gform?picker=inpage` : `${url}/gform?picker=${encodeURIComponent(`${pickerUrl}/picker?mode=${mode}&start=${start}`)}`,
  };
}

// Create a portal account the way a person would (register → passcode).
async function portalSession(baseUrl) {
  const first = await fetch(`${baseUrl}/careers/register`);
  const sid = (first.headers.get('set-cookie') || '').match(/mp_sid=([a-f0-9]+)/)[1];
  const cookie = `mp_sid=${sid}`;
  const form = (o) => new URLSearchParams(o).toString();
  const email = `asha.${Date.now()}@example.com`;
  const headers = { cookie, 'content-type': 'application/x-www-form-urlencoded' };
  await fetch(`${baseUrl}/careers/register`, {
    method: 'POST',
    headers,
    body: form({ email, emailConfirm: email, password: 'Example#Pass1', passwordConfirm: 'Example#Pass1', firstName: 'Asha', lastName: 'Verma', countryCode: '+91', phone: '9000000001', residence: 'India', visibility: 'public', termsAccepted: 'yes' }),
  });
  const state = await (await fetch(`${baseUrl}/__test/state`)).json();
  const mail = [...state.inbox].reverse().find((m) => m.to === email);
  await fetch(`${baseUrl}/careers/register/verify`, { method: 'POST', headers, body: form({ email, passcode: mail.passcode }), redirect: 'manual' });
  return { sid, email };
}

async function launchWithExtension() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jm-ext-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true,
    viewport: { width: 1280, height: 900 },
    args: ['--headless=new', `--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`, '--no-first-run'],
  });
  let sw = context.serviceWorkers()[0];
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 15000 });
  const extensionId = new URL(sw.url()).host;
  // The options page opens on install; close it.
  await new Promise((r) => setTimeout(r, 500));
  for (const p of context.pages()) if (p.url().startsWith('chrome-extension://')) await p.close();
  return { context, sw, extensionId, userDataDir };
}

const storage = {
  set: (sw, data) => sw.evaluate((d) => chrome.storage.local.set(d), data),
  get: (sw, keys) => sw.evaluate((k) => chrome.storage.local.get(k), keys),
};

async function tabId(sw, url) {
  return sw.evaluate(async (u) => {
    const tabs = await chrome.tabs.query({});
    const t = tabs.find((x) => x.url && x.url.startsWith(u));
    return t ? t.id : null;
  }, url);
}

async function startOn(sw, page) {
  const id = await tabId(sw, page.url());
  return sw.evaluate((i) => globalThis.JM.start(i), id);
}

async function storeOn(sw, page) {
  const id = await tabId(sw, page.url());
  return sw.evaluate((i) => globalThis.JM.store(i), id);
}

const markOf = (page, selector) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    const holder = el && (el.closest('[data-jm-mark]') || el.querySelector('[data-jm-mark]'));
    return holder ? holder.getAttribute('data-jm-mark') : null;
  }, selector);

module.exports = { RESUME_TEXT, makeResumePdf, makeDocx, ROOT, DIST, TEST_PROFILE, resumeDoc, fixtureServer, portalSession, startPortal, launchWithExtension, storage, tabId, startOn, storeOn, markOf };
