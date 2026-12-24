(() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __commonJS = (cb, mod) => function __require() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };

  // ../backend/services/browser/pageInspector.js
  var require_pageInspector = __commonJS({
    "../backend/services/browser/pageInspector.js"(exports, module) {
      function inspectPageInBrowser(opts) {
        const options = opts || {};
        const MAX_TEXT = 2e4;
        const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
        const isVisible = (el) => {
          if (!el || !el.isConnected) return false;
          if (el.closest('[hidden],[aria-hidden="true"]')) return false;
          const style = window.getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        };
        const textOf = (el) => el ? clean(el.innerText || el.textContent || "") : "";
        const choiceShown = (el) => {
          if (isVisible(el)) return true;
          if (!el || !el.isConnected || el.closest("[hidden]")) return false;
          if (typeof el.checkVisibility === "function" && !el.checkVisibility({ visibilityProperty: true })) return false;
          const st = window.getComputedStyle(el);
          if (st.display === "none" || st.visibility === "hidden") return false;
          if (Array.from(el.children).some(isVisible)) return true;
          const host = el.closest("label") || el.parentElement;
          return Boolean(host && isVisible(host) && clean(host.innerText || host.textContent || "").length < 300);
        };
        const HEADING_SELECTOR = 'h1,h2,h3,h4,h5,h6,legend,[role="heading"],.section-title,.sectionTitle,.section-header,.sectionHeader,.panel-title,.form-section-title';
        const sectionOf = /* @__PURE__ */ new Map();
        const sectionNotes = {};
        const headings = [];
        let currentSection = "General";
        const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_ELEMENT);
        let node = walker.currentNode;
        const isSingleGroupLegend = (el) => {
          if (el.tagName !== "LEGEND" || !el.parentElement) return false;
          const names = new Set(
            Array.from(el.parentElement.querySelectorAll("input,select,textarea")).map(
              (c) => c.type === "radio" || c.type === "checkbox" ? `g:${c.name}` : `c:${c.name || c.id || Math.random()}`
            )
          );
          return names.size <= 1;
        };
        while (node) {
          if (node.matches && node.matches(HEADING_SELECTOR) && isVisible(node) && !isSingleGroupLegend(node)) {
            const t = textOf(node).replace(/^[^\p{L}\p{N}]+/u, "").trim();
            if (t && t.length <= 120) {
              currentSection = t;
              headings.push({ text: t, level: node.tagName });
            }
          } else if (node.matches && node.matches('input,select,textarea,[role="combobox"],[role="radiogroup"],[role="radio"],[contenteditable="true"],button,a,[role="button"]')) {
            sectionOf.set(node, currentSection);
          } else if (node.matches && node.matches("p,.instruction,.instructions,.help-text,.helptext,.note,.form-note,small") && isVisible(node)) {
            const t = textOf(node);
            if (t && t.length > 10 && t.length < 400) {
              (sectionNotes[currentSection] = sectionNotes[currentSection] || []).push(t);
            }
          }
          node = walker.nextNode();
        }
        const innerLabelNodes = (ids, self) => {
          if (!self) return [];
          const named = String(ids || "").split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)).filter((n) => n && n !== self);
          if (named.some((n) => !self.contains(n))) return [];
          return named.length >= 2 ? named.slice(0, -1) : named;
        };
        const textByIds = (ids, self) => {
          const keepInner = new Set(innerLabelNodes(ids, self));
          return clean(
            String(ids || "").split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)).filter((n) => n && n !== self && (!(self && self.contains(n)) || keepInner.has(n))).map((n) => textOf(n)).join(" ")
          );
        };
        const labelFor = (el) => {
          if (el.getAttribute("aria-labelledby")) {
            const t = textByIds(el.getAttribute("aria-labelledby"), el);
            if (t) return t;
          }
          if (el.id) {
            const lab = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
            if (lab && textOf(lab)) return textOf(lab);
          }
          const wrapping = el.closest("label");
          if (wrapping) {
            const clone = wrapping.cloneNode(true);
            clone.querySelectorAll("input,select,textarea,option").forEach((c) => c.remove());
            const t = clean(clone.textContent);
            if (t) return t;
          }
          if (el.getAttribute("aria-label")) return clean(el.getAttribute("aria-label"));
          const container = el.closest(".form-group,.field,.form-field,.form-row,.input-group,.control-group,div,td,li");
          const controlsInside = container ? container.querySelectorAll('input:not([type="hidden"]),select,textarea').length : 0;
          if (container && controlsInside <= 2) {
            const lab = container.querySelector("label,.label,.field-label,.control-label,span.title");
            if (lab && !lab.contains(el) && textOf(lab) && textOf(lab).length < 200) return textOf(lab);
            if (container.tagName === "TD" && container.previousElementSibling) {
              const t = textOf(container.previousElementSibling);
              if (t && t.length < 200) return t;
            }
          }
          if (el.getAttribute("placeholder")) return clean(el.getAttribute("placeholder"));
          if (el.getAttribute("title")) return clean(el.getAttribute("title"));
          if (el.name) return el.name;
          return "";
        };
        const describedBy = (el) => {
          const ids = el.getAttribute("aria-describedby");
          if (!ids) return "";
          return clean(
            ids.split(/\s+/).map((id) => textOf(document.getElementById(id))).join(" ")
          );
        };
        const fieldErrorFor = (el) => {
          const parts = [];
          if (el.getAttribute("aria-invalid") === "true") parts.push(describedBy(el) || "Marked invalid by the portal");
          const container = el.closest(".form-group,.field,.form-field,.form-row,div");
          if (container) {
            container.querySelectorAll('.error,.error-message,.invalid-feedback,.field-error,[role="alert"]').forEach((e) => {
              if (isVisible(e) && textOf(e)) parts.push(textOf(e));
            });
          }
          return clean([...new Set(parts)].join(" ")).slice(0, 300) || null;
        };
        const usesStarMarkers = Array.from(document.querySelectorAll("label,.label,.field-label")).some((l) => /\*/.test(l.textContent || ""));
        const requiredFlag = (el, rawLabel) => {
          if (el.required || el.getAttribute("aria-required") === "true") return true;
          if (/\*|\(required\)|\bmandatory\b/i.test(rawLabel)) return true;
          const container = el.closest(".form-group,.field,.form-field,.form-row");
          if (container && /\brequired\b/.test(container.className || "")) return true;
          if (usesStarMarkers) return false;
          return null;
        };
        const rawLabelText = (el) => {
          return labelFor(el);
        };
        const stamp = (el, prefix) => {
          const attr = prefix === "f" ? "data-jm-field" : "data-jm-button";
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
          return parts.join(" > ");
        };
        const PLACEHOLDER_OPTION = /^(no selection|none selected|select|select one|select an option|choose|choose one|please select|please choose|--+|-|loading\W*)$/i;
        const proxyOf = /* @__PURE__ */ new Map();
        const skipProxy = /* @__PURE__ */ new Set();
        document.querySelectorAll("select").forEach((sel) => {
          if (isVisible(sel)) return;
          if (sel.closest("[hidden]")) return;
          const real = Array.from(sel.options).filter((o) => clean(o.text) && !PLACEHOLDER_OPTION.test(clean(o.text)));
          if (!real.length) return;
          const host = [sel.nextElementSibling, sel.parentElement].find((x) => x && isVisible(x) && x.tagName !== "FORM" && x.tagName !== "BODY");
          if (!host) return;
          proxyOf.set(sel, host);
          skipProxy.add(host);
          host.querySelectorAll('input,[role="combobox"],[contenteditable="true"],[aria-haspopup]').forEach((x) => skipProxy.add(x));
        });
        const optionsInPage = (el) => {
          const ids = `${el.getAttribute("aria-controls") || ""} ${el.getAttribute("aria-owns") || ""}`.trim();
          for (const id of ids.split(/\s+/).filter(Boolean)) {
            const box = document.getElementById(id);
            if (!box) continue;
            const opts2 = Array.from(box.querySelectorAll('[role="option"]')).map((o) => clean(o.getAttribute("aria-label") || textOf(o) || o.textContent)).filter((t) => t && !PLACEHOLDER_OPTION.test(t));
            if (opts2.length) return [...new Set(opts2)].slice(0, 500).map((t) => ({ label: t, value: t }));
          }
          return [];
        };
        const dropdownLike = (el) => {
          const hp = (el.getAttribute("aria-haspopup") || "").toLowerCase();
          if (["listbox", "true", "menu", "tree", "grid"].includes(hp)) return true;
          if (el.getAttribute("role") === "combobox") return true;
          if (el.readOnly) {
            const box = el.parentElement;
            const icon = box && box.querySelector('[class*="arrow" i],[class*="caret" i],[class*="dropdown" i],[class*="IconBtn" i],[class*="picker" i]');
            if (icon && !/calendar|date/i.test(`${icon.className} ${el.placeholder || ""}`)) return true;
          }
          return false;
        };
        const notesFor = (section) => (sectionNotes[section] || []).join(" ").slice(0, 600) || null;
        const shownChoice = (s) => clean(String(s || "").replace(/[\u200B-\u200D\uFEFF\uE000-\uF8FF]/g, ""));
        const isPlaceholder = (t) => PLACEHOLDER_OPTION.test(clean(String(t || "").replace(/[.…:]+$/, "")));
        const radioOptionLabel = (r) => {
          if (r.getAttribute("aria-label")) return clean(r.getAttribute("aria-label"));
          if (r.getAttribute("aria-labelledby")) {
            const t = textByIds(r.getAttribute("aria-labelledby"), r);
            if (t) return t;
          }
          if (r.id) {
            const lab = document.querySelector(`label[for="${CSS.escape(r.id)}"]`);
            if (lab && textOf(lab)) return textOf(lab);
          }
          const wrap = r.closest("label");
          if (wrap) {
            const clone = wrap.cloneNode(true);
            clone.querySelectorAll("input,select,textarea,option").forEach((c) => c.remove());
            const t = clean(clone.textContent);
            if (t) return t;
          }
          let n = r.nextSibling;
          for (let hops = 0; n && hops < 3; hops += 1, n = n.nextSibling) {
            if (n.nodeType === 3 && clean(n.textContent)) return clean(n.textContent);
            if (n.nodeType === 1) {
              if (n.matches("input,select,textarea") || n.querySelector('input[type="radio"]')) break;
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
        const questionBefore = (box, items) => {
          if (!box) return "";
          const first = items[0];
          const candidates = Array.from(box.querySelectorAll("label,span,p,div,strong,b,h4,h5,h6"));
          let best = "";
          for (const n of candidates) {
            if (items.some((i) => n.contains(i) || i.contains(n))) continue;
            if (n.querySelector('input,select,textarea,[role="radio"],button')) continue;
            if (!(n.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
            if (n.htmlFor && items.some((i) => i.id === n.htmlFor)) continue;
            const t = textOf(n);
            if (t && t.length < 200) best = t;
          }
          return best;
        };
        const TITLE_SEL = '[role="heading"],legend,h1,h2,h3,h4,h5,h6';
        const GENERIC_LABEL = /^(date|time|your answer|answer|short answer|long answer|response|choose|select|other|hour|minutes?|month|day|year|dd|mm|yyyy|hh|am\/pm|text|value|unlabelled field|choice|option|enter (your )?answer|type (your )?answer( here)?)$/i;
        const machineLike = (t) => !/\s/.test(t) && /[\d._[\]-]/.test(t);
        const questionsIn = (box) => {
          const inputs = Array.from(box.querySelectorAll('input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]),select,textarea,[role="listbox"],[role="combobox"]:not(input)'));
          const groups = box.querySelector('[role="radio"],input[type="radio"]') ? 1 : 0;
          const ticks = box.querySelector('[role="checkbox"],input[type="checkbox"]') ? 1 : 0;
          return inputs.length + groups + ticks;
        };
        const QUESTION_BOX = '[role="listitem"],fieldset,[role="group"],[role="radiogroup"],[data-automation-id="questionItem"]';
        const questionTitle = (el) => {
          let cur = el.parentElement;
          for (let i = 0; cur && i < 10 && cur !== document.body && cur !== document.documentElement; i += 1, cur = cur.parentElement) {
            const titles = Array.from(cur.querySelectorAll(TITLE_SEL)).filter((h) => !h.contains(el) && h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING && textOf(h));
            if (titles.length) {
              const h = titles[0];
              const questionBox = cur.matches(QUESTION_BOX);
              if (titles.length > 1 || questionsIn(cur) > (questionBox ? 4 : 2)) return null;
              if (!questionBox && h.getAttribute("role") !== "heading" && h.tagName !== "LEGEND") return null;
              return { text: textOf(h).slice(0, 300), box: cur, heading: h };
            }
          }
          return null;
        };
        const REQUIRED_MARK = '[aria-label="Required question" i],[aria-label="required" i],abbr[title*="required" i],.required-asterisk,.asterisk,[class*="RequiredAsterisk"],[class*="required-mark" i]';
        const starAfter = (n) => {
          try {
            return /\*/.test(getComputedStyle(n, "::after").content || "") || /\*/.test(getComputedStyle(n, "::before").content || "");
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
          const lab = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : el.closest("label");
          return Boolean(lab && (/\b(required|mandatory)\b/i.test(lab.className || "") || starAfter(lab) || lab.querySelector(REQUIRED_MARK)));
        };
        const GENERIC_FILE_LABEL = /^(files?|uploads?|upload (a )?(file|document)|browse|attach(ment)?s?|choose (a )?file|select (a )?files?|drop.*|drag.*|input|documents?|unlabelled field)$/i;
        const nearText = (el) => {
          let cur = el.parentElement;
          for (let i = 0; cur && i < 4; i += 1, cur = cur.parentElement) {
            const t = textOf(cur);
            if (t && t.length >= 3 && t.length <= 300) return t;
          }
          return "";
        };
        const fileLabel = (el, label) => {
          const fold = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
          const own = fold([label, el.name, el.id, el.getAttribute("data-automation-id"), el.getAttribute("data-testid"), el.getAttribute("data-qa"), describedBy(el)].filter(Boolean).join(" "));
          if (/resume|\bcv\b|curriculum|cover/i.test(fold(label)) && !GENERIC_FILE_LABEL.test(label || "")) return label;
          for (const ctx of [own, fold(sectionOf.get(el) || ""), fold(nearText(el))]) {
            if (/cover/i.test(ctx)) return "Cover letter";
            if (/resume|\bcv\b|curriculum vitae|bio-?data/i.test(ctx)) return "Resume";
          }
          return label;
        };
        const fields = [];
        let fi = 0;
        const seenRadioGroups = /* @__PURE__ */ new Set();
        const seenCustomGroups = /* @__PURE__ */ new Set();
        const rich = Boolean(options.richWidgets);
        const CONTROL_SELECTOR = 'input,select,textarea,[role="combobox"]:not(input):not(select),[contenteditable="true"]' + (rich ? ',[aria-haspopup="listbox"]:not(input):not(select):not([role="combobox"]),[role="radio"]:not(input),[role="checkbox"]:not(input),button[aria-pressed],[role="listbox"]:not(select)' : "");
        const controls = Array.from(document.querySelectorAll(CONTROL_SELECTOR));
        for (const el of controls) {
          if (skipProxy.has(el)) continue;
          const tag = el.tagName.toLowerCase();
          const role = el.getAttribute("role");
          if (rich && tag !== "input" && (role === "radio" || role === "checkbox" || el.hasAttribute("aria-pressed"))) {
            const toggle = role !== "radio" && role !== "checkbox";
            const itemSel = toggle ? ":scope > button[aria-pressed]" : `[role="${role}"]:not(input)`;
            let group = null;
            if (toggle) group = el.parentElement;
            else {
              group = el.closest(role === "radio" ? '[role="radiogroup"]' : '[role="group"],[role="list"]');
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
            if (!toggle && group.querySelector(`input[type="${role}"]:not([aria-hidden="true"])`)) continue;
            const items = Array.from(group.querySelectorAll(itemSel)).filter(toggle ? isVisible : choiceShown);
            if (role === "checkbox" && !el.closest("form") && !questionTitle(group)) continue;
            if (toggle && (items.length < 2 || items.length > 6 || group.closest('[role="toolbar"]') || items.some((b) => textOf(b).length < 2 || textOf(b).length > 40))) continue;
            if (!items.length) continue;
            const q = questionTitle(group);
            const box = q && q.box || group.closest('fieldset,[role="listitem"],.form-group,.field,.form-field,.form-row') || group.parentElement;
            let label2 = "";
            if (group.getAttribute("aria-labelledby")) label2 = textByIds(group.getAttribute("aria-labelledby"), group);
            if (!label2 && group.getAttribute("aria-label") && !GENERIC_LABEL.test(clean(group.getAttribute("aria-label")))) label2 = clean(group.getAttribute("aria-label"));
            if (!label2 && q) label2 = q.text;
            if (!label2 && box) {
              const lg = box.querySelector("legend,.label,.field-label,.control-label,.group-label");
              if (lg && !items.some((i) => lg.contains(i))) label2 = textOf(lg);
            }
            if (!label2) label2 = questionBefore(box, items);
            const single = role === "checkbox" && items.length === 1;
            const optLabel = (b) => clean(b.getAttribute("aria-label") || b.getAttribute("data-answer-value") || textOf(b) || b.getAttribute("data-value"));
            if (single) label2 = optLabel(items[0]) || label2;
            if (!label2) label2 = "Choice";
            const onAttr = toggle ? "aria-pressed" : "aria-checked";
            const on = items.filter((b) => b.getAttribute(onAttr) === "true");
            const required = group.getAttribute("aria-required") === "true" || items.some((b) => b.getAttribute("aria-required") === "true") || /\*/.test(label2) || boxRequired(box, q && q.heading) ? true : usesStarMarkers ? false : null;
            fi += 1;
            const id2 = stamp(items[0], "f");
            items.forEach((b) => b.setAttribute("data-jm-field", id2));
            const base = {
              jmId: id2,
              label: label2,
              name: null,
              htmlId: null,
              placeholder: null,
              required,
              section: sectionOf.get(items[0]) || sectionOf.get(group) || "General",
              hint: describedBy(group) || null,
              sectionNote: notesFor(sectionOf.get(items[0]) || "General"),
              error: null,
              disabled: items.every((b) => b.disabled || b.getAttribute("aria-disabled") === "true"),
              cssPath: cssPath(items[0])
            };
            if (role === "checkbox") {
              fields.push(
                single ? { ...base, controlType: "checkbox", customCheck: true, options: [], value: on.length ? "true" : "false" } : {
                  ...base,
                  controlType: "multiselect",
                  customCheck: true,
                  options: items.map((b) => ({ label: optLabel(b), value: b.getAttribute("data-answer-value") || b.getAttribute("data-value") || optLabel(b) })),
                  value: on.map(optLabel).join(", ") || null
                }
              );
            } else {
              fields.push({
                ...base,
                controlType: "radio",
                customRadio: toggle ? "pressed" : "checked",
                options: items.map((b) => ({ label: optLabel(b), value: b.getAttribute("data-value") || optLabel(b) })),
                value: on.length ? optLabel(on[0]) : null
              });
            }
            continue;
          }
          if (rich && role === "listbox" && tag !== "select") {
            const referenced = el.id && document.querySelector(`[aria-controls~="${CSS.escape(el.id)}"],[aria-owns~="${CSS.escape(el.id)}"]`);
            if (referenced || !(el.hasAttribute("aria-expanded") || el.hasAttribute("aria-haspopup")) || !isVisible(el)) continue;
            const opts2 = Array.from(el.querySelectorAll('[role="option"]')).map((o) => ({ label: clean(o.getAttribute("aria-label") || o.textContent), value: o.getAttribute("data-value") || clean(o.textContent) })).filter((o) => o.label && !isPlaceholder(o.label) && o.value !== "");
            const chosen = el.querySelector('[role="option"][aria-selected="true"]');
            const shown = chosen ? clean(chosen.getAttribute("aria-label") || chosen.textContent) : "";
            const q = questionTitle(el);
            let label2 = el.getAttribute("aria-labelledby") ? textByIds(el.getAttribute("aria-labelledby"), el) : "";
            if (!label2 && el.getAttribute("aria-label") && !GENERIC_LABEL.test(clean(el.getAttribute("aria-label")))) label2 = clean(el.getAttribute("aria-label"));
            if (!label2 && q) label2 = q.text;
            if (!label2) label2 = labelFor(el) || "Choose";
            fi += 1;
            const id2 = stamp(el, "f");
            fields.push({
              jmId: id2,
              controlType: "combobox",
              customListbox: true,
              label: label2,
              name: null,
              htmlId: el.id || null,
              placeholder: null,
              required: el.getAttribute("aria-required") === "true" || /\*/.test(label2) || boxRequired(q && q.box, q && q.heading) ? true : usesStarMarkers ? false : null,
              options: opts2,
              value: shown && !isPlaceholder(shown) ? shown : null,
              section: sectionOf.get(el) || "General",
              hint: describedBy(el) || null,
              sectionNote: notesFor(sectionOf.get(el) || "General"),
              error: null,
              disabled: el.getAttribute("aria-disabled") === "true",
              optionsUnknown: opts2.length === 0,
              cssPath: cssPath(el)
            });
            continue;
          }
          const listButton = rich && tag !== "input" && tag !== "select" && el.getAttribute("aria-haspopup") === "listbox" && el.getAttribute("role") !== "combobox";
          const type = listButton ? "combobox" : (el.getAttribute("type") || (tag === "input" ? "text" : tag)).toLowerCase();
          if (["hidden", "submit", "button", "image", "reset", "search"].includes(type)) continue;
          const isFile = type === "file";
          const visible = isVisible(el) || proxyOf.has(el);
          const proxyVisible = !visible && ["radio", "checkbox", "file"].includes(type) && (el.id && isVisible(document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) || // styled choices: the real input is hidden inside its visible label or row
          rich && (type === "radio" || type === "checkbox") && !el.closest('[aria-hidden="true"]') && choiceShown(el));
          if (!visible && !proxyVisible && !isFile) continue;
          const hostVisible = isFile && rich && Boolean(el.parentElement) && isVisible(el.parentElement);
          if (isFile && !visible && !proxyVisible && !hostVisible && !el.closest("form")) continue;
          if (type === "radio") {
            const groupName = el.name || `__radio_${fi}`;
            if (seenRadioGroups.has(groupName)) continue;
            seenRadioGroups.add(groupName);
            const radios = el.name ? Array.from(document.querySelectorAll(`input[type="radio"][name="${CSS.escape(el.name)}"]`)) : [el];
            const fieldset = el.closest("fieldset");
            const groupContainer = el.closest('[role="radiogroup"]') || fieldset || el.closest(".form-group,.field,.form-field,.form-row");
            let label2 = "";
            if (groupContainer) {
              const lg = groupContainer.querySelector("legend,.label,.field-label,.control-label,.group-label");
              if (groupContainer.getAttribute("aria-labelledby")) label2 = textOf(document.getElementById(groupContainer.getAttribute("aria-labelledby")));
              if (!label2 && groupContainer.getAttribute("aria-label")) label2 = clean(groupContainer.getAttribute("aria-label"));
              if (!label2 && lg) label2 = textOf(lg);
            }
            if (!label2) {
              const tr = el.closest("tr");
              if (tr && tr.cells && tr.cells.length > 1 && !tr.cells[0].contains(el)) label2 = textOf(tr.cells[0]);
            }
            if (!label2 && groupContainer) label2 = questionBefore(groupContainer, radios);
            if (!label2 && groupContainer && groupContainer.previousElementSibling) {
              const t = textOf(groupContainer.previousElementSibling);
              if (t && t.length < 200) label2 = t;
            }
            const rq = rich ? questionTitle(groupContainer || el) : null;
            if (rq && (!label2 || GENERIC_LABEL.test(clean(label2.replace(/\*/g, ""))))) label2 = rq.text;
            if (!label2) label2 = el.name || "Choice";
            const opts2 = radios.map((r) => ({ label: radioOptionLabel(r), value: r.value }));
            fi += 1;
            const id2 = stamp(el, "f");
            radios.forEach((r) => r.setAttribute("data-jm-field", id2));
            const checked = radios.find((r) => r.checked);
            fields.push({
              jmId: id2,
              controlType: "radio",
              label: label2,
              name: el.name || null,
              htmlId: null,
              placeholder: null,
              required: radios.some((r) => r.required || r.getAttribute("aria-required") === "true") || /\*/.test(label2) || rq && boxRequired(rq.box, rq.heading) ? true : usesStarMarkers ? false : null,
              options: opts2,
              value: checked ? radioOptionLabel(checked) : null,
              section: sectionOf.get(el) || "General",
              hint: groupContainer ? describedBy(groupContainer) || null : null,
              sectionNote: notesFor(sectionOf.get(el) || "General"),
              error: null,
              disabled: radios.every((r) => r.disabled),
              cssPath: cssPath(el)
            });
            continue;
          }
          let label = labelFor(el);
          let question = null;
          let otherFor = false;
          if (rich && !isFile) {
            question = questionTitle(el);
            const bare = clean(String(label || "").replace(/\*/g, ""));
            if (/^other\b.{0,12}$/i.test(bare) && question && question.box.querySelector('[role="radio"],[role="checkbox"],input[type="radio"],input[type="checkbox"]')) otherFor = true;
            else if (question && (!bare || GENERIC_LABEL.test(bare) || machineLike(bare) || bare === clean(el.getAttribute("placeholder") || ""))) {
              const sub = /^(time|hour|minutes?|am\/pm|hh)$/i.test(bare) ? ` (${bare})` : "";
              label = `${question.text}${sub}`;
            }
          }
          if (isFile && rich) label = fileLabel(el, label);
          let controlType = type;
          if (tag === "select") controlType = el.multiple ? "multiselect" : "select";
          else if (tag === "textarea") controlType = "textarea";
          else if ((el.getAttribute("role") === "combobox" || listButton) && tag !== "input") controlType = "combobox";
          else if (el.getAttribute("contenteditable") === "true") controlType = "contenteditable";
          else if (tag === "input" && ["text", "search"].includes(type) && !el.getAttribute("list") && dropdownLike(el)) controlType = "combobox";
          else if (type === "text" && /\bdate\b|dd\/mm|mm\/dd|yyyy/i.test(`${label} ${el.placeholder || ""}`)) controlType = "date-text";
          let options2 = [];
          if (tag === "select") {
            options2 = Array.from(el.options).filter((o) => !(o.value === "" && (o.index === 0 || /^(no selection|none selected|select|choose|--|please|-)/i.test(clean(o.text))))).filter((o) => clean(o.text) !== "" || o.value !== "").map((o) => ({ label: clean(o.text), value: o.value }));
          } else if (el.getAttribute("list")) {
            const dl = document.getElementById(el.getAttribute("list"));
            if (dl) options2 = Array.from(dl.options).map((o) => ({ label: clean(o.label || o.value), value: o.value }));
          } else if (controlType === "combobox") {
            options2 = optionsInPage(el);
          }
          let value = null;
          if (type === "checkbox") value = el.checked ? "true" : "false";
          else if (type === "file") value = el.files && el.files.length ? Array.from(el.files).map((f) => f.name).join(", ") : null;
          else if (tag === "select") value = el.selectedIndex >= 0 && el.value !== "" ? clean(el.options[el.selectedIndex].text) : null;
          else if (controlType === "contenteditable") value = textOf(el) || null;
          else if (controlType === "combobox" && tag !== "input") {
            const inner = el.querySelector("input");
            let boxText = textOf(el);
            for (const n of innerLabelNodes(el.getAttribute("aria-labelledby"), el)) boxText = boxText.replace(textOf(n), " ");
            const shown = shownChoice(inner ? inner.value : el.getAttribute("aria-valuetext") || boxText);
            value = shown && !isPlaceholder(shown) && !/^\*?$/.test(shown) ? shown : null;
          } else value = el.value === "" ? null : el.value;
          if (controlType === "combobox" && label) {
            let tidy = label;
            if (value && tidy.length > value.length && tidy.toLowerCase().includes(value.toLowerCase())) tidy = clean(tidy.replace(new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " "));
            tidy = clean(tidy.replace(/\b(select one|select an option|please select|choose one)\b/gi, " "));
            if (/\brequired$/i.test(tidy) && !/\*/.test(tidy)) tidy = `${clean(tidy.replace(/\brequired$/i, ""))} *`;
            if (tidy) label = tidy;
          }
          fi += 1;
          const id = stamp(el, "f");
          const container = el.closest(".form-group,.field,.form-field,.form-row");
          let hint = describedBy(el) || null;
          if (!hint && container) {
            const h = container.querySelector(".hint,.help,.help-text,.helptext,small,.note,.instructions");
            if (h && h !== el) hint = textOf(h).slice(0, 600) || null;
          }
          fields.push({
            jmId: id,
            controlType,
            label: label || el.name || el.id || "Unlabelled field",
            name: el.name || null,
            htmlId: el.id || null,
            placeholder: el.getAttribute("placeholder") || null,
            autocomplete: el.getAttribute("autocomplete") || null,
            required: rich ? el.required || el.getAttribute("aria-required") === "true" || /\*|\(required\)|\bmandatory\b/i.test(label) || labelRequired(el) || question && boxRequired(question.box, question.heading) ? true : requiredFlag(el, rawLabelText(el)) : requiredFlag(el, rawLabelText(el)),
            otherFor: otherFor || void 0,
            options: options2,
            value,
            section: sectionOf.get(el) || "General",
            hint,
            error: fieldErrorFor(el),
            // a read-only input that opens a list is a dropdown, not a locked field
            disabled: el.disabled || el.readOnly && controlType !== "combobox" || false,
            accept: el.getAttribute("accept") || null,
            multiple: !!el.multiple,
            minLength: el.minLength > 0 ? el.minLength : null,
            maxLength: el.maxLength > 0 ? el.maxLength : null,
            pattern: el.getAttribute("pattern") || null,
            hiddenControl: !isVisible(el),
            // a dropdown whose choices only appear once it is opened
            optionsUnknown: controlType === "combobox" && options2.length === 0,
            freeText: controlType === "combobox" && tag === "input" && !el.readOnly && Boolean(el.getAttribute("aria-autocomplete")),
            sectionNote: notesFor(sectionOf.get(el) || "General"),
            cssPath: cssPath(el)
          });
        }
        if (rich) {
          const files = fields.filter((f) => f.controlType === "file");
          const docAccept = (a) => !a || /pdf|doc|rtf|txt|\*/i.test(a);
          if (files.length === 1 && GENERIC_FILE_LABEL.test(files[0].label) && docAccept(files[0].accept)) files[0].label = "Resume";
        }
        const buttons = [];
        let bi = 0;
        document.querySelectorAll('button,input[type="submit"],input[type="button"],a,[role="button"]').forEach((el) => {
          if (!isVisible(el)) return;
          const text = clean(el.tagName === "INPUT" ? el.value : textOf(el) || el.getAttribute("aria-label") || el.getAttribute("title") || "");
          if (!text || text.length > 80) return;
          const tag = el.tagName.toLowerCase();
          const isLink = tag === "a" && el.getAttribute("role") !== "button";
          const type = (el.getAttribute("type") || (tag === "button" ? "submit" : "")).toLowerCase();
          bi += 1;
          const id = stamp(el, "b");
          buttons.push({
            jmId: id,
            text,
            tag,
            isLink,
            href: isLink ? el.getAttribute("href") : null,
            type,
            section: sectionOf.get(el) || "General",
            disabled: !!el.disabled || el.getAttribute("aria-disabled") === "true",
            inForm: !!el.closest("form")
          });
        });
        const errors = [];
        document.querySelectorAll('[role="alert"],.alert-danger,.alert-error,.error-summary,.form-error,.error-message,.errors').forEach((e) => {
          if (isVisible(e) && textOf(e)) errors.push(textOf(e).slice(0, 300));
        });
        const challenge = {
          recaptchaWidget: !!document.querySelector('.g-recaptcha,[data-sitekey].g-recaptcha,iframe[src*="recaptcha/api2/anchor"],iframe[src*="recaptcha/enterprise/anchor"]'),
          recaptchaChallengeFrame: Array.from(document.querySelectorAll('iframe[src*="recaptcha/api2/bframe"],iframe[src*="recaptcha/enterprise/bframe"]')).some(isVisible),
          recaptchaBadgeOnly: !!document.querySelector(".grecaptcha-badge") && !document.querySelector(".g-recaptcha:not(.grecaptcha-badge)"),
          hcaptchaWidget: !!document.querySelector('.h-captcha,iframe[src*="hcaptcha.com"]'),
          turnstileWidget: !!document.querySelector('.cf-turnstile,iframe[src*="challenges.cloudflare.com"]'),
          cloudflareInterstitial: !!document.querySelector("#challenge-form,#cf-challenge-running,.cf-browser-verification,#challenge-stage"),
          genericCaptchaImage: Array.from(document.querySelectorAll("img")).some((img) => isVisible(img) && /captcha/i.test(`${img.alt} ${img.src} ${img.id} ${img.className}`)),
          otpInput: Array.from(document.querySelectorAll("input")).some(
            (i) => isVisible(i) && (i.autocomplete === "one-time-code" || /\b(otp|one[- ]time|verification code|security code|passcode)\b/i.test(`${labelFor(i)} ${i.name} ${i.id} ${i.placeholder}`))
          )
        };
        const bodyText = clean(document.body ? document.body.innerText : "").slice(0, MAX_TEXT);
        const passwordCount = fields.filter((f) => f.controlType === "password").length;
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
          formCount: document.querySelectorAll("form").length
        };
      }
      module.exports = { inspectPageInBrowser };
    }
  });

  // ../backend/utils/normalize.js
  var require_normalize = __commonJS({
    "../backend/utils/normalize.js"(exports, module) {
      var ABBREVIATIONS = [
        [/\be-?mail\b/g, "email"],
        [/\bmob(ile)?\b/g, "mobile"],
        [/\bph\b/g, "phone"],
        [/\b(phone|mobile|certificate|contact|roll|registration|passport|id|udid|telephone|tel|aadhaar|account)\s+no\b\.?/g, "$1 number"],
        [/\bno\.(?=\s|$)/g, "number"],
        [/\bnum\b/g, "number"],
        [/\b(dob|d\.o\.b)\b/g, "date of birth"],
        [/\byrs?\b/g, "years"],
        [/\bhrs?\b/g, "hours"],
        [/\bmths?\b/g, "months"],
        [/\bzip\b/g, "postal code"],
        [/\bpin ?code\b/g, "postal code"],
        [/\bpincode\b/g, "postal code"],
        [/\bpost ?code\b/g, "postal code"],
        [/\bcountry ?(\/|or) ?region\b/g, "country"],
        [/\bstate ?(\/|or) ?province\b/g, "state"],
        [/\borg(anisation|anization)?\b/g, "company"],
        [/\bfto\b/g, "flight training organisation"],
        [/\bmtow\b/g, "maximum take off weight"],
        [/\bctc\b/g, "ctc"],
        [/\binr\b/g, ""]
      ];
      function collapse(s) {
        return s.replace(/\s+/g, " ").trim();
      }
      var fold = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      function normalizeLabel(text) {
        if (!text) return "";
        let s = fold(text).toLowerCase();
        s = s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
        s = s.replace(/\(\s*(required|mandatory|optional|in inr|inr|in months|in years|kgs?|hrs?)\s*\)/g, " $1 ");
        s = s.replace(/\*/g, " ");
        s = s.replace(/\b(required|mandatory)\b/g, " ");
        for (const [re, rep] of ABBREVIATIONS) s = s.replace(re, rep);
        s = s.replace(/[^a-z0-9+?/ ]+/g, " ");
        s = s.replace(/\//g, " / ");
        s = s.replace(/[:?]+\s*$/g, "");
        return collapse(s);
      }
      function normalizeOption(text) {
        if (text === null || text === void 0) return "";
        return collapse(
          fold(text).toLowerCase().replace(/[‘’]/g, "'").replace(/[()[\],.:;_-]+/g, " ")
        );
      }
      function digitsOnly(s) {
        return String(s || "").replace(/\D+/g, "");
      }
      function isBlank(v) {
        if (v === null || v === void 0) return true;
        if (typeof v === "string") return v.trim() === "";
        if (Array.isArray(v)) return v.length === 0;
        return false;
      }
      module.exports = { normalizeLabel, normalizeOption, digitsOnly, isBlank, collapse };
    }
  });

  // ../backend/services/browser/formDetector.js
  var require_formDetector = __commonJS({
    "../backend/services/browser/formDetector.js"(exports, module) {
      var { inspectPageInBrowser } = require_pageInspector();
      var { normalizeLabel } = require_normalize();
      var CHALLENGE_FRAME_RE2 = /(recaptcha|hcaptcha\.com|challenges\.cloudflare\.com|arkoselabs|funcaptcha)/i;
      function cleanLabel(label) {
        return String(label || "").replace(/\s*\*+\s*/g, " ").replace(/\(\s*(required|mandatory)\s*\)/gi, "").replace(/\s+/g, " ").replace(/[:\s]+$/, "").trim().slice(0, 300);
      }
      function sectionBase(section) {
        return String(section || "General").replace(/(\s+#?\s*\d+|\s*\(\s*\d+\s*\)|\s*#\s*\d+)\s*$/, "").trim() || "General";
      }
      function slug(s) {
        return normalizeLabel(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "x";
      }
      function buildLocators(f) {
        const locators = [{ kind: "jm", value: f.jmId }];
        if (f.htmlId && !/\d{4,}|^ember|^ext-gen|^react-select-\d/.test(f.htmlId)) locators.push({ kind: "id", value: f.htmlId });
        if (f.name) locators.push({ kind: "name", value: f.name, controlType: f.controlType });
        if (f.label && f.label !== f.name) locators.push({ kind: "label", value: cleanLabel(f.label) });
        if (f.placeholder) locators.push({ kind: "placeholder", value: f.placeholder });
        if (f.cssPath) locators.push({ kind: "css", value: f.cssPath });
        return locators;
      }
      function finalizeFields(fields) {
        const seen = /* @__PURE__ */ new Map();
        for (const f of fields) {
          f.label = cleanLabel(f.label);
          f.sectionBase = sectionBase(f.section);
          const k = `${f.sectionBase}::${normalizeLabel(f.label)}::${f.controlType === "radio" ? "radio" : "x"}`;
          const n = seen.get(k) || 0;
          seen.set(k, n + 1);
          f.instance = n;
          f.fieldId = `${slug(f.sectionBase)}|${slug(f.label)}|${n}`;
          f.locators = buildLocators(f);
        }
        return fields;
      }
      async function inspectFrame(frame) {
        try {
          return await frame.evaluate(inspectPageInBrowser, { stamp: true });
        } catch {
          return null;
        }
      }
      async function detect(page) {
        const frames = page.frames().filter((f) => !CHALLENGE_FRAME_RE2.test(f.url()) && f.url() !== "about:blank");
        const main = page.mainFrame();
        const results = [];
        for (const frame of [main, ...frames.filter((f) => f !== main)]) {
          const r = await inspectFrame(frame);
          if (r) results.push({ frame, frameUrl: frame === main ? null : frame.url(), r });
        }
        const mainResult = results[0]?.r || { url: page.url(), title: "", text: "", headings: [], sectionNotes: {}, fields: [], buttons: [], errors: [], challenge: {}, passwordCount: 0 };
        const fields = [];
        const buttons = [];
        const sectionNotes = { ...mainResult.sectionNotes };
        const errors = [...mainResult.errors];
        let text = mainResult.text;
        for (const { frameUrl, r } of results) {
          for (const f of r.fields) fields.push({ ...f, frameUrl });
          for (const b of r.buttons) buttons.push({ ...b, frameUrl });
          if (frameUrl) {
            Object.assign(sectionNotes, r.sectionNotes);
            errors.push(...r.errors);
            text += `
${r.text}`;
          }
        }
        finalizeFields(fields);
        return {
          url: page.url(),
          title: mainResult.title,
          text: text.slice(0, 4e4),
          headings: mainResult.headings,
          sectionNotes,
          fields,
          buttons,
          errors: [...new Set(errors)],
          challenge: mainResult.challenge,
          passwordCount: fields.filter((f) => f.controlType === "password").length,
          frameUrls: page.frames().map((f) => f.url())
        };
      }
      module.exports = { detect, finalizeFields, cleanLabel, sectionBase };
    }
  });

  // ../backend/services/browser/fieldDictionary.js
  var require_fieldDictionary = __commonJS({
    "../backend/services/browser/fieldDictionary.js"(exports, module) {
      var TEXT = ["text", "textarea", "email", "tel", "number", "url", "combobox", "date-text", "date", "month"];
      var CHOICE = ["select", "radio", "combobox", "checkbox", "multiselect", "checkbox-group"];
      var ANY_INPUT = [.../* @__PURE__ */ new Set([...TEXT, ...CHOICE])];
      var DATE = ["date", "date-text", "text", "month"];
      var NUM = ["number", "text", "tel"];
      var S_RELATIVES = /relative|family member|related to|conflict of interest/;
      var S_WORK = /work experience|employment|professional experience|work history|previous employ|career history/;
      var S_LANG = /language/;
      var S_AIRCRAFT = /aircraft|flying experience|flight experience/;
      var S_CADET = /cadet|evaluation history/;
      var S_DISABILITY = /disabilit|pwd|persons with/;
      var S_REFERENCE = /reference|referee|emergency contact|nominee|guardian|parent|spouse/;
      var S_DECLARATION = /agreement|declaration|statement|consent|signature/;
      var DICTIONARY = [
        // ---------------------------------------------------------------- registration
        { key: "emailConfirm", patterns: [/^(re ?type|re ?enter|confirm|repeat|verify) (your )?email( address)?$/, /email.*\b(again|confirm(ation)?)\b/, /^(re ?type|re ?enter|confirm|repeat) email/], types: ["email", "text"] },
        { key: "passwordConfirm", patterns: [/^(re ?type|re ?enter|confirm|repeat|verify) (your )?password$/, /password.*\b(again|confirm(ation)?)\b/, /^(re ?type|re ?enter|confirm|repeat) (new )?password/], types: ["password"] },
        { key: "password", patterns: [/^(choose|create|new|enter|your)? ?(a )?password$/, /\bpassword\b/], exclude: [/confirm|re ?type|re ?enter|repeat|again|old|current/], types: ["password"] },
        { key: "profileVisibility", patterns: [/make my profile visible/, /profile visib/, /^visibility$/, /who can see (my )?profile/], types: CHOICE, phase: "REGISTRATION" },
        { key: "jobAlertsOptIn", patterns: [/(receive|send|get).*(new )?(job|posting|vacanc).*(notification|alert|email)/, /^job alerts?$/, /notif(y|ications?) .*(new )?job/], types: ["checkbox", "radio", "select"] },
        { key: "careerUpdatesOptIn", patterns: [/hear more about/, /(marketing|promotional|newsletter)/, /keep me (informed|updated)/, /career opportunit.*(email|updates|news)/], types: ["checkbox", "radio", "select"], exclude: [/terms|privacy/] },
        { key: "termsAcceptance", patterns: [/terms (of use|and conditions|& conditions)/, /data privacy|privacy (statement|policy|notice)/, /^i (have read|agree|accept|consent)/, /\b(i agree|i accept)\b/], types: ["checkbox"], exclude: [/typed signature/] },
        // ---------------------------------------------------------------- identity
        { key: "salutation", patterns: [/^(salutation|prefix|honorific)$/, /^title$/], types: CHOICE.concat(["text"]), notSections: S_WORK },
        { key: "firstName", patterns: [/^(first|given|fore) ?name$/, /^first name\b/, /^candidate first name$/], notSections: new RegExp(`${S_RELATIVES.source}|${S_REFERENCE.source}`), types: TEXT },
        { key: "middleName", patterns: [/^middle name/], notSections: new RegExp(`${S_RELATIVES.source}|${S_REFERENCE.source}`), types: TEXT },
        { key: "lastName", patterns: [/^(last|family|sur) ?name$/, /^last name\b/, /^surname$/], notSections: new RegExp(`${S_RELATIVES.source}|${S_REFERENCE.source}`), types: TEXT },
        { key: "aadhaarName", patterns: [/(name )?(as per|as in|as on) aadhaar/, /aadhaar name/], types: TEXT, sensitive: true, confirm: true },
        { key: "fullLegalName", patterns: [/^(full|legal|complete) (legal )?name$/, /^(candidate )?full name$/, /^name$/], exclude: [/aadhaar|company|relative|father|mother|spouse/], notSections: new RegExp(`${S_RELATIVES.source}|${S_REFERENCE.source}|${S_WORK.source}`), types: TEXT },
        { key: "email", patterns: [/^(your |primary |personal )?email( address| id)?$/, /^email\b/, /\bemail address\b/], exclude: [/confirm|re ?type|re ?enter|repeat|alternate|secondary|again/], notSections: S_REFERENCE, types: ["email", "text"] },
        { key: "phoneCountryCode", patterns: [/^(country|isd|dial|dialing|dialling|calling|phone|mobile|telephone)( \/ region)? code$/, /^country code\b/, /\b(isd|dialling|dialing|calling) code\b/], exclude: [/postal|zip|alternate|secondary/], types: CHOICE.concat(["text", "tel"]) },
        { key: "phone", patterns: [/^(primary )?(phone|mobile|contact|cell|telephone)( number)?$/, /^(primary )?(phone|mobile) number\b/, /^contact number$/], exclude: [/alternate|alternative|secondary|other|code|fax|emergency/], notSections: new RegExp(`${S_RELATIVES.source}|${S_REFERENCE.source}`), types: ["tel", "text", "number"] },
        { key: "alternatePhone", patterns: [/(alternate|alternative|secondary|other) (phone|mobile|contact)/], exclude: [/code/], types: ["tel", "text", "number"] },
        { key: "country", patterns: [/^country( of residence)?$/, /country of residence/, /^(current |residence |residential )country$/, /^country \/ region of residence$/], exclude: [/code|nationality|citizenship|birth/], notSections: new RegExp(`${S_WORK.source}|${S_RELATIVES.source}`), types: CHOICE.concat(["text"]) },
        { key: "state", patterns: [/^(state|province|region)$/, /^state( \/)? province$/, /^(current )?state\b/], notSections: new RegExp(`${S_WORK.source}|${S_RELATIVES.source}`), types: CHOICE.concat(["text"]) },
        { key: "city", patterns: [/^(city|town|current city|city \/ town)$/], notSections: new RegExp(`${S_WORK.source}|${S_RELATIVES.source}`), types: CHOICE.concat(["text"]) },
        { key: "postalCode", patterns: [/postal code/, /^pin$/], types: TEXT },
        { key: "dateOfBirth", patterns: [/date of birth/, /^birth ?date$/, /^birthday$/], types: DATE, sensitive: true, confirm: true },
        { key: "gender", patterns: [/^(gender|sex)$/, /^gender identity$/], types: CHOICE.concat(["text"]), sensitive: true, confirm: true },
        { key: "nationality", patterns: [/^nationality$/, /^citizenship$/], types: CHOICE.concat(["text"]) },
        { key: "maritalStatus", patterns: [/marital status/], types: CHOICE.concat(["text"]), sensitive: true, confirm: true },
        { key: "careerBreakRestart", patterns: [/restarting after (a )?career break/, /\bcareer break\b/, /returning (to work )?after a break/, /restart your (journey|career) after/], types: CHOICE, sensitive: true, confirm: true },
        { key: "disabilityStatus", patterns: [/^disability( status)?$/], types: CHOICE, sensitive: true, confirm: true },
        { key: "linkedinUrl", patterns: [/linkedin/], types: ["url", "text"] },
        { key: "portfolioUrl", patterns: [/^(portfolio|personal website|website|github)( url| link)?$/], types: ["url", "text"] },
        // ---------------------------------------------------------------- current role
        { key: "currentCompany", patterns: [/^current (company|employer|organisation|organization)( name)?$/, /^present (company|employer)/, /^current company\b/], types: TEXT.concat(["select"]) },
        { key: "currentDesignation", patterns: [/^current (designation|title|job title|role|position)$/, /^present designation/, /^current designation\b/], types: TEXT.concat(["select"]) },
        { key: "currentDepartment", patterns: [/^current (department|function)/], types: TEXT.concat(["select"]) },
        { key: "currentIndustry", patterns: [/^current industry/], types: TEXT.concat(["select"]) },
        // ---------------------------------------------------------------- disability section (sensitive)
        { key: "hasDisability", patterns: [/are you a person with (a )?disabilit/, /person with disabilit/, /do you have (a |any )?disabilit/], types: CHOICE, sensitive: true, confirm: true },
        { key: "disabilityType", patterns: [/type of disabilit/, /disability type/, /nature of disabilit/], types: CHOICE.concat(["text"]), sensitive: true, confirm: true },
        { key: "disabilityPercentage", patterns: [/percentage of disabilit/, /disability percentage/], types: NUM.concat(["select"]), sensitive: true, confirm: true },
        { key: "disabilityIssuingAuthority", patterns: [/issuing authority/], sections: S_DISABILITY, types: TEXT.concat(["select"]), sensitive: true, confirm: true },
        { key: "disabilityCertificateDate", patterns: [/certificate date/, /date of (issue|certificate)/], sections: S_DISABILITY, types: DATE, sensitive: true, confirm: true },
        { key: "disabilityCertificateNumber", patterns: [/certificate number/, /\budid\b/], sections: S_DISABILITY, types: TEXT, sensitive: true, confirm: true },
        // ---------------------------------------------------------------- declarations (never automatic)
        { key: "typedSignature", patterns: [/typed signature/, /^(e ?|electronic )?signature$/, /i (hereby )?(declare|certify|confirm) that/], types: ["checkbox", "text"], declaration: true },
        // ---------------------------------------------------------------- notice period
        { key: "servingNotice", patterns: [/(are you )?serving (your )?notice( period)?/], exclude: [/since|start|from/], types: CHOICE },
        { key: "noticeStartDate", patterns: [/serving notice since/, /notice (period )?(start|since)/], types: DATE },
        { key: "noticePeriod", patterns: [/^notice period( duration| in days| days)?$/, /^(what is your )?notice period/], exclude: [/serving|since|start/], types: CHOICE.concat(["text", "number"]) },
        { key: "lastWorkingDay", patterns: [/last working (day|date)/, /^lwd$/], exclude: [/^if no\b/], types: DATE },
        { key: "earliestJoiningDate", patterns: [/earliest (joining|start) date/, /^(expected )?(date of joining|joining date)$/, /available to (join|start)/], types: DATE },
        // ---------------------------------------------------------------- experience
        { key: "experienceMonths", patterns: [/^(total )?experience in months$/, /^(total )?experience months$/, /^total experience in months/], exclude: [/relevant/], types: NUM.concat(["select"]) },
        { key: "relevantExperienceMonths", patterns: [/relevant experience in months/], types: NUM.concat(["select"]) },
        { key: "totalExperienceYears", patterns: [/^(total )?(work )?experience( in years)?$/, /^years of experience$/, /^total years of experience$/], exclude: [/relevant|months/], types: NUM.concat(["select"]) },
        { key: "relevantExperienceYears", patterns: [/relevant experience( in years)?$/], exclude: [/months/], types: NUM.concat(["select"]) },
        // ---------------------------------------------------------------- compensation (each kept separate)
        { key: "fixedAnnualPay", patterns: [/fixed (annual )?(pay|salary|ctc|compensation)/, /annual fixed (pay|salary|ctc|compensation)/], types: NUM },
        { key: "variablePay", patterns: [/variable (annual )?(pay|salary|component|compensation)/, /annual variable/], types: NUM },
        { key: "currentCtc", patterns: [/^current (annual )?(ctc|salary|compensation)$/, /^current ctc\b/, /^present ctc/], exclude: [/expected|fixed|variable/], types: NUM },
        { key: "expectedCtc", patterns: [/expected (annual )?(ctc|salary|compensation)/], types: NUM },
        { key: "otherBenefits", patterns: [/(any )?other benefits?/], types: TEXT },
        // ---------------------------------------------------------------- relatives (user decision)
        // On the IndiGo form this question is a free-text box, not Yes/No.
        { key: "relativeHas", patterns: [/do you have (any )?relatives?/, /relatives? working (at|in|with)/, /any relative/], types: CHOICE.concat(["text"]), group: "relatives" },
        { key: "relativeCompany", patterns: [/^company( name)?( if yes)?$/], sections: S_RELATIVES, types: CHOICE.concat(["text"]), group: "relatives" },
        { key: "relativeName", patterns: [/name of (the )?relative/, /^relative('?s)? name$/, /^name$/], sections: S_RELATIVES, types: TEXT, group: "relatives" },
        { key: "relativeOtherRelationship", patterns: [/other relationship/], sections: S_RELATIVES, types: TEXT, group: "relatives" },
        { key: "relativeRelationship", patterns: [/^relationship$/, /^relation$/], exclude: [/other/], sections: S_RELATIVES, types: CHOICE.concat(["text"]), group: "relatives" },
        { key: "relativeDesignation", patterns: [/^designation$/], sections: S_RELATIVES, types: TEXT, group: "relatives" },
        // ---------------------------------------------------------------- documents
        { key: "resume", patterns: [/resume|\bcv\b|curriculum vitae/], types: ["file"] },
        { key: "coverLetter", patterns: [/cover (letter|note)/], types: ["file"] },
        { key: "additionalDocuments", patterns: [/additional (documents?|attachments?)|other documents?|supporting documents?|^attachments?$/], types: ["file"] },
        { key: "coverLetterText", patterns: [/cover (letter|note)/], types: ["textarea"] },
        // ---------------------------------------------------------------- work experience (repeatable)
        { key: "workCurrentlyWorking", patterns: [/currently work(ing)?( here)?/, /^current (job|employer)$/, /^present$/, /i currently work here/], sections: S_WORK, types: ["checkbox", "radio", "select"], group: "work" },
        { key: "workFromDate", patterns: [/^(from|start)( date)?$/, /^date (from|of joining)$/], sections: S_WORK, types: DATE, group: "work" },
        { key: "workEndDate", patterns: [/^(to|end)( date)?$/, /^date (to|of leaving)$/], sections: S_WORK, types: DATE, group: "work" },
        { key: "workCompany", patterns: [/^(company|employer|organisation|organization)( name)?$/], sections: S_WORK, types: TEXT.concat(["select"]), group: "work" },
        { key: "workIndustry", patterns: [/^industry$/], sections: S_WORK, types: TEXT.concat(["select"]), group: "work" },
        { key: "workDesignation", patterns: [/^(designation|job title|title|role|position)$/], sections: S_WORK, types: TEXT.concat(["select"]), group: "work" },
        { key: "workFunction", patterns: [/^(function|department|function \/ department)$/, /^function department$/], sections: S_WORK, types: TEXT.concat(["select"]), group: "work" },
        { key: "workCountry", patterns: [/^country$/], sections: S_WORK, types: CHOICE.concat(["text"]), group: "work" },
        { key: "workState", patterns: [/^(state|province|state province)$/], sections: S_WORK, types: CHOICE.concat(["text"]), group: "work" },
        { key: "workCity", patterns: [/^city$/], sections: S_WORK, types: CHOICE.concat(["text"]), group: "work" },
        { key: "workSkills", patterns: [/^skills?( used)?$/], sections: S_WORK, types: TEXT.concat(["multiselect"]), group: "work" },
        // ---------------------------------------------------------------- languages (repeatable)
        { key: "language", patterns: [/^language( name)?$/], sections: S_LANG, types: CHOICE.concat(["text"]), group: "language" },
        { key: "languageVariant", patterns: [/variant|dialect/], sections: S_LANG, types: CHOICE.concat(["text"]), group: "language" },
        { key: "languageSpeaking", patterns: [/speak/], sections: S_LANG, types: CHOICE.concat(["text"]), group: "language" },
        { key: "languageReading", patterns: [/read/], sections: S_LANG, types: CHOICE.concat(["text"]), group: "language" },
        { key: "languageWriting", patterns: [/writ/], sections: S_LANG, types: CHOICE.concat(["text"]), group: "language" },
        // ---------------------------------------------------------------- mobility / extra
        { key: "willingToRelocate", patterns: [/(willing|open|ready) to relocate/, /^relocat/], types: CHOICE },
        { key: "professionalAchievements", patterns: [/professional achievements?/], types: TEXT },
        { key: "extracurricularAcademicProfessional", patterns: [/extra ?curricular.*(academic|professional)/, /academic (and|&) professional (experience|activities)/], types: TEXT },
        { key: "hobbiesInterests", patterns: [/hobbies/, /^interests?$/, /extra ?curricular activities \/ hobbies/], types: TEXT },
        // ---------------------------------------------------------------- aviation: cadet evaluation history
        { key: "cadetAssessmentStage", patterns: [/assessment stage/], sections: S_CADET, types: CHOICE.concat(["text"]), group: "cadet" },
        { key: "cadetFtoName", patterns: [/flight training organisation( name)?/, /fto name/], sections: S_CADET, types: CHOICE.concat(["text"]), group: "cadet" },
        { key: "cadetLastAttemptDate", patterns: [/last attempt date/], sections: S_CADET, types: DATE, group: "cadet" },
        { key: "cadetAttempts", patterns: [/number of attempts/], sections: S_CADET, types: NUM.concat(["select"]), group: "cadet" },
        { key: "cadetAttemptResult", patterns: [/attempt result/, /^result$/], sections: S_CADET, types: CHOICE.concat(["text"]), group: "cadet" },
        // ---------------------------------------------------------------- aviation: aircraft (repeatable)
        { key: "aircraftType", patterns: [/type of aircraft/, /aircraft type/], sections: S_AIRCRAFT, types: CHOICE.concat(["text"]), group: "aircraft" },
        { key: "aircraftName", patterns: [/aircraft name/], sections: S_AIRCRAFT, types: CHOICE.concat(["text"]), group: "aircraft" },
        { key: "aircraftMtow", patterns: [/maximum take off weight/], sections: S_AIRCRAFT, types: NUM, group: "aircraft" },
        { key: "aircraftCaptainHours", patterns: [/^captain( hours)?$/], sections: S_AIRCRAFT, types: NUM, group: "aircraft" },
        { key: "aircraftCopilotHours", patterns: [/^co ?pilot( hours)?$/], sections: S_AIRCRAFT, types: NUM, group: "aircraft" },
        { key: "aircraftTotalHours", patterns: [/^total( hours)?$/], sections: S_AIRCRAFT, types: NUM, group: "aircraft" }
      ];
      module.exports = { DICTIONARY, SECTION_PATTERNS: { S_RELATIVES, S_WORK, S_LANG, S_AIRCRAFT, S_CADET, S_DISABILITY, S_REFERENCE, S_DECLARATION } };
    }
  });

  // src/engine/dictionary.js
  var require_dictionary = __commonJS({
    "src/engine/dictionary.js"(exports, module) {
      var base = require_fieldDictionary();
      var { S_WORK, S_RELATIVES, S_REFERENCE } = base.SECTION_PATTERNS;
      var TEXT = ["text", "textarea", "email", "tel", "number", "url", "combobox", "date-text", "date", "month"];
      var CHOICE = ["select", "radio", "combobox", "checkbox", "multiselect", "checkbox-group"];
      var NOT_MINE = new RegExp(`${S_RELATIVES.source}|${S_REFERENCE.source}`);
      var NOT_MINE_OR_WORK = new RegExp(`${S_RELATIVES.source}|${S_REFERENCE.source}|${S_WORK.source}`);
      var S_EDU = /\b(education|academic|qualification|school|college|university|degree)s?\b/;
      var SCHOOL_MARKS = /\b(10th|12th|x|xii|class 1[02]|ssc|hsc|secondary|matriculation|intermediate|high school)\b/;
      var EXTRA = [
        { key: "githubUrl", patterns: [/github/], types: ["url", "text"] },
        { key: "preferredName", patterns: [/^(preferred|nick) ?name$/, /^preferred first name$/], notSections: NOT_MINE, types: TEXT },
        { key: "addressLine2", patterns: [/address line 2/, /^(address )?line 2$/, /^apartment|^flat|suite/], notSections: NOT_MINE_OR_WORK, types: TEXT },
        {
          key: "addressLine1",
          patterns: [/^(street|postal|mailing|current|residential|permanent|home)? ?address( line)?( 1)?$/, /address line 1/, /^street( address)?$/],
          exclude: [/email|e mail|ip address|web|line 2/],
          notSections: NOT_MINE_OR_WORK,
          types: TEXT
        },
        {
          key: "currentLocation",
          patterns: [
            /^(current )?location( city)?$/,
            /^(current )?city of residence$/,
            /^where are you (currently )?(based|located)$/,
            /\b(which|what) city\b.{0,30}\b(based|live|living|located|reside|residing|stay|staying)\b/,
            /\bwhere (are you|do you)\b.{0,15}\b(based|located|live|stay|staying)\b/
          ],
          exclude: [/\b(prefer|preferred|willing|relocat|work from|job location|office)\b/],
          notSections: new RegExp(`${NOT_MINE_OR_WORK.source}|education|academic|qualification|school|college|university`),
          types: TEXT.concat(["select", "radio"])
        },
        {
          key: "college",
          patterns: [/^(college|university|institute|institution|school)( name)?$/, /name of (the |your )?(college|university|institute|institution)/, /^(current |last )?(college|university)\b/],
          exclude: [SCHOOL_MARKS],
          notSections: NOT_MINE_OR_WORK,
          types: TEXT.concat(["select"])
        },
        {
          key: "degree",
          patterns: [/^(degree|qualification|course|program|programme)( name)?$/, /^highest (degree|qualification|education)/, /^(current )?degree\b/, /^education (level|qualification)$/],
          exclude: [SCHOOL_MARKS],
          notSections: NOT_MINE_OR_WORK,
          types: TEXT.concat(["select"])
        },
        {
          key: "fieldOfStudy",
          patterns: [/^(major|branch|discipline|specialization|specialisation|stream|department of study)$/, /field of study/, /^(major|branch|discipline|specialization|specialisation)\b/],
          notSections: NOT_MINE_OR_WORK,
          types: TEXT.concat(["select"])
        },
        { key: "cgpa", patterns: [/\b(c ?gpa|gpa|cpi|sgpa|grade point average)\b/, /^(college |degree |ug |graduation )?(percentage|aggregate|marks)$/], exclude: [SCHOOL_MARKS], types: TEXT.concat(["select"]) },
        {
          key: "graduationYear",
          patterns: [/(graduation|passing|completion|pass ?out|passout) (year|date|month)/, /year of (graduation|passing|completion)/, /expected (graduation|year of graduation|passing)/, /^batch$/, /^graduat(ion|ing)( year)?$/],
          exclude: [SCHOOL_MARKS],
          types: TEXT.concat(["select"])
        },
        { key: "class12Score", patterns: [/\b(12th|xii|class 12|hsc|higher secondary|senior secondary|intermediate)\b.*(percent|marks|score|grade|cgpa|%)/, /^(12th|xii|class 12)( standard| grade)?$/], types: TEXT.concat(["select"]) },
        { key: "class10Score", patterns: [/\b(10th|x|class 10|ssc|secondary school|matriculation)\b.*(percent|marks|score|grade|cgpa|%)/, /^(10th|class 10)( standard| grade)?$/], exclude: [/xii|12/], types: TEXT.concat(["select"]) },
        {
          key: "skills",
          patterns: [
            /^(key |technical |primary |core )?skills?( set)?$/,
            /^skill ?set$/,
            /^(list )?(your )?(technical )?skills\b/,
            /\bwhat skills\b/,
            /\bskills?\b.{0,30}\b(you have|do you have|to add|would you like|you know|you possess)\b/,
            /^(add|search|enter|type) (your |a )?skills?\b/
          ],
          notSections: S_WORK,
          types: TEXT.concat(["multiselect"])
        },
        { key: "eduCountry", patterns: [/^country$/, /^country of (study|college|university|school)$/], sections: S_EDU, types: CHOICE.concat(TEXT) },
        { key: "eduState", patterns: [/^(state|province|region)$/], sections: S_EDU, types: CHOICE.concat(TEXT) },
        { key: "eduCity", patterns: [/^(city|town|city \/ town)$/], sections: S_EDU, types: CHOICE.concat(TEXT) }
      ];
      var EXTRA_PATTERNS = {
        earliestJoiningDate: [/^available (from|to join)$/, /^(availability|available) (date|from)$/, /when can you (join|start)/, /\bearliest\b.{0,25}\b(start|join|joining)\b/, /\bearliest (available|possible) date\b/]
      };
      var NOT_EDU = ["country", "state", "city"];
      var DICTIONARY = base.DICTIONARY.map((e) => {
        if (e.key === "portfolioUrl") return { ...e, exclude: [...e.exclude || [], /github/] };
        if (NOT_EDU.includes(e.key)) return { ...e, notSections: e.notSections ? new RegExp(`${e.notSections.source}|${S_EDU.source}`) : S_EDU };
        if (EXTRA_PATTERNS[e.key]) return { ...e, patterns: [...e.patterns, ...EXTRA_PATTERNS[e.key]] };
        return e;
      }).concat(EXTRA);
      module.exports = { ...base, DICTIONARY, CHOICE };
    }
  });

  // ../backend/utils/dates.js
  var require_dates = __commonJS({
    "../backend/utils/dates.js"(exports, module) {
      var ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
      var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      function parseIsoDate(value) {
        if (!value) return null;
        const m = ISO_RE.exec(String(value).trim());
        if (!m) return null;
        const [, y, mo, d] = m.map(Number);
        if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
        return { y, m: mo, d };
      }
      function detectDateFormat2({ inputType, placeholder, hint, pattern } = {}) {
        if (inputType === "date") return "yyyy-MM-dd";
        if (inputType === "month") return "yyyy-MM";
        const sources = [placeholder, hint, pattern].filter(Boolean).map((s) => String(s));
        for (const raw of sources) {
          const s = raw.toLowerCase();
          if (/dd\s*\/\s*mm\s*\/\s*yyyy/.test(s)) return "dd/MM/yyyy";
          if (/mm\s*\/\s*dd\s*\/\s*yyyy/.test(s)) return "MM/dd/yyyy";
          if (/yyyy\s*-\s*mm\s*-\s*dd/.test(s)) return "yyyy-MM-dd";
          if (/dd\s*-\s*mm\s*-\s*yyyy/.test(s)) return "dd-MM-yyyy";
          if (/dd\s*-\s*mmm\s*-\s*yyyy/.test(s)) return "dd-MMM-yyyy";
          if (/dd\s*\.\s*mm\s*\.\s*yyyy/.test(s)) return "dd.MM.yyyy";
          if (/mm\s*\/\s*yyyy/.test(s)) return "MM/yyyy";
        }
        return null;
      }
      function pad(n) {
        return String(n).padStart(2, "0");
      }
      function formatDate2(isoValue, format) {
        const p = parseIsoDate(isoValue);
        if (!p || !format) return null;
        switch (format) {
          case "yyyy-MM-dd":
            return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
          case "yyyy-MM":
            return `${p.y}-${pad(p.m)}`;
          case "dd/MM/yyyy":
            return `${pad(p.d)}/${pad(p.m)}/${p.y}`;
          case "MM/dd/yyyy":
            return `${pad(p.m)}/${pad(p.d)}/${p.y}`;
          case "dd-MM-yyyy":
            return `${pad(p.d)}-${pad(p.m)}-${p.y}`;
          case "dd-MMM-yyyy":
            return `${pad(p.d)}-${MONTHS[p.m - 1]}-${p.y}`;
          case "dd.MM.yyyy":
            return `${pad(p.d)}.${pad(p.m)}.${p.y}`;
          case "MM/yyyy":
            return `${pad(p.m)}/${p.y}`;
          default:
            return null;
        }
      }
      function monthsBetween(startIso, endIso) {
        const s = parseIsoDate(startIso);
        if (!s) return null;
        let e = parseIsoDate(endIso);
        if (!e) {
          const now = /* @__PURE__ */ new Date();
          e = { y: now.getUTCFullYear(), m: now.getUTCMonth() + 1, d: now.getUTCDate() };
        }
        let months = (e.y - s.y) * 12 + (e.m - s.m);
        if (e.d < s.d) months -= 1;
        return Math.max(0, months);
      }
      module.exports = { parseIsoDate, detectDateFormat: detectDateFormat2, formatDate: formatDate2, monthsBetween, ISO_RE };
    }
  });

  // ../backend/services/browser/profileResolvers.js
  var require_profileResolvers = __commonJS({
    "../backend/services/browser/profileResolvers.js"(exports, module) {
      var { parseIsoDate } = require_dates();
      var text = (value, missing, optionKind = "generic") => value === null || value === void 0 || value === "" ? { value: null, valueKind: "text", optionKind, missing } : { value: String(value), valueKind: "text", optionKind };
      var date = (value, missing) => parseIsoDate(value) ? { value, valueKind: "date" } : { value: null, valueKind: "date", missing };
      var yesNo = (value, missing) => value === true || value === false ? { value, valueKind: "yesno" } : { value: null, valueKind: "yesno", missing };
      var num = (value, missing) => typeof value === "number" && Number.isFinite(value) ? { value, valueKind: "number" } : { value: null, valueKind: "number", missing };
      var na = (why) => ({ value: null, valueKind: "text", notApplicable: why });
      function sortedEmployment(profile) {
        return [...profile.employmentHistory || []].sort((a, b) => {
          if (a.currentlyWorking !== b.currentlyWorking) return a.currentlyWorking ? -1 : 1;
          return String(b.startDate || "").localeCompare(String(a.startDate || ""));
        });
      }
      function relativesValue(key, ctx) {
        const decision = ctx.relativesDecision;
        if (!decision) return { value: null, valueKind: "decision", missing: "Your decision is required: do you have relatives working at this company group?" };
        if (key === "relativeHas") {
          if (!decision.hasRelative && ctx.sectionSaysNA && !["select", "radio", "combobox", "checkbox"].includes(ctx.controlType)) {
            return { value: "NA", valueKind: "text", note: "You confirmed no relatives; the form asks for NA everywhere in this section" };
          }
          return { value: decision.hasRelative, valueKind: "yesno" };
        }
        if (!decision.hasRelative) {
          return ctx.sectionSaysNA ? { value: "NA", valueKind: "text", optionKind: "generic", note: "Confirmed no relatives; the form asks for NA" } : na("You confirmed you have no relatives at this company");
        }
        const r = (decision.relatives || [])[ctx.instance];
        if (!r) return { value: null, valueKind: "text", missing: `No relative #${ctx.instance + 1} details provided` };
        const map = {
          relativeCompany: r.companyName,
          relativeName: r.name,
          relativeRelationship: r.relationship,
          relativeOtherRelationship: r.otherRelationship || null,
          relativeDesignation: r.designation
        };
        if (key === "relativeOtherRelationship" && !map[key]) return na('No "other" relationship given');
        return text(map[key], "Missing in your relatives answer");
      }
      function resolve(key, profile, ctx = {}) {
        const p = profile || {};
        const personal = p.personal || {};
        const contact = p.contact || {};
        const address = p.address || {};
        const dis = p.disability || {};
        const prof = p.professional || {};
        const comp = p.compensation || {};
        const notice = p.notice || {};
        const prefs = p.preferences || {};
        const add = p.additional || {};
        const av = p.aviation || {};
        const i = ctx.instance || 0;
        switch (key) {
          // registration decisions / secrets
          case "password":
          case "passwordConfirm":
            return { value: null, valueKind: "secret" };
          case "profileVisibility":
          case "jobAlertsOptIn":
          case "careerUpdatesOptIn":
          case "termsAcceptance":
            return { value: null, valueKind: "decision", missing: "Your choice is required" };
          case "firstName":
            return text(personal.firstName, "First name is missing from your profile");
          case "middleName":
            return text(personal.middleName, "No middle name in your profile");
          case "lastName":
            return text(personal.lastName, "Last name is missing from your profile");
          case "fullLegalName":
            return text(personal.fullLegalName, "Full legal name is missing from your profile");
          case "aadhaarName":
            if (!personal.aadhaarName) return { value: null, valueKind: "text", missing: "Name as per Aadhaar is not in your profile (only used if you provide it)" };
            if (!personal.aadhaarNameConfirmed) return { value: null, valueKind: "text", missing: "Name as per Aadhaar is not confirmed in your profile" };
            return text(personal.aadhaarName);
          case "email":
          case "emailConfirm":
            if (ctx.phase === "REGISTRATION" && ctx.portalEmail) return text(ctx.portalEmail);
            return text(contact.email || ctx.accountEmail, "Email is missing from your profile");
          case "phoneCountryCode":
            return text(contact.phoneCountryCode, "Phone country calling code is missing from your profile", "phoneCode");
          case "phone":
            return text(contact.phone, "Phone number is missing from your profile");
          case "alternatePhone":
            return text(contact.alternatePhone, "No alternate phone in your profile");
          case "country":
            return text(address.country, "Country of residence is missing from your profile", "country");
          case "state":
            return text(address.state, "State is missing from your profile");
          case "city":
            return text(address.city, "City is missing from your profile");
          case "postalCode":
            return text(address.postalCode, "Postal code is missing from your profile");
          case "dateOfBirth":
            return date(personal.dateOfBirth, "Date of birth is not in your profile");
          case "salutation":
            return text(personal.salutation, "Salutation is not in your profile");
          case "gender":
            return text(personal.gender, "Gender is not in your profile");
          case "nationality":
            return text(personal.nationality, "Nationality is not in your profile");
          case "maritalStatus":
            return text(personal.maritalStatus, "Marital status is not in your profile");
          case "careerBreakRestart":
            return yesNo(personal.restartingAfterCareerBreak, "Not answered in your profile");
          case "disabilityStatus":
          case "hasDisability":
            return yesNo(dis.hasDisability, "Disability status is not answered in your profile");
          case "disabilityType":
          case "disabilityPercentage":
          case "disabilityIssuingAuthority":
          case "disabilityCertificateDate":
          case "disabilityCertificateNumber": {
            if (dis.hasDisability === false) return na("You declared no disability");
            if (dis.hasDisability !== true) return { value: null, valueKind: "text", missing: "Disability status is not answered in your profile" };
            if (key === "disabilityType") return text(dis.type, "Disability type is not in your profile");
            if (key === "disabilityPercentage") return num(dis.percentage, "Disability percentage is not in your profile");
            if (key === "disabilityIssuingAuthority") return text(dis.issuingAuthority, "Issuing authority is not in your profile");
            if (key === "disabilityCertificateDate") return date(dis.certificateDate, "Certificate date is not in your profile");
            return text(dis.certificateNumber, "Certificate / UDID number is not in your profile");
          }
          case "linkedinUrl":
            return text(contact.linkedinUrl, "No LinkedIn URL in your profile");
          case "portfolioUrl":
            return text(contact.portfolioUrl, "No portfolio URL in your profile");
          case "currentCompany":
            return text(prof.currentCompany, "Current company is missing from your profile");
          case "currentDesignation":
            return text(prof.currentDesignation, "Current designation is missing from your profile");
          case "currentDepartment":
            return text(prof.currentDepartment, "Current department is missing from your profile");
          case "currentIndustry":
            return text(prof.currentIndustry, "Current industry is missing from your profile");
          case "typedSignature":
            return ctx.controlType === "checkbox" ? { value: true, valueKind: "bool" } : text(personal.aadhaarNameConfirmed && personal.aadhaarName ? personal.aadhaarName : personal.fullLegalName, "Full legal name is missing from your profile");
          case "servingNotice":
            return yesNo(notice.servingNotice, "Serving notice (Yes/No) is not answered in your profile");
          case "noticeStartDate":
            if (notice.servingNotice === false) return na("You are not serving notice");
            return date(notice.noticeStartDate, "Notice start date is not in your profile");
          case "noticePeriod":
            return typeof notice.noticePeriodDays === "number" ? { value: notice.noticePeriodDays, valueKind: "number", optionKind: "notice" } : { value: null, valueKind: "number", optionKind: "notice", missing: "Notice period is not in your profile" };
          case "lastWorkingDay":
            if (notice.servingNotice === false) return na("You are not serving notice");
            return date(notice.lastWorkingDay, "Last working day is not confirmed in your profile");
          case "earliestJoiningDate":
            return date(notice.earliestJoiningDate, "Earliest joining date is not in your profile");
          case "experienceMonths":
            return num(prof.totalExperienceMonths, "Total experience (months) is not in your profile");
          case "relevantExperienceMonths":
            return num(prof.relevantExperienceMonths, "Relevant experience (months) is not in your profile");
          case "totalExperienceYears":
          case "relevantExperienceYears": {
            const months = key === "totalExperienceYears" ? prof.totalExperienceMonths : prof.relevantExperienceMonths;
            if (typeof months !== "number") return { value: null, valueKind: "number", missing: "Experience is not in your profile" };
            const years = Math.round(months / 12 * 10) / 10;
            return months % 12 === 0 ? { value: years, valueKind: "number" } : { value: years, valueKind: "number", derived: `Converted from ${months} months \u2014 confirm the format` };
          }
          case "fixedAnnualPay":
            return num(comp.currentFixedAnnual, "Fixed annual pay is not in your profile");
          case "variablePay":
            return num(comp.currentVariableAnnual, "Annual variable pay is not in your profile");
          case "currentCtc":
            return num(comp.currentCtc, "Current CTC is not in your profile");
          case "expectedCtc":
            return num(comp.expectedCtc, "Expected CTC is not in your profile");
          case "otherBenefits":
            return text(comp.otherBenefits, "No other benefits in your profile");
          case "relativeHas":
          case "relativeCompany":
          case "relativeName":
          case "relativeRelationship":
          case "relativeOtherRelationship":
          case "relativeDesignation":
            return relativesValue(key, ctx);
          case "resume":
            return ctx.documents?.resume ? { value: ctx.documents.resume, valueKind: "file" } : { value: null, valueKind: "file", missing: "No resume selected for this application" };
          case "coverLetter":
            return ctx.documents?.coverLetter ? { value: ctx.documents.coverLetter, valueKind: "file" } : { value: null, valueKind: "file", missing: "No cover letter selected" };
          case "additionalDocuments": {
            const docs = ctx.documents?.additional || [];
            return docs[i] ? { value: docs[i], valueKind: "file" } : { value: null, valueKind: "file", missing: "No additional document selected" };
          }
          case "coverLetterText":
            return { value: null, valueKind: "text", missing: "Cover letter text is not stored in your profile" };
          case "workCurrentlyWorking":
          case "workFromDate":
          case "workEndDate":
          case "workCompany":
          case "workIndustry":
          case "workDesignation":
          case "workFunction":
          case "workCountry":
          case "workState":
          case "workCity":
          case "workSkills": {
            const rec = sortedEmployment(p)[i];
            if (!rec) return { value: null, valueKind: "text", missing: `No employment record #${i + 1} in your profile`, noRecord: true };
            switch (key) {
              case "workCurrentlyWorking":
                return { value: Boolean(rec.currentlyWorking), valueKind: "bool" };
              case "workFromDate":
                return date(rec.startDate, "Start date missing in this employment record");
              case "workEndDate":
                return rec.currentlyWorking ? na("Currently working here") : date(rec.endDate, "End date missing in this employment record");
              case "workCompany":
                return text(rec.company, "Company missing in this employment record");
              case "workIndustry":
                return text(rec.industry, "Industry missing in this employment record");
              case "workDesignation":
                return text(rec.designation, "Designation missing in this employment record");
              case "workFunction":
                return text(rec.department, "Function / department missing in this employment record");
              case "workCountry":
                return text(rec.country, "Country missing in this employment record", "country");
              case "workState":
                return text(rec.state, "State missing in this employment record");
              case "workCity":
                return text(rec.city, "City missing in this employment record");
              default:
                return text((rec.skills || []).join(", "), "No skills listed in this employment record");
            }
          }
          case "language":
          case "languageVariant":
          case "languageSpeaking":
          case "languageReading":
          case "languageWriting": {
            const rec = (p.languages || [])[i];
            if (!rec) return { value: null, valueKind: "text", missing: `No language #${i + 1} in your profile`, noRecord: true };
            const v = { language: rec.language, languageVariant: rec.variant, languageSpeaking: rec.speaking, languageReading: rec.reading, languageWriting: rec.writing }[key];
            return text(v, "Missing in this language record");
          }
          case "willingToRelocate":
            return yesNo(prefs.willingToRelocate, "Relocation preference is not confirmed in your profile");
          case "professionalAchievements":
            return text(add.professionalAchievements, "No professional achievements in your profile");
          case "extracurricularAcademicProfessional":
            return text(add.extracurricularAcademicProfessional, "Not in your profile");
          case "hobbiesInterests":
            return text(add.hobbiesInterests, "No hobbies / interests in your profile");
          case "cadetAssessmentStage":
          case "cadetFtoName":
          case "cadetLastAttemptDate":
          case "cadetAttempts":
          case "cadetAttemptResult": {
            if (!av.isCadetApplicant) return na("Only for cadet pilot applicants");
            const rec = (av.cadetEvaluations || [])[i];
            if (!rec) return { value: null, valueKind: "text", missing: `No cadet evaluation record #${i + 1}`, noRecord: true };
            if (key === "cadetLastAttemptDate") return date(rec.lastAttemptDate, "Missing");
            if (key === "cadetAttempts") return num(rec.attempts, "Missing");
            return text({ cadetAssessmentStage: rec.assessmentStage, cadetFtoName: rec.ftoName, cadetAttemptResult: rec.result }[key], "Missing");
          }
          case "aircraftType":
          case "aircraftName":
          case "aircraftMtow":
          case "aircraftCaptainHours":
          case "aircraftCopilotHours":
          case "aircraftTotalHours": {
            if (!av.isExperiencedPilot) return na("Only for experienced pilots");
            const rec = (av.aircraft || [])[i];
            if (!rec) return { value: null, valueKind: "text", missing: `No aircraft record #${i + 1}`, noRecord: true };
            if (key === "aircraftType") return text(rec.aircraftType, "Missing");
            if (key === "aircraftName") return text(rec.aircraftName, "Missing");
            return num({ aircraftMtow: rec.mtowKg, aircraftCaptainHours: rec.captainHours, aircraftCopilotHours: rec.copilotHours, aircraftTotalHours: rec.totalHours }[key], "Missing");
          }
          default:
            return { value: null, valueKind: "text", missing: "No matching profile value" };
        }
      }
      module.exports = { resolve, sortedEmployment };
    }
  });

  // src/engine/resolvers.js
  var require_resolvers = __commonJS({
    "src/engine/resolvers.js"(exports, module) {
      var base = require_profileResolvers();
      var text = (value, missing) => value === null || value === void 0 || String(value).trim() === "" ? { value: null, valueKind: "text", missing } : { value: String(value).trim(), valueKind: "text", optionKind: "generic" };
      var DATE_CONTROLS = ["date", "date-text", "month"];
      function graduation(ed, ctx) {
        const iso = ed.graduationDate ? String(ed.graduationDate).length === 7 ? `${ed.graduationDate}-01` : String(ed.graduationDate) : null;
        if (DATE_CONTROLS.includes(ctx.controlType)) {
          return iso ? { value: iso, valueKind: "date" } : { value: null, valueKind: "date", missing: "Graduation month is not in your profile" };
        }
        return text(iso ? iso.slice(0, 4) : null, "Graduation year is not in your profile");
      }
      function resolve(key, profile, ctx = {}) {
        const p = profile || {};
        const personal = p.personal || {};
        const contact = p.contact || {};
        const address = p.address || {};
        const ed = p.education || {};
        switch (key) {
          case "fullLegalName": {
            const r = base.resolve(key, profile, ctx);
            if (r.value) return r;
            const joined = [personal.firstName, personal.middleName, personal.lastName].filter(Boolean).join(" ");
            return joined ? text(joined) : r;
          }
          case "preferredName":
            return text(personal.preferredName || personal.firstName, "First name is missing from your profile");
          case "githubUrl":
            return text(contact.githubUrl, "No GitHub URL in your profile");
          case "addressLine1":
            return text(address.line1, "Address is missing from your profile");
          case "addressLine2":
            return text(address.line2, "No second address line in your profile");
          case "currentLocation": {
            if (["select", "radio", "combobox", "multiselect"].includes(ctx && ctx.controlType)) return text(address.city, "City is missing from your profile");
            const parts = [address.city, address.state, address.country].filter(Boolean);
            return text(parts.join(", "), "City is missing from your profile");
          }
          case "college":
            return text(ed.college, "College is missing from your profile");
          case "degree": {
            const r = text(ed.degree, "Degree is missing from your profile");
            return r.value ? { ...r, optionKind: "degree" } : r;
          }
          // where you studied (not where you live, not where you worked)
          case "eduCity":
            return text(ed.city, "The city of your college is not in your profile");
          case "eduState":
            return text(ed.state, "The state of your college is not in your profile");
          case "eduCountry": {
            const r = text(ed.country, "The country of your college is not in your profile");
            return r.value ? { ...r, optionKind: "country" } : r;
          }
          case "fieldOfStudy":
            return text(ed.branch, "Branch / major is missing from your profile");
          case "cgpa":
            return text(ed.cgpa, "CGPA is missing from your profile");
          case "graduationYear":
            return graduation(ed, ctx);
          case "class12Score":
            return text(ed.class12, "Class 12 score is missing from your profile");
          case "class10Score":
            return text(ed.class10, "Class 10 score is missing from your profile");
          case "skills":
            return text((p.skills || []).join(", "), "No skills in your profile");
          default:
            return base.resolve(key, profile, ctx);
        }
      }
      module.exports = { ...base, resolve };
    }
  });

  // ../backend/services/browser/optionMatcher.js
  var require_optionMatcher = __commonJS({
    "../backend/services/browser/optionMatcher.js"(exports, module) {
      var { normalizeOption, digitsOnly } = require_normalize();
      var COUNTRY_ALIASES = {
        india: ["india", "in", "ind", "bharat", "republic of india"],
        "united states": ["united states", "united states of america", "usa", "us", "u s a", "america"],
        "united kingdom": ["united kingdom", "uk", "u k", "great britain", "britain", "england"],
        "united arab emirates": ["united arab emirates", "uae", "u a e"],
        singapore: ["singapore", "sg"],
        canada: ["canada", "ca"],
        australia: ["australia", "au"],
        germany: ["germany", "de", "deutschland"]
      };
      var CALLING_CODES = { "+91": "india", "+1": "united states", "+44": "united kingdom", "+971": "united arab emirates", "+65": "singapore", "+61": "australia", "+49": "germany" };
      var SYNONYMS = {
        yes: ["yes", "y", "true", "i am", "i do", "currently serving"],
        no: ["no", "n", "false", "i am not", "i do not", "none", "not serving"],
        male: ["male", "m", "man"],
        female: ["female", "f", "woman"],
        "non-binary": ["non binary", "nonbinary", "non-binary"],
        "prefer not to say": ["prefer not to say", "prefer not to disclose", "do not wish to disclose", "decline to self identify", "not disclosed"],
        mr: ["mr", "mister"],
        ms: ["ms"],
        mrs: ["mrs"],
        miss: ["miss"],
        dr: ["dr", "doctor"],
        mx: ["mx"],
        single: ["single", "unmarried", "never married"],
        married: ["married"],
        divorced: ["divorced"],
        widowed: ["widowed", "widow", "widower"],
        separated: ["separated"]
      };
      function canonicalCountry(v) {
        const n = normalizeOption(v);
        for (const [canon, aliases] of Object.entries(COUNTRY_ALIASES)) if (aliases.includes(n)) return canon;
        return n;
      }
      function optionText(o) {
        return normalizeOption(o.label || o.value);
      }
      function unique(matches) {
        return matches.length === 1 ? matches[0] : null;
      }
      function matchCallingCode(value, options) {
        const want = digitsOnly(value);
        if (!want) return { option: null, confidence: 0, reason: "No calling code in profile" };
        const country = CALLING_CODES[`+${want}`];
        const byDigits = options.filter((o) => {
          const t = `${o.label} ${o.value}`;
          const groups = t.match(/\+?\d{1,4}/g) || [];
          return groups.some((g) => digitsOnly(g) === want);
        });
        if (byDigits.length === 1) return { option: byDigits[0], confidence: 0.97, reason: "Calling code matched" };
        if (byDigits.length > 1 && country) {
          const named = byDigits.filter((o) => canonicalCountry(o.label.replace(/\(?\+?\d+\)?/g, "")) === country || normalizeOption(o.label).includes(country));
          if (named.length === 1) return { option: named[0], confidence: 0.9, reason: "Calling code and country matched" };
          return { option: null, confidence: 0, reason: `Several options use +${want}` };
        }
        if (country) {
          const named = options.filter((o) => canonicalCountry(o.label) === country);
          if (named.length === 1) return { option: named[0], confidence: 0.85, reason: "Country name option for calling code" };
        }
        return { option: null, confidence: 0, reason: `No option for +${want}` };
      }
      function matchCountry(value, options) {
        const want = canonicalCountry(value);
        const exact = options.filter((o) => canonicalCountry(o.label) === want || canonicalCountry(o.value) === want);
        const one = unique(exact);
        if (one) return { option: one, confidence: 0.97, reason: "Country matched" };
        return { option: null, confidence: 0, reason: `No option for "${value}"` };
      }
      function matchWithSynonyms(value, options) {
        const want = normalizeOption(value);
        const family = Object.entries(SYNONYMS).find(([canon, list]) => canon === want || list.includes(want));
        const accepted = family ? [family[0], ...family[1]] : [want];
        const hits = options.filter((o) => {
          const t = optionText(o);
          const first = t.split(" ")[0];
          return accepted.includes(t) || accepted.includes(normalizeOption(o.value)) || accepted.includes(first) && t.split(" ").length <= 3;
        });
        const one = unique(hits);
        if (one) return { option: one, confidence: 0.95, reason: "Option matched" };
        return null;
      }
      function matchGeneric(value, options) {
        const want = normalizeOption(value);
        if (!want) return { option: null, confidence: 0, reason: "Empty value" };
        const exact = options.filter((o) => optionText(o) === want || normalizeOption(o.value) === want);
        if (exact.length === 1) return { option: exact[0], confidence: 0.98, reason: "Exact option" };
        const syn = matchWithSynonyms(value, options);
        if (syn) return syn;
        const wordRe = new RegExp(`(^| )${want.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`);
        const contains = options.filter((o) => wordRe.test(optionText(o)));
        if (contains.length === 1) return { option: contains[0], confidence: 0.85, reason: "Option contains value" };
        return { option: null, confidence: 0, reason: `No option matches "${value}"` };
      }
      var DEGREE_LEVELS = [
        { level: "doctorate", value: /\bph ?d\b|\bdoctor(ate|al)\b|\bd ?phil\b/, option: /\bdoctor(ate|al)?\b|\bph ?d\b/, short: /^d ?phil\b/ },
        { level: "master", value: /\bmaster|\bpost ?grad|^(m ?tech|m ?e|m ?sc|m ?s|m ?a|m ?com|mca|m ?arch|m ?pharm|pgdm|pg)\b/, option: /\bmaster|\bpost ?grad/, short: /^(ms|ma|msc|m ?tech|me|mca)\b/ },
        { level: "bachelor", value: /\bbachelor|\bunder ?grad|^(b ?tech|b ?e|b ?sc|b ?s|b ?a|b ?com|bca|bba|b ?arch|b ?pharm|llb|mbbs)\b/, option: /\bbachelor|\bunder ?grad/, short: /^(bs|ba|bsc|b ?tech|be|bca|bba|b ?com)\b/ },
        { level: "associate", value: /\bassociate/, option: /\bassociate/, short: null },
        { level: "diploma", value: /\bdiploma\b|\bpolytechnic\b/, option: /\bdiploma\b/, short: null },
        { level: "school", value: /\bhigh school\b|\bsecondary\b|\b12th\b|\bhsc\b|\bintermediate\b|\bged\b/, option: /\bhigh school\b|\bsecondary\b|\bged\b/, short: null }
      ];
      function matchDegree(value, options) {
        const generic = matchGeneric(value, options);
        if (generic.option) return generic;
        const v = normalizeOption(value);
        const lvl = DEGREE_LEVELS.find((l) => l.value.test(v));
        if (!lvl) return { option: null, confidence: 0, reason: `No option matches "${value}"` };
        let hits = options.filter((o) => lvl.option.test(optionText(o)));
        if (!hits.length && lvl.short) hits = options.filter((o) => lvl.short.test(optionText(o)));
        if (!hits.length) return { option: null, confidence: 0, reason: `No ${lvl.level}'s option for "${value}"` };
        const sorted = hits.slice().sort((a, b) => optionText(a).length - optionText(b).length);
        if (sorted.length > 1 && optionText(sorted[1]).length === optionText(sorted[0]).length) return { option: null, confidence: 0, reason: `Several ${lvl.level}'s options` };
        return { option: sorted[0], confidence: 0.9, reason: `"${value}" is a ${lvl.level}'s degree` };
      }
      function matchNoticePeriod(days, options) {
        const d = Number(days);
        if (!Number.isFinite(d)) return { option: null, confidence: 0, reason: "No notice period in profile" };
        const scored = options.map((o) => {
          const t = optionText(o);
          if (d === 0 && /immediate|0 days|no notice/.test(t)) return { o, days: 0 };
          const m = t.match(/(\d+)\s*(day|week|month)/);
          if (!m) return null;
          const n = Number(m[1]);
          const asDays = m[2] === "day" ? n : m[2] === "week" ? n * 7 : n * 30;
          return { o, days: asDays };
        }).filter(Boolean).filter((s) => s.days === d);
        if (scored.length === 1) return { option: scored[0].o, confidence: 0.95, reason: "Notice period matched" };
        return { option: null, confidence: 0, reason: `No option for ${d} days` };
      }
      function matchOption(value, options, kind = "generic") {
        if (!options || options.length === 0) return { option: null, confidence: 0, reason: "No options available" };
        if (value === null || value === void 0 || value === "") return { option: null, confidence: 0, reason: "No value" };
        switch (kind) {
          case "phoneCode":
            return matchCallingCode(value, options);
          case "country":
            return matchCountry(value, options);
          case "notice":
            return matchNoticePeriod(value, options);
          case "degree":
            return matchDegree(value, options);
          case "yesno": {
            const v = value === true || value === "true" ? "yes" : value === false || value === "false" ? "no" : value;
            const syn = matchWithSynonyms(v, options);
            if (syn) return syn;
            const lead = normalizeOption(v) === "yes" ? /^yes\b/ : normalizeOption(v) === "no" ? /^no\b/ : null;
            const hits = lead ? options.filter((o) => lead.test(optionText(o))) : [];
            if (hits.length === 1) return { option: hits[0], confidence: 0.9, reason: "Yes/No option matched" };
            return { option: null, confidence: 0, reason: "No Yes/No option" };
          }
          default:
            return matchGeneric(value, options);
        }
      }
      module.exports = { matchOption, canonicalCountry };
    }
  });

  // ../backend/services/memory/memoryMatch.js
  var require_memoryMatch = __commonJS({
    "../backend/services/memory/memoryMatch.js"(exports, module) {
      var { normalizeLabel, normalizeOption } = require_normalize();
      var STOP = new Set(
        "a an and are as at be by do does for from have has hold holding own possess how i if in is it me my of on or our please provide kindly the this to was we what when where which who why will would with you your yes no mention specify any currently".split(" ")
      );
      var MATCH_THRESHOLD = 0.75;
      function tokensOf(label) {
        return [...new Set(normalizeLabel(label).split(/[\s/]+/).filter((t) => t.length > 1 && !STOP.has(t)))];
      }
      function labelKey(label) {
        return tokensOf(label).sort().join(" ") || normalizeLabel(label);
      }
      function companyTokens(name) {
        return normalizeOption(name).split(" ").filter((t) => t.length > 2 && !["ltd", "limited", "pvt", "private", "inc", "group", "company", "companies", "the"].includes(t));
      }
      function scopeFor(label, companyName) {
        const toks = companyTokens(companyName || "");
        const words = normalizeLabel(label).split(/[\s/]+/);
        return toks.length && toks.some((t) => words.includes(t)) ? normalizeOption(companyName) : null;
      }
      function jaccard(a, b) {
        if (!a.length || !b.length) return 0;
        const A = new Set(a);
        const B = new Set(b);
        let inter = 0;
        for (const x of A) if (B.has(x)) inter += 1;
        return inter / (A.size + B.size - inter);
      }
      var SAME_QUESTION = [
        ["source", /how did you (hear|learn|find out|come to know|get to know) (about|of)|where did you (hear|find|see|learn)|(referral|application|candidate|lead) source|^source$|how did you find (us|this|the)/],
        ["work-authorization", /(legally )?(authori[sz]ed|eligible|permitted|allowed) to work|work (authori[sz]ation|permit|eligibility)|right to work/],
        ["sponsorship", /(require|need|requires|needs).{0,40}sponsor|sponsorship/],
        ["adult", /(are you )?(at least |over |above )?(18|eighteen)( years( of age| old)?| or older|\+)|age of (18|majority)/],
        ["shifts", /(willing|open|able|comfortable|ready) to work (in )?(night|rotational|rotating|evening|weekend|different) shifts?/],
        ["travel", /(willing|open|able|comfortable|ready) to travel/],
        ["backlogs", /\b(active |current |any |number of )?(backlogs?|arrears?|kts?)\b/],
        ["education-gap", /(gap|break) (year|years|in (your )?(education|studies|academics))|education(al)? gap/],
        ["pronouns", /^(your )?pronouns?$|preferred pronouns?/],
        ["hackerrank", /hacker ?rank/],
        ["leetcode", /leet ?code/],
        ["codechef", /code ?chef/],
        ["codeforces", /code ?forces/],
        ["preferred-location", /(preferred|preference|desired) (work |job )?(location|city|cities)|location preference/],
        ["expected-stipend", /(expected|desired) stipend|stipend expect/]
      ];
      function sameQuestionKey(label) {
        const l = normalizeLabel(label);
        for (const [key, re] of SAME_QUESTION) if (re.test(l)) return key;
        return null;
      }
      function findMatch(memory, field, { companyName, profileKey } = {}) {
        if (!memory || !memory.length) return null;
        const key = labelKey(field.label);
        const toks = tokensOf(field.label);
        const same = sameQuestionKey(field.label);
        const company = companyName ? normalizeOption(companyName) : null;
        let best = null;
        for (const m of memory) {
          if (m.kind !== "FIELD") continue;
          if (m.companyScope && m.companyScope !== company) continue;
          let score = 0;
          if (profileKey && m.profileKey === profileKey) score = 1;
          else if (m.labelKey === key) score = 1;
          else if (same && sameQuestionKey(m.label) === same) score = 0.95;
          else {
            const shared = toks.filter((t) => (m.tokens || []).includes(t)).length;
            score = shared >= 2 ? jaccard(toks, m.tokens || []) : 0;
          }
          if (m.controlType === "file" !== (field.controlType === "file")) score = 0;
          if (score >= MATCH_THRESHOLD && (!best || score > best.score || score === best.score && m.companyScope && !best.m.companyScope)) best = { m, score };
        }
        return best ? { ...best.m, score: best.score } : null;
      }
      function findRelatives(memory, companyName) {
        const company = normalizeOption(companyName || "");
        return (memory || []).find((m) => m.kind === "RELATIVES" && m.companyScope === company) || null;
      }
      module.exports = { STOP, MATCH_THRESHOLD, tokensOf, labelKey, companyTokens, scopeFor, jaccard, findMatch, findRelatives, sameQuestionKey };
    }
  });

  // ../backend/services/browser/fieldMapper.js
  var require_fieldMapper = __commonJS({
    "../backend/services/browser/fieldMapper.js"(exports, module) {
      var { DICTIONARY } = require_dictionary();
      var { resolve } = require_resolvers();
      var { matchOption } = require_optionMatcher();
      var { findMatch } = require_memoryMatch();
      var { normalizeLabel, digitsOnly } = require_normalize();
      var { detectDateFormat: detectDateFormat2, formatDate: formatDate2 } = require_dates();
      var CONFIDENCE_THRESHOLD = 0.75;
      var SUPPORTED_CONTROLS = /* @__PURE__ */ new Set(["text", "email", "tel", "number", "url", "textarea", "select", "multiselect", "radio", "checkbox", "file", "date", "date-text", "month", "password", "combobox"]);
      var SALUTATION_OPTION = /^(mr|ms|mrs|miss|dr|mx|prof|shri|smt)\.?$/i;
      var NA_INSTRUCTION = /\b(n\/?a|not applicable)\b/i;
      function splitCamel(s) {
        return String(s || "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_\-.[\]]+/g, " ");
      }
      function isAnchored(re) {
        return re.source.startsWith("^") && re.source.endsWith("$");
      }
      function findCandidates(field, phase) {
        const label = normalizeLabel(field.label);
        const section = normalizeLabel(field.sectionBase || field.section || "");
        const alt = normalizeLabel(splitCamel(field.name || field.htmlId || ""));
        const out = [];
        for (const entry of DICTIONARY) {
          if (entry.phase && entry.phase !== phase) continue;
          if (entry.types && !entry.types.includes(field.controlType)) continue;
          if (entry.sections && !entry.sections.test(section)) continue;
          if (entry.notSections && entry.notSections.test(section)) continue;
          if (entry.exclude && entry.exclude.some((re) => re.test(label))) continue;
          let score = 0;
          for (const re of entry.patterns) if (re.test(label)) score = Math.max(score, isAnchored(re) ? 0.95 : 0.85);
          if (score === 0 && alt && alt !== label && !(entry.exclude && entry.exclude.some((re) => re.test(alt)))) {
            for (const re of entry.patterns) if (re.test(alt)) score = Math.max(score, 0.78);
          }
          if (score === 0) continue;
          if (entry.sections) score += 0.03;
          if (entry.key === "salutation" && label === "title" && !(field.options || []).some((o) => SALUTATION_OPTION.test(String(o.label).trim()))) continue;
          out.push({ entry, score: Math.min(score, 1) });
        }
        return out.sort((a, b) => b.score - a.score);
      }
      function pickEntry(field, phase, adapter) {
        const override = adapter && adapter.overrideKey ? adapter.overrideKey(field, phase) : null;
        if (override && override.skip) return { skip: override.skip };
        if (override && override.key) {
          const entry = DICTIONARY.find((e) => e.key === override.key) || { key: override.key, patterns: [] };
          return { entry, score: 0.99 };
        }
        const candidates = findCandidates(field, phase);
        if (candidates.length === 0) return { none: true };
        const [top, second] = candidates;
        if (second && second.entry.key !== top.entry.key && top.score - second.score < 0.05) {
          return { ambiguous: [top.entry.key, second.entry.key], score: top.score };
        }
        if (top.score < CONFIDENCE_THRESHOLD) return { none: true };
        return { entry: top.entry, score: top.score };
      }
      function yesNoLabel(v) {
        return v ? "Yes" : "No";
      }
      function base(field) {
        return {
          fieldId: field.fieldId,
          profileKey: null,
          confidence: 0,
          status: null,
          reason: null,
          proposedValue: null,
          sensitive: false,
          requiresConfirmation: false,
          isDeclaration: false,
          declarationText: null,
          group: null,
          plan: "NONE",
          // FILL | CONFIRM | DECIDE | NONE
          fill: null
          // what the filler should do
        };
      }
      function blankStatus(field, reason) {
        if (field.required === false) return { status: "OPTIONAL_NOT_FILLED", reason };
        return { status: "NEEDS_USER_INPUT", reason: field.required === null ? `${reason} (the form does not say whether this is required)` : reason };
      }
      function formatForControl(field, resolved, ctx) {
        const ct = field.controlType;
        const { value, valueKind, optionKind } = resolved;
        if (valueKind === "file") {
          if (ct !== "file") return { error: "Expected a file upload field" };
          const doc = value;
          if (field.accept) {
            const accepted = field.accept.toLowerCase().split(",").map((s) => s.trim());
            const ok = accepted.some((a) => a === "*" || a === "*/*" || a === doc.extension || a.endsWith("/*") && doc.mimeType.startsWith(a.slice(0, -1)) || a === doc.mimeType);
            if (!ok) return { error: `The portal accepts ${field.accept}; the selected document is ${doc.extension}` };
          }
          return { fill: { kind: "file", documentId: String(doc._id), filePath: doc.filePath, name: doc.originalName }, display: `${doc.label} (${doc.originalName})` };
        }
        if (valueKind === "date") {
          const format = ct === "date" ? "yyyy-MM-dd" : detectDateFormat2({ inputType: ct, placeholder: field.placeholder, hint: field.hint, pattern: field.pattern }) || ctx.adapter?.dateFormat || null;
          if (!format) return { needsConfirmation: "The form does not show which date format it expects", fill: null, display: value };
          if (["select", "radio"].includes(ct)) return { error: "Date dropdowns are not supported automatically" };
          const formatted = formatDate2(value, format);
          return { fill: { kind: "text", text: formatted }, display: formatted };
        }
        if (valueKind === "yesno" || valueKind === "bool") {
          if (ct === "checkbox") return { fill: { kind: "check", checked: Boolean(value) }, display: value ? "Checked" : "Unchecked" };
          if (["select", "radio", "combobox"].includes(ct)) {
            const m = matchOption(value, field.options, "yesno");
            if (!m.option) return { error: `Could not identify the ${yesNoLabel(value)} option` };
            return { fill: { kind: "option", option: m.option }, display: m.option.label };
          }
          return { fill: { kind: "text", text: yesNoLabel(value) }, display: yesNoLabel(value) };
        }
        if (valueKind === "number") {
          if (["select", "radio", "combobox"].includes(ct)) {
            const m = matchOption(value, field.options, optionKind === "notice" ? "notice" : "generic");
            if (!m.option) return { error: m.reason || "Could not identify option" };
            return { fill: { kind: "option", option: m.option }, display: m.option.label };
          }
          let text2 = String(value);
          if (optionKind === "notice" && ct !== "number") text2 = `${value} days`;
          return { fill: { kind: "text", text: text2 }, display: text2 };
        }
        let text = String(value);
        if (field.profileKey === "phone") {
          text = digitsOnly(text);
          const wantsPlus = /\+/.test(`${field.placeholder || ""} ${field.hint || ""}`);
          if (!ctx.hasSeparateCallingCode && wantsPlus && ctx.callingCode) text = `${ctx.callingCode}${text}`;
        }
        if (field.profileKey === "phoneCountryCode" && !["select", "radio", "combobox"].includes(ct)) {
          text = `+${digitsOnly(text)}`;
        }
        if (["select", "radio", "combobox"].includes(ct) && field.options && field.options.length) {
          const m = matchOption(text, field.options, optionKind || "generic");
          if (!m.option) return { error: m.reason || "Could not identify option" };
          return { fill: { kind: "option", option: m.option }, display: m.option.label };
        }
        if (ct === "combobox") return { fill: { kind: "combobox", text, ...optionKind && optionKind !== "generic" ? { optionKind } : {} }, display: text };
        if (ct === "multiselect") {
          const wanted = text.split(",").map((s) => s.trim()).filter(Boolean);
          const picks = wanted.map((w) => matchOption(w, field.options, "generic").option);
          if (picks.some((p) => !p)) return { error: "Some values have no matching option" };
          return { fill: { kind: "options", options: picks }, display: picks.map((p) => p.label).join(", ") };
        }
        if (field.maxLength && text.length > field.maxLength) return { error: `Your profile value is longer than this field allows (${field.maxLength} characters)` };
        return { fill: { kind: "text", text }, display: text };
      }
      function fromMemory(field, out, ctx, profileKey) {
        if (!ctx.memory || !ctx.memory.length || field.controlType === "file" || field.controlType === "password") return null;
        const m = findMatch(ctx.memory, field, { companyName: ctx.companyName, profileKey });
        if (!m) return null;
        if (m.skip) {
          if (field.required === true) return null;
          return { ...out, status: "OPTIONAL_NOT_FILLED", reason: "You chose to leave this blank before", memoryId: m._id, fromMemory: true };
        }
        const v = m.value;
        if (v === null || v === void 0 || v === "") return null;
        const ct = field.controlType;
        let fill;
        let display;
        if (ct === "checkbox") {
          const checked = v === true || v === "true";
          fill = { kind: "check", checked };
          display = checked ? "Ticked" : "Not ticked";
        } else if (["select", "radio", "combobox"].includes(ct) && field.options?.length) {
          const hit = matchOption(String(v), field.options, "generic");
          if (!hit.option) return null;
          fill = { kind: "option", option: hit.option };
          display = hit.option.label;
        } else if (ct === "multiselect") {
          const picks = String(v).split(",").map((x) => matchOption(x.trim(), field.options || [], "generic").option);
          if (picks.some((x) => !x)) return null;
          fill = { kind: "options", options: picks };
          display = picks.map((x) => x.label).join(", ");
        } else {
          if (field.maxLength && String(v).length > field.maxLength) return null;
          fill = ct === "combobox" ? { kind: "combobox", text: String(v) } : { kind: "text", text: String(v) };
          display = String(v);
        }
        return { ...out, status: null, plan: "FILL", fill, proposedValue: display, reason: "Filled from your earlier answer", memoryId: m._id, fromMemory: true };
      }
      function askAndLearn(field, out, reason) {
        const optional = field.required === false;
        return {
          ...out,
          status: "NEEDS_USER_INPUT",
          learnable: true,
          reason: `${reason} Answer it once${optional ? " (or leave it blank)" : ""} and the bot will remember it for next time.`
        };
      }
      function mapField(field, profile, ctx) {
        const out = base(field);
        if (field.disabled) {
          return { ...out, status: "OPTIONAL_NOT_FILLED", reason: "The field is read-only on the portal" };
        }
        if (!SUPPORTED_CONTROLS.has(field.controlType)) {
          return { ...out, status: "UNSUPPORTED_FIELD", reason: `This kind of control (${field.controlType}) cannot be filled automatically \u2014 fill it in the live browser` };
        }
        const pick = pickEntry(field, ctx.phase, ctx.adapter);
        const learning = Boolean(ctx.memory);
        if (pick.skip) return { ...out, ...blankStatus(field, pick.skip) };
        if (pick.none) {
          if (learning) {
            const remembered = fromMemory(field, out, ctx, null);
            if (remembered) return remembered;
            if (ctx.phase === "REGISTRATION" && field.required === false) return { ...out, ...blankStatus(field, "Unrecognised field \u2014 no matching profile data") };
            return askAndLearn(field, out, "New question \u2014 not in your profile.");
          }
          return { ...out, ...blankStatus(field, "Unrecognised field \u2014 no matching profile data") };
        }
        if (pick.ambiguous) {
          const remembered = learning ? fromMemory(field, out, ctx, null) : null;
          if (remembered) return remembered;
          const amb = { ...out, status: "AMBIGUOUS_MAPPING", confidence: pick.score, reason: `Could mean ${pick.ambiguous.join(" or ")}; not filled to avoid a wrong value` };
          return learning ? { ...amb, learnable: true } : amb;
        }
        const { entry, score } = pick;
        out.profileKey = entry.key;
        out.confidence = score;
        out.group = entry.group || null;
        out.sensitive = Boolean(entry.sensitive);
        out.isDeclaration = Boolean(entry.declaration) || entry.key === "termsAcceptance";
        const notes = ctx.sectionNotes && (ctx.sectionNotes[field.section] || ctx.sectionNotes[field.sectionBase]) || [];
        const resolved = resolve(entry.key, profile, {
          ...ctx,
          instance: field.instance || 0,
          controlType: field.controlType,
          sectionSaysNA: notes.some((n) => NA_INSTRUCTION.test(n))
        });
        if (resolved.valueKind === "secret") {
          return { ...out, status: "NEEDS_USER_INPUT", reason: "You choose or approve the password during registration review", plan: "DECIDE" };
        }
        if (resolved.valueKind === "decision") {
          if (ctx.phase === "APPLICATION" && ctx.autopilot && field.controlType === "checkbox") {
            if (entry.key === "termsAcceptance" && ctx.autopilot.authorizeSubmission) {
              return { ...out, status: null, plan: "FILL", fill: { kind: "check", checked: true }, proposedValue: "Ticked", reason: "Accepted on your behalf (authorised in Settings)" };
            }
            if (["jobAlertsOptIn", "careerUpdatesOptIn"].includes(entry.key)) {
              return { ...out, status: null, plan: "FILL", fill: { kind: "check", checked: false }, proposedValue: "Not ticked", reason: "Marketing opt-ins are left off" };
            }
          }
          return {
            ...out,
            status: "NEEDS_USER_CONFIRMATION",
            reason: resolved.missing,
            plan: "DECIDE",
            declarationText: out.isDeclaration ? [field.label, ...notes].join("\n").slice(0, 2e3) : null
          };
        }
        if (out.isDeclaration) {
          const fmt2 = resolved.value === null ? null : formatForControl({ ...field, profileKey: entry.key }, resolved, ctx);
          if (ctx.autopilot?.authorizeSubmission && fmt2 && fmt2.fill) {
            return {
              ...out,
              status: null,
              plan: "FILL",
              fill: fmt2.fill,
              proposedValue: fmt2.display ? String(fmt2.display) : null,
              declarationText: [field.label, ...notes].join("\n").slice(0, 2e3),
              reason: "Signed on your behalf (authorised in Settings)"
            };
          }
          return {
            ...out,
            status: "NEEDS_USER_CONFIRMATION",
            reason: "Legal declaration \u2014 you must read and approve it",
            requiresConfirmation: true,
            declarationText: [field.label, ...notes].join("\n").slice(0, 2e3),
            proposedValue: fmt2 && fmt2.display ? String(fmt2.display) : null,
            fill: fmt2 && fmt2.fill ? fmt2.fill : null,
            plan: "CONFIRM"
          };
        }
        if (resolved.notApplicable) {
          if (field.required === true) {
            return { ...out, status: "NEEDS_USER_INPUT", reason: `The portal marks this required, but: ${resolved.notApplicable}. Check whether it applies.` };
          }
          return { ...out, status: "OPTIONAL_NOT_FILLED", reason: `Not applicable \u2014 ${resolved.notApplicable}` };
        }
        if (resolved.value === null || resolved.value === void 0) {
          const remembered = learning && !out.group ? fromMemory(field, out, ctx, entry.key) : null;
          if (remembered) return remembered;
          const blank = { ...out, ...blankStatus(field, resolved.missing || "No value in your profile"), noRecord: Boolean(resolved.noRecord) };
          return learning && blank.status === "NEEDS_USER_INPUT" && !out.group ? { ...blank, learnable: true } : blank;
        }
        const fmt = formatForControl({ ...field, profileKey: entry.key }, resolved, ctx);
        if (fmt.error) {
          const remembered = learning ? fromMemory(field, out, ctx, entry.key) : null;
          if (remembered) return remembered;
          const isOption = /option/i.test(fmt.error);
          return { ...out, status: isOption ? "NEEDS_USER_INPUT" : "AMBIGUOUS_MAPPING", reason: fmt.error, proposedValue: valueToString(resolved.value), learnable: learning };
        }
        out.proposedValue = fmt.display !== void 0 && fmt.display !== null ? String(fmt.display) : null;
        out.fill = fmt.fill || null;
        const chosenPortalEmail = Boolean(ctx.autopilot?.portalEmailChosen && ctx.portalEmail && String(resolved.value).toLowerCase() === String(ctx.portalEmail).toLowerCase());
        const emailUnverified = !ctx.autopilot?.fillSensitive && !chosenPortalEmail && ["email", "emailConfirm"].includes(entry.key) && ctx.accountEmail && String(resolved.value).toLowerCase() !== String(ctx.accountEmail).toLowerCase() && !ctx.profileEmailVerified;
        const sensitiveNeedsOk = entry.confirm && !ctx.autopilot?.fillSensitive;
        const confirmReason = fmt.needsConfirmation || resolved.derived || (sensitiveNeedsOk ? "Sensitive personal detail \u2014 confirm before it is entered" : null) || (emailUnverified ? "This email differs from your verified account email \u2014 confirm it" : null);
        if (confirmReason) {
          return { ...out, status: "NEEDS_USER_CONFIRMATION", reason: confirmReason, requiresConfirmation: true, plan: fmt.fill ? "CONFIRM" : "NONE" };
        }
        return { ...out, status: null, plan: "FILL", reason: out.sensitive ? "Filled from your profile (sensitive)" : null };
      }
      function valueToString(v) {
        if (v === null || v === void 0) return null;
        if (typeof v === "object" && v.label) return v.label;
        return String(v);
      }
      function mapFields(fields, profile, ctx) {
        const hasSeparateCallingCode = fields.some((f) => {
          const p = pickEntry(f, ctx.phase, ctx.adapter);
          return p.entry && p.entry.key === "phoneCountryCode";
        });
        const fullCtx = {
          ...ctx,
          hasSeparateCallingCode,
          callingCode: profile?.contact?.phoneCountryCode || null,
          profileEmailVerified: Boolean(profile?.contact?.emailVerified)
        };
        return fields.map((f) => ({ field: f, mapping: mapField(f, profile, fullCtx) }));
      }
      function documentsContext(app, docs, filePathFor) {
        const withPath = (d) => d ? { _id: d._id, label: d.label, originalName: d.originalName, extension: d.extension, mimeType: d.mimeType, filePath: filePathFor(d) } : null;
        return {
          resume: withPath(docs.resume),
          coverLetter: withPath(docs.coverLetter),
          additional: (docs.additional || []).map(withPath).filter(Boolean)
        };
      }
      module.exports = { mapField, mapFields, findCandidates, pickEntry, documentsContext, CONFIDENCE_THRESHOLD };
    }
  });

  // ../backend/services/browser/adapters/genericAdapter.js
  var require_genericAdapter = __commonJS({
    "../backend/services/browser/adapters/genericAdapter.js"(exports, module) {
      module.exports = {
        key: "generic",
        name: "Generic career portal",
        // Is this adapter right for the page? The generic adapter is the fallback.
        matches() {
          return true;
        },
        // Expected date format when a text date field gives no hint. null = ask the user.
        dateFormat: null,
        // Return { key } to force a mapping, { skip: reason } to leave a field
        // alone, or null to let the dictionary decide.
        overrideKey() {
          return null;
        },
        // Buttons
        submitButton: /^(submit( application)?|apply( now)?|send application|finish|complete application)$/i,
        createAccountButton: /^(create (an )?account|register|sign up|create profile)$/i,
        signInButton: /^(sign in|log ?in|login)$/i,
        createAccountLink: /(create (an )?account|register( now)?|sign up|new user|don'?t have an account)/i,
        applyButton: /^(apply( now| for this job)?|start application|i'?m interested)$/i,
        // Leading [^a-z0-9]* allows icon glyphs such as "⊕ Add" or "🗑 Remove".
        addButtons: {
          work: /^[^a-z0-9]*add( another| more)?( work)?( experience| employment)?$/i,
          language: /^[^a-z0-9]*add( another| more)? language/i,
          aircraft: /^[^a-z0-9]*add( another| more)? aircraft/i,
          cadet: /^[^a-z0-9]*add( another| more)? (evaluation|attempt)/i,
          relatives: /^[^a-z0-9]*add( another| more)? relative/i
        },
        removeButton: /^[^a-z0-9]*(remove|delete)( section| this| entry)?$/i,
        // Text that means the portal accepted the application
        confirmationText: [
          /thank you for (applying|your application|your interest)/i,
          /application (has been |was )?(successfully )?(submitted|received)/i,
          /successfully (submitted|applied)/i,
          /we have received your application/i,
          /your application (is|has been) (complete|submitted)/i
        ],
        duplicateApplicationText: [/already applied/i, /already submitted (an|your) application/i, /duplicate application/i],
        accountExistsText: [
          /account (already )?exists/i,
          /already (registered|have an account)/i,
          /email (address )?is already (in use|registered|taken)/i,
          /(account|user|profile) with (this|that|the|your) email( address)? already exists/i
        ],
        registrationSuccessText: [/account (has been |was )?(successfully )?created/i, /registration (was )?successful/i, /welcome[, ]/i],
        pendingApprovalText: [/pending (approval|review)/i, /will be (reviewed|activated) (shortly|by)/i],
        referencePattern: /(reference|application|confirmation|tracking)\s*(number|no\.?|id|#)\s*[:#-]?\s*([A-Z0-9][A-Z0-9-]{3,30})/i
      };
    }
  });

  // ../backend/services/browser/adapters/indigoAdapter.js
  var require_indigoAdapter = __commonJS({
    "../backend/services/browser/adapters/indigoAdapter.js"(exports, module) {
      var generic = require_genericAdapter();
      var { normalizeLabel } = require_normalize();
      module.exports = {
        ...generic,
        key: "indigo",
        name: "IndiGo / InterGlobe Group",
        matches({ host = "", text = "" } = {}) {
          return /(^|\.)(goindigo|interglobe)\./i.test(host) || /interglobe/i.test(text);
        },
        overrideKey(field) {
          const label = normalizeLabel(field.label);
          const section = normalizeLabel(field.sectionBase || field.section || "");
          if (/woman professional/.test(label) && /career break/.test(label)) return { key: "careerBreakRestart" };
          if (/statement of agreement|acknowledg/.test(section) && /aadhaar/.test(label)) return { key: "aadhaarName" };
          if (/^disability status$/.test(label)) return { key: "disabilityStatus" };
          return null;
        },
        // From the reference form: "Remove the work experience section if you do
        // not have relevant work experience information."
        workSectionRemovalInstruction: /remove (this |the )?(work experience )?section/i,
        // From the screenshots: the date pickers use DD/MM/YYYY placeholders, so
        // this is only a fallback when a placeholder is missing.
        dateFormat: "dd/MM/yyyy"
      };
    }
  });

  // ../backend/services/browser/adapters/index.js
  var require_adapters = __commonJS({
    "../backend/services/browser/adapters/index.js"(exports, module) {
      var generic = require_genericAdapter();
      var indigo = require_indigoAdapter();
      var ADAPTERS = { indigo, generic };
      var ORDER = [indigo];
      function resolveAdapter(adapterKey, { host, text } = {}) {
        if (adapterKey && adapterKey !== "auto" && ADAPTERS[adapterKey]) return ADAPTERS[adapterKey];
        return ORDER.find((a) => a.matches({ host, text })) || generic;
      }
      function getAdapter(key) {
        return ADAPTERS[key] || generic;
      }
      module.exports = { resolveAdapter, getAdapter, ADAPTERS };
    }
  });

  // src/engine/engine.js
  var require_engine = __commonJS({
    "src/engine/engine.js"(exports, module) {
      var { inspectPageInBrowser } = require_pageInspector();
      var { finalizeFields } = require_formDetector();
      var { mapFields } = require_fieldMapper();
      var { resolveAdapter } = require_adapters();
      var { matchOption } = require_optionMatcher();
      var memoryMatch = require_memoryMatch();
      var { normalizeLabel, normalizeOption } = require_normalize();
      module.exports = { inspectPageInBrowser, finalizeFields, mapFields, resolveAdapter, matchOption, memoryMatch, normalizeLabel, normalizeOption };
    }
  });

  // src/content/dom.js
  var require_dom = __commonJS({
    "src/content/dom.js"(exports, module) {
      var { matchOption, normalizeOption } = require_engine();
      var PLACEHOLDER = /^(no selection|none selected|select|select one|select an option|choose|choose one|please select|please choose|--+|-|loading\W*|no (results|matches)( found)?)$/i;
      var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      var clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
      var shown = (s) => clean(String(s || "").replace(/[\u200B-\u200D\uFEFF\uE000-\uF8FF]/g, ""));
      var isPlaceholder = (t) => !t || PLACEHOLDER.test(clean(t.replace(/[.…:]+$/, "")));
      function visibleText(el) {
        const clone = el.cloneNode(true);
        clone.querySelectorAll('[aria-hidden="true"],svg,style,script,input,select,textarea,[role="listbox"]').forEach((n) => n.remove());
        return shown(clone.textContent);
      }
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
      var FillError = class extends Error {
      };
      function elsOf(field) {
        return Array.from(document.querySelectorAll(`[data-jm-field="${CSS.escape(field.jmId)}"]`));
      }
      function elOf(field) {
        return elsOf(field)[0] || null;
      }
      function onIndex(field, els) {
        if (field.customRadio === "checked") return els.findIndex((x) => x.getAttribute("aria-checked") === "true");
        if (field.customRadio === "pressed") return els.findIndex((x) => x.getAttribute("aria-pressed") === "true");
        return els.findIndex((x) => x.checked);
      }
      function labelOfRadio(r) {
        const lab = r.id ? document.querySelector(`label[for="${CSS.escape(r.id)}"]`) : r.closest("label");
        return clean(lab && lab.textContent) || r.value;
      }
      function readValue(field) {
        const els = elsOf(field);
        const el = els[0];
        if (!el) return void 0;
        if (field.tagValues) return tagsShown(field, el);
        switch (field.controlType) {
          case "radio": {
            const i = onIndex(field, els);
            if (i < 0) return null;
            const opt = field.options && field.options.length === els.length ? field.options[i] : null;
            return opt ? opt.label : field.customRadio ? visibleText(els[i]) : labelOfRadio(els[i]);
          }
          case "checkbox":
            if (field.customCheck) return el.getAttribute("aria-checked") === "true" ? "true" : "false";
            return el.checked ? "true" : "false";
          case "select":
            return el.selectedIndex >= 0 && el.value !== "" ? clean(el.options[el.selectedIndex].text) : null;
          case "multiselect": {
            if (field.customCheck) {
              const opts = field.options && field.options.length === els.length ? field.options : null;
              const on = els.map((x, i) => x.getAttribute("aria-checked") === "true" ? opts ? opts[i].label : visibleText(x) || x.getAttribute("aria-label") : null).filter(Boolean);
              return on.join(", ") || null;
            }
            return Array.from(el.selectedOptions).map((o) => clean(o.text)).join(", ") || null;
          }
          case "file":
            return el.files && el.files.length ? Array.from(el.files).map((f) => f.name).join(", ") : null;
          case "combobox": {
            if (field.customListbox || el.getAttribute("role") === "listbox") {
              const chosen = el.querySelector('[role="option"][aria-selected="true"]');
              const t2 = chosen ? shown(chosen.getAttribute("aria-label") || chosen.textContent) : "";
              return t2 && !isPlaceholder(t2) ? t2 : null;
            }
            if (el.tagName === "INPUT") {
              const typed = shown(el.value);
              if (typed && !isPlaceholder(typed)) return typed;
              return chosenNextTo(el);
            }
            const inner = el.querySelector('input:not([type="hidden"])');
            let boxText = visibleText(el);
            for (const n of innerLabels(el)) boxText = boxText.replace(clean(n.innerText || n.textContent || ""), " ");
            const t = shown(inner && inner.value || el.getAttribute("aria-valuetext") || boxText);
            return t && !isPlaceholder(t) && !/^\*?$/.test(t) ? t : null;
          }
          case "contenteditable":
            return clean(el.textContent) || null;
          default:
            return el.value === "" || el.value === void 0 ? null : el.value;
        }
      }
      function innerLabels(el) {
        const named = String(el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)).filter((n) => n && n !== el);
        if (named.some((n) => !el.contains(n))) return [];
        return named.length >= 2 ? named.slice(0, -1) : named;
      }
      function isEmpty(field, value) {
        if (value === null || value === void 0 || value === "") return true;
        if (field.controlType === "checkbox") return value !== "true";
        return false;
      }
      function sameText(a, b) {
        const n = (s) => normalizeOption(s).replace(/\s/g, "");
        return n(a) === n(b);
      }
      function showsValue(back, wanted) {
        if (!back || !wanted) return false;
        if (sameText(back, wanted)) return true;
        const n = (s) => normalizeOption(s).replace(/\s/g, "");
        const a = n(back);
        const b = n(wanted);
        return b.length >= 2 && a.includes(b) && a.length <= b.length * 3 + 12;
      }
      function setNative(el, value) {
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        const desc = Object.getOwnPropertyDescriptor(proto, "value");
        if (desc && desc.set) desc.set.call(el, value);
        else el.value = value;
      }
      function fire(el, type) {
        const Ctor = type === "input" ? InputEvent : Event;
        el.dispatchEvent(new Ctor(type, { bubbles: true, cancelable: type !== "change", composed: true }));
      }
      function press(el) {
        const r = el.getBoundingClientRect();
        const opts = { bubbles: true, cancelable: true, composed: true, view: window, button: 0, buttons: 1, clientX: r.left + Math.min(r.width / 2, 20), clientY: r.top + r.height / 2 };
        el.dispatchEvent(new PointerEvent("pointerdown", { ...opts, pointerType: "mouse", isPrimary: true }));
        el.dispatchEvent(new MouseEvent("mousedown", opts));
        if (typeof el.focus === "function") el.focus({ preventScroll: true });
        el.dispatchEvent(new PointerEvent("pointerup", { ...opts, buttons: 0, pointerType: "mouse", isPrimary: true }));
        el.dispatchEvent(new MouseEvent("mouseup", { ...opts, buttons: 0 }));
        el.dispatchEvent(new MouseEvent("click", { ...opts, buttons: 0 }));
      }
      function key(el, k) {
        const code = { ArrowDown: "ArrowDown", Escape: "Escape", Enter: "Enter" }[k] || k;
        el.dispatchEvent(new KeyboardEvent("keydown", { key: k, code, bubbles: true, cancelable: true, composed: true }));
        el.dispatchEvent(new KeyboardEvent("keyup", { key: k, code, bubbles: true, cancelable: true, composed: true }));
      }
      async function fillText(field, el, text) {
        if (field.controlType === "select") return selectOption(field, el, { label: text });
        el.focus({ preventScroll: true });
        setNative(el, text);
        fire(el, "input");
        fire(el, "change");
        el.dispatchEvent(new FocusEvent("blur", { bubbles: false }));
        el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        await sleep(0);
        const back = readValue(field);
        if (!sameText(back, text) && !showsValue(back, text)) throw new FillError(`The site did not keep the value for "${field.label}"`);
        return back;
      }
      async function selectOption(field, el, option) {
        let target = null;
        for (let t = 0; t < 12 && !target; t += 1) {
          const opts = Array.from(el.options);
          target = option.value !== void 0 && option.value !== "" ? opts.find((o) => o.value === option.value && sameText(o.text, option.label)) || null : null;
          if (!target) target = opts.find((o) => sameText(o.text, option.label)) || null;
          if (!target && option.value !== void 0 && option.value !== "") target = opts.find((o) => o.value === option.value) || null;
          if (!target) await sleep(150);
        }
        if (!target) throw new FillError(`Option "${option.label}" is not in the list`);
        el.focus({ preventScroll: true });
        setNative(el, target.value);
        target.selected = true;
        fire(el, "input");
        fire(el, "change");
        el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        const back = readValue(field);
        if (!showsValue(back, option.label) && !showsValue(back, target.text)) throw new FillError(`Option "${option.label}" could not be selected`);
        return back;
      }
      async function chooseRadio(field, option) {
        const els = elsOf(field);
        const opts = field.options || [];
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
          const lab = r.id ? document.querySelector(`label[for="${CSS.escape(r.id)}"]`) : r.closest("label");
          if (lab) press(lab);
          await sleep(60);
        }
        if (!isOn() && field.customRadio) {
          r.click();
          await sleep(60);
        }
        if (!isOn() && !field.customRadio) {
          r.checked = true;
          fire(r, "input");
          fire(r, "change");
        }
        if (!isOn()) throw new FillError(`Choice "${option.label}" could not be made`);
        return readValue(field);
      }
      function setCheck(field, el, checked) {
        if (el.checked !== checked) el.click();
        if (el.checked !== checked) {
          el.checked = checked;
          fire(el, "input");
          fire(el, "change");
        }
        if (el.checked !== checked) throw new FillError(`Checkbox "${field.label}" did not change`);
        return String(checked);
      }
      async function tickSet(field, wanted) {
        const els = elsOf(field);
        const opts = field.options || [];
        const want = new Set(wanted.map((o) => opts.findIndex((x) => x.value === o.value && x.label === o.label)).filter((i) => i >= 0));
        for (let i = 0; i < els.length; i += 1) {
          const on = els[i].getAttribute("aria-checked") === "true";
          if (on !== want.has(i)) {
            press(els[i]);
            await sleep(80);
            if (els[i].getAttribute("aria-checked") === "true" !== want.has(i)) els[i].click();
            await sleep(40);
          }
        }
        const ok = els.every((x, i) => x.getAttribute("aria-checked") === "true" === want.has(i));
        if (!ok) throw new FillError(`The choices for "${field.label}" could not be ticked`);
        return readValue(field);
      }
      async function tickOne(field, el, checked) {
        if (el.getAttribute("aria-checked") === "true" !== checked) {
          press(el);
          await sleep(80);
        }
        if (el.getAttribute("aria-checked") === "true" !== checked) throw new FillError(`Tick box "${field.label}" did not change`);
        return String(checked);
      }
      function selectMany(field, el, options) {
        const wanted = new Set(options.map((o) => o.value));
        for (const o of el.options) o.selected = wanted.has(o.value);
        fire(el, "input");
        fire(el, "change");
        return readValue(field);
      }
      function base64ToBytes(b64) {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
        return out;
      }
      async function attachFile(field, el, doc) {
        if (!doc || !doc.dataBase64) throw new FillError("No resume saved in the extension. Add it on the profile page under Documents");
        const file = new File([base64ToBytes(doc.dataBase64)], doc.name, { type: doc.mimeType || "application/octet-stream", lastModified: Date.now() });
        const dt = new DataTransfer();
        dt.items.add(file);
        el.files = dt.files;
        fire(el, "input");
        fire(el, "change");
        await sleep(500);
        return doc.name;
      }
      function fileShown(field, name) {
        const el = elOf(field);
        if (el && el.files && Array.from(el.files).some((f) => f.name === name)) return true;
        const base = String(name).replace(/\.[^.]+$/, "");
        const text = document.body && document.body.innerText || "";
        return text.includes(name) || base.length >= 4 && text.includes(base);
      }
      var visible = (n) => {
        const r = n.getBoundingClientRect();
        const st = getComputedStyle(n);
        return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none";
      };
      var LIST_BOXES = '[role="listbox"],.select2-results__options,.chosen-results,ul.ui-autocomplete,.dropdown-menu.show,[class*="menu" i][class*="open" i],[class*="-menu"],[class*="MenuList"],[class*="listbox" i]';
      function listBoxes() {
        return Array.from(document.querySelectorAll(LIST_BOXES)).filter((b) => visible(b) && b.getAttribute("aria-expanded") !== "false");
      }
      function snapshot() {
        return { boxes: new Set(listBoxes()), options: new Set(Array.from(document.querySelectorAll('[role="option"]')).filter(visible)) };
      }
      function openListItems(el, before) {
        const prior = before && before.boxes ? before : { boxes: before || /* @__PURE__ */ new Set(), options: /* @__PURE__ */ new Set() };
        const ids = [el, el.querySelector("[aria-controls],[aria-owns]")].filter(Boolean).flatMap((n) => `${n.getAttribute("aria-controls") || ""} ${n.getAttribute("aria-owns") || ""}`.split(/\s+/)).filter(Boolean);
        let boxes = ids.map((id) => document.getElementById(id)).filter(Boolean);
        if (!boxes.length) {
          const now = listBoxes().filter((b) => !b.contains(el));
          const fresh = now.filter((b) => !prior.boxes.has(b));
          boxes = fresh.length ? fresh.slice(-1) : [];
          if (!boxes.length) {
            const appeared = Array.from(document.querySelectorAll('[role="option"]')).filter((o) => visible(o) && !prior.options.has(o));
            if (appeared.length) {
              const seen2 = /* @__PURE__ */ new Set();
              return appeared.map((o) => ({ label: clean(o.getAttribute("aria-label") || o.innerText || o.textContent), value: "", el: o })).filter((x) => x.label && !PLACEHOLDER.test(x.label) && !seen2.has(x.label) && seen2.add(x.label)).map((x) => ({ ...x, value: x.label }));
            }
            boxes = now.slice(-1);
          }
        }
        const seen = /* @__PURE__ */ new Set();
        const out = [];
        for (const box of boxes) {
          let items = Array.from(box.querySelectorAll('[role="option"]'));
          if (!items.length) items = Array.from(box.querySelectorAll('li,[id*="-option-"],[class*="option" i]'));
          for (const o of items) {
            if (!visible(o)) continue;
            const t = clean(o.getAttribute("aria-label") || o.innerText || o.textContent);
            if (!t || seen.has(t) || PLACEHOLDER.test(t)) continue;
            seen.add(t);
            out.push({ label: t, value: t, el: o });
            if (out.length >= 500) break;
          }
        }
        return out;
      }
      async function closeList(el) {
        const open = () => el.getAttribute("aria-expanded") === "true" || el.querySelector('[aria-expanded="true"]') !== null;
        key(el, "Escape");
        await sleep(80);
        if (!open()) return;
        key(document.activeElement || document.body, "Escape");
        await sleep(80);
        if (!open()) return;
        press(el);
        await sleep(80);
      }
      async function probeOptions(field) {
        const el = elOf(field);
        if (!el) return null;
        const optionsBefore = document.querySelectorAll('[role="option"]').length;
        const before = snapshot();
        press(el);
        await sleep(300);
        let items = openListItems(el, before);
        if (!items.length && optionsBefore === 0) {
          key(el.tagName === "INPUT" ? el : el.querySelector("input") || el, "ArrowDown");
          await sleep(250);
          items = openListItems(el, before);
        }
        await closeList(el);
        return items.length ? items.map(({ label, value }) => ({ label, value })) : null;
      }
      async function fillCombobox(field, el, text, optionKind) {
        const input = el.tagName === "INPUT" ? el : el.querySelector('input:not([type="hidden"])');
        if (showsValue(readValue(field), text)) return readValue(field);
        const before = snapshot();
        press(el);
        await sleep(150);
        if (input && !input.readOnly) {
          setNative(input, text);
          fire(input, "input");
          await sleep(250);
        }
        let pick = null;
        for (let t = 0; t < 20 && !pick; t += 1) {
          const items = openListItems(el, before);
          pick = items.find((i) => sameText(i.label, text)) || null;
          if (!pick && items.length) {
            const m = matchOption(text, items, optionKind || "generic");
            if (m.option) pick = items.find((i) => i.label === m.option.label) || null;
            if (!pick && t > 4) break;
          }
          if (!pick) await sleep(120);
        }
        if (!pick) {
          await closeList(el);
          throw new FillError(`No "${text}" choice appeared in the list`);
        }
        pick.el.scrollIntoView({ block: "nearest" });
        press(pick.el);
        await sleep(150);
        let back = readValue(field);
        for (let t = 0; t < 6 && !(showsValue(back, text) || showsValue(back, pick.label)); t += 1) {
          await sleep(100);
          back = readValue(field);
        }
        if (!back || !showsValue(back, text) && !showsValue(back, pick.label)) {
          await closeList(el);
          throw new FillError(`"${text}" could not be chosen`);
        }
        return back;
      }
      function isTagBox(field) {
        const el = elOf(field);
        if (!el || !["combobox", "text"].includes(field.controlType)) return false;
        const input = el.tagName === "INPUT" ? el : el.querySelector('input:not([type="hidden"])');
        if (!input) return false;
        return field.controlType === "combobox" || input.getAttribute("role") === "combobox" || input.hasAttribute("aria-autocomplete") || input.hasAttribute("list") || input.hasAttribute("aria-controls");
      }
      function tagScope(input) {
        let cur = input.parentElement;
        for (let i = 0; cur && i < 8 && cur !== document.body; i += 1, cur = cur.parentElement) {
          if (cur.querySelector('h1,h2,h3,h4,h5,h6,[role="heading"],legend')) return cur;
        }
        return input.parentElement && input.parentElement.parentElement && input.parentElement.parentElement.parentElement || input.parentElement || input;
      }
      function scopeText(scope) {
        let t = scope.innerText || "";
        for (const lb of scope.querySelectorAll('[role="listbox"]')) if (lb.innerText) t = t.split(lb.innerText).join(" ");
        return normalizeOption(t);
      }
      var wordIn = (text, v) => {
        const w = normalizeOption(v);
        if (!w) return false;
        return new RegExp(`(^|[^a-z0-9+#])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9+#])`).test(text);
      };
      function tagsShown(field, el) {
        const input = el.tagName === "INPUT" ? el : el.querySelector('input:not([type="hidden"])') || el;
        const text = scopeText(tagScope(input));
        return field.tagValues.filter((v) => wordIn(text, v)).join(", ");
      }
      async function fillTags(field, el, values) {
        const input = el.tagName === "INPUT" || el.tagName === "TEXTAREA" ? el : el.querySelector('input:not([type="hidden"]),textarea');
        if (!input) throw new FillError("No box to type the values into");
        field.tagValues = values.slice();
        const scope = tagScope(input);
        let listSeen = false;
        for (const value of values.slice(0, 25)) {
          const had = scopeText(scope);
          if (wordIn(had, value)) continue;
          const before = snapshot();
          input.focus();
          setNative(input, value);
          fire(input, "input");
          input.dispatchEvent(new KeyboardEvent("keyup", { key: value.slice(-1), bubbles: true }));
          let pick = null;
          let items = [];
          for (let t = 0; t < 14 && !pick; t += 1) {
            await sleep(120);
            items = openListItems(input, before).filter((i) => i.el !== input);
            if (items.length) listSeen = true;
            pick = items.find((i) => sameText(i.label, value)) || null;
            if (!pick && items.length) {
              const m = matchOption(value, items, "generic");
              if (m.option) pick = items.find((i) => i.label === m.option.label) || null;
            }
          }
          if (pick) press(pick.el);
          else if (!items.length && !listSeen) key(input, "Enter");
          await sleep(250);
          if (input.value) {
            setNative(input, "");
            fire(input, "input");
          }
        }
        await closeList(input).catch(() => null);
        input.blur();
        return tagsShown(field, el);
      }
      async function fillField(field, fill, docs) {
        const el = elOf(field);
        if (!el) throw new FillError("The field is no longer on the page");
        switch (fill.kind) {
          case "text":
            if (field.controlType === "combobox") return fillCombobox(field, el, fill.text, fill.optionKind);
            return fillText(field, el, fill.text);
          case "option":
            if (field.controlType === "select" || field.controlType === "multiselect") return selectOption(field, el, fill.option);
            if (field.controlType === "radio") return chooseRadio(field, fill.option);
            if (field.controlType === "radio") return chooseRadio(field, fill.option);
            if (field.controlType === "combobox") return fillCombobox(field, el, fill.option.label, fill.optionKind);
            throw new FillError("Unsupported choice control");
          case "options":
            if (field.customCheck) return tickSet(field, fill.options);
            return selectMany(field, el, fill.options);
          case "check":
            if (field.customCheck) return tickOne(field, el, Boolean(fill.checked));
            return setCheck(field, el, Boolean(fill.checked));
          case "combobox":
            return fillCombobox(field, el, fill.text, fill.optionKind);
          case "tags":
            return fillTags(field, el, fill.values);
          case "file":
            return attachFile(field, el, docs && docs[fill.documentId]);
          default:
            throw new FillError(`Cannot fill this kind of field (${fill.kind})`);
        }
      }
      function markTarget(field) {
        const els = elsOf(field);
        const el = els[0];
        if (!el) return null;
        if (field.controlType === "radio" || field.controlType === "multiselect" && field.customCheck) {
          if (field.customRadio === "pressed") return el.parentElement;
          const around = () => {
            const last = els[els.length - 1];
            let box = el.parentElement;
            while (box && !box.contains(last)) box = box.parentElement;
            while (box && box.parentElement && /^(inline|contents)$/.test(getComputedStyle(box).display)) box = box.parentElement;
            return box || el.parentElement;
          };
          if (field.customRadio || field.customCheck) return around();
          const named = el.closest('[role="radiogroup"],fieldset,.form-group,.field,.form-field,.form-row');
          if (named) return named;
          return els.length > 1 ? around() : el.parentElement;
        }
        if (field.controlType === "checkbox" && field.customCheck) {
          const lab2 = el.closest("label");
          return lab2 && visible(lab2) ? lab2 : el.parentElement || el;
        }
        if (field.controlType === "combobox" && el.tagName === "INPUT") {
          let box = el;
          let cur2 = el.parentElement;
          for (let i = 0; cur2 && i < 4; i += 1, cur2 = cur2.parentElement) {
            if (cur2.querySelector("label,legend") || cur2.querySelectorAll('input:not([type="hidden"]),select,textarea').length > 1) break;
            if (visible(cur2)) box = cur2;
          }
          if (visible(box)) return box;
        }
        if (visible(el) && !["checkbox", "file"].includes(field.controlType)) return el;
        if (el.tagName === "SELECT") {
          const host = [el.nextElementSibling, el.parentElement].find((x) => x && visible(x) && x.tagName !== "FORM" && x.tagName !== "BODY");
          if (host) return host;
        }
        const lab = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : el.closest("label");
        if (["checkbox", "file"].includes(field.controlType)) {
          const box = el.closest(".form-group,.field,.form-field,.form-row");
          if (box && visible(box)) return box;
          if (lab && visible(lab)) return lab;
          if (field.controlType === "file") {
            let cur2 = el.parentElement;
            for (let i = 0; cur2 && i < 3; i += 1, cur2 = cur2.parentElement) if (visible(cur2)) return cur2;
          }
        }
        if (lab && visible(lab)) return lab;
        let cur = el.parentElement;
        for (let i = 0; cur && i < 3; i += 1, cur = cur.parentElement) if (visible(cur)) return cur;
        return null;
      }
      module.exports = { isTagBox, readValue, isEmpty, fillField, probeOptions, markTarget, elOf, sameText, showsValue, fileShown, sleep, press, FillError, isShown: (n) => visible(n) };
    }
  });

  // src/content/bar.js
  var require_bar = __commonJS({
    "src/content/bar.js"(exports, module) {
      var CSS_TEXT = `
:host { all: initial; }
.bar { position: fixed; right: 16px; bottom: 16px; z-index: 2147483646; width: 340px; box-sizing: border-box;
  font: 13px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #1c2024; background: #fff;
  border: 1px solid #d9dde3; border-radius: 12px; box-shadow: 0 10px 30px rgba(15, 23, 42, .18); overflow: hidden; }
.head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: #0f172a; color: #fff; }
.logo { width: 20px; height: 20px; border-radius: 5px; background: #22c55e; color: #0f172a; font-weight: 800; font-size: 11px;
  display: grid; place-items: center; letter-spacing: -.5px; }
.title { font-weight: 650; flex: 1; }
.icon { all: unset; cursor: pointer; color: #cbd5e1; padding: 2px 6px; border-radius: 6px; font-size: 14px; }
.icon:hover { background: rgba(255,255,255,.12); color: #fff; }
.body { padding: 10px 12px 12px; }
.counts { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; margin-bottom: 10px; }
.chip { display: flex; align-items: center; gap: 7px; padding: 6px 8px; border-radius: 8px; background: #f6f7f9; font-variant-numeric: tabular-nums; }
.chip b { font-size: 15px; }
.dot { width: 10px; height: 10px; border-radius: 3px; flex: none; }
.req { background: #e5484d; } .opt { background: #f5b400; } .bot { background: #30a46c; } .user { background: #3b82f6; } .ai { background: #8b5cf6; }
.resume { grid-column: 1 / -1; font-variant-numeric: normal; }
.resume[data-s="attached"] { background: #e9f8ef; color: #18794e; } .resume[data-s="check"] { background: #fff7e0; color: #8a5a00; }
.resume[data-s="not-found"], .resume[data-s="no-resume"], .resume[data-s="wrong-type"] { background: #fdecec; color: #b42318; }
.resume[hidden] { display: none; }
.btns { display: flex; flex-direction: column; gap: 6px; }
.row { display: flex; gap: 6px; }
button.b { all: unset; box-sizing: border-box; cursor: pointer; text-align: center; padding: 8px 10px; border-radius: 8px;
  font-weight: 600; border: 1px solid #d9dde3; background: #fff; color: #1c2024; flex: 1; }
button.b:hover { background: #f1f3f5; }
button.b.primary { background: #2563eb; border-color: #2563eb; color: #fff; }
button.b.primary:hover { background: #1d4ed8; }
button.b:disabled { opacity: .55; cursor: default; }
.msg { margin-top: 10px; padding: 8px 10px; border-radius: 8px; background: #f6f7f9; color: #3a4049; }
.msg.ok { background: #e9f8ef; color: #18794e; } .msg.warn { background: #fff7e0; color: #8a5a00; } .msg.err { background: #fdecec; color: #b42318; } .msg.ai { background: #f3efff; color: #5b21b6; }
.msg:empty { display: none; }
.foot { margin-top: 10px; color: #6b7280; font-size: 12px; }
.mini .body { display: none; }
`;
      function createBar2({ onStart, onStore, onNext, onClose }) {
        const host = document.createElement("jm-bar");
        host.setAttribute("data-jm-ui", "1");
        const root = host.attachShadow({ mode: "open" });
        try {
          const sheet = new CSSStyleSheet();
          sheet.replaceSync(CSS_TEXT);
          root.adoptedStyleSheets = [sheet];
        } catch {
          const st = document.createElement("style");
          st.textContent = CSS_TEXT;
          root.appendChild(st);
        }
        root.innerHTML += `
  <div class="bar" part="bar">
    <div class="head"><div class="logo">JM</div><div class="title">Job Maxxxing</div>
      <button class="icon" data-a="min" title="Minimise">\u2013</button><button class="icon" data-a="close" title="Close">\xD7</button></div>
    <div class="body">
      <div class="counts">
        <div class="chip"><span class="dot bot"></span><span><b data-c="filled">0</b> filled</span></div>
        <div class="chip"><span class="dot ai"></span><span><b data-c="ai">0</b> chosen by AI</span></div>
        <div class="chip"><span class="dot req"></span><span><b data-c="required">0</b> required, empty</span></div>
        <div class="chip"><span class="dot opt"></span><span><b data-c="optional">0</b> optional, empty</span></div>
        <div class="chip"><span class="dot user"></span><span><b data-c="user">0</b> by you</span></div>
        <div class="chip resume" data-resume hidden></div>
      </div>
      <div class="btns">
        <div class="row"><button class="b" data-a="next">Next to check</button><button class="b" data-a="start">Fill again</button></div>
        <button class="b primary" data-a="store">Store new field values to memory</button>
      </div>
      <div class="msg" data-m></div>
      <div class="foot">Violet answers were chosen by AI: check them. New fields that appear when you open a section or press Add are filled too. Tick declarations yourself, then press the site's Submit button.</div>
    </div>
  </div>`;
        const $ = (s) => root.querySelector(s);
        const bar = $(".bar");
        root.addEventListener("click", (e) => {
          if (!e.isTrusted) return;
          const a = e.target.closest("[data-a]");
          if (!a) return;
          const act = a.getAttribute("data-a");
          if (act === "min") bar.classList.toggle("mini");
          else if (act === "close") onClose();
          else if (act === "start") onStart();
          else if (act === "store") onStore();
          else if (act === "next") onNext();
        });
        document.documentElement.appendChild(host);
        return {
          host,
          setCounts(c) {
            for (const k of ["filled", "ai", "required", "user", "optional"]) $(`[data-c="${k}"]`).textContent = String(c[k] || 0);
          },
          setResume(status) {
            const el = $("[data-resume]");
            const text = {
              attached: "Resume attached",
              check: "Resume handed to the upload box: check it",
              "not-found": "Resume not attached: upload it yourself",
              "no-resume": "No resume saved in the extension",
              "wrong-type": "Upload box does not take your resume\u2019s file type"
            }[status];
            el.hidden = !text;
            el.setAttribute("data-s", status || "");
            el.textContent = text ? `${status === "attached" ? "\u2713" : "!"}  ${text}` : "";
          },
          message(text, tone = "") {
            const m = $("[data-m]");
            m.className = `msg ${tone}`;
            m.textContent = text || "";
          },
          busy(on) {
            root.querySelectorAll("button.b").forEach((b) => {
              b.disabled = on;
            });
          },
          remove() {
            host.remove();
          }
        };
      }
      module.exports = { createBar: createBar2 };
    }
  });

  // src/shared/company.js
  var require_company = __commonJS({
    "src/shared/company.js"(exports, module) {
      var ATS_HOSTS = /(myworkdayjobs|workday|greenhouse|lever|ashbyhq|smartrecruiters|workable|icims|taleo|successfactors|sapsf|oraclecloud|jobvite|bamboohr|recruitee|teamtailor|zohorecruit|freshteam|darwinbox|keka|naukri|linkedin|indeed|wellfound|instahyre|internshala|unstop|superset)/i;
      var GENERIC_NAMES = /^(careers?|jobs?|apply|workday|greenhouse|lever|linkedin|indeed|home|sign in|login|job application|application)$/i;
      var SKIP_LABELS = /* @__PURE__ */ new Set(["www", "jobs", "job", "careers", "career", "apply", "boards", "job-boards", "recruiting", "hire", "talent", "portal", "portalcareer", "app", "m"]);
      var PUBLIC_SUFFIX = /* @__PURE__ */ new Set(["com", "in", "co", "org", "net", "io", "ai", "uk", "us", "de", "jp", "sg", "au", "ca", "eu", "gov", "edu", "ac", "tech", "dev", "app"]);
      var titleCase = (s) => s.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim();
      function fromUrl(href) {
        let url;
        try {
          url = new URL(href);
        } catch {
          return null;
        }
        const host = url.hostname.toLowerCase();
        if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host === "localhost") return null;
        const path = url.pathname.split("/").filter(Boolean);
        const q = url.searchParams;
        if (/myworkdayjobs\.com$/.test(host)) return titleCase(host.split(".")[0]);
        if (/(greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|recruitee\.com|wellfound\.com)$/.test(host) && path[0] && !/^(embed|jobs?|o|apply)$/.test(path[0])) return titleCase(path[0]);
        if (/successfactors\.(com|eu)$|sapsf\./.test(host) && q.get("company")) return titleCase(q.get("company").replace(/(P\d*|T\d*)$/, ""));
        if (/\.icims\.com$/.test(host)) return titleCase(host.split(".")[0].replace(/^(careers?|jobs?)-/, ""));
        if (ATS_HOSTS.test(host)) return null;
        const labels = host.split(".").filter((l) => !SKIP_LABELS.has(l));
        while (labels.length > 1 && PUBLIC_SUFFIX.has(labels[labels.length - 1])) labels.pop();
        const name = labels[labels.length - 1];
        return name ? titleCase(name) : null;
      }
      function companyFromPage2(doc, href, adapter) {
        if (adapter && adapter.key === "indigo") return "IndiGo";
        const meta = doc.querySelector('meta[property="og:site_name"],meta[name="application-name"]');
        const site = meta && (meta.getAttribute("content") || "").trim();
        if (site && site.length <= 40 && !GENERIC_NAMES.test(site) && !ATS_HOSTS.test(site)) return site;
        return fromUrl(href);
      }
      module.exports = { companyFromPage: companyFromPage2, fromUrl };
    }
  });

  // src/shared/memoryStore.js
  var require_memoryStore = __commonJS({
    "src/shared/memoryStore.js"(exports, module) {
      var { labelKey, tokensOf, scopeFor } = require_memoryMatch();
      var { normalizeLabel } = require_normalize();
      var CONSENT_RE2 = /\b(declar\w*|i agree|agree to|accept\w*|consent\w*|certif\w*|acknowledg\w*|terms|privacy|authori[sz]\w*|undertak\w*|attest\w*|signature)\b/i;
      var SECRET_RE2 = /\b(password|passcode|otp|one[- ]time|captcha|verification code|security code|pin code for login|cvv|card number)\b/i;
      var NOT_REMEMBERED_KEYS = /* @__PURE__ */ new Set(["password", "passwordConfirm", "profileVisibility", "jobAlertsOptIn", "careerUpdatesOptIn", "termsAcceptance", "typedSignature"]);
      var MAX_VALUE = 5e3;
      function newId() {
        if (globalThis.crypto && globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
        return `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      }
      function makeEntry({ label, sectionBase, profileKey, controlType, value, companyName, host }, now = (/* @__PURE__ */ new Date()).toISOString()) {
        return {
          id: newId(),
          kind: "FIELD",
          label: String(label).slice(0, 300),
          labelKey: labelKey(label),
          tokens: tokensOf(label),
          sectionKey: normalizeLabel(sectionBase || ""),
          profileKey: profileKey || null,
          controlType,
          value: String(value).slice(0, MAX_VALUE),
          skip: false,
          companyScope: scopeFor(label, companyName),
          sourceCompany: companyName || null,
          sourceHost: host || null,
          createdAt: now,
          updatedAt: now,
          lastUsedAt: null,
          timesUsed: 0
        };
      }
      function sameQuestion(a, b) {
        if ((a.companyScope || null) !== (b.companyScope || null)) return false;
        if (a.profileKey && b.profileKey) return a.profileKey === b.profileKey;
        return a.labelKey === b.labelKey;
      }
      function upsertAll(memory, incoming, now = (/* @__PURE__ */ new Date()).toISOString()) {
        const next = [...memory || []];
        let added = 0;
        let updated = 0;
        for (const raw of incoming || []) {
          const entry = makeEntry(raw, now);
          const i = next.findIndex((m) => m.kind === "FIELD" && sameQuestion(m, entry));
          if (i >= 0) {
            if (next[i].value !== entry.value || next[i].label !== entry.label) updated += 1;
            next[i] = { ...next[i], ...entry, id: next[i].id, createdAt: next[i].createdAt, timesUsed: next[i].timesUsed || 0, lastUsedAt: next[i].lastUsedAt || null };
          } else {
            next.push(entry);
            added += 1;
          }
        }
        return { memory: next, added, updated };
      }
      function markUsed(memory, ids, now = (/* @__PURE__ */ new Date()).toISOString()) {
        const used = new Set(ids || []);
        if (!used.size) return memory;
        return (memory || []).map((m) => used.has(m.id) ? { ...m, timesUsed: (m.timesUsed || 0) + 1, lastUsedAt: now } : m);
      }
      function forMatching2(memory) {
        return (memory || []).map((m) => ({ ...m, _id: m.id }));
      }
      function storable2({ label, controlType, profileKey, isDeclaration, group }) {
        if (["password", "file"].includes(controlType)) return false;
        if (isDeclaration || group) return false;
        if (profileKey && NOT_REMEMBERED_KEYS.has(profileKey)) return false;
        if (SECRET_RE2.test(label || "")) return false;
        if (controlType === "checkbox" && CONSENT_RE2.test(label || "")) return false;
        return true;
      }
      module.exports = { makeEntry, upsertAll, markUsed, forMatching: forMatching2, storable: storable2, sameQuestion, CONSENT_RE: CONSENT_RE2, SECRET_RE: SECRET_RE2, NOT_REMEMBERED_KEYS };
    }
  });

  // src/content/resumeUpload.js
  var require_resumeUpload = __commonJS({
    "src/content/resumeUpload.js"(exports, module) {
      var dom2 = require_dom();
      var RESUME_RE = /resume|\bcv\b|curriculum vitae|bio-?data/i;
      var NOT_RESUME_RE = /cover|photo|picture|image|avatar|selfie|certificate|transcript|mark ?sheet|id proof|aadhaar|pan card|passport|signature|logo/i;
      var TRIGGER_RE = /^(upload|attach|add|select|choose|browse|import)\b.{0,30}\b(resume|cv|files?|documents?)\b|\b(resume|cv)\b.{0,20}\b(upload|attach)|^(upload|attach|browse|select files?|choose files?|upload (a )?file|attach (a )?file)$/i;
      var NOT_TRIGGER_RE = /linkedin|indeed|google ?drive|dropbox|one ?drive|box\.com|paste|parse|auto-?fill|apply with|use my last|remove|delete|replace|view|download|cover|photo|picture|submit|apply now|send|next|continue|save (and|&)|review|sign|log ?in|register/i;
      var DROP_RE = /drag\s*(and|&|'?n'?)?\s*drop|drop (your |a |the )?(file|resume|cv)s?\b|drop files? here|drag (a |your |the )?(files?|resume|cv)\b.{0,12}\bhere/i;
      var CONFIRM_RE = /^(upload|attach|ok|done|save|confirm|use this file|upload (the )?file|attach (the )?file|upload resume|attach resume)$/i;
      var FRAME_CONFIRM_RE = /^(upload|insert|select|done|ok|attach|open|add|upload (\d+ )?files?)$/i;
      var DIALOG_SEL = '[role="dialog"],[role="alertdialog"],[aria-modal="true"],dialog,.modal,.dialog,.popup,.overlay,.picker-dialog,[class*="modal" i],[class*="dialog" i]';
      var clean = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
      var visible = (n) => {
        if (!n || !n.isConnected) return false;
        const r = n.getBoundingClientRect();
        const st = getComputedStyle(n);
        return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none";
      };
      function base64ToBytes(b64) {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
        return out;
      }
      function makeFile(doc) {
        return new File([base64ToBytes(doc.dataBase64)], doc.name, { type: doc.mimeType || "application/octet-stream", lastModified: Date.now() });
      }
      function fileInputs(root = document) {
        const out = [];
        const walk = (node) => {
          node.querySelectorAll('input[type="file"]').forEach((i) => out.push(i));
          node.querySelectorAll("*").forEach((el) => {
            if (el.shadowRoot) walk(el.shadowRoot);
          });
        };
        walk(root);
        return out.filter((i) => !i.disabled);
      }
      function ownWords(el) {
        const parts = [el.getAttribute("aria-label"), el.getAttribute("title"), el.name, el.id, el.getAttribute("data-automation-id"), el.getAttribute("data-testid"), el.getAttribute("data-qa"), el.className && String(el.className)];
        if (el.id) {
          const lab = (el.getRootNode() || document).querySelector(`label[for="${CSS.escape(el.id)}"]`);
          if (lab) parts.push(lab.textContent);
        }
        const wrap = el.closest("label");
        if (wrap) parts.push(wrap.textContent);
        const lb = el.getAttribute("aria-labelledby");
        if (lb) lb.split(/\s+/).forEach((id) => parts.push((document.getElementById(id) || {}).textContent));
        return clean(parts.filter(Boolean).join(" "));
      }
      function surroundings(el) {
        const bits = [];
        let cur = el.parentElement || el.getRootNode() && el.getRootNode().host;
        for (let i = 0; cur && i < 6; i += 1) {
          const t = clean(cur.innerText || cur.textContent);
          if (t && t.length <= 500) {
            bits.push(t);
            break;
          }
          cur = cur.parentElement || cur.getRootNode() && cur.getRootNode().host;
        }
        const all = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6,legend,[role="heading"]'));
        const anchor = el.isConnected && el.getRootNode() === document ? el : el.getRootNode().host || el;
        let heading = null;
        for (const h of all) if (h.compareDocumentPosition(anchor) & Node.DOCUMENT_POSITION_FOLLOWING) heading = h;
        if (heading) bits.push(clean(heading.textContent));
        return bits.join(" | ");
      }
      function scoreInput(input, count) {
        const own = ownWords(input);
        const near = surroundings(input);
        const accept = (input.getAttribute("accept") || "").toLowerCase();
        let s = 0;
        if (RESUME_RE.test(own)) s += 4;
        else if (RESUME_RE.test(near)) s += 2;
        if (NOT_RESUME_RE.test(own)) s -= 6;
        else if (NOT_RESUME_RE.test(near) && !RESUME_RE.test(near)) s -= 3;
        if (accept && !/pdf|doc|rtf|txt|\*|application/.test(accept)) s -= 6;
        if (count === 1) s += 1;
        return s;
      }
      function acceptOk(input, doc) {
        const accept = (input.getAttribute("accept") || "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
        if (!accept.length) return true;
        const ext = `.${String(doc.name).split(".").pop().toLowerCase()}`;
        const mime = (doc.mimeType || "").toLowerCase();
        return accept.some((a) => a === "*" || a === "*/*" || a === ext || a === mime || a.endsWith("/*") && mime.startsWith(a.slice(0, -1)));
      }
      var baseline = "";
      var pageText = () => document.body && document.body.innerText || "";
      var countOf = (text, word) => word ? text.split(word).length - 1 : 0;
      function pageShows(name) {
        const base = String(name).replace(/\.[^.]+$/, "");
        const text = pageText();
        if (countOf(text, name) > countOf(baseline, name)) return true;
        return base.length >= 4 && countOf(text, base) > countOf(baseline, base);
      }
      var holds = (input, name) => Boolean(input && input.isConnected && input.files && Array.from(input.files).some((f) => f.name === name));
      function usable(input) {
        const dlg = input.closest(DIALOG_SEL);
        return !dlg || visible(dlg);
      }
      async function waitFor(fn, ms) {
        const end = Date.now() + ms;
        for (; ; ) {
          if (fn()) return true;
          if (Date.now() > end) return false;
          await dom2.sleep(150);
        }
      }
      function give(input, file) {
        const dt = new DataTransfer();
        dt.items.add(file);
        input.files = dt.files;
        input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
        input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
      }
      function sendsApplication(el) {
        const form = el.form || el.closest && el.closest("form");
        if (!form) return false;
        const tag = el.tagName;
        const type = (el.getAttribute("type") || (tag === "BUTTON" ? "submit" : "")).toLowerCase();
        if (!(tag === "BUTTON" || tag === "INPUT") || type !== "submit") return false;
        const others = form.querySelectorAll('input:not([type="hidden"]):not([type="file"]):not([type="submit"]):not([type="button"]),select,textarea').length;
        return others > 3;
      }
      function leavesPage(el) {
        if (el.tagName !== "A") return false;
        const href = el.getAttribute("href") || "";
        return Boolean(href) && !/^(#|javascript:)/i.test(href) && el.getAttribute("target") !== "_self" && !el.hasAttribute("role");
      }
      function clickables(root = document) {
        return Array.from(root.querySelectorAll('button,a,[role="button"],label,input[type="button"],span[tabindex],div[tabindex]')).filter(visible);
      }
      function textOf(el) {
        return clean(el.tagName === "INPUT" ? el.value : el.innerText || el.textContent || el.getAttribute("aria-label") || el.getAttribute("title"));
      }
      function findTriggers() {
        const out = [];
        for (const el of clickables()) {
          const own = clean(`${textOf(el)} ${el.getAttribute("aria-label") || ""} ${el.getAttribute("title") || ""}`);
          if (!own || own.length > 80 || NOT_TRIGGER_RE.test(own) || !TRIGGER_RE.test(own)) continue;
          if (sendsApplication(el) || leavesPage(el)) continue;
          if (el.tagName === "LABEL" && el.htmlFor) continue;
          const near = surroundings(el);
          let s = RESUME_RE.test(own) ? 4 : RESUME_RE.test(near) ? 2 : 0;
          if (NOT_RESUME_RE.test(own) || NOT_RESUME_RE.test(near) && !RESUME_RE.test(near)) s -= 5;
          if (s > 0) out.push({ el, s });
        }
        return out.sort((a, b) => b.s - a.s).map((x) => x.el);
      }
      function findDropZone() {
        const zones = Array.from(document.querySelectorAll("div,section,label,span,p,li")).filter((el) => visible(el) && DROP_RE.test(clean(el.innerText || "")) && clean(el.innerText || "").length < 300).filter((el, _, all) => !all.some((o) => o !== el && el.contains(o)));
        const scored = zones.map((z) => {
          const near = surroundings(z);
          const s = RESUME_RE.test(near) ? 2 : zones.length === 1 ? 1 : 0;
          return { z, s: NOT_RESUME_RE.test(near) && !RESUME_RE.test(near) ? -1 : s };
        }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
        return scored.length ? scored[0].z : null;
      }
      function drop(el, file) {
        const dt = new DataTransfer();
        dt.items.add(file);
        for (const type of ["dragenter", "dragover", "drop"]) {
          el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: dt }));
        }
      }
      function pageMentionsResume() {
        const t = clean(document.body && document.body.innerText || "");
        return RESUME_RE.test(t) && /upload|attach|browse|drag|drop|choose file|select file/i.test(t);
      }
      function confirmButton(near) {
        const dialog = near.closest(DIALOG_SEL) || near.getRootNode() && near.getRootNode().host && near.getRootNode().host.closest(DIALOG_SEL);
        const scope = dialog || (near.form && near.form.querySelectorAll('input:not([type="hidden"]):not([type="file"]),select,textarea').length <= 3 ? near.form : null);
        if (!scope) return null;
        return clickables(scope).find((b) => CONFIRM_RE.test(textOf(b)) && !sendsApplication(b) && !leavesPage(b)) || null;
      }
      async function settle(input, doc, file, how, alreadyGiven) {
        if (!acceptOk(input, doc)) return { status: "wrong-type", detail: input.getAttribute("accept") };
        if (!alreadyGiven) give(input, file);
        const btn = confirmButton(input);
        if (btn) {
          await dom2.sleep(300);
          if (btn.disabled || btn.getAttribute("aria-disabled") === "true") await waitFor(() => !btn.disabled && btn.getAttribute("aria-disabled") !== "true", 3e3);
          dom2.press(btn);
          if (await waitFor(() => pageShows(doc.name), 6e3)) return { status: "attached", how: `${how} + its upload button` };
          return { status: "check", how };
        }
        if (await waitFor(() => pageShows(doc.name), 2e3)) return { status: "attached", how };
        if (holds(input, doc.name)) return { status: "attached", how };
        return { status: "check", how };
      }
      var BROWSE_RE = /^(browse|browse files|select (a )?files?( from (your|my) (device|computer))?|choose (a )?files?|upload from (your |my )?(device|computer)|select from (your |my )?(device|computer))$/i;
      var DEVICE_RE = /\b(computer|device|desktop|hard drive|my files|local|this (pc|phone)|files? on)\b|^(upload|browse|choose|select)( (a|your))?( new)? (file|document|resume|cv)s?$|^upload$/i;
      var NOT_DEVICE_RE = /drive|dropbox|one ?drive|box\.com|icloud|linkedin|indeed|url|link|profile|paste|camera|photo|remove|delete|view|download/i;
      var MENU_SEL = '[role="menu"],[role="listbox"],[role="dialog"] [role="list"],.menu,[class*="menu" i]';
      var MENU_ITEM_SEL = '[role="menuitem"],[role="menuitemradio"],[role="option"],[role="button"],button,li,a';
      var openMenus = () => Array.from(document.querySelectorAll(MENU_SEL)).filter(visible);
      function deviceItem(menu) {
        const items = Array.from(menu.querySelectorAll(MENU_ITEM_SEL)).filter(visible);
        const named = (i) => clean(`${textOf(i)} ${i.getAttribute("aria-label") || ""}`);
        return items.find((i) => DEVICE_RE.test(named(i)) && !NOT_DEVICE_RE.test(named(i)) && !leavesPage(i)) || null;
      }
      var originPath = (src) => {
        try {
          const u = new URL(src, location.href);
          return `${u.origin}${u.pathname}`.slice(0, 120);
        } catch {
          return String(src || "").slice(0, 60);
        }
      };
      var openDialogs = () => Array.from(document.querySelectorAll(DIALOG_SEL)).filter(visible);
      var newFrames = (before) => Array.from(document.querySelectorAll("iframe")).filter((f) => {
        if (before.has(f)) return false;
        const r = f.getBoundingClientRect();
        return r.width > 150 && r.height > 100 || r.width > 0 && Boolean(f.closest(DIALOG_SEL));
      });
      var browseIn = (scope) => clickables(scope).find((b) => BROWSE_RE.test(textOf(b)) || BROWSE_RE.test(clean(b.getAttribute("aria-label") || "")));
      var dropIn = (scope) => Array.from(scope.querySelectorAll("div,section,label,span,p,li")).filter((el) => visible(el) && DROP_RE.test(clean(el.innerText || "")) && clean(el.innerText || "").length < 300).filter((el, _, all) => !all.some((o) => o !== el && el.contains(o)))[0] || null;
      var confirmIn = (scope, not) => clickables(scope).find(
        (b) => b !== not && !b.closest('[role="tab"],[role="tablist"]') && CONFIRM_RE.test(textOf(b)) && !b.disabled && b.getAttribute("aria-disabled") !== "true" && !sendsApplication(b) && !leavesPage(b)
      ) || null;
      async function attachResume2(doc, { arm, disarm, alreadyIn, inFrames } = {}) {
        const trace = [];
        const done = (r) => ({ ...r, trace });
        if (!doc || !doc.dataBase64) return done({ status: pageMentionsResume() ? "no-resume" : "none" });
        baseline = pageText();
        if (countOf(baseline, doc.name) > 0) return done({ status: "attached", how: "already there" });
        const file = makeFile(doc);
        if (alreadyIn && alreadyIn.isConnected && usable(alreadyIn)) {
          trace.push("given to the file box the form rules found");
          return done(await settle(alreadyIn, doc, file, "file input", true));
        }
        const inputs = fileInputs().filter(usable);
        const ranked = inputs.map((i) => ({ i, s: scoreInput(i, inputs.length) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
        trace.push(`file boxes on the page: ${inputs.length}, for a resume: ${ranked.length}`);
        if (ranked.length) return done(await settle(ranked[0].i, doc, file, "file input"));
        const triggers = findTriggers().slice(0, 2);
        trace.push(triggers.length ? `upload buttons: ${triggers.map((t) => `"${textOf(t).slice(0, 40)}"`).join(", ")}` : "no upload button for a resume");
        for (const trigger of triggers) {
          const r = await tryTrigger(trigger, doc, file, { arm, disarm, inFrames, trace });
          if (r) return done(r);
        }
        const zone = findDropZone();
        if (zone) {
          trace.push("dropped on the drag-and-drop area");
          drop(zone, file);
          if (await waitFor(() => pageShows(doc.name), 2500)) return done({ status: "attached", how: "drag and drop" });
          return done({ status: "check", how: "drag and drop" });
        }
        return done({ status: pageMentionsResume() ? "not-found" : "none" });
      }
      async function tryTrigger(trigger, doc, file, { arm, disarm, inFrames, trace }) {
        const usableBefore = new Set(fileInputs().filter(usable));
        const framesBefore = new Set(document.querySelectorAll("iframe"));
        const dialogsBefore = new Set(openDialogs());
        const menusBefore = new Set(openMenus());
        const given = () => document.documentElement.getAttribute("data-jm-upload") === "done";
        document.documentElement.removeAttribute("data-jm-upload");
        let armedAt = 0;
        const armNow = async () => {
          if (arm && await arm().catch(() => false)) armedAt = Date.now();
        };
        await armNow();
        const pressedAt = Date.now();
        dom2.press(trigger);
        trace.push(`pressed "${textOf(trigger).slice(0, 40)}"`);
        const pressed = /* @__PURE__ */ new Set();
        let dropped = false;
        try {
          const end = Date.now() + 15e3;
          while (Date.now() < end) {
            await dom2.sleep(250);
            if (given()) {
              trace.push("the page asked for a file: the resume was given");
              const inPopup = fileInputs().find((i) => holds(i, doc.name) && usable(i));
              if (inPopup) return settle(inPopup, doc, file, "upload button", true);
              const dlg2 = openDialogs().filter((d) => !dialogsBefore.has(d)).pop();
              const ok = dlg2 && await (async () => {
                let b = null;
                await waitFor(() => b = confirmIn(dlg2), 4e3);
                return b;
              })();
              if (ok) {
                trace.push(`pressed "${textOf(ok).slice(0, 30)}" in the pop-up`);
                dom2.press(ok);
              }
              if (await waitFor(() => pageShows(doc.name), ok ? 1e4 : 5e3)) return { status: "attached", how: ok ? "upload button + its upload button" : "upload button" };
              return { status: "check", how: "upload button" };
            }
            const now = fileInputs().filter((i) => usable(i) && !usableBefore.has(i));
            const pick = now.map((i) => ({ i, s: scoreInput(i, now.length) + 2 })).sort((a, b) => b.s - a.s)[0];
            if (pick && pick.s > 0) {
              trace.push("a new file box appeared: the resume was given to it");
              return settle(pick.i, doc, file, "upload pop-up");
            }
            const frames = newFrames(framesBefore);
            if (frames.length && inFrames) {
              trace.push(`a frame opened: ${frames.map((f) => originPath(f.src)).join(", ")}`);
              await dom2.sleep(1500);
              const res = await inFrames(frames.map((f) => f.src).filter(Boolean), pressedAt).catch((e) => ({ given: false, trace: [`could not reach it: ${e && e.message || e}`] }));
              for (const t of res && res.trace || []) trace.push(`in the frame: ${t}`);
              if (await waitFor(() => pageShows(doc.name), 25e3)) return { status: "attached", how: "file picker" };
              trace.push("the page did not show the file name after 25 s");
              return { status: res && res.given ? "check" : "not-found", how: "file picker" };
            }
            const menu = openMenus().filter((m) => !menusBefore.has(m) && !m.contains(trigger)).pop();
            const item = menu && deviceItem(menu);
            if (item && !pressed.has(item)) {
              pressed.add(item);
              if (!armedAt || Date.now() - armedAt > 6e3) await armNow();
              trace.push(`chose "${textOf(item).slice(0, 40)}" in its menu`);
              dom2.press(item);
              continue;
            }
            const dlg = openDialogs().filter((d) => !dialogsBefore.has(d)).pop();
            if (dlg) {
              const browse = browseIn(dlg);
              if (browse && !pressed.has(browse)) {
                pressed.add(browse);
                if (!armedAt || Date.now() - armedAt > 6e3) await armNow();
                trace.push(`pressed "${textOf(browse).slice(0, 30)}" in the pop-up`);
                dom2.press(browse);
                continue;
              }
              const zone = !dropped && dropIn(dlg);
              if (zone) {
                dropped = true;
                trace.push("dropped on the pop-up\u2019s drop area");
                drop(zone, file);
                await dom2.sleep(600);
                const ok = confirmIn(dlg);
                if (ok) {
                  trace.push(`pressed "${textOf(ok).slice(0, 30)}" in the pop-up`);
                  dom2.press(ok);
                }
                if (await waitFor(() => pageShows(doc.name), 1e4)) return { status: "attached", how: "pop-up drop area" };
                return { status: "check", how: "pop-up drop area" };
              }
            }
          }
          trace.push("nothing that takes a file appeared within 15 s");
          return null;
        } finally {
          if (armedAt && disarm) await disarm().catch(() => null);
        }
      }
      async function uploadInFrame2(doc, { arm, disarm } = {}) {
        const trace = [];
        if (!doc || !doc.dataBase64) return { given: false, trace: ["no resume saved"] };
        const file = makeFile(doc);
        let input = null;
        const find = () => {
          input = fileInputs().find((i) => acceptOk(i, doc)) || null;
          return Boolean(input);
        };
        const ready = () => find() || Boolean(browseIn(document)) || Boolean(dropIn(document));
        const uploadTab = () => Array.from(document.querySelectorAll('[role="tab"]')).find((t) => visible(t) && /^upload$/i.test(textOf(t)) && t.getAttribute("aria-selected") !== "true");
        await waitFor(() => ready() || Boolean(uploadTab()), 1e4);
        const tab = !input && uploadTab();
        if (tab) {
          trace.push("opened its Upload tab");
          dom2.press(tab);
          await waitFor(ready, 6e3);
        }
        let given = false;
        let browse = null;
        const others = fileInputs().filter((i) => !acceptOk(i, doc));
        if (input) {
          give(input, file);
          given = true;
          trace.push("gave the resume to its file box");
        } else {
          if (others.length) trace.push(`its file box does not take ${String(doc.name).split(".").pop()} files (${others[0].getAttribute("accept")})`);
          browse = browseIn(document);
          if (browse && arm) {
            document.documentElement.removeAttribute("data-jm-upload");
            const armed = await arm().catch(() => false);
            dom2.press(browse);
            if (armed) given = await waitFor(() => document.documentElement.getAttribute("data-jm-upload") === "done", 4e3);
            if (disarm) await disarm().catch(() => null);
            trace.push(given ? `pressed "${textOf(browse).slice(0, 30)}": the resume was given` : `pressed "${textOf(browse).slice(0, 30)}", but no file box asked for a file`);
          }
          if (!given) {
            const zone = dropIn(document);
            if (zone) {
              drop(zone, file);
              given = true;
              trace.push("dropped the resume on its drop area");
            }
          }
          if (!given) {
            trace.push(`no file box, Browse button or drop area here (${location.origin}${location.pathname.slice(0, 60)})`);
            return { given: false, trace };
          }
        }
        await dom2.sleep(900);
        let btn = null;
        await waitFor(() => {
          btn = clickables().find(
            (x) => x !== browse && !x.closest('[role="tab"],[role="tablist"]') && x.getAttribute("aria-selected") == null && FRAME_CONFIRM_RE.test(textOf(x)) && !x.disabled && x.getAttribute("aria-disabled") !== "true"
          ) || null;
          return Boolean(btn);
        }, 6e3);
        if (btn) {
          dom2.press(btn);
          trace.push(`pressed "${textOf(btn).slice(0, 30)}"`);
        } else trace.push("no Upload / Insert button: the picker sends the file by itself");
        return { given, pressed: Boolean(btn), trace };
      }
      module.exports = { attachResume: attachResume2, uploadInFrame: uploadInFrame2, fileInputs, scoreInput };
    }
  });

  // src/content/index.js
  var engine = require_engine();
  var dom = require_dom();
  var { createBar } = require_bar();
  var { companyFromPage } = require_company();
  var { forMatching, storable, CONSENT_RE, SECRET_RE } = require_memoryStore();
  var { attachResume, uploadInFrame } = require_resumeUpload();
  var { detectDateFormat, formatDate } = require_dates();
  var AI_TEXT_TYPES = ["text", "number", "email", "tel", "url", "date", "date-text", "month"];
  var GUESS_FLOOR = 0.45;
  var CHALLENGE_FRAME_RE = /(recaptcha|hcaptcha\.com|challenges\.cloudflare\.com|arkoselabs|funcaptcha)/i;
  var WIDGET_FRAME_RE = /(doubleclick|googlesyndication|googleadservices|adservice|facebook\.com|fbcdn|twitter\.com|platform\.x\.com|youtube(-nocookie)?\.com|vimeo|intercom|drift\.com|zendesk|zopim|hubspot|hs-scripts|tawk\.to|crisp\.chat|livechat|freshchat|olark|tidio|disqus|stripe\.com|paypal|razorpay|onetrust|cookielaw|trustarc|cookiebot|usercentrics|qualtrics|hotjar|google\.com\/maps)/i;
  var MIN_FIELDS_IN_FRAME = 3;
  var MAX_PROBES = 25;
  function createAgent() {
    const isTop = window === window.top;
    const recs = /* @__PURE__ */ new Map();
    let payload = null;
    let run = 0;
    let filling = false;
    let starting = false;
    let probes = 0;
    let bar = null;
    let changeTimer = null;
    let nextIdx = -1;
    let lastCollected = [];
    const frameCounts = {};
    const aiCache = /* @__PURE__ */ new Map();
    let aiBusy = null;
    let resumeResult = null;
    let lastResume = null;
    let dateFormatHint = null;
    const send = (msg) => {
      try {
        chrome.runtime.sendMessage(msg, () => void chrome.runtime.lastError);
      } catch {
      }
    };
    const ask = (msg) => new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (r) => {
          const err = chrome.runtime.lastError;
          resolve(err ? { error: err.message } : r);
        });
      } catch (e) {
        resolve({ error: "The extension was reloaded. Reload this page and press Start again." });
      }
    });
    function frameIsForm() {
      if (isTop) return true;
      if (CHALLENGE_FRAME_RE.test(location.href) || WIDGET_FRAME_RE.test(location.href)) return false;
      const n = scan().fields.filter((f) => !f.disabled && !["password", "checkbox"].includes(f.controlType)).length;
      return n >= MIN_FIELDS_IN_FRAME;
    }
    function scan() {
      const raw = engine.inspectPageInBrowser({ stamp: true, richWidgets: true });
      return { raw, fields: engine.finalizeFields(raw.fields) };
    }
    function describeStructure() {
      const SEL = '[role="radio"],[role="radiogroup"],[role="checkbox"],[role="switch"],[role="listbox"],[role="combobox"],[role="option"],[role="menuitemradio"],input[type="radio"],input[type="checkbox"],input[type="file"],input[type="date"],select,[role="heading"],[role="listitem"],[role="dialog"],[role="button"],button';
      const ATTRS = ["id", "role", "type", "name", "aria-label", "aria-labelledby", "aria-checked", "aria-selected", "aria-expanded", "aria-required", "aria-hidden", "aria-disabled", "data-value", "data-answer-value", "data-item-id", "jsname", "tabindex", "accept"];
      const short = (v, n = 50) => String(v).replace(/\s+/g, " ").trim().slice(0, n);
      const name = (el) => {
        const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3) : [];
        return `${el.tagName.toLowerCase()}${cls.length ? `.${cls.join(".")}` : ""}`;
      };
      const lines = [];
      const paths = /* @__PURE__ */ new Set();
      for (const el of Array.from(document.querySelectorAll(SEL)).slice(0, 260)) {
        if (el.closest("jm-bar")) continue;
        const role = el.getAttribute("role") || "";
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        const attrs = ATTRS.filter((a) => el.hasAttribute(a)).map((a) => `${a}="${short(el.getAttribute(a))}"`);
        const flags = [
          `${Math.round(r.width)}x${Math.round(r.height)}`,
          st.display === "none" ? "display:none" : "",
          st.visibility === "hidden" ? "visibility:hidden" : "",
          Number(st.opacity) === 0 ? "opacity:0" : "",
          el.closest('[aria-hidden="true"]') && !el.hasAttribute("aria-hidden") ? "inside-aria-hidden" : "",
          el.hasAttribute("data-jm-field") || el.hasAttribute("data-jm-id") ? "taken-as-field" : "",
          el.closest("[data-jm-mark]") ? `mark=${el.closest("[data-jm-mark]").getAttribute("data-jm-mark")}` : ""
        ].filter(Boolean);
        const words = ["heading", "button", "option", "radio", "checkbox", "dialog"].includes(role) || ["BUTTON", "SELECT"].includes(el.tagName) ? short(el.innerText || el.textContent || "", 60) : "";
        lines.push(`${name(el)} ${attrs.join(" ")} [${flags.join(" ")}]${words ? ` "${words}"` : ""}`);
        const kind = role || el.type || el.tagName;
        if (["radio", "checkbox", "listbox", "combobox"].includes(kind) && !paths.has(kind)) {
          paths.add(kind);
          const chain = [];
          for (let a = el.parentElement, i = 0; a && a !== document.body && i < 8; a = a.parentElement, i += 1) {
            const ar = a.getAttribute("role");
            chain.push(`${name(a)}${ar ? `[role=${ar}]` : ""}`);
          }
          lines.push(`   ^ inside: ${chain.join(" < ")}`);
        }
      }
      return lines;
    }
    function documentsCtx(docs) {
      const d = (doc, id, label) => doc && doc.dataBase64 ? { _id: id, label, originalName: doc.name, extension: `.${String(doc.name).split(".").pop().toLowerCase()}`, mimeType: doc.mimeType || "", filePath: null } : null;
      return { resume: d(docs && docs.resume, "resume", "Resume"), coverLetter: d(docs && docs.coverLetter, "coverLetter", "Cover letter"), additional: [] };
    }
    function buildCtx(raw) {
      const settings = payload.settings || {};
      return {
        phase: "APPLICATION",
        adapter: engine.resolveAdapter("auto", { host: payload.host || location.hostname, text: payload.text || raw.text }),
        memory: forMatching(payload.memory),
        companyName: payload.companyName || null,
        autopilot: { fillSensitive: settings.fillSensitive !== false, authorizeSubmission: false },
        relativesDecision: settings.relatives === "ask" ? null : { hasRelative: false, relatives: [] },
        sectionNotes: raw.sectionNotes,
        accountEmail: payload.profile && payload.profile.contact && payload.profile.contact.email || null,
        documents: documentsCtx(payload.docs)
      };
    }
    function planFor(field, mapping) {
      if (!mapping.fill) return null;
      if (mapping.isDeclaration) return null;
      if (field.controlType === "checkbox" && mapping.fill.kind === "check" && mapping.fill.checked && CONSENT_RE.test(field.label)) return null;
      if (mapping.plan === "FILL") return mapping.fill;
      if (mapping.plan === "CONFIRM" && !/^Sensitive personal detail/.test(mapping.reason || "")) return mapping.fill;
      return null;
    }
    function skillsFill(mapping) {
      let values = (payload.profile && payload.profile.skills || []).map((x) => String(x).trim()).filter(Boolean);
      if (!values.length && mapping.fill && mapping.fill.text) values = String(mapping.fill.text).split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
      return values.length ? { kind: "tags", values: [...new Set(values)] } : null;
    }
    const CHOICE = ["select", "combobox", "radio", "multiselect"];
    function retryable(rec) {
      if (!CHOICE.includes(rec.field.controlType)) return false;
      if (rec.filledByBot || rec.prefilled || rec.touched) return false;
      const max = rec.error && rec.field.controlType === "combobox" ? 2 : 3;
      return rec.attempts < max && dom.isEmpty(rec.field, dom.readValue(rec.field));
    }
    async function fillPass(used, { retry = false } = {}) {
      const { raw, fields } = scan();
      const fresh = fields.filter((f) => {
        const r = recs.get(f.jmId);
        return !r || r.run !== run || retry && retryable({ ...r, field: f });
      });
      if (!fresh.length) return { fresh: 0, filled: 0 };
      const todo = new Set(fresh.map((f) => f.jmId));
      for (const f of fresh) {
        const known = recs.get(f.jmId);
        if (known && known.options) {
          f.options = known.options;
          f.optionsUnknown = false;
          continue;
        }
        if (probes >= MAX_PROBES) continue;
        if (f.controlType === "combobox" && f.optionsUnknown && !f.freeText && !f.disabled && dom.isEmpty(f, f.value)) {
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
            options: field.options && field.options.length && field.controlType === "combobox" ? field.options : prev && prev.options,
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
            note: null
          };
          recs.set(field.jmId, rec);
          if (field.disabled || field.otherFor) continue;
          if (field.controlType === "password" || SECRET_RE.test(`${field.label} ${field.name || ""} ${field.autocomplete || ""}`)) {
            rec.note = "Enter this yourself";
            continue;
          }
          const tagFill = mapping.profileKey === "skills" && dom.isTagBox(field) ? skillsFill(mapping) : null;
          if (!tagFill && !dom.isEmpty(field, current)) continue;
          if (prev && prev.filledByBot && prev.touched) continue;
          const fill = tagFill || planFor(field, mapping);
          if (!fill) continue;
          try {
            const back = await dom.fillField(field, fill, payload.docs);
            rec.filledByBot = true;
            rec.botValue = back;
            rec.fromMemory = Boolean(mapping.fromMemory);
            if (mapping.plan === "CONFIRM") rec.note = `Check this: ${mapping.reason}`;
            if (fill.kind === "file") {
              rec.fileAttached = true;
              if (!dom.fileShown(field, back)) rec.note = "Check that your resume shows as attached; some upload buttons need you to finish the upload.";
            }
            if (mapping.fromMemory && mapping.memoryId) used.add(mapping.memoryId);
            filled += 1;
          } catch (e) {
            rec.error = e && e.message || String(e);
          }
        }
      } finally {
        filling = false;
      }
      return { fresh: fresh.length, filled };
    }
    async function resumeStep() {
      const doc = payload.docs && payload.docs.resume;
      const viaRules = [...recs.values()].find((r) => !r.gone && r.field.controlType === "file" && r.fileAttached && r.mapping && r.mapping.profileKey === "resume");
      const res = await attachResume(doc, {
        arm: () => ask({ type: "jm-arm-upload" }).then((r) => Boolean(r && r.ok)),
        disarm: () => ask({ type: "jm-disarm-upload" }),
        inFrames: (srcs, since) => ask({ type: "jm-resume-in-frames", srcs, since }),
        alreadyIn: viaRules ? dom.elOf(viaRules.field) : null
        // used only if it is not in a closed pop-up
      }).catch((e) => ({ status: "not-found", detail: e.message, trace: [`stopped: ${e.message}`] }));
      lastResume = res;
      if (res.status === "attached" || res.status === "check") {
        for (const r of recs.values()) {
          if (r.field.controlType !== "file" || !r.mapping || r.mapping.profileKey !== "resume") continue;
          r.fileAttached = true;
          r.filledByBot = true;
          r.botValue = doc.name;
          r.note = res.status === "check" ? "The resume was handed to the upload box, but the page does not show it yet. Check that it is attached." : null;
        }
      }
      return res;
    }
    function aiQuestionFor(rec) {
      const f = rec.field;
      const m = rec.mapping || {};
      if (f.disabled || rec.touched || rec.filledByBot || f.otherFor) return null;
      if (m.isDeclaration || m.group === "relatives") return null;
      if (["password", "file", "contenteditable", "textarea"].includes(f.controlType)) return null;
      if (SECRET_RE.test(`${f.label} ${f.name || ""} ${f.autocomplete || ""}`)) return null;
      if (f.controlType === "checkbox" && CONSENT_RE.test(f.label)) return null;
      if (/^Sensitive personal detail/.test(m.reason || "")) return null;
      if (/^Not applicable|marks this required, but/.test(m.reason || "")) return null;
      const q = { question: f.label, section: f.sectionBase || f.section, required: f.required === true };
      const opts = (f.options || []).map((o) => o.label).filter(Boolean);
      if (f.controlType === "select" || f.controlType === "radio" || f.controlType === "combobox" && opts.length) return opts.length ? { ...q, type: "choice", options: opts } : null;
      if (f.controlType === "multiselect") return opts.length ? { ...q, type: "multi", options: opts } : null;
      if (f.controlType === "checkbox") return { ...q, type: "tick", options: ["Yes, tick it", "No, leave it unticked"] };
      if (f.controlType === "combobox") return { ...q, type: "text", format: "short", hint: f.placeholder || void 0 };
      if (!payload.ai.text || !AI_TEXT_TYPES.includes(f.controlType)) return null;
      const format = { number: "number", email: "email", tel: "phone", url: "url", date: "date", "date-text": "date", month: "date" }[f.controlType] || "short";
      return { ...q, type: "text", format, maxLength: f.maxLength || void 0, hint: f.placeholder || f.hint || void 0 };
    }
    function aiFill(field, q, d) {
      if (q.type === "choice") {
        const option = field.options[d.choice];
        return option ? { kind: "option", option } : null;
      }
      if (q.type === "multi") {
        const options = d.choices.map((i) => field.options[i]).filter(Boolean);
        return options.length ? { kind: "options", options } : null;
      }
      if (q.type === "tick") return { kind: "check", checked: d.choice === 0 };
      let { text } = d;
      if (q.format === "date") {
        const fmt = field.controlType === "date" ? "yyyy-MM-dd" : field.controlType === "month" ? "yyyy-MM" : detectDateFormat({ inputType: field.controlType, placeholder: field.placeholder, hint: field.hint, pattern: field.pattern }) || dateFormatHint;
        text = fmt ? formatDate(text, fmt) : null;
        if (!text) return null;
      }
      return field.controlType === "combobox" ? { kind: "combobox", text } : { kind: "text", text };
    }
    const describe = (rec) => {
      const d = rec.ai;
      if (!d) return "";
      const f = rec.field;
      let guess = "";
      if (d.choice !== void 0 && f.options && f.options[d.choice]) guess = f.options[d.choice].label;
      else if (d.choices) guess = d.choices.map((i) => (f.options[i] || {}).label).filter(Boolean).join(", ");
      else if (d.text) guess = d.text;
      else if (d.choice === 0 && f.controlType === "checkbox") guess = "tick it";
      return guess;
    };
    async function aiPass() {
      const info = { asked: 0, filled: 0, unsure: 0, error: null, off: false };
      if (!payload.ai || !payload.ai.enabled) return { ...info, off: true };
      if (aiBusy) await aiBusy.catch(() => null);
      let done;
      aiBusy = new Promise((r) => done = r);
      try {
        const open = [];
        for (const rec of recs.values()) {
          if (rec.gone) continue;
          const v = dom.readValue(rec.field);
          if (v === void 0 || !dom.isEmpty(rec.field, v)) continue;
          const q = aiQuestionFor(rec);
          if (!q) continue;
          open.push({ rec, q, sig: `${rec.field.controlType}|${q.question}|${q.section}|${(q.options || []).join("|")}` });
        }
        const toAsk = [];
        for (const o of open) if (!aiCache.has(o.sig) && !toAsk.some((x) => x.sig === o.sig)) toAsk.push(o);
        if (toAsk.length) {
          if (isTop) {
            ensureBar();
            bar.message(`Asking AI about ${toAsk.length} question${toAsk.length === 1 ? "" : "s"}\u2026`);
          }
          const questions = toAsk.map((o, i) => ({ id: `q${i + 1}`, ...o.q }));
          const res = await ask({ type: "jm-ai-decide", questions, job: { company: payload.companyName || null, page: document.title.slice(0, 120), site: location.hostname } });
          if (!res || res.error) info.error = res && res.error || "The AI did not answer.";
          else {
            const byId = new Map((res.answers || []).map((a) => [a.id, a]));
            toAsk.forEach((o, i) => aiCache.set(o.sig, byId.get(`q${i + 1}`) || { usable: false, confidence: 0, basis: "no answer" }));
            info.asked = toAsk.length;
          }
        }
        const min = payload.ai.minConfidence;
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
              rec.error = e && e.message || String(e);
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
    function setMark(rec, mark) {
      const target = mark ? dom.markTarget(rec.field) : rec.target;
      if (rec.target && rec.target !== target) rec.target.removeAttribute("data-jm-mark");
      rec.target = target;
      rec.mark = mark;
      if (!target) return;
      if (mark) target.setAttribute("data-jm-mark", mark);
      else target.removeAttribute("data-jm-mark");
    }
    function markFor(rec, v) {
      const f = rec.field;
      if (f.disabled) return null;
      if (f.otherFor) return dom.isEmpty(f, v) ? null : rec.filledByBot && dom.sameText(v, rec.botValue) ? "bot" : "user";
      const showBot = !payload || !payload.settings || payload.settings.markFilled !== false;
      if (f.controlType === "file" && rec.fileAttached && !rec.touched) return showBot ? "bot" : null;
      if (dom.isEmpty(f, v)) {
        if (rec.filledByBot && dom.sameText(v, rec.botValue)) return null;
        if (f.required === true) return "req";
        if (rec.mapping && rec.mapping.status === "OPTIONAL_NOT_FILLED" && /^Not applicable/.test(rec.mapping.reason || "")) return null;
        return "opt";
      }
      if (rec.stored && dom.sameText(v, rec.storedValue)) return "saved";
      if (rec.filledByAI && dom.sameText(v, rec.botValue)) return "ai";
      if (rec.filledByBot && dom.sameText(v, rec.botValue)) return showBot ? "bot" : null;
      if (rec.prefilled && dom.sameText(v, rec.initial)) return null;
      return "user";
    }
    function refreshMarks() {
      for (const rec of recs.values()) {
        const v = dom.readValue(rec.field);
        rec.gone = v === void 0;
        setMark(rec, rec.gone ? null : markFor(rec, v));
      }
      report();
    }
    let unreadCount = 0;
    function markUnread() {
      document.querySelectorAll("[data-jm-unread]").forEach((b) => {
        b.removeAttribute("data-jm-unread");
        if (b.getAttribute("data-jm-mark") === "req") b.removeAttribute("data-jm-mark");
      });
      unreadCount = 0;
      const doc = payload && payload.docs && payload.docs.resume;
      const BOX = '[role="listitem"],fieldset';
      const HEAD = '[role="heading"],legend,h1,h2,h3,h4,h5,h6';
      for (const box of document.querySelectorAll(BOX)) {
        if (box.closest("jm-bar") || !dom.isShown(box)) continue;
        const heads = box.querySelectorAll(HEAD);
        if (heads.length !== 1) continue;
        const head = heads[0];
        const required = /\*\s*$/.test(String(head.textContent || "").trim()) || box.querySelector('[aria-label="Required question" i]');
        if (!required) continue;
        if (!box.querySelector('input:not([type="hidden"]),textarea,select,[role="radio"],[role="checkbox"],[role="listbox"],[role="combobox"],[role="button"],[contenteditable="true"]')) continue;
        if (box.querySelector("[data-jm-field],[data-jm-mark]")) continue;
        if (doc && doc.name && (box.innerText || "").includes(doc.name)) continue;
        box.setAttribute("data-jm-unread", "1");
        box.setAttribute("data-jm-mark", "req");
        unreadCount += 1;
        const answered = () => {
          if (!box.hasAttribute("data-jm-unread")) return;
          box.removeAttribute("data-jm-unread");
          box.setAttribute("data-jm-mark", "user");
          unreadCount = Math.max(0, unreadCount - 1);
          report();
        };
        for (const t of ["click", "input", "change"]) box.addEventListener(t, (e) => e.isTrusted && answered(), { once: true });
      }
      return unreadCount;
    }
    function counts() {
      const c = { filled: 0, fromMemory: 0, ai: 0, required: unreadCount, optional: 0, user: 0, declarations: 0, failed: 0, unread: unreadCount };
      for (const r of recs.values()) {
        if (r.gone) continue;
        if (r.mark === "ai") c.ai += 1;
        else if (r.mark === "bot") {
          c.filled += 1;
          if (r.fromMemory) c.fromMemory += 1;
        } else if (r.mark === "req") c.required += 1;
        else if (r.mark === "opt") c.optional += 1;
        else if (r.mark === "user" || r.mark === "saved") c.user += 1;
        if ((r.mark === "req" || r.mark === "opt") && r.mapping && r.mapping.isDeclaration) c.declarations += 1;
        if (r.error && (r.mark === "req" || r.mark === "opt")) c.failed += 1;
      }
      return c;
    }
    function report() {
      const c = counts();
      if (isTop) {
        frameCounts[0] = c;
        renderCounts();
      } else send({ type: "jm-frame-counts", counts: c });
    }
    function total() {
      const sum = { filled: 0, fromMemory: 0, ai: 0, required: 0, optional: 0, user: 0, declarations: 0, failed: 0, unread: 0 };
      for (const c of Object.values(frameCounts)) for (const k of Object.keys(sum)) sum[k] += c[k] || 0;
      return sum;
    }
    function renderCounts() {
      if (bar) bar.setCounts(total());
    }
    function reasonOf(r) {
      const m = r.mapping || {};
      if (r.mark === "ai" && r.ai) {
        const how = r.aiGuess ? "AI\u2019s best guess" : "AI chose";
        return `${how}: \u201C${describe(r)}\u201D (${Math.round(r.ai.confidence * 100)}% sure${r.ai.basis ? `, ${r.ai.basis}` : ""}). Change it if it is wrong.`;
      }
      if (r.ai && !r.filledByAI) {
        const guess = describe(r);
        return guess ? `AI was not sure enough (${Math.round(r.ai.confidence * 100)}%): its best guess is \u201C${guess}\u201D${r.ai.basis ? ` (${r.ai.basis})` : ""}. Fill it yourself.` : `AI could not answer this from your resume, profile or earlier answers${r.ai.basis ? ` (${r.ai.basis})` : ""}. Fill it yourself.`;
      }
      if (r.error) return `Couldn't fill it: ${r.error}.`;
      if (m.isDeclaration || r.field.controlType === "checkbox" && CONSENT_RE.test(r.field.label)) return "Declaration \u2014 read it and tick it yourself.";
      if (r.note) return r.note;
      if (["resume", "coverLetter"].includes(m.profileKey) && !(payload && payload.docs && payload.docs[m.profileKey])) {
        return `No ${m.profileKey === "resume" ? "resume" : "cover letter"} saved in the extension: add it on the profile page under Documents, or attach it yourself.`;
      }
      if (m.learnable || !m.profileKey) return 'New question \u2014 fill it, then press "Store new field values to memory".';
      if (m.reason) return m.reason.replace(/ Answer it once.*$/, "");
      return "Not in your profile yet.";
    }
    function ensureBar() {
      if (!isTop) return null;
      if (bar && bar.host.isConnected) return bar;
      bar = createBar({
        onStart: () => {
          bar.busy(true);
          bar.message("Filling\u2026");
          send({ type: "jm-start" });
          setTimeout(() => bar && bar.busy(false), 1500);
        },
        onStore: () => {
          bar.busy(true);
          bar.message("Saving your answers\u2026");
          send({ type: "jm-store" });
          setTimeout(() => bar && bar.busy(false), 1500);
        },
        onNext: nextEmpty,
        onClose: () => {
          bar.remove();
          bar = null;
          for (const r of recs.values()) setMark(r, null);
        }
      });
      renderCounts();
      return bar;
    }
    function nextEmpty() {
      const live = [...recs.values()].filter((r2) => !r2.gone);
      const list = live.filter((r2) => r2.mark === "req").concat(live.filter((r2) => r2.mark === "opt"), live.filter((r2) => r2.mark === "ai"));
      if (!list.length) {
        const others = total().required + total().optional - counts().required - counts().optional;
        bar.message(others > 0 ? `No empty fields left here; ${others} more in the embedded form below.` : "No empty fields left on this page.", "ok");
        return;
      }
      nextIdx = (nextIdx + 1) % list.length;
      const r = list[nextIdx];
      const target = r.target || dom.markTarget(r.field) || dom.elOf(r.field);
      if (target) {
        target.scrollIntoView({ block: "center", behavior: "smooth" });
        target.setAttribute("data-jm-focus", "1");
        setTimeout(() => target.removeAttribute("data-jm-focus"), 1600);
      }
      const el = dom.elOf(r.field);
      try {
        if (el && r.field.controlType !== "file") el.focus({ preventScroll: true });
      } catch {
      }
      const head = r.mark === "req" ? "Required" : r.mark === "opt" ? "Optional" : "Check";
      bar.message(`${head}: \u201C${r.field.label}\u201D. ${reasonOf(r)}`, r.mark === "req" ? "err" : r.mark === "ai" ? "ai" : "warn");
    }
    function onUserChange(e) {
      if (filling) return;
      const t = e.target;
      if (!t || !t.closest || t.closest("[data-jm-ui]")) return;
      if (e.type !== "click") {
        const holder = t.closest("[data-jm-field]");
        if (holder) {
          const rec = recs.get(holder.getAttribute("data-jm-field"));
          if (rec) rec.touched = true;
        }
      } else if (!payload) return;
      clearTimeout(changeTimer);
      changeTimer = setTimeout(async () => {
        if (filling || starting) return;
        if (payload) {
          const used = /* @__PURE__ */ new Set();
          await fillPass(used, { retry: true }).catch(() => null);
          if (used.size) send({ type: "jm-memory-used", ids: [...used] });
          await aiPass().catch(() => null);
        }
        refreshMarks();
      }, 600);
    }
    let listening = false;
    function listen() {
      if (listening) return;
      listening = true;
      document.addEventListener("input", onUserChange, true);
      document.addEventListener("change", onUserChange, true);
      document.addEventListener("click", onUserChange, true);
      if (isTop) {
        chrome.runtime.onMessage.addListener((msg) => {
          if (msg && msg.type === "jm-frame-counts" && typeof msg.frameId === "number") {
            frameCounts[msg.frameId] = msg.counts;
            renderCounts();
          }
          if (msg && msg.type === "jm-bar-message" && bar) {
            bar.busy(false);
            bar.message(msg.text, msg.tone || "");
          }
        });
      }
    }
    async function startRun(p) {
      payload = p;
      run += 1;
      listen();
      const used = /* @__PURE__ */ new Set();
      let filled = 0;
      let lastFilled = 0;
      for (let pass = 0; pass < 4; pass += 1) {
        const r = await fillPass(used, { retry: pass > 0 && lastFilled > 0 });
        if (!r.fresh) break;
        filled += r.filled;
        lastFilled = r.filled;
        await dom.sleep(550);
      }
      dateFormatHint = (engine.resolveAdapter("auto", { host: payload.host || location.hostname, text: payload.text || "" }) || {}).dateFormat || null;
      resumeResult = await resumeStep();
      let ai = await aiPass();
      if (ai.filled) {
        await dom.sleep(500);
        const more = await fillPass(used, { retry: true });
        filled += more.filled;
        const next = await aiPass();
        ai = { ...ai, asked: ai.asked + next.asked, filled: ai.filled + next.filled, guessed: (ai.guessed || 0) + (next.guessed || 0), unsure: next.unsure, error: ai.error || next.error };
      }
      refreshMarks();
      markUnread();
      const resumeMissing = resumeResult && resumeResult.status === "no-resume";
      ai.guessed = [...recs.values()].filter((r) => !r.gone && r.filledByAI && r.aiGuess && r.mark === "ai").length;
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
        document.removeEventListener("input", onUserChange, true);
        document.removeEventListener("change", onUserChange, true);
        document.removeEventListener("click", onUserChange, true);
        clearTimeout(changeTimer);
        if (bar) bar.remove();
        for (const r of recs.values()) if (r.target) r.target.removeAttribute("data-jm-mark");
        recs.clear();
      },
      pageInfo() {
        const text = (document.body && document.body.innerText || "").slice(0, 5e3);
        const adapter = engine.resolveAdapter("auto", { host: location.hostname, text });
        return { host: location.hostname, url: location.href, title: document.title, companyName: companyFromPage(document, location.href, adapter), text: text.slice(0, 3e3) };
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
        const out = { frame: isTop ? "top" : "frame", page: `${location.origin}${location.pathname}`.slice(0, 160), title: document.title.slice(0, 80) };
        try {
          const { fields } = scan();
          out.fields = fields.map((f) => {
            const rec = recs.get(f.jmId);
            let filled = null;
            try {
              filled = !dom.isEmpty(f, dom.readValue(f));
            } catch {
            }
            let why;
            try {
              why = rec && rec.mark && rec.mark !== "bot" ? reasonOf(rec).slice(0, 160) : void 0;
            } catch {
              why = void 0;
            }
            const opts = f.options || [];
            return {
              label: String(f.label || "").slice(0, 100),
              type: f.controlType + (f.customRadio ? `/${f.customRadio}` : f.customCheck ? "/drawn" : f.customListbox ? "/listbox" : ""),
              required: f.required,
              options: opts.length ? `${opts.length}: ${opts.slice(0, 6).map((o) => String(o.label).slice(0, 25)).join(" | ")}` : void 0,
              mark: rec ? rec.mark || "none" : "not filled yet",
              filled,
              why
            };
          });
        } catch (e) {
          out.scanError = String(e && e.message || e);
        }
        out.structure = describeStructure();
        out.frames = Array.from(document.querySelectorAll("iframe")).map((f) => {
          const r = f.getBoundingClientRect();
          let src = "";
          try {
            const u = new URL(f.src, location.href);
            src = `${u.origin}${u.pathname}`;
          } catch {
            src = String(f.src || "").slice(0, 60);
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
          bar.message(summary.resume === "attached" ? "Resume attached. Check the page, then continue." : "No form fields found on this page.", summary.resume === "attached" ? "ok" : "warn");
          return;
        }
        if (!summary.fields) {
          bar.message("No form fields found on this page. Open the application form and press Start automation again.", "warn");
          return;
        }
        const guessNote = summary.aiGuessed ? `, ${summary.aiGuessed} of them best guesses` : "";
        const parts = [`Filled ${t.filled + t.ai} field${t.filled + t.ai === 1 ? "" : "s"}${t.fromMemory ? ` (${t.fromMemory} from memory)` : ""}${t.ai ? `, ${t.ai} chosen by AI${guessNote} (violet: check them)` : ""}.`];
        if (summary.aiError) parts.push(`AI: ${summary.aiError}`);
        if (summary.resumeUnread) parts.push("Open the profile page once so the extension can read your resume for the AI.");
        else if (summary.aiOff && (t.required || t.optional)) parts.push("Turn on AI on the profile page to let it pick dropdown and radio answers from your resume.");
        if (t.required) parts.push(`${t.required} required field${t.required === 1 ? "" : "s"} need${t.required === 1 ? "s" : ""} you (red).`);
        if (t.unread) parts.push(`${t.unread} of them ${t.unread === 1 ? "is a question" : "are questions"} the extension could not read: answer ${t.unread === 1 ? "it" : "them"} yourself, and to report it press Copy page details in the extension.`);
        if (t.optional) parts.push(`${t.optional} optional field${t.optional === 1 ? " is" : "s are"} empty (yellow).`);
        if (summary.resumeMissing) parts.push("No resume is saved in the extension: add it on the profile page.");
        else if (summary.resume === "not-found") parts.push("The resume could not be attached here: use the page\u2019s upload button yourself. To report it, open the extension and press Copy page details.");
        else if (summary.resume === "wrong-type") parts.push("The upload box does not take your resume\u2019s file type: save it as PDF and upload it on the profile page.");
        else if (summary.resume === "check") parts.push("Resume handed to the upload box: check that it shows as attached.");
        if (t.required || t.optional) parts.push('Fill them, then press "Store new field values to memory".');
        else parts.push("Review everything, then press the site\u2019s Submit button.");
        bar.message(parts.join(" "), t.required ? "warn" : "ok");
      },
      // Values you typed (or changed) since the bot filled the page.
      collect() {
        if (!frameIsForm()) return { entries: [], profileChanged: 0 };
        const { fields } = scan();
        for (const f of fields) {
          if (recs.has(f.jmId)) continue;
          recs.set(f.jmId, { field: f, mapping: null, run: -1, filledByBot: false, botValue: null, prefilled: false, initial: null, touched: true, stored: false, storedValue: null, target: null, mark: null });
        }
        const entries = [];
        let profileChanged = 0;
        lastCollected = [];
        for (const rec of recs.values()) {
          const v = dom.readValue(rec.field);
          if (v === void 0 || dom.isEmpty(rec.field, v)) continue;
          const m = rec.mapping || {};
          const yours = rec.filledByBot ? !dom.sameText(v, rec.botValue) : rec.prefilled ? !dom.sameText(v, rec.initial) : true;
          if (!yours) continue;
          if (rec.stored && dom.sameText(v, rec.storedValue)) continue;
          if (rec.field.otherFor) continue;
          if (!storable({ label: rec.field.label, controlType: rec.field.controlType, profileKey: m.profileKey, isDeclaration: m.isDeclaration, group: m.group })) continue;
          if (rec.filledByBot && !rec.fromMemory && !rec.filledByAI && m.profileKey) {
            profileChanged += 1;
            continue;
          }
          entries.push({
            label: rec.field.label,
            sectionBase: rec.field.sectionBase,
            profileKey: m.profileKey || null,
            controlType: rec.field.controlType,
            value: v,
            companyName: payload && payload.companyName || null,
            host: location.hostname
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
        return uploadInFrame(doc, { arm: () => ask({ type: "jm-arm-upload" }), disarm: () => ask({ type: "jm-disarm-upload" }) });
      },
      message(text, tone) {
        if (!isTop) return;
        ensureBar();
        bar.busy(false);
        bar.message(text, tone);
      }
    };
  }
  if (window.__jm && !window.__jm.alive()) {
    try {
      window.__jm.dispose();
    } catch {
    }
    window.__jm = null;
  }
  if (!window.__jm) window.__jm = createAgent();
})();
