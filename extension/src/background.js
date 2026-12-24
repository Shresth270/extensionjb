// Background service worker: runs Start automation and Store on the tab you
// are looking at, when you ask (popup button, the bar on the page, or the
// Alt+Shift+F shortcut). It injects the content script into the page and
// its form frames, hands it your profile and memory, and saves the answers
// it collects. It never submits anything.
const { loadAll, profileFilled } = require('./shared/storage');
const { upsertAll, markUsed } = require('./shared/memoryStore');
const ai = require('./shared/ai');
const prompts = require('./shared/aiPrompts');
const { armUploadInPage, disarmUploadInPage } = require('./shared/armUpload');

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, your time zone
const RESUME_RANK = ['attached', 'check', 'wrong-type', 'not-found', 'no-resume', 'none'];

const BLOCKED_URL = /^(chrome|edge|about|chrome-extension|devtools|view-source):|^https:\/\/chrome\.google\.com\/webstore|^https:\/\/chromewebstore\.google\.com/;

class UserError extends Error {}

async function tabInfo(tabId) {
  const tab = await chrome.tabs.get(tabId);
  if (!tab || !tab.url || BLOCKED_URL.test(tab.url)) throw new UserError('Chrome does not let extensions work on this page. Open the job application form and try again.');
  return tab;
}

