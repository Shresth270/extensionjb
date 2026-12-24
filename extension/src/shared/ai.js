// One small client for the AI providers the extension can use. Calls are
// made from the background worker with your own API key; the key stays in
// this browser's extension storage and is never logged or put in a page.
const PROVIDERS = {
  gemini: {
    label: 'Google Gemini',
    defaultModel: 'gemini-3.8-flash',
    suggestions: ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.6-flash'],
    keyUrl: 'https://aistudio.google.com/apikey',
    base: 'https://generativelanguage.googleapis.com/v1beta',
  },
  openai: {
    label: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    suggestions: ['gpt-4o-mini', 'gpt-4.1-mini'],
    keyUrl: 'https://platform.openai.com/api-keys',
    base: 'https://api.openai.com/v1',
  },
  anthropic: {
    label: 'Anthropic Claude',
    defaultModel: 'claude-haiku-5-5',
    suggestions: ['claude-haiku-5-5', 'claude-sonnet-5-5'],
    keyUrl: 'https://console.anthropic.com/settings/keys',
    base: 'https://api.anthropic.com/v1',
  },
  custom: {
    label: 'OpenAI-compatible (Groq, OpenRouter, Ollama…)',
    defaultModel: '',
    suggestions: [],
    keyUrl: null,
    base: '',
  },
};

const TIMEOUT_MS = 90000;

class AiError extends Error {}

function ready(cfg) {
  if (!cfg || !cfg.provider || cfg.provider === 'off' || !PROVIDERS[cfg.provider]) return false;
  if (cfg.provider === 'custom') return Boolean(cfg.baseUrl && cfg.model);
  return Boolean(cfg.apiKey);
}

function modelOf(cfg) {
  return (cfg.model || '').trim() || PROVIDERS[cfg.provider].defaultModel;
}

function baseOf(cfg) {
  return ((cfg.provider === 'custom' ? cfg.baseUrl : cfg.baseUrl || PROVIDERS[cfg.provider].base) || '').replace(/\/+$/, '');
}

// The JSON object in a reply, with or without ``` fences or text around it.
function extractJson(text) {
  if (!text) return null;
  const cleaned = String(text).replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function friendly(status, body, provider) {
  const name = PROVIDERS[provider] ? PROVIDERS[provider].label : 'The AI provider';
  const detail = (body && (body.error?.message || body.error?.status || body.message)) || '';
  if (status === 400 && /api key|api_key|API_KEY_INVALID/i.test(detail)) return `${name} says the API key is not valid. Check it in Settings.`;
  if (status === 401 || status === 403) return `${name} refused the API key (${status}). Check it in Settings.`;
  if (status === 404) return `${name} does not know the model "${detail.match(/models\/([\w.-]+)/)?.[1] || ''}". Pick another model in Settings.`.replace(' ""', '');
  if (status === 429) return `${name} says you have hit its rate or usage limit. Wait a minute, or check your plan.`;
  if (status >= 500) return `${name} had a server error (${status}). Try again in a moment.`;
  return `${name} returned an error (${status})${detail ? `: ${String(detail).slice(0, 200)}` : ''}`;
}

async function request(url, init, provider) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(url, { ...init, signal: controller.signal });
  } catch (e) {
    throw new AiError(e.name === 'AbortError' ? 'The AI took too long to answer. Try again.' : `Could not reach the AI provider (${e.message}). Check your internet connection.`);
  } finally {
    clearTimeout(timer);
  }
  let body = null;
  const raw = await res.text();
  try {
    body = JSON.parse(raw);
  } catch {
    body = { message: raw.slice(0, 300) };
  }
  if (!res.ok) {
    const err = new AiError(friendly(res.status, body, provider));
    err.status = res.status;
    err.detail = JSON.stringify(body).slice(0, 500);
    throw err;
  }
  return body;
}

/** Ask for a JSON answer. Returns the parsed object. */
async function chatJson(cfg, system, user, { maxTokens = 8000 } = {}) {
  if (!ready(cfg)) throw new AiError('AI is not set up. Add a provider and key on the profile page under AI.');
  const model = modelOf(cfg);
  const base = baseOf(cfg);
  let text = '';

  if (cfg.provider === 'gemini') {
    const body = await request(
      `${base}/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1, maxOutputTokens: maxTokens },
        }),
      },
      cfg.provider
    );
    const parts = body?.candidates?.[0]?.content?.parts || [];
    text = parts.filter((p) => !p.thought).map((p) => p.text || '').join('');
    if (!text && body?.promptFeedback?.blockReason) throw new AiError(`Gemini blocked the request (${body.promptFeedback.blockReason}).`);
  } else if (cfg.provider === 'anthropic') {
    const body = await request(
      `${base}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': cfg.apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({ model, max_tokens: maxTokens, temperature: 0.1, system, messages: [{ role: 'user', content: user }] }),
      },
      cfg.provider
    );
    text = (body?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  } else {
    // OpenAI and OpenAI-compatible chat completions
    const headers = { 'Content-Type': 'application/json' };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
    const make = (opts) => ({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      ...(opts.temperature ? { temperature: 0.1 } : {}),
      ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
    });
    let body;
    try {
      body = await request(`${base}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(make({ temperature: true, json: true })) }, cfg.provider);
    } catch (e) {
      // Some models refuse a temperature or JSON mode: try once without them.
      if (e.status !== 400) throw e;
      body = await request(`${base}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(make({ temperature: false, json: !/response_format|json/i.test(e.detail || '') })) }, cfg.provider);
    }
    text = body?.choices?.[0]?.message?.content || '';
  }

  const json = extractJson(text);
  if (!json) throw new AiError('The AI answered, but not in the expected format. Try again, or pick another model.');
  return json;
}

/** Models your key can use (to check the key and fill the model list). */
async function listModels(cfg) {
  const base = baseOf(cfg);
  if (cfg.provider === 'gemini') {
    const body = await request(`${base}/models?pageSize=200`, { headers: { 'x-goog-api-key': cfg.apiKey } }, cfg.provider);
    return (body.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => String(m.name).replace(/^models\//, ''))
      .filter((n) => /gemini/i.test(n));
  }
  if (cfg.provider === 'anthropic') {
    const body = await request(`${base}/models?limit=100`, { headers: { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } }, cfg.provider);
    return (body.data || []).map((m) => m.id);
  }
  const headers = cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {};
  const body = await request(`${base}/models`, { headers }, cfg.provider);
  return (body.data || body.models || []).map((m) => m.id || m.name).filter(Boolean);
}

module.exports = { PROVIDERS, AiError, ready, modelOf, chatJson, listModels, extractJson };
