// Reading and filling form controls in the page, the way the site's own
// scripts expect: the value is set through the browser's native setter and
// the usual input / change / blur events are sent, so React, Angular, SAP UI5
// and jQuery forms all notice the new value. Nothing here clicks Submit.
const { matchOption, normalizeOption } = require('../engine/engine');

const PLACEHOLDER = /^(no selection|none selected|select|select one|select an option|choose|choose one|please select|please choose|--+|-|loading\W*|no (results|matches)( found)?)$/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
// Icon-font glyphs and zero-width spaces that dropdown widgets put in their text.
const shown = (s) => clean(String(s || '').replace(/[\u200B-\u200D\uFEFF\uE000-\uF8FF]/g, ''));
const isPlaceholder = (t) => !t || PLACEHOLDER.test(clean(t.replace(/[.…:]+$/, '')));

// Visible text of an element, without icons and hidden helper text.
function visibleText(el) {
  const clone = el.cloneNode(true);
  clone.querySelectorAll('[aria-hidden="true"],svg,style,script,input,select,textarea,[role="listbox"]').forEach((n) => n.remove());
  return shown(clone.textContent);
}

// What a type-to-search dropdown (react-select and similar) shows as chosen:
// its input is emptied after a pick and the choice is drawn next to it, in
// the same small box. Labels, hints and error lines are never taken for it.
function chosenNextTo(input) {
  let cur = input.parentElement;
  for (let i = 0; cur && i < 2; i += 1, cur = cur.parentElement) {
    if (cur.querySelectorAll('input:not([type="hidden"]),select,textarea').length > 1) break;
    if (cur.querySelector('label,legend,[role="alert"],.error,.help,.hint,small')) break;
    const t = visibleText(cur);
    if (t && !isPlaceholder(t) && t.length <= 120) return t;
  }
  return null;
}

class FillError extends Error {}

function elsOf(field) {
  return Array.from(document.querySelectorAll(`[data-jm-field="${CSS.escape(field.jmId)}"]`));
}

function elOf(field) {
  return elsOf(field)[0] || null;
}

// The choice that is on in a radio group: native radios, role="radio"
// elements (aria-checked) or Yes / No toggle buttons (aria-pressed).
function onIndex(field, els) {
  if (field.customRadio === 'checked') return els.findIndex((x) => x.getAttribute('aria-checked') === 'true');
  if (field.customRadio === 'pressed') return els.findIndex((x) => x.getAttribute('aria-pressed') === 'true');
  return els.findIndex((x) => x.checked);
}

function labelOfRadio(r) {
  const lab = r.id ? document.querySelector(`label[for="${CSS.escape(r.id)}"]`) : r.closest('label');
  return clean(lab && lab.textContent) || r.value;
}

