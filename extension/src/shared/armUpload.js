// Kept apart from the content script so the background worker can inject
// it on its own with chrome.scripting (world: 'MAIN').
// Runs in the PAGE's own context (injected by the background worker): for a
// few seconds, the page's request to open a file picker is answered with the
// resume. Restores everything after the first use or the time limit.
function armUploadInPage(b64, name, type, ms) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  const file = new File([bytes], name, { type, lastModified: Date.now() });
  const proto = HTMLInputElement.prototype;
  if (proto.__jmArmed) return true;
  const origClick = proto.click;
  const origPicker = proto.showPicker;
  let used = false;
  const restore = () => {
    proto.click = origClick;
    if (origPicker) proto.showPicker = origPicker;
    window.removeEventListener('click', onClick, true);
    delete proto.__jmArmed;
  };
  const giveTo = (input) => {
    used = true;
    restore();
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    document.documentElement.setAttribute('data-jm-upload', 'done');
  };
  function onClick(e) {
    if (used) return;
    const t = e.composedPath ? e.composedPath()[0] : e.target;
    const input = t && t.tagName === 'INPUT' && t.type === 'file' ? t : t && t.tagName === 'LABEL' && t.control && t.control.type === 'file' ? t.control : null;
    if (input) {
      e.preventDefault();
      giveTo(input);
    }
  }
  proto.__jmArmed = true;
  window.__jmDisarm = () => {
    if (!used) restore();
  };
  proto.click = function click(...args) {
    if (!used && this.type === 'file') return giveTo(this);
    return origClick.apply(this, args);
  };
  if (origPicker) {
    proto.showPicker = function showPicker(...args) {
      if (!used && this.type === 'file') return giveTo(this);
      return origPicker.apply(this, args);
    };
  }
  window.addEventListener('click', onClick, true);
  setTimeout(() => {
    if (!used) restore();
  }, ms);
  return true;
}

module.exports = { armUploadInPage };

function disarmUploadInPage() {
  if (window.__jmDisarm) window.__jmDisarm();
  return true;
}

module.exports.disarmUploadInPage = disarmUploadInPage;
