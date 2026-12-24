// Attaching your resume, the ways real upload boxes work:
//   1. a file input on the page, also hidden ones and ones inside shadow DOM:
//      the best one for a resume is chosen and given the file;
//   2. an "Upload resume" button that creates its file input only when
//      clicked: for a few seconds the page's own "open the file picker" call
//      is answered with your resume instead (set up by the background worker
//      in the page's own context), then the button is clicked;
//   3. an upload pop-up: after the click, its new file input is used and its
//      own Upload / Attach / OK button is pressed;
//   4. a drag-and-drop area with no file input: the file is dropped on it.
// It never presses a button that would send the application, and never
// follows a link to another page.
const dom = require('./dom');

const RESUME_RE = /resume|\bcv\b|curriculum vitae|bio-?data/i;
const NOT_RESUME_RE = /cover|photo|picture|image|avatar|selfie|certificate|transcript|mark ?sheet|id proof|aadhaar|pan card|passport|signature|logo/i;
const TRIGGER_RE = /^(upload|attach|add|select|choose|browse|import)\b.{0,30}\b(resume|cv|files?|documents?)\b|\b(resume|cv)\b.{0,20}\b(upload|attach)|^(upload|attach|browse|select files?|choose files?|upload (a )?file|attach (a )?file)$/i;
const NOT_TRIGGER_RE = /linkedin|indeed|google ?drive|dropbox|one ?drive|box\.com|paste|parse|auto-?fill|apply with|use my last|remove|delete|replace|view|download|cover|photo|picture|submit|apply now|send|next|continue|save (and|&)|review|sign|log ?in|register/i;
const DROP_RE = /drag\s*(and|&|'?n'?)?\s*drop|drop (your |a |the )?(file|resume|cv)s?\b|drop files? here|drag (a |your |the )?(files?|resume|cv)\b.{0,12}\bhere/i;
const CONFIRM_RE = /^(upload|attach|ok|done|save|confirm|use this file|upload (the )?file|attach (the )?file|upload resume|attach resume)$/i;
// Inside a file-picker frame (Google Drive picker and similar) the whole
// frame is the dialog, and its button may say Insert or Select.
const FRAME_CONFIRM_RE = /^(upload|insert|select|done|ok|attach|open|add|upload (\d+ )?files?)$/i;
const DIALOG_SEL = '[role="dialog"],[role="alertdialog"],[aria-modal="true"],dialog,.modal,.dialog,.popup,.overlay,.picker-dialog,[class*="modal" i],[class*="dialog" i]';

const clean = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
const visible = (n) => {
  if (!n || !n.isConnected) return false;
  const r = n.getBoundingClientRect();
  const st = getComputedStyle(n);
  return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none';
};

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

function makeFile(doc) {
  return new File([base64ToBytes(doc.dataBase64)], doc.name, { type: doc.mimeType || 'application/octet-stream', lastModified: Date.now() });
}

// Every file input, including those inside open shadow roots (web components).
function fileInputs(root = document) {
  const out = [];
  const walk = (node) => {
    node.querySelectorAll('input[type="file"]').forEach((i) => out.push(i));
    node.querySelectorAll('*').forEach((el) => {
      if (el.shadowRoot) walk(el.shadowRoot);
    });
  };
  walk(root);
  return out.filter((i) => !i.disabled);
}

function ownWords(el) {
  const parts = [el.getAttribute('aria-label'), el.getAttribute('title'), el.name, el.id, el.getAttribute('data-automation-id'), el.getAttribute('data-testid'), el.getAttribute('data-qa'), el.className && String(el.className)];
  if (el.id) {
    const lab = (el.getRootNode() || document).querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (lab) parts.push(lab.textContent);
  }
  const wrap = el.closest('label');
  if (wrap) parts.push(wrap.textContent);
  const lb = el.getAttribute('aria-labelledby');
  if (lb) lb.split(/\s+/).forEach((id) => parts.push((document.getElementById(id) || {}).textContent));
  return clean(parts.filter(Boolean).join(' '));
}

