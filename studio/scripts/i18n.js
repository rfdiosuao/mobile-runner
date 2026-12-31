// English UI strings are the fallback. Device data never enters the catalog.
const studioLocales = { en: {}, "zh-CN": studioZhCN };
let studioLanguage = "en";
function tr(source, n, total) {
  const messages = studioLocales[studioLanguage];
  const text = Object.hasOwn(messages, source) ? messages[source] : source;
  return n === undefined ? text : text.replace("{n}", String(n)).replace("{total}", String(total));
}

// Capture only the shipped markup, before any device, log or user data arrives.
// Keep the original text nodes so changing language preserves icons and inputs.
const languageBindings = [];
for (const element of document.querySelectorAll(
  "#skipLink, #library, #library *, .topbar *, #empty *, #viewMenu, #viewMenu *, #setupDialog *, #newDialog .sheet-head *, #hostBar *"
)) {
  for (const node of element.childNodes) {
    if (node.nodeType !== 3) continue;
    const original = node.data;
    const source = original.trim();
    if (source) languageBindings.push(() => { node.data = original.replace(source, () => tr(source)); });
  }
  for (const attr of ["aria-label", "title", "placeholder"]) {
    const source = element.getAttribute(attr);
    if (source && Object.values(studioLocales).some((messages) => Object.hasOwn(messages, source)))
      languageBindings.push(() => element.setAttribute(attr, tr(source)));
  }
}

function applyLanguage(choice) {
  const language = Object.hasOwn(studioLocales, choice) ? choice : "en";
  $("language").value = language;
  document.documentElement.lang = language;
  if (studioLanguage === language) return;
  studioLanguage = language;
  for (const update of languageBindings) update();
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