// Content script + marks in every frame of the tab (forms are often in an iframe).
async function inject(tabId) {
  try {
    await chrome.scripting.insertCSS({ target: { tabId, allFrames: true }, files: ['content/marks.css'] });
    await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['content.js'] });
  } catch (e) {
    // A frame we may not touch: work in the main page only.
    await chrome.scripting.insertCSS({ target: { tabId }, files: ['content/marks.css'] }).catch(() => {});
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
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

async function tellBar(tabId, text, tone = '') {
  await inFrames(tabId, (t, k) => window.__jm && window.__jm.message(t, k), [text, tone], [0]).catch(() => {});
}

async function saveLast(tabId, result) {
  await chrome.storage.session.set({ [`last:${tabId}`]: { ...result, at: Date.now() } }).catch(() => {});
}

async function start(tabId) {
  await tabInfo(tabId);
  const { profile, settings, memory, docs, ai: aiCfg, resumeText } = await loadAll();
  await inject(tabId);
  const [top] = await inFrames(tabId, () => (window.__jm ? window.__jm.pageInfo() : null), [], [0]);
  const info = (top && top.result) || {};
  // The page gets your profile and files, never the AI key: the AI is called from here.
  const aiInfo = { enabled: ai.ready(aiCfg), minConfidence: Number(aiCfg.minConfidence) || 0.75, guesses: aiCfg.guesses !== false, text: aiCfg.text !== false };
  const payload = { profile, settings, memory, docs, ai: aiInfo, companyName: info.companyName || null, host: info.host, text: info.text };
  const results = await inFrames(tabId, async (p) => {
    try {
      return window.__jm ? await window.__jm.start(p) : null;
    } catch (e) {
      return { error: String((e && e.message) || e) };
    }
  }, [payload]);

  const frames = {};
  const used = [];
  let fields = 0;
  let filledNow = 0;
  let resumeMissing = false;
  let resume = 'none';
  let aiError = null;
  let aiAsked = 0;
  let aiGuessed = 0;
  const errors = [];
  for (const r of results) {
    const res = r && r.result;
    if (!res) continue;
    if (res.error) {
      errors.push(res.error);
      continue;
    }
    frames[r.frameId] = { filled: res.filled, fromMemory: res.fromMemory, ai: res.ai || 0, required: res.required, optional: res.optional, user: res.user, declarations: res.declarations, failed: res.failed, unread: res.unread || 0 };
    if (res.resumeMissing) resumeMissing = true;
    const rs = res.resume && res.resume.status;
    if (rs && RESUME_RANK.indexOf(rs) < RESUME_RANK.indexOf(resume)) resume = rs;
    if (res.aiInfo && res.aiInfo.error) aiError = res.aiInfo.error;
    if (res.aiInfo) aiAsked += res.aiInfo.asked || 0;
    if (res.aiInfo) aiGuessed += res.aiInfo.guessed || 0;
    used.push(...(res.usedMemoryIds || []));
    fields += res.fields || 0;
    filledNow += res.filledNow || 0;
  }
  if (used.length) await chrome.storage.local.set({ memory: markUsed(memory, used) });

  const totals = Object.values(frames).reduce((acc, c) => {
    for (const [k, v] of Object.entries(c)) acc[k] = (acc[k] || 0) + (v || 0);
    return acc;
  }, {});
  const summary = {
    ok: true,
    fields,
    filledNow,
    frames,
    totals,
    company: info.companyName || null,
    host: info.host || null,
    profileMissing: !profileFilled(profile),
    resumeMissing: resume === 'no-resume' || (resumeMissing && resume !== 'attached'),
    resume: resume === 'none' ? null : resume,
    aiOff: !aiInfo.enabled,
    resumeUnread: Boolean(aiInfo.enabled && docs.resume && !resumeText),
    aiError,
    aiAsked,
    aiGuessed,
    errors,
  };
  await inFrames(tabId, (s) => window.__jm && window.__jm.showSummary(s), [summary], [0]).catch(() => {});
  await saveLast(tabId, summary);
  return summary;
}

async function store(tabId) {
  await tabInfo(tabId);
  await inject(tabId);
  const results = await inFrames(tabId, () => (window.__jm ? window.__jm.collect() : null));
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
  await inFrames(tabId, (m) => window.__jm && window.__jm.afterStore({ memory: m }), [next]).catch(() => {});

  let text;
  let tone = 'ok';
  if (!entries.length) {
    text = 'Nothing new to save. Fill the red / yellow fields first, then press Store.';
    tone = 'warn';
  } else {
    const bits = [];
    if (added) bits.push(`${added} new answer${added === 1 ? '' : 's'}`);
    if (updated) bits.push(`${updated} updated answer${updated === 1 ? '' : 's'}`);
    text = bits.length ? `Saved ${bits.join(' and ')} to memory. Similar questions will be filled automatically next time.` : 'These answers are already in memory.';
  }
  if (profileChanged) text += ` ${profileChanged} changed value${profileChanged === 1 ? '' : 's'} come${profileChanged === 1 ? 's' : ''} from your profile — update ${profileChanged === 1 ? 'it' : 'them'} on the profile page.`;
  await tellBar(tabId, text, tone);
  const result = { ok: true, saved: entries.length, added, updated, profileChanged, total: next.length, text };
  await saveLast(tabId, { ...(await chrome.storage.session.get(`last:${tabId}`).then((s) => s[`last:${tabId}`]).catch(() => ({}))), store: result });
  return result;
}

// ---------------------------------------------------------------- AI
const CHUNK = 50;

async function aiDecide(questions, job) {
  const { profile, settings, memory, ai: cfg, resumeText } = await loadAll();
  if (!ai.ready(cfg)) return { error: 'AI is not set up. Add a provider and key on the profile page.' };
  const base = {
    today: today(),
    job,
    profile: prompts.profileForAI(profile, { fillSensitive: settings.fillSensitive !== false }),
    resumeText,
    memory: prompts.memoryForAI(memory, job && job.company),
    fillSensitive: settings.fillSensitive !== false,
  };
  const answers = [];
  for (let i = 0; i < questions.length; i += CHUNK) {
    const part = questions.slice(i, i + CHUNK);
    const { system, user } = prompts.buildDecisionPrompt({ ...base, questions: part });
    const json = await ai.chatJson(cfg, system, user);
    answers.push(...prompts.parseDecisions(json, part));
  }
  return { answers };
}

async function aiProfile(text) {
  const { ai: cfg, resumeText } = await loadAll();
  const source = text || resumeText;
  if (!source) return { error: 'No resume text yet. Upload your resume first.' };
  if (!ai.ready(cfg)) return { profile: prompts.basicProfileFromText(source), basic: true };
  const { system, user } = prompts.buildProfilePrompt(source, today());
  const json = await ai.chatJson(cfg, system, user, { maxTokens: 8000 });
  return { profile: prompts.cleanProfile(json), basic: false };
}

async function aiTest(cfg) {
  const models = await ai.listModels(cfg);
  return { ok: true, models: models.slice(0, 200) };
}

// For a few seconds, the page's own "open the file picker" is answered with
// the resume (see shared/armUpload.js). Only in the frame that asked.
async function armUpload(tabId, frameId) {
  const { docs } = await loadAll();
  const doc = docs && docs.resume;
  if (!doc || !doc.dataBase64) return { ok: false };
  await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId || 0] },
    world: 'MAIN',
    func: armUploadInPage,
    args: [doc.dataBase64, doc.name, doc.mimeType || 'application/octet-stream', 8000],
  });
  return { ok: true };
}

