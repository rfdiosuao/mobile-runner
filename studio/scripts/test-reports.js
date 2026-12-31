
// ---- runs: in memory only, newest first, at most 10
const runs = [];
let currentRun = null;
let viewedRun = null;
// C21: the run whose scenario the form holds (its last Run, or Edit test).
let formShows = null;
let runSeq = 0;
let runTick = null;
const testBadges = new Map();
const runSteps = new Map();
const duration = (ms) => ms < 1000 ? Math.round(ms) + " ms" : (ms / 1000).toFixed(2) + " s";
function elapsedText(ms) {
  if (!Number.isFinite(ms)) return "";
  if (ms < 1000) return Math.round(ms) + " ms";
  if (ms < 10000) return (ms / 1000).toFixed(1) + " s";
  if (ms < 60000) return Math.round(ms / 1000) + " s";
  const s = Math.round(ms / 1000);
  return Math.floor(s / 60) + " min " + (s % 60) + " s";
}
// Re-review F05, F22: the token is masked before the cut, and the cut
// counts code points (an emoji is never split).
const quoted = (text) => {
  const shown = maskToken(text);
  return "“" + (Array.from(shown).length > 60 ? clipText(shown, 59) + "…" : shown) + "”";
};
function devicesText(n) {
  return n === 1 ? tr("one device") : n + tr(" devices");
}
function formMeta() {
  if (matrixAdvanced) return { mode: "json" };
  // The labels as sent (C29); the rest lets Edit test restore the form (C21).
  return {
    mode: "guided",
    before: guidedLabel("matrixBefore"),
    tap: guidedLabel("matrixTap"),
    expected: guidedLabel("matrixExpected"),
    stableTap: $("matrixStableTap").checked,
    readyMinutes: Number($("matrixReadyMinutes").value) || 0,
    buildEngine: $("matrixIosPath").dataset.buildEngine || "",
  };
}
function scenarioLine(run) {
  if (run.args?.farm) {
    const peak = run.res?.farm?.peak_active;
    return tr("Device group · ") + (Number.isInteger(peak) ? tr("peak ") + peak + tr(" active") : tr("up to ") + (run.args.parallelism || 1) + tr(" active"));
  }
  const m = run.meta;
  if (m.mode === "smoke") return tr("Smoke test · device ready, screenshot saved");
  if (m.mode !== "guided") {
    const n = run.args.steps.length;
    return n + (n === 1 ? tr(" JSON step") : tr(" JSON steps"));
  }
  const parts = [];
  if (m.before && m.before !== m.tap) parts.push(tr("wait for ") + quoted(m.before));
  if (m.tap) parts.push(tr("tap ") + quoted(m.tap));
  if (m.expected) parts.push(tr("expect ") + quoted(m.expected));
  const text = parts.length ? parts.join(", ") : tr("launch the app");
  return text[0].toUpperCase() + text.slice(1);
}
function clockTime(date) {
  try {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}
// C03: a target name can come back on another device (a phone connected
// as pixel-1 after its emulator stopped). A run keeps which device each
// target was; runs and names follow that device, not the bare name.
// Re-review F01: the runner's session number is part of it, so an
// Appium phone or an attached iPhone VM (no serial, no profile) that
// another device replaced under the same name is not taken for it.
function deviceIdent(c) {
  return JSON.stringify([c.engine, c.serial || null, c.profile ?? null, !!c.disposable, c.session ?? null]);
}
// sessions[].session: a whole number, or null from a runner without it.
function sessionOf(row) {
  return Number.isSafeInteger(row?.session) && row.session >= 0 ? row.session : null;
}
function sameDevice(run, target) {
  if (run?.args?.farm) return false;
  const c = cards.get(target);
  const was = run?.idents?.get(target);
  return !!c && (!was || was === deviceIdent(c));
}
// A renamed device shows its new name; a replaced one keeps the name the run had.
function nameOf(run, target) {
  const c = cards.get(target);
  return c && sameDevice(run, target) ? displayName(c) : run?.names.get(target) || target;
}
// detail: the live step line while a test runs (the badge tooltip and the
// hint over the screen); empty when the runner reports no progress.
function setBadge(target, state, text, detail) {
  if (state) testBadges.set(target, [state, text, detail || ""]);
  else testBadges.delete(target);
  cards.get(target)?.setResult?.(state, text, detail || "");
}
function clearBadges() {
  for (const target of [...testBadges.keys()]) setBadge(target, null);
}
// The guided "Expect" step is the last wait_for with the expected label.
function isExpect(run, index) {
  const m = run?.meta;
  const steps = run?.args.steps || [];
  const step = steps[index];
  return !!(m?.mode === "guided" && m.expected && step?.name === "wait_for" &&
    step.arguments?.label === m.expected && index === steps.length - 1);
}
// Friendly step names. state: ok, fail or todo (did not run).
function stepLabel(run, index, tool, state) {
  const step = run?.args.steps[index];
  const a = step?.arguments || {};
  const label = typeof a.label === "string" && a.label ? quoted(a.label) : "";
  const ok = state === "ok";
  const fail = state === "fail";
  switch (tool) {
    case "wait_ready": return fail ? tr("Device not ready") : ok ? tr("Device ready") : tr("Wait until ready");
    case "install": return fail ? tr("App not installed") : ok ? tr("App installed") : tr("Install app");
    case "launch": return fail ? tr("App didn't launch") : ok ? tr("App launched") : tr("Launch app");
    case "wait_for":
      if (isExpect(run, index)) return fail ? tr("Expected ") + label : ok ? tr("Found ") + label : tr("Expect ") + label;
      return fail ? tr("Didn't find ") + label : ok ? tr("Found ") + label : tr("Wait for ") + label;
    case "tap_element": return fail ? tr("Couldn't tap ") + label : ok ? tr("Tapped ") + label : tr("Tap ") + label;
    case "tap": {
      const at = Number.isFinite(a.x) && Number.isFinite(a.y) ? tr(" at ") + a.x + ", " + a.y : "";
      return (fail ? tr("Couldn't tap") : ok ? tr("Tapped") : tr("Tap")) + at;
    }
    case "swipe": return fail ? tr("Couldn't swipe") : ok ? tr("Swiped") : tr("Swipe");
    case "type_text": return fail ? tr("Couldn't type text") : ok ? tr("Typed text") : tr("Type text");
    case "press_key": {
      const key = typeof a.key === "string" ? " " + a.key : "";
      return (fail ? tr("Couldn't press") : ok ? tr("Pressed") : tr("Press")) + key;
    }
    case "screenshot": return fail ? tr("Screenshot failed") : ok ? tr("Took a screenshot") : tr("Take a screenshot");
    case "snapshot": return fail ? tr("Couldn't read the screen") : ok ? tr("Read the screen") : tr("Read the screen");
    default: return tool || tr("Step ") + (index + 1);
  }
}
// One plain sentence for a failed device; the runner's error follows it verbatim.
function failureSentence(row, run) {
  const index = (row.failed_step || 0) - 1;
  const step = run?.args.steps[index];
  const a = step?.arguments || {};
  const label = typeof a.label === "string" && a.label ? quoted(a.label) : "";
  if (index < 0) return row.error ? tr("The test stopped with an error.") : tr("The test did not finish.");
  switch (row.tool || step?.name) {
    case "wait_for":
      if (isExpect(run, index)) return tr("Expected ") + (label || tr("text")) + tr(" did not appear.");
      return label ? label + tr(" did not appear.") : tr("The text did not appear.");
    case "tap_element": return label ? tr("Couldn't tap ") + label + "." : tr("Couldn't tap the element.");
    case "wait_ready": return tr("The device wasn't ready in time.");
    case "install": return tr("The app couldn't be installed.");
    case "launch": return tr("The app didn't launch.");
    case "tap": return tr("Couldn't tap the screen.");
    case "swipe": return tr("Couldn't swipe.");
    case "type_text": return tr("Couldn't type the text.");
    case "press_key": return tr("Couldn't press ") + (typeof a.key === "string" ? a.key : tr("the key")) + ".";
    default: return tr("Step ") + row.failed_step + tr(" failed.");
  }
}
function stepItem(state, name, time, title, number) {
  const li = document.createElement("li");
  li.className = "step-res " + state;
  const num = document.createElement("span");
  num.className = "sr-num";
  num.textContent = number ? String(number) : "";
  num.setAttribute("aria-label", number ? tr("Step ") + number : "");
  const ico = document.createElement("span");
  ico.className = "sr-ico";
  ico.innerHTML = state === "ok" ? ICONS.check : state === "fail" ? ICONS.close : ICONS.dash;
  ico.setAttribute("aria-hidden", "true");
  const label = document.createElement("span");
  label.className = "sr-name";
  label.textContent = name;
  label.setAttribute("dir", "auto");
  const when = document.createElement("span");
  when.className = "sr-time";
  when.textContent = time;
  if (title) li.title = title;
  li.append(num, ico, label, when);
  return li;
}
// R2-04: a request step (1-based: failed_step, progress.index, steps[].step)
// as this device's own step, { n, of }. Steps scoped with "only" skip
// devices, so the two numbers differ; every per-device place uses n of of.
function deviceStep(run, target, index) {
  if (!run || !index) return null;
  const plan = targetSteps(run, target);
  const at = plan.findIndex(([, i]) => i === index - 1);
  return at < 0 ? null : { n: at + 1, of: plan.length };
}
// Step rows for one device: timings when evidence recorded them, otherwise
// what the scenario implies (a device stops at its first failure). Rows
// are numbered per device; the scenario's own step and tool name are the
// row's tooltip.
function stepList(row, run) {
  const steps = run?.args.steps || [];
  const mine = steps.map((s, i) => [s, i]).filter(([s]) => !s.only || s.only.includes(row.target));
  const timed = new Map((row.steps || []).map((s) => [s.step, s]));
  if (!mine.length && !timed.size) return null;
  const list = document.createElement("ol");
  list.className = "step-results";
  const failed = row.ok ? 0 : row.failed_step || 0;
  const done = new Set();
  const own = (index) => deviceStep(run, row.target, index)?.n || index;
  const tip = (index, tool) => tr("Scenario step ") + index + " · " + tool;
  for (const s of row.steps || []) {
    done.add(s.step);
    const state = s.ok ? "ok" : "fail";
    list.append(stepItem(state, stepLabel(run, s.step - 1, s.tool, state),
      Number.isFinite(s.duration_ms) ? duration(s.duration_ms) : "", tip(s.step, s.tool), own(s.step)));
  }
  // Without timings, only a known failure point says which steps ran.
  if (!timed.size && (row.ok || failed))
    for (const [s, i] of mine) {
      if (failed && i + 1 > failed) break;
      const state = failed === i + 1 ? "fail" : "ok";
      list.append(stepItem(state, stepLabel(run, i, s.name, state), "", tip(i + 1, s.name), own(i + 1)));
      done.add(i + 1);
    }
  if (failed)
    for (const [s, i] of mine)
      if (i + 1 > failed && !done.has(i + 1))
        list.append(stepItem("skip", stepLabel(run, i, s.name, "todo"), tr("Not run"), tip(i + 1, s.name), own(i + 1)));
  return list.children.length ? list : null;
}
// "Failed · step 5 of 5" for a request step, on the device's own count.
function failedAtText(run, target, index) {
  const at = deviceStep(run, target, index);
  return at ? tr("step ") + at.n + tr(" of ") + at.of : index ? tr("step ") + index : "";
}
function showDevice(target) {
  if (!cards.has(target)) return;
  if (layout === "spotlight") setSpotlight(target);
  selectDevice(target, true);
  if (narrow.matches) $("matrixDialog").close();
}
// What failed for one device in a finished run, for an agent brief.
function failureFor(target, run) {
  const row = run?.res?.results.find((r) => r.target === target);
  if (!row || row.ok) return null;
  const index = (row.failed_step || 0) - 1;
  const step = run.args.steps[index];
  const files = row.evidence || {};
  const own = deviceStep(run, target, row.failed_step);
  return {
    step: own ? own.n : row.failed_step || 0,
    total: own ? own.of : run.args.steps.length,
    label: index >= 0 ? stepLabel(run, index, row.tool || step?.name, "todo") : "",
    sentence: failureSentence(row, run),
    error: row.error || "",
    scenario: scenarioLine(run),
    report: run.res.report || "",
    screenshot: files.screenshot || "",
    log: files.log || "",
  };
}
// A brief to paste into an AI agent: which device, how to reach it and,
// after a failed test, what failed. Never the session token or MCP URL;
// anything shaped like one is masked.
function agentBrief(target, failure) {
  const c = cards.get(target);
  const name = c ? displayName(c) : target;
  const lines = [
    tr("Use the mobile-runner MCP tools with target \"") + target + "\"" +
      (name !== target ? " (" + name + (c ? ", " + c.platform : "") + ")" : c ? " (" + c.platform + ")" : "") + ".",
  ];
  if (failure) {
    lines.push("", tr("A Mobile Runner test failed on this device."));
    lines.push(tr("Test: ") + failure.scenario);
    if (failure.step) lines.push(tr("Failed step: ") + failure.step + tr(" of ") + failure.total + " · " + failure.label);
    lines.push(tr("What happened: ") + failure.sentence);
    if (failure.error) lines.push(tr("Error: ") + failure.error);
    if (failure.report) lines.push(tr("Report: ") + failure.report);
    if (failure.screenshot) lines.push(tr("Screenshot: ") + failure.screenshot);
    if (failure.log) lines.push(tr("Device log: ") + failure.log);
    lines.push("", tr("Take a screenshot of \"") + target + tr("\", read the screen, find out why the step failed and suggest a fix."));
  } else lines.push(tr("Take a screenshot of it, read the screen and tell me what you see."));
  return scrubSecrets(lines.join("\n"));
}
