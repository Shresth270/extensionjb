// Resume, AI, profile, settings, memory and backup — the extension's own page.
// Every change is saved straight away to chrome.storage.local.
import { DEFAULT_SETTINGS, DEFAULT_AI } from '../shared/storage';
import { sameQuestion } from '../shared/memoryStore';
import { mergeEmpty } from '../shared/aiPrompts';
import { PROVIDERS } from '../shared/ai';
import { readResumeText } from '../shared/resumeText';

const $ = (s, root = document) => root.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const MAX_FILE = 8 * 1024 * 1024;

const YES_NO = 'yesno';
const f = (k, label, type = 'text', extra = {}) => ({ k, label, type, ...extra });

const SECTIONS = [
  {
    title: 'Name',
    fields: [
      f('personal.salutation', 'Salutation', 'select', { options: ['', 'Mr.', 'Ms.', 'Mrs.', 'Dr.', 'Mx.'] }),
      f('personal.firstName', 'First name'),
      f('personal.middleName', 'Middle name'),
      f('personal.lastName', 'Last name'),
      f('personal.fullLegalName', 'Full name (as on documents)', 'text', { ph: 'Leave blank to use first + middle + last' }),
      f('personal.preferredName', 'Preferred name'),
    ],
  },
  {
    title: 'Personal details',
    fields: [
      f('personal.dateOfBirth', 'Date of birth', 'date', { sens: true }),
      f('personal.gender', 'Gender', 'select', { sens: true, options: ['', 'Male', 'Female', 'Non-binary', 'Prefer not to say'] }),
      f('personal.maritalStatus', 'Marital status', 'select', { sens: true, options: ['', 'Single', 'Married', 'Divorced', 'Widowed', 'Prefer not to say'] }),
      f('personal.nationality', 'Nationality', 'text', { sens: true, ph: 'e.g. Indian' }),
      f('personal.aadhaarName', 'Name as per Aadhaar', 'text', { sens: true }),
      f('personal.restartingAfterCareerBreak', 'Restarting after a career break?', YES_NO, { sens: true }),
    ],
  },
  {
    title: 'Contact',
    fields: [
      f('contact.email', 'Email', 'email'),
      f('contact.phoneCountryCode', 'Phone country code', 'text', { ph: '+91' }),
      f('contact.phone', 'Phone number', 'tel'),
      f('contact.alternatePhone', 'Alternate phone', 'tel'),
      f('contact.linkedinUrl', 'LinkedIn URL', 'url'),
      f('contact.githubUrl', 'GitHub URL', 'url'),
      f('contact.portfolioUrl', 'Portfolio / website', 'url'),
    ],
  },
  {
    title: 'Address',
    fields: [
      f('address.line1', 'Address line 1'),
      f('address.line2', 'Address line 2'),
      f('address.city', 'City'),
      f('address.state', 'State'),
      f('address.postalCode', 'PIN / postal code'),
      f('address.country', 'Country', 'text', { ph: 'e.g. India' }),
    ],
  },
  {
    title: 'Education',
    fields: [
      f('education.college', 'College / university'),
      f('education.city', 'College city'),
      f('education.state', 'College state'),
      f('education.country', 'College country', 'text', { ph: 'e.g. India' }),
      f('education.degree', 'Degree', 'text', { ph: 'e.g. B.Tech' }),
      f('education.branch', 'Branch / major', 'text', { ph: 'e.g. Information Technology' }),
      f('education.cgpa', 'CGPA', 'text', { ph: 'e.g. 8.6' }),
      f('education.graduationDate', 'Graduation (month)', 'month'),
      f('education.class12', 'Class 12 score', 'text', { ph: 'e.g. 92%' }),
      f('education.class10', 'Class 10 score', 'text', { ph: 'e.g. 95%' }),
    ],
  },
  { title: 'Skills', fields: [f('skills', 'Skills (comma separated)', 'csv', { wide: true, ph: 'Node.js, Express, MongoDB, React, …' })] },
  {
    title: 'Current work',
    fields: [
      f('professional.employmentStatus', 'Status', 'select', { options: ['', 'Student / fresher', 'Employed', 'Not employed'] }),
      f('professional.currentCompany', 'Current company'),
      f('professional.currentDesignation', 'Current designation'),
      f('professional.currentDepartment', 'Current department'),
      f('professional.currentIndustry', 'Current industry'),
      f('professional.totalExperienceMonths', 'Total experience (months)', 'number'),
      f('professional.relevantExperienceMonths', 'Relevant experience (months)', 'number'),
    ],
  },
  {
    title: 'Employment history',
    list: 'employmentHistory',
    noun: 'job',
    item: [
      f('company', 'Company'),
      f('designation', 'Designation'),
      f('department', 'Department / function'),
      f('industry', 'Industry'),
      f('city', 'City'),
      f('state', 'State'),
      f('country', 'Country'),
      f('startDate', 'Start date', 'date'),
      f('endDate', 'End date', 'date'),
      f('currentlyWorking', 'I work here now', 'checkbox'),
      f('skills', 'Skills used (comma separated)', 'csv', { wide: true }),
    ],
  },
  {
    title: 'Salary',
    fields: [
      f('compensation.currentFixedAnnual', 'Current fixed pay (per year)', 'number', { sens: true }),
      f('compensation.currentVariableAnnual', 'Current variable pay (per year)', 'number', { sens: true }),
      f('compensation.currentCtc', 'Current CTC', 'number', { sens: true }),
      f('compensation.expectedCtc', 'Expected CTC', 'number', { sens: true }),
      f('compensation.otherBenefits', 'Other benefits', 'text', { sens: true }),
    ],
  },
  {
    title: 'Notice period & joining',
    fields: [
      f('notice.servingNotice', 'Serving notice now?', YES_NO),
      f('notice.noticePeriodDays', 'Notice period (days)', 'number'),
      f('notice.noticeStartDate', 'Notice started on', 'date'),
      f('notice.lastWorkingDay', 'Last working day', 'date'),
      f('notice.earliestJoiningDate', 'Earliest joining date', 'date'),
      f('preferences.willingToRelocate', 'Willing to relocate?', YES_NO),
    ],
  },
  {
    title: 'Languages',
    list: 'languages',
    noun: 'language',
    item: [
      f('language', 'Language'),
      f('speaking', 'Speaking', 'text', { list: 'levels' }),
      f('reading', 'Reading', 'text', { list: 'levels' }),
      f('writing', 'Writing', 'text', { list: 'levels' }),
    ],
  },
  {
    title: 'Disability',
    fields: [
      f('disability.hasDisability', 'Person with a disability?', YES_NO, { sens: true }),
      f('disability.type', 'Type of disability', 'text', { sens: true }),
      f('disability.percentage', 'Percentage', 'number', { sens: true }),
      f('disability.issuingAuthority', 'Issuing authority', 'text', { sens: true }),
      f('disability.certificateDate', 'Certificate date', 'date', { sens: true }),
      f('disability.certificateNumber', 'Certificate / UDID number', 'text', { sens: true }),
    ],
  },
  {
    title: 'About you',
    fields: [
      f('additional.professionalAchievements', 'Achievements', 'textarea', { wide: true }),
      f('additional.extracurricularAcademicProfessional', 'Extracurricular, academic and professional activities', 'textarea', { wide: true }),
      f('additional.hobbiesInterests', 'Hobbies and interests', 'textarea', { wide: true }),
    ],
  },
];