// The value a person sees in the control right now (null when empty).
function readValue(field) {
  const els = elsOf(field);
  const el = els[0];
  if (!el) return undefined; // the control is gone
  if (field.tagValues) return tagsShown(field, el); // a chips box: the wanted values it shows
  switch (field.controlType) {
    case 'radio': {
      const i = onIndex(field, els);
      if (i < 0) return null;
      // the same words the page inspector gave this choice
      const opt = field.options && field.options.length === els.length ? field.options[i] : null;
      return opt ? opt.label : field.customRadio ? visibleText(els[i]) : labelOfRadio(els[i]);
    }
    case 'checkbox':
      if (field.customCheck) return el.getAttribute('aria-checked') === 'true' ? 'true' : 'false';
      return el.checked ? 'true' : 'false';
    case 'select':
      return el.selectedIndex >= 0 && el.value !== '' ? clean(el.options[el.selectedIndex].text) : null;
    case 'multiselect': {
      if (field.customCheck) {
        const opts = field.options && field.options.length === els.length ? field.options : null;
        const on = els.map((x, i) => (x.getAttribute('aria-checked') === 'true' ? (opts ? opts[i].label : visibleText(x) || x.getAttribute('aria-label')) : null)).filter(Boolean);
        return on.join(', ') || null;
      }
      return Array.from(el.selectedOptions).map((o) => clean(o.text)).join(', ') || null;
    }
    case 'file':
      return el.files && el.files.length ? Array.from(el.files).map((f) => f.name).join(', ') : null;
    case 'combobox': {
      if (field.customListbox || el.getAttribute('role') === 'listbox') {
        const chosen = el.querySelector('[role="option"][aria-selected="true"]');
        const t = chosen ? shown(chosen.getAttribute('aria-label') || chosen.textContent) : '';
        return t && !isPlaceholder(t) ? t : null;
      }
      if (el.tagName === 'INPUT') {
        const typed = shown(el.value);
        if (typed && !isPlaceholder(typed)) return typed;
        return chosenNextTo(el);
      }
      const inner = el.querySelector('input:not([type="hidden"])');
      // the box's text without its own floating label ("Degree*")
      let boxText = visibleText(el);
      for (const n of innerLabels(el)) boxText = boxText.replace(clean(n.innerText || n.textContent || ''), ' ');
      const t = shown((inner && inner.value) || el.getAttribute('aria-valuetext') || boxText);
      return t && !isPlaceholder(t) && !/^\*?$/.test(t) ? t : null;
    }
    case 'contenteditable':
      return clean(el.textContent) || null;
    default:
      return el.value === '' || el.value === undefined ? null : el.value;
  }
}

// Labels a dropdown names inside itself (aria-labelledby "label value"): all
// but the last inner one, which shows the chosen value.
function innerLabels(el) {
  const named = String(el.getAttribute('aria-labelledby') || '')
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id))
    .filter((n) => n && n !== el);
  // with a label outside, the inner ones show the value
  if (named.some((n) => !el.contains(n))) return [];
  return named.length >= 2 ? named.slice(0, -1) : named;
}

function isEmpty(field, value) {
  if (value === null || value === undefined || value === '') return true;
  if (field.controlType === 'checkbox') return value !== 'true';
  return false;
}

function sameText(a, b) {
  const n = (s) => normalizeOption(s).replace(/\s/g, '');
  return n(a) === n(b);
}

// The control shows the value we chose, give or take extra words around it
// ("Female", "Female ✓", "Country: India").
function showsValue(back, wanted) {
  if (!back || !wanted) return false;
  if (sameText(back, wanted)) return true;
  const n = (s) => normalizeOption(s).replace(/\s/g, '');
  const a = n(back);
  const b = n(wanted);
  return b.length >= 2 && a.includes(b) && a.length <= b.length * 3 + 12;
}

function setNative(el, value) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const desc = Object.getOwnPropertyDescriptor(proto, 'value');
  if (desc && desc.set) desc.set.call(el, value);
  else el.value = value;
}

function fire(el, type) {
  const Ctor = type === 'input' ? InputEvent : Event;
  el.dispatchEvent(new Ctor(type, { bubbles: true, cancelable: type !== 'change', composed: true }));
}

// A plain click as the page sees it: pointer/mouse down, up, click.
function press(el) {
  const r = el.getBoundingClientRect();
  const opts = { bubbles: true, cancelable: true, composed: true, view: window, button: 0, buttons: 1, clientX: r.left + Math.min(r.width / 2, 20), clientY: r.top + r.height / 2 };
  el.dispatchEvent(new PointerEvent('pointerdown', { ...opts, pointerType: 'mouse', isPrimary: true }));
  el.dispatchEvent(new MouseEvent('mousedown', opts));
  if (typeof el.focus === 'function') el.focus({ preventScroll: true });
  el.dispatchEvent(new PointerEvent('pointerup', { ...opts, buttons: 0, pointerType: 'mouse', isPrimary: true }));
  el.dispatchEvent(new MouseEvent('mouseup', { ...opts, buttons: 0 }));
  el.dispatchEvent(new MouseEvent('click', { ...opts, buttons: 0 }));
}

