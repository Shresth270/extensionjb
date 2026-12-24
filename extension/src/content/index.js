// Content script: runs in the job site's page (and in each embedded form
// frame) only when you press Start automation or Store. It
//   1. reads every form control with the website's page inspector,
//   2. fills what your profile and your remembered answers settle exactly
//      (sensitive details too, unless you turned that off),
//   3. attaches your resume (file input, upload button, upload pop-up or
//      drag-and-drop area),
//   4. sends the dropdowns, radio buttons and short questions that are still
//      open to the AI (through the background worker), with your profile,
//      resume text and earlier answers; it fills an answer only when the AI is
//      confident enough, and leaves the field empty otherwise,
//   5. marks the page: red = required and empty, yellow = optional and empty,
//      green = filled from your profile / memory, violet = chosen by AI,
//      blue = filled or changed by you,
//   6. on Store, sends the values you typed to the background worker, which
//      saves them as memory for similar questions later.
// It never presses Submit and never ticks declarations or consent boxes.
const engine = require('../engine/engine');
const dom = require('./dom');
const { createBar } = require('./bar');
const { companyFromPage } = require('../shared/company');
const { forMatching, storable, CONSENT_RE, SECRET_RE } = require('../shared/memoryStore');
const { attachResume, uploadInFrame } = require('./resumeUpload');
const { detectDateFormat, formatDate } = require('../../../backend/utils/dates');

const AI_TEXT_TYPES = ['text', 'number', 'email', 'tel', 'url', 'date', 'date-text', 'month'];
// The AI's best guesses below the sure bar are filled from here (marked violet).
const GUESS_FLOOR = 0.45;

const CHALLENGE_FRAME_RE = /(recaptcha|hcaptcha\.com|challenges\.cloudflare\.com|arkoselabs|funcaptcha)/i;
// Embedded widgets that are never an application form: ads, chat, video,
// payments, cookie banners. Their frames are left alone.
const WIDGET_FRAME_RE = /(doubleclick|googlesyndication|googleadservices|adservice|facebook\.com|fbcdn|twitter\.com|platform\.x\.com|youtube(-nocookie)?\.com|vimeo|intercom|drift\.com|zendesk|zopim|hubspot|hs-scripts|tawk\.to|crisp\.chat|livechat|freshchat|olark|tidio|disqus|stripe\.com|paypal|razorpay|onetrust|cookielaw|trustarc|cookiebot|usercentrics|qualtrics|hotjar|google\.com\/maps)/i;
const MIN_FIELDS_IN_FRAME = 3;
const MAX_PROBES = 25;