// ---------------------------------------------------------------- values
const getPath = (o, p) => p.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o);
function setPath(o, p, v) {
  const ks = p.split('.');
  let cur = o;
  for (const k of ks.slice(0, -1)) cur = cur[k] && typeof cur[k] === 'object' ? cur[k] : (cur[k] = {});
  cur[ks[ks.length - 1]] = v;
}

function toInput(def, v) {
  if (def.type === YES_NO) return v === true ? 'yes' : v === false ? 'no' : '';
  if (def.type === 'csv') return Array.isArray(v) ? v.join(', ') : v || '';
  if (def.type === 'number') return typeof v === 'number' ? String(v) : '';
  return v ?? '';
}

function fromInput(def, el) {
  if (def.type === 'checkbox') return el.checked;
  const raw = el.value.trim();
  if (def.type === YES_NO) return raw === 'yes' ? true : raw === 'no' ? false : null;
  if (def.type === 'csv') return raw ? raw.split(',').map((s) => s.trim()).filter(Boolean) : [];
  if (def.type === 'number') return raw === '' || Number.isNaN(Number(raw)) ? null : Number(raw);
  return raw === '' ? null : raw;
}

function controlHtml(def, id, value) {
  const common = `id="${id}" data-k="${esc(def.k)}"`;
  if (def.type === 'select') return `<select ${common}>${def.options.map((o) => `<option ${o === value ? 'selected' : ''} value="${esc(o)}">${esc(o || '—')}</option>`).join('')}</select>`;
  if (def.type === YES_NO) return `<select ${common}><option value="">—</option><option value="yes" ${value === 'yes' ? 'selected' : ''}>Yes</option><option value="no" ${value === 'no' ? 'selected' : ''}>No</option></select>`;
  if (def.type === 'textarea') return `<textarea ${common} placeholder="${esc(def.ph || '')}">${esc(value)}</textarea>`;
  if (def.type === 'checkbox') return `<input type="checkbox" ${common} ${value ? 'checked' : ''}>`;
  const type = ['csv'].includes(def.type) ? 'text' : def.type;
  return `<input type="${type}" ${common} value="${esc(value)}" placeholder="${esc(def.ph || '')}" ${def.list ? `list="${def.list}"` : ''} ${def.type === 'number' ? 'min="0" step="any"' : ''}>`;
}