function key(el, k) {
  const code = { ArrowDown: 'ArrowDown', Escape: 'Escape', Enter: 'Enter' }[k] || k;
  el.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, cancelable: true, composed: true }));
  el.dispatchEvent(new KeyboardEvent('keyup', { key: k, code, bubbles: true, cancelable: true, composed: true }));
}

async function fillText(field, el, text) {
  if (field.controlType === 'select') return selectOption(field, el, { label: text });
  el.focus({ preventScroll: true });
  setNative(el, text);
  fire(el, 'input');
  fire(el, 'change');
  el.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
  el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  await sleep(0);
  const back = readValue(field);
  if (!sameText(back, text) && !showsValue(back, text)) throw new FillError(`The site did not keep the value for "${field.label}"`);
  return back;
}

async function selectOption(field, el, option) {
  let target = null;
  // Lists that depend on another answer (State after Country) can fill in a moment later.
  for (let t = 0; t < 12 && !target; t += 1) {
    const opts = Array.from(el.options);
    target = option.value !== undefined && option.value !== '' ? opts.find((o) => o.value === option.value && sameText(o.text, option.label)) || null : null;
    if (!target) target = opts.find((o) => sameText(o.text, option.label)) || null;
    if (!target && option.value !== undefined && option.value !== '') target = opts.find((o) => o.value === option.value) || null;
    if (!target) await sleep(150);
  }
  if (!target) throw new FillError(`Option "${option.label}" is not in the list`);
  el.focus({ preventScroll: true });
  setNative(el, target.value);
  target.selected = true;
  fire(el, 'input');
  fire(el, 'change');
  el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  const back = readValue(field);
  if (!showsValue(back, option.label) && !showsValue(back, target.text)) throw new FillError(`Option "${option.label}" could not be selected`);
  return back;
}

async function chooseRadio(field, option) {
  const els = elsOf(field);
  const opts = field.options || [];
  // Choices are found by the inspector's own list, which lines up with the page.
  let i = opts.length === els.length ? opts.findIndex((o) => o.value === option.value && sameText(o.label, option.label)) : -1;
  if (i < 0 && opts.length === els.length) i = opts.findIndex((o) => sameText(o.label, option.label));
  if (i < 0) i = els.findIndex((x) => x.value === option.value);
  if (i < 0) i = els.findIndex((x) => sameText(field.customRadio ? visibleText(x) : labelOfRadio(x), option.label));
  if (i < 0) throw new FillError(`Choice "${option.label}" is not on the page`);
  const r = els[i];
  const isOn = () => onIndex(field, elsOf(field)) === i;
  if (!isOn()) {
    if (field.customRadio) press(r);
    else r.click();
    await sleep(60);
  }
  if (!isOn() && !field.customRadio) {
    // styled radios that only listen to their label
    const lab = r.id ? document.querySelector(`label[for="${CSS.escape(r.id)}"]`) : r.closest('label');
    if (lab) press(lab);
    await sleep(60);
  }
  if (!isOn() && field.customRadio) {
    r.click();
    await sleep(60);
  }
  if (!isOn() && !field.customRadio) {
    r.checked = true;
    fire(r, 'input');
    fire(r, 'change');
  }
  if (!isOn()) throw new FillError(`Choice "${option.label}" could not be made`);
  return readValue(field);
}

function setCheck(field, el, checked) {
  if (el.checked !== checked) el.click();
  if (el.checked !== checked) {
    el.checked = checked;
    fire(el, 'input');
    fire(el, 'change');
  }
  if (el.checked !== checked) throw new FillError(`Checkbox "${field.label}" did not change`);
  return String(checked);
}