// Words around an element: the nearest box with a little text, and the
// heading the element sits under.
function surroundings(el) {
  const bits = [];
  let cur = el.parentElement || (el.getRootNode() && el.getRootNode().host);
  for (let i = 0; cur && i < 6; i += 1) {
    const t = clean(cur.innerText || cur.textContent);
    if (t && t.length <= 500) {
      bits.push(t);
      break;
    }
    cur = cur.parentElement || (cur.getRootNode() && cur.getRootNode().host);
  }
  // nearest heading before the element
  const all = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6,legend,[role="heading"]'));
  const anchor = el.isConnected && el.getRootNode() === document ? el : el.getRootNode().host || el;
  let heading = null;
  for (const h of all) if (h.compareDocumentPosition(anchor) & Node.DOCUMENT_POSITION_FOLLOWING) heading = h;
  if (heading) bits.push(clean(heading.textContent));
  return bits.join(' | ');
}

function scoreInput(input, count) {
  const own = ownWords(input);
  const near = surroundings(input);
  const accept = (input.getAttribute('accept') || '').toLowerCase();
  let s = 0;
  if (RESUME_RE.test(own)) s += 4;
  else if (RESUME_RE.test(near)) s += 2;
  if (NOT_RESUME_RE.test(own)) s -= 6;
  else if (NOT_RESUME_RE.test(near) && !RESUME_RE.test(near)) s -= 3;
  if (accept && !/pdf|doc|rtf|txt|\*|application/.test(accept)) s -= 6; // images only
  if (count === 1) s += 1;
  return s;
}

function acceptOk(input, doc) {
  const accept = (input.getAttribute('accept') || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  if (!accept.length) return true;
  const ext = `.${String(doc.name).split('.').pop().toLowerCase()}`;
  const mime = (doc.mimeType || '').toLowerCase();
  return accept.some((a) => a === '*' || a === '*/*' || a === ext || a === mime || (a.endsWith('/*') && mime.startsWith(a.slice(0, -1))));
}

// The page itself shows the file name (an "uploaded" line, a file chip):
// the strongest sign that the upload worked. Counted against the page as it
// was before (a question saying "Upload your CV/Resume" must not count as a
// file called Resume.pdf).
let baseline = '';
const pageText = () => (document.body && document.body.innerText) || '';
const countOf = (text, word) => (word ? text.split(word).length - 1 : 0);
function pageShows(name) {
  const base = String(name).replace(/\.[^.]+$/, '');
  const text = pageText();
  if (countOf(text, name) > countOf(baseline, name)) return true;
  return base.length >= 4 && countOf(text, base) > countOf(baseline, base);
}

const holds = (input, name) => Boolean(input && input.isConnected && input.files && Array.from(input.files).some((f) => f.name === name));

// An input inside a closed pop-up is not usable until the pop-up opens.
function usable(input) {
  const dlg = input.closest(DIALOG_SEL);
  return !dlg || visible(dlg);
}

async function waitFor(fn, ms) {
  const end = Date.now() + ms;
  for (;;) {
    if (fn()) return true;
    if (Date.now() > end) return false;
    await dom.sleep(150);
  }
}

function give(input, file) {
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
}

// Would pressing this send a form that has more than the file in it?
function sendsApplication(el) {
  const form = el.form || (el.closest && el.closest('form'));
  if (!form) return false;
  const tag = el.tagName;
  const type = (el.getAttribute('type') || (tag === 'BUTTON' ? 'submit' : '')).toLowerCase();
  if (!(tag === 'BUTTON' || tag === 'INPUT') || type !== 'submit') return false;
  const others = form.querySelectorAll('input:not([type="hidden"]):not([type="file"]):not([type="submit"]):not([type="button"]),select,textarea').length;
  return others > 3;
}

function leavesPage(el) {
  if (el.tagName !== 'A') return false;
  const href = el.getAttribute('href') || '';
  return Boolean(href) && !/^(#|javascript:)/i.test(href) && el.getAttribute('target') !== '_self' && !el.hasAttribute('role');
}

function clickables(root = document) {
  return Array.from(root.querySelectorAll('button,a,[role="button"],label,input[type="button"],span[tabindex],div[tabindex]')).filter(visible);
}

function textOf(el) {
  return clean(el.tagName === 'INPUT' ? el.value : el.innerText || el.textContent || el.getAttribute('aria-label') || el.getAttribute('title'));
}

function findTriggers() {
  const out = [];
  for (const el of clickables()) {
    const own = clean(`${textOf(el)} ${el.getAttribute('aria-label') || ''} ${el.getAttribute('title') || ''}`);
    if (!own || own.length > 80 || NOT_TRIGGER_RE.test(own) || !TRIGGER_RE.test(own)) continue;
    if (sendsApplication(el) || leavesPage(el)) continue;
    if (el.tagName === 'LABEL' && el.htmlFor) continue; // labels of inputs are covered by step 1
    const near = surroundings(el);
    let s = RESUME_RE.test(own) ? 4 : RESUME_RE.test(near) ? 2 : 0;
    if (NOT_RESUME_RE.test(own) || (NOT_RESUME_RE.test(near) && !RESUME_RE.test(near))) s -= 5;
    if (s > 0) out.push({ el, s });
  }
  return out.sort((a, b) => b.s - a.s).map((x) => x.el);
}

function findDropZone() {
  const zones = Array.from(document.querySelectorAll('div,section,label,span,p,li'))
    .filter((el) => visible(el) && DROP_RE.test(clean(el.innerText || '')) && clean(el.innerText || '').length < 300)
    // the smallest box holding the "drag and drop" words
    .filter((el, _, all) => !all.some((o) => o !== el && el.contains(o)));
  const scored = zones
    .map((z) => {
      const near = surroundings(z);
      const s = RESUME_RE.test(near) ? 2 : zones.length === 1 ? 1 : 0;
      // drop on the words themselves: the event bubbles up to the drop area
      return { z, s: NOT_RESUME_RE.test(near) && !RESUME_RE.test(near) ? -1 : s };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);
  return scored.length ? scored[0].z : null;
}

function drop(el, file) {
  const dt = new DataTransfer();
  dt.items.add(file);
  for (const type of ['dragenter', 'dragover', 'drop']) {
    el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: dt }));
  }
}