// Paths filled from the resume in this visit (shaded until you edit them).
const fromResume = new Set();

function fieldHtml(def, id, value, path) {
  if (def.type === 'checkbox') return `<label class="check field">${controlHtml(def, id, value)} <span>${esc(def.label)}</span></label>`;
  if (path && fromResume.has(path) && value !== '' && value !== undefined && value !== null) {
    return `<div class="field ${def.wide ? 'wide' : ''}"><label for="${id}">${esc(def.label)}${def.sens ? '<span class="sens">sensitive</span>' : ''}</label>${controlHtml(def, id, value).replace(/^<(\w+) /, '<$1 class="from-resume" ')}</div>`;
  }
  return `<div class="field ${def.wide ? 'wide' : ''}"><label for="${id}">${esc(def.label)}${def.sens ? '<span class="sens">sensitive</span>' : ''}</label>${controlHtml(def, id, value)}</div>`;
}

// ---------------------------------------------------------------- profile form
let profile = {};
let saveTimer = null;

function saveState(text, dirty) {
  const s = $('#saveState');
  s.textContent = text;
  s.classList.toggle('dirty', Boolean(dirty));
}

function queueSave() {
  saveState('Saving…', true);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    profile.personal = profile.personal || {};
    profile.personal.aadhaarNameConfirmed = Boolean(profile.personal.aadhaarName);
    await chrome.storage.local.set({ profile });
    saveState('All changes saved');
  }, 350);
}

function renderProfile() {
  const root = $('#profileForm');
  let html = '<datalist id="levels"><option>Basic</option><option>Intermediate</option><option>Advanced</option><option>Fluent</option><option>Native</option></datalist>';
  SECTIONS.forEach((sec, si) => {
    html += `<h3>${esc(sec.title)}</h3>`;
    if (sec.list) {
      const items = Array.isArray(profile[sec.list]) ? profile[sec.list] : [];
      items.forEach((item, i) => {
        html += `<div class="list-item" data-list="${sec.list}" data-i="${i}"><div class="list-head"><span>${esc(sec.noun[0].toUpperCase() + sec.noun.slice(1))} ${i + 1}</span><button class="link danger" type="button" data-remove-item>Remove</button></div><div class="grid">`;
        sec.item.forEach((def, j) => {
          html += fieldHtml(def, `l${si}_${i}_${j}`, toInput(def, item[def.k]), fromResume.has(sec.list) ? sec.list : null);
        });
        html += '</div></div>';
      });
      html += `<button class="btn" type="button" data-add="${sec.list}">+ Add ${esc(sec.noun)}</button>`;
    } else {
      html += '<div class="grid">';
      sec.fields.forEach((def, j) => {
        html += fieldHtml(def, `f${si}_${j}`, toInput(def, getPath(profile, def.k)), def.k);
      });
      html += '</div>';
    }
  });
  root.innerHTML = html;
}

