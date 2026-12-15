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
          } else if (node.matches && node.matches('input,select,textarea,[role="combobox"],[role="radiogroup"],[contenteditable="true"],button,a,[role="button"]')) {
            sectionOf.set(node, currentSection);
          } else if (node.matches && node.matches("p,.instruction,.instructions,.help-text,.helptext,.note,.form-note,small") && isVisible(node)) {
            const t = textOf(node);
            if (t && t.length > 10 && t.length < 400) {
              (sectionNotes[currentSection] = sectionNotes[currentSection] || []).push(t);
            }
          }
          node = walker.nextNode();
        }
        const labelFor = (el) => {
          const byIds = (ids) => clean(
            ids.split(/\s+/).map((id) => textOf(document.getElementById(id))).join(" ")
          );
          if (el.getAttribute("aria-labelledby")) {
            const t = byIds(el.getAttribute("aria-labelledby"));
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
          host.querySelectorAll('input,[role="combobox"],[contenteditable="true"]').forEach((x) => skipProxy.add(x));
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
        const fields = [];
        let fi = 0;
        const seenRadioGroups = /* @__PURE__ */ new Set();
        const controls = Array.from(document.querySelectorAll('input,select,textarea,[role="combobox"]:not(input):not(select),[contenteditable="true"]'));
        for (const el of controls) {
          if (skipProxy.has(el)) continue;
          const tag = el.tagName.toLowerCase();
          const type = (el.getAttribute("type") || (tag === "input" ? "text" : tag)).toLowerCase();
          if (["hidden", "submit", "button", "image", "reset", "search"].includes(type)) continue;
          const isFile = type === "file";
          const visible = isVisible(el) || proxyOf.has(el);
          const proxyVisible = !visible && ["radio", "checkbox", "file"].includes(type) && el.id && isVisible(document.querySelector(`label[for="${CSS.escape(el.id)}"]`));
          if (!visible && !proxyVisible && !isFile) continue;
          if (isFile && !visible && !proxyVisible && !el.closest("form")) continue;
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
            if (!label2 && groupContainer && groupContainer.previousElementSibling) {
              const t = textOf(groupContainer.previousElementSibling);
              if (t && t.length < 200) label2 = t;
            }
            if (!label2) label2 = el.name || "Choice";
            const opts2 = radios.map((r) => ({ label: labelFor(r) || r.value, value: r.value }));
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
              required: radios.some((r) => r.required) || /\*/.test(label2) ? true : usesStarMarkers ? false : null,
              options: opts2,
              value: checked ? labelFor(checked) || checked.value : null,
              section: sectionOf.get(el) || "General",
              hint: groupContainer ? describedBy(groupContainer) || null : null,
              sectionNote: notesFor(sectionOf.get(el) || "General"),
              error: null,
              disabled: radios.every((r) => r.disabled),
              cssPath: cssPath(el)
            });
            continue;
          }
          const label = labelFor(el);
          let controlType = type;
          if (tag === "select") controlType = el.multiple ? "multiselect" : "select";
          else if (tag === "textarea") controlType = "textarea";
          else if (el.getAttribute("role") === "combobox" && tag !== "input") controlType = "combobox";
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
            const shown = inner ? inner.value : clean(el.getAttribute("aria-valuetext") || textOf(el));
            value = shown && !PLACEHOLDER_OPTION.test(shown) ? shown : null;
          } else value = el.value === "" ? null : el.value;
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
            required: requiredFlag(el, rawLabelText(el)),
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
        [/\bcountry\/region\b/g, "country"],
        [/\bstate\/province\b/g, "state"],
        [/\borg(anisation|anization)?\b/g, "company"],
        [/\bfto\b/g, "flight training organisation"],
        [/\bmtow\b/g, "maximum take off weight"],
        [/\bctc\b/g, "ctc"],
        [/\binr\b/g, ""]
      ];
      function collapse(s) {
        return s.replace(/\s+/g, " ").trim();
      }
      function normalizeLabel(text) {
        if (!text) return "";
        let s = String(text).toLowerCase();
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
          String(text).toLowerCase().replace(/[‘’]/g, "'").replace(/[()[\],.:;_-]+/g, " ")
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
        { key: "currentLocation", patterns: [/^(current )?location( city)?$/, /^(current )?city of residence$/, /^where are you (currently )?(based|located)$/], notSections: NOT_MINE_OR_WORK, types: TEXT.concat(["select"]) },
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
        { key: "skills", patterns: [/^(key |technical |primary |core )?skills?( set)?$/, /^skill ?set$/, /^(list )?(your )?(technical )?skills\b/], notSections: S_WORK, types: TEXT.concat(["multiselect"]) }
      ];
      var EXTRA_PATTERNS = {
        earliestJoiningDate: [/^available (from|to join)$/, /^(availability|available) (date|from)$/, /when can you (join|start)/]
      };
      var DICTIONARY = base.DICTIONARY.map((e) => {
        if (e.key === "portfolioUrl") return { ...e, exclude: [...e.exclude || [], /github/] };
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
      function detectDateFormat({ inputType, placeholder, hint, pattern } = {}) {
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
      function formatDate(isoValue, format) {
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
      module.exports = { parseIsoDate, detectDateFormat, formatDate, monthsBetween, ISO_RE };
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
            const parts = [address.city, address.state, address.country].filter(Boolean);
            return text(parts.join(", "), "City is missing from your profile");
          }
          case "college":
            return text(ed.college, "College is missing from your profile");
          case "degree":
            return text(ed.degree, "Degree is missing from your profile");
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
      var { detectDateFormat, formatDate } = require_dates();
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
            const ok = accepted.some((a) => a === doc.extension || a.endsWith("/*") && doc.mimeType.startsWith(a.slice(0, -1)) || a === doc.mimeType);
            if (!ok) return { error: `The portal accepts ${field.accept}; the selected document is ${doc.extension}` };
          }
          return { fill: { kind: "file", documentId: String(doc._id), filePath: doc.filePath, name: doc.originalName }, display: `${doc.label} (${doc.originalName})` };
        }
        if (valueKind === "date") {
          const format = ct === "date" ? "yyyy-MM-dd" : detectDateFormat({ inputType: ct, placeholder: field.placeholder, hint: field.hint, pattern: field.pattern }) || ctx.adapter?.dateFormat || null;
          if (!format) return { needsConfirmation: "The form does not show which date format it expects", fill: null, display: value };
          if (["select", "radio"].includes(ct)) return { error: "Date dropdowns are not supported automatically" };
          const formatted = formatDate(value, format);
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
        if (ct === "combobox") return { fill: { kind: "combobox", text }, display: text };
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
      var FillError = class extends Error {
      };
      function elsOf(field) {
        return Array.from(document.querySelectorAll(`[data-jm-field="${CSS.escape(field.jmId)}"]`));
      }
      function elOf(field) {
        return elsOf(field)[0] || null;
      }
      function labelOfRadio(r) {
        const lab = r.id ? document.querySelector(`label[for="${CSS.escape(r.id)}"]`) : r.closest("label");
        return clean(lab && lab.textContent) || r.value;
      }
      function readValue(field) {
        const els = elsOf(field);
        const el = els[0];
        if (!el) return void 0;
        switch (field.controlType) {
          case "radio": {
            const checked = els.find((r) => r.checked);
            return checked ? labelOfRadio(checked) : null;
          }
          case "checkbox":
            return el.checked ? "true" : "false";
          case "select":
            return el.selectedIndex >= 0 && el.value !== "" ? clean(el.options[el.selectedIndex].text) : null;
          case "multiselect":
            return Array.from(el.selectedOptions).map((o) => clean(o.text)).join(", ") || null;
          case "file":
            return el.files && el.files.length ? Array.from(el.files).map((f) => f.name).join(", ") : null;
          case "combobox": {
            const shown = el.tagName === "INPUT" ? el.value : (el.querySelector('input:not([type="hidden"])') || {}).value || el.getAttribute("aria-valuetext") || el.textContent;
            const t = clean(shown);
            return t && !PLACEHOLDER.test(t) ? t : null;
          }
          case "contenteditable":
            return clean(el.textContent) || null;
          default:
            return el.value === "" || el.value === void 0 ? null : el.value;
        }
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
        el.focus({ preventScroll: true });
        setNative(el, text);
        fire(el, "input");
        fire(el, "change");
        el.dispatchEvent(new FocusEvent("blur", { bubbles: false }));
        el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        await sleep(0);
        const back = readValue(field);
        if (!sameText(back, text)) throw new FillError(`The site did not keep the value for "${field.label}"`);
        return back;
      }
      function selectOption(field, el, option) {
        const opts = Array.from(el.options);
        let target = option.value !== void 0 && option.value !== "" ? opts.find((o) => o.value === option.value) : null;
        if (!target) target = opts.find((o) => sameText(o.text, option.label));
        if (!target) throw new FillError(`Option "${option.label}" is not in the list`);
        el.focus({ preventScroll: true });
        setNative(el, target.value);
        target.selected = true;
        fire(el, "input");
        fire(el, "change");
        el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        const back = readValue(field);
        if (!sameText(back, option.label) && !sameText(back, target.text)) throw new FillError(`Option "${option.label}" could not be selected`);
        return back;
      }
      function chooseRadio(field, option) {
        const radios = elsOf(field);
        const r = radios.find((x) => x.value === option.value) || radios.find((x) => sameText(labelOfRadio(x), option.label));
        if (!r) throw new FillError(`Choice "${option.label}" is not on the page`);
        if (!r.checked) r.click();
        if (!r.checked) {
          r.checked = true;
          fire(r, "input");
          fire(r, "change");
        }
        const back = readValue(field);
        if (!sameText(back, option.label) && !sameText(back, option.value)) throw new FillError(`Choice "${option.label}" could not be made`);
        return back;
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
      function attachFile(field, el, doc) {
        if (!doc || !doc.dataBase64) throw new FillError("No file saved in the extension");
        const file = new File([base64ToBytes(doc.dataBase64)], doc.name, { type: doc.mimeType || "application/octet-stream", lastModified: Date.now() });
        const dt = new DataTransfer();
        dt.items.add(file);
        el.files = dt.files;
        fire(el, "input");
        fire(el, "change");
        const back = readValue(field);
        if (!back) throw new FillError(`"${doc.name}" was not attached`);
        return back;
      }
      var visible = (n) => {
        const r = n.getBoundingClientRect();
        const st = getComputedStyle(n);
        return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none";
      };
      var LIST_BOXES = '[role="listbox"],.select2-results__options,.chosen-results,ul.ui-autocomplete,.dropdown-menu.show,[class*="menu" i][class*="open" i],[class*="-menu"],[class*="MenuList"],[class*="listbox" i]';
      function listBoxes() {
        return Array.from(document.querySelectorAll(LIST_BOXES)).filter(visible);
      }
      function openListItems(el, before) {
        const ids = [el, el.querySelector("[aria-controls],[aria-owns]")].filter(Boolean).flatMap((n) => `${n.getAttribute("aria-controls") || ""} ${n.getAttribute("aria-owns") || ""}`.split(/\s+/)).filter(Boolean);
        let boxes = ids.map((id) => document.getElementById(id)).filter(Boolean);
        if (!boxes.length) {
          const now = listBoxes().filter((b) => !b.contains(el));
          const fresh = before ? now.filter((b) => !before.has(b)) : [];
          boxes = fresh.length ? fresh.slice(-1) : now.slice(-1);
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
      function closeList(el) {
        key(el, "Escape");
        if (el.getAttribute("aria-expanded") === "true") {
          key(document.activeElement || document.body, "Escape");
        }
        if (el.getAttribute("aria-expanded") === "true") press(el);
      }
      async function probeOptions(field) {
        const el = elOf(field);
        if (!el) return null;
        const optionsBefore = document.querySelectorAll('[role="option"]').length;
        const before = new Set(listBoxes());
        press(el);
        await sleep(300);
        let items = openListItems(el, before);
        if (!items.length && optionsBefore === 0) {
          key(el.tagName === "INPUT" ? el : el.querySelector("input") || el, "ArrowDown");
          await sleep(250);
          items = openListItems(el, before);
        }
        closeList(el);
        await sleep(60);
        return items.length ? items.map(({ label, value }) => ({ label, value })) : null;
      }
      async function fillCombobox(field, el, text) {
        const input = el.tagName === "INPUT" ? el : el.querySelector('input:not([type="hidden"])');
        if (sameText(readValue(field), text)) return readValue(field);
        const before = new Set(listBoxes());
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
            const m = matchOption(text, items, "generic");
            if (m.option) pick = items.find((i) => i.label === m.option.label) || null;
            if (!pick && t > 4) break;
          }
          if (!pick) await sleep(120);
        }
        if (!pick) {
          closeList(el);
          throw new FillError(`No "${text}" choice appeared in the list`);
        }
        pick.el.scrollIntoView({ block: "nearest" });
        press(pick.el);
        await sleep(150);
        const back = readValue(field);
        if (!back || !sameText(back, text) && !sameText(back, pick.label)) {
          closeList(el);
          throw new FillError(`"${text}" could not be chosen`);
        }
        return back;
      }
      async function fillField(field, fill, docs) {
        const el = elOf(field);
        if (!el) throw new FillError("The field is no longer on the page");
        switch (fill.kind) {
          case "text":
            if (field.controlType === "combobox") return fillCombobox(field, el, fill.text);
            return fillText(field, el, fill.text);
          case "option":
            if (field.controlType === "select" || field.controlType === "multiselect") return selectOption(field, el, fill.option);
            if (field.controlType === "radio") return chooseRadio(field, fill.option);
            if (field.controlType === "combobox") return fillCombobox(field, el, fill.option.label);
            throw new FillError("Unsupported choice control");
          case "options":
            return selectMany(field, el, fill.options);
          case "check":
            return setCheck(field, el, Boolean(fill.checked));
          case "combobox":
            return fillCombobox(field, el, fill.text);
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
        if (field.controlType === "radio") {
          return el.closest('[role="radiogroup"],fieldset,.form-group,.field,.form-field,.form-row') || el.parentElement;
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
        }
        if (lab && visible(lab)) return lab;
        let cur = el.parentElement;
        for (let i = 0; cur && i < 3; i += 1, cur = cur.parentElement) if (visible(cur)) return cur;
        return null;
      }
      module.exports = { readValue, isEmpty, fillField, probeOptions, markTarget, elOf, sameText, sleep, FillError };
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
.req { background: #e5484d; } .opt { background: #f5b400; } .bot { background: #30a46c; } .user { background: #3b82f6; }
.btns { display: flex; flex-direction: column; gap: 6px; }
.row { display: flex; gap: 6px; }
button.b { all: unset; box-sizing: border-box; cursor: pointer; text-align: center; padding: 8px 10px; border-radius: 8px;
  font-weight: 600; border: 1px solid #d9dde3; background: #fff; color: #1c2024; flex: 1; }
button.b:hover { background: #f1f3f5; }
button.b.primary { background: #2563eb; border-color: #2563eb; color: #fff; }
button.b.primary:hover { background: #1d4ed8; }
button.b:disabled { opacity: .55; cursor: default; }
.msg { margin-top: 10px; padding: 8px 10px; border-radius: 8px; background: #f6f7f9; color: #3a4049; }
.msg.ok { background: #e9f8ef; color: #18794e; } .msg.warn { background: #fff7e0; color: #8a5a00; } .msg.err { background: #fdecec; color: #b42318; }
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
        <div class="chip"><span class="dot req"></span><span><b data-c="required">0</b> required, empty</span></div>
        <div class="chip"><span class="dot user"></span><span><b data-c="user">0</b> by you</span></div>
        <div class="chip"><span class="dot opt"></span><span><b data-c="optional">0</b> optional, empty</span></div>
      </div>
      <div class="btns">
        <div class="row"><button class="b" data-a="next">Next empty field</button><button class="b" data-a="start">Fill again</button></div>
        <button class="b primary" data-a="store">Store new field values to memory</button>
      </div>
      <div class="msg" data-m></div>
      <div class="foot">New fields that appear when you open a section or press Add are filled too. Tick declarations yourself, check the form, then press the site's Submit button.</div>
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
            for (const k of ["filled", "required", "user", "optional"]) $(`[data-c="${k}"]`).textContent = String(c[k] || 0);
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

  // src/content/index.js
  var engine = require_engine();
  var dom = require_dom();
  var { createBar } = require_bar();
  var { companyFromPage } = require_company();
  var { forMatching, storable, CONSENT_RE, SECRET_RE } = require_memoryStore();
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
    let probes = 0;
    let bar = null;
    let changeTimer = null;
    let nextIdx = -1;
    let lastCollected = [];
    const frameCounts = {};
    const send = (msg) => {
      try {
        chrome.runtime.sendMessage(msg, () => void chrome.runtime.lastError);
      } catch {
      }
    };
    function frameIsForm() {
      if (isTop) return true;
      if (CHALLENGE_FRAME_RE.test(location.href) || WIDGET_FRAME_RE.test(location.href)) return false;
      const n = scan().fields.filter((f) => !f.disabled && !["password", "checkbox"].includes(f.controlType)).length;
      return n >= MIN_FIELDS_IN_FRAME;
    }
    function scan() {
      const raw = engine.inspectPageInBrowser({ stamp: true });
      return { raw, fields: engine.finalizeFields(raw.fields) };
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
    async function fillPass(used) {
      const { raw, fields } = scan();
      const fresh = fields.filter((f) => {
        const r = recs.get(f.jmId);
        return !r || r.run !== run;
      });
      if (!fresh.length) return { fresh: 0, filled: 0 };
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
          const prev = recs.get(field.jmId);
          if (prev && prev.run === run) continue;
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
            target: prev ? prev.target : null,
            mark: prev ? prev.mark : null,
            error: null,
            note: null
          };
          recs.set(field.jmId, rec);
          if (field.disabled) continue;
          if (field.controlType === "password" || SECRET_RE.test(`${field.label} ${field.name || ""} ${field.autocomplete || ""}`)) {
            rec.note = "Enter this yourself";
            continue;
          }
          if (!dom.isEmpty(field, current)) continue;
          if (prev && prev.filledByBot && prev.touched) continue;
          const fill = planFor(field, mapping);
          if (!fill) continue;
          try {
            const back = await dom.fillField(field, fill, payload.docs);
            rec.filledByBot = true;
            rec.botValue = back;
            rec.fromMemory = Boolean(mapping.fromMemory);
            if (mapping.plan === "CONFIRM") rec.note = `Check this: ${mapping.reason}`;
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
      const showBot = !payload || !payload.settings || payload.settings.markFilled !== false;
      if (dom.isEmpty(f, v)) {
        if (rec.filledByBot && dom.sameText(v, rec.botValue)) return null;
        if (f.required === true) return "req";
        if (rec.mapping && rec.mapping.status === "OPTIONAL_NOT_FILLED" && /^Not applicable/.test(rec.mapping.reason || "")) return null;
        return "opt";
      }
      if (rec.stored && dom.sameText(v, rec.storedValue)) return "saved";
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
    function counts() {
      const c = { filled: 0, fromMemory: 0, required: 0, optional: 0, user: 0, declarations: 0, failed: 0 };
      for (const r of recs.values()) {
        if (r.gone) continue;
        if (r.mark === "bot") {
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
      const sum = { filled: 0, fromMemory: 0, required: 0, optional: 0, user: 0, declarations: 0, failed: 0 };
      for (const c of Object.values(frameCounts)) for (const k of Object.keys(sum)) sum[k] += c[k] || 0;
      return sum;
    }
    function renderCounts() {
      if (bar) bar.setCounts(total());
    }
    function reasonOf(r) {
      const m = r.mapping || {};
      if (r.error) return `Couldn't fill it: ${r.error}.`;
      if (m.isDeclaration || r.field.controlType === "checkbox" && CONSENT_RE.test(r.field.label)) return "Declaration \u2014 read it and tick it yourself.";
      if (r.note) return r.note;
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
      const list = live.filter((r2) => r2.mark === "req").concat(live.filter((r2) => r2.mark === "opt"));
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
      bar.message(`${r.mark === "req" ? "Required" : "Optional"}: \u201C${r.field.label}\u201D. ${reasonOf(r)}`, r.mark === "req" ? "err" : "warn");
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
        if (filling) return;
        if (payload) {
          const used = /* @__PURE__ */ new Set();
          await fillPass(used).catch(() => null);
          if (used.size) send({ type: "jm-memory-used", ids: [...used] });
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
        payload = p;
        run += 1;
        listen();
        const used = /* @__PURE__ */ new Set();
        let filled = 0;
        for (let pass = 0; pass < 3; pass += 1) {
          const r = await fillPass(used);
          if (!r.fresh) break;
          filled += r.filled;
          await dom.sleep(450);
        }
        refreshMarks();
        return { ...counts(), filledNow: filled, fields: recs.size, usedMemoryIds: [...used], url: location.href };
      },
      showSummary(summary) {
        if (!isTop) return;
        listen();
        for (const [id, c] of Object.entries(summary.frames || {})) frameCounts[id] = c;
        ensureBar();
        renderCounts();
        const t = total();
        if (!summary.fields) {
          bar.message("No form fields found on this page. Open the application form and press Start automation again.", "warn");
          return;
        }
        const parts = [`Filled ${t.filled} field${t.filled === 1 ? "" : "s"}${t.fromMemory ? ` (${t.fromMemory} from memory)` : ""}.`];
        if (t.required) parts.push(`${t.required} required field${t.required === 1 ? "" : "s"} need${t.required === 1 ? "s" : ""} you (red).`);
        if (t.optional) parts.push(`${t.optional} optional field${t.optional === 1 ? " is" : "s are"} empty (yellow).`);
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
          if (!storable({ label: rec.field.label, controlType: rec.field.controlType, profileKey: m.profileKey, isDeclaration: m.isDeclaration, group: m.group })) continue;
          if (rec.filledByBot && !rec.fromMemory && m.profileKey) {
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