// "Copy page details": what the extension sees in every frame of the tab, as
// text to paste into a problem report. Questions, options, the page's
// structure and what the resume step tried; never typed values or the AI key.
async function pageDetails(tabId) {
  await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['content.js'] }).catch(() => null);
  const results = await chrome.scripting
    .executeScript({
      target: { tabId, allFrames: true },
      func: () => {
        try {
          return window.__jm && window.__jm.diagnose ? window.__jm.diagnose() : null;
        } catch (e) {
          return { error: String((e && e.message) || e) };
        }
      },
    })
    .catch((e) => [{ frameId: 0, result: { error: String((e && e.message) || e) } }]);
  const { settings, docs, profile, memory, ai: aiCfg, resumeText } = await loadAll();
  const lines = [];
  lines.push(`Job Maxxxing page details, ${new Date().toISOString()}`);
  lines.push(`Extension ${chrome.runtime.getManifest().version} · ${(navigator.userAgent.match(/Chrome\/[\d.]+/) || ['Chrome'])[0]}`);
  const resume = docs && docs.resume;
  lines.push(
    `Resume saved: ${resume ? `yes (${String(resume.name).split('.').pop()}, ${Math.round((resume.size || 0) / 1024)} KB, text read: ${resumeText ? 'yes' : 'no'})` : 'no'} · profile filled: ${profileFilled(profile) ? 'yes' : 'no'} · stored answers: ${(memory || []).length} · AI: ${ai.ready(aiCfg) ? `${aiCfg.provider} ${aiCfg.model || '(default model)'}, sure from ${Math.round((aiCfg.minConfidence || 0.75) * 100)}%, best guesses ${aiCfg.guesses === false ? 'off' : 'on'}` : 'off'} · fill sensitive: ${settings.fillSensitive ? 'on' : 'off'}`
  );
  for (const r of results.sort((a, b) => a.frameId - b.frameId)) {
    const d = r && r.result;
    if (!d) continue;
    lines.push('');
    if (d.error) {
      lines.push(`== frame ${r.frameId}: error ${d.error}`);
      continue;
    }
    lines.push(`== frame ${r.frameId} (${d.frame}) ${d.page} "${d.title}"`);
    if (d.scanError) lines.push(`Scan error: ${d.scanError}`);
    lines.push(`Fields found: ${(d.fields || []).length}`);
    for (const f of d.fields || []) {
      lines.push(`- "${f.label}" ${f.type} required=${f.required} mark=${f.mark} filled=${f.filled}${f.options ? ` options ${f.options}` : ''}${f.why ? ` · ${f.why}` : ''}`);
    }
    if (d.resume) {
      lines.push(`Resume: ${d.resume.status}${d.resume.how ? ` (${d.resume.how})` : ''}`);
      for (const t of d.resume.tried || []) lines.push(`  · ${t}`);
    }
    if ((d.frames || []).length) lines.push(`Frames: ${d.frames.join(' ; ')}`);
    if ((d.structure || []).length) {
      lines.push('Structure:');
      for (const l of d.structure) lines.push(`  ${l}`);
    }
  }
  return { ok: true, text: lines.join('\n') };
}

