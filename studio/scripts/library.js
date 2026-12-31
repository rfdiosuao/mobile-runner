// Sidebar rows: one line each, with a status dot, a platform glyph, the
// display name and the version. Hover or focus swaps the version for actions.
function catalogItems() {
  const running = [];
  const adb = [];
  const saved = [];
  const sessions = Array.from(cards.values());
  for (const c of sessions)
    running.push({
      card: c,
      target: c.target,
      name: displayName(c),
      ios: c.engine !== "Android",
      version: c.version,
      sub: [c.target, c.platform].filter(Boolean).join(" · "),
      hint: [c.target, c.detail || c.engine, c.serial].filter(Boolean).join(" · "),
      paused: c.paused,
      sleeping: c.paused && !!c.sleeping,
      awake: keepAwake.shown && keepAwake.targets.has(c.target),
      tag: c.target,
    });
  const used = new Set(sessions.map((c) => c.serial));
  const available = discovered.adb.filter((dev) => !used.has(dev.serial));
  for (const dev of available) {
    const meta = discovered.avdDetails?.[dev.avd];
    const adbKey = dev.avd ? "avd:" + dev.avd : "adb:" + dev.serial;
    adb.push({
      kind: "adb",
      startKey: dev.serial,
      nameKey: adbKey,
      defaultName: meta?.model || dev.avd || dev.model,
      name: storedName(adbKey) || meta?.model || dev.avd || dev.model,
      version:
        dev.state && dev.state !== "device"
          ? dev.state
          : meta?.android_version ? "Android " + meta.android_version : "",
      sub: dev.avd || dev.serial + " · " + dev.state,
      hint: [dev.serial, meta?.summary].filter(Boolean).join(" · "),
      tag: dev.serial,
      engine: tr("Connected over ADB"),
      action: tr("Connect"),
      run: (label) =>
        startDevice(
          "attach_android",
          { serial: dev.serial, target: nextName("android") },
          dev.serial,
          label,
        ),
    });
  }
  for (const avd of discovered.avds) {
    const meta = discovered.avdDetails?.[avd];
    if (
      available.some((dev) => dev.avd === avd) ||
      sessions.some((c) => c.engine === "Android" && c.profile === avd)
    )
      continue;
    const version = meta?.android_version ? "Android " + meta.android_version : "";
    saved.push({
      kind: "saved",
      startKey: avd,
      nameKey: "avd:" + avd,
      defaultName: meta?.model || avd,
      name: storedName("avd:" + avd) || meta?.model || avd,
      version,
      sub:
        [meta?.model, meta?.image_label || version].filter(Boolean).join(" · ") ||
        "Android",
      hint: [avd, meta?.summary, isAutomatedTestDevice(avd) && tr(ATD_PREVIEW_NOTE)].filter(Boolean).join(" · "),
      tag: avd,
      engine: isAutomatedTestDevice(avd) ? tr("Android ATD · UI tests") : tr("Android emulator"),
      action: tr("Start"),
      run: (label) =>
        startDevice("start_android", { avd, target: nextName("android") }, avd, label),
    });
  }
  for (const sim of discovered.simulators) {
    saved.push({
      kind: "saved",
      startKey: sim.device,
      name: sim.device,
      ios: true,
      version: "iOS " + sim.version,
      sub: "iOS " + sim.version + " · Xcode",
      hint: sim.udid,
      tag: sim.udid,
      engine: tr("Simulator · Xcode"),
      action: tr("Start"),
      run: (label) => startDevice("start_ios", { udid: sim.udid, target: nextName("connect_ios") }, sim.device, label),
    });
  }
  for (const vm of discovered.vms) {
    if (sessions.some((c) => c.engine === "vphone" && c.profile === vm.path))
      continue;
    saved.push({
      kind: "saved",
      startKey: vm.name,
      nameKey: vphoneKey(vm.path || vm.name),
      defaultName: vm.name,
      name: storedName(vphoneKey(vm.path || vm.name)) || vm.name,
      ios: true,
      version: vm.ios_version ? "iOS " + vm.ios_version : "",
      sub: vm.ios_version ? "iOS " + vm.ios_version : "iPhone · vphone",
      hint: [vm.path, vm.summary].filter(Boolean).join(" · "),
      tag: vm.name,
      engine: tr("iPhone VM · vphone"),
      action: tr("Start"),
      run: (label) =>
        startDevice("boot_vphone", { path: vm.path, target: nextName("vphone") }, vm.name, label),
    });
  }
  const inventory = x86.inventory?.phones || [];
  const savedApple = new Set(inventory.filter(xUsable).map((d) => d.name));
  if (!x86.inventory) {
    if (discovered.x86simPhone) savedApple.add(discovered.x86simPhone);
    if (prefs.data.lastX86Sim) savedApple.add(prefs.data.lastX86Sim);
  }
  if (discovered.x86sim) for (const phone of savedApple) {
    if (sessions.some((c) => c.engine === "x86Sim" && c.profile === phone)) continue;
    const model = inventory.find((d) => d.name === phone)?.model;
    saved.push({
      kind: "saved",
      startKey: phone,
      nameKey: "x86sim:" + phone,
      defaultName: phone,
      name: storedName("x86sim:" + phone) || phone,
      ios: true,
      x86sim: true,
      version: model ? xPlatform(model) : tr("Simulator"),
      sub: model ? model + " · x86Sim" : $("x86simBackend").textContent,
      hint: [phone, $("x86simBackend").textContent].join(" · "),
      tag: phone,
      engine: $("x86simBackend").textContent,
      action: tr("Start"),
      run: (label) => startDevice("start_ios", { x86sim: phone, target: nextName("start_ios") }, phone, label),
    });
  }
  // Toasts use the name the user sees, not the AVD or VM identifier.
  for (const item of [...adb, ...saved]) {
    const run = item.run;
    item.run = () => run(item.name);
  }
  // Starts with no matching row yet (for example a new temporary copy).
  const shown = new Set([...adb, ...saved].map((item) => item.startKey));
  for (const name of starting)
    if (!shown.has(name))
      running.push({ kind: "starting", startKey: name, name, sub: tr("Starting…"), version: "" });
  // R2-01: an agent's start takes its saved device's row (no Start there)
  // or gets a row of its own.
  const claimed = new Set();
  for (const item of saved) {
    const f = foreignList.find((x) => x.profile && !claimed.has(x.target) &&
      ((x.tool === "start_android" && item.nameKey === "avd:" + x.profile) ||
        (x.tool === "boot_vphone" && item.engine === "iPhone VM · vphone" && item.defaultName === x.profile)));
    if (!f) continue;
    claimed.add(f.target);
    item.foreign = f;
  }
  for (const f of foreignList)
    if (!claimed.has(f.target))
      running.push({ kind: "starting", startKey: "foreign:" + f.target, target: f.target, name: foreignLabel(f),
        ios: f.ios, foreign: f, sub: f.target, version: "", tag: f.target });
  return { running, adb, saved };
}
function rowButton(icon, title, action, extraClass) {
  return iconBtn(icon, title, (e) => {
    e?.stopPropagation();
    return action();
  }, extraClass);
}
function catalogRow(item, duplicate) {
  const c = item.card;
  const foreign = item.foreign || null;
  const pending =
    item.kind === "starting" || !!foreign || (item.startKey !== undefined && starting.has(item.startKey));
  const row = document.createElement("div");
  row.className = "dev-row " + (c ? "active" : item.kind);
  row.classList.toggle("paused", !!item.paused);
  row.classList.toggle("sleeping", !!item.sleeping);
  row.classList.toggle("starting", pending);
  // R2-01: an agent's start carries the agent's violet dot.
  const who = foreign ? foreignWho(foreign) : "";
  const agentStart = !!(foreign && foreign.actor && isAgent(foreign.actor));
  if (agentStart) row.classList.add("agent", "agent-live", "foreign");
  // I2-3: a start the boot queue holds shows its place in line.
  const queued = foreign ? foreignQueue(foreign) : pending ? bootQueue(startTargets.get(item.startKey) ?? item.target) : null;
  row.classList.toggle("selected", !!c && c.target === selectedTarget);
  row.classList.toggle("focused", !!c && layout === "spotlight" && heroTarget === c.target);
  // The full name comes first: the row truncates it.
  row.title = [item.name, item.hint || item.sub].filter(Boolean).join(" · ");
  // The row's main action is a real button (named below) under the visible
  // text; the row's own buttons sit beside it. Pointer clicks land on the
  // row, keyboard and screen readers use the button.
  row.innerHTML =
    '<button type="button" class="dev-main"></button><span class="dev-dot" aria-hidden="true"></span><span class="dev-ico" aria-hidden="true"></span><span class="dev-meta"><span class="dev-name" aria-hidden="true"></span><span class="dev-tag" aria-hidden="true" hidden></span></span><span class="dev-sub sr-only" aria-hidden="true"></span><span class="dev-held" aria-hidden="true" hidden>' + ICONS.hand + '</span><span class="dev-end"><span class="dev-ver" aria-hidden="true"></span><span class="row-actions"></span></span>';
  const main = row.querySelector(".dev-main");
  // I2-2: a hand while the person holds the device; agents are paused on it.
  const held = !!c && holds.has(c.target);
  row.classList.toggle("held", held);
  row.querySelector(".dev-held").hidden = !held;
  if (held) row.title += tr(" · You are in control. Agents are paused on this device.");
  if (item.sleeping) row.title += " · " + sleepTip();
  if (item.awake) row.title += tr(" · Kept awake");
  if (foreign)
    row.title = [item.name, foreign.target, (who || tr("Something")) + (foreign.busy ? tr(" is using this device") : tr(" is starting this device"))]
      .join(" · ");
  const status = (queued ? tr("queued, number ") + queued.at : foreign?.busy ? tr("busy") : pending ? tr("starting") : item.sleeping ? tr("sleeping") : item.paused ? tr("paused") : item.version || "") +
    (who ? tr(" by ") + who : "");
  const role = c ? tr("agent ID ") + c.target
    : item.kind === "adb" ? tr("connected, not in use yet") : item.kind === "saved" ? tr("ready to start") : "";
  main.dataset.label = [item.name, status, held ? tr("you are in control") : "", role].filter(Boolean).join(", ");
  main.setAttribute("aria-label", main.dataset.label);
  if (c) main.setAttribute("aria-current", String(c.target === selectedTarget));
  const icon = row.querySelector(".dev-ico");
  icon.classList.toggle("ios", !!item.ios);
  icon.innerHTML =
    item.kind === "starting" && !foreign ? ICONS.phone : item.ios ? ICONS.apple : ICONS.android;
  const name = row.querySelector(".dev-name");
  name.textContent = item.name;
  name.setAttribute("dir", "auto");
  if (duplicate && item.tag) {
    const tag = row.querySelector(".dev-tag");
    tag.textContent = item.tag;
    tag.hidden = false;
    row.querySelector(".dev-meta").classList.add("tagged");
  }
  row.querySelector(".dev-sub").textContent = pending ? tr("Starting…") : item.sub;
  const version = row.querySelector(".dev-ver");
  if (foreign) {
    // The sidebar is narrow: the violet pill and the row's tooltip say who.
    version.className = "pill" + (agentStart ? " agent" : "");
    version.textContent = foreignState(foreign);
    if (who) version.title = foreignState(foreign) + " · " + who;
  } else if (queued) {
    version.className = "pill";
    version.textContent = tr("Queued · #") + queued.at;
  } else if (pending) {
    // R2-02: Studio's own start is neutral; violet is an agent's.
    version.className = "pill";
    version.textContent = tr("Starting…");
  } else if (item.sleeping) {
    version.className = "pill sleeping";
    version.textContent = tr("Sleeping");
  } else if (item.paused) {
    version.className = "pill";
    version.textContent = tr("Paused");
  } else version.textContent = item.version || "";
  const actions = row.querySelector(".row-actions");
  if (c) {
    // C20: a running test owns the device. The row's Stop says so where
    // the card's note may be out of sight (the drawer covers it on a phone).
    const stop = rowButton("stop", c.testing ? c.stopLabel + tr(" · A test is running on this device") : c.stopLabel, () => c.stop());
    stop.disabled = !!c.testing;
    actions.append(
      rowButton("rename", tr("Rename"), () => startRename(c.target, "row")),
      stop,
      rowButton("more", tr("More actions"), () => c.openMenu()),
    );
    row.onclick = (e) => {
      // Keyboard focus follows the pointer, so F2 renames this row.
      if (e?.target !== main) main.focus({ preventScroll: true });
      selectDevice(c.target, true);
    };
    row.ondblclick = (e) => {
      if (e?.target?.closest?.(".row-actions")) return;
      startRename(c.target, "row");
    };
    catalogRows.set(c.target, row);
  } else if (item.run) {
    const go = document.createElement("button");
    go.type = "button";
    go.className = "row-start";
    go.innerHTML = ICONS.play + "<span></span>";
    go.querySelector("span").textContent = tr(item.action);
    go.title = tr(item.action) + " · " + item.name;
    go.setAttribute("aria-label", go.title);
    go.disabled = pending;
    go.onclick = (e) => {
      e?.stopPropagation();
      return item.run();
    };
    actions.append(go);
    // Double-click renames, so a mouse click waits for a possible second
    // click before it starts the device (a VM takes several GB of RAM).
    // Enter and Space (detail 0) start it at once.
    row.onclick = (e) => {
      if (pending || e?.target?.closest?.(".row-actions")) return;
      if (e?.target !== main) main.focus({ preventScroll: true });
      clearTimeout(row.startTimer);
      if (e?.detail > 1) return;
      if (e?.detail === 1 && item.nameKey) row.startTimer = setTimeout(() => item.run(), 400);
      else return item.run();
    };
    if (item.nameKey) {
      row.ondblclick = (e) => {
        if (e?.target?.closest?.(".row-actions")) return;
        clearTimeout(row.startTimer);
        if (!pending) startSavedRename(item);
      };
      savedRows.set(item.nameKey, row);
    }
  }
  main.onkeydown = (e) => {
    if (e.key === "F2" && (c || (item.nameKey && item.run && !pending))) {
      e.preventDefault();
      if (c) startRename(c.target, "row");
      else startSavedRename(item);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      // Arrow keys walk the list; above the first row is the search field.
      e.preventDefault();
      const mains = [...$("catalog").querySelectorAll(".dev-main")];
      const next = mains.indexOf(main) + (e.key === "ArrowDown" ? 1 : -1);
      if (next < 0) $("search").focus();
      else mains[next]?.focus();
    }
  };
  return row;
}
function addGroup(catalog, kind, title, items) {
  if (!items.length) return;
  const group = document.createElement("section");
  group.className = "group";
  group.dataset.group = kind;
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", title);
  group.innerHTML = '<h2 class="group-head"><span></span><span class="group-count"></span></h2>';
  const labels = group.querySelectorAll("span");
  labels[0].textContent = title;
  labels[1].textContent = items.length;
  const counts = new Map();
  for (const item of items) counts.set(item.name, (counts.get(item.name) || 0) + 1);
  for (const item of items) group.append(catalogRow(item, counts.get(item.name) > 1));
  catalog.append(group);
}
function renderCatalog() {
  refreshFarmEntry();
  // Rebuilding would drop a rename in progress; finish() renders again.
  if (renaming?.where === "row") {
    catalogDirty = true;
    return;
  }
  catalogDirty = false;
  const query = $("search").value.trim().toLowerCase();
  const catalog = $("catalog");
  catalog.replaceChildren();
  catalogRows.clear();
  savedRows.clear();
  const groups = catalogItems();
  lastCatalog = groups;
  const moving = (item) => !!item.foreign || (item.startKey !== undefined && starting.has(item.startKey));
  const waiting = (item) => !moving(item);
  const matches = (item) =>
    !query ||
    [item.name, item.sub, item.hint, item.version, item.target]
      .join(" ")
      .toLowerCase()
      .includes(query);
  const running = [...groups.running, ...groups.saved.filter(moving), ...groups.adb.filter(moving)];
  addGroup(catalog, "running", tr("Running"), running.filter(matches));
  addGroup(catalog, "saved", tr("Ready to start"), groups.saved.filter(waiting).filter(matches));
  addGroup(catalog, "adb", tr("Connected devices"), groups.adb.filter(waiting).filter(matches));
  if (!catalog.children.length) {
    const note = document.createElement("p");
    note.className = "catalog-note";
    note.textContent = query
      ? tr("No matching devices")
      : scanFailed
        ? tr("Couldn't list devices")
        : scanned ? tr("No devices yet") : tr("Looking for devices…");
    catalog.append(note);
  }
  renderEmpty();
  renderSetupBadge();
  renderDeviceTabs();
  markPresence();
}
function homeX86Row() {
  const homeX86 = pickRow({
    icon: "apple", title: tr("Apple simulators · x86Sim"),
    sub: tr("Choose or create a simulator to run here"), action: tr("Choose"),
    run: () => openX86("Devices", "", null, homeX86),
  });
  homeX86.id = "homeX86";
  homeX86.setAttribute("aria-controls", "x86Dialog");
  return homeX86;
}
// Give x86Sim its own place even when an iPhone VM is also installed.
function renderEmpty() {
  const pool = lastCatalog.saved;
  const firstAndroid = pool.find((item) => !item.ios);
  const firstIphone = pool.find((item) => item.ios && !item.x86sim);
  const simulator = pool.find((item) => item.x86sim && item.startKey === prefs.data.lastX86Sim) ||
    pool.find((item) => item.x86sim);
  const pair = !!(firstAndroid && (firstIphone || simulator) && discovered.avds.length);
  const saved = [firstAndroid, firstIphone, simulator].filter(Boolean);
  for (const item of pool) if (saved.length < (pair ? 2 : 3) && !saved.includes(item)) saved.push(item);
  const firstRun = scanned && !scanFailed && !lastCatalog.saved.length && !lastCatalog.adb.length;
  const sdk = !!discovered.androidReady;
  $("emptyTitle").textContent = scanFailed
    ? tr("Couldn't check this computer")
    : !scanned ? tr("Start a device") : firstRun ? tr("Set up your first device") : tr("Start a device");
  $("emptyLead").textContent = scanFailed
    ? scanRunner
      ? tr("Mobile Runner is running, but listing devices failed") +
        (/adb/i.test(scanError) && /did not respond|not responding|timed out/i.test(scanError) ? tr(" (adb did not respond)") : "") +
        tr(". Check the Android tools in Setup, then try again.")
      : tr("Mobile Runner could not list devices. Make sure it is still running, then try again.")
    : !scanned
      ? tr("Checking this computer…")
      : firstRun
        ? sdk
          ? tr("Create an emulator or simulator, or connect a phone over USB.")
          : tr("Nothing to start yet. Setup shows what this computer can run and the one command for each engine.")
        : tr("Its live screen appears here. Tests and connected agents use the same devices.");
  $("emptyRetry").hidden = !scanFailed;
  $("emptySetup").hidden = !(scanFailed || firstRun);
  // One primary action: Try again when the scan failed, Open Setup on a first run.
  $("emptySetup").className = scanFailed ? "btn" : "btn primary";
  // R2-23: with nothing to start yet (or the scan failed), the empty state has the only primary button.
  $("sideNew").className = "btn new-btn" + ((firstRun && !sdk) || scanFailed ? "" : " primary");
  $("emptyNew").hidden = scanFailed;
  $("openAdd").hidden = scanFailed || (firstRun && !sdk);
  const quick = $("emptyQuick");
  quick.replaceChildren();
  // Create is offered only when the SDK is there and no emulator is saved yet.
  $("emptyAdd").hidden = scanFailed || !scanned || !sdk || lastCatalog.saved.some((item) => !item.ios);
  if (scanFailed || !scanned) {
    $("emptyQuickLabel").hidden = true;
    if (scanFailed && scanError) {
      const detail = document.createElement("p");
      detail.className = "empty-error";
      detail.textContent = uiError(scanError);
      quick.append(detail);
    }
    return;
  }
  if (firstRun) {
    if (!sdk)
      quick.append(pickRow({
        icon: "android", title: tr("Set up Android"), sub: tr("Install the Android SDK with one command"),
        action: tr("Set up"), run: () => openSetup("rowAndroid"),
      }));
    if (!discovered.x86sim) quick.append(pickRow({
      icon: "apple", title: tr("Set up an iPhone"), sub: tr("iPhone VM, simulator or Appium · see what fits this computer"),
      action: tr("Set up"), run: () => openSetup("rowIphone"),
    }));
  }
  for (const item of saved)
    quick.append(pickRow({
      icon: item.ios ? "apple" : "android",
      title: item.name,
      sub: itemSub(item),
      action: tr("Start"),
      pending: starting.has(item.startKey),
      run: () => item.run(),
    }));
  if (discovered.x86sim && !simulator) quick.append(homeX86Row());
  if (pair)
    quick.append(pickRow({
      icon: "phone", title: tr("Android and iPhone together"), sub: tr("Start one of each, side by side"),
      action: tr("Choose"), pending: $("pairBtn").disabled, run: () => openPair(),
    }));
  $("emptyQuickLabel").hidden = !saved.length;
}
// Platforms with nothing set up, plus checks run by hand that failed.
function setupToFix() {
  const android = !!discovered.androidReady || discovered.adb.length > 0;
  const ios =
    discovered.vphone || discovered.vms.length > 0 || discovered.x86sim ||
    discovered.isim || discovered.appium || discovered.simulators.length > 0;
  const failed = [...checkResults.values()].filter((passed) => !passed).length;
  return { missing: [android, ios].filter((ok) => !ok).length, failed };
}
function renderSetupBadge() {
  const badge = $("setupBadge");
  if (scanFailed || !scanned) {
    badge.className = scanFailed ? "badge err" : "badge neutral";
    badge.textContent = scanFailed ? tr("Can't scan") : tr("Checking…");
    return;
  }
  const { missing, failed } = setupToFix();
  const fix = missing + failed;
  badge.className = !fix ? "badge ok" : failed ? "badge warn" : "badge neutral";
  badge.textContent = fix ? tr("{n} to fix", fix) : tr("Ready");
}
// Selection is visual only: it never changes the layout outside Focus.
function markRows() {
  for (const [target, row] of catalogRows) {
    row.classList.toggle("selected", target === selectedTarget);
    row.querySelector(".dev-main").setAttribute("aria-current", String(target === selectedTarget));
    row.classList.toggle("focused", layout === "spotlight" && heroTarget === target);
  }
}
function markSelected(target) {
  const previous = currentTarget();
  selectedTarget = target && cards.has(target) ? target : null;
  const current = currentTarget();
  if (previous !== current && Number($("fps").value) === SELECTED_FIRST_REFRESH) {
    // Change both resolutions on selection, even after a long static frame.
    cards.get(previous)?.requestPreview();
    cards.get(current)?.requestPreview();
  }
  for (const c of cards.values())
    c.el.classList.toggle("selected", c.target === selectedTarget);
  markRows();
  markCurrent();
}
