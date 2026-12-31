// English UI strings are the fallback. Device data never enters the catalog.
const studioLocales = { en: {}, "zh-CN": studioZhCN };
let studioLanguage = "en";
function tr(source, n, total) {
  if (typeof source !== "string") return source;
  if (studioLanguage === "en" && n === undefined) return source;
  const messages = studioLocales[studioLanguage];
  const key = source.trim().replace(/\s+/g, " ");
  const text = Object.hasOwn(messages, key) ? source.replace(source.trim(), () => messages[key]) : source;
  return n === undefined ? text : text.replace("{n}", String(n)).replace("{total}", String(total));
}

// Keep references only to template nodes. Never scan a live page for text:
// a device, app, log or input can have the same name as a Studio action.
function bindMarkup(elements) {
  const updates = [];
  function bind(source, read, write) {
    const key = source?.trim().replace(/\s+/g, " ");
    if (!key || !Object.values(studioLocales).some((messages) => Object.hasOwn(messages, key))) return;
    let last = source;
    updates.push(() => {
      if (read() !== last) return; // The owning renderer replaced this label.
      last = tr(source);
      write(last);
    });
  }
  for (const el of elements) {
    for (const node of el.childNodes || []) {
      if (node.nodeType === 3) bind(node.data, () => node.data, (value) => { node.data = value; });
    }
    for (const key of ["title", "aria-label", "placeholder", "alt", "aria-description"])
      bind(el.getAttribute?.(key), () => el.getAttribute(key), (value) => el.setAttribute(key, value));
  }
  return () => { for (const update of updates) update(); };
}
const translatePage = bindMarkup(document.querySelectorAll("body *:not(script, style, code, pre, kbd, svg, svg *)"));

// Match only known diagnostic formats. Split on fixed delimiters instead
// of treating untrusted command output as a regular expression or markup.
const diagnostics = { "zh-CN": diagnosticsZhCN };
const errorTemplates = Object.entries(diagnostics).map(([language, messages]) => [
  language,
  Object.keys(messages).filter((key) => key.includes("{}"))
    .sort((a, b) => b.length - a.length).map((key) => [key.split("{}"), messages[key]]),
]);
function diagnosticText(raw) {
  const messages = diagnostics[studioLanguage];
  if (!messages) return raw;
  if (Object.hasOwn(messages, raw)) return messages[raw];
  const direct = tr(raw);
  if (direct !== raw || raw.length > 8192) return direct;
  const templates = errorTemplates.find(([language]) => language === studioLanguage)?.[1] || [];
  next: for (const [parts, format] of templates) {
    if (!raw.startsWith(parts[0]) || !raw.endsWith(parts.at(-1))) continue;
    const args = [];
    let pos = parts[0].length;
    for (let i = 1; i < parts.length; i++) {
      const end = i === parts.length - 1 ? raw.length - parts[i].length : raw.indexOf(parts[i], pos);
      if (end <= pos) continue next;
      args.push(raw.slice(pos, end));
      pos = end + parts[i].length;
    }
    let index = 0;
    return format.replace(/\{\}/g, () => args[index++]);
  }
  return raw;
}
function uiError(error) {
  const raw = String(error?.message || error || "");
  if (studioLanguage === "en" || !raw) return raw;
  const message = diagnosticText(raw);
  if (message !== raw) return message;
  if (/^(?:Unexpected (?:token|end of JSON)|Expected .* in JSON|Bad .* in JSON|Unterminated string in JSON|JSON.parse:)/i.test(raw))
    return tr("Invalid JSON");
  // Preserve unknown native diagnostics for troubleshooting.
  const at = raw.indexOf(": ");
  if (at > 0) {
    const detail = raw.slice(at + 2);
    const translated = diagnosticText(detail);
    if (translated !== detail) return raw.slice(0, at + 2) + translated;
  }
  return raw;
}

function renderBackendNames() {
  const windows = discovered.os === "windows";
  $("isimBackend").textContent = windows ? tr("iOS compatibility · isim (WSL 2)") : tr("iOS compatibility · isim");
  $("x86simBackend").textContent = windows ? tr("Apple simulator · x86Sim (WSL 2)") : tr("Apple simulator · x86Sim");
}

function applyLanguage(choice) {
  const language = Object.hasOwn(studioLocales, choice) ? choice : "en";
  $("language").value = language;
  document.documentElement.lang = language;
  if (studioLanguage === language) return;
  studioLanguage = language;
  translatePage();
  renderBackendNames();
  const check = $("x86simCheck").querySelector(".check-x86sim");
  if (check) check.textContent = tr("Check x86Sim requirements");
  if (IS_MAC) $("paletteBtn").title = tr("Search devices and actions (⌘ K)");
  for (const card of cards.values()) card.translate();
  $("fIsimHint").textContent = tr(isimHint);
  $("fDisposableHint").textContent = discovered.linux ? tr(disposableHint) + " " + tr(linuxVphoneHint) : tr(disposableHint);
  if (!$("addDialog").open && !linkExpired) renderBackendFields();
  $("groupCount").dataset.key = "";
  renderTestChrome();
  renderRunChip();
  if ($("matrixDialog").open) {
    renderRuns();
    renderResultActions();
    if (testView === "result" && viewedRun) renderResult(viewedRun);
  }
  updateSidebarLabel();
  renderCount();
  renderAgentStatus();
  if ($("setupDialog").open) renderSetup();
  if ($("newPane").open) renderNewPane();
}
$("language").onchange = () => {
  setPref("language", $("language").value);
  applyLanguage(prefs.data.language);
  renderCatalog();
};
