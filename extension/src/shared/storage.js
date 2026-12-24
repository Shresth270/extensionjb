// Everything the extension keeps lives in chrome.storage.local on your
// computer: your profile, settings, saved resume / cover letter and the
// bot's memory. Nothing is sent anywhere.
const DEFAULT_SETTINGS = {
  fillSensitive: true, // date of birth, gender, marital status, disability, Aadhaar name, salary…
  markFilled: true, // green outline on fields the bot filled
  relatives: 'no', // "no" = answer No / NA to "relatives working here"; "ask" = leave for you
};

// AI: off until you choose a provider and add your own key.
const DEFAULT_AI = {
  provider: 'off', // gemini | openai | anthropic | custom | off
  apiKey: '',
  model: '',
  baseUrl: '',
  minConfidence: 0.75, // at or above this an AI answer counts as sure
  guesses: true, // also fill the AI's best guesses (from GUESS_FLOOR), marked for checking
  text: true, // also short text questions (not only dropdowns and radios)
};

async function loadAll() {
  const s = await chrome.storage.local.get(['profile', 'settings', 'memory', 'docs', 'ai', 'resumeText']);
  return {
    profile: s.profile || {},
    settings: { ...DEFAULT_SETTINGS, ...(s.settings || {}) },
    memory: Array.isArray(s.memory) ? s.memory : [],
    docs: s.docs || {},
    ai: { ...DEFAULT_AI, ...(s.ai || {}) },
    // the text of the resume that is saved now (not of an older one)
    resumeText: (s.resumeText && s.resumeText.text && s.docs && s.docs.resume && s.resumeText.name === s.docs.resume.name && s.resumeText.text) || '',
  };
}

function profileFilled(profile) {
  const p = profile || {};
  return Boolean((p.personal && (p.personal.firstName || p.personal.fullLegalName)) || (p.contact && p.contact.email));
}

module.exports = { DEFAULT_SETTINGS, DEFAULT_AI, loadAll, profileFilled };