function defFor(el) {
  const item = el.closest('[data-list]');
  if (item) {
    const sec = SECTIONS.find((s) => s.list === item.getAttribute('data-list'));
    return { def: sec.item.find((d) => d.k === el.getAttribute('data-k')), list: sec.list, i: Number(item.getAttribute('data-i')) };
  }
  for (const sec of SECTIONS) {
    const def = (sec.fields || []).find((d) => d.k === el.getAttribute('data-k'));
    if (def) return { def };
  }
  return {};
}

function onProfileInput(e) {
  const el = e.target;
  if (!el.matches('[data-k]')) return;
  const { def, list, i } = defFor(el);
  if (!def) return;
  const v = fromInput(def, el);
  el.classList.remove('from-resume');
  if (list) {
    profile[list] = profile[list] || [];
    profile[list][i] = { ...(profile[list][i] || {}), [def.k]: v };
  } else setPath(profile, def.k, v);
  queueSave();
}

function onProfileClick(e) {
  const add = e.target.closest('[data-add]');
  if (add) {
    const list = add.getAttribute('data-add');
    profile[list] = [...(profile[list] || []), {}];
    renderProfile();
    queueSave();
    return;
  }
  const rm = e.target.closest('[data-remove-item]');
  if (rm) {
    const item = rm.closest('[data-list]');
    const list = item.getAttribute('data-list');
    profile[list].splice(Number(item.getAttribute('data-i')), 1);
    renderProfile();
    queueSave();
  }
}