function pageMentionsResume() {
  const t = clean((document.body && document.body.innerText) || '');
  return RESUME_RE.test(t) && /upload|attach|browse|drag|drop|choose file|select file/i.test(t);
}

function confirmButton(near) {
  const dialog = near.closest(DIALOG_SEL) || (near.getRootNode() && near.getRootNode().host && near.getRootNode().host.closest(DIALOG_SEL));
  const scope = dialog || (near.form && near.form.querySelectorAll('input:not([type="hidden"]):not([type="file"]),select,textarea').length <= 3 ? near.form : null);
  if (!scope) return null;
  return clickables(scope).find((b) => CONFIRM_RE.test(textOf(b)) && !sendsApplication(b) && !leavesPage(b)) || null;
}

// Give the file to one input and make sure the page took it.
async function settle(input, doc, file, how, alreadyGiven) {
  if (!acceptOk(input, doc)) return { status: 'wrong-type', detail: input.getAttribute('accept') };
  if (!alreadyGiven) give(input, file);
  // a pop-up's own Upload / Attach / OK button first: the pop-up may show the
  // file name before the file is really added
  const btn = confirmButton(input);
  if (btn) {
    await dom.sleep(300);
    if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') await waitFor(() => !btn.disabled && btn.getAttribute('aria-disabled') !== 'true', 3000);
    dom.press(btn);
    if (await waitFor(() => pageShows(doc.name), 6000)) return { status: 'attached', how: `${how} + its upload button` };
    return { status: 'check', how };
  }
  if (await waitFor(() => pageShows(doc.name), 2000)) return { status: 'attached', how };
  // A plain file input keeps the file until the form is sent; the name shows
  // inside the input itself, which pages do not print as text.
  if (holds(input, doc.name)) return { status: 'attached', how };
  return { status: 'check', how };
}

// Buttons inside a picker that open the computer's file chooser.
const BROWSE_RE = /^(browse|browse files|select (a )?files?( from (your|my) (device|computer))?|choose (a )?files?|upload from (your |my )?(device|computer)|select from (your |my )?(device|computer))$/i;

