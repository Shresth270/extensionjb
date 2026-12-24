(() => {
  // src/popup/popup.js
  var $ = (id) => document.getElementById(id);
  var params = new URLSearchParams(location.search);
  async function currentTab() {
    if (params.get("tabId")) return chrome.tabs.get(Number(params.get("tabId")));
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab;
  }
  function message(text, tone = "") {
    const m = $("msg");
    m.hidden = !text;
    m.className = `msg ${tone}`;
    m.textContent = text || "";
  }
  function showCounts(t) {
    if (!t) return;
    $("result").hidden = false;
    $("cFilled").textContent = t.filled || 0;
    $("cRequired").textContent = t.required || 0;
    $("cOptional").textContent = t.optional || 0;
    $("cUser").textContent = t.user || 0;
    $("cAi").textContent = t.ai || 0;
  }
  var PROVIDER_NAMES = { gemini: "Google Gemini", openai: "OpenAI", anthropic: "Anthropic Claude", custom: "OpenAI-compatible" };
  async function showStatus() {
    const { docs = {}, resumeText, ai } = await chrome.storage.local.get(["docs", "resumeText", "ai"]);
    const r = docs.resume;
    const dot = (id, cls) => {
      $(id).className = `sdot ${cls}`;
    };
    if (!r) {
      $("resumeLine").textContent = "Resume: none saved";
      dot("resumeDot", "bad");
    } else {
      const read = resumeText && resumeText.name === r.name && resumeText.text;
      $("resumeLine").textContent = `Resume: ${r.name}${read ? "" : " (text not read)"}`;
      dot("resumeDot", read ? "on" : "off");
    }
    const on = ai && ai.provider && ai.provider !== "off" && (ai.apiKey || ai.provider === "custom");
    $("aiLine").textContent = on ? `AI: ${PROVIDER_NAMES[ai.provider] || ai.provider}${ai.model ? ` \xB7 ${ai.model}` : ""} \xB7 fills at ${Math.round((ai.minConfidence || 0.75) * 100)}%+ sure` : "AI: off (dropdowns and radios it cannot settle stay marked)";
    dot("aiDot", on ? "on" : "off");
  }
  function busy(on) {
    $("start").disabled = on;
    $("store").disabled = on;
  }
  async function refreshMemoryCount() {
    const { memory } = await chrome.storage.local.get("memory");
    $("memCount").textContent = Array.isArray(memory) ? memory.length : 0;
  }
  async function init() {
    const tab = await currentTab();
    let host = "";
    try {
      host = new URL(tab.url).hostname;
    } catch {
      host = "";
    }
    $("site").textContent = host || "This page";
    const { profile } = await chrome.storage.local.get("profile");
    const p = profile || {};
    $("noProfile").hidden = Boolean(p.personal && (p.personal.firstName || p.personal.fullLegalName) || p.contact && p.contact.email);
    await showStatus();
    await refreshMemoryCount();
    const key = `last:${tab.id}`;
    const last = (await chrome.storage.session.get(key).catch(() => ({})))[key];
    if (last && last.host === host) {
      showCounts(last.totals);
      if (last.company) $("company").textContent = last.company;
    }
    const open = (hash) => {
      chrome.tabs.create({ url: chrome.runtime.getURL(`options/options.html${hash || ""}`) });
      window.close();
    };
    $("openProfile").onclick = () => open("");
    $("setup").onclick = () => open("");
    $("openMemory").onclick = () => open("#memory");
    $("start").onclick = async () => {
      busy(true);
      message("Filling the form\u2026");
      const r = await chrome.runtime.sendMessage({ type: "jm-start", tabId: tab.id });
      busy(false);
      if (!r || !r.ok) return message(r && r.error || "Something went wrong.", "err");
      showCounts(r.totals);
      if (r.company) $("company").textContent = r.company;
      await refreshMemoryCount();
      if (!r.fields) return message("No form fields found on this page.", "warn");
      const t = r.totals || {};
      const notes = [];
      if (r.aiError) notes.push(`AI: ${r.aiError}`);
      if (r.resume === "not-found") notes.push("Resume not attached: use the page\u2019s upload button.");
      else if (r.resume === "no-resume") notes.push("No resume saved: add it on the profile page.");
      else if (r.resume === "wrong-type") notes.push("The upload box does not take your resume\u2019s file type.");
      else if (r.resume === "check") notes.push("Resume handed to the upload box: check it shows as attached.");
      if (t.required) message(`${t.required} required field${t.required === 1 ? "" : "s"} need${t.required === 1 ? "s" : ""} you (red).${t.ai ? ` ${t.ai} chosen by AI (violet): check them.` : ""} ${notes.join(" ")}`.trim(), r.aiError ? "err" : "warn");
      else message(`Done.${t.ai ? ` ${t.ai} answers chosen by AI (violet): check them.` : ""} ${notes.join(" ")} Review the form, then press the site\u2019s Submit button.`.replace(/\s+/g, " ").trim(), r.aiError ? "err" : "ok");
    };
    $("details").onclick = async () => {
      message("Collecting page details\u2026");
      const r = await chrome.runtime.sendMessage({ type: "jm-page-details", tabId: tab.id }).catch((e) => ({ ok: false, error: String(e.message || e) }));
      if (!r || !r.ok) return message(r && r.error || "Could not read this page.", "err");
      try {
        await navigator.clipboard.writeText(r.text);
        message("Page details copied: the questions, options and page structure the extension sees, and what it tried for the resume. Your answers are not included. Paste them into your problem report.", "ok");
      } catch {
        const box = document.createElement("textarea");
        box.className = "details";
        box.value = r.text;
        box.readOnly = true;
        $("msg").after(box);
        box.select();
        message("Select all in the box below and copy it.", "warn");
      }
    };
    $("store").onclick = async () => {
      busy(true);
      message("Saving your answers\u2026");
      const r = await chrome.runtime.sendMessage({ type: "jm-store", tabId: tab.id });
      busy(false);
      if (!r || !r.ok) return message(r && r.error || "Something went wrong.", "err");
      await refreshMemoryCount();
      message(r.text, r.saved ? "ok" : "warn");
    };
  }
  init().catch((e) => message(String(e && e.message || e), "err"));
})();
