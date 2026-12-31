// Load installed firmware sizes only when the user expands this section.
// A firmware profile uses its own preparation and memory budget.
function xFirmwareSection(box, specs) {
  if (x86.inventory.supports_firmware !== true) return;
  const count = Object.values(specs).filter((s) => s.platform === "retail").length;
  const epoch = x86.epoch;
  const details = xNode("details", undefined, "disclosure");
  const body = xBox("x86-stack disclosure-body");
  details.append(xNode("summary", tr("Firmware devices · ") + (count ? count + " " : "") + "experimental"), body);
  box.append(xBox("x86-list", details));
  details.ontoggle = async () => {
    if (!details.open || body.children.length) return;
    body.append(xNode("span", tr("Reading firmware catalog…"), "x86-copy"));
    try {
      const inventory = JSON.parse(await call("list_x86sim", { include_firmware: true }));
      if (epoch !== x86.epoch) return;
      body.replaceChildren();
      if (inventory.firmwares?.length) xFirmwareForm(body, inventory.firmwares);
      else body.append(xNode("p", tr("This launcher offers no firmware devices."), "x86-copy"));
    } catch (e) {
      body.replaceChildren(xNode("span", uiError(e.message), "x86-copy x86-error"),
        xButton(tr("Try again"), () => { body.replaceChildren(); return details.ontoggle(); }));
    }
  };
}

function xFirmwareForm(body, rows) {
  const select = xNode("select"), name = xNode("input");
  const info = xNode("div", "", "x86-spec x86-copy"), hint = xNode("span", "", "x86-copy");
  const actions = xBox("x86-row");
  name.autocomplete = "off";
  const options = () => xOptions(select, rows.map((f) =>
    [f.id, f.model + " · " + f.os + (f.installed ? tr(" · Installed") : "")]), select.value);
  options();
  select.onchange = () => {
    const row = rows.find((f) => f.id === select.value);
    actions.replaceChildren();
    hint.textContent = "";
    if (!row) return;
    const label = row.model + " · " + row.os;
    const gb = row.download_bytes / 1e9;
    const space = gb.toFixed(1) + tr(" GB download · ") + row.disk_gb + tr(" GB prepared");
    const memory = /^(iPhone|iPad)/.test(row.model)
      ? tr("First boot can use 16–19 GB of RAM. Use simulator profiles for device groups.")
      : tr("Some controls are unavailable. Use simulator profiles for device groups.");
    name.placeholder = row.model + tr(" (retail)");
    name.disabled = !row.installed;
    info.textContent = [row.model_id, row.build, row.installed ? tr("Installed") : space].join(" · ");
    hint.textContent = memory;
    if (row.installed) {
      const create = xButton(tr("Create firmware device"), () => xCreateDevice({
        model: row.model, firmware: row.id, name: name.value.trim() || name.placeholder,
      }, create, hint), true);
      actions.append(create);
      return;
    }
    const download = xButton(tr("Download firmware"), () => xConfirmDownload({
      title: tr("Download experimental firmware?"), context: label, key: row.id, button: download,
      lines: [tr("x86Sim will download ") + gb.toFixed(1) + tr(" GB from Apple. Allow about ") +
        Math.ceil(gb + row.disk_gb) + tr(" GB of free space during preparation."), memory],
      request: async () => {
        await xRequest("fetch_firmware", { id: row.id });
        row.installed = true;
        options();
      },
      refresh: select.onchange,
    }), true);
    download.disabled = !!x86.downloading;
    actions.append(download);
  };
  select.onchange();
  body.append(xField(tr("Firmware model"), select), info, hint, xField(tr("Firmware device name"), name), actions);
}