// An upload button opened a file picker in its own frame: put the content
// script in it and hand it the resume (only frames the page just opened).
async function resumeInFrames(tabId, srcs, since) {
  const { docs } = await loadAll();
  const doc = docs && docs.resume;
  if (!doc || !doc.dataBase64) return { given: false };
  await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['content.js'] }).catch(() => null);
  const results = await chrome.scripting
    .executeScript({
      target: { tabId, allFrames: true },
      func: async (d, s, t) => {
        try {
          return window.__jm && window.__jm.uploadHere ? await window.__jm.uploadHere(d, s, t) : null;
        } catch (e) {
          return { given: false, error: String((e && e.message) || e) };
        }
      },
      args: [doc, srcs, since],
    })
    .catch(() => []);
  const done = results.map((r) => r && r.result).filter(Boolean);
  return { given: done.some((r) => r.given), pressed: done.some((r) => r.pressed), trace: done.flatMap((r) => r.trace || (r.error ? [`error: ${r.error}`] : [])) };
}

const asError = (e) => ({ error: e instanceof ai.AiError ? e.message : `Something went wrong: ${(e && e.message) || e}` });

async function run(kind, tabId) {
  try {
    return kind === 'start' ? await start(tabId) : await store(tabId);
  } catch (e) {
    const text = e instanceof UserError ? e.message : `Something went wrong: ${(e && e.message) || e}`;
    if (!(e instanceof UserError)) await tellBar(tabId, text, 'err');
    return { ok: false, error: text };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string') return false;
  const tabId = typeof msg.tabId === 'number' ? msg.tabId : sender.tab && sender.tab.id;
  if (msg.type === 'jm-start' || msg.type === 'jm-store') {
    run(msg.type === 'jm-start' ? 'start' : 'store', tabId).then(sendResponse);
    return true;
  }
  if (msg.type === 'jm-ai-decide') {
    aiDecide(msg.questions || [], msg.job || {}).then(sendResponse, (e) => sendResponse(asError(e)));
    return true;
  }
  if (msg.type === 'jm-ai-profile') {
    aiProfile(msg.text).then(sendResponse, (e) => sendResponse(asError(e)));
    return true;
  }
  if (msg.type === 'jm-ai-test') {
    aiTest(msg.cfg || {}).then(sendResponse, (e) => sendResponse(asError(e)));
    return true;
  }
  if (msg.type === 'jm-arm-upload' && sender.tab) {
    armUpload(sender.tab.id, sender.frameId).then(sendResponse, () => sendResponse({ ok: false }));
    return true;
  }
  if (msg.type === 'jm-page-details' && typeof tabId === 'number') {
    pageDetails(tabId).then(sendResponse, (e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true;
  }
  if (msg.type === 'jm-resume-in-frames' && sender.tab) {
    resumeInFrames(sender.tab.id, msg.srcs || [], Number(msg.since) || 0).then(sendResponse, () => sendResponse({ given: false }));
    return true;
  }
  if (msg.type === 'jm-disarm-upload' && sender.tab) {
    chrome.scripting
      .executeScript({ target: { tabId: sender.tab.id, frameIds: [sender.frameId || 0] }, world: 'MAIN', func: disarmUploadInPage })
      .then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }
  if (msg.type === 'jm-frame-counts' && sender.tab) {
    chrome.tabs.sendMessage(sender.tab.id, { type: 'jm-frame-counts', frameId: sender.frameId, counts: msg.counts }, { frameId: 0 }).catch(() => {});
    return false;
  }
  if (msg.type === 'jm-memory-used') {
    loadAll()
      .then(({ memory }) => chrome.storage.local.set({ memory: markUsed(memory, msg.ids) }))
      .catch(() => {});
    return false;
  }
  return false;
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'start-automation' && tab && tab.id) run('start', tab.id);
  if (command === 'store-memory' && tab && tab.id) run('store', tab.id);
});

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason === 'install') chrome.runtime.openOptionsPage();
  if (reason === 'update') {
    // A resume saved by an older version has not been read yet: the profile
    // page reads it when it opens.
    const s = await chrome.storage.local.get(['docs', 'resumeText']);
    const r = s.docs && s.docs.resume;
    if (r && !(s.resumeText && s.resumeText.name === r.name)) chrome.runtime.openOptionsPage();
  }
});

// For the automated tests (and the console): JM.start(tabId), JM.store(tabId).
globalThis.JM = { start: (id) => run('start', id), store: (id) => run('store', id), details: (id) => pageDetails(id) };
