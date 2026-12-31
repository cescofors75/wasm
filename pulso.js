"use strict";
// Keep the worklet and WASM on the same cache key as the running interface.
const pulsoVersion = new URL(document.currentScript.src).searchParams.get("v");
const runtimeQuery = pulsoVersion ? "?v=" + encodeURIComponent(pulsoVersion) : "";
const shapes = {
  logo: "M1 12v1M4 8v8M7 5v14M10 2v20M13 6v12M16 9v6M19 5v14M22 9v6",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  down: "M5 9l7 7 7-7",
  save: "M5 3h12l4 4v13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5q0-2 2-2M8 3v6h8V3M7 21v-7h10v7",
  upload: "M12 16V3m-6 6 6-6 6 6M3 15v4q0 2 2 2h14q2 0 2-2v-4",
  folder: "M2 7V5q0-1 2-1h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z",
  export: "M12 3v13m-6-6 6 6 6-6M3 15v4q0 2 2 2h14q2 0 2-2v-4",
  pause: "M6 4h3v16H6z M15 4h3v16h-3z",
  play: "M6 3l14 9-14 9Z",
  stop: "M5 5h14v14H5Z",
  back: "M5 4v16M19 5 8 12l11 7Z",
  loop: "M3 10V9q0-4 4-4h13m-4-4 4 4-4 4M21 14v1q0 4-4 4H4m4-4-4 4 4 4",
  speaker: "M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8M19 5q7 7 0 14",
  menu: "M3 7h18M3 12h18M3 17h18",
  dots: "M4 12h.2M12 12h.2M20 12h.2",
  plus: "M4 12h16M12 4v16",
  zoom: "M17 10a7 7 0 1 0 0 .1M15 15l6 6M7 10h6M10 7v6",
  expand: "M9 3H3v6M15 3h6v6M3 15v6h6M15 21h6v-6",
  tune: "M3 5h6m4 0h8M3 12h10m4 0h4M3 19h2m4 0h12M9 3v4M17 10v4M6 17v4",
  random:
    "M2 6h3c6 0 7 12 13 12h4l-3-3m3 3-3 3M2 18h3q2 0 4-3M14 8q2-2 4-2h4l-3-3m3 3-3 3",
  waves: "M2 7q3-3 6 0t6 0 7 0M2 12q3-3 6 0t6 0 7 0M2 17q3-3 6 0t6 0 7 0",
  gem: "M2 9l5-6h10l5 6-10 12zM2 9h20M12 21 8 9l4-6 4 6z",
  power: "M12 2v10M6 5a9 9 0 1 0 12 0",
  edit: "M4 16L17 3l4 4-13 13-5 1zM14 6l4 4",
  undo: "M9 5 3 11l6 6M3 11h11q7 0 7 8",
  midi: "M21 12a9 9 0 1 1 0-.1M7 13v.2M17 13v.2M12 7v.2M8 9v.2M16 9v.2",
};
function icon(s, n = 20) {
  return (
    '<svg width="' +
    n +
    '" height="' +
    n +
    '" viewBox="0 0 24 24" fill="' +
    (["pause", "play", "stop"].includes(s) ? "currentColor" : "none") +
    '" stroke="currentColor" stroke-width="' +
    ({ logo: 1.9, dots: 3.3 }[s] || 1.8) +
    '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    shapes[s] +
    '"/></svg>'
  );
}
function wavHeader(frames, sr) {
  const dataBytes = frames * 4;
  const buf = new ArrayBuffer(44);
  const dv = new DataView(buf);
  const wstr = (o, s) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i));
  };
  wstr(0, "RIFF");
  dv.setUint32(4, 36 + dataBytes, true);
  wstr(8, "WAVE");
  wstr(12, "fmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 2, true);
  dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * 4, true);
  dv.setUint16(32, 4, true);
  dv.setUint16(34, 16, true);
  wstr(36, "data");
  dv.setUint32(40, dataBytes, true);
  return buf;
}

function encodePcm16(l, r) {
  const n = l.length;
  const buf = new ArrayBuffer(n * 4);
  const dv = new DataView(buf);
  let o = 0;
  for (let i = 0; i < n; i++) {
    const lv = Math.max(-1, Math.min(1, l[i]));
    const rv = Math.max(-1, Math.min(1, r ? r[i] : l[i]));
    dv.setInt16(o, lv < 0 ? lv * 32768 : lv * 32767, true);
    o += 2;
    dv.setInt16(o, rv < 0 ? rv * 32768 : rv * 32767, true);
    o += 2;
  }
  return buf;
}
const $ = (id) => document.getElementById(id),
  q = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)];
const clamp = (x, a, b) => Math.max(a, Math.min(x, b)),
  pad = (x) => String(x).padStart(2, "0");
const dialog = q("dialog"),
  content = $("content"),
  mobile = matchMedia("(max-width:760px)");
for (const el of all("[data-icon]"))
  el.innerHTML = icon(
    el.dataset.icon,
    el.closest(".brand") ? 42 : el.closest(".action") ? 20 : 17,
  );
for (const el of all("button[aria-label]"))
  el.title = el.getAttribute("aria-label");
let messageTimer;
function notify(text) {
  $("toast").hidden = false;
  $("toast").textContent = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => ($("toast").hidden = true), 2800);
}
function panel(title) {
  closeMathLab();
  dialog.classList.remove("midi-panel", "math-panel");
  dialog.querySelector("h2").textContent = title;
  content.replaceChildren();
  if (!dialog.open) dialog.showModal();
}
function item(text, fn) {
  const b = document.createElement(fn ? "button" : "p");
  b.textContent = text;
  if (fn) {
    b.className = "button";
    b.onclick = fn;
  }
  content.append(b);
  return b;
}
$("close").onclick = () => dialog.close();
const materials = ["Natural", "Metal", "Madera", "Cristal", "Agua", "Plasma"];
const effects = [
  "Shimmer",
  "Delay",
  "Chorus",
  "Phaser",
  "Flanger",
  "Sin efecto",
];
const labels = ["Carácter", "Movimiento", "Espacio", "Volumen"];
const notes = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
const roots = [
  "Do",
  "Do♯",
  "Re",
  "Mi♭",
  "Mi",
  "Fa",
  "Fa♯",
  "Sol",
  "La♭",
  "La",
  "Si♭",
  "Si",
];
const scales = roots
  .map((n) => n + " menor")
  .concat(roots.map((n) => n + " mayor"));