function createAgent() {
  const isTop = window === window.top;
  const recs = new Map(); // data-jm-field id -> what we know about that field
  let payload = null; // profile, memory, settings, documents, company
  let run = 0;
  let filling = false;
  let starting = false; // Start automation is running: page changes wait for it
  let probes = 0;
  let bar = null;
  let changeTimer = null;
  let nextIdx = -1;
  let lastCollected = [];
  const frameCounts = {}; // frameId -> counts (top frame only)
  const aiCache = new Map(); // question + options -> the AI's answer (asked once per page)
  let aiBusy = null;
  let resumeResult = null;
  let lastResume = null; // the last resume attempt, with what was tried
  let dateFormatHint = null;

  const send = (msg) => {
    try {
      chrome.runtime.sendMessage(msg, () => void chrome.runtime.lastError);
    } catch {
      /* extension reloaded */
    }
  };

  const ask = (msg) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (r) => {
          const err = chrome.runtime.lastError;
          resolve(err ? { error: err.message } : r);
        });
      } catch (e) {
        resolve({ error: 'The extension was reloaded. Reload this page and press Start again.' });
      }
    });

  // In an embedded frame, only an application form counts, not a newsletter
  // box, a chat widget or an ad.
  function frameIsForm() {
    if (isTop) return true;
    if (CHALLENGE_FRAME_RE.test(location.href) || WIDGET_FRAME_RE.test(location.href)) return false;
    const n = scan().fields.filter((f) => !f.disabled && !['password', 'checkbox'].includes(f.controlType)).length;
    return n >= MIN_FIELDS_IN_FRAME;
  }

  function scan() {
    // richWidgets: also button / div dropdowns, role="radio" groups, Yes / No
    // toggle buttons and file inputs hidden inside upload areas.
    const raw = engine.inspectPageInBrowser({ stamp: true, richWidgets: true });
    return { raw, fields: engine.finalizeFields(raw.fields) };
  }

  // One line per element that a form question can be made of: tag, classes,
  // roles, ARIA and data attributes, size and visibility, and whether the
  // extension took it as a field. Values typed in are never included.
  function describeStructure() {
    const SEL =
      '[role="radio"],[role="radiogroup"],[role="checkbox"],[role="switch"],[role="listbox"],[role="combobox"],[role="option"],[role="menuitemradio"],input[type="radio"],input[type="checkbox"],input[type="file"],input[type="date"],select,[role="heading"],[role="listitem"],[role="dialog"],[role="button"],button';
    const ATTRS = ['id', 'role', 'type', 'name', 'aria-label', 'aria-labelledby', 'aria-checked', 'aria-selected', 'aria-expanded', 'aria-required', 'aria-hidden', 'aria-disabled', 'data-value', 'data-answer-value', 'data-item-id', 'jsname', 'tabindex', 'accept'];
    const short = (v, n = 50) => String(v).replace(/\s+/g, ' ').trim().slice(0, n);
    const name = (el) => {
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3) : [];
      return `${el.tagName.toLowerCase()}${cls.length ? `.${cls.join('.')}` : ''}`;
    };
    const lines = [];
    const paths = new Set();
    for (const el of Array.from(document.querySelectorAll(SEL)).slice(0, 260)) {
      if (el.closest('jm-bar')) continue;
      const role = el.getAttribute('role') || '';
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      const attrs = ATTRS.filter((a) => el.hasAttribute(a)).map((a) => `${a}="${short(el.getAttribute(a))}"`);
      const flags = [
        `${Math.round(r.width)}x${Math.round(r.height)}`,
        st.display === 'none' ? 'display:none' : '',
        st.visibility === 'hidden' ? 'visibility:hidden' : '',
        Number(st.opacity) === 0 ? 'opacity:0' : '',
        el.closest('[aria-hidden="true"]') && !el.hasAttribute('aria-hidden') ? 'inside-aria-hidden' : '',
        el.hasAttribute('data-jm-field') || el.hasAttribute('data-jm-id') ? 'taken-as-field' : '',
        el.closest('[data-jm-mark]') ? `mark=${el.closest('[data-jm-mark]').getAttribute('data-jm-mark')}` : '',
      ].filter(Boolean);
      const words = ['heading', 'button', 'option', 'radio', 'checkbox', 'dialog'].includes(role) || ['BUTTON', 'SELECT'].includes(el.tagName) ? short(el.innerText || el.textContent || '', 60) : '';
      lines.push(`${name(el)} ${attrs.join(' ')} [${flags.join(' ')}]${words ? ` "${words}"` : ''}`);
      // where the first choice of each kind sits
      const kind = role || el.type || el.tagName;
      if (['radio', 'checkbox', 'listbox', 'combobox'].includes(kind) && !paths.has(kind)) {
        paths.add(kind);
        const chain = [];
        for (let a = el.parentElement, i = 0; a && a !== document.body && i < 8; a = a.parentElement, i += 1) {
          const ar = a.getAttribute('role');
          chain.push(`${name(a)}${ar ? `[role=${ar}]` : ''}`);
        }
        lines.push(`   ^ inside: ${chain.join(' < ')}`);
      }
    }
    return lines;
  }

  function documentsCtx(docs) {
    const d = (doc, id, label) =>
      doc && doc.dataBase64
        ? { _id: id, label, originalName: doc.name, extension: `.${String(doc.name).split('.').pop().toLowerCase()}`, mimeType: doc.mimeType || '', filePath: null }
        : null;
    return { resume: d(docs && docs.resume, 'resume', 'Resume'), coverLetter: d(docs && docs.coverLetter, 'coverLetter', 'Cover letter'), additional: [] };
  }

  function buildCtx(raw) {
    const settings = payload.settings || {};
    return {
      phase: 'APPLICATION',
      adapter: engine.resolveAdapter('auto', { host: payload.host || location.hostname, text: payload.text || raw.text }),
      memory: forMatching(payload.memory),
      companyName: payload.companyName || null,
      autopilot: { fillSensitive: settings.fillSensitive !== false, authorizeSubmission: false },
      relativesDecision: settings.relatives === 'ask' ? null : { hasRelative: false, relatives: [] },
      sectionNotes: raw.sectionNotes,
      accountEmail: (payload.profile && payload.profile.contact && payload.profile.contact.email) || null,
      documents: documentsCtx(payload.docs),
    };
  }

  // What the bot may put in a field. Declarations, consent boxes and
  // anything that still needs your confirmation are left for you.
  function planFor(field, mapping) {
    if (!mapping.fill) return null;
    if (mapping.isDeclaration) return null;
    if (field.controlType === 'checkbox' && mapping.fill.kind === 'check' && mapping.fill.checked && CONSENT_RE.test(field.label)) return null;
    if (mapping.plan === 'FILL') return mapping.fill;
    // e.g. experience converted from months: filled, and you check it
    if (mapping.plan === 'CONFIRM' && !/^Sensitive personal detail/.test(mapping.reason || '')) return mapping.fill;
    return null;
  }

  // Your skills for a chips box: the profile's list, else an earlier answer.
  function skillsFill(mapping) {
    let values = ((payload.profile && payload.profile.skills) || []).map((x) => String(x).trim()).filter(Boolean);
    if (!values.length && mapping.fill && mapping.fill.text) values = String(mapping.fill.text).split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
    return values.length ? { kind: 'tags', values: [...new Set(values)] } : null;
  }

  const CHOICE = ['select', 'combobox', 'radio', 'multiselect'];

  // A choice the bot could not make yet may work once another answer has
  // loaded its list (State after Country): it is tried again, a few times.
  function retryable(rec) {
    if (!CHOICE.includes(rec.field.controlType)) return false;
    if (rec.filledByBot || rec.prefilled || rec.touched) return false;
    const max = rec.error && rec.field.controlType === 'combobox' ? 2 : 3;
    return rec.attempts < max && dom.isEmpty(rec.field, dom.readValue(rec.field));
  }

  async function fillPass(used, { retry = false } = {}) {
    const { raw, fields } = scan();
    const fresh = fields.filter((f) => {
      const r = recs.get(f.jmId);
      return !r || r.run !== run || (retry && retryable({ ...r, field: f }));
    });
    if (!fresh.length) return { fresh: 0, filled: 0 };
    const todo = new Set(fresh.map((f) => f.jmId));

    // Dropdowns that only show their choices when opened.
    for (const f of fresh) {
      const known = recs.get(f.jmId);
      if (known && known.options) {
        f.options = known.options;
        f.optionsUnknown = false;
        continue;
      }
      if (probes >= MAX_PROBES) continue;
      if (f.controlType === 'combobox' && f.optionsUnknown && !f.freeText && !f.disabled && dom.isEmpty(f, f.value)) {
        probes += 1;
        filling = true;
        const opts = await dom.probeOptions(f).catch(() => null);
        filling = false;
        if (opts) {
          f.options = opts;
          f.optionsUnknown = false;
        }
      }
    }

    const mapped = engine.mapFields(fields, payload.profile || {}, buildCtx(raw));
    let filled = 0;
    filling = true;
    try {
      for (const { field, mapping } of mapped) {
        if (!todo.has(field.jmId)) continue;
        const prev = recs.get(field.jmId);
        const again = Boolean(prev && prev.run === run);
        if (prev && prev.field.tagValues) field.tagValues = prev.field.tagValues;
        const current = dom.readValue(field);
        const rec = {
          field,
          mapping,
          run,
          options: field.options && field.options.length && field.controlType === 'combobox' ? field.options : prev && prev.options,
          filledByBot: prev ? prev.filledByBot : false,
          botValue: prev ? prev.botValue : null,
          fromMemory: prev ? prev.fromMemory : false,
          prefilled: prev ? prev.prefilled : !dom.isEmpty(field, current),
          initial: prev ? prev.initial : current,
          touched: prev ? prev.touched : false,
          stored: prev ? prev.stored : false,
          storedValue: prev ? prev.storedValue : null,
          fileAttached: prev ? prev.fileAttached : false,
          attempts: again ? prev.attempts + 1 : 1,
          target: prev ? prev.target : null,
          mark: prev ? prev.mark : null,
          error: null,
          note: null,
        };
        recs.set(field.jmId, rec);
        if (field.disabled || field.otherFor) continue;
        if (field.controlType === 'password' || SECRET_RE.test(`${field.label} ${field.name || ''} ${field.autocomplete || ''}`)) {
          rec.note = 'Enter this yourself';
          continue;
        }
        // A skills box that collects chips: each skill is added on its own.
        const tagFill = mapping.profileKey === 'skills' && dom.isTagBox(field) ? skillsFill(mapping) : null;
        if (!tagFill && !dom.isEmpty(field, current)) continue; // keep what is already there
        if (prev && prev.filledByBot && prev.touched) continue; // you cleared it
        const fill = tagFill || planFor(field, mapping);
        if (!fill) continue;
        try {
          const back = await dom.fillField(field, fill, payload.docs);
          rec.filledByBot = true;
          rec.botValue = back;
          rec.fromMemory = Boolean(mapping.fromMemory);
          if (mapping.plan === 'CONFIRM') rec.note = `Check this: ${mapping.reason}`;
          if (fill.kind === 'file') {
            rec.fileAttached = true;
            if (!dom.fileShown(field, back)) rec.note = 'Check that your resume shows as attached; some upload buttons need you to finish the upload.';
          }
          if (mapping.fromMemory && mapping.memoryId) used.add(mapping.memoryId);
          filled += 1;
        } catch (e) {
          rec.error = (e && e.message) || String(e);
        }
      }
    } finally {
      filling = false;
    }
    return { fresh: fresh.length, filled };
  }

  // ---------------------------------------------------------------- resume
  async function resumeStep() {
    const doc = payload.docs && payload.docs.resume;
    const viaRules = [...recs.values()].find((r) => !r.gone && r.field.controlType === 'file' && r.fileAttached && r.mapping && r.mapping.profileKey === 'resume');
    const res = await attachResume(doc, {
      arm: () => ask({ type: 'jm-arm-upload' }).then((r) => Boolean(r && r.ok)),
      disarm: () => ask({ type: 'jm-disarm-upload' }),
      inFrames: (srcs, since) => ask({ type: 'jm-resume-in-frames', srcs, since }),
      alreadyIn: viaRules ? dom.elOf(viaRules.field) : null, // used only if it is not in a closed pop-up
    }).catch((e) => ({ status: 'not-found', detail: e.message, trace: [`stopped: ${e.message}`] }));
    lastResume = res;
    if (res.status === 'attached' || res.status === 'check') {
      for (const r of recs.values()) {
        if (r.field.controlType !== 'file' || !r.mapping || r.mapping.profileKey !== 'resume') continue;
        r.fileAttached = true;
        r.filledByBot = true;
        r.botValue = doc.name;
        r.note = res.status === 'check' ? 'The resume was handed to the upload box, but the page does not show it yet. Check that it is attached.' : null;
      }
    }
    return res;
  }

  // ---------------------------------------------------------------- AI
  // The question the AI gets for a field, or null when the AI must not touch
  // it (declarations, consent, passwords, codes, files, long answers, fields
  // the bot or you already handled).
  function aiQuestionFor(rec) {
    const f = rec.field;
    const m = rec.mapping || {};
    if (f.disabled || rec.touched || rec.filledByBot || f.otherFor) return null;
    if (m.isDeclaration || m.group === 'relatives') return null;
    if (['password', 'file', 'contenteditable', 'textarea'].includes(f.controlType)) return null;
    if (SECRET_RE.test(`${f.label} ${f.name || ''} ${f.autocomplete || ''}`)) return null;
    if (f.controlType === 'checkbox' && CONSENT_RE.test(f.label)) return null;
    if (/^Sensitive personal detail/.test(m.reason || '')) return null; // you turned off filling those
    // Your profile already says it does not apply (disability details when you
    // have none, pilot hours for a non-pilot role): not a question for the AI.
    if (/^Not applicable|marks this required, but/.test(m.reason || '')) return null;
    const q = { question: f.label, section: f.sectionBase || f.section, required: f.required === true };
    const opts = (f.options || []).map((o) => o.label).filter(Boolean);
    if (f.controlType === 'select' || f.controlType === 'radio' || (f.controlType === 'combobox' && opts.length)) return opts.length ? { ...q, type: 'choice', options: opts } : null;
    if (f.controlType === 'multiselect') return opts.length ? { ...q, type: 'multi', options: opts } : null;
    if (f.controlType === 'checkbox') return { ...q, type: 'tick', options: ['Yes, tick it', 'No, leave it unticked'] };
    if (f.controlType === 'combobox') return { ...q, type: 'text', format: 'short', hint: f.placeholder || undefined };
    if (!payload.ai.text || !AI_TEXT_TYPES.includes(f.controlType)) return null;
    const format =
      { number: 'number', email: 'email', tel: 'phone', url: 'url', date: 'date', 'date-text': 'date', month: 'date' }[f.controlType] || 'short';
    return { ...q, type: 'text', format, maxLength: f.maxLength || undefined, hint: f.placeholder || f.hint || undefined };
  }

  function aiFill(field, q, d) {
    if (q.type === 'choice') {
      const option = field.options[d.choice];
      return option ? { kind: 'option', option } : null;
    }
    if (q.type === 'multi') {
      const options = d.choices.map((i) => field.options[i]).filter(Boolean);
      return options.length ? { kind: 'options', options } : null;
    }
    if (q.type === 'tick') return { kind: 'check', checked: d.choice === 0 };
    let { text } = d;
    if (q.format === 'date') {
      const fmt =
        field.controlType === 'date'
          ? 'yyyy-MM-dd'
          : field.controlType === 'month'
            ? 'yyyy-MM'
            : detectDateFormat({ inputType: field.controlType, placeholder: field.placeholder, hint: field.hint, pattern: field.pattern }) || dateFormatHint;
      text = fmt ? formatDate(text, fmt) : null;
      if (!text) return null;
    }
    return field.controlType === 'combobox' ? { kind: 'combobox', text } : { kind: 'text', text };
  }

  const describe = (rec) => {
    const d = rec.ai;
    if (!d) return '';
    const f = rec.field;
    let guess = '';
    if (d.choice !== undefined && f.options && f.options[d.choice]) guess = f.options[d.choice].label;
    else if (d.choices) guess = d.choices.map((i) => (f.options[i] || {}).label).filter(Boolean).join(', ');
    else if (d.text) guess = d.text;
    else if (d.choice === 0 && f.controlType === 'checkbox') guess = 'tick it';
    return guess;
  };

  async function aiPass() {
    const info = { asked: 0, filled: 0, unsure: 0, error: null, off: false };
    if (!payload.ai || !payload.ai.enabled) return { ...info, off: true };
    if (aiBusy) await aiBusy.catch(() => null);
    let done;
    aiBusy = new Promise((r) => (done = r));
    try {
      const open = [];
      for (const rec of recs.values()) {
        if (rec.gone) continue;
        const v = dom.readValue(rec.field);
        if (v === undefined || !dom.isEmpty(rec.field, v)) continue;
        const q = aiQuestionFor(rec);
        if (!q) continue;
        open.push({ rec, q, sig: `${rec.field.controlType}|${q.question}|${q.section}|${(q.options || []).join('|')}` });
      }
      const toAsk = [];
      for (const o of open) if (!aiCache.has(o.sig) && !toAsk.some((x) => x.sig === o.sig)) toAsk.push(o);
      if (toAsk.length) {
        if (isTop) {
          ensureBar();
          bar.message(`Asking AI about ${toAsk.length} question${toAsk.length === 1 ? '' : 's'}…`);
        }
        const questions = toAsk.map((o, i) => ({ id: `q${i + 1}`, ...o.q }));
        const res = await ask({ type: 'jm-ai-decide', questions, job: { company: payload.companyName || null, page: document.title.slice(0, 120), site: location.hostname } });
        if (!res || res.error) info.error = (res && res.error) || 'The AI did not answer.';
        else {
          const byId = new Map((res.answers || []).map((a) => [a.id, a]));
          toAsk.forEach((o, i) => aiCache.set(o.sig, byId.get(`q${i + 1}`) || { usable: false, confidence: 0, basis: 'no answer' }));
          info.asked = toAsk.length;
        }
      }
      const min = payload.ai.minConfidence;
      // Best guesses (a 1-5 skill rating from the resume, say) are filled too,
      // unless turned off, and marked for you to check.
      const floor = payload.ai.guesses === false ? min : Math.min(min, GUESS_FLOOR);
      filling = true;
      try {
        for (const o of open) {
          const d = aiCache.get(o.sig);
          if (!d) continue;
          const { rec } = o;
          rec.ai = d;
          if (!d.usable || d.confidence < floor) {
            info.unsure += 1;
            continue;
          }
          const fill = aiFill(rec.field, o.q, d);
          if (!fill) {
            info.unsure += 1;
            continue;
          }
          try {
            const back = await dom.fillField(rec.field, fill, payload.docs);
            rec.filledByBot = true;
            rec.filledByAI = true;
            rec.aiGuess = d.confidence < min;
            rec.botValue = back;
            rec.error = null;
            info.filled += 1;
            if (rec.aiGuess) info.guessed = (info.guessed || 0) + 1;
          } catch (e) {
            rec.error = (e && e.message) || String(e);
          }
        }
      } finally {
        filling = false;
      }
      return info;
    } finally {
      done();
      aiBusy = null;
    }
  }

  // ---------------------------------------------------------------- marks
  function setMark(rec, mark) {
    const target = mark ? dom.markTarget(rec.field) : rec.target;
    if (rec.target && rec.target !== target) rec.target.removeAttribute('data-jm-mark');
    rec.target = target;
    rec.mark = mark;
    if (!target) return;
    if (mark) target.setAttribute('data-jm-mark', mark);
    else target.removeAttribute('data-jm-mark');
  }

  function markFor(rec, v) {
    const f = rec.field;
    if (f.disabled) return null;
    // The "Other:" box of a choice question: only yours if you pick Other.
    if (f.otherFor) return dom.isEmpty(f, v) ? null : rec.filledByBot && dom.sameText(v, rec.botValue) ? 'bot' : 'user';
    const showBot = !payload || !payload.settings || payload.settings.markFilled !== false;
    // Upload widgets often empty their file input once they have the file.
    if (f.controlType === 'file' && rec.fileAttached && !rec.touched) return showBot ? 'bot' : null;
    if (dom.isEmpty(f, v)) {
      if (rec.filledByBot && dom.sameText(v, rec.botValue)) return null; // an opt-in the bot left unticked
      if (f.required === true) return 'req';
      // Optional and not applicable to you (e.g. disability details when you have none).
      if (rec.mapping && rec.mapping.status === 'OPTIONAL_NOT_FILLED' && /^Not applicable/.test(rec.mapping.reason || '')) return null;
      return 'opt';
    }
    if (rec.stored && dom.sameText(v, rec.storedValue)) return 'saved';
    if (rec.filledByAI && dom.sameText(v, rec.botValue)) return 'ai';
    if (rec.filledByBot && dom.sameText(v, rec.botValue)) return showBot ? 'bot' : null;
    if (rec.prefilled && dom.sameText(v, rec.initial)) return null;
    return 'user';
  }

  function refreshMarks() {
    for (const rec of recs.values()) {
      const v = dom.readValue(rec.field);
      rec.gone = v === undefined;
      setMark(rec, rec.gone ? null : markFor(rec, v));
    }
    report();
  }

  // Required questions the extension could not read (a page built in a way it
  // does not know yet): the question box is outlined red so it is not missed.
  // Touching anything in it turns the outline blue (answered by you).
  let unreadCount = 0;
  function markUnread() {
    document.querySelectorAll('[data-jm-unread]').forEach((b) => {
      b.removeAttribute('data-jm-unread');
      if (b.getAttribute('data-jm-mark') === 'req') b.removeAttribute('data-jm-mark');
    });
    unreadCount = 0;
    const doc = payload && payload.docs && payload.docs.resume;
    const BOX = '[role="listitem"],fieldset';
    const HEAD = '[role="heading"],legend,h1,h2,h3,h4,h5,h6';
    for (const box of document.querySelectorAll(BOX)) {
      if (box.closest('jm-bar') || !dom.isShown(box)) continue;
      const heads = box.querySelectorAll(HEAD);
      if (heads.length !== 1) continue; // one question per box
      const head = heads[0];
      const required = /\*\s*$/.test(String(head.textContent || '').trim()) || box.querySelector('[aria-label="Required question" i]');
      if (!required) continue;
      if (!box.querySelector('input:not([type="hidden"]),textarea,select,[role="radio"],[role="checkbox"],[role="listbox"],[role="combobox"],[role="button"],[contenteditable="true"]')) continue;
      if (box.querySelector('[data-jm-field],[data-jm-mark]')) continue; // read as a field
      if (doc && doc.name && (box.innerText || '').includes(doc.name)) continue; // the resume is in it
      box.setAttribute('data-jm-unread', '1');
      box.setAttribute('data-jm-mark', 'req');
      unreadCount += 1;
      const answered = () => {
        if (!box.hasAttribute('data-jm-unread')) return;
        box.removeAttribute('data-jm-unread');
        box.setAttribute('data-jm-mark', 'user');
        unreadCount = Math.max(0, unreadCount - 1);
        report();
      };
      for (const t of ['click', 'input', 'change']) box.addEventListener(t, (e) => e.isTrusted && answered(), { once: true });
    }
    return unreadCount;
  }

  function counts() {
    const c = { filled: 0, fromMemory: 0, ai: 0, required: unreadCount, optional: 0, user: 0, declarations: 0, failed: 0, unread: unreadCount };
    for (const r of recs.values()) {
      if (r.gone) continue;
      if (r.mark === 'ai') c.ai += 1;
      else if (r.mark === 'bot') {
        c.filled += 1;
        if (r.fromMemory) c.fromMemory += 1;
      } else if (r.mark === 'req') c.required += 1;
      else if (r.mark === 'opt') c.optional += 1;
      else if (r.mark === 'user' || r.mark === 'saved') c.user += 1;
      if ((r.mark === 'req' || r.mark === 'opt') && r.mapping && r.mapping.isDeclaration) c.declarations += 1;
      if (r.error && (r.mark === 'req' || r.mark === 'opt')) c.failed += 1;
    }
    return c;
  }

  function report() {
    const c = counts();
    if (isTop) {
      frameCounts[0] = c;
      renderCounts();
    } else send({ type: 'jm-frame-counts', counts: c });
  }

  function total() {
    const sum = { filled: 0, fromMemory: 0, ai: 0, required: 0, optional: 0, user: 0, declarations: 0, failed: 0, unread: 0 };
    for (const c of Object.values(frameCounts)) for (const k of Object.keys(sum)) sum[k] += c[k] || 0;
    return sum;
  }

  function renderCounts() {
    if (bar) bar.setCounts(total());
  }

  // ---------------------------------------------------------------- bar
  function reasonOf(r) {
    const m = r.mapping || {};
    if (r.mark === 'ai' && r.ai) {
      const how = r.aiGuess ? 'AI’s best guess' : 'AI chose';
      return `${how}: “${describe(r)}” (${Math.round(r.ai.confidence * 100)}% sure${r.ai.basis ? `, ${r.ai.basis}` : ''}). Change it if it is wrong.`;
    }
    if (r.ai && !r.filledByAI) {
      const guess = describe(r);
      return guess
        ? `AI was not sure enough (${Math.round(r.ai.confidence * 100)}%): its best guess is “${guess}”${r.ai.basis ? ` (${r.ai.basis})` : ''}. Fill it yourself.`
        : `AI could not answer this from your resume, profile or earlier answers${r.ai.basis ? ` (${r.ai.basis})` : ''}. Fill it yourself.`;
    }
    if (r.error) return `Couldn't fill it: ${r.error}.`;
    if (m.isDeclaration || (r.field.controlType === 'checkbox' && CONSENT_RE.test(r.field.label))) return 'Declaration — read it and tick it yourself.';
    if (r.note) return r.note;
    if (['resume', 'coverLetter'].includes(m.profileKey) && !(payload && payload.docs && payload.docs[m.profileKey])) {
      return `No ${m.profileKey === 'resume' ? 'resume' : 'cover letter'} saved in the extension: add it on the profile page under Documents, or attach it yourself.`;
    }
    if (m.learnable || !m.profileKey) return 'New question — fill it, then press "Store new field values to memory".';
    if (m.reason) return m.reason.replace(/ Answer it once.*$/, '');
    return 'Not in your profile yet.';
  }

  function ensureBar() {
    if (!isTop) return null;
    if (bar && bar.host.isConnected) return bar;
    bar = createBar({
      onStart: () => {
        bar.busy(true);
        bar.message('Filling…');
        send({ type: 'jm-start' });
        setTimeout(() => bar && bar.busy(false), 1500);
      },
      onStore: () => {
        bar.busy(true);
        bar.message('Saving your answers…');
        send({ type: 'jm-store' });
        setTimeout(() => bar && bar.busy(false), 1500);
      },
      onNext: nextEmpty,
      onClose: () => {
        bar.remove();
        bar = null;
        for (const r of recs.values()) setMark(r, null);
      },
    });
    renderCounts();
    return bar;
  }

  function nextEmpty() {
    const live = [...recs.values()].filter((r) => !r.gone);
    const list = live.filter((r) => r.mark === 'req').concat(live.filter((r) => r.mark === 'opt'), live.filter((r) => r.mark === 'ai'));
    if (!list.length) {
      const others = total().required + total().optional - counts().required - counts().optional;
      bar.message(others > 0 ? `No empty fields left here; ${others} more in the embedded form below.` : 'No empty fields left on this page.', 'ok');
      return;
    }
    nextIdx = (nextIdx + 1) % list.length;
    const r = list[nextIdx];
    const target = r.target || dom.markTarget(r.field) || dom.elOf(r.field);
    if (target) {
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      target.setAttribute('data-jm-focus', '1');
      setTimeout(() => target.removeAttribute('data-jm-focus'), 1600);
    }
    const el = dom.elOf(r.field);
    try {
      if (el && r.field.controlType !== 'file') el.focus({ preventScroll: true });
    } catch {
      /* not focusable */
    }
    const head = r.mark === 'req' ? 'Required' : r.mark === 'opt' ? 'Optional' : 'Check';
    bar.message(`${head}: “${r.field.label}”. ${reasonOf(r)}`, r.mark === 'req' ? 'err' : r.mark === 'ai' ? 'ai' : 'warn');
  }

  // ---------------------------------------------------------------- your edits
  function onUserChange(e) {
    if (filling) return;
    const t = e.target;
    if (!t || !t.closest || t.closest('[data-jm-ui]')) return;
    if (e.type !== 'click') {
      const holder = t.closest('[data-jm-field]');
      if (holder) {
        const rec = recs.get(holder.getAttribute('data-jm-field'));
        if (rec) rec.touched = true;
      }
    } else if (!payload) return;
    // Answers can reveal follow-up questions, and clicks can open a
    // collapsed section or add a block ("Add work experience"): new fields
    // are filled as soon as they appear.
    clearTimeout(changeTimer);
    changeTimer = setTimeout(async () => {
      if (filling || starting) return;
      if (payload) {
        // Questions your answer revealed are filled straight away.
        const used = new Set();
        await fillPass(used, { retry: true }).catch(() => null);
        if (used.size) send({ type: 'jm-memory-used', ids: [...used] });
        await aiPass().catch(() => null);
      }
      refreshMarks();
    }, 600);
  }

  let listening = false;
  function listen() {
    if (listening) return;
    listening = true;
    document.addEventListener('input', onUserChange, true);
    document.addEventListener('change', onUserChange, true);
    document.addEventListener('click', onUserChange, true);
    if (isTop) {
      chrome.runtime.onMessage.addListener((msg) => {
        if (msg && msg.type === 'jm-frame-counts' && typeof msg.frameId === 'number') {
          frameCounts[msg.frameId] = msg.counts;
          renderCounts();
        }
        if (msg && msg.type === 'jm-bar-message' && bar) {
          bar.busy(false);
          bar.message(msg.text, msg.tone || '');
        }
      });
    }
  }

  // ---------------------------------------------------------------- API used by the background worker
  async function startRun(p) {
    payload = p;
    run += 1;
    listen();
    const used = new Set();
    let filled = 0;
    let lastFilled = 0;
    for (let pass = 0; pass < 4; pass += 1) {
      // after something was filled, choices that failed are tried again
      const r = await fillPass(used, { retry: pass > 0 && lastFilled > 0 });
      if (!r.fresh) break;
      filled += r.filled;
      lastFilled = r.filled;
      await dom.sleep(550); // let the site reveal follow-up questions and load lists
    }
    dateFormatHint = (engine.resolveAdapter('auto', { host: payload.host || location.hostname, text: payload.text || '' }) || {}).dateFormat || null;

    // The resume, if the rules did not attach it already.
    resumeResult = await resumeStep();

    // The AI: dropdowns, radios and short questions still open.
    let ai = await aiPass();
    if (ai.filled) {
      // its answers can reveal follow-up questions
      await dom.sleep(500);
      const more = await fillPass(used, { retry: true });
      filled += more.filled;
      const next = await aiPass();
      ai = { ...ai, asked: ai.asked + next.asked, filled: ai.filled + next.filled, guessed: (ai.guessed || 0) + (next.guessed || 0), unsure: next.unsure, error: ai.error || next.error };
    }
    refreshMarks();
    markUnread();
    const resumeMissing = resumeResult && resumeResult.status === 'no-resume';
    // best guesses still on the page as the AI left them
    ai.guessed = [...recs.values()].filter((r) => !r.gone && r.filledByAI && r.aiGuess && r.mark === 'ai').length;
    return { ...counts(), filledNow: filled, fields: recs.size, usedMemoryIds: [...used], url: location.href, resumeMissing, resume: resumeResult, aiInfo: ai };
  }

  return {
    // False once the extension was reloaded or updated: a fresh agent takes over.
    alive() {
      try {
        return Boolean(chrome.runtime && chrome.runtime.id);
      } catch {
        return false;
      }
    },

    dispose() {
      document.removeEventListener('input', onUserChange, true);
      document.removeEventListener('change', onUserChange, true);
      document.removeEventListener('click', onUserChange, true);
      clearTimeout(changeTimer);
      if (bar) bar.remove();
      for (const r of recs.values()) if (r.target) r.target.removeAttribute('data-jm-mark');
      recs.clear();
    },

    pageInfo() {
      const text = ((document.body && document.body.innerText) || '').slice(0, 5000);
      const adapter = engine.resolveAdapter('auto', { host: location.hostname, text });
      return { host: location.hostname, url: location.href, title: document.title, companyName: companyFromPage(document, location.href, adapter), text: text.slice(0, 3000) };
    },

    async start(p) {
      if (CHALLENGE_FRAME_RE.test(location.href)) return null;
      if (!frameIsForm()) return null;
      starting = true;
      try {
        return await startRun(p);
      } finally {
        starting = false;
      }
    },

    // "Copy page details": what the extension sees on this page, to report a
    // problem. Question words, options and the page's structure; never what
    // is typed in the fields.
    diagnose() {
      const out = { frame: isTop ? 'top' : 'frame', page: `${location.origin}${location.pathname}`.slice(0, 160), title: document.title.slice(0, 80) };
      try {
        const { fields } = scan();
        out.fields = fields.map((f) => {
          const rec = recs.get(f.jmId);
          let filled = null;
          try {
            filled = !dom.isEmpty(f, dom.readValue(f));
          } catch {
            /* ignore */
          }
          let why;
          try {
            why = rec && rec.mark && rec.mark !== 'bot' ? reasonOf(rec).slice(0, 160) : undefined;
          } catch {
            why = undefined;
          }
          const opts = f.options || [];
          return {
            label: String(f.label || '').slice(0, 100),
            type: f.controlType + (f.customRadio ? `/${f.customRadio}` : f.customCheck ? '/drawn' : f.customListbox ? '/listbox' : ''),
            required: f.required,
            options: opts.length ? `${opts.length}: ${opts.slice(0, 6).map((o) => String(o.label).slice(0, 25)).join(' | ')}` : undefined,
            mark: rec ? rec.mark || 'none' : 'not filled yet',
            filled,
            why,
          };
        });
      } catch (e) {
        out.scanError = String((e && e.message) || e);
      }
      out.structure = describeStructure();
      out.frames = Array.from(document.querySelectorAll('iframe')).map((f) => {
        const r = f.getBoundingClientRect();
        let src = '';
        try {
          const u = new URL(f.src, location.href);
          src = `${u.origin}${u.pathname}`;
        } catch {
          src = String(f.src || '').slice(0, 60);
        }
        return `${src.slice(0, 120)} ${Math.round(r.width)}x${Math.round(r.height)}`;
      });
      out.resume = lastResume ? { status: lastResume.status, how: lastResume.how || null, tried: lastResume.trace || [] } : null;
      return out;
    },

    showSummary(summary) {
      if (!isTop) return;
      listen();
      for (const [id, c] of Object.entries(summary.frames || {})) frameCounts[id] = c;
      ensureBar();
      renderCounts();
      bar.setResume(summary.resume || null);
      const t = total();
      if (!summary.fields && summary.resume) {
        bar.message(summary.resume === 'attached' ? 'Resume attached. Check the page, then continue.' : 'No form fields found on this page.', summary.resume === 'attached' ? 'ok' : 'warn');
        return;
      }
      if (!summary.fields) {
        bar.message('No form fields found on this page. Open the application form and press Start automation again.', 'warn');
        return;
      }
      const guessNote = summary.aiGuessed ? `, ${summary.aiGuessed} of them best guesses` : '';
      const parts = [`Filled ${t.filled + t.ai} field${t.filled + t.ai === 1 ? '' : 's'}${t.fromMemory ? ` (${t.fromMemory} from memory)` : ''}${t.ai ? `, ${t.ai} chosen by AI${guessNote} (violet: check them)` : ''}.`];
      if (summary.aiError) parts.push(`AI: ${summary.aiError}`);
      if (summary.resumeUnread) parts.push('Open the profile page once so the extension can read your resume for the AI.');
      else if (summary.aiOff && (t.required || t.optional)) parts.push('Turn on AI on the profile page to let it pick dropdown and radio answers from your resume.');
      if (t.required) parts.push(`${t.required} required field${t.required === 1 ? '' : 's'} need${t.required === 1 ? 's' : ''} you (red).`);
      if (t.unread) parts.push(`${t.unread} of them ${t.unread === 1 ? 'is a question' : 'are questions'} the extension could not read: answer ${t.unread === 1 ? 'it' : 'them'} yourself, and to report it press Copy page details in the extension.`);
      if (t.optional) parts.push(`${t.optional} optional field${t.optional === 1 ? ' is' : 's are'} empty (yellow).`);
      if (summary.resumeMissing) parts.push('No resume is saved in the extension: add it on the profile page.');
      else if (summary.resume === 'not-found') parts.push('The resume could not be attached here: use the page’s upload button yourself. To report it, open the extension and press Copy page details.');
      else if (summary.resume === 'wrong-type') parts.push('The upload box does not take your resume’s file type: save it as PDF and upload it on the profile page.');
      else if (summary.resume === 'check') parts.push('Resume handed to the upload box: check that it shows as attached.');
      if (t.required || t.optional) parts.push('Fill them, then press "Store new field values to memory".');
      else parts.push('Review everything, then press the site’s Submit button.');
      bar.message(parts.join(' '), t.required ? 'warn' : 'ok');
    },

    // Values you typed (or changed) since the bot filled the page.
    collect() {
      if (!frameIsForm()) return { entries: [], profileChanged: 0 };
      const { fields } = scan();
      for (const f of fields) {
        if (recs.has(f.jmId)) continue;
        // A field the bot never processed: anything in it came from you.
        recs.set(f.jmId, { field: f, mapping: null, run: -1, filledByBot: false, botValue: null, prefilled: false, initial: null, touched: true, stored: false, storedValue: null, target: null, mark: null });
      }
      const entries = [];
      let profileChanged = 0;
      lastCollected = [];
      for (const rec of recs.values()) {
        const v = dom.readValue(rec.field);
        if (v === undefined || dom.isEmpty(rec.field, v)) continue;
        const m = rec.mapping || {};
        const yours = rec.filledByBot ? !dom.sameText(v, rec.botValue) : rec.prefilled ? !dom.sameText(v, rec.initial) : true;
        if (!yours) continue;
        if (rec.stored && dom.sameText(v, rec.storedValue)) continue;
        if (rec.field.otherFor) continue; // the "Other:" box of a choice question
        if (!storable({ label: rec.field.label, controlType: rec.field.controlType, profileKey: m.profileKey, isDeclaration: m.isDeclaration, group: m.group })) continue;
        if (rec.filledByBot && !rec.fromMemory && !rec.filledByAI && m.profileKey) {
          profileChanged += 1; // comes from your profile: change it there
          continue;
        }
        entries.push({
          label: rec.field.label,
          sectionBase: rec.field.sectionBase,
          profileKey: m.profileKey || null,
          controlType: rec.field.controlType,
          value: v,
          companyName: (payload && payload.companyName) || null,
          host: location.hostname,
        });
        lastCollected.push({ rec, value: v });
      }
      return { entries, profileChanged };
    },

    afterStore({ memory }) {
      if (payload) payload.memory = memory;
      for (const { rec, value } of lastCollected) {
        rec.stored = true;
        rec.storedValue = value;
      }
      lastCollected = [];
      refreshMarks();
    },

    // In a file-picker frame opened by an upload button on the page.
    async uploadHere(doc, srcs, since) {
      if (isTop) return null;
      const here = `${location.origin}${location.pathname}`;
      // a frame that the picker opened (also one inside the picker's frame)
      const opened = Boolean(since) && performance.timeOrigin >= since - 100;
      const wanted = (srcs || []).some((src) => {
        try {
          const u = new URL(src, location.href);
          return here.startsWith(`${u.origin}${u.pathname}`) || `${u.origin}${u.pathname}`.startsWith(here);
        } catch {
          return false;
        }
      });
      if (!wanted && !opened && !/^https:\/\/(docs|drive)\.google\.com\/.*picker/i.test(location.href)) return null;
      return uploadInFrame(doc, { arm: () => ask({ type: 'jm-arm-upload' }), disarm: () => ask({ type: 'jm-disarm-upload' }) });
    },

    message(text, tone) {
      if (!isTop) return;
      ensureBar();
      bar.busy(false);
      bar.message(text, tone);
    },
  };
}

if (window.__jm && !window.__jm.alive()) {
  try {
    window.__jm.dispose();
  } catch {
    /* left over from an older version */
  }
  window.__jm = null;
}
if (!window.__jm) window.__jm = createAgent();
