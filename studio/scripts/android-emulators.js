// Android SDK discovery is local until the user asks for the online image list.
const droid = {view:"Devices", epoch:0, family:"Phone", model:"pixel_7_pro", image:"", avd:"", target:"",
  catalog:null, images:null, timer:null, downloading:"", recording:null};
function droidMessage(text="",error=false) {
  $("androidStatus").className = "x86-copy" + (error ? " x86-error" : "");
  $("androidStatus").textContent = error ? uiError(text) : text;
}
function closeAndroidPanel() {
  ++droid.epoch;
  clearTimeout(droid.timer);
  droid.recording?.stop();
  $("androidView").replaceChildren();
  droidMessage();
}
function openAndroidPanel(view="Devices", target="") {
  closeDrawer();
  if (target) droid.target = target;
  openPanel("androidDialog", $("androidLibrary"));
  return showAndroidView(view,true);
}
const droidViews = ["Devices","Images","Launch","Controls"];
for (const view of droidViews) $("android" + view).onclick = () => showAndroidView(view);
$("androidLibrary").onclick = () => openAndroidPanel();
$("androidReload").onclick = () => showAndroidView(droid.view,true);
$("closeAndroid").onclick = () => $("androidDialog").close();
$("browseAndroidProfiles").onclick = () => {
  const profile = deviceCatalog?.android?.profiles?.find((p) => p.id === $("cDevice").value);
  if (profile) { droid.model = profile.id; droid.family = profile.family || "Phone"; }
  closeNewDevice();
  return openAndroidPanel();
};
async function showAndroidView(view,refreshCatalog=false) {
  const epoch=++droid.epoch;
  clearTimeout(droid.timer);
  droid.recording?.stop();
  droid.view=view;
  const box=$("androidView");
  box.replaceChildren();
  $("androidBody").scrollTop=0;
  for (const item of droidViews) $("android"+item).setAttribute("aria-pressed",String(view===item));
  droidMessage();
  try {
    if (view==="Controls") return await androidControls(box,epoch);
    if (view==="Launch") {
      if (refreshCatalog) await scanDevices();
      if (epoch===droid.epoch) androidLaunch(box,epoch);
      return;
    }
    if (refreshCatalog || !droid.catalog) {
      droidMessage(tr("Reading local SDK profiles and installed images…"));
      const data=JSON.parse(await call("device_catalog")).android;
      if (epoch!==droid.epoch) return;
      droid.catalog=data;
      $("androidSummary").textContent=data.profiles.length+tr(" profiles · ")+data.installed_images.length+tr(" installed images");
    }
    if (view==="Images" && (refreshCatalog || !droid.images)) {
      droidMessage(tr("Reading SDK Manager repositories, including preview channels…"));
      const data=JSON.parse(await call("android_images"));
      if (epoch!==droid.epoch) return;
      droid.images=data.images;
    }
    droidMessage();
    if (view==="Images") androidImages(box);
    else androidDevices(box,epoch);
  } catch(e) {
    if (epoch!==droid.epoch) return;
    droidMessage(e.message,true);
    box.append(xButton(tr("Try again"),()=>showAndroidView(view,true)));
    if (view==="Images") box.append(xButton(tr("Use installed images"),()=>showAndroidView("Devices")));
  }
}
function droidSelect(options,value) {
  const input=xNode("select");
  xOptions(input,options.map((v)=>typeof v==="string"?[v,v]:v),value);
  return input;
}
function droidCheck(text,checked=false) {
  const input=xNode("input");
  input.type="checkbox";
  input.checked=checked;
  const label=xNode("label",undefined,"check-inline");
  label.append(input,xNode("span",text));
  return [input,label];
}
function droidHeading(text) { return xNode("h3",text,"x86-label"); }
function droidNote(text) { return xNode("p",text,"x86-copy"); }
function androidImageFamily(family) {
  return ["Foldable","Resizable"].includes(family) ? "Phone" : family;
}
function matchesAndroidProfile(img,family) {
  const type=androidImageFamily(family);
  return type===img.family || (type==="Tablet" && img.family==="Phone");
}
function androidImageName(img) {
  const version=img.package.split(";")[1].replace(/^android-/,"");
  const label=tr(variantLabels[img.variant]) || img.variant.replaceAll("_"," ");
  return (img.android_version ? "Android "+img.android_version+" · " : "") + "API "+version+" · "+label+" · "+img.abi;
}
function androidDevices(box,epoch) {
  const {profiles,installed_images:images,abi}=droid.catalog;
  if (!profiles.length) {
    box.append(droidNote(tr("No hardware profiles found. Check the Android SDK Command-line Tools and Java in Setup.")),
      xButton(tr("Open Setup"),()=>openSetup()),xButton(tr("Show saved devices"),()=>showAndroidView("Launch")));
    return;
  }
  const family=droidSelect([...new Set(profiles.map((p)=>p.family))].map((f)=>[f,tr(f)+" · "+profiles.filter((p)=>p.family===f).length]),droid.family);
  const model=xNode("select"), image=xNode("select"), name=xNode("input");
  const info=droidNote(""), hint=droidNote("");
  name.autocomplete="off";
  let suggestion="";
  const create=xButton(tr("Create emulator"),async()=>{
    const id=name.value.trim(), args={device:model.value,name:id,package:image.value};
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,63}$/.test(id)) {
      hint.textContent=tr("Use up to 64 letters, digits, underscores, dots or dashes. Start with a letter, digit or underscore.");
      return;
    }
    if ((discovered.avds || []).some((a)=>a.toLowerCase()===id.toLowerCase())) {
      hint.textContent=tr("This emulator name is already in use.");
      return;
    }
    create.disabled=true;
    hint.textContent=tr("Creating ")+id+"…";
    try {
      await call("create_android_avd",args);
      await scanDevices();
      if (droid.epoch!==epoch) return;
      droid.avd=id;
      await showAndroidView("Launch");
      droidMessage(id+tr(" is ready to start."));
    } catch(e) { hint.textContent=uiError(e.message); }
    finally { create.disabled=false; }
  },true);
  const browse=xButton(tr("Get system images"),()=>showAndroidView("Images"));
  const update=()=>{
    droid.model=model.value;
    const p=profiles.find((p)=>p.id===model.value);
    info.textContent=[p?.oem,p?.id,p?.tag].filter(Boolean).join(" · ");
    const current=images.find((r)=>r.package===image.value);
    const base=model.value.replace(/[^A-Za-z0-9_]+/g,"_").slice(0,46);
    const proposed=base+(current ? "_API"+current.package.split(";")[1].slice(8).replace(/[^A-Za-z0-9._-]/g,"_") : "");
    if (!name.value || name.value===suggestion) name.value=proposed.slice(0,64);
    suggestion=proposed.slice(0,64);
    name.placeholder=suggestion;
    create.disabled=image.disabled=!current;
    if (current) droid.image=current.package;
    hint.textContent=current ? (current.api>=37 ? tr("This API needs at least 4 GiB of RAM.") : tr("This system image is installed.")) :
      tr("No matching image installed. Open Images to choose a download for {family}.").replace("{family}", () => tr(family.value));
  };
  family.onchange=()=>{
    droid.family=family.value;
    const choices=profiles.filter((p)=>p.family===family.value);
    xOptions(model,choices.map((p)=>[p.id,p.name]),droid.model);
    const matches=images.filter((r)=>matchesAndroidProfile(r,droid.family)).sort((a,b)=>
      Number(b.abi===abi)-Number(a.abi===abi) || Number(/beta|canary|preview/.test(a.package))-Number(/beta|canary|preview/.test(b.package)) ||
      Number(b.family===droid.family)-Number(a.family===droid.family));
    xOptions(image,matches.length ? matches.map((r)=>[r.package,androidImageName(r)]) : [["",tr("No matching image installed")]],droid.image);
    update();
  };
  model.onchange=image.onchange=update;
  family.onchange();
  box.append(droidHeading(tr("New virtual device")),xField(tr("Device family"),family),xField(tr("Hardware profile"),model),info,
    xField(tr("Installed system image"),image),xField(tr("Emulator name"),name),hint,xBox("x86-row",create,browse));
  const active=[...cards.values()].filter((c)=>c.engine==="Android");
  if (active.length) box.append(droidHeading(tr("In Studio · ")+active.length));
  for (const c of active) box.append(xBox("x86-row",xButton(displayName(c),()=>selectDevice(c.target,true)),
    xButton(tr("Controls"),()=>openAndroidPanel("Controls",c.target))));
  box.append(droidHeading(tr("Saved devices · ")+(discovered.avds || []).length));
  for (const avd of discovered.avds || []) {
    const info=discovered.avdDetails?.[avd];
    box.append(xBox("x86-stack",xNode("strong",avd,"x86-label"),droidNote(info?.summary || [info?.model,info?.screen].filter(Boolean).join(" · ")),
      xBox("x86-row",xButton(tr("Launch options"),()=>{droid.avd=avd;return showAndroidView("Launch");}),
        xButton(tr("Start copy"),async()=>{
          if (starting.has(avd)) return;
          await startDevice("start_android",{target:nextName("android"),avd,read_only:true},avd);
          if (epoch===droid.epoch) await showAndroidView("Devices");
        }))));
  }
}
function androidImages(box) {
  const images=droid.images, abi=droid.catalog.abi;
  const groups=[...new Set(images.map((i)=>i.family))].sort();
  const family=droidSelect([...groups.map((v) => [v, tr(v)]),["*",tr("All families")]],androidImageFamily(droid.family));
  const arch=droidSelect([...new Set(images.map((i)=>i.abi))].sort().concat([["*",tr("All architectures")]]),abi);
  const choice=xNode("select"), meta=droidNote(""), detail=xNode("div","","x86-spec x86-copy");
  const [previews,previewLabel]=droidCheck(tr("Include previews and canary builds"));
  const pick=xButton(tr("Download"),()=>{
    const row=images.find((i)=>i.package===choice.value);
    if (!row || droid.downloading) return;
    const use=()=>{
      droid.image=row.package;
      if (!matchesAndroidProfile(row,droid.family)) droid.family=row.family;
      return showAndroidView("Devices",true);
    };
    if (row.installed) return use();
    confirmSheet({title:tr("Download this system image?"),context:androidImageName(row),lines:[
      row.package,tr("The SDK may download several gigabytes. Review any required licenses in SDK Manager first.")],
      action:tr("Download"),run:async()=>{
        droid.downloading=row.package;
        pick.disabled=true;
        $("androidDownload").textContent=tr("Downloading ")+row.package+"…";
        try {
          await call("android_images",{install:row.package});
          row.installed=true;
          droid.catalog=null;
          $("androidDownload").textContent=tr("Installed ")+row.package+".";
          if ($("androidDialog").open && droid.view==="Images" && choice.value===row.package) await use();
        } catch(e) { $("androidDownload").textContent=uiError(e.message); }
        finally { droid.downloading=""; if (droid.view==="Images") choice.onchange(); }
      }});
  },true);
  choice.onchange=()=>{
    const row=images.find((i)=>i.package===choice.value);
    detail.textContent=row ? row.package : tr("No images match. Try another architecture or include previews.");
    meta.textContent=row ? [(row.description || row.variant),row.abi!==abi && tr("This architecture differs from the host. Acceleration or boot may be unavailable.")].filter(Boolean).join(" · ") : "";
    choice.disabled=!row;
    pick.disabled=!row || !!droid.downloading;
    pick.textContent=row?.installed ? tr("Use installed image") : tr("Download");
  };
  const filter=()=>{
    const matches=images.filter((i)=>(family.value==="*" || i.family===family.value) && (arch.value==="*" || i.abi===arch.value) &&
      (previews.checked || i.installed || !/beta|canary|preview|rc\d/i.test(i.package.split(";")[1]))).sort((a,b)=>
        Number(b.installed)-Number(a.installed) || b.api-a.api || b.api_minor-a.api_minor || b.package.localeCompare(a.package,undefined,{numeric:true}));
    xOptions(choice,matches.map((r)=>[r.package,androidImageName(r)+(r.installed?tr(" · Installed"):"")]),droid.image);
    choice.onchange();
  };
  family.onchange=arch.onchange=previews.onchange=filter;
  filter();
  box.append(droidHeading(tr("SDK Manager · ")+images.length+tr(" images")),xField(tr("Image family"),family),xField(tr("Architecture"),arch),
    previewLabel,xField(tr("Version and variant"),choice),detail,meta,xBox("x86-row",pick,xButton(tr("Back to devices"),()=>showAndroidView("Devices"))),
    droidNote(tr("Choose a system image that supports your hardware profile. Boot support depends on the SDK, host and image.")));
}
function androidLaunch(box,epoch) {
  const avds=discovered.avds || [];
  if (avds.length) {
    const avd=droidSelect(avds,droid.avd);
    const capacity=droidNote("");
    const describe=()=>{
      capacity.textContent=isAutomatedTestDevice(avd.value) ? tr(ATD_PREVIEW_NOTE) : tr("Use compact mode with an ATD for higher density. API 37 and newer use at least 4 GiB.");
    };
    avd.onchange=()=>{droid.avd=avd.value;describe();};
    describe();
    const gpu=droidSelect([["",tr("Runner default")],["auto",tr("Automatic")],["host",tr("Host GPU")],["software",tr("Software")],
      ["swiftshader","SwiftShader"],["lavapipe","Lavapipe"],["swangle","SwANGLE"]]);
    const cpu=droidSelect([["",tr("Default")],"1","2","4","6","8","12","16"]);
    const sizes=[...compactRamSizes(),...[1,1.25,1.5,2,3,4,6,8,12].map(gib=>[String(gib*1024),gib+" GiB"])];
    const memory=droidSelect([["",tr("Default")],...sizes]);
    const scale=droidSelect([["",tr("Default")],["1","100%"],["0.75","75%"],["0.5","50%"],["0.33","33%"],["0.30","30%"]]);
    const vulkan=droidSelect([["",tr("Default")],["auto",tr("Automatic")],["0",tr("Off")]]);
    const camera=droidSelect([["none",tr("Off")],["emulated",tr("Emulated")],["virtualscene",tr("Virtual scene")]]);
    const boot=droidSelect([["",prefs.data.lowRam === true ? tr("Default · Low RAM") : tr("Runner default")],
      ["cold",tr("Cold boot")],["low",tr("Low RAM · Cold boot")],["quick",tr("Quick Boot")],
      ["compact",tr("Compact · Cold boot")],["compact-quick",tr("Compact · Quick Boot")]]);
    const [copy,copyLabel]=droidCheck(tr("Disposable copy"),true);
    const [windowed,windowLabel]=droidCheck(tr("Open native emulator window"));
    const [audio,audioLabel]=droidCheck(tr("Enable emulator audio"));
    const note=droidNote(tr("Use the native window for Extended Controls, sensors, virtual camera, recording and device-specific options."));
    const start=xButton(tr("Start emulator"),async()=>{
      const id=avd.value;
      if (starting.has(id)) return;
      start.disabled=true;
      const target=nextName("android"), options={audio:audio.checked,camera:camera.value};
      for (const [k,v] of Object.entries({gpu,vulkan,cores:cpu,memory_mb:memory,scale})) {
        if (v.value) options[k]=["gpu","vulkan"].includes(k)?v.value:Number(v.value);
      }
      if (boot.value) {
        if (boot.value.startsWith("compact")) options.compact=true;
        options.quick_boot=boot.value==="quick" || boot.value==="compact-quick";
        options.low_ram=boot.value==="low" || boot.value==="compact";
      }
      droid.avd=id;
      try {
        await startDevice("start_android",{target,avd:id,window:windowed.checked,read_only:copy.checked,options},id);
        if (epoch===droid.epoch && cards.has(target)) return openAndroidPanel("Controls",target);
      } finally {start.disabled=false;}
    },true);
    box.append(droidHeading(tr("Launch settings")),xField(tr("Virtual device"),avd),xBox("x86-row",xField(tr("CPU cores"),cpu),xField(tr("Memory"),memory)),
      capacity,xBox("x86-row",xField(tr("Graphics"),gpu),xField("Vulkan",vulkan)),
      xBox("x86-row",xField(tr("Display scale"),scale),xField(tr("Camera"),camera)),xField(tr("Startup"),boot),copyLabel,windowLabel,audioLabel,note,start);
  } else box.append(droidNote(tr("Create a virtual device or connect an Android device.")),xButton(tr("New emulator"),()=>showAndroidView("Devices")));
  const connected=(discovered.adb||[]).filter((d)=>d.state==="device");
  if (connected.length) box.append(droidHeading(tr("Connected through ADB")));
  for (const d of connected) {
    const linked=[...cards.values()].find((c)=>c.engine==="Android" && c.serial===d.serial);
    const connect=xButton(linked?tr("Controls"):tr("Connect"),async()=>{
      if (linked) return openAndroidPanel("Controls",linked.target);
      const target=nextName("android");
      connect.disabled=true;
      try {
        await startDevice("attach_android",{target,serial:d.serial},d.serial);
        if (epoch===droid.epoch && cards.has(target)) return openAndroidPanel("Controls",target);
      } finally {connect.disabled=false;}
    });
    box.append(xBox("x86-row",droidNote((d.avd || d.model)+" · "+d.serial),connect));
  }
  box.append(droidHeading(tr("Native SDK tools")),droidNote(tr("Use these commands in a local terminal. Replace the sample arguments with the SDK command you need.")));
  for (const cmd of ["adb devices -l","emulator -help-all","avdmanager list device","sdkmanager --list"]) {
    const line="mobile-runner android "+cmd;
    const copy=xButton(tr("Copy"),()=>copyText(line,copy).catch((e)=>droidMessage(e.message,true)));
    box.append(xBox("x86-row",xNode("code",line,"x86-copy"),copy));
  }
}