// An upload button can open a menu of sources: the computer is chosen, never
// a cloud drive, a link or a stored profile.
const DEVICE_RE = /\b(computer|device|desktop|hard drive|my files|local|this (pc|phone)|files? on)\b|^(upload|browse|choose|select)( (a|your))?( new)? (file|document|resume|cv)s?$|^upload$/i;
const NOT_DEVICE_RE = /drive|dropbox|one ?drive|box\.com|icloud|linkedin|indeed|url|link|profile|paste|camera|photo|remove|delete|view|download/i;
const MENU_SEL = '[role="menu"],[role="listbox"],[role="dialog"] [role="list"],.menu,[class*="menu" i]';
const MENU_ITEM_SEL = '[role="menuitem"],[role="menuitemradio"],[role="option"],[role="button"],button,li,a';
const openMenus = () => Array.from(document.querySelectorAll(MENU_SEL)).filter(visible);
function deviceItem(menu) {
  const items = Array.from(menu.querySelectorAll(MENU_ITEM_SEL)).filter(visible);
  const named = (i) => clean(`${textOf(i)} ${i.getAttribute('aria-label') || ''}`);
  return items.find((i) => DEVICE_RE.test(named(i)) && !NOT_DEVICE_RE.test(named(i)) && !leavesPage(i)) || null;
}

const originPath = (src) => {
  try {
    const u = new URL(src, location.href);
    return `${u.origin}${u.pathname}`.slice(0, 120);
  } catch {
    return String(src || '').slice(0, 60);
  }
};
const openDialogs = () => Array.from(document.querySelectorAll(DIALOG_SEL)).filter(visible);
// Frames that appeared since the click (a picker can start hidden while it loads).
const newFrames = (before) =>
  Array.from(document.querySelectorAll('iframe')).filter((f) => {
    if (before.has(f)) return false;
    const r = f.getBoundingClientRect();
    // a picker is big, or sits in a dialog (small new frames are trackers)
    return (r.width > 150 && r.height > 100) || (r.width > 0 && Boolean(f.closest(DIALOG_SEL)));
  });
const browseIn = (scope) => clickables(scope).find((b) => BROWSE_RE.test(textOf(b)) || BROWSE_RE.test(clean(b.getAttribute('aria-label') || '')));
const dropIn = (scope) =>
  Array.from(scope.querySelectorAll('div,section,label,span,p,li'))
    .filter((el) => visible(el) && DROP_RE.test(clean(el.innerText || '')) && clean(el.innerText || '').length < 300)
    .filter((el, _, all) => !all.some((o) => o !== el && el.contains(o)))[0] || null;
const confirmIn = (scope, not) =>
  clickables(scope).find(
    (b) => b !== not && !b.closest('[role="tab"],[role="tablist"]') && CONFIRM_RE.test(textOf(b)) && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && !sendsApplication(b) && !leavesPage(b)
  ) || null;

/**
 * Attach the resume on this page (this frame).
 * Returns { status: 'attached' | 'check' | 'none' | 'not-found' | 'no-resume' | 'wrong-type', how?, detail?, trace }
 *   attached: the page shows the file (or a plain file input holds it);
 *   check: handed to the upload box, but the page does not show it yet;
 *   none: nothing on this page asks for a resume;
 *   not-found: it asks, but none of the ways worked.
 * trace: what was tried, in a few words each (shown in "Copy page details").
 */