// ---------------------------------------------------------------- documents
function size(n) {
  return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

async function renderDocs() {
  const { docs = {}, resumeText } = await chrome.storage.local.get(['docs', 'resumeText']);
  document.querySelectorAll('[data-doc]').forEach((box) => {
    const d = docs[box.getAttribute('data-doc')];
    $('[data-name]', box).textContent = d ? `${d.name} · ${size(d.size)}` : 'No file yet';
    $('[data-name]', box).classList.toggle('muted', !d);
    $('[data-remove]', box).hidden = !d;
  });
  const read = $('#resumeRead');
  const r = docs.resume;
  if (!r) {
    read.textContent = '';
    read.className = 'doc-read muted';
  } else if (resumeText && resumeText.name === r.name && resumeText.text) {
    read.textContent = `Read: ${resumeText.text.length.toLocaleString()} characters of text.`;
    read.className = 'doc-read ok';
  } else if (resumeText && resumeText.name === r.name && resumeText.error) {
    read.textContent = resumeText.error;
    read.className = 'doc-read err';
  } else {
    read.textContent = 'Not read yet.';
    read.className = 'doc-read muted';
  }
  $('#fillFromResume').disabled = !(resumeText && resumeText.text && r && resumeText.name === r.name);
}

function resumeMsg(text, tone) {
  const m = $('#resumeMsg');
  m.textContent = text || '';
  m.className = tone === 'ok' ? 'msg-ok' : tone === 'err' ? 'msg-err' : 'muted';
}

// Reads the saved resume's text (inside this page, nothing is uploaded).
async function readSavedResume() {
  const { docs = {} } = await chrome.storage.local.get('docs');
  const r = docs.resume;
  if (!r) return null;
  const bytes = Uint8Array.from(atob(r.dataBase64), (c) => c.charCodeAt(0));
  try {
    const { text } = await readResumeText(bytes, r.name);
    await chrome.storage.local.set({ resumeText: { name: r.name, text, at: new Date().toISOString() } });
    return text;
  } catch (e) {
    await chrome.storage.local.set({ resumeText: { name: r.name, text: '', error: e.message, at: new Date().toISOString() } });
    return null;
  } finally {
    await renderDocs();
  }
}

const LABELS = {};
for (const sec of SECTIONS) {
  if (sec.list) LABELS[sec.list] = sec.title;
  else for (const d of sec.fields) LABELS[d.k] = d.label;
}

// Fills the EMPTY profile fields from the resume (AI when it is on; the
// unmistakable bits — email, phone, links, name, CGPA, skills — without it).
async function fillFromResume() {
  const btn = $('#fillFromResume');
  btn.disabled = true;
  resumeMsg('Reading your resume into your profile…');
  try {
    const { resumeText } = await chrome.storage.local.get('resumeText');
    if (!resumeText || !resumeText.text) throw new Error('Upload your resume first.');
    const res = await chrome.runtime.sendMessage({ type: 'jm-ai-profile', text: resumeText.text });
    if (!res || res.error) throw new Error((res && res.error) || 'No answer from the background worker.');
    const { profile: merged, filled } = mergeEmpty(profile, res.profile || {});
    profile = merged;
    filled.forEach((p) => fromResume.add(p.split('.').length > 2 ? p.split('.').slice(0, 2).join('.') : p));
    for (const p of filled) if (p.startsWith('employmentHistory') || p.startsWith('languages')) fromResume.add(p.split('.')[0]);
    await chrome.storage.local.set({ profile });
    renderProfile();
    const names = [...new Set(filled.map((p) => LABELS[p] || LABELS[p.split('.')[0]] || null).filter(Boolean))];
    if (!filled.length) resumeMsg(res.basic ? 'Nothing new found. Turn on AI below to read education, experience and skills too.' : 'Your profile already has everything the resume says.', 'ok');
    else resumeMsg(`Filled ${filled.length} field${filled.length === 1 ? '' : 's'} from your resume (shaded violet below): ${names.slice(0, 8).join(', ')}${names.length > 8 ? '…' : ''}.${res.basic ? ' Turn on AI below to read education, experience and skills too.' : ' Check them.'}`, 'ok');
  } catch (e) {
    resumeMsg(e.message, 'err');
  } finally {
    btn.disabled = false;
  }
}

function readAsBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

function bindDocs() {
  document.querySelectorAll('[data-doc]').forEach((box) => {
    const kind = box.getAttribute('data-doc');
    $('input[type=file]', box).addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (file.size > MAX_FILE) {
        alert('That file is larger than 8 MB. Most portals accept up to 2–5 MB.');
        return;
      }
      const { docs = {} } = await chrome.storage.local.get('docs');
      docs[kind] = { name: file.name, mimeType: file.type || 'application/octet-stream', size: file.size, dataBase64: await readAsBase64(file), savedAt: new Date().toISOString() };
      await chrome.storage.local.set({ docs });
      await renderDocs();
      if (kind === 'resume') {
        resumeMsg('Reading your resume…');
        const text = await readSavedResume();
        if (text) await fillFromResume();
        else resumeMsg('', '');
      }
    });
    $('[data-remove]', box).addEventListener('click', async () => {
      const { docs = {} } = await chrome.storage.local.get('docs');
      delete docs[kind];
      await chrome.storage.local.set({ docs });
      if (kind === 'resume') await chrome.storage.local.remove('resumeText');
      renderDocs();
    });
  });
}

// ---------------------------------------------------------------- settings
async function bindSettings() {
  const { settings: stored } = await chrome.storage.local.get('settings');
  const settings = { ...DEFAULT_SETTINGS, ...(stored || {}) };
  $('#setSensitive').checked = settings.fillSensitive !== false;
  $('#setMarkFilled').checked = settings.markFilled !== false;
  $('#setRelatives').value = settings.relatives === 'ask' ? 'ask' : 'no';
  const save = async () => {
    await chrome.storage.local.set({ settings: { ...settings, fillSensitive: $('#setSensitive').checked, markFilled: $('#setMarkFilled').checked, relatives: $('#setRelatives').value } });
    saveState('All changes saved');
  };
  ['#setSensitive', '#setMarkFilled', '#setRelatives'].forEach((s) => $(s).addEventListener('change', save));
}

