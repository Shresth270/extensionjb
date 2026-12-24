// This function runs INSIDE the web page (via Playwright frame.evaluate), so it
// may only use browser APIs — no Node modules and no variables from outside.
//
// It reads the page the way a careful human would:
//   - every visible form control, with its visible label, type, required flag,
//     options, current value and the section heading it sits under
//   - buttons (to find Add / Remove / Submit / Create account / Sign in)
//   - headings and short instruction notes per section
//   - visible error messages
//   - signals used by the challenge and account detectors
//
// Each control gets a `data-jm-field` attribute for this browser session so
// the filler can find it again quickly. The filler also keeps label, id, name
// and placeholder locators as fallbacks in case the page re-renders.

/* eslint-disable no-undef */
function inspectPageInBrowser(opts) {
  const options = opts || {};
  const MAX_TEXT = 20000;

  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const isVisible = (el) => {
    if (!el || !el.isConnected) return false;
    if (el.closest('[hidden],[aria-hidden="true"]')) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const textOf = (el) => (el ? clean(el.innerText || el.textContent || '') : '');
  // A choice drawn by its children or its label can itself have no size
  // (a zero-size host with an absolutely placed circle): it is shown when it
  // is not hidden and its label, row or drawing is.
  const choiceShown = (el) => {
    if (isVisible(el)) return true;
    if (!el || !el.isConnected || el.closest('[hidden]')) return false;
    if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ visibilityProperty: true })) return false;
    const st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden') return false;
    if (Array.from(el.children).some(isVisible)) return true;
    const host = el.closest('label') || el.parentElement;
    return Boolean(host && isVisible(host) && clean(host.innerText || host.textContent || '').length < 300);
  };

  const HEADING_SELECTOR =
    'h1,h2,h3,h4,h5,h6,legend,[role="heading"],.section-title,.sectionTitle,.section-header,.sectionHeader,.panel-title,.form-section-title';

  // ---- section tracking: walk the DOM in order, remember the last heading
  const sectionOf = new Map();
  const sectionNotes = {};
  const headings = [];
  let currentSection = 'General';
  const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_ELEMENT);
  let node = walker.currentNode;
  // A <legend> that only labels one radio/checkbox group ("Gender") is a field
  // label, not a section heading.
  const isSingleGroupLegend = (el) => {
    if (el.tagName !== 'LEGEND' || !el.parentElement) return false;
    const names = new Set(
      Array.from(el.parentElement.querySelectorAll('input,select,textarea')).map((c) =>
        c.type === 'radio' || c.type === 'checkbox' ? `g:${c.name}` : `c:${c.name || c.id || Math.random()}`
      )
    );
    return names.size <= 1;
  };
  while (node) {
    if (node.matches && node.matches(HEADING_SELECTOR) && isVisible(node) && !isSingleGroupLegend(node)) {
      // Strip icon glyphs such as a collapse chevron "⌄" in front of the title.
      const t = textOf(node).replace(/^[^\p{L}\p{N}]+/u, '').trim();
      if (t && t.length <= 120) {
        currentSection = t;
        headings.push({ text: t, level: node.tagName });
      }
    } else if (node.matches && node.matches('input,select,textarea,[role="combobox"],[role="radiogroup"],[role="radio"],[contenteditable="true"],button,a,[role="button"]')) {
      sectionOf.set(node, currentSection);
    } else if (node.matches && node.matches('p,.instruction,.instructions,.help-text,.helptext,.note,.form-note,small') && isVisible(node)) {
      const t = textOf(node);
      if (t && t.length > 10 && t.length < 400) {
        (sectionNotes[currentSection] = sectionNotes[currentSection] || []).push(t);
      }
    }
    node = walker.nextNode();
  }

  // Text of the elements an aria-labelledby points at. Libraries such as MUI
  // and Headless UI list the control itself there, and the control shows the
  // chosen value: that part is skipped so the label stays the same whether
  // or not a value is chosen.
  // Words of the elements an aria-labelledby names. The element itself is
  // skipped (MUI names its own value). Inside the element, Material selects
  // name their floating label and then their chosen-value text: of two or
  // more such inner nodes the last one is the value and is skipped.
  const innerLabelNodes = (ids, self) => {
    if (!self) return [];
    const named = String(ids || '')
      .split(/\s+/)
      .filter(Boolean)
      .map((id) => document.getElementById(id))
      .filter((n) => n && n !== self);
    // with a label outside, the inner ones show the value
    if (named.some((n) => !self.contains(n))) return [];
    return named.length >= 2 ? named.slice(0, -1) : named;
  };
  const textByIds = (ids, self) => {
    const keepInner = new Set(innerLabelNodes(ids, self));
    return clean(
      String(ids || '')
        .split(/\s+/)
        .filter(Boolean)
        .map((id) => document.getElementById(id))
        .filter((n) => n && n !== self && (!(self && self.contains(n)) || keepInner.has(n)))
        .map((n) => textOf(n))
        .join(' ')
    );
  };

  // ---- label resolution, most specific first
  const labelFor = (el) => {
    if (el.getAttribute('aria-labelledby')) {
      const t = textByIds(el.getAttribute('aria-labelledby'), el);
      if (t) return t;
    }
    if (el.id) {
      const lab = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (lab && textOf(lab)) return textOf(lab);
    }
    const wrapping = el.closest('label');
    if (wrapping) {
      const clone = wrapping.cloneNode(true);
      clone.querySelectorAll('input,select,textarea,option').forEach((c) => c.remove());
      const t = clean(clone.textContent);
      if (t) return t;
    }
    if (el.getAttribute('aria-label')) return clean(el.getAttribute('aria-label'));
    // A label-like element just before the control inside the same container
    const container = el.closest('.form-group,.field,.form-field,.form-row,.input-group,.control-group,div,td,li');
    // Only trust a container that wraps this one control (plus maybe a
    // sibling), otherwise we would pick up another field's label.
    const controlsInside = container ? container.querySelectorAll('input:not([type="hidden"]),select,textarea').length : 0;
    if (container && controlsInside <= 2) {
      const lab = container.querySelector('label,.label,.field-label,.control-label,span.title');
      if (lab && !lab.contains(el) && textOf(lab) && textOf(lab).length < 200) return textOf(lab);
      // Table layouts: label in the previous cell
      if (container.tagName === 'TD' && container.previousElementSibling) {
        const t = textOf(container.previousElementSibling);
        if (t && t.length < 200) return t;
      }
    }
    if (el.getAttribute('placeholder')) return clean(el.getAttribute('placeholder'));
    if (el.getAttribute('title')) return clean(el.getAttribute('title'));
    if (el.name) return el.name;
    return '';
  };

  const describedBy = (el) => {
    const ids = el.getAttribute('aria-describedby');
    if (!ids) return '';
    return clean(
      ids
        .split(/\s+/)
        .map((id) => textOf(document.getElementById(id)))
        .join(' ')
    );
  };

  const fieldErrorFor = (el) => {
    const parts = [];
    if (el.getAttribute('aria-invalid') === 'true') parts.push(describedBy(el) || 'Marked invalid by the portal');
    const container = el.closest('.form-group,.field,.form-field,.form-row,div');
    if (container) {
      container.querySelectorAll('.error,.error-message,.invalid-feedback,.field-error,[role="alert"]').forEach((e) => {
        if (isVisible(e) && textOf(e)) parts.push(textOf(e));
      });
    }
    return clean([...new Set(parts)].join(' ')).slice(0, 300) || null;
  };

  const usesStarMarkers = Array.from(document.querySelectorAll('label,.label,.field-label')).some((l) => /\*/.test(l.textContent || ''));
  const requiredFlag = (el, rawLabel) => {
    if (el.required || el.getAttribute('aria-required') === 'true') return true;
    if (/\*|\(required\)|\bmandatory\b/i.test(rawLabel)) return true;
    const container = el.closest('.form-group,.field,.form-field,.form-row');
    if (container && /\brequired\b/.test(container.className || '')) return true;
    if (usesStarMarkers) return false;
    return null; // unknown
  };

  const rawLabelText = (el) => {
    // label text including the "*" marker (labelFor strips nothing, but we
    // want the raw text for the required check)
    return labelFor(el);
  };

  // Session markers are STABLE: an element keeps its marker across
  // re-inspections, so stored locators never start pointing at a different
  // element. New elements get a fresh number from a page-wide counter.
  const stamp = (el, prefix) => {
    const attr = prefix === 'f' ? 'data-jm-field' : 'data-jm-button';
    const existing = el.getAttribute(attr);
    if (existing) return existing;
    window.__jmSeq = (window.__jmSeq || 0) + 1;
    const id = `${prefix}${window.__jmSeq}`;
    if (options.stamp !== false) el.setAttribute(attr, id);
    return id;
  };

  const cssPath = (el) => {
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && parts.length < 6) {
      let sel = cur.tagName.toLowerCase();
      if (cur.id && !/\d{3,}/.test(cur.id)) {
        sel += `#${CSS.escape(cur.id)}`;
        parts.unshift(sel);
        break;
      }
      const parent = cur.parentElement;
      if (parent) {
        const same = Array.from(parent.children).filter((c) => c.tagName === cur.tagName);
        if (same.length > 1) sel += `:nth-of-type(${same.indexOf(cur) + 1})`;
      }
      parts.unshift(sel);
      cur = parent;
    }
    return parts.join(' > ');
  };

  // ---- dropdowns
  const PLACEHOLDER_OPTION = /^(no selection|none selected|select|select one|select an option|choose|choose one|please select|please choose|--+|-|loading\W*)$/i;
  // Many styled dropdowns (Select2, Chosen, bootstrap-select…) keep the real
  // <select> hidden next to the styled one. The hidden <select> is used as the
  // field (it has the real options); the styled widget is skipped.
  const proxyOf = new Map(); // hidden select -> its visible styled widget
  const skipProxy = new Set();
  document.querySelectorAll('select').forEach((sel) => {
    if (isVisible(sel)) return;
    if (sel.closest('[hidden]')) return;
    const real = Array.from(sel.options).filter((o) => clean(o.text) && !PLACEHOLDER_OPTION.test(clean(o.text)));
    if (!real.length) return;
    const host = [sel.nextElementSibling, sel.parentElement].find((x) => x && isVisible(x) && x.tagName !== 'FORM' && x.tagName !== 'BODY');
    if (!host) return;
    proxyOf.set(sel, host);
    skipProxy.add(host);
    host.querySelectorAll('input,[role="combobox"],[contenteditable="true"],[aria-haspopup]').forEach((x) => skipProxy.add(x));
  });
  // Choices of a custom dropdown that are already in the page (often hidden
  // until opened): via aria-controls / aria-owns.
  const optionsInPage = (el) => {
    const ids = `${el.getAttribute('aria-controls') || ''} ${el.getAttribute('aria-owns') || ''}`.trim();
    for (const id of ids.split(/\s+/).filter(Boolean)) {
      const box = document.getElementById(id);
      if (!box) continue;
      const opts = Array.from(box.querySelectorAll('[role="option"]'))
        .map((o) => clean(o.getAttribute('aria-label') || textOf(o) || o.textContent))
        .filter((t) => t && !PLACEHOLDER_OPTION.test(t));
      if (opts.length) return [...new Set(opts)].slice(0, 500).map((t) => ({ label: t, value: t }));
    }
    return [];
  };
  // Inputs that open a list instead of taking free text.
  const dropdownLike = (el) => {
    const hp = (el.getAttribute('aria-haspopup') || '').toLowerCase();
    if (['listbox', 'true', 'menu', 'tree', 'grid'].includes(hp)) return true;
    if (el.getAttribute('role') === 'combobox') return true;
    if (el.readOnly) {
      const box = el.parentElement;
      const icon = box && box.querySelector('[class*="arrow" i],[class*="caret" i],[class*="dropdown" i],[class*="IconBtn" i],[class*="picker" i]');
      if (icon && !/calendar|date/i.test(`${icon.className} ${el.placeholder || ''}`)) return true;
    }
    return false;
  };
  // Instructions shown with the field's section ("enter NA if none").
  const notesFor = (section) => (sectionNotes[section] || []).join(' ').slice(0, 600) || null;

  // Shown text of a choice control without icon glyphs or zero-width spaces.
  const shownChoice = (s) => clean(String(s || '').replace(/[\u200B-\u200D\uFEFF\uE000-\uF8FF]/g, ''));
  const isPlaceholder = (t) => PLACEHOLDER_OPTION.test(clean(String(t || '').replace(/[.…:]+$/, '')));

  // The words next to one radio button: its own label, or the text right
  // after it ("<input type=radio> <span>Yes</span>").
  const radioOptionLabel = (r) => {
    if (r.getAttribute('aria-label')) return clean(r.getAttribute('aria-label'));
    if (r.getAttribute('aria-labelledby')) {
      const t = textByIds(r.getAttribute('aria-labelledby'), r);
      if (t) return t;
    }
    if (r.id) {
      const lab = document.querySelector(`label[for="${CSS.escape(r.id)}"]`);
      if (lab && textOf(lab)) return textOf(lab);
    }
    const wrap = r.closest('label');
    if (wrap) {
      const clone = wrap.cloneNode(true);
      clone.querySelectorAll('input,select,textarea,option').forEach((c) => c.remove());
      const t = clean(clone.textContent);
      if (t) return t;
    }
    let n = r.nextSibling;
    for (let hops = 0; n && hops < 3; hops += 1, n = n.nextSibling) {
      if (n.nodeType === 3 && clean(n.textContent)) return clean(n.textContent);
      if (n.nodeType === 1) {
        if (n.matches('input,select,textarea') || n.querySelector('input[type="radio"]')) break;
        const t = textOf(n);
        if (t && t.length < 80) return t;
      }
    }
    const p = r.parentElement;
    if (p && p.querySelectorAll('input[type="radio"]').length === 1) {
      const t = textOf(p);
      if (t && t.length < 80) return t;
    }
    return r.value;
  };

  // The question a group of choices answers, when the group itself has no
  // aria label or legend: the label-like text just before its first choice
  // inside the same field box.
  const questionBefore = (box, items) => {
    if (!box) return '';
    const first = items[0];
    const candidates = Array.from(box.querySelectorAll('label,span,p,div,strong,b,h4,h5,h6'));
    let best = '';
    for (const n of candidates) {
      if (items.some((i) => n.contains(i) || i.contains(n))) continue;
      if (n.querySelector('input,select,textarea,[role="radio"],button')) continue;
      if (!(n.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      if (n.htmlFor && items.some((i) => i.id === n.htmlFor)) continue;
      const t = textOf(n);
      if (t && t.length < 200) best = t; // the last one before the choices wins
    }
    return best;
  };

  // ---- question boxes (Google Forms, Microsoft Forms, Typeform-style pages):
  // one box per question with a title, and controls whose own label is a
  // generic word ("Date", "Your answer", "Choose").
  const TITLE_SEL = '[role="heading"],legend,h1,h2,h3,h4,h5,h6';
  const GENERIC_LABEL = /^(date|time|your answer|answer|short answer|long answer|response|choose|select|other|hour|minutes?|month|day|year|dd|mm|yyyy|hh|am\/pm|text|value|unlabelled field|choice|option|enter (your )?answer|type (your )?answer( here)?)$/i;
  const machineLike = (t) => !/\s/.test(t) && /[\d._[\]-]/.test(t);
  // How many questions a box holds (a radio / tick group counts as one).
  const questionsIn = (box) => {
    const inputs = Array.from(box.querySelectorAll('input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]),select,textarea,[role="listbox"],[role="combobox"]:not(input)'));
    const groups = box.querySelector('[role="radio"],input[type="radio"]') ? 1 : 0;
    const ticks = box.querySelector('[role="checkbox"],input[type="checkbox"]') ? 1 : 0;
    return inputs.length + groups + ticks;
  };
  // The title of the question a control belongs to: the nearest heading
  // before it inside a box that holds just that question.
  // A box that holds one question (Google Forms list items, fieldsets, ARIA groups).
  const QUESTION_BOX = '[role="listitem"],fieldset,[role="group"],[role="radiogroup"],[data-automation-id="questionItem"]';
  const questionTitle = (el) => {
    let cur = el.parentElement;
    for (let i = 0; cur && i < 10 && cur !== document.body && cur !== document.documentElement; i += 1, cur = cur.parentElement) {
      const titles = Array.from(cur.querySelectorAll(TITLE_SEL)).filter((h) => !h.contains(el) && (h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) && textOf(h));
      if (titles.length) {
        const h = titles[0];
        const questionBox = cur.matches(QUESTION_BOX);
        // a section with a heading and several fields is not one question
        if (titles.length > 1 || questionsIn(cur) > (questionBox ? 4 : 2)) return null;
        if (!questionBox && h.getAttribute('role') !== 'heading' && h.tagName !== 'LEGEND') return null;
        return { text: textOf(h).slice(0, 300), box: cur, heading: h };
      }
    }
    return null;
  };
  // Required marks a page may use besides the required attribute: a star in
  // the title (also one drawn by CSS), a "Required question" label, a
  // "required" class, or a "This is a required question" error line.
  const REQUIRED_MARK = '[aria-label="Required question" i],[aria-label="required" i],abbr[title*="required" i],.required-asterisk,.asterisk,[class*="RequiredAsterisk"],[class*="required-mark" i]';
  const starAfter = (n) => {
    try {
      return /\*/.test(getComputedStyle(n, '::after').content || '') || /\*/.test(getComputedStyle(n, '::before').content || '');
    } catch {
      return false;
    }
  };
  const boxRequired = (box, title) => {
    if (!box) return false;
    if (title && (/\*/.test(textOf(title)) || starAfter(title) || title.querySelector(REQUIRED_MARK))) return true;
    if (box.querySelector(REQUIRED_MARK)) return true;
    const alerts = Array.from(box.querySelectorAll('[role="alert"],.error,.error-message,.invalid-feedback')).map((n) => textOf(n));
    return alerts.some((t) => /\brequired\b|mandatory|cannot be (left )?(blank|empty)|please (select|choose|fill|answer)/i.test(t));
  };
  const labelRequired = (el) => {
    const lab = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : el.closest('label');
    return Boolean(lab && (/\b(required|mandatory)\b/i.test(lab.className || '') || starAfter(lab) || lab.querySelector(REQUIRED_MARK)));
  };

  // A file input's purpose from what surrounds it, when its own label is a
  // generic word ("Attach", "Browse", "Upload").
  const GENERIC_FILE_LABEL = /^(files?|uploads?|upload (a )?(file|document)|browse|attach(ment)?s?|choose (a )?file|select (a )?files?|drop.*|drag.*|input|documents?|unlabelled field)$/i;
  const nearText = (el) => {
    let cur = el.parentElement;
    for (let i = 0; cur && i < 4; i += 1, cur = cur.parentElement) {
      const t = textOf(cur);
      if (t && t.length >= 3 && t.length <= 300) return t;
    }
    return '';
  };
  const fileLabel = (el, label) => {
    const fold = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const own = fold([label, el.name, el.id, el.getAttribute('data-automation-id'), el.getAttribute('data-testid'), el.getAttribute('data-qa'), describedBy(el)].filter(Boolean).join(' '));
    if (/resume|\bcv\b|curriculum|cover/i.test(fold(label)) && !GENERIC_FILE_LABEL.test(label || '')) return label;
    for (const ctx of [own, fold(sectionOf.get(el) || ''), fold(nearText(el))]) {
      if (/cover/i.test(ctx)) return 'Cover letter';
      if (/resume|\bcv\b|curriculum vitae|bio-?data/i.test(ctx)) return 'Resume';
    }
    return label;
  };

  // ---- collect fields
  const fields = [];
  let fi = 0;
  const seenRadioGroups = new Set();
  const seenCustomGroups = new Set();
  const rich = Boolean(options.richWidgets);
  const CONTROL_SELECTOR =
    'input,select,textarea,[role="combobox"]:not(input):not(select),[contenteditable="true"]' +
    (rich
      ? ',[aria-haspopup="listbox"]:not(input):not(select):not([role="combobox"]),[role="radio"]:not(input),[role="checkbox"]:not(input),button[aria-pressed],[role="listbox"]:not(select)'
      : '');
  const controls = Array.from(document.querySelectorAll(CONTROL_SELECTOR));

  for (const el of controls) {
    if (skipProxy.has(el)) continue;
    const tag = el.tagName.toLowerCase();

    // Radios and tick boxes drawn with divs (role="radio" / role="checkbox",
    // as on Google Forms), and Yes / No toggle buttons.
    const role = el.getAttribute('role');
    if (rich && tag !== 'input' && (role === 'radio' || role === 'checkbox' || el.hasAttribute('aria-pressed'))) {
      const toggle = role !== 'radio' && role !== 'checkbox';
      const itemSel = toggle ? ':scope > button[aria-pressed]' : `[role="${role}"]:not(input)`;
      // The group: role="radiogroup" / "group" / "list", else the nearest box
      // holding two or more of these inside one question.
      let group = null;
      if (toggle) group = el.parentElement;
      else {
        group = el.closest(role === 'radio' ? '[role="radiogroup"]' : '[role="group"],[role="list"]');
        // a list of questions is not one question's choices
        if (group && (group.querySelectorAll(itemSel).length > 40 || group.querySelectorAll(TITLE_SEL).length > 1)) group = null;
        if (!group) {
          let cur = el.parentElement;
          for (let i = 0; cur && i < 8 && cur !== document.body; i += 1, cur = cur.parentElement) {
            if (cur.querySelectorAll(TITLE_SEL).length > 1) break;
            if (cur.querySelectorAll(itemSel).length >= 2) {
              group = cur;
              break;
            }
          }
        }
        if (!group) group = el.parentElement;
      }
      if (!group || seenCustomGroups.has(group) || !(toggle ? isVisible(el) : choiceShown(el))) continue;
      seenCustomGroups.add(group);
      // real inputs inside: read as inputs (not the hidden copies some libraries add for form posts)
      if (!toggle && group.querySelector(`input[type="${role}"]:not([aria-hidden="true"])`)) continue;
      const items = Array.from(group.querySelectorAll(itemSel)).filter(toggle ? isVisible : choiceShown);
      // tick boxes outside a form or a question (cookie settings, filters) are not questions
      if (role === 'checkbox' && !el.closest('form') && !questionTitle(group)) continue;
      if (toggle && (items.length < 2 || items.length > 6 || group.closest('[role="toolbar"]') || items.some((b) => textOf(b).length < 2 || textOf(b).length > 40))) continue;
      if (!items.length) continue;
      const q = questionTitle(group);
      const box = (q && q.box) || group.closest('fieldset,[role="listitem"],.form-group,.field,.form-field,.form-row') || group.parentElement;
      let label = '';
      if (group.getAttribute('aria-labelledby')) label = textByIds(group.getAttribute('aria-labelledby'), group);
      if (!label && group.getAttribute('aria-label') && !GENERIC_LABEL.test(clean(group.getAttribute('aria-label')))) label = clean(group.getAttribute('aria-label'));
      if (!label && q) label = q.text;
      if (!label && box) {
        const lg = box.querySelector('legend,.label,.field-label,.control-label,.group-label');
        if (lg && !items.some((i) => lg.contains(i))) label = textOf(lg);
      }
      if (!label) label = questionBefore(box, items);
      // a single tick box is labelled by its own words ("I agree to …")
      const single = role === 'checkbox' && items.length === 1;
      const optLabel = (b) => clean(b.getAttribute('aria-label') || b.getAttribute('data-answer-value') || textOf(b) || b.getAttribute('data-value'));
      if (single) label = optLabel(items[0]) || label;
      if (!label) label = 'Choice';
      const onAttr = toggle ? 'aria-pressed' : 'aria-checked';
      const on = items.filter((b) => b.getAttribute(onAttr) === 'true');
      const required =
        group.getAttribute('aria-required') === 'true' || items.some((b) => b.getAttribute('aria-required') === 'true') || /\*/.test(label) || boxRequired(box, q && q.heading)
          ? true
          : usesStarMarkers
            ? false
            : null;
      fi += 1;
      const id = stamp(items[0], 'f');
      items.forEach((b) => b.setAttribute('data-jm-field', id));
      const base = {
        jmId: id,
        label,
        name: null,
        htmlId: null,
        placeholder: null,
        required,
        section: sectionOf.get(items[0]) || sectionOf.get(group) || 'General',
        hint: describedBy(group) || null,
        sectionNote: notesFor(sectionOf.get(items[0]) || 'General'),
        error: null,
        disabled: items.every((b) => b.disabled || b.getAttribute('aria-disabled') === 'true'),
        cssPath: cssPath(items[0]),
      };
      if (role === 'checkbox') {
        fields.push(
          single
            ? { ...base, controlType: 'checkbox', customCheck: true, options: [], value: on.length ? 'true' : 'false' }
            : {
                ...base,
                controlType: 'multiselect',
                customCheck: true,
                options: items.map((b) => ({ label: optLabel(b), value: b.getAttribute('data-answer-value') || b.getAttribute('data-value') || optLabel(b) })),
                value: on.map(optLabel).join(', ') || null,
              }
        );
      } else {
        fields.push({
          ...base,
          controlType: 'radio',
          customRadio: toggle ? 'pressed' : 'checked',
          options: items.map((b) => ({ label: optLabel(b), value: b.getAttribute('data-value') || optLabel(b) })),
          value: on.length ? optLabel(on[0]) : null,
        });
      }
      continue;
    }

    // A list box that shows one choice and opens a list (Google Forms dropdowns).
    if (rich && role === 'listbox' && tag !== 'select') {
      const referenced = el.id && document.querySelector(`[aria-controls~="${CSS.escape(el.id)}"],[aria-owns~="${CSS.escape(el.id)}"]`);
      if (referenced || !(el.hasAttribute('aria-expanded') || el.hasAttribute('aria-haspopup')) || !isVisible(el)) continue;
      const opts = Array.from(el.querySelectorAll('[role="option"]'))
        .map((o) => ({ label: clean(o.getAttribute('aria-label') || o.textContent), value: o.getAttribute('data-value') || clean(o.textContent) }))
        .filter((o) => o.label && !isPlaceholder(o.label) && o.value !== '');
      const chosen = el.querySelector('[role="option"][aria-selected="true"]');
      const shown = chosen ? clean(chosen.getAttribute('aria-label') || chosen.textContent) : '';
      const q = questionTitle(el);
      let label = el.getAttribute('aria-labelledby') ? textByIds(el.getAttribute('aria-labelledby'), el) : '';
      if (!label && el.getAttribute('aria-label') && !GENERIC_LABEL.test(clean(el.getAttribute('aria-label')))) label = clean(el.getAttribute('aria-label'));
      if (!label && q) label = q.text;
      if (!label) label = labelFor(el) || 'Choose';
      fi += 1;
      const id = stamp(el, 'f');
      fields.push({
        jmId: id,
        controlType: 'combobox',
        customListbox: true,
        label,
        name: null,
        htmlId: el.id || null,
        placeholder: null,
        required: el.getAttribute('aria-required') === 'true' || /\*/.test(label) || boxRequired(q && q.box, q && q.heading) ? true : usesStarMarkers ? false : null,
        options: opts,
        value: shown && !isPlaceholder(shown) ? shown : null,
        section: sectionOf.get(el) || 'General',
        hint: describedBy(el) || null,
        sectionNote: notesFor(sectionOf.get(el) || 'General'),
        error: null,
        disabled: el.getAttribute('aria-disabled') === 'true',
        optionsUnknown: opts.length === 0,
        cssPath: cssPath(el),
      });
      continue;
    }

    // A button that opens a list (Workday, Headless UI, MUI v4) is a dropdown.
    const listButton = rich && tag !== 'input' && tag !== 'select' && el.getAttribute('aria-haspopup') === 'listbox' && el.getAttribute('role') !== 'combobox';
    const type = listButton ? 'combobox' : (el.getAttribute('type') || (tag === 'input' ? 'text' : tag)).toLowerCase();
    if (['hidden', 'submit', 'button', 'image', 'reset', 'search'].includes(type)) continue;
    const isFile = type === 'file';
    const visible = isVisible(el) || proxyOf.has(el);
    // Custom-styled radios/checkboxes/file inputs are often visually hidden
    // with a visible label instead; keep them if their label is visible.
    const proxyVisible =
      !visible &&
      ['radio', 'checkbox', 'file'].includes(type) &&
      ((el.id && isVisible(document.querySelector(`label[for="${CSS.escape(el.id)}"]`))) ||
        // styled choices: the real input is hidden inside its visible label or row
        (rich && (type === 'radio' || type === 'checkbox') && !el.closest('[aria-hidden="true"]') && choiceShown(el)));
    if (!visible && !proxyVisible && !isFile) continue;
    // Upload widgets hide their file input inside a visible drop area.
    const hostVisible = isFile && rich && Boolean(el.parentElement) && isVisible(el.parentElement);
    if (isFile && !visible && !proxyVisible && !hostVisible && !el.closest('form')) continue;

    if (type === 'radio') {
      const groupName = el.name || `__radio_${fi}`;
      if (seenRadioGroups.has(groupName)) continue;
      seenRadioGroups.add(groupName);
      const radios = el.name ? Array.from(document.querySelectorAll(`input[type="radio"][name="${CSS.escape(el.name)}"]`)) : [el];
      const fieldset = el.closest('fieldset');
      const groupContainer = el.closest('[role="radiogroup"]') || fieldset || el.closest('.form-group,.field,.form-field,.form-row');
      let label = '';
      if (groupContainer) {
        const lg = groupContainer.querySelector('legend,.label,.field-label,.control-label,.group-label');
        if (groupContainer.getAttribute('aria-labelledby')) label = textOf(document.getElementById(groupContainer.getAttribute('aria-labelledby')));
        if (!label && groupContainer.getAttribute('aria-label')) label = clean(groupContainer.getAttribute('aria-label'));
        if (!label && lg) label = textOf(lg);
      }
      // Table layouts (SuccessFactors registration): label in the row's first cell
      if (!label) {
        const tr = el.closest('tr');
        if (tr && tr.cells && tr.cells.length > 1 && !tr.cells[0].contains(el)) label = textOf(tr.cells[0]);
      }
      if (!label && groupContainer) label = questionBefore(groupContainer, radios);
      // Div layouts: label element just before the group's container
      if (!label && groupContainer && groupContainer.previousElementSibling) {
        const t = textOf(groupContainer.previousElementSibling);
        if (t && t.length < 200) label = t;
      }
      // a question box (Google-style forms): its title
      const rq = rich ? questionTitle(groupContainer || el) : null;
      if (rq && (!label || GENERIC_LABEL.test(clean(label.replace(/\*/g, ''))))) label = rq.text;
      if (!label) label = el.name || 'Choice';
      const opts = radios.map((r) => ({ label: radioOptionLabel(r), value: r.value }));
      fi += 1;
      const id = stamp(el, 'f');
      radios.forEach((r) => r.setAttribute('data-jm-field', id));
      const checked = radios.find((r) => r.checked);
      fields.push({
        jmId: id,
        controlType: 'radio',
        label,
        name: el.name || null,
        htmlId: null,
        placeholder: null,
        required: radios.some((r) => r.required || r.getAttribute('aria-required') === 'true') || /\*/.test(label) || (rq && boxRequired(rq.box, rq.heading)) ? true : usesStarMarkers ? false : null,
        options: opts,
        value: checked ? radioOptionLabel(checked) : null,
        section: sectionOf.get(el) || 'General',
        hint: groupContainer ? describedBy(groupContainer) || null : null,
        sectionNote: notesFor(sectionOf.get(el) || 'General'),
        error: null,
        disabled: radios.every((r) => r.disabled),
        cssPath: cssPath(el),
      });
      continue;
    }

    let label = labelFor(el);
    let question = null;
    let otherFor = false;
    if (rich && !isFile) {
      question = questionTitle(el);
      const bare = clean(String(label || '').replace(/\*/g, ''));
      // The "Other:" box of a choice question belongs to that question.
      if (/^other\b.{0,12}$/i.test(bare) && question && question.box.querySelector('[role="radio"],[role="checkbox"],input[type="radio"],input[type="checkbox"]')) otherFor = true;
      else if (question && (!bare || GENERIC_LABEL.test(bare) || machineLike(bare) || bare === clean(el.getAttribute('placeholder') || ''))) {
        const sub = /^(time|hour|minutes?|am\/pm|hh)$/i.test(bare) ? ` (${bare})` : '';
        label = `${question.text}${sub}`;
      }
    }
    if (isFile && rich) label = fileLabel(el, label);
    let controlType = type;
    if (tag === 'select') controlType = el.multiple ? 'multiselect' : 'select';
    else if (tag === 'textarea') controlType = 'textarea';
    else if ((el.getAttribute('role') === 'combobox' || listButton) && tag !== 'input') controlType = 'combobox';
    else if (el.getAttribute('contenteditable') === 'true') controlType = 'contenteditable';
    else if (tag === 'input' && ['text', 'search'].includes(type) && !el.getAttribute('list') && dropdownLike(el)) controlType = 'combobox';
    // \bdate\b so "Candidate Full Name" is not mistaken for a date field
    else if (type === 'text' && /\bdate\b|dd\/mm|mm\/dd|yyyy/i.test(`${label} ${el.placeholder || ''}`)) controlType = 'date-text';

    let options = [];
    if (tag === 'select') {
      options = Array.from(el.options)
        // Placeholder entries ("No Selection", "- Select -") are not real options.
        .filter((o) => !(o.value === '' && (o.index === 0 || /^(no selection|none selected|select|choose|--|please|-)/i.test(clean(o.text)))))
        .filter((o) => clean(o.text) !== '' || o.value !== '')
        .map((o) => ({ label: clean(o.text), value: o.value }));
    } else if (el.getAttribute('list')) {
      const dl = document.getElementById(el.getAttribute('list'));
      if (dl) options = Array.from(dl.options).map((o) => ({ label: clean(o.label || o.value), value: o.value }));
    } else if (controlType === 'combobox') {
      options = optionsInPage(el);
    }

    let value = null;
    if (type === 'checkbox') value = el.checked ? 'true' : 'false';
    else if (type === 'file') value = el.files && el.files.length ? Array.from(el.files).map((f) => f.name).join(', ') : null;
    else if (tag === 'select') value = el.selectedIndex >= 0 && el.value !== '' ? clean(el.options[el.selectedIndex].text) : null;
    else if (controlType === 'contenteditable') value = textOf(el) || null;
    else if (controlType === 'combobox' && tag !== 'input') {
      const inner = el.querySelector('input');
      // the box's text without its own floating label ("Degree*")
      let boxText = textOf(el);
      for (const n of innerLabelNodes(el.getAttribute('aria-labelledby'), el)) boxText = boxText.replace(textOf(n), ' ');
      const shown = shownChoice(inner ? inner.value : el.getAttribute('aria-valuetext') || boxText);
      value = shown && !isPlaceholder(shown) && !/^\*?$/.test(shown) ? shown : null;
    } else value = el.value === '' ? null : el.value;

    // A dropdown labelled by its own text ("Country Select One Required",
    // "Gender Female"): keep only the question.
    if (controlType === 'combobox' && label) {
      let tidy = label;
      if (value && tidy.length > value.length && tidy.toLowerCase().includes(value.toLowerCase())) tidy = clean(tidy.replace(new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' '));
      tidy = clean(tidy.replace(/\b(select one|select an option|please select|choose one)\b/gi, ' '));
      if (/\brequired$/i.test(tidy) && !/\*/.test(tidy)) tidy = `${clean(tidy.replace(/\brequired$/i, ''))} *`;
      if (tidy) label = tidy;
    }

    fi += 1;
    const id = stamp(el, 'f');
    // Nearby help text (e.g. the password rules list, "Max 2MB")
    const container = el.closest('.form-group,.field,.form-field,.form-row');
    let hint = describedBy(el) || null;
    if (!hint && container) {
      const h = container.querySelector('.hint,.help,.help-text,.helptext,small,.note,.instructions');
      if (h && h !== el) hint = textOf(h).slice(0, 600) || null;
    }

    fields.push({
      jmId: id,
      controlType,
      label: label || el.name || el.id || 'Unlabelled field',
      name: el.name || null,
      htmlId: el.id || null,
      placeholder: el.getAttribute('placeholder') || null,
      autocomplete: el.getAttribute('autocomplete') || null,
      required: rich
        ? el.required || el.getAttribute('aria-required') === 'true' || /\*|\(required\)|\bmandatory\b/i.test(label) || labelRequired(el) || (question && boxRequired(question.box, question.heading))
          ? true
          : requiredFlag(el, rawLabelText(el))
        : requiredFlag(el, rawLabelText(el)),
      otherFor: otherFor || undefined,
      options,
      value,
      section: sectionOf.get(el) || 'General',
      hint,
      error: fieldErrorFor(el),
      // a read-only input that opens a list is a dropdown, not a locked field
      disabled: el.disabled || (el.readOnly && controlType !== 'combobox') || false,
      accept: el.getAttribute('accept') || null,
      multiple: !!el.multiple,
      minLength: el.minLength > 0 ? el.minLength : null,
      maxLength: el.maxLength > 0 ? el.maxLength : null,
      pattern: el.getAttribute('pattern') || null,
      hiddenControl: !isVisible(el),
      // a dropdown whose choices only appear once it is opened
      optionsUnknown: controlType === 'combobox' && options.length === 0,
      freeText: controlType === 'combobox' && tag === 'input' && !el.readOnly && Boolean(el.getAttribute('aria-autocomplete')),
      sectionNote: notesFor(sectionOf.get(el) || 'General'),
      cssPath: cssPath(el),
    });
  }

  if (rich) {
    const files = fields.filter((f) => f.controlType === 'file');
    const docAccept = (a) => !a || /pdf|doc|rtf|txt|\*/i.test(a);
    if (files.length === 1 && GENERIC_FILE_LABEL.test(files[0].label) && docAccept(files[0].accept)) files[0].label = 'Resume';
  }

  // ---- buttons and links that act like buttons
  const buttons = [];
  let bi = 0;
  document.querySelectorAll('button,input[type="submit"],input[type="button"],a,[role="button"]').forEach((el) => {
    if (!isVisible(el)) return;
    const text = clean(el.tagName === 'INPUT' ? el.value : textOf(el) || el.getAttribute('aria-label') || el.getAttribute('title') || '');
    if (!text || text.length > 80) return;
    const tag = el.tagName.toLowerCase();
    const isLink = tag === 'a' && el.getAttribute('role') !== 'button';
    const type = (el.getAttribute('type') || (tag === 'button' ? 'submit' : '')).toLowerCase();
    bi += 1;
    const id = stamp(el, 'b');
    buttons.push({
      jmId: id,
      text,
      tag,
      isLink,
      href: isLink ? el.getAttribute('href') : null,
      type,
      section: sectionOf.get(el) || 'General',
      disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true',
      inForm: !!el.closest('form'),
    });
  });

  // ---- page-level error messages
  const errors = [];
  document.querySelectorAll('[role="alert"],.alert-danger,.alert-error,.error-summary,.form-error,.error-message,.errors').forEach((e) => {
    if (isVisible(e) && textOf(e)) errors.push(textOf(e).slice(0, 300));
  });

  // ---- signals for challenge detection (no interaction, read-only)
  const challenge = {
    recaptchaWidget: !!document.querySelector('.g-recaptcha,[data-sitekey].g-recaptcha,iframe[src*="recaptcha/api2/anchor"],iframe[src*="recaptcha/enterprise/anchor"]'),
    recaptchaChallengeFrame: Array.from(document.querySelectorAll('iframe[src*="recaptcha/api2/bframe"],iframe[src*="recaptcha/enterprise/bframe"]')).some(isVisible),
    recaptchaBadgeOnly: !!document.querySelector('.grecaptcha-badge') && !document.querySelector('.g-recaptcha:not(.grecaptcha-badge)'),
    hcaptchaWidget: !!document.querySelector('.h-captcha,iframe[src*="hcaptcha.com"]'),
    turnstileWidget: !!document.querySelector('.cf-turnstile,iframe[src*="challenges.cloudflare.com"]'),
    cloudflareInterstitial: !!document.querySelector('#challenge-form,#cf-challenge-running,.cf-browser-verification,#challenge-stage'),
    genericCaptchaImage: Array.from(document.querySelectorAll('img')).some((img) => isVisible(img) && /captcha/i.test(`${img.alt} ${img.src} ${img.id} ${img.className}`)),
    otpInput: Array.from(document.querySelectorAll('input')).some(
      (i) => isVisible(i) && (i.autocomplete === 'one-time-code' || /\b(otp|one[- ]time|verification code|security code|passcode)\b/i.test(`${labelFor(i)} ${i.name} ${i.id} ${i.placeholder}`))
    ),
  };

  const bodyText = clean(document.body ? document.body.innerText : '').slice(0, MAX_TEXT);
  const passwordCount = fields.filter((f) => f.controlType === 'password').length;

  return {
    url: location.href,
    title: document.title,
    text: bodyText,
    headings,
    sectionNotes,
    fields,
    buttons,
    errors: [...new Set(errors)].slice(0, 20),
    challenge,
    passwordCount,
    usesStarMarkers,
    formCount: document.querySelectorAll('form').length,
  };
}

module.exports = { inspectPageInBrowser };
