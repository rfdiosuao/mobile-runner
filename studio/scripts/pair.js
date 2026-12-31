
// ------------------------------------------------------------ iPhone VM guide
function showVphoneAssistant() {
  const rows = [
    [tr("Launcher"), discovered.vphone ? tr("Installed") : tr("Not installed. Run mobile-runner setup ios."), discovered.vphone ? discovered.vphonePath : ""],
    [tr("VMs found"), discovered.vms.length ? discovered.vms.map((v) => v.name).join(", ") : tr("None yet (a folder containing Disk.img)"),
      discovered.vms.map((v) => v.path).join("\n")],
    [tr("Protocol"), tr("vphoned, native (AF_VSOCK, Unix or TCP)"), ""],
  ];
  const list = $("vphoneStatus");
  list.replaceChildren();
  for (const [term, value, detail] of rows) {
    const row = document.createElement("div");
    const dt = document.createElement("dt");
    dt.textContent = term;
    const dd = document.createElement("dd");
    dd.textContent = value;
    if (detail) {
      const code = document.createElement("code");
      code.textContent = detail;
      dd.append(code);
    }
    row.append(dt, dd);
    list.append(row);
  }
  $("linuxVphoneHint").hidden = !discovered.linux;
  $("linuxVphoneHint").textContent = discovered.linux ? tr(linuxVphoneHint) : "";
  $("vphoneCheck").replaceChildren(...hostCheck("vphone"));
  openPanel("vphoneDialog", $("setupIphone"));
}
$("closeVphone").onclick = () => $("vphoneDialog").close();
$("backVphone").onclick = () => openSetup("rowIphone");
$("vphoneAttachBtn").onclick = () => openAddModal("attach_vphone");
$("vphoneBootBtn").onclick = () => openAddModal("boot_vphone");
function populatePair() {
  const options = (id, items) => {
    const field = $(id);
    field.replaceChildren();
    for (const [label, value] of items) {
      const option = document.createElement("option");
      option.textContent = label;
      option.value = value;
      field.append(option);
    }
    field.disabled = !items.length;
  };
  const phones = discovered.simulators.map((s) => [
    s.device + " · iOS " + s.version + " · " + s.udid.slice(0, 8),
    JSON.stringify({ udid: s.udid }),
  ]);
  if (discovered.vphone) {
    for (const vm of discovered.vms)
      phones.push([vm.name + " · vphone", JSON.stringify({ path: vm.path })]);
  }
  if (discovered.x86sim) phones.push([$("x86simBackend").textContent, "x86sim"]);
  if (discovered.isim) phones.push([$("isimBackend").textContent, "isim"]);
  // Show the name the sidebar uses; keep the AVD identifier as secondary text.
  options("pairAvd", discovered.avds.map((name) => {
    const label = storedName("avd:" + name) || discovered.avdDetails?.[name]?.model;
    return [label && label !== name ? label + " · " + name : name, name];
  }));
  options("pairIos", phones);
  $("pairDisposable").checked = false;
  $("pairPhone").value = xDefaultName();
  $("pairPhoneOptions").replaceChildren(phonePicker($("pairPhone")));
  updatePair();
}
function updatePair() {
  const x86sim = $("pairIos").value === "x86sim";
  const isim = $("pairIos").value === "isim";
  const vm = discovered.vms.find((vm) => $("pairIos").value === JSON.stringify({ path: vm.path }));
  $("pairVphoneCheck").hidden = !vm;
  $("pairVphoneCheck").replaceChildren(...(vm ? hostCheck("vphone", { path: vm.path }) : []));
  showDisposable("pair", !!vm);
  $("pairIsimField").hidden = !isim;
  $("pairPhoneField").hidden = $("pairPhone").disabled = !x86sim;
  updatePairHint();
}
function updatePairHint() {
  const x86sim = $("pairIos").value === "x86sim";
  const isim = $("pairIos").value === "isim";
  const issues = [];
  if (!discovered.avds.length) issues.push(tr("Create an AVD with mobile-runner setup android."));
  if (!$("pairIos").value)
    issues.push(discovered.localIos === "simulator"
      ? tr("Install an iOS Simulator in Xcode and run mobile-runner setup ios.")
      : tr("Prepare a local vphone VM or configure x86Sim or isim in Setup."));
  if (x86sim && !$("pairPhone").value.trim()) issues.push(tr("Enter a saved x86Sim device name."));
  let hint = tr("Android uses a disposable copy. Changes on iOS persist. Each device gets its own agent ID.");
  if (isim) hint = tr(isimHint);
  if (!$("pairDisposable").disabled) {
    hint = $("pairDisposable").checked ? tr("Android also runs in a temporary copy. ") + tr(disposableHint)
      : tr("Android uses a disposable copy. Changes on iOS persist. Choose a temporary copy to keep the original iPhone disk read-only.");
    if (discovered.linux) hint += " " + tr(linuxVphoneHint);
  }
  $("pairHint").textContent = issues.join(" ") || hint;
  $("submitPair").disabled = !!issues.length;
}
$("pairIos").onchange = () => {
  $("pairDisposable").checked = false;
  updatePair();
};
$("pairDisposable").onchange = updatePairHint;
$("pairPhone").oninput = updatePairHint;
$("pairBtn").onclick = openPair;
$("cancelPair").onclick = closeNewDevice;
$("pairForm").onsubmit = async (e) => {
  e.preventDefault();
  if ($("submitPair").disabled) return;
  const android_target = nextName("android");
  const ios_target = nextName("start_ios");
  const phone = $("pairIos").value;
  const ios = withMemoryPreference("start_ios", phone === "isim" ? { isim: $("pairIsim").value }
    : phone === "x86sim" ? { x86sim: $("pairPhone").value.trim() } : JSON.parse(phone));
  if (ios.path && discovered.disposableVphone && $("pairDisposable").checked) ios.disposable = true;
  const avd = $("pairAvd").value;
  const args = { android_target, ios_target, avd, ios };
  if (prefs.data.lowRam === true) args.android_low_ram = true;
  if ($("pairStagger").checked) args.stagger_boot = true;
  pendingTargets.add(android_target);
  pendingTargets.add(ios_target);
  closeNewDevice();
  closeDrawer();
  $("pairBtn").disabled = true;
  // Each side gets its own tile and, on failure, its own retry.
  const androidArgs = withMemoryPreference("start_android", { avd, target: android_target, read_only: true });
  const iosArgs = { ...ios, target: ios_target };
  // Tiles show the names the sidebar uses; agent IDs stay in the sub line.
  const androidName = storedName("avd:" + avd) || discovered.avdDetails?.[avd]?.model || avd;
  const vm = ios.path ? discovered.vms.find((v) => v.path === ios.path) : null;
  const iosName = vm ? storedName(vphoneKey(vm.path || vm.name)) || vm.name
    : ios.x86sim ? storedName("x86sim:" + ios.x86sim) || ios.x86sim
    : ios.udid ? discovered.simulators.find((sim) => sim.udid === ios.udid)?.device || ios_target
    : ios_target;
  // The sidebar keys starts by AVD, VM name, phone or simulator name.
  const startKeys = [avd, vm ? vm.name : ios.x86sim
    || (ios.udid ? discovered.simulators.find((sim) => sim.udid === ios.udid)?.device : "") || iosName];
  for (const key of startKeys) starting.add(key);
  startKeys.forEach((key, i) => startTargets.set(key, i ? ios_target : android_target));
  renderCatalog();
  const sides = [
    [tr("Retry Android"), tileStart(android_target, androidName, engineLabel("start_android", androidArgs)),
      () => startDevice("start_android", { ...androidArgs, target: freshTarget(android_target, "start_android") }, avd, androidName)],
    [tr("Retry iPhone"), tileStart(ios_target, iosName, engineLabel("start_ios", iosArgs)),
      () => startDevice("start_ios", { ...iosArgs, target: freshTarget(ios_target, "start_ios") }, ios_target, iosName)],
  ];
  announce(tr("Starting ") + androidName + tr(" and ") + iosName + "…");
  // The boot queue position, once the runner has the pair (it queues its Android boot).
  scheduleHost(800);
  try {
    const result = JSON.parse(await call("start_pair", args));
    const results = Array.isArray(result.results) ? result.results : [];
    if (ios.x86sim && results[1]?.ok) setPref("lastX86Sim", ios.x86sim);
    await refresh(false);
    // Results come back as [android, ios].
    sides.forEach(([retryLabel, tile, retry], i) => {
      const r = results[i];
      if (r && r.ok) tileDone(tile);
      else tileFail(tile, r ? r.error : tr("No result"), retryLabel, retry);
    });
    if (results.length && results.every((r) => r.ok))
      notify(ios.isim ? tr("Both sessions connected. Install your isim build.")
        : tr("Both sessions connected. iOS may still be starting."));
  } catch (error) {
    for (const [retryLabel, tile, retry] of sides) tileFail(tile, error, retryLabel, retry);
  } finally {
    pendingTargets.delete(android_target);
    pendingTargets.delete(ios_target);
    for (const key of startKeys) {
      starting.delete(key);
      startTargets.delete(key);
    }
    $("pairBtn").disabled = false;
    renderCatalog();
  }
};
let matrixAdvanced = false;
let matrixBusy = false;
const buildFormats = {
  Android: [/\.apk$/i, "an .apk file"],
  vphone: [/\.ipa$/i, "an .ipa file"],
  isim: [/\.app[\\/]*$/i, "an .app directory built with isim"],
  x86Sim: [/^(?!.*:\/\/)(?![\\/]{2}).+\.(?:(?:app|xcarchive)[\\/]*|ipa|zip|tar(?:\.gz)?|tgz)$/i, "a local app, IPA or supported build archive"],
};
const buildPath = $("inspectBuildPath");
const buildReport = $("inspectBuildReport");
let inspection = 0;
function clearInspection() {
  inspection++;
  $("inspectBuildSubmit").disabled = false;
  buildReport.hidden = true;
  buildReport.replaceChildren();
}
$("inspectBuildBtn").onclick = () => {
  clearInspection();
  openPanel("inspectBuildDialog", $("inspectBuildBtn"));
  buildPath.focus();
};
buildPath.oninput = clearInspection;
$("closeInspect").onclick = () => $("inspectBuildDialog").close();
$("backInspect").onclick = () => openSetup("rowX86sim");
$("inspectBuildDialog").onclose = () => {
  clearInspection();
  panelClosed("inspectBuildDialog");
};
$("inspectBuildForm").onsubmit = async (e) => {
  e.preventDefault();
  const path = buildPath.value.trim().replace(/^"(.*)"$/, "$1");
  const seq = ++inspection;
  buildReport.hidden = false;
  if (!buildFormats.x86Sim[0].test(path)) {
    buildReport.textContent = tr("Choose a local .app, .xcarchive, .ipa, .zip, .tar, .tar.gz or .tgz build.");
    return;
  }
  $("inspectBuildSubmit").disabled = true;
  buildReport.textContent = tr("Inspecting the build with x86Sim…");
  try {
    const data = JSON.parse(await call("inspect_x86sim", { path }));
    if (seq !== inspection) return;
    const summary = document.createElement("strong");
    const platform = {
      ios_simulator: tr("iOS Simulator"), ios_device: tr("iOS device"),
      tvos_simulator: tr("tvOS Simulator"), tvos_device: tr("tvOS device"),
      watchos_simulator: tr("watchOS Simulator"), watchos_device: tr("watchOS device"),
      visionos_simulator: tr("visionOS Simulator"), visionos_device: tr("visionOS device"),
    }[data.target_platform];
    summary.textContent = (platform || tr("Mixed or other platforms")) + " · ." + data.format + " · " + data.binary_count + (data.binary_count === 1 ? tr(" binary") : tr(" binaries"));
    buildReport.replaceChildren(summary);
    const line = (text) => {
      const row = document.createElement("div");
      row.textContent = text;
      buildReport.append(row);
    };
    for (const b of data.binaries) {
      const extra = b.extra_architectures?.length ? tr(" · Extra slices: ") + b.extra_architectures.join(", ") : "";
      line(b.path + " · " + b.platform_name + extra + (b.encrypted ? tr(" · Encrypted") : ""));
    }
    for (const note of data.notes) line(note);
    if (data.truncated) line(tr("Some details were omitted."));
    line(tr("Metadata only. Runtime compatibility remains untested."));
  } catch (error) {
    if (seq === inspection) buildReport.textContent = uiError(error);
  } finally {
    if (seq === inspection) $("inspectBuildSubmit").disabled = false;
  }
};