// ---------------------------------------------------------------- AI
async function bindAi() {
  const { ai: stored } = await chrome.storage.local.get('ai');
  const cfg = { ...DEFAULT_AI, ...(stored || {}) };
  const el = {
    provider: $('#aiProvider'),
    key: $('#aiKey'),
    model: $('#aiModel'),
    base: $('#aiBase'),
    conf: $('#aiConf'),
    text: $('#aiText'),
    guesses: $('#aiGuesses'),
  };
  const msg = (t, tone) => {
    $('#aiMsg').textContent = t || '';
    $('#aiMsg').className = tone === 'ok' ? 'msg-ok' : tone === 'err' ? 'msg-err' : 'muted';
  };
  const show = () => {
    const p = PROVIDERS[el.provider.value];
    const on = el.provider.value !== 'off';
    $('#aiKeyWrap').hidden = !on;
    $('#aiBaseWrap').hidden = el.provider.value !== 'custom';
    el.model.disabled = !on;
    el.model.placeholder = p ? p.defaultModel || 'model name' : '';
    $('#aiKeyLink').hidden = !(p && p.keyUrl);
    if (p && p.keyUrl) $('#aiKeyLink').href = p.keyUrl;
    $('#aiModels').innerHTML = (p ? p.suggestions : []).map((m) => `<option value="${esc(m)}">`).join('');
    $('#aiConfLabel').textContent = `${el.conf.value}%`;
    $('#aiTest').disabled = !on;
  };
  el.provider.value = cfg.provider;
  el.key.value = cfg.apiKey || '';
  el.model.value = cfg.model || '';
  el.base.value = cfg.baseUrl || '';
  el.conf.value = String(Math.round((Number(cfg.minConfidence) || 0.75) * 100));
  el.text.checked = cfg.text !== false;
  el.guesses.checked = cfg.guesses !== false;
  show();
  const current = () => ({
    provider: el.provider.value,
    apiKey: el.key.value.trim(),
    model: el.model.value.trim(),
    baseUrl: el.base.value.trim(),
    minConfidence: Number(el.conf.value) / 100,
    text: el.text.checked,
    guesses: el.guesses.checked,
  });
  const save = async () => {
    await chrome.storage.local.set({ ai: current() });
    saveState('All changes saved');
  };
  el.provider.addEventListener('change', () => {
    el.model.value = '';
    show();
    save();
    msg('');
  });
  for (const x of [el.key, el.model, el.base, el.text, el.guesses]) x.addEventListener('change', save);
  el.conf.addEventListener('input', show);
  el.conf.addEventListener('change', save);
  $('#aiShowKey').addEventListener('click', () => {
    el.key.type = el.key.type === 'password' ? 'text' : 'password';
    $('#aiShowKey').textContent = el.key.type === 'password' ? 'Show' : 'Hide';
  });
  $('#aiTest').addEventListener('click', async () => {
    await save();
    msg('Checking…');
    const res = await chrome.runtime.sendMessage({ type: 'jm-ai-test', cfg: current() });
    if (!res || res.error) return msg((res && res.error) || 'No answer.', 'err');
    const models = res.models || [];
    $('#aiModels').innerHTML = models.map((m) => `<option value="${esc(m)}">`).join('');
    const model = current().model || (PROVIDERS[current().provider] || {}).defaultModel;
    const known = !model || !models.length || models.includes(model);
    msg(`The key works: ${models.length} model${models.length === 1 ? '' : 's'} available.${known ? '' : ` "${model}" is not one of them: pick one from the Model list.`}`, known ? 'ok' : 'err');
  });
}

// ---------------------------------------------------------------- memory
let memory = [];

