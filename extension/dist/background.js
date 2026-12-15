(() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __commonJS = (cb, mod) => function __require() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };

  // src/shared/storage.js
  var require_storage = __commonJS({
    "src/shared/storage.js"(exports, module) {
      var DEFAULT_SETTINGS = {
        fillSensitive: true,
        // date of birth, gender, marital status, disability, Aadhaar name, salary…
        markFilled: true,
        // green outline on fields the bot filled
        relatives: "no"
        // "no" = answer No / NA to "relatives working here"; "ask" = leave for you
      };
      async function loadAll2() {
        const s = await chrome.storage.local.get(["profile", "settings", "memory", "docs"]);
        return {
          profile: s.profile || {},
          settings: { ...DEFAULT_SETTINGS, ...s.settings || {} },
          memory: Array.isArray(s.memory) ? s.memory : [],
          docs: s.docs || {}
        };
      }
      function profileFilled2(profile) {
        const p = profile || {};
        return Boolean(p.personal && (p.personal.firstName || p.personal.fullLegalName) || p.contact && p.contact.email);
      }
      module.exports = { DEFAULT_SETTINGS, loadAll: loadAll2, profileFilled: profileFilled2 };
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
      function sameQuestion(a, b) {
        if ((a.companyScope || null) !== (b.companyScope || null)) return false;
        if (a.profileKey && b.profileKey) return a.profileKey === b.profileKey;
        return a.labelKey === b.labelKey;
      }
      function upsertAll2(memory, incoming, now = (/* @__PURE__ */ new Date()).toISOString()) {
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
      function markUsed2(memory, ids, now = (/* @__PURE__ */ new Date()).toISOString()) {
        const used = new Set(ids || []);
        if (!used.size) return memory;
        return (memory || []).map((m) => used.has(m.id) ? { ...m, timesUsed: (m.timesUsed || 0) + 1, lastUsedAt: now } : m);
      }
      function forMatching(memory) {
        return (memory || []).map((m) => ({ ...m, _id: m.id }));
      }
      function storable({ label, controlType, profileKey, isDeclaration, group }) {
        if (["password", "file"].includes(controlType)) return false;
        if (isDeclaration || group) return false;
        if (profileKey && NOT_REMEMBERED_KEYS.has(profileKey)) return false;
        if (SECRET_RE.test(label || "")) return false;
        if (controlType === "checkbox" && CONSENT_RE.test(label || "")) return false;
        return true;
      }
      module.exports = { makeEntry, upsertAll: upsertAll2, markUsed: markUsed2, forMatching, storable, sameQuestion, CONSENT_RE, SECRET_RE, NOT_REMEMBERED_KEYS };
    }
  });

  // src/background.js
  var { loadAll, profileFilled } = require_storage();
  var { upsertAll, markUsed } = require_memoryStore();
  var BLOCKED_URL = /^(chrome|edge|about|chrome-extension|devtools|view-source):|^https:\/\/chrome\.google\.com\/webstore|^https:\/\/chromewebstore\.google\.com/;
  var UserError = class extends Error {
  };
  async function tabInfo(tabId) {
    const tab = await chrome.tabs.get(tabId);
    if (!tab || !tab.url || BLOCKED_URL.test(tab.url)) throw new UserError("Chrome does not let extensions work on this page. Open the job application form and try again.");
    return tab;
  }
  async function inject(tabId) {
    try {
      await chrome.scripting.insertCSS({ target: { tabId, allFrames: true }, files: ["content/marks.css"] });
      await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ["content.js"] });
    } catch (e) {
      await chrome.scripting.insertCSS({ target: { tabId }, files: ["content/marks.css"] }).catch(() => {
      });
      await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
    }
  }
  async function inFrames(tabId, func, args = [], frameIds = null) {
    const target = frameIds ? { tabId, frameIds } : { tabId, allFrames: true };
    try {
      return await chrome.scripting.executeScript({ target, func, args });
    } catch (e) {
      if (frameIds) throw e;
      return chrome.scripting.executeScript({ target: { tabId }, func, args });
    }
  }
  async function tellBar(tabId, text, tone = "") {
    await inFrames(tabId, (t, k) => window.__jm && window.__jm.message(t, k), [text, tone], [0]).catch(() => {
    });
  }
  async function saveLast(tabId, result) {
    await chrome.storage.session.set({ [`last:${tabId}`]: { ...result, at: Date.now() } }).catch(() => {
    });
  }
  async function start(tabId) {
    await tabInfo(tabId);
    const { profile, settings, memory, docs } = await loadAll();
    await inject(tabId);
    const [top] = await inFrames(tabId, () => window.__jm ? window.__jm.pageInfo() : null, [], [0]);
    const info = top && top.result || {};
    const payload = { profile, settings, memory, docs, companyName: info.companyName || null, host: info.host, text: info.text };
    const results = await inFrames(tabId, async (p) => {
      try {
        return window.__jm ? await window.__jm.start(p) : null;
      } catch (e) {
        return { error: String(e && e.message || e) };
      }
    }, [payload]);
    const frames = {};
    const used = [];
    let fields = 0;
    let filledNow = 0;
    const errors = [];
    for (const r of results) {
      const res = r && r.result;
      if (!res) continue;
      if (res.error) {
        errors.push(res.error);
        continue;
      }
      frames[r.frameId] = { filled: res.filled, fromMemory: res.fromMemory, required: res.required, optional: res.optional, user: res.user, declarations: res.declarations, failed: res.failed };
      used.push(...res.usedMemoryIds || []);
      fields += res.fields || 0;
      filledNow += res.filledNow || 0;
    }
    if (used.length) await chrome.storage.local.set({ memory: markUsed(memory, used) });
    const totals = Object.values(frames).reduce((acc, c) => {
      for (const [k, v] of Object.entries(c)) acc[k] = (acc[k] || 0) + (v || 0);
      return acc;
    }, {});
    const summary = { ok: true, fields, filledNow, frames, totals, company: info.companyName || null, host: info.host || null, profileMissing: !profileFilled(profile), errors };
    await inFrames(tabId, (s) => window.__jm && window.__jm.showSummary(s), [summary], [0]).catch(() => {
    });
    await saveLast(tabId, summary);
    return summary;
  }
  async function store(tabId) {
    await tabInfo(tabId);
    await inject(tabId);
    const results = await inFrames(tabId, () => window.__jm ? window.__jm.collect() : null);
    const entries = [];
    let profileChanged = 0;
    for (const r of results) {
      if (!r || !r.result) continue;
      entries.push(...r.result.entries);
      profileChanged += r.result.profileChanged || 0;
    }
    const { memory } = await loadAll();
    const { memory: next, added, updated } = upsertAll(memory, entries);
    if (entries.length) await chrome.storage.local.set({ memory: next });
    await inFrames(tabId, (m) => window.__jm && window.__jm.afterStore({ memory: m }), [next]).catch(() => {
    });
    let text;
    let tone = "ok";
    if (!entries.length) {
      text = "Nothing new to save. Fill the red / yellow fields first, then press Store.";
      tone = "warn";
    } else {
      const bits = [];
      if (added) bits.push(`${added} new answer${added === 1 ? "" : "s"}`);
      if (updated) bits.push(`${updated} updated answer${updated === 1 ? "" : "s"}`);
      text = bits.length ? `Saved ${bits.join(" and ")} to memory. Similar questions will be filled automatically next time.` : "These answers are already in memory.";
    }
    if (profileChanged) text += ` ${profileChanged} changed value${profileChanged === 1 ? "" : "s"} come${profileChanged === 1 ? "s" : ""} from your profile \u2014 update ${profileChanged === 1 ? "it" : "them"} on the profile page.`;
    await tellBar(tabId, text, tone);
    const result = { ok: true, saved: entries.length, added, updated, profileChanged, total: next.length, text };
    await saveLast(tabId, { ...await chrome.storage.session.get(`last:${tabId}`).then((s) => s[`last:${tabId}`]).catch(() => ({})), store: result });
    return result;
  }
  async function run(kind, tabId) {
    try {
      return kind === "start" ? await start(tabId) : await store(tabId);
    } catch (e) {
      const text = e instanceof UserError ? e.message : `Something went wrong: ${e && e.message || e}`;
      if (!(e instanceof UserError)) await tellBar(tabId, text, "err");
      return { ok: false, error: text };
    }
  }
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || typeof msg.type !== "string") return false;
    const tabId = typeof msg.tabId === "number" ? msg.tabId : sender.tab && sender.tab.id;
    if (msg.type === "jm-start" || msg.type === "jm-store") {
      run(msg.type === "jm-start" ? "start" : "store", tabId).then(sendResponse);
      return true;
    }
    if (msg.type === "jm-frame-counts" && sender.tab) {
      chrome.tabs.sendMessage(sender.tab.id, { type: "jm-frame-counts", frameId: sender.frameId, counts: msg.counts }, { frameId: 0 }).catch(() => {
      });
      return false;
    }
    if (msg.type === "jm-memory-used") {
      loadAll().then(({ memory }) => chrome.storage.local.set({ memory: markUsed(memory, msg.ids) })).catch(() => {
      });
      return false;
    }
    return false;
  });
  chrome.commands.onCommand.addListener((command, tab) => {
    if (command === "start-automation" && tab && tab.id) run("start", tab.id);
    if (command === "store-memory" && tab && tab.id) run("store", tab.id);
  });
  chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    if (reason === "install") chrome.runtime.openOptionsPage();
  });
  globalThis.JM = { start: (id) => run("start", id), store: (id) => run("store", id) };
})();