const recursionLevels = ["Off", "4 %", "8 %", "12 %"];
const options = { material: materials, scale: scales, fx: effects, recursion: recursionLevels };
for (const [id, names] of Object.entries(options)) {
  names.forEach((v, i) => $(id).add(new Option(v, i)));
  $(id).onchange = () => {
    state[id] = +$(id).value;
    if (id === "scale") {
      latched = hold ? 0 : null;
      if (hold) held.clear();
      makePads();
      updateNotes();
    }
    syncSound();
  };
}
const presets = [
  ["Mar de fons", [68, 42, 76, 58], 3, 2, 0, 96, 0.485],
  ["Fusta", [40, 26, 38, 64], 2, 9, 1, 86, 0.49],
  ["Vidre", [81, 22, 82, 57], 3, 12, 2, 108, 0.61],
  ["Ferrous", [33, 68, 31, 56], 1, 4, 3, 118, 0.73],
  ["Cala fosca", [58, 16, 87, 64], 4, 0, 0, 74, 0.22],
  ["Plasma", [72, 81, 44, 54], 5, 7, 4, 128, 0.4],
  ["Origen", [50, 0, 0, 62], 0, 2, 5, 96, 0.3],
  ["Llum serena", [74, 10, 64, 54], 3, 2, 0, 84, 0.485, 1],
  ["Drone · Neon", [35, 0, 45, 80], 0, 2, 5, 96, 0.3, 0, true],
].map(([name, knobs, material, scale, fx, bpm, focus, recursion = 0, neon = false]) => ({
  name,
  knobs,
  material,
  scale,
  fx,
  bpm,
  focus,
  recursion,
  neon,
  oct: 3,
}));
const defaultPreset = presets.findIndex((p) => p.neon),
  factory = presets.length,
  storageKey = "raydrone-pulso-2027-v1";
try {
  for (const p of JSON.parse(localStorage.getItem(storageKey) || "[]")) {
    // Older user presets have no recursion field; preserve their sound.
    if (!p || typeof p !== "object") continue;
    if (p.recursion == null) p.recursion = 0;
    p.neon = p.neon === true;
    if (p.recursion === 4) p.recursion = 3; // Convert the former maximum to the new safe maximum.
    if (
      typeof p.name === "string" &&
      Array.isArray(p.knobs) &&
      p.knobs.length === 4 &&
      p.knobs.every((v) => Number.isFinite(v) && v >= 0 && v <= 100) &&
      Object.keys(options).every(
        (k) => Number.isInteger(p[k]) && options[k][p[k]],
      ) &&
      p.focus >= 0 &&
      p.focus <= 1 &&
      p.oct >= 1 &&
      p.oct <= 6 &&
      p.bpm >= 40 &&
      p.bpm <= 240
    )
      presets.push(p);
  }
} catch {}
let state,
  current = 0,
  held = new Map(),
  latched = 0,
  hold = true,
  bank = [];
let ctx,
  node,
  initializing,
  loaded = false,
  loadingId = 0,
  sample,
  duration = 0,
  sourceName = "Muestra original",
  peaks;
let playing = false,
  startedByNote = false,
  loop = false,
  anchor = 0,
  startTime = 0,
  rec = false,
  finishing = false,
  parts = [],
  frames = 0,
  recordUrl,
  recordName,
  vu = 0;
