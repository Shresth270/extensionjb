(() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __commonJS = (cb, mod) => function __require() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };

  // src/shared/storage.js
  var require_storage = __commonJS({
    "src/shared/storage.js"(exports, module) {
      var DEFAULT_SETTINGS2 = {
        fillSensitive: true,
        // date of birth, gender, marital status, disability, Aadhaar name, salary…
        markFilled: true,
        // green outline on fields the bot filled
        relatives: "no"
        // "no" = answer No / NA to "relatives working here"; "ask" = leave for you
      };
      async function loadAll() {
        const s = await chrome.storage.local.get(["profile", "settings", "memory", "docs"]);
        return {
          profile: s.profile || {},
          settings: { ...DEFAULT_SETTINGS2, ...s.settings || {} },
          memory: Array.isArray(s.memory) ? s.memory : [],
          docs: s.docs || {}
        };
      }
      function profileFilled(profile2) {
        const p = profile2 || {};
        return Boolean(p.personal && (p.personal.firstName || p.personal.fullLegalName) || p.contact && p.contact.email);
      }
      module.exports = { DEFAULT_SETTINGS: DEFAULT_SETTINGS2, loadAll, profileFilled };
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
      function findMatch(memory2, field, { companyName, profileKey } = {}) {
        if (!memory2 || !memory2.length) return null;
        const key = labelKey(field.label);
        const toks = tokensOf(field.label);
        const same = sameQuestionKey(field.label);
        const company = companyName ? normalizeOption(companyName) : null;
        let best = null;
        for (const m of memory2) {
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
      function findRelatives(memory2, companyName) {
        const company = normalizeOption(companyName || "");
        return (memory2 || []).find((m) => m.kind === "RELATIVES" && m.companyScope === company) || null;
      }
      module.exports = { STOP, MATCH_THRESHOLD, tokensOf, labelKey, companyTokens, scopeFor, jaccard, findMatch, findRelatives, sameQuestionKey };
    }
  });

  // src/shared/memoryStore.js
  var require_memoryStore = __commonJS({
    "src/shared/memoryStore.js"(exports, module) {
      var { labelKey, tokensOf, scopeFor } = require_memoryMatch();
      var { normalizeLabel } = require_normalize();
      var CONSENT_RE = /\b(declar\w*|i agree|agree to|accept\w*|consent\w*|certif\w*|acknowledg\w*|terms|privacy|authori[sz]\w*|undertak\w*|attest\w*|signature)\b/i;
      var SECRET_RE = /\b(password|passcode|otp|one[- ]time|captcha|verification code|security code|pin code for login|cvv|card number)\b/i;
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
      function sameQuestion2(a, b) {
        if ((a.companyScope || null) !== (b.companyScope || null)) return false;
        if (a.profileKey && b.profileKey) return a.profileKey === b.profileKey;
        return a.labelKey === b.labelKey;
      }
      function upsertAll(memory2, incoming, now = (/* @__PURE__ */ new Date()).toISOString()) {
        const next = [...memory2 || []];
        let added = 0;
        let updated = 0;
        for (const raw of incoming || []) {
          const entry = makeEntry(raw, now);
          const i = next.findIndex((m) => m.kind === "FIELD" && sameQuestion2(m, entry));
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
      function markUsed(memory2, ids, now = (/* @__PURE__ */ new Date()).toISOString()) {
        const used = new Set(ids || []);
        if (!used.size) return memory2;
        return (memory2 || []).map((m) => used.has(m.id) ? { ...m, timesUsed: (m.timesUsed || 0) + 1, lastUsedAt: now } : m);
      }
      function forMatching(memory2) {
        return (memory2 || []).map((m) => ({ ...m, _id: m.id }));
      }
      function storable({ label, controlType, profileKey, isDeclaration, group }) {
        if (["password", "file"].includes(controlType)) return false;
        if (isDeclaration || group) return false;
        if (profileKey && NOT_REMEMBERED_KEYS.has(profileKey)) return false;
        if (SECRET_RE.test(label || "")) return false;
        if (controlType === "checkbox" && CONSENT_RE.test(label || "")) return false;
        return true;
      }
      module.exports = { makeEntry, upsertAll, markUsed, forMatching, storable, sameQuestion: sameQuestion2, CONSENT_RE, SECRET_RE, NOT_REMEMBERED_KEYS };
    }
  });

  // src/options/options.js
  var { DEFAULT_SETTINGS } = require_storage();
  var { sameQuestion } = require_memoryStore();
  var $ = (s, root = document) => root.querySelector(s);
  var esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  var MAX_FILE = 8 * 1024 * 1024;
  var YES_NO = "yesno";
  var f = (k, label, type = "text", extra = {}) => ({ k, label, type, ...extra });
  var SECTIONS = [
    {
      title: "Name",
      fields: [
        f("personal.salutation", "Salutation", "select", { options: ["", "Mr.", "Ms.", "Mrs.", "Dr.", "Mx."] }),
        f("personal.firstName", "First name"),
        f("personal.middleName", "Middle name"),
        f("personal.lastName", "Last name"),
        f("personal.fullLegalName", "Full name (as on documents)", "text", { ph: "Leave blank to use first + middle + last" }),
        f("personal.preferredName", "Preferred name")
      ]
    },
    {
      title: "Personal details",
      fields: [
        f("personal.dateOfBirth", "Date of birth", "date", { sens: true }),
        f("personal.gender", "Gender", "select", { sens: true, options: ["", "Male", "Female", "Non-binary", "Prefer not to say"] }),
        f("personal.maritalStatus", "Marital status", "select", { sens: true, options: ["", "Single", "Married", "Divorced", "Widowed", "Prefer not to say"] }),
        f("personal.nationality", "Nationality", "text", { sens: true, ph: "e.g. Indian" }),
        f("personal.aadhaarName", "Name as per Aadhaar", "text", { sens: true }),
        f("personal.restartingAfterCareerBreak", "Restarting after a career break?", YES_NO, { sens: true })
      ]
    },
    {
      title: "Contact",
      fields: [
        f("contact.email", "Email", "email"),
        f("contact.phoneCountryCode", "Phone country code", "text", { ph: "+91" }),
        f("contact.phone", "Phone number", "tel"),
        f("contact.alternatePhone", "Alternate phone", "tel"),
        f("contact.linkedinUrl", "LinkedIn URL", "url"),
        f("contact.githubUrl", "GitHub URL", "url"),
        f("contact.portfolioUrl", "Portfolio / website", "url")
      ]
    },
    {
      title: "Address",
      fields: [
        f("address.line1", "Address line 1"),
        f("address.line2", "Address line 2"),
        f("address.city", "City"),
        f("address.state", "State"),
        f("address.postalCode", "PIN / postal code"),
        f("address.country", "Country", "text", { ph: "e.g. India" })
      ]
    },
    {
      title: "Education",
      fields: [
        f("education.college", "College / university"),
        f("education.degree", "Degree", "text", { ph: "e.g. B.Tech" }),
        f("education.branch", "Branch / major", "text", { ph: "e.g. Information Technology" }),
        f("education.cgpa", "CGPA", "text", { ph: "e.g. 8.6" }),
        f("education.graduationDate", "Graduation (month)", "month"),
        f("education.class12", "Class 12 score", "text", { ph: "e.g. 92%" }),
        f("education.class10", "Class 10 score", "text", { ph: "e.g. 95%" })
      ]
    },
    { title: "Skills", fields: [f("skills", "Skills (comma separated)", "csv", { wide: true, ph: "Node.js, Express, MongoDB, React, \u2026" })] },
    {
      title: "Current work",
      fields: [
        f("professional.employmentStatus", "Status", "select", { options: ["", "Student / fresher", "Employed", "Not employed"] }),
        f("professional.currentCompany", "Current company"),
        f("professional.currentDesignation", "Current designation"),
        f("professional.currentDepartment", "Current department"),
        f("professional.currentIndustry", "Current industry"),
        f("professional.totalExperienceMonths", "Total experience (months)", "number"),
        f("professional.relevantExperienceMonths", "Relevant experience (months)", "number")
      ]
    },
    {
      title: "Employment history",
      list: "employmentHistory",
      noun: "job",
      item: [
        f("company", "Company"),
        f("designation", "Designation"),
        f("department", "Department / function"),
        f("industry", "Industry"),
        f("city", "City"),
        f("state", "State"),
        f("country", "Country"),
        f("startDate", "Start date", "date"),
        f("endDate", "End date", "date"),
        f("currentlyWorking", "I work here now", "checkbox"),
        f("skills", "Skills used (comma separated)", "csv", { wide: true })
      ]
    },
    {
      title: "Salary",
      fields: [
        f("compensation.currentFixedAnnual", "Current fixed pay (per year)", "number", { sens: true }),
        f("compensation.currentVariableAnnual", "Current variable pay (per year)", "number", { sens: true }),
        f("compensation.currentCtc", "Current CTC", "number", { sens: true }),
        f("compensation.expectedCtc", "Expected CTC", "number", { sens: true }),
        f("compensation.otherBenefits", "Other benefits", "text", { sens: true })
      ]
    },
    {
      title: "Notice period & joining",
      fields: [
        f("notice.servingNotice", "Serving notice now?", YES_NO),
        f("notice.noticePeriodDays", "Notice period (days)", "number"),
        f("notice.noticeStartDate", "Notice started on", "date"),
        f("notice.lastWorkingDay", "Last working day", "date"),
        f("notice.earliestJoiningDate", "Earliest joining date", "date"),
        f("preferences.willingToRelocate", "Willing to relocate?", YES_NO)
      ]
    },
    {
      title: "Languages",
      list: "languages",
      noun: "language",
      item: [
        f("language", "Language"),
        f("speaking", "Speaking", "text", { list: "levels" }),
        f("reading", "Reading", "text", { list: "levels" }),
        f("writing", "Writing", "text", { list: "levels" })
      ]
    },
    {
      title: "Disability",
      fields: [
        f("disability.hasDisability", "Person with a disability?", YES_NO, { sens: true }),
        f("disability.type", "Type of disability", "text", { sens: true }),
        f("disability.percentage", "Percentage", "number", { sens: true }),
        f("disability.issuingAuthority", "Issuing authority", "text", { sens: true }),
        f("disability.certificateDate", "Certificate date", "date", { sens: true }),
        f("disability.certificateNumber", "Certificate / UDID number", "text", { sens: true })
      ]
    },
    {
      title: "About you",
      fields: [
        f("additional.professionalAchievements", "Achievements", "textarea", { wide: true }),
        f("additional.extracurricularAcademicProfessional", "Extracurricular, academic and professional activities", "textarea", { wide: true }),
        f("additional.hobbiesInterests", "Hobbies and interests", "textarea", { wide: true })
      ]
    }
  ];
  var getPath = (o, p) => p.split(".").reduce((x, k) => x == null ? void 0 : x[k], o);
  function setPath(o, p, v) {
    const ks = p.split(".");
    let cur = o;
    for (const k of ks.slice(0, -1)) cur = cur[k] && typeof cur[k] === "object" ? cur[k] : cur[k] = {};
    cur[ks[ks.length - 1]] = v;
  }
  function toInput(def, v) {
    if (def.type === YES_NO) return v === true ? "yes" : v === false ? "no" : "";
    if (def.type === "csv") return Array.isArray(v) ? v.join(", ") : v || "";
    if (def.type === "number") return typeof v === "number" ? String(v) : "";
    return v ?? "";
  }
  function fromInput(def, el) {
    if (def.type === "checkbox") return el.checked;
    const raw = el.value.trim();
    if (def.type === YES_NO) return raw === "yes" ? true : raw === "no" ? false : null;
    if (def.type === "csv") return raw ? raw.split(",").map((s) => s.trim()).filter(Boolean) : [];
    if (def.type === "number") return raw === "" || Number.isNaN(Number(raw)) ? null : Number(raw);
    return raw === "" ? null : raw;
  }
  function controlHtml(def, id, value) {
    const common = `id="${id}" data-k="${esc(def.k)}"`;
    if (def.type === "select") return `<select ${common}>${def.options.map((o) => `<option ${o === value ? "selected" : ""} value="${esc(o)}">${esc(o || "\u2014")}</option>`).join("")}</select>`;
    if (def.type === YES_NO) return `<select ${common}><option value="">\u2014</option><option value="yes" ${value === "yes" ? "selected" : ""}>Yes</option><option value="no" ${value === "no" ? "selected" : ""}>No</option></select>`;
    if (def.type === "textarea") return `<textarea ${common} placeholder="${esc(def.ph || "")}">${esc(value)}</textarea>`;
    if (def.type === "checkbox") return `<input type="checkbox" ${common} ${value ? "checked" : ""}>`;
    const type = ["csv"].includes(def.type) ? "text" : def.type;
    return `<input type="${type}" ${common} value="${esc(value)}" placeholder="${esc(def.ph || "")}" ${def.list ? `list="${def.list}"` : ""} ${def.type === "number" ? 'min="0" step="any"' : ""}>`;
  }
  function fieldHtml(def, id, value) {
    if (def.type === "checkbox") return `<label class="check field">${controlHtml(def, id, value)} <span>${esc(def.label)}</span></label>`;
    return `<div class="field ${def.wide ? "wide" : ""}"><label for="${id}">${esc(def.label)}${def.sens ? '<span class="sens">sensitive</span>' : ""}</label>${controlHtml(def, id, value)}</div>`;
  }
  var profile = {};
  var saveTimer = null;
  function saveState(text, dirty) {
    const s = $("#saveState");
    s.textContent = text;
    s.classList.toggle("dirty", Boolean(dirty));
  }
  function queueSave() {
    saveState("Saving\u2026", true);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      profile.personal = profile.personal || {};
      profile.personal.aadhaarNameConfirmed = Boolean(profile.personal.aadhaarName);
      await chrome.storage.local.set({ profile });
      saveState("All changes saved");
    }, 350);
  }
  function renderProfile() {
    const root = $("#profileForm");
    let html = '<datalist id="levels"><option>Basic</option><option>Intermediate</option><option>Advanced</option><option>Fluent</option><option>Native</option></datalist>';
    SECTIONS.forEach((sec, si) => {
      html += `<h3>${esc(sec.title)}</h3>`;
      if (sec.list) {
        const items = Array.isArray(profile[sec.list]) ? profile[sec.list] : [];
        items.forEach((item, i) => {
          html += `<div class="list-item" data-list="${sec.list}" data-i="${i}"><div class="list-head"><span>${esc(sec.noun[0].toUpperCase() + sec.noun.slice(1))} ${i + 1}</span><button class="link danger" type="button" data-remove-item>Remove</button></div><div class="grid">`;
          sec.item.forEach((def, j) => {
            html += fieldHtml(def, `l${si}_${i}_${j}`, toInput(def, item[def.k]));
          });
          html += "</div></div>";
        });
        html += `<button class="btn" type="button" data-add="${sec.list}">+ Add ${esc(sec.noun)}</button>`;
      } else {
        html += '<div class="grid">';
        sec.fields.forEach((def, j) => {
          html += fieldHtml(def, `f${si}_${j}`, toInput(def, getPath(profile, def.k)));
        });
        html += "</div>";
      }
    });
    root.innerHTML = html;
  }
  function defFor(el) {
    const item = el.closest("[data-list]");
    if (item) {
      const sec = SECTIONS.find((s) => s.list === item.getAttribute("data-list"));
      return { def: sec.item.find((d) => d.k === el.getAttribute("data-k")), list: sec.list, i: Number(item.getAttribute("data-i")) };
    }
    for (const sec of SECTIONS) {
      const def = (sec.fields || []).find((d) => d.k === el.getAttribute("data-k"));
      if (def) return { def };
    }
    return {};
  }
  function onProfileInput(e) {
    const el = e.target;
    if (!el.matches("[data-k]")) return;
    const { def, list, i } = defFor(el);
    if (!def) return;
    const v = fromInput(def, el);
    if (list) {
      profile[list] = profile[list] || [];
      profile[list][i] = { ...profile[list][i] || {}, [def.k]: v };
    } else setPath(profile, def.k, v);
    queueSave();
  }
  function onProfileClick(e) {
    const add = e.target.closest("[data-add]");
    if (add) {
      const list = add.getAttribute("data-add");
      profile[list] = [...profile[list] || [], {}];
      renderProfile();
      queueSave();
      return;
    }
    const rm = e.target.closest("[data-remove-item]");
    if (rm) {
      const item = rm.closest("[data-list]");
      const list = item.getAttribute("data-list");
      profile[list].splice(Number(item.getAttribute("data-i")), 1);
      renderProfile();
      queueSave();
    }
  }
  function size(n) {
    return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
  }
  async function renderDocs() {
    const { docs = {} } = await chrome.storage.local.get("docs");
    document.querySelectorAll("[data-doc]").forEach((box) => {
      const d = docs[box.getAttribute("data-doc")];
      $("[data-name]", box).textContent = d ? `${d.name} \xB7 ${size(d.size)}` : "No file yet";
      $("[data-name]", box).classList.toggle("muted", !d);
      $("[data-remove]", box).hidden = !d;
    });
  }
  function readAsBase64(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(",")[1] || "");
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });
  }
  function bindDocs() {
    document.querySelectorAll("[data-doc]").forEach((box) => {
      const kind = box.getAttribute("data-doc");
      $("input[type=file]", box).addEventListener("change", async (e) => {
        const file = e.target.files[0];
        e.target.value = "";
        if (!file) return;
        if (file.size > MAX_FILE) {
          alert("That file is larger than 8 MB. Most portals accept up to 2\u20135 MB.");
          return;
        }
        const { docs = {} } = await chrome.storage.local.get("docs");
        docs[kind] = { name: file.name, mimeType: file.type || "application/octet-stream", size: file.size, dataBase64: await readAsBase64(file), savedAt: (/* @__PURE__ */ new Date()).toISOString() };
        await chrome.storage.local.set({ docs });
        renderDocs();
      });
      $("[data-remove]", box).addEventListener("click", async () => {
        const { docs = {} } = await chrome.storage.local.get("docs");
        delete docs[kind];
        await chrome.storage.local.set({ docs });
        renderDocs();
      });
    });
  }
  async function bindSettings() {
    const { settings: stored } = await chrome.storage.local.get("settings");
    const settings = { ...DEFAULT_SETTINGS, ...stored || {} };
    $("#setSensitive").checked = settings.fillSensitive !== false;
    $("#setMarkFilled").checked = settings.markFilled !== false;
    $("#setRelatives").value = settings.relatives === "ask" ? "ask" : "no";
    const save = async () => {
      await chrome.storage.local.set({ settings: { ...settings, fillSensitive: $("#setSensitive").checked, markFilled: $("#setMarkFilled").checked, relatives: $("#setRelatives").value } });
      saveState("All changes saved");
    };
    ["#setSensitive", "#setMarkFilled", "#setRelatives"].forEach((s) => $(s).addEventListener("change", save));
  }
  var memory = [];
  function when(iso) {
    if (!iso) return "never";
    const d = new Date(iso);
    return d.toLocaleDateString(void 0, { day: "numeric", month: "short" });
  }
  function renderMemory() {
    const q = $("#memSearch").value.trim().toLowerCase();
    const rows = memory.filter((m) => m.kind === "FIELD").filter((m) => !q || `${m.label} ${m.value}`.toLowerCase().includes(q)).sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
    $("#memTotal").textContent = memory.length;
    $("#memEmpty").hidden = memory.length > 0;
    $("#memRows").innerHTML = rows.map(
      (m) => `<tr data-id="${esc(m.id)}">
      <td class="q">${esc(m.label)}</td>
      <td class="a"><textarea rows="1" data-edit>${esc(m.value)}</textarea></td>
      <td class="w">${esc(m.companyScope ? `${m.sourceCompany || m.companyScope} only` : m.sourceHost || m.sourceCompany || "any site")}</td>
      <td class="u">${m.timesUsed || 0}\xD7 \xB7 ${esc(when(m.lastUsedAt))}</td>
      <td><button class="link danger" type="button" data-del>Delete</button></td></tr>`
    ).join("");
  }
  async function loadMemory() {
    const s = await chrome.storage.local.get("memory");
    memory = Array.isArray(s.memory) ? s.memory : [];
    renderMemory();
  }
  function bindMemory() {
    $("#memSearch").addEventListener("input", renderMemory);
    $("#memRows").addEventListener("change", async (e) => {
      if (!e.target.matches("[data-edit]")) return;
      const id = e.target.closest("tr").getAttribute("data-id");
      memory = memory.map((m) => m.id === id ? { ...m, value: e.target.value, updatedAt: (/* @__PURE__ */ new Date()).toISOString() } : m);
      await chrome.storage.local.set({ memory });
      saveState("All changes saved");
    });
    $("#memRows").addEventListener("click", async (e) => {
      if (!e.target.matches("[data-del]")) return;
      const id = e.target.closest("tr").getAttribute("data-id");
      memory = memory.filter((m) => m.id !== id);
      await chrome.storage.local.set({ memory });
      renderMemory();
    });
    $("#memClear").addEventListener("click", async () => {
      if (!memory.length || !confirm(`Delete all ${memory.length} remembered answers?`)) return;
      memory = [];
      await chrome.storage.local.set({ memory });
      renderMemory();
    });
  }
  function bindBackup() {
    $("#export").addEventListener("click", async () => {
      const s = await chrome.storage.local.get(["profile", "settings", "memory", "docs"]);
      const data = { app: "job-maxxxing", version: 1, exportedAt: (/* @__PURE__ */ new Date()).toISOString(), profile: s.profile || {}, settings: s.settings || {}, memory: s.memory || [] };
      if ($("#exportDocs").checked) data.docs = s.docs || {};
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `job-maxxxing-backup-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2e3);
      $("#backupMsg").textContent = "Exported. Keep this file private \u2014 it holds your personal details.";
    });
    $("#import").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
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
        if (!Object.keys(next).length) throw new Error("No profile or memory in that file");
        await chrome.storage.local.set(next);
        await init();
        $("#backupMsg").textContent = `Imported ${[next.profile && "profile", next.memory && `${next.memory.length} memory answers`, next.docs && "documents"].filter(Boolean).join(", ")}.`;
      } catch (err) {
        $("#backupMsg").textContent = `Could not import: ${err.message}`;
      }
    });
  }
  async function init() {
    const s = await chrome.storage.local.get("profile");
    profile = s.profile || {};
    renderProfile();
    await renderDocs();
    await loadMemory();
  }
  $("#profileForm").addEventListener("input", onProfileInput);
  $("#profileForm").addEventListener("change", onProfileInput);
  $("#profileForm").addEventListener("click", onProfileClick);
  bindDocs();
  bindSettings();
  bindMemory();
  bindBackup();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.memory) {
      memory = Array.isArray(changes.memory.newValue) ? changes.memory.newValue : [];
      if (!document.activeElement || !document.activeElement.matches("[data-edit]")) renderMemory();
    }
  });
  init();
})();