function when(iso) {
  if (!iso) return 'never';
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function renderMemory() {
  const q = $('#memSearch').value.trim().toLowerCase();
  const rows = memory
    .filter((m) => m.kind === 'FIELD')
    .filter((m) => !q || `${m.label} ${m.value}`.toLowerCase().includes(q))
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  $('#memTotal').textContent = memory.length;
  $('#memEmpty').hidden = memory.length > 0;
  $('#memRows').innerHTML = rows
    .map(
      (m) => `<tr data-id="${esc(m.id)}">
      <td class="q">${esc(m.label)}</td>
      <td class="a"><textarea rows="1" data-edit>${esc(m.value)}</textarea></td>
      <td class="w">${esc(m.companyScope ? `${m.sourceCompany || m.companyScope} only` : m.sourceHost || m.sourceCompany || 'any site')}</td>
      <td class="u">${m.timesUsed || 0}× · ${esc(when(m.lastUsedAt))}</td>
      <td><button class="link danger" type="button" data-del>Delete</button></td></tr>`
    )
    .join('');
}

async function loadMemory() {
  const s = await chrome.storage.local.get('memory');
  memory = Array.isArray(s.memory) ? s.memory : [];
  renderMemory();
}

function bindMemory() {
  $('#memSearch').addEventListener('input', renderMemory);
  $('#memRows').addEventListener('change', async (e) => {
    if (!e.target.matches('[data-edit]')) return;
    const id = e.target.closest('tr').getAttribute('data-id');
    memory = memory.map((m) => (m.id === id ? { ...m, value: e.target.value, updatedAt: new Date().toISOString() } : m));
    await chrome.storage.local.set({ memory });
    saveState('All changes saved');
  });
  $('#memRows').addEventListener('click', async (e) => {
    if (!e.target.matches('[data-del]')) return;
    const id = e.target.closest('tr').getAttribute('data-id');
    memory = memory.filter((m) => m.id !== id);
    await chrome.storage.local.set({ memory });
    renderMemory();
  });
  $('#memClear').addEventListener('click', async () => {
    if (!memory.length || !confirm(`Delete all ${memory.length} remembered answers?`)) return;
    memory = [];
    await chrome.storage.local.set({ memory });
    renderMemory();
  });
}

// ---------------------------------------------------------------- backup
function bindBackup() {
  $('#export').addEventListener('click', async () => {
    const s = await chrome.storage.local.get(['profile', 'settings', 'memory', 'docs']);
    const data = { app: 'job-maxxxing', version: 1, exportedAt: new Date().toISOString(), profile: s.profile || {}, settings: s.settings || {}, memory: s.memory || [] };
    if ($('#exportDocs').checked) data.docs = s.docs || {};
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `job-maxxxing-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    $('#backupMsg').textContent = 'Exported. Keep this file private — it holds your personal details.';
  });
  $('#import').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const incoming = data.personal || data.contact ? { profile: data } : data;
      const next = {};
      if (incoming.profile) next.profile = incoming.profile;
      if (incoming.settings) next.settings = { ...DEFAULT_SETTINGS, ...incoming.settings };
      if (incoming.docs) next.docs = incoming.docs;
      if (Array.isArray(incoming.memory)) {
        const merged = [...memory];
        for (const m of incoming.memory) {
          const i = merged.findIndex((x) => x.id === m.id || sameQuestion(x, m));
          if (i >= 0) merged[i] = m;
          else merged.push(m);
        }
        next.memory = merged;
      }
      if (!Object.keys(next).length) throw new Error('No profile or memory in that file');
      await chrome.storage.local.set(next);
      await init();
      $('#backupMsg').textContent = `Imported ${[next.profile && 'profile', next.memory && `${next.memory.length} memory answers`, next.docs && 'documents'].filter(Boolean).join(', ')}.`;
    } catch (err) {
      $('#backupMsg').textContent = `Could not import: ${err.message}`;
    }
  });
}

// ---------------------------------------------------------------- start
async function init() {
  const s = await chrome.storage.local.get(['profile', 'docs', 'resumeText']);
  profile = s.profile || {};
  renderProfile();
  await renderDocs();
  await loadMemory();
  // a resume restored from a backup, or saved by an older version
  const r = s.docs && s.docs.resume;
  if (r && !(s.resumeText && s.resumeText.name === r.name)) readSavedResume();
}

$('#profileForm').addEventListener('input', onProfileInput);
$('#profileForm').addEventListener('change', onProfileInput);
$('#profileForm').addEventListener('click', onProfileClick);
bindDocs();
bindSettings();
bindAi();
$('#fillFromResume').addEventListener('click', fillFromResume);
bindMemory();
bindBackup();
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.memory) {
    memory = Array.isArray(changes.memory.newValue) ? changes.memory.newValue : [];
    if (!document.activeElement || !document.activeElement.matches('[data-edit]')) renderMemory();
  }
});
init();