let visualRays = [], rayReceivedAt = 0, rayPerf = null;
function post(type, props) {
  node?.port.postMessage({ type, ...props });
}
function params() {
  // Restore the reference Studio B gain curve: no extra drive into the cloud.
  // The volume stays in the shared engine, so WAV capture matches live output.
  const t = state.knobs[0] / 100,
    grainMs = 80 + t * 120;
  post("params", {
    cloud: true,
    focus: state.focus * duration,
    aperture: 0.02 + t * t * 0.6,
    grainMs,
    playing,
    grainRate: playing ? 1 : 0,
    gain: Math.min(0.5, 1.5 / Math.sqrt(((140 + t * 260) * grainMs) / 1000)),
    master: state.knobs[3] / 100,
  });
}
function syncSound() {
  if (!node) return;
  let [, v, s] = state.knobs,
    fx = state.fx;
  post("material", { kind: state.material, amount: 1 });
  // Original RayDrone optical recurrence: child rays at the previous endpoint
  // and output-dependent evolutionary movement of the focus and aperture.
  // Setting reflection to zero when off also stops existing ray lineages.
  const recurrence = [0, 0.04, 0.08, 0.12][state.recursion] || 0;
  post("fx", {
    aber: 0,
    bounces: recurrence > 0 ? 1 : 0,
    refl: recurrence,
    feedback: recurrence,
  });
  post("space", { width: s * 0.0078, oct: fx === 0 ? 0.48 : 0 });
  // Independent spatial ambience; preserve dry detail for material and FX audition.
  post("reverb", { wet: s * (state.neon ? (0.15 / 45) : 0.0055) });
  post("modulation", {
    mode: v < 2 ? 0 : 1,
    target: 0,
    rate: 0.1 + v * 0.006,
    depth: v * 0.0045,
    attack: 0.03,
    release: 0.3,
  });
  post("effects", {
    delayWet: fx === 1 ? 0.58 : 0,
    delayTime: 30 / state.bpm,
    delayFeedback: 0.45,
    // Movement already modulates the grain field. Do not mix hidden chorus
    // into the other selections (especially Sin efecto).
    chorusWet: fx === 2 ? 0.65 : 0,
    chorusRate: 0.45,
    chorusDepth: 0.012,
  });
  post("advancedfx", {
    flangerWet: fx === 4 ? 0.65 : 0,
    flangerRate: 0.38,
    flangerDepth: 0.005,
    phaserWet: fx === 3 ? 0.72 : 0,
    phaserRate: 0.5,
    phaserDepth: 0.92,
    drive: 0,
    resonatorWet: 0,
    resonatorHz: 440,
    resonatorDecay: 0.3,
  });
  params();
}
function processInfo({ data: d }) {
  if (d.type === "recdata") {
    if (d.l.length) {
      parts.push(encodePcm16(d.l, d.r));
      frames += d.l.length;
    }
    if (d.done) {
      rec = finishing = false;
      paintTransport();
      if (!frames) return notify("Grabación vacía");
      if (recordUrl) URL.revokeObjectURL(recordUrl);
      recordUrl = URL.createObjectURL(
        new Blob([wavHeader(frames, d.sr), ...parts], { type: "audio/wav" }),
      );
      recordName = "RayDrone-Pulso-" + Date.now() + ".wav";
      parts = [];
      panel("Grabación lista");
      item(
        (frames / d.sr).toFixed(1) +
          " s · WAV estéreo · " +
          d.sr +
          " Hz" +
          (d.limited ? " · Límite de 5 min" : ""),
      );
      downloadLink();
    }
  } else if (d.type === "enginemismatch")
    notify("Error del motor · " + d.messageType);
  else if (d.level != null) vu = Math.max(vu, d.level);
  if (playing && d.perf) rayPerf = d.perf;
  if (playing && d.type === "rays" && duration > 0) {
    const next = visualRayBatch(d, duration);
    if(next.length) {
      visualRays = next;
      rayReceivedAt = performance.now();
    }
  }
}
function downloadLink() {
  const a = document.createElement("a");
  a.textContent = "Descargar WAV";
  a.className = "button";
  a.href = recordUrl;
  a.download = recordName;
  content.append(a);
}
async function bytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw Error("No se pudo cargar " + url);
  return res.arrayBuffer();
}
async function init() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (!ctx.audioWorklet)
    throw Error("Se necesita un navegador con AudioWorklet y HTTPS");
  if (!initializing)
    initializing = (async () => {
      const [wasmBytes] = await Promise.all([
        bytes("raydrone.wasm" + runtimeQuery),
        ctx.audioWorklet.addModule("processor.js" + runtimeQuery),
      ]);
      node = new AudioWorkletNode(ctx, "raydrone", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: { wasmBytes },
      });
      node.onprocessorerror = () => {
        stop();
        notify("Fallo de audio. Recarga la página.");
      };
      node.port.onmessage = processInfo;
      node.connect(ctx.destination);
      post("window", {
        data: Float32Array.from(
          { length: 2048 },
          (_, i) => 0.5 * (1 - Math.cos((2 * Math.PI * i) / 2047)),
        ),
      });
      post("mode", { value: 1 });
      post("top36inertia", { value: 0.25 });
    })().catch((e) => {
      initializing = null;
      throw e;
    });
  return initializing;
}
function activate() {
  if (!ctx) return;
  if (ctx.state !== "running")
    ctx.resume().catch(() => notify("Toca Play para activar el audio"));
}
async function load(file) {
  const id = ++loadingId;
  stop();
  latched = hold && !state.neon ? 0 : null;
  updateNotes();
  $("loading").hidden = false;
  $("loading").textContent = "Cargando muestra…";
  loaded = false;
  try {
    const [, raw] = await Promise.all([
      init(),
      file ? file.arrayBuffer() : bytes("data/default.mp3"),
    ]);
    if (id !== loadingId) return;
    const buf = await ctx.decodeAudioData(raw);
    if (id !== loadingId) return;
    const n = Math.min(buf.length, 8000000);
    if (n < 2) throw Error("Audio vacío");
    sample = new Float32Array(n);
    for (let channel = 0; channel < buf.numberOfChannels; channel++) {
      const data = buf.getChannelData(channel);
      for (let j = 0; j < n; j++) sample[j] += data[j] / buf.numberOfChannels;
    }
    duration = n / buf.sampleRate;
    sourceName = file ? file.name : "Muestra original";
    post("sample", { data: sample, sampleRate: buf.sampleRate });
    loaded = true;
    syncSound();
    updateNotes();
    $("loading").hidden = true;
    drawWave();
    showFocus();
    if (n < buf.length)
      notify(
        "Se usan los primeros " + duration.toFixed(1) + " s de la muestra",
      );
    else if (file) notify("Lista · " + file.name);
  } catch (e) {
    if (id !== loadingId) return;
    loaded = !!sample;
    $("loading").hidden = loaded;
    $("loading").textContent = "Toca para cargar una muestra";
    notify("No se pudo abrir el audio. Prueba otro archivo.");
    console.error(e);
  }
}
$("load").onclick = () => $("file").click();
$("file").onchange = (e) => {
  const f = e.target.files[0];
  if (f) {
    load(f);
    e.target.value = "";
  }
};
function toggleRec() {
  if (!loaded || finishing) return;
  if (!rec) {
    activate();
    parts = [];
    frames = 0;
    rec = true;
    post("record", { on: true });
    if (!playing) play();
    notify("Grabando WAV · pulsa de nuevo para terminar");
  } else {
    finishing = true;
    post("record", { on: false });
  }
  paintTransport();
}
function paintTransport() {
  $("play").innerHTML = icon(playing ? "pause" : "play", 20);
  $("play").title = playing ? "Pausa" : "Reproducir";
  $("play").setAttribute("aria-label", $("play").title);
  $("rec").setAttribute("aria-pressed", rec);
  $("rec").title = rec ? "Terminar grabación" : "Grabar WAV";
  $("rec").setAttribute("aria-label", $("rec").title);
  $("loop").setAttribute("aria-pressed", loop);
}
function resetSweep() {
  anchor = state.focus;
  startTime = ctx?.currentTime || 0;
}
function play(fromNote = false) {
  if (!loaded) return notify("Espera a que termine de cargar la muestra");
  activate();
  startedByNote = fromNote;
  playing = true;
  resetSweep();
  params();
  paintTransport();
}
function pause() {
  visualRays = []; rayPerf = null;
  startedByNote = false;
  playing = false;
  params();
  paintTransport();
}
function stop() {
  held.clear();
  latched = null;
  updateNotes();
  pause();
  if (rec) toggleRec();
}
$("play").onclick = () => (playing ? pause() : play());
$("stop").onclick = () => {
  stop();
  seek(0);
};
$("back").onclick = () => seek(0);
$("rec").onclick = toggleRec;
$("loop").onclick = () => {
  loop = !loop;
  resetSweep();
  paintTransport();
  notify(loop ? "Barrido en bucle · 8 compases" : "Foco fijo");
};
function seek(value) {
  state.focus = clamp(value, 0, 1);
  resetSweep();
  params();
  showFocus();
}
function showFocus() {
  $("cursor").style.left = 100 * state.focus + "%";
  $("wave").setAttribute("aria-valuenow", Math.round(100 * state.focus));
  const s = duration * state.focus;
  $("time").textContent =
    pad(Math.floor(s / 60)) +
    ":" +
    pad(Math.floor(s % 60)) +
    "." +
    (Math.floor(s * 10) % 10);
}
function drawWave() {
  if (!sample) return;
  const canvas = $("waveform"),
    w = canvas.clientWidth,
    h = canvas.clientHeight,
    c = canvas.getContext("2d");
  canvas.width = w * 2;
  canvas.height = h * 2;
  c.scale(2, 2);
  const count = Math.floor(w / 2.7);
  peaks = new Float32Array(count);
  let max = 0.001;
  for (let i = 0; i < sample.length; i++) {
    const index = Math.floor((i * count) / sample.length),
      v = Math.abs(sample[i]);
    if (v > peaks[index]) peaks[index] = v;
    if (v > max) max = v;
  }
  for (let x = 0; x < w; x += 5)
    for (let y = 1; y < h; y += 5) {
      c.fillStyle = "#ccffc622";
      c.fillRect(x, y, 1, 1);
    }
  peaks.forEach((v, i) => {
    const a = Math.max(1, h * (v / max) ** 0.75);
    c.fillStyle = "#d8e598";
    c.fillRect((i * w) / count, (h - a) / 2, 1.8, a);
  });
}
// Real reported ray births, downsampled for a light, responsive LCD overlay.
// Each x is the actual sampled offset. Paths to the selected focus are a
// visual analogy of convergence, not physical ray tracing or parent IDs.
const rayColors = ["#d9ed9a","#d9e3eb","#ffa962","#72e6ff","#72abfb","#ef8abe"];
function visualRayBatch(d, seconds, cap=42) {
  if(!(seconds>0)||!Array.isArray(d.offsets)&&!ArrayBuffer.isView(d.offsets))return [];
  const n=d.offsets.length;
  const rays=[];
  const stride=Math.max(1,Math.ceil(n/cap));
  for(let i=0;i<n;i+=stride){
    const sec=d.offsets[i], band=d.bands?.[i], ratio=d.ratios?.[i];
    if(!Number.isFinite(sec)||sec<0||sec>seconds)continue;
    rays.push({x:sec/seconds,band:Number.isFinite(band)?Math.max(0,Math.min(2,band)):1,ratio:Number.isFinite(ratio)&&ratio>0?ratio:1});
  }
  return rays;
}
function drawRayOverlay(t) {
  const canvas=$("rays-overlay"), caption=$("ray-caption");
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  const dpr=Math.min(2,window.devicePixelRatio||1);
  const W=Math.round(w*dpr),H=Math.round(h*dpr);
  if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
  const c=canvas.getContext("2d"); c.setTransform(dpr,0,0,dpr,0,0);
  c.clearRect(0,0,w,h);
  const color=rayColors[state.material]||rayColors[0];
  const character=state.knobs[0]/100;
  const aperture=.02+character*character*.6;
  // Magnify the local ray spread on long samples, where true positions
  // otherwise collapse to a single pixel. Source dots still use exact x.
  const zoom=Math.max(1,Math.min(192,Math.floor(duration/Math.max(.4,aperture*2.5))));
  const text=materials[state.material].toUpperCase()+" · REC "+([0,4,8,12][state.recursion]||0)+"%"+
    (playing&&rayPerf?" · "+rayPerf.simulatedRays+"R/"+rayPerf.voices+"V":"")+
    (playing&&zoom>1?" · ×"+zoom:"");
  if(caption.textContent!==text)caption.textContent=text;
  caption.style.color=color;
  canvas.parentElement.classList.toggle("rays-playing",playing&&visualRays.length>0);
  if(!playing||!visualRays.length)return;
  const fade=Math.max(0,Math.min(1,1-(t-rayReceivedAt)/280));
  if(fade<=0)return;
  const fx=state.focus*w,fy=h*.52;
  c.save();
  c.globalCompositeOperation="lighter";
  c.strokeStyle=color;
  for(const ray of visualRays){
    const x=ray.x*w;
    const lensX=Math.max(2,Math.min(w-2,fx+(x-fx)*zoom));
    // Band and pitch determine y in the diagram; the start x comes from telemetry.
    const py=Math.max(-1,Math.min(1,Math.log2(ray.ratio)));
    const fromY=Math.max(5,Math.min(h-5,h*(.18+ray.band*.31)+py*h*.09));
    c.globalAlpha=.36*fade;
    c.lineWidth=1.15;
    c.beginPath();c.moveTo(lensX,fromY);c.lineTo(fx,fy);c.stroke();
    c.globalAlpha=.80*fade;
    c.fillStyle=color;c.beginPath();c.arc(lensX,fromY,1.35,0,Math.PI*2);c.fill();
    if(zoom>1){c.globalAlpha=.4*fade;c.beginPath();c.arc(x,h-3,1.1,0,Math.PI*2);c.fill();}
  }
  c.globalAlpha=.60*fade;c.fillStyle=color;
  c.beginPath();c.arc(fx,fy,3,0,Math.PI*2);c.fill();
  c.restore();
}
let lastFrame = 0;
function tick(t) {
  requestAnimationFrame(tick);
  if (t - lastFrame < 33) return;
  lastFrame = t;
  if (playing && loop) {
    const phase = ((ctx.currentTime - startTime) * state.bpm) / (60 * 32);
    state.focus =
      anchor + (1 - anchor) * 0.5 * (1 - Math.cos(2 * Math.PI * phase));
    showFocus();
    params();
  }
  $("meter").style.setProperty(
    "--vu",
    clamp(100 + 34 * Math.log10(vu + 1e-6), 0, 100) + "%",
  );
  vu *= 0.8;
  drawRayOverlay(t);
}
const wave = $("wave");
function scrub(e) {
  const rect = wave.getBoundingClientRect();
  seek((e.clientX - rect.left) / rect.width);
}
wave.onpointerdown = (e) => {
  if (!loaded) return $("file").click();
  wave.setPointerCapture(e.pointerId);
  scrub(e);
};
wave.onpointermove = (e) => {
  if (wave.hasPointerCapture(e.pointerId)) scrub(e);
};
wave.onkeydown = (e) => {
  if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    seek(state.focus + (e.key === "ArrowRight" ? 0.01 : -0.01));
  }
};
function createDials() {
  labels.forEach((name, i) => {
    const el = document.createElement("div");
    el.className = "dial";
    el.tabIndex = 0;
    el.role = "slider";
    el.setAttribute("aria-label", name);
    el.setAttribute("aria-valuemin", 0);
    el.setAttribute("aria-valuemax", 100);
    el.title = "Arrastra hacia arriba o abajo · doble clic para restaurar";
    el.innerHTML =
      '<div class="face"></div><div class="cap"><b></b></div><span>' +
      name +
      "</span>";
    let start;
    function set(v) {
      state.knobs[i] = clamp(Math.round(v), 0, 100);
      paintDials();
      syncSound();
    }
    el.onpointerdown = (e) => {
      el.setPointerCapture(e.pointerId);
      start = { y: e.clientY, x: e.clientX, v: state.knobs[i] };
    };
    el.onpointermove = (e) => {
      if (el.hasPointerCapture(e.pointerId))
        set(
          start.v +
            (start.y - e.clientY + e.clientX - start.x) /
              (e.shiftKey ? 6 : 1.55),
        );
    };
    el.ondblclick = () => set(presets[current].knobs[i]);
    el.onkeydown = (e) => {
      const delta = {
        ArrowDown: -1,
        ArrowLeft: -1,
        ArrowRight: 1,
        ArrowUp: 1,
        Home: -100,
        End: 100,
        PageUp: 10,
        PageDown: -10,
      }[e.key];
      if (delta) {
        e.preventDefault();
        set(state.knobs[i] + delta);
      }
    };
    q(".knobs").append(el);
  });
}
function paintDials() {
  all(".dial").forEach((el, i) => {
    const v = state.knobs[i];
    el.style.setProperty("--a", v * 2.7 - 135 + "deg");
    el.querySelector("b").textContent = v;
    el.setAttribute("aria-valuenow", v);
  });
}
const chords = {
  m: [0, 3, 7],
  "": [0, 4, 7],
  7: [0, 4, 7, 10],
  m9: [0, 3, 7, 10, 14],
  maj9: [0, 4, 7, 11, 14],
};
const minor = [
  [0, "m"],
  [3, ""],
  [-2, ""],
  [7, "m"],
  [-4, ""],
  [5, "m"],
  [7, "7"],
  [0, "m9"],
];
const major = [
  [0, ""],
  [5, ""],
  [7, ""],
  [-3, "m"],
  [2, "m"],
  [4, "m"],
  [7, "7"],
  [0, "maj9"],
];
function makePads() {
  const root = (state.scale % 12) + 12 * (state.oct + 1);
  bank = (state.scale < 12 ? minor : major).map(([interval, quality]) => {
    let r = root + interval;
    if (r < 12 * (state.oct + 1)) r += 12;
    if (r >= 12 * (state.oct + 2)) r -= 12;
    return {
      name: notes[r % 12] + quality,
      pitches: chords[quality].map((n) => n + r),
    };
  });
  q(".pads").innerHTML = bank
    .map(
      (ch, i) =>
        '<button data-pad="' +
        i +
        '" aria-label="Acorde ' +
        ch.name +
        '"><span class="title mono">0' +
        (i + 1) +
        '<i class="dot"></i></span><b>' +
        ch.name +
        "</b></button>",
    )
    .join("");
}
function makeKeys() {
  const num = mobile.matches ? 8 : 15;
  let html = "";
  function key(n, black, style = "") {
    const val = 12 * (state.oct + 1) + n;
    return (
      '<button data-note="' +
      val +
      '" aria-label="' +
      notes[val % 12] +
      (Math.floor(val / 12) - 1) +
      '" class="' +
      (black ? "black" : "white") +
      '" style="' +
      style +
      '">' +
      (n % 12 ? "" : "<span>Do" + (state.oct + n / 12) + "</span>") +
      "</button>"
    );
  }
  for (let i = 0; i < num; i++) {
    const n = 12 * Math.floor(i / 7) + [0, 2, 4, 5, 7, 9, 11][i % 7];
    html += key(n, false);
    if (i < num - 1 && ![2, 6].includes(i % 7))
      html += key(
        n + 1,
        true,
        "left:" +
          ((mobile.matches ? 2 : 0.5) +
            ((i + 1) * (mobile.matches ? 96 : 99)) / num) +
          "%",
      );
  }
  q(".keys").innerHTML = html;
  $("octave").textContent = "OCT " + state.oct;
  for (let id of ["higher", "plus"]) $(id).disabled = state.oct >= 6;
  for (let id of ["lower", "minus"]) $(id).disabled = state.oct <= 1;
}
function updateNotes() {
  const active = [...held.values()];
  const lastPad = active.filter((v) => v.pad != null).at(-1)?.pad ?? latched;
  const pitches = active.flatMap((v) => (v.pitch == null ? [] : [v.pitch]));
  if (!pitches.length && lastPad != null)
    pitches.push(...bank[lastPad].pitches);
  const unique = [...new Set(pitches)].sort((a, b) => a - b);
  post("keys", {
    data: Float32Array.from(unique, (n) => 2 ** ((n - 60) / 12)),
  });
  const chord =
    lastPad != null && unique.join() == bank[lastPad].pitches.join()
      ? lastPad
      : null;
  for (const el of all("[data-pad]")) {
    const i = +el.dataset.pad,
      selected = i === chord;
    el.className = selected ? "orange" : i >= 6 ? "dark" : "";
    el.setAttribute("aria-pressed", selected);
  }
  for (const el of all("[data-note]")) {
    const pressed = unique.includes(+el.dataset.note);
    el.classList.toggle("pressed", pressed);
    el.setAttribute("aria-pressed", pressed);
  }
  $("notes").textContent =
    chord != null
      ? bank[chord].name
      : unique.map((n) => notes[n % 12]).join(" ") || "Libre";
}
function press(id, value) {
  if (!loaded) return notify("Cargando muestra…");
  if (!playing) play(true);
  if (hold && value.pad != null) {
    latched = value.pad;
    held.delete("sustain");
  } else {
    if (value.pitch != null) held.delete("sustain");
    held.set(id, value);
  }
  updateNotes();
}
function release(id) {
  const value = held.get(id);
  if (!value) return;
  held.delete(id);
  if (
    hold &&
    value.pitch != null &&
    ![...held.values()].some((v) => v.pitch != null)
  )
    held.set("sustain", value);
  updateNotes();
  if (!hold && startedByNote && !held.size) pause();
}
for (const el of [q(".keys"), q(".pads")]) {
  const button = (e) => e.target.closest("button");
  const trigger = (b, id) =>
    press(
      id,
      b.dataset.pad != null
        ? { pad: +b.dataset.pad }
        : { pitch: +b.dataset.note },
    );
  el.onpointerdown = (e) => {
    const b = button(e);
    if (!b || e.button !== 0) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    trigger(b, e.pointerId);
  };
  el.onpointermove = (e) => {
    if (!el.hasPointerCapture(e.pointerId)) return;
    const b = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest("button");
    if (b && el.contains(b)) trigger(b, e.pointerId);
  };
  el.onlostpointercapture = (e) => release(e.pointerId);
  el.onclick = (e) => {
    if (e.detail === 0 && button(e)) {
      trigger(button(e), "access");
      setTimeout(() => release("access"), 500);
    }
  };
}
function changeOct(d) {
  const old = state.oct;
  state.oct = clamp(old + d, 1, 6);
  // Momentary notes keep their physical IDs until their own Note Off,
  // even when rebuilding the keyboard or pad layout.
  if (hold) held.clear();
  makeKeys();
  makePads();
  updateNotes();
}
$("higher").onclick = $("plus").onclick = () => changeOct(1);
$("lower").onclick = $("minus").onclick = () => changeOct(-1);
$("hold").onclick = () => {
  hold = !hold;
  $("hold").setAttribute("aria-pressed", hold);
  if (!hold) {
    latched = null;
    held.clear();
    updateNotes();
    pause();
  }
  notify(hold ? "Notas sostenidas" : "El sonido se detiene al soltar");
};
const keyboard = "awsedftgyhujkolp";
window.onkeydown = (e) => {
  if (
    dialog.open ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    e.repeat ||
    e.target.matches("input,select")
  )
    return;
  let key = e.key.toLowerCase(),
    n = keyboard.indexOf(key);
  if (n !== -1) press(e.code, { pitch: 12 * (state.oct + 1) + n });
  else if (/^[1-8]$/.test(key)) press(e.code, { pad: Number(key) - 1 });
  else if (e.code === "Space" && !e.target.closest("button")) {
    e.preventDefault();
    $("play").click();
  } else if (e.code === "Escape") stop();
};
window.onkeyup = (e) => release(e.code);
window.onblur = () => {
  for (const k of [...held.keys()]) if (k !== "sustain") release(k);
};
function selectPreset(i) {
  current = (i + presets.length) % presets.length;
  state = { ...presets[current], knobs: [...presets[current].knobs] };
  for (const id in options) $(id).value = state[id];
  $("preset").textContent = pad(current + 1) + " " + state.name;
  $("tempo").textContent = state.bpm + " BPM";
  // Neon starts with the original free pitch; pads/MIDI still work on demand.
  latched = hold && !state.neon ? 0 : null;
  if (hold) held.clear();
  paintDials();
  makePads();
  makeKeys();
  updateNotes();
  syncSound();
  showFocus();
  resetSweep();
}
$("prev").onclick = () => selectPreset(current - 1);
$("next").onclick = () => selectPreset(current + 1);
$("preset").onclick = () => {
  panel("Sonidos");
  presets.forEach((p, i) =>
    item(pad(i + 1) + " · " + p.name, () => {
      selectPreset(i);
      dialog.close();
    }),
  );
};
function edit(title, description, value, label, fn, num = false) {
  panel(title);
  item(description);
  const input = document.createElement("input");
  input.value = value;
  input.maxLength = 28;
  input.setAttribute("aria-label", title);
  if (num) {
    input.type = "number";
    input.min = 40;
    input.max = 240;
  }
  content.append(input);
  const submit = item(label, () => {
    if (!input.value.trim() || !input.reportValidity()) return;
    if (fn(input.value.trim())) dialog.close();
  });
  input.onkeydown = (e) => {
    if (e.key === "Enter") submit.click();
  };
  input.focus();
  input.select();
}
$("save").onclick = () =>
  edit(
    "Guardar ajustes",
    "Se guardan en este navegador. La muestra de audio queda fuera del preset.",
    state.name,
    "Guardar como nuevo",
    (name) => {
      const p = { ...state, name, knobs: [...state.knobs] };
      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify([...presets.slice(factory), p]),
        );
      } catch {
        notify("No hay almacenamiento disponible");
        return false;
      }
      presets.push(p);
      current = presets.length - 1;
      $("preset").textContent = pad(current + 1) + " " + name;
      notify("Ajustes guardados");
      return true;
    },
  );