async function attachResume(doc, { arm, disarm, alreadyIn, inFrames } = {}) {
  const trace = [];
  const done = (r) => ({ ...r, trace });
  if (!doc || !doc.dataBase64) return done({ status: pageMentionsResume() ? 'no-resume' : 'none' });
  baseline = pageText();
  if (countOf(baseline, doc.name) > 0) return done({ status: 'attached', how: 'already there' });
  const file = makeFile(doc);

  // 1. a file input that can be used now
  if (alreadyIn && alreadyIn.isConnected && usable(alreadyIn)) {
    trace.push('given to the file box the form rules found');
    return done(await settle(alreadyIn, doc, file, 'file input', true));
  }
  const inputs = fileInputs().filter(usable);
  const ranked = inputs.map((i) => ({ i, s: scoreInput(i, inputs.length) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  trace.push(`file boxes on the page: ${inputs.length}, for a resume: ${ranked.length}`);
  if (ranked.length) return done(await settle(ranked[0].i, doc, file, 'file input'));

  // 2. an upload button: what it opens takes the file (its file box, a picker
  //    frame, a pop-up with a Browse button or a drop area)
  const triggers = findTriggers().slice(0, 2);
  trace.push(triggers.length ? `upload buttons: ${triggers.map((t) => `"${textOf(t).slice(0, 40)}"`).join(', ')}` : 'no upload button for a resume');
  for (const trigger of triggers) {
    const r = await tryTrigger(trigger, doc, file, { arm, disarm, inFrames, trace });
    if (r) return done(r);
  }

  // 3. a drag-and-drop area
  const zone = findDropZone();
  if (zone) {
    trace.push('dropped on the drag-and-drop area');
    drop(zone, file);
    if (await waitFor(() => pageShows(doc.name), 2500)) return done({ status: 'attached', how: 'drag and drop' });
    return done({ status: 'check', how: 'drag and drop' });
  }
  return done({ status: pageMentionsResume() ? 'not-found' : 'none' });
}

async function tryTrigger(trigger, doc, file, { arm, disarm, inFrames, trace }) {
  const usableBefore = new Set(fileInputs().filter(usable));
  const framesBefore = new Set(document.querySelectorAll('iframe'));
  const dialogsBefore = new Set(openDialogs());
  const menusBefore = new Set(openMenus());
  const given = () => document.documentElement.getAttribute('data-jm-upload') === 'done';
  document.documentElement.removeAttribute('data-jm-upload');
  let armedAt = 0;
  const armNow = async () => {
    if (arm && (await arm().catch(() => false))) armedAt = Date.now();
  };
  await armNow();
  const pressedAt = Date.now();
  dom.press(trigger);
  trace.push(`pressed "${textOf(trigger).slice(0, 40)}"`);
  const pressed = new Set();
  let dropped = false;
  try {
    const end = Date.now() + 15000;
    while (Date.now() < end) {
      await dom.sleep(250);
      // a. the page asked for a file (its file chooser) and got the resume
      if (given()) {
        trace.push('the page asked for a file: the resume was given');
        const inPopup = fileInputs().find((i) => holds(i, doc.name) && usable(i));
        if (inPopup) return settle(inPopup, doc, file, 'upload button', true);
        const dlg = openDialogs().filter((d) => !dialogsBefore.has(d)).pop();
        const ok = dlg && (await (async () => {
          let b = null;
          await waitFor(() => (b = confirmIn(dlg)), 4000);
          return b;
        })());
        if (ok) {
          trace.push(`pressed "${textOf(ok).slice(0, 30)}" in the pop-up`);
          dom.press(ok);
        }
        if (await waitFor(() => pageShows(doc.name), ok ? 10000 : 5000)) return { status: 'attached', how: ok ? 'upload button + its upload button' : 'upload button' };
        return { status: 'check', how: 'upload button' };
      }
      // b. a new file box (a pop-up)
      const now = fileInputs().filter((i) => usable(i) && !usableBefore.has(i));
      const pick = now.map((i) => ({ i, s: scoreInput(i, now.length) + 2 })).sort((a, b) => b.s - a.s)[0];
      if (pick && pick.s > 0) {
        trace.push('a new file box appeared: the resume was given to it');
        return settle(pick.i, doc, file, 'upload pop-up');
      }
      // c. a file picker in its own frame (Google Forms' "Add file" opens Google's)
      const frames = newFrames(framesBefore);
      if (frames.length && inFrames) {
        trace.push(`a frame opened: ${frames.map((f) => originPath(f.src)).join(', ')}`);
        await dom.sleep(1500); // let it load
        const res = await inFrames(frames.map((f) => f.src).filter(Boolean), pressedAt).catch((e) => ({ given: false, trace: [`could not reach it: ${(e && e.message) || e}`] }));
        for (const t of (res && res.trace) || []) trace.push(`in the frame: ${t}`);
        if (await waitFor(() => pageShows(doc.name), 25000)) return { status: 'attached', how: 'file picker' };
        trace.push('the page did not show the file name after 25 s');
        return { status: res && res.given ? 'check' : 'not-found', how: 'file picker' };
      }
      // d. a menu of sources ("Upload from computer", "Google Drive")
      const menu = openMenus().filter((m) => !menusBefore.has(m) && !m.contains(trigger)).pop();
      const item = menu && deviceItem(menu);
      if (item && !pressed.has(item)) {
        pressed.add(item);
        if (!armedAt || Date.now() - armedAt > 6000) await armNow();
        trace.push(`chose "${textOf(item).slice(0, 40)}" in its menu`);
        dom.press(item);
        continue;
      }
      // e. a pop-up on the page with a Browse button or a drop area
      const dlg = openDialogs().filter((d) => !dialogsBefore.has(d)).pop();
      if (dlg) {
        const browse = browseIn(dlg);
        if (browse && !pressed.has(browse)) {
          pressed.add(browse);
          if (!armedAt || Date.now() - armedAt > 6000) await armNow();
          trace.push(`pressed "${textOf(browse).slice(0, 30)}" in the pop-up`);
          dom.press(browse);
          continue; // the next round sees the file given
        }
        const zone = !dropped && dropIn(dlg);
        if (zone) {
          dropped = true;
          trace.push('dropped on the pop-up’s drop area');
          drop(zone, file);
          await dom.sleep(600);
          const ok = confirmIn(dlg);
          if (ok) {
            trace.push(`pressed "${textOf(ok).slice(0, 30)}" in the pop-up`);
            dom.press(ok);
          }
          if (await waitFor(() => pageShows(doc.name), 10000)) return { status: 'attached', how: 'pop-up drop area' };
          return { status: 'check', how: 'pop-up drop area' };
        }
      }
    }
    trace.push('nothing that takes a file appeared within 15 s');
    return null;
  } finally {
    if (armedAt && disarm) await disarm().catch(() => null);
  }
}

/**
 * Inside a file-picker frame that opened after an upload button was pressed:
 * give the resume to its file box (or its Browse button, or its drop area)
 * and press its Upload / Insert button if it has one.
 */
async function uploadInFrame(doc, { arm, disarm } = {}) {
  const trace = [];
  if (!doc || !doc.dataBase64) return { given: false, trace: ['no resume saved'] };
  const file = makeFile(doc);
  let input = null;
  const find = () => {
    input = fileInputs().find((i) => acceptOk(i, doc)) || null;
    return Boolean(input);
  };
  const ready = () => find() || Boolean(browseIn(document)) || Boolean(dropIn(document));
  // a picker may open on another tab first ("Recent", "My Drive")
  const uploadTab = () => Array.from(document.querySelectorAll('[role="tab"]')).find((t) => visible(t) && /^upload$/i.test(textOf(t)) && t.getAttribute('aria-selected') !== 'true');
  // pickers load slowly
  await waitFor(() => ready() || Boolean(uploadTab()), 10000);
  const tab = !input && uploadTab();
  if (tab) {
    trace.push('opened its Upload tab');
    dom.press(tab);
    await waitFor(ready, 6000);
  }
  let given = false;
  let browse = null;
  const others = fileInputs().filter((i) => !acceptOk(i, doc));
  if (input) {
    give(input, file);
    given = true;
    trace.push('gave the resume to its file box');
  } else {
    if (others.length) trace.push(`its file box does not take ${String(doc.name).split('.').pop()} files (${others[0].getAttribute('accept')})`);
    // a Browse button that makes its file box only when pressed
    browse = browseIn(document);
    if (browse && arm) {
      document.documentElement.removeAttribute('data-jm-upload');
      const armed = await arm().catch(() => false);
      dom.press(browse);
      if (armed) given = await waitFor(() => document.documentElement.getAttribute('data-jm-upload') === 'done', 4000);
      if (disarm) await disarm().catch(() => null);
      trace.push(given ? `pressed "${textOf(browse).slice(0, 30)}": the resume was given` : `pressed "${textOf(browse).slice(0, 30)}", but no file box asked for a file`);
    }
    if (!given) {
      const zone = dropIn(document);
      if (zone) {
        drop(zone, file);
        given = true;
        trace.push('dropped the resume on its drop area');
      }
    }
    if (!given) {
      trace.push(`no file box, Browse button or drop area here (${location.origin}${location.pathname.slice(0, 60)})`);
      return { given: false, trace };
    }
  }
  await dom.sleep(900);
  // a confirm button (Upload, Insert, Select); many pickers send the file by themselves
  let btn = null;
  await waitFor(() => {
    btn =
      clickables().find(
        (x) =>
          x !== browse &&
          !x.closest('[role="tab"],[role="tablist"]') &&
          x.getAttribute('aria-selected') == null &&
          FRAME_CONFIRM_RE.test(textOf(x)) &&
          !x.disabled &&
          x.getAttribute('aria-disabled') !== 'true'
      ) || null;
    return Boolean(btn);
  }, 6000);
  if (btn) {
    dom.press(btn);
    trace.push(`pressed "${textOf(btn).slice(0, 30)}"`);
  } else trace.push('no Upload / Insert button: the picker sends the file by itself');
  return { given, pressed: Boolean(btn), trace };
}

module.exports = { attachResume, uploadInFrame, fileInputs, scoreInput };