// Tick boxes drawn with divs (role="checkbox"): click until the set matches.
async function tickSet(field, wanted) {
  const els = elsOf(field);
  const opts = field.options || [];
  const want = new Set(wanted.map((o) => opts.findIndex((x) => x.value === o.value && x.label === o.label)).filter((i) => i >= 0));
  for (let i = 0; i < els.length; i += 1) {
    const on = els[i].getAttribute('aria-checked') === 'true';
    if (on !== want.has(i)) {
      press(els[i]);
      await sleep(80);
      if ((els[i].getAttribute('aria-checked') === 'true') !== want.has(i)) els[i].click();
      await sleep(40);
    }
  }
  const ok = els.every((x, i) => (x.getAttribute('aria-checked') === 'true') === want.has(i));
  if (!ok) throw new FillError(`The choices for "${field.label}" could not be ticked`);
  return readValue(field);
}

async function tickOne(field, el, checked) {
  if ((el.getAttribute('aria-checked') === 'true') !== checked) {
    press(el);
    await sleep(80);
  }
  if ((el.getAttribute('aria-checked') === 'true') !== checked) throw new FillError(`Tick box "${field.label}" did not change`);
  return String(checked);
}

function selectMany(field, el, options) {
  const wanted = new Set(options.map((o) => o.value));
  for (const o of el.options) o.selected = wanted.has(o.value);
  fire(el, 'input');
  fire(el, 'change');
  return readValue(field);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function attachFile(field, el, doc) {
  if (!doc || !doc.dataBase64) throw new FillError('No resume saved in the extension. Add it on the profile page under Documents');
  const file = new File([base64ToBytes(doc.dataBase64)], doc.name, { type: doc.mimeType || 'application/octet-stream', lastModified: Date.now() });
  const dt = new DataTransfer();
  dt.items.add(file);
  el.files = dt.files;
  fire(el, 'input');
  fire(el, 'change');
  await sleep(500);
  return doc.name;
}

// After an upload: does the page show the file (in the input, or as the
// widget's "uploaded" line)?
function fileShown(field, name) {
  const el = elOf(field);
  if (el && el.files && Array.from(el.files).some((f) => f.name === name)) return true;
  const base = String(name).replace(/\.[^.]+$/, '');
  const text = (document.body && document.body.innerText) || '';
  return text.includes(name) || (base.length >= 4 && text.includes(base));
}

// ---------------------------------------------------------------- custom dropdowns
const visible = (n) => {
  const r = n.getBoundingClientRect();
  const st = getComputedStyle(n);
  return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none';
};

const LIST_BOXES =
  '[role="listbox"],.select2-results__options,.chosen-results,ul.ui-autocomplete,.dropdown-menu.show,[class*="menu" i][class*="open" i],[class*="-menu"],[class*="MenuList"],[class*="listbox" i]';

// Visible list-like boxes right now (to tell which one a click opened).
function listBoxes() {
  // a closed dropdown drawn as a list box (Google Forms) is a control, not an open list
  return Array.from(document.querySelectorAll(LIST_BOXES)).filter((b) => visible(b) && b.getAttribute('aria-expanded') !== 'false');
}

// What is open before a click, to tell what the click opened.
function snapshot() {
  return { boxes: new Set(listBoxes()), options: new Set(Array.from(document.querySelectorAll('[role="option"]')).filter(visible)) };
}

// The list a custom dropdown opened: via aria-controls / aria-owns, else a
// list box that appeared after the click, else the last visible one.
function openListItems(el, before) {
  const prior = before && before.boxes ? before : { boxes: before || new Set(), options: new Set() };
  const ids = [el, el.querySelector('[aria-controls],[aria-owns]')]
    .filter(Boolean)
    .flatMap((n) => `${n.getAttribute('aria-controls') || ''} ${n.getAttribute('aria-owns') || ''}`.split(/\s+/))
    .filter(Boolean);
  let boxes = ids.map((id) => document.getElementById(id)).filter(Boolean);
  if (!boxes.length) {
    const now = listBoxes().filter((b) => !b.contains(el));
    const fresh = now.filter((b) => !prior.boxes.has(b));
    boxes = fresh.length ? fresh.slice(-1) : [];
    if (!boxes.length) {
      // A popup without a list role (Google Forms): the options that just appeared.
      const appeared = Array.from(document.querySelectorAll('[role="option"]')).filter((o) => visible(o) && !prior.options.has(o));
      if (appeared.length) {
        const seen = new Set();
        return appeared
          .map((o) => ({ label: clean(o.getAttribute('aria-label') || o.innerText || o.textContent), value: '', el: o }))
          .filter((x) => x.label && !PLACEHOLDER.test(x.label) && !seen.has(x.label) && seen.add(x.label))
          .map((x) => ({ ...x, value: x.label }));
      }
      boxes = now.slice(-1);
    }
  }
  const seen = new Set();
  const out = [];
  for (const box of boxes) {
    let items = Array.from(box.querySelectorAll('[role="option"]'));
    if (!items.length) items = Array.from(box.querySelectorAll('li,[id*="-option-"],[class*="option" i]'));
    for (const o of items) {
      if (!visible(o)) continue;
      const t = clean(o.getAttribute('aria-label') || o.innerText || o.textContent);
      if (!t || seen.has(t) || PLACEHOLDER.test(t)) continue;
      seen.add(t);
      out.push({ label: t, value: t, el: o });
      if (out.length >= 500) break;
    }
  }
  return out;
}

// Close a dropdown list: Escape first, then (if the site keeps it open) a
// second click on the control. Pages re-render a moment after a key press,
// so each step waits before looking.
async function closeList(el) {
  const open = () => el.getAttribute('aria-expanded') === 'true' || (el.querySelector('[aria-expanded="true"]') !== null);
  key(el, 'Escape');
  await sleep(80);
  if (!open()) return;
  key(document.activeElement || document.body, 'Escape');
  await sleep(80);
  if (!open()) return;
  press(el);
  await sleep(80);
}

// Opens a dropdown whose choices only appear when it is opened, reads them
// and closes it again.
async function probeOptions(field) {
  const el = elOf(field);
  if (!el) return null;
  const optionsBefore = document.querySelectorAll('[role="option"]').length;
  const before = snapshot();
  press(el);
  await sleep(300);
  let items = openListItems(el, before);
  if (!items.length && optionsBefore === 0) {
    key(el.tagName === 'INPUT' ? el : el.querySelector('input') || el, 'ArrowDown');
    await sleep(250);
    items = openListItems(el, before);
  }
  await closeList(el);
  return items.length ? items.map(({ label, value }) => ({ label, value })) : null;
}

async function fillCombobox(field, el, text, optionKind) {
  const input = el.tagName === 'INPUT' ? el : el.querySelector('input:not([type="hidden"])');
  if (showsValue(readValue(field), text)) return readValue(field);
  const before = snapshot();
  press(el);
  await sleep(150);
  if (input && !input.readOnly) {
    setNative(input, text);
    fire(input, 'input');
    await sleep(250);
  }
  let pick = null;
  for (let t = 0; t < 20 && !pick; t += 1) {
    const items = openListItems(el, before);
    pick = items.find((i) => sameText(i.label, text)) || null;
    if (!pick && items.length) {
      const m = matchOption(text, items, optionKind || 'generic');
      if (m.option) pick = items.find((i) => i.label === m.option.label) || null;
      if (!pick && t > 4) break;
    }
    if (!pick) await sleep(120);
  }
  if (!pick) {
    await closeList(el);
    throw new FillError(`No "${text}" choice appeared in the list`);
  }
  pick.el.scrollIntoView({ block: 'nearest' });
  press(pick.el);
  await sleep(150);
  let back = readValue(field);
  for (let t = 0; t < 6 && !(showsValue(back, text) || showsValue(back, pick.label)); t += 1) {
    await sleep(100);
    back = readValue(field);
  }
  if (!back || (!showsValue(back, text) && !showsValue(back, pick.label))) {
    await closeList(el);
    throw new FillError(`"${text}" could not be chosen`);
  }
  return back;
}

// ---------------------------------------------------------------- chips
// A box that collects several values as chips (skills): each value is typed,
// then picked from the suggestions, or entered with Enter when the box shows
// no suggestions at all. Values already shown as chips are skipped.
function isTagBox(field) {
  const el = elOf(field);
  if (!el || !['combobox', 'text'].includes(field.controlType)) return false;
  const input = el.tagName === 'INPUT' ? el : el.querySelector('input:not([type="hidden"])');
  if (!input) return false;
  return field.controlType === 'combobox' || input.getAttribute('role') === 'combobox' || input.hasAttribute('aria-autocomplete') || input.hasAttribute('list') || input.hasAttribute('aria-controls');
}

// The box around a chips input: up to the card with its heading.
function tagScope(input) {
  let cur = input.parentElement;
  for (let i = 0; cur && i < 8 && cur !== document.body; i += 1, cur = cur.parentElement) {
    if (cur.querySelector('h1,h2,h3,h4,h5,h6,[role="heading"],legend')) return cur;
  }
  return (input.parentElement && input.parentElement.parentElement && input.parentElement.parentElement.parentElement) || input.parentElement || input;
}

function scopeText(scope) {
  let t = scope.innerText || '';
  for (const lb of scope.querySelectorAll('[role="listbox"]')) if (lb.innerText) t = t.split(lb.innerText).join(' ');
  return normalizeOption(t);
}

const wordIn = (text, v) => {
  const w = normalizeOption(v);
  if (!w) return false;
  return new RegExp(`(^|[^a-z0-9+#])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9+#])`).test(text);
};

function tagsShown(field, el) {
  const input = el.tagName === 'INPUT' ? el : el.querySelector('input:not([type="hidden"])') || el;
  const text = scopeText(tagScope(input));
  return field.tagValues.filter((v) => wordIn(text, v)).join(', ');
}

async function fillTags(field, el, values) {
  const input = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' ? el : el.querySelector('input:not([type="hidden"]),textarea');
  if (!input) throw new FillError('No box to type the values into');
  field.tagValues = values.slice();
  const scope = tagScope(input);
  let listSeen = false;
  for (const value of values.slice(0, 25)) {
    const had = scopeText(scope);
    if (wordIn(had, value)) continue; // already a chip
    const before = snapshot();
    input.focus();
    setNative(input, value);
    fire(input, 'input');
    input.dispatchEvent(new KeyboardEvent('keyup', { key: value.slice(-1), bubbles: true }));
    let pick = null;
    let items = [];
    for (let t = 0; t < 14 && !pick; t += 1) {
      await sleep(120);
      items = openListItems(input, before).filter((i) => i.el !== input);
      if (items.length) listSeen = true;
      pick = items.find((i) => sameText(i.label, value)) || null;
      if (!pick && items.length) {
        const m = matchOption(value, items, 'generic');
        if (m.option) pick = items.find((i) => i.label === m.option.label) || null;
      }
    }
    if (pick) press(pick.el);
    else if (!items.length && !listSeen) key(input, 'Enter'); // a box that takes free text
    await sleep(250);
    if (input.value) {
      setNative(input, '');
      fire(input, 'input');
    }
  }
  await closeList(input).catch(() => null);
  input.blur();
  return tagsShown(field, el);
}

/** Fill one field as the mapper planned. Returns what the control now shows. */
async function fillField(field, fill, docs) {
  const el = elOf(field);
  if (!el) throw new FillError('The field is no longer on the page');
  switch (fill.kind) {
    case 'text':
      if (field.controlType === 'combobox') return fillCombobox(field, el, fill.text, fill.optionKind);
      return fillText(field, el, fill.text);
    case 'option':
      if (field.controlType === 'select' || field.controlType === 'multiselect') return selectOption(field, el, fill.option);
      if (field.controlType === 'radio') return chooseRadio(field, fill.option);
      if (field.controlType === 'radio') return chooseRadio(field, fill.option);
      if (field.controlType === 'combobox') return fillCombobox(field, el, fill.option.label, fill.optionKind);
      throw new FillError('Unsupported choice control');
    case 'options':
      if (field.customCheck) return tickSet(field, fill.options);
      return selectMany(field, el, fill.options);
    case 'check':
      if (field.customCheck) return tickOne(field, el, Boolean(fill.checked));
      return setCheck(field, el, Boolean(fill.checked));
    case 'combobox':
      return fillCombobox(field, el, fill.text, fill.optionKind);
    case 'tags':
      return fillTags(field, el, fill.values);
    case 'file':
      return attachFile(field, el, docs && docs[fill.documentId]);
    default:
      throw new FillError(`Cannot fill this kind of field (${fill.kind})`);
  }
}

// The element that gets the coloured outline: the control itself, or what a
// person actually sees for it (styled dropdown, label of a hidden checkbox,
// the box around a radio group).
function markTarget(field) {
  const els = elsOf(field);
  const el = els[0];
  if (!el) return null;
  if (field.controlType === 'radio' || (field.controlType === 'multiselect' && field.customCheck)) {
    if (field.customRadio === 'pressed') return el.parentElement;
    // the smallest box around all the choices
    const around = () => {
      const last = els[els.length - 1];
      let box = el.parentElement;
      while (box && !box.contains(last)) box = box.parentElement;
      // an inline wrapper (Google Forms puts the choices in a <span>) cannot show an outline
      while (box && box.parentElement && /^(inline|contents)$/.test(getComputedStyle(box).display)) box = box.parentElement;
      return box || el.parentElement;
    };
    if (field.customRadio || field.customCheck) return around();
    const named = el.closest('[role="radiogroup"],fieldset,.form-group,.field,.form-field,.form-row');
    if (named) return named;
    return els.length > 1 ? around() : el.parentElement;
  }
  if (field.controlType === 'checkbox' && field.customCheck) {
    const lab = el.closest('label');
    return lab && visible(lab) ? lab : el.parentElement || el;
  }
  if (field.controlType === 'combobox' && el.tagName === 'INPUT') {
    // A type-to-search dropdown: outline its whole box, not the small input.
    let box = el;
    let cur = el.parentElement;
    for (let i = 0; cur && i < 4; i += 1, cur = cur.parentElement) {
      if (cur.querySelector('label,legend') || cur.querySelectorAll('input:not([type="hidden"]),select,textarea').length > 1) break;
      if (visible(cur)) box = cur;
    }
    if (visible(box)) return box;
  }
  if (visible(el) && !['checkbox', 'file'].includes(field.controlType)) return el;
  if (el.tagName === 'SELECT') {
    const host = [el.nextElementSibling, el.parentElement].find((x) => x && visible(x) && x.tagName !== 'FORM' && x.tagName !== 'BODY');
    if (host) return host;
  }
  const lab = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : el.closest('label');
  if (['checkbox', 'file'].includes(field.controlType)) {
    const box = el.closest('.form-group,.field,.form-field,.form-row');
    if (box && visible(box)) return box;
    if (lab && visible(lab)) return lab;
    if (field.controlType === 'file') {
      // the drop area around a hidden file input
      let cur = el.parentElement;
      for (let i = 0; cur && i < 3; i += 1, cur = cur.parentElement) if (visible(cur)) return cur;
    }
  }
  if (lab && visible(lab)) return lab;
  let cur = el.parentElement;
  for (let i = 0; cur && i < 3; i += 1, cur = cur.parentElement) if (visible(cur)) return cur;
  return null;
}

module.exports = { isTagBox, readValue, isEmpty, fillField, probeOptions, markTarget, elOf, sameText, showsValue, fileShown, sleep, press, FillError, isShown: (n) => visible(n) };