$("tempo").onclick = () =>
  edit(
    "Tempo",
    "De 40 a 240 BPM. Controla el delay y el barrido en bucle.",
    state.bpm,
    "Aplicar",
    (v) => {
      state.bpm = Number(v);
      $("tempo").textContent = v + " BPM";
      syncSound();
      resetSweep();
      return true;
    },
    true,
  );
// Demonstration runs the actual offline estimator in a separate worker.
// A fixed synthetic scene makes the experiment repeatable and independent of playback.
const labNs = [4, 16, 64, 256, 1024];
const labMethods = [
  {k:"mc", id:0, label:"Monte Carlo", color:"#b33c19"},
  {k:"strat", id:1, label:"Estratificado", color:"#405f8b"},
  {k:"qmc", id:2, label:"QMC (áurea)", color:"#246c39"},
  {k:"imp", id:3, label:"Importancia", color:"#765091"},
];
let mathWorker = null;
let mathGeneration = 0;
function closeMathLab() {
  mathGeneration++;
  if (mathWorker) mathWorker.terminate();
  mathWorker = null;
}
dialog.addEventListener("close", closeMathLab);
function labFixture() {
  const sr = 48000, sample = new Float32Array(8192);
  for(let i=0;i<sample.length;i++){
    const t=i/sr;
    sample[i]=(.35*Math.sin(2*Math.PI*180*t)+.18*Math.sin(2*Math.PI*1130*t)+.1*Math.sin(2*Math.PI*3200*t))*(.6+.4*Math.sin(2*Math.PI*7*t));
  }
  return {sample, sampleRate:sr, f0:2048, A:1024, Ns:labNs, trials:12, seed:0x524159, methods:labMethods.map(({k,id})=>({k,id}))};
}
function labResults(container, curves) {
  // Report actual measured pooled RMSE, not a theoretical or mocked ranking.
  const table = document.createElement("table");
  table.className = "lab-table";
  const head = table.createTHead().insertRow();
  for(const name of ["Rayos", "MC", "Estrat.", "QMC", "Imp."]){
    const th=document.createElement("th"); th.textContent=name; th.scope="col"; head.append(th);
  }
  const body=table.createTBody();
  for(let i=0;i<labNs.length;i++){
    const row=body.insertRow();
    const th=document.createElement("th"); th.scope="row"; th.textContent=labNs[i]; row.append(th);
    for(const m of labMethods) row.insertCell().textContent=curves[m.k][i].toExponential(2);
  }
  // Log-log visualization: each method is plotted at all measured N.
  const ns="http://www.w3.org/2000/svg";
  const svg=document.createElementNS(ns,"svg");
  svg.setAttribute("viewBox","0 0 420 190");
  svg.setAttribute("role","img");
  svg.setAttribute("aria-label","Error RMS frente al número de rayos, en escala logarítmica. Los valores exactos aparecen en la tabla.");
  const vals=labMethods.flatMap(m=>curves[m.k]).map(v=>Math.log10(Math.max(v,1e-12)));
  const min=Math.floor(Math.min(...vals)), max=Math.ceil(Math.max(...vals));
  const px=i=>44+i*88, py=v=>150-(Math.log10(Math.max(v,1e-12))-min)*130/Math.max(1,max-min);
  function shape(tag,attrs,content){
    const e=document.createElementNS(ns,tag); for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);
    if(content!=null)e.textContent=content; svg.append(e); return e;
  }
  for(let y=min;y<=max;y++){
    const yy=py(10**y); shape("line",{x1:44,y1:yy,x2:400,y2:yy,stroke:"#c8c7be","stroke-width":1});
    shape("text",{x:2,y:yy+4,fill:"#51524a","font-size":11}, "10^"+y);
  }
  for(let i=0;i<labNs.length;i++)shape("text",{x:px(i),y:168,"text-anchor":"middle",fill:"#51524a","font-size":11},labNs[i]);
  for(const m of labMethods){
    shape("polyline",{points:curves[m.k].map((v,i)=>px(i)+","+py(v)).join(" "),stroke:m.color,"stroke-width":2.5,fill:"none"});
    curves[m.k].forEach((v,i)=>shape("circle",{cx:px(i),cy:py(v),r:3,fill:m.color}));
  }
  shape("text",{x:223,y:185,"text-anchor":"middle",fill:"#51524a","font-size":12},"Número de rayos N");
  const legend=document.createElement("div"); legend.className="lab-legend";
  for(const m of labMethods){const l=document.createElement("span");l.style.color=m.color;l.textContent=m.label;legend.append(l);}
  container.replaceChildren(svg,legend,table);
}
function showMathLab() {
  panel("Matemáticas · Convergence Lab");
  dialog.classList.add("math-panel");
  item("De la luz al sonido: en lugar de sumar rayos de luz en un píxel, RayDrone muestrea fragmentos alrededor de un foco temporal en el buffer de audio. El laboratorio mide la convergencia de un grano fijo, no la calidad musical del drone completo.");
  const formula=item("ŷₙ[t] = w[t] · (1/N) · Σ s(f + kᵢ + t)");
  formula.className="lab-formula";
  item("s es la muestra, f el foco, kᵢ los offsets con distribución triangular, w la ventana Hann y N el número de rayos. Comparamos la estimación con la suma ponderada exacta mediante el error RMS.");
  item("Monte Carlo elige offsets aleatorios; estratificado divide la distribución en intervalos; QMC usa una secuencia de baja discrepancia basada en la proporción áurea. Importancia muestrea según energía y repondera por p/q. El error típico de Monte Carlo independiente decrece como 1/√N; no hay una clasificación universal para todas las muestras.");
  const status=item("Señal sintética fija · 12 tiradas por N y método · WASM real aislado del audio en directo.");
  status.setAttribute("role","status");
  const result=document.createElement("div"); result.className="lab-results";
  const run=item("Ejecutar demostración",async()=>{
    closeMathLab(); const generation=mathGeneration;
    run.disabled=true; result.replaceChildren(); status.textContent="Calculando…";
    try{
      const wasmBytes=await bytes("raydrone.wasm"+runtimeQuery);
      if(generation!==mathGeneration)return;
      const worker=new Worker("lab-worker.js"+runtimeQuery);
      mathWorker=worker;
      const finish=()=>{worker.terminate();if(mathWorker===worker)mathWorker=null;run.disabled=false;};
      worker.onerror=e=>{if(generation===mathGeneration){status.textContent="Error del laboratorio: "+e.message;finish();}};
      worker.onmessage=({data:d})=>{
        if(generation!==mathGeneration)return;
        if(d.type==="progress")status.textContent="Calculando "+d.done+"/"+d.total+"…";
        else if(d.type==="done"){
          if(!labMethods.every(m=>d.curves[m.k]?.length===labNs.length&&d.curves[m.k].every(Number.isFinite))){
            status.textContent="Resultados no válidos.";finish();return;
          }
          labResults(result,d.curves);
          status.textContent="Error RMS medido (menor es mejor). El resultado corresponde a esta señal, no a todas las fuentes.";
          finish();
        }else if(d.type==="error"){status.textContent="Error del laboratorio: "+d.message;finish();}
      };
      const fixture=labFixture();
      worker.postMessage({type:"run",wasmBytes,...fixture},[fixture.sample.buffer]);
    }catch(e){if(generation===mathGeneration){status.textContent="No se pudo iniciar el laboratorio: "+e.message;run.disabled=false;}}
  });
  content.append(result);
  item("En directo: 2.000 rayos candidatos y hasta 36 voces audibles. La recursión genera hijos y mueve foco/apertura; estos procesos son distintos del test de convergencia.");
  const link=document.createElement("a");link.href="https://github.com/cescofors75/RayDrone";link.target="_blank";link.rel="noopener";link.textContent="Código fuente y documentación técnica";
  content.append(link);
}
$("menu").onclick = () => {
  panel(pulsoVersion ? "Pulso 2027 · v" + pulsoVersion : "Pulso 2027");
  item(sourceName + " · " + duration.toFixed(1) + " s");
  item("Restaurar muestra original", () => {
    dialog.close();
    load();
  });
  item("Matemáticas · Monte Carlo", showMathLab);
  item("MIDI · Akai MPD218", () => $("midi").click());
  if (recordUrl) downloadLink();
  item(
    "Toca un acorde o pulsa Play. Desliza sobre la onda para mover el foco y arrastra los mandos en vertical. El bucle recorre la muestra desde el foco y vuelve en ocho compases.",
  );
  item("Recursión reactiva el motor generativo original: los rayos engendran nuevos rayos al terminar y la energía sonora modifica el foco y la apertura. 4–12 % de probabilidad de rebote y realimentación suave; Off lo desactiva.");
  item("La onda muestra nacimientos reales de rayos: sus posiciones vienen del motor y el color indica el material activo. La lupa ×N amplía la separación local de los rayos en muestras largas; los puntos inferiores conservan la posición real. Las líneas hacia el foco ilustran la convergencia; no registran parentesco ni fase por rayo.");
  item("Material cambia el timbre de los rayos. Efecto selecciona un solo efecto; Sin efecto lo desactiva. Espacio controla la anchura y la reverberación por separado.");
  item(
    "HOLD sostiene la última nota. Usa 1–8 para acordes y A W S E D F para el piano. Pulsa el botón rojo para iniciar y terminar la grabación.",
  );
  const a = document.createElement("a");
  a.textContent = "Abrir el estudio completo · versión anterior";
  a.href = "https://wasm-neon.vercel.app/";
  a.rel = "noopener";
  a.target = "_blank";
  content.append(a);
};
function resize() {
  q("main").classList.toggle("mobile", mobile.matches);
  makeKeys();
  updateNotes();
  drawWave();
}
q("main").classList.toggle("mobile", mobile.matches);
createDials();
selectPreset(defaultPreset);
paintTransport();
load();
mobile.addEventListener("change", resize);
new ResizeObserver(drawWave).observe(wave);
requestAnimationFrame(tick);
