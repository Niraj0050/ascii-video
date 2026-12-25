/* ASCII Studio — High-DPI Real-Time Video Engine with Crisp Zoom & Inspector */

const RAMPS = {
  rich: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
  classic: " .:-=+*#%@",
  blocks: " ░▒▓█",
  binary: " 01",
};

const PRESETS = {
  classic: { cols: 96, aspect: 1.65 },
  fine: { cols: 146, aspect: 1.65 },
  ultra: { cols: 210, aspect: 1.6 },
};

const THEMES = {
  mono: [240, 245, 250],
  green: [74, 222, 128],
  amber: [251, 191, 36],
  cyan: [56, 189, 248],
};

const INTRO_DURATION = 2.2;
const FONT_FAMILY = '"Consolas", "JetBrains Mono", "Cascadia Mono", monospace';

// DOM Elements
const canvas = document.getElementById("asciiCanvas");
const ctx = canvas.getContext("2d", { alpha: false });
const stage = document.getElementById("stage");
const canvasWrap = document.getElementById("canvasWrap");
const scanlinesOverlay = document.getElementById("scanlinesOverlay");
const sourceVideo = document.getElementById("sourceVideo");
const sourceImage = document.getElementById("sourceImage");
const dropOverlay = document.getElementById("dropOverlay");
const dropTitle = document.getElementById("dropTitle");
const dropDesc = document.getElementById("dropDesc");
const dropDetail = document.getElementById("dropDetail");
const convertPanel = document.getElementById("convertPanel");
const convertStartInput = document.getElementById("convertStartInput");
const convertEndInput = document.getElementById("convertEndInput");
const convertNowBtn = document.getElementById("convertNowBtn");
const convertProgressWrap = document.getElementById("convertProgressWrap");
const convertProgressBar = document.getElementById("convertProgressBar");
const convertStatus = document.getElementById("convertStatus");
const urlInput = document.getElementById("urlInput");
const urlLoadBtn = document.getElementById("urlLoadBtn");

const inspector = document.getElementById("inspector");
const inspectorChar = document.getElementById("inspectorChar");
const inspectorName = document.getElementById("inspectorName");
const inspectorCode = document.getElementById("inspectorCode");
const inspectorPos = document.getElementById("inspectorPos");
const inspectorLum = document.getElementById("inspectorLum");

const statsPill = document.getElementById("statsPill");
const fpsPill = document.getElementById("fpsPill");
const playPauseBtn = document.getElementById("playPauseBtn");
const seekBar = document.getElementById("seekBar");
const timeLabel = document.getElementById("timeLabel");
const zoomSlider = document.getElementById("zoomSlider");
const zoomResetBtn = document.getElementById("zoomResetBtn");
const gridToggleBtn = document.getElementById("gridToggleBtn");
const sidebar = document.getElementById("sidebar");
const panelToggleBtn = document.getElementById("panelToggleBtn");
const toastMsg = document.getElementById("toastMsg");
const seekRangeHighlight = document.getElementById("seekRangeHighlight");
const trimBox = document.getElementById("trimBox");
const trimDurationLabel = document.getElementById("trimDurationLabel");
const trimStartInput = document.getElementById("trimStartInput");
const trimEndInput = document.getElementById("trimEndInput");
const trimStartSlider = document.getElementById("trimStartSlider");
const trimEndSlider = document.getElementById("trimEndSlider");
const trimLoopToggle = document.getElementById("trimLoopToggle");
const recordClipBtn = document.getElementById("recordClipBtn");

// Offscreen sampler canvas & built-in procedural demo canvas
const sampleCanvas = document.createElement("canvas");
const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });
const demoCanvas = document.createElement("canvas");
demoCanvas.width = 640;
demoCanvas.height = 360;
const demoCtx = demoCanvas.getContext("2d");

// Application state
const state = {
  cols: 146,
  rows: 82,
  cellAspect: 1.65,
  rampKey: "rich",
  sortedChars: "",
  colorMode: "mono",
  contrast: 1.2,
  brightness: 0,
  shading: true,
  invert: false,
  showGrid: true,
  sourceType: "demo", // "demo" | "video" | "image" | "webcam"
  mediaReady: false,
  mediaW: 640,
  mediaH: 360,
  demoTime: 0,
  demoPaused: false,
  webcamStream: null,
  objectUrl: null,
  currentFile: null,
  currentFileName: "",
  currentFileType: "",
  isConvertedBlob: false,
  currentMediaUrl: "",
  isRemoteUrl: false,
  localBackend: false,
  // Video time period (trim) state in seconds
  trimStart: 0,
  trimEnd: 0,
  trimEnabled: true,
  recordingClip: false,
  // Display geometry (CSS pixels before zoom)
  baseW: 480,
  baseH: 760,
  cellW: 3.3,
  cellH: 5.0,
  dpr: Math.min(window.devicePixelRatio || 1, 2),
  // Zoom & Pan (grid-space center)
  zoom: 1.0,
  camX: 73,
  camY: 77.5,
  dragging: false,
  dragLastX: 0,
  dragLastY: 0,
  hoverX: -1,
  hoverY: -1,
  // Current frame data for crisp zoom + export + inspector
  idxFrame: null,
  lumFrame: null,
  rgbFrame: null,
  // Intro scatter particles
  introElapsed: 0,
  introParticles: null,
  // FPS tracking
  lastFrameTime: performance.now(),
  fpsAccum: 0,
  fpsCount: 0,
  // Pre-rendered glyph canvases for fast unzoomed/low-zoom drawing
  glyphBitmaps: [],
  glyphBitmapKey: "",
};

// Sort ramp characters by actual rendered pixel density (just like ascii.py)
function buildSortedRamp(rawChars) {
  const unique = [...new Set(rawChars.length ? rawChars : " .@#")];
  const probe = document.createElement("canvas");
  probe.width = 24;
  probe.height = 28;
  const pCtx = probe.getContext("2d", { willReadFrequently: true });
  pCtx.font = `20px ${FONT_FAMILY}`;
  pCtx.textAlign = "center";
  pCtx.textBaseline = "middle";

  const scored = unique.map((ch) => {
    pCtx.fillStyle = "#000";
    pCtx.fillRect(0, 0, probe.width, probe.height);
    pCtx.fillStyle = "#fff";
    pCtx.fillText(ch, probe.width / 2, probe.height / 2);
    const data = pCtx.getImageData(0, 0, probe.width, probe.height).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i];
    return { ch, density: sum / (probe.width * probe.height * 255) };
  });

  scored.sort((a, b) => a.density - b.density);
  return scored.map((s) => s.ch).join("");
}

function getRawRamp() {
  if (state.rampKey === "custom") {
    return document.getElementById("customRampInput").value || " .@#";
  }
  return RAMPS[state.rampKey] || RAMPS.rich;
}

function rebuildRamp() {
  state.sortedChars = buildSortedRamp(getRawRamp());
  state.glyphBitmapKey = "";
}

function showToast(msg) {
  toastMsg.textContent = msg;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toastMsg.textContent = "";
  }, 2400);
}

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function parseTime(str) {
  const s = String(str || "").trim();
  if (!s) return NaN;
  if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s);
  const parts = s.split(":").map((p) => parseFloat(p));
  if (parts.some((p) => !Number.isFinite(p) || p < 0)) return NaN;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return NaN;
}

function updateTrimUI() {
  const dur = sourceVideo.duration;
  const isVideo = state.sourceType === "video" && Number.isFinite(dur) && dur > 0;
  trimBox.hidden = !isVideo;
  if (!isVideo) {
    seekRangeHighlight.hidden = true;
    return;
  }

  state.trimStart = Math.max(0, Math.min(state.trimStart, Math.max(0, dur - 0.1)));
  state.trimEnd = Math.max(state.trimStart + 0.1, Math.min(state.trimEnd || dur, dur));

  trimStartSlider.max = String(dur);
  trimEndSlider.max = String(dur);
  trimStartSlider.value = String(state.trimStart);
  trimEndSlider.value = String(state.trimEnd);
  trimStartInput.value = formatTime(state.trimStart);
  trimEndInput.value = formatTime(state.trimEnd);

  const clipLen = state.trimEnd - state.trimStart;
  const isTrimmed = state.trimStart > 0.2 || state.trimEnd < dur - 0.2;
  trimDurationLabel.textContent = isTrimmed ? `Clip ${formatTime(clipLen)}` : `Full ${formatTime(dur)}`;

  if (state.trimEnabled && isTrimmed) {
    const leftPct = (state.trimStart / dur) * 100;
    const widthPct = ((state.trimEnd - state.trimStart) / dur) * 100;
    seekRangeHighlight.style.left = `${leftPct}%`;
    seekRangeHighlight.style.width = `${widthPct}%`;
    seekRangeHighlight.hidden = false;
  } else {
    seekRangeHighlight.hidden = true;
  }
}

function resetTrimToFull() {
  const dur = sourceVideo.duration;
  if (!Number.isFinite(dur) || dur <= 0) return;
  state.trimStart = 0;
  state.trimEnd = dur;
  updateTrimUI();
}

function computeLayout() {
  const wrapRect = canvasWrap.getBoundingClientRect();
  const maxW = Math.max(200, wrapRect.width - 12);
  const maxH = Math.max(200, wrapRect.height - 12);
  const mediaRatio = state.mediaW / state.mediaH;

  let drawH = maxH;
  let drawW = drawH * mediaRatio;
  if (drawW > maxW) {
    drawW = maxW;
    drawH = drawW / mediaRatio;
  }

  state.baseW = Math.max(120, Math.floor(drawW));
  state.baseH = Math.max(120, Math.floor(drawH));

  const oldRows = state.rows;
  state.rows = Math.max(
    16,
    Math.round((state.cols * (state.mediaH / state.mediaW)) / state.cellAspect)
  );
  state.cellW = state.baseW / state.cols;
  state.cellH = state.baseH / state.rows;

  state.dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.style.width = `${state.baseW}px`;
  canvas.style.height = `${state.baseH}px`;
  canvas.width = Math.round(state.baseW * state.dpr);
  canvas.height = Math.round(state.baseH * state.dpr);

  sampleCanvas.width = state.cols;
  sampleCanvas.height = state.rows;

  if (oldRows !== state.rows || state.zoom === 1) {
    state.camX = state.cols / 2;
    state.camY = state.rows / 2;
  }
  clampCamera();
  statsPill.textContent = `${state.cols}×${state.rows} · ${(
    state.cols * state.rows
  ).toLocaleString()} chars`;
}

function clampCamera() {
  const visCols = state.cols / state.zoom;
  const visRows = state.rows / state.zoom;
  const halfC = visCols / 2;
  const halfR = visRows / 2;
  state.camX = Math.max(halfC, Math.min(state.cols - halfC, state.camX));
  state.camY = Math.max(halfR, Math.min(state.rows - halfR, state.camY));
}

function applyZoom(newZoom, anchorCssX, anchorCssY) {
  const clamped = Math.max(1.0, Math.min(16.0, newZoom));
  if (anchorCssX !== undefined && anchorCssY !== undefined) {
    const oldVisC = state.cols / state.zoom;
    const oldVisR = state.rows / state.zoom;
    const left = state.camX - oldVisC / 2;
    const top = state.camY - oldVisR / 2;
    const gx = left + (anchorCssX / state.baseW) * oldVisC;
    const gy = top + (anchorCssY / state.baseH) * oldVisR;

    const newVisC = state.cols / clamped;
    const newVisR = state.rows / clamped;
    state.camX = gx - (anchorCssX / state.baseW - 0.5) * newVisC;
    state.camY = gy - (anchorCssY / state.baseH - 0.5) * newVisR;
  }
  state.zoom = clamped;
  clampCamera();
  zoomSlider.value = clamped.toFixed(1);
  zoomResetBtn.textContent = `${clamped.toFixed(1)}×`;
  canvas.classList.toggle("zoomed", clamped > 1.02);
}

// Procedural animated demo scene (requires no video file on Vercel/GitHub)
function drawDemoScene(t) {
  const w = demoCanvas.width;
  const h = demoCanvas.height;
  demoCtx.fillStyle = "#040507";
  demoCtx.fillRect(0, 0, w, h);

  // Soft ambient glowing waves in the background
  for (let i = 0; i < 6; i++) {
    const yBase = h * (0.15 + i * 0.14);
    demoCtx.strokeStyle = `rgba(90, 120, 150, ${0.14 + 0.04 * i})`;
    demoCtx.lineWidth = 2;
    demoCtx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const y = yBase + Math.sin(x * 0.012 + t * 1.4 + i) * 18;
      if (x === 0) demoCtx.moveTo(x, y);
      else demoCtx.lineTo(x, y);
    }
    demoCtx.stroke();
  }

  // Smooth blink cycle
  const blinkPhase = t % 4.6;
  let openAmt = 1.0;
  if (blinkPhase > 4.2 && blinkPhase < 4.5) {
    const p = (blinkPhase - 4.2) / 0.3;
    openAmt = Math.abs(Math.cos(p * Math.PI));
  }
  openAmt = Math.max(0.06, openAmt);

  // Gaze gently drifts around (or follows cursor)
  let gazeX = Math.sin(t * 0.9) * 20;
  let gazeY = Math.cos(t * 0.65) * 10;
  if (state.hoverX >= 0 && state.hoverY >= 0 && state.baseW > 0 && state.baseH > 0) {
    gazeX = ((state.hoverX / state.baseW) - 0.5) * 44;
    gazeY = ((state.hoverY / state.baseH) - 0.5) * 20;
  }

  const eyeCenters = [w * 0.32, w * 0.68];
  const eyeY = h * 0.5;
  const rx = 86;
  const ry = 46 * openAmt;

  for (const cx of eyeCenters) {
    // Soft outer halo
    const halo = demoCtx.createRadialGradient(cx, eyeY, 20, cx, eyeY, 130);
    halo.addColorStop(0, "rgba(210, 230, 255, 0.25)");
    halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    demoCtx.fillStyle = halo;
    demoCtx.beginPath();
    demoCtx.arc(cx, eyeY, 130, 0, Math.PI * 2);
    demoCtx.fill();

    // Almond eye outline clip
    demoCtx.save();
    demoCtx.beginPath();
    demoCtx.moveTo(cx - rx, eyeY);
    demoCtx.quadraticCurveTo(cx, eyeY - ry * 1.9, cx + rx, eyeY);
    demoCtx.quadraticCurveTo(cx, eyeY + ry * 1.9, cx - rx, eyeY);
    demoCtx.closePath();

    const sclera = demoCtx.createRadialGradient(cx, eyeY, 8, cx, eyeY, rx);
    sclera.addColorStop(0, "#f5f8fc");
    sclera.addColorStop(0.7, "#b8c4d4");
    sclera.addColorStop(1, "#303a46");
    demoCtx.fillStyle = sclera;
    demoCtx.fill();
    demoCtx.clip();

    // Iris
    const ix = cx + gazeX;
    const iy = eyeY + gazeY;
    const irisGrad = demoCtx.createRadialGradient(ix, iy, 6, ix, iy, 36);
    irisGrad.addColorStop(0, "#101820");
    irisGrad.addColorStop(0.32, "#1f3042");
    irisGrad.addColorStop(0.55, "#5c8cb8");
    irisGrad.addColorStop(0.85, "#223448");
    irisGrad.addColorStop(1, "#090d12");
    demoCtx.fillStyle = irisGrad;
    demoCtx.beginPath();
    demoCtx.arc(ix, iy, 36, 0, Math.PI * 2);
    demoCtx.fill();

    // Subtle iris radial striations
    demoCtx.strokeStyle = "rgba(180, 220, 255, 0.35)";
    demoCtx.lineWidth = 1.2;
    for (let a = 0; a < 24; a++) {
      const ang = (a / 24) * Math.PI * 2 + t * 0.12;
      demoCtx.beginPath();
      demoCtx.moveTo(ix + Math.cos(ang) * 14, iy + Math.sin(ang) * 14);
      demoCtx.lineTo(ix + Math.cos(ang) * 33, iy + Math.sin(ang) * 33);
      demoCtx.stroke();
    }

    // Pupil
    demoCtx.fillStyle = "#020304";
    demoCtx.beginPath();
    demoCtx.arc(ix, iy, 15, 0, Math.PI * 2);
    demoCtx.fill();

    // Specular catchlight
    demoCtx.fillStyle = "#ffffff";
    demoCtx.beginPath();
    demoCtx.arc(ix - 10, iy - 11, 7, 0, Math.PI * 2);
    demoCtx.fill();
    demoCtx.beginPath();
    demoCtx.arc(ix + 12, iy + 9, 3, 0, Math.PI * 2);
    demoCtx.fill();

    // Top eyelid shadow
    const lidGrad = demoCtx.createLinearGradient(0, eyeY - ry, 0, eyeY + 12);
    lidGrad.addColorStop(0, "rgba(0,0,0,0.68)");
    lidGrad.addColorStop(1, "rgba(0,0,0,0)");
    demoCtx.fillStyle = lidGrad;
    demoCtx.fillRect(cx - rx, eyeY - ry * 2, rx * 2, ry * 2 + 12);
    demoCtx.restore();

    // Crisp eyelid rim
    demoCtx.strokeStyle = "#d8e4f0";
    demoCtx.lineWidth = 2.5;
    demoCtx.beginPath();
    demoCtx.moveTo(cx - rx, eyeY);
    demoCtx.quadraticCurveTo(cx, eyeY - ry * 1.9, cx + rx, eyeY);
    demoCtx.stroke();
  }
}

// Sample current media frame into idxFrame / lumFrame / rgbFrame
function sampleFrame() {
  if (!state.mediaReady) return false;
  let src;
  if (state.sourceType === "demo") {
    drawDemoScene(state.demoTime);
    src = demoCanvas;
  } else if (state.sourceType === "image") {
    src = sourceImage;
  } else {
    if (sourceVideo.readyState < 2) return false;
    src = sourceVideo;
  }

  const { cols, rows } = state;
  let pixels;
  try {
    sampleCtx.drawImage(src, 0, 0, cols, rows);
    pixels = sampleCtx.getImageData(0, 0, cols, rows).data;
  } catch {
    return false;
  }

  const total = cols * rows;
  if (!state.idxFrame || state.idxFrame.length !== total) {
    state.idxFrame = new Uint8Array(total);
    state.lumFrame = new Uint8Array(total);
    state.rgbFrame = new Uint8ClampedArray(total * 3);
  }

  const maxIdx = state.sortedChars.length - 1;
  const contrast = state.contrast;
  const brightness = state.brightness;
  const invert = state.invert;

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const r = pixels[p];
    const g = pixels[p + 1];
    const b = pixels[p + 2];
    state.rgbFrame[i * 3] = r;
    state.rgbFrame[i * 3 + 1] = g;
    state.rgbFrame[i * 3 + 2] = b;

    let lum = 0.299 * r + 0.587 * g + 0.114 * b;
    lum = (lum - 128) * contrast + 128 + brightness;
    lum = lum < 0 ? 0 : lum > 255 ? 255 : lum;
    if (invert) lum = 255 - lum;

    state.lumFrame[i] = lum;
    state.idxFrame[i] = Math.round((lum / 255) * maxIdx);
  }
  return true;
}

function buildIntroParticles() {
  if (!state.idxFrame) return;
  const { cols, rows, baseW, baseH, cellW, cellH } = state;
  const list = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const idx = state.idxFrame[i];
      if (idx === 0) continue;
      list.push({
        tx: (c + 0.5) * cellW,
        ty: (r + 0.5) * cellH,
        sx: Math.random() * (baseW + 100) - 50,
        sy: Math.random() * (baseH + 100) - 50,
        idx,
        lum: state.lumFrame[i],
        cr: state.rgbFrame[i * 3],
        cg: state.rgbFrame[i * 3 + 1],
        cb: state.rgbFrame[i * 3 + 2],
      });
    }
  }
  state.introParticles = list;
  state.introElapsed = 0;
}

function ensureGlyphBitmaps(fontPx) {
  const key = `${state.sortedChars}|${fontPx}|${state.colorMode}`;
  if (state.glyphBitmapKey === key || state.colorMode === "rgb") return;

  const baseColor = THEMES[state.colorMode] || THEMES.mono;
  const bw = Math.max(4, Math.ceil(fontPx * 0.8));
  const bh = Math.max(6, Math.ceil(fontPx * 1.15));

  state.glyphBitmaps = [...state.sortedChars].map((ch) => {
    const oc = document.createElement("canvas");
    oc.width = bw;
    oc.height = bh;
    const octx = oc.getContext("2d");
    octx.font = `${fontPx}px ${FONT_FAMILY}`;
    octx.textAlign = "center";
    octx.textBaseline = "middle";
    octx.fillStyle = `rgb(${baseColor[0]},${baseColor[1]},${baseColor[2]})`;
    octx.fillText(ch, bw / 2, bh / 2);
    return oc;
  });
  state.glyphBitmapKey = key;
}

function renderFrame() {
  const { dpr, baseW, baseH, cols, rows, zoom, camX, camY, sortedChars } = state;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, baseW, baseH);

  if (!state.idxFrame) return;

  const cellWz = state.cellW * zoom;
  const cellHz = state.cellH * zoom;
  const isRGB = state.colorMode === "rgb";
  const baseColor = THEMES[state.colorMode] || THEMES.mono;

  // Intro scatter-to-image animation
  if (state.introElapsed < INTRO_DURATION && state.introParticles) {
    const t = Math.min(state.introElapsed / INTRO_DURATION, 1);
    const ease = 1 - Math.pow(1 - t, 3);
    const fontPx = Math.max(4, state.cellH * 1.08);
    ctx.font = `${fontPx}px ${FONT_FAMILY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const pts = state.introParticles;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const x = p.sx + (p.tx - p.sx) * ease;
      const y = p.sy + (p.ty - p.sy) * ease;
      if (x < -10 || x > baseW + 10 || y < -10 || y > baseH + 10) continue;
      if (isRGB) {
        ctx.fillStyle = `rgb(${p.cr},${p.cg},${p.cb})`;
      } else {
        const alpha = state.shading ? Math.max(0.18, p.lum / 255) : 1;
        ctx.fillStyle = `rgba(${baseColor[0]},${baseColor[1]},${baseColor[2]},${alpha.toFixed(2)})`;
      }
      ctx.fillText(sortedChars[p.idx], x, y);
    }
    return;
  }

  // Visible grid window (supports sharp vector-rendered zooming up to 16×!)
  const visCols = cols / zoom;
  const visRows = rows / zoom;
  const left = camX - visCols / 2;
  const top = camY - visRows / 2;

  const c0 = Math.max(0, Math.floor(left));
  const c1 = Math.min(cols, Math.ceil(left + visCols));
  const r0 = Math.max(0, Math.floor(top));
  const r1 = Math.min(rows, Math.ceil(top + visRows));

  const drawGrid = state.showGrid && zoom >= 3.0;
  const fontPx = Math.max(3, cellHz * 1.04);

  // Use crisp native text rendering when zoomed in or in RGB mode; cached glyph bitmaps when zoomed out
  const useDirectText = isRGB || zoom >= 2.2 || fontPx >= 10;

  if (drawGrid) {
    ctx.strokeStyle = "rgba(255,255,255,0.09)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = c0; c <= c1; c++) {
      const x = Math.round((c - left) * cellWz) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, baseH);
    }
    for (let r = r0; r <= r1; r++) {
      const y = Math.round((r - top) * cellHz) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(baseW, y);
    }
    ctx.stroke();
  }

  if (useDirectText) {
    ctx.font = `${fontPx.toFixed(2)}px ${FONT_FAMILY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let r = r0; r < r1; r++) {
      const cy = (r - top + 0.5) * cellHz;
      for (let c = c0; c < c1; c++) {
        const i = r * cols + c;
        const idx = state.idxFrame[i];
        if (idx === 0) continue;
        const cx = (c - left + 0.5) * cellWz;
        if (isRGB) {
          const boost = state.shading ? 0.25 + (state.lumFrame[i] / 255) * 0.85 : 1;
          const rr = Math.min(255, Math.round(state.rgbFrame[i * 3] * boost));
          const gg = Math.min(255, Math.round(state.rgbFrame[i * 3 + 1] * boost));
          const bb = Math.min(255, Math.round(state.rgbFrame[i * 3 + 2] * boost));
          ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        } else {
          const alpha = state.shading ? Math.max(0.18, state.lumFrame[i] / 255) : 1;
          ctx.fillStyle = `rgba(${baseColor[0]},${baseColor[1]},${baseColor[2]},${alpha.toFixed(2)})`;
        }
        ctx.fillText(sortedChars[idx], cx, cy);
      }
    }
  } else {
    // Ultra-fast pre-rendered glyph bitmap blitting at normal view
    const bmpPx = Math.max(6, Math.round(fontPx * 2));
    ensureGlyphBitmaps(bmpPx);
    const bmps = state.glyphBitmaps;
    const drawW = cellWz * 1.1;
    const drawH = cellHz * 1.18;

    for (let r = r0; r < r1; r++) {
      const y = (r - top) * cellHz - (drawH - cellHz) / 2;
      for (let c = c0; c < c1; c++) {
        const i = r * cols + c;
        const idx = state.idxFrame[i];
        if (idx === 0) continue;
        const x = (c - left) * cellWz - (drawW - cellWz) / 2;
        ctx.globalAlpha = state.shading ? Math.max(0.18, state.lumFrame[i] / 255) : 1;
        ctx.drawImage(bmps[idx], x, y, drawW, drawH);
      }
    }
    ctx.globalAlpha = 1;
  }

  // Highlight hovered cell when zoomed in so user sees the exact inspected char
  if (state.hoverX >= 0 && state.hoverY >= 0 && state.hoverX < baseW && state.hoverY < baseH) {
    const hc = Math.floor(left + (state.hoverX / baseW) * visCols);
    const hr = Math.floor(top + (state.hoverY / baseH) * visRows);
    if (hc >= 0 && hc < cols && hr >= 0 && hr < rows) {
      if (zoom >= 2.0) {
        const hx = (hc - left) * cellWz;
        const hy = (hr - top) * cellHz;
        ctx.strokeStyle = `rgb(${baseColor[0]},${baseColor[1]},${baseColor[2]})`;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(hx, hy, cellWz, cellHz);
      }
      const idx = state.idxFrame[hr * cols + hc];
      const ch = sortedChars[idx];
      const lum = Math.round((state.lumFrame[hr * cols + hc] / 255) * 100);
      inspector.hidden = false;
      inspectorChar.textContent = ch === " " ? "·" : ch;
      inspectorName.textContent = ch === " " ? "SPACE" : `'${ch}'`;
      inspectorCode.textContent = `ASCII ${ch.charCodeAt(0)}`;
      inspectorPos.textContent = `row ${hr}, col ${hc}`;
      inspectorLum.textContent = `lum ${lum}% · ramp ${idx}/${sortedChars.length - 1}`;
    }
  } else {
    inspector.hidden = true;
  }
}

function tick(now) {
  const dt = Math.min(0.1, (now - state.lastFrameTime) / 1000);
  state.lastFrameTime = now;

  state.fpsAccum += dt;
  state.fpsCount += 1;
  if (state.fpsAccum >= 0.4) {
    fpsPill.textContent = `${Math.round(state.fpsCount / state.fpsAccum)} FPS`;
    state.fpsAccum = 0;
    state.fpsCount = 0;
  }

  if (state.mediaReady) {
    if (state.sourceType === "demo" && !state.demoPaused) {
      state.demoTime += dt * parseFloat(document.getElementById("speedSlider").value);
    }

    if (state.introElapsed < INTRO_DURATION) {
      if (!state.idxFrame) sampleFrame();
      if (!state.introParticles && state.idxFrame) buildIntroParticles();
      state.introElapsed += dt;
    } else if (state.sourceType !== "image") {
      sampleFrame();
    }
    renderFrame();

    // Update timeline & enforce selected time period
    if (state.sourceType === "video" && Number.isFinite(sourceVideo.duration) && sourceVideo.duration > 0) {
      const endLimit = state.trimEnd > 0 ? state.trimEnd : sourceVideo.duration;
      if (state.recordingClip && sourceVideo.currentTime >= endLimit - 0.05) {
        state.recordingClip = false;
        stopRecording();
        sourceVideo.pause();
      } else if (state.trimEnabled && sourceVideo.currentTime >= endLimit) {
        if (document.getElementById("loopToggle").checked) {
          sourceVideo.currentTime = state.trimStart;
        } else {
          sourceVideo.pause();
          sourceVideo.currentTime = endLimit;
        }
      } else if (state.trimEnabled && sourceVideo.currentTime < state.trimStart - 0.25 && !sourceVideo.paused) {
        sourceVideo.currentTime = state.trimStart;
      }

      seekBar.value = String((sourceVideo.currentTime / sourceVideo.duration) * 100);
      timeLabel.textContent = `${formatTime(sourceVideo.currentTime)} / ${formatTime(
        sourceVideo.duration
      )}`;
    }
  }

  requestAnimationFrame(tick);
}

// Media Loading Helpers
function stopWebcam() {
  if (state.webcamStream) {
    state.webcamStream.getTracks().forEach((t) => t.stop());
    state.webcamStream = null;
  }
}

function setSourceActiveBtn(id) {
  ["srcDemoBtn", "srcUploadBtn", "srcWebcamBtn"].forEach((bid) => {
    document.getElementById(bid).classList.toggle("active", bid === id);
  });
}

function isSocialVideoUrl(urlStr) {
  return /(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|twitter\.com|x\.com|facebook\.com|fb\.watch|vimeo\.com|reddit\.com|dailymotion\.com|streamable\.com)/i.test(
    urlStr
  );
}

function isImageUrl(urlStr) {
  const clean = urlStr.split("?")[0].split("#")[0];
  return /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(clean);
}

async function fetchViaLocalBackend(url) {
  stopWebcam();
  setSourceActiveBtn("");
  state.introParticles = null;
  state.idxFrame = null;
  state.currentFile = null;
  state.isConvertedBlob = false;
  state.isRemoteUrl = false;

  dropTitle.textContent = "Fetching video…";
  dropDesc.textContent = "Downloading a browser-ready clip locally with yt-dlp (cached in temp folder).";
  dropDetail.textContent = url;
  dropDetail.hidden = false;
  convertPanel.hidden = true;
  dropOverlay.hidden = false;
  statsPill.textContent = "Fetching…";
  urlLoadBtn.disabled = true;
  urlLoadBtn.textContent = "…";

  try {
    const res = await fetch(`/api/fetch?url=${encodeURIComponent(url)}`);
    const data = await res.json();
    if (!res.ok || !data.videoUrl) {
      throw new Error(data.error || `Server returned HTTP ${res.status}`);
    }

    state.sourceType = "video";
    state.mediaReady = false;
    state.currentFileName = data.title || data.filename;
    state.currentFileType = "video/mp4";
    state.currentMediaUrl = data.videoUrl;
    state.isRemoteUrl = true; // reuse exact URL matching in error handler
    state.trimStart = 0;
    state.trimEnd = 0;

    sourceVideo.pause();
    sourceVideo.srcObject = null;
    sourceVideo.removeAttribute("crossorigin");
    sourceVideo.loop = document.getElementById("loopToggle").checked;
    sourceVideo.playbackRate = parseFloat(document.getElementById("speedSlider").value);
    sourceVideo.src = data.videoUrl;
    dropOverlay.hidden = true;
    dropDetail.hidden = true;

    sourceVideo
      .play()
      .then(() => {
        playPauseBtn.textContent = "❚❚";
      })
      .catch(() => {
        playPauseBtn.textContent = "▶";
        showToast("Click Play (▶) to start video.");
      });
    showToast(data.title ? `Playing: ${data.title}` : "Playing fetched video!");
  } catch (err) {
    dropTitle.textContent = "Could not fetch video";
    dropDesc.textContent =
      "Check if the link is public and valid (private/age-restricted videos may require cookies).";
    dropDetail.textContent = err && err.message ? err.message : String(err);
    dropDetail.hidden = false;
    dropOverlay.hidden = false;
    statsPill.textContent = "Fetch failed";
  } finally {
    urlLoadBtn.disabled = false;
    urlLoadBtn.textContent = "Play";
  }
}

function loadRemoteUrl(rawUrl) {
  const url = String(rawUrl || "").trim();
  if (!url) {
    showToast("Paste a YouTube, Instagram, or video URL first.");
    return;
  }
  if (!/^https?:\/\//i.test(url)) {
    showToast("URL must start with https:// or http://");
    return;
  }
  if (isSocialVideoUrl(url)) {
    if (state.localBackend) {
      fetchViaLocalBackend(url);
      return;
    }
    dropTitle.textContent = "Local server needed for YouTube / Instagram";
    dropDesc.textContent =
      "YouTube and Instagram block static websites (Vercel) from reading video pixels directly. Run `python server.py` on your PC and open http://127.0.0.1:8765 to play YouTube & Instagram links right here!";
    dropDetail.textContent = url;
    dropDetail.hidden = false;
    convertPanel.hidden = true;
    dropOverlay.hidden = false;
    statsPill.textContent = "Needs server.py";
    return;
  }

  stopWebcam();
  setSourceActiveBtn("");
  state.introParticles = null;
  state.idxFrame = null;
  state.currentFile = null;
  state.currentFileName = url;
  state.currentFileType = "remote-url";
  state.isConvertedBlob = false;
  state.isRemoteUrl = true;
  state.currentMediaUrl = url;
  state.trimStart = 0;
  state.trimEnd = 0;
  dropOverlay.hidden = true;
  convertPanel.hidden = true;
  dropDetail.hidden = true;

  if (isImageUrl(url)) {
    state.sourceType = "image";
    state.mediaReady = false;
    sourceVideo.pause();
    sourceVideo.removeAttribute("src");
    sourceImage.crossOrigin = "anonymous";
    sourceImage.onload = () => {
      state.mediaW = sourceImage.naturalWidth || 800;
      state.mediaH = sourceImage.naturalHeight || 800;
      state.mediaReady = true;
      computeLayout();
      sampleFrame();
      buildIntroParticles();
      timeLabel.textContent = "IMAGE";
      seekBar.value = "0";
      playPauseBtn.textContent = "❚❚";
      updateTrimUI();
      showToast("Loaded online image!");
    };
    sourceImage.onerror = () => {
      dropTitle.textContent = "Could not load online image";
      dropDesc.textContent =
        "The image host may block cross-origin access (CORS) or the URL may be invalid. Download and drop the image here instead.";
      dropDetail.textContent = url;
      dropDetail.hidden = false;
      convertPanel.hidden = true;
      dropOverlay.hidden = false;
    };
    sourceImage.src = url;
  } else {
    state.sourceType = "video";
    state.mediaReady = false;
    sourceVideo.pause();
    sourceVideo.srcObject = null;
    sourceVideo.crossOrigin = "anonymous";
    sourceVideo.loop = document.getElementById("loopToggle").checked;
    sourceVideo.playbackRate = parseFloat(document.getElementById("speedSlider").value);
    sourceVideo.src = url;
    sourceVideo
      .play()
      .then(() => {
        playPauseBtn.textContent = "❚❚";
      })
      .catch((err) => {
        if (err && err.name === "AbortError") return;
        playPauseBtn.textContent = "▶";
        showToast("Click Play (▶) to start video.");
      });
    showToast("Loading online video…");
  }
}

function startDemo() {
  stopWebcam();
  sourceVideo.pause();
  sourceVideo.srcObject = null;
  sourceVideo.removeAttribute("src");
  setSourceActiveBtn("srcDemoBtn");
  state.sourceType = "demo";
  state.mediaW = demoCanvas.width;
  state.mediaH = demoCanvas.height;
  state.mediaReady = true;
  state.demoPaused = false;
  state.introParticles = null;
  state.idxFrame = null;
  dropOverlay.hidden = true;
  computeLayout();
  sampleFrame();
  buildIntroParticles();
  timeLabel.textContent = "DEMO";
  seekBar.value = "0";
  playPauseBtn.textContent = "❚❚";
  updateTrimUI();
}

function guessVideoMime(filename) {
  const lower = (filename || "").toLowerCase();
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".ogv") || lower.endsWith(".ogg")) return "video/ogg";
  if (lower.endsWith(".mov")) return "video/quicktime";
  return "video/mp4";
}

function loadFile(file) {
  if (!file) return;
  stopWebcam();
  const prevUrl = state.objectUrl;
  state.introParticles = null;
  state.idxFrame = null;
  state.currentFile = file;
  state.currentFileName = file.name || "file";
  state.currentFileType = file.type || "";
  state.isConvertedBlob = false;
  state.isRemoteUrl = false;
  state.currentMediaUrl = "";
  sourceVideo.removeAttribute("crossorigin");
  sourceImage.removeAttribute("crossorigin");
  setSourceActiveBtn("srcUploadBtn");
  dropOverlay.hidden = true;
  convertPanel.hidden = true;
  dropDetail.hidden = true;
  convertProgressWrap.hidden = true;
  convertStatus.textContent = "";

  if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)) {
    state.objectUrl = URL.createObjectURL(file);
    if (prevUrl) URL.revokeObjectURL(prevUrl);
    state.sourceType = "image";
    state.mediaReady = false;
    sourceVideo.pause();
    sourceVideo.removeAttribute("src");
    sourceImage.onload = () => {
      state.mediaW = sourceImage.naturalWidth || 800;
      state.mediaH = sourceImage.naturalHeight || 800;
      state.mediaReady = true;
      computeLayout();
      sampleFrame();
      buildIntroParticles();
      timeLabel.textContent = "IMAGE";
      seekBar.value = "0";
      playPauseBtn.textContent = "❚❚";
      updateTrimUI();
      showToast(`Loaded ${file.name}`);
    };
    sourceImage.onerror = () => {
      showToast(`Could not load ${file.name}.`);
    };
    sourceImage.src = state.objectUrl;
  } else if (
    file.type.startsWith("video/") ||
    /\.(mp4|webm|mov|m4v|ogv|mkv|avi)$/i.test(file.name)
  ) {
    const mime = file.type || guessVideoMime(file.name);
    state.currentFileType = mime;
    const blob = file.type ? file : new Blob([file], { type: mime });
    const newUrl = URL.createObjectURL(blob);
    state.objectUrl = newUrl;
    state.sourceType = "video";
    state.mediaReady = false;

    sourceVideo.pause();
    sourceVideo.srcObject = null;
    sourceVideo.loop = document.getElementById("loopToggle").checked;
    sourceVideo.playbackRate = parseFloat(document.getElementById("speedSlider").value);
    sourceVideo.src = newUrl;
    if (prevUrl) setTimeout(() => URL.revokeObjectURL(prevUrl), 500);

    sourceVideo
      .play()
      .then(() => {
        playPauseBtn.textContent = "❚❚";
      })
      .catch((err) => {
        if (err && err.name === "AbortError") return;
        playPauseBtn.textContent = "▶";
        showToast("Click Play (▶) to start video.");
      });
    showToast(`Loading ${file.name} locally…`);
  } else {
    showToast("Unsupported file type. Try MP4, WebM, MOV, or an image.");
  }
}

async function startWebcam() {
  try {
    stopWebcam();
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    state.webcamStream = stream;
    state.sourceType = "webcam";
    state.mediaReady = false;
    state.introParticles = null;
    state.idxFrame = null;
    setSourceActiveBtn("srcWebcamBtn");
    dropOverlay.hidden = true;

    sourceVideo.src = "";
    sourceVideo.srcObject = stream;
    await sourceVideo.play();
    timeLabel.textContent = "LIVE";
    updateTrimUI();
  } catch (err) {
    showToast("Webcam access denied.");
  }
}

// Export Helpers
function getAsciiText() {
  if (!state.idxFrame) return "";
  const { cols, rows, sortedChars, idxFrame } = state;
  const lines = [];
  for (let r = 0; r < rows; r++) {
    let line = "";
    for (let c = 0; c < cols; c++) {
      line += sortedChars[idxFrame[r * cols + c]];
    }
    lines.push(line);
  }
  return lines.join("\n");
}

// Video events
function onVideoReady() {
  if (state.sourceType !== "video" && state.sourceType !== "webcam") return;
  state.mediaW = sourceVideo.videoWidth || 640;
  state.mediaH = sourceVideo.videoHeight || 360;
  const wasReady = state.mediaReady;
  state.mediaReady = true;
  computeLayout();
  if (sampleFrame() && !state.introParticles) {
    buildIntroParticles();
  }
  playPauseBtn.textContent = sourceVideo.paused ? "▶" : "❚❚";
  if (state.sourceType === "video" && Number.isFinite(sourceVideo.duration) && sourceVideo.duration > 0) {
    if (!wasReady || state.trimEnd <= 0 || state.trimEnd > sourceVideo.duration) {
      state.trimStart = 0;
      state.trimEnd = sourceVideo.duration;
    }
    updateTrimUI();
  } else {
    updateTrimUI();
  }
}

sourceVideo.addEventListener("loadedmetadata", onVideoReady);
sourceVideo.addEventListener("loadeddata", onVideoReady);
sourceVideo.addEventListener("canplay", () => {
  if (state.sourceType === "video" && sourceVideo.paused && !state.mediaReady) {
    sourceVideo.play().catch(() => {});
  }
  onVideoReady();
});
sourceVideo.addEventListener("play", () => {
  playPauseBtn.textContent = "❚❚";
});
sourceVideo.addEventListener("pause", () => {
  playPauseBtn.textContent = "▶";
});

const MEDIA_ERROR_NAMES = {
  1: "ABORTED",
  2: "NETWORK",
  3: "DECODE",
  4: "SRC_NOT_SUPPORTED",
};

sourceVideo.addEventListener("error", () => {
  if (state.sourceType !== "video") return;
  const err = sourceVideo.error;
  const activeSrc = sourceVideo.getAttribute("src") || "";
  if (!err) return;
  if (!state.isRemoteUrl && activeSrc !== state.objectUrl) return;
  if (state.isRemoteUrl && activeSrc !== state.currentMediaUrl) return;

  const codeLabel = MEDIA_ERROR_NAMES[err.code] || `CODE_${err.code}`;
  const detail = err.message ? ` (${err.message})` : "";

  if (state.isRemoteUrl) {
    dropTitle.textContent = "Could not play online link";
    dropDesc.textContent =
      "Make sure it's a direct .mp4 / .webm link whose server allows CORS (YouTube/Instagram links won't work directly). Or download the clip and drop it here.";
    dropDetail.textContent = `${state.currentMediaUrl} — ${codeLabel}${detail}`;
    dropDetail.hidden = false;
    convertPanel.hidden = true;
    dropOverlay.hidden = false;
    statsPill.textContent = `URL error (${codeLabel})`;
    return;
  }

  dropTitle.textContent = "Browser can't decode this format directly";
  dropDesc.textContent =
    "No problem! Convert a clip right here in your browser (100% local, nothing uploaded). Shorter clips (10–30s) convert super fast.";
  dropDetail.textContent = `${state.currentFileName} [${state.currentFileType || "unknown"}] — ${codeLabel}${detail}`;
  dropDetail.hidden = false;

  if (state.currentFile && !state.isConvertedBlob) {
    convertPanel.hidden = false;
    convertNowBtn.disabled = false;
    convertNowBtn.textContent = "⚡ Convert Clip & Play";
    convertProgressWrap.hidden = true;
    convertStatus.textContent = "";
  } else {
    convertPanel.hidden = true;
  }

  dropOverlay.hidden = false;
  statsPill.textContent = `Needs convert (${codeLabel})`;
});

// In-browser FFmpeg.wasm converter (handles MKV, HEVC/H.265, mp4v, broken anime MP4s)
let ffmpegWorker = null;
let ffmpegConverting = false;

function getFFmpegWorker() {
  if (!ffmpegWorker) {
    ffmpegWorker = new Worker("ffmpeg-worker.js");
  }
  return ffmpegWorker;
}

convertNowBtn.addEventListener("click", () => {
  if (ffmpegConverting || !state.currentFile) return;

  const startSec = parseTime(convertStartInput.value);
  const endSec = parseTime(convertEndInput.value);
  const validStart = Number.isFinite(startSec) && startSec >= 0 ? startSec : 0;
  const validEnd = Number.isFinite(endSec) && endSec > validStart ? endSec : validStart + 15;
  const durationSec = validEnd - validStart;

  convertStartInput.value = formatTime(validStart);
  convertEndInput.value = formatTime(validEnd);

  ffmpegConverting = true;
  convertNowBtn.disabled = true;
  convertNowBtn.textContent = "Converting…";
  convertProgressWrap.hidden = false;
  convertProgressBar.style.width = "4%";
  convertStatus.textContent = "Starting local converter…";

  const worker = getFFmpegWorker();
  const jobId = Date.now();

  worker.onmessage = (e) => {
    const msg = e.data || {};
    if (msg.type === "status") {
      convertStatus.textContent = msg.text;
    } else if (msg.type === "download-progress") {
      const pct = Math.round(msg.ratio * 100);
      convertProgressBar.style.width = `${Math.max(4, pct)}%`;
      const mb = (msg.received / (1024 * 1024)).toFixed(1);
      const totMb = (msg.total / (1024 * 1024)).toFixed(1);
      convertStatus.textContent = `Downloading converter (1st time only)… ${pct}% (${mb}/${totMb} MB)`;
    } else if (msg.type === "progress" && msg.id === jobId) {
      const pct = Math.round(msg.ratio * 100);
      convertProgressBar.style.width = `${Math.max(5, pct)}%`;
      convertStatus.textContent = `Converting ${formatTime(validStart)} → ${formatTime(validEnd)}… ${pct}%`;
    } else if (msg.type === "done" && msg.id === jobId) {
      ffmpegConverting = false;
      convertProgressBar.style.width = "100%";
      convertStatus.textContent = "Done! Starting ASCII playback…";

      const prevUrl = state.objectUrl;
      const convertedBlob = new Blob([msg.buffer], { type: "video/mp4" });
      const newUrl = URL.createObjectURL(convertedBlob);
      state.objectUrl = newUrl;
      state.isConvertedBlob = true;
      state.sourceType = "video";
      state.mediaReady = false;
      state.introParticles = null;
      state.idxFrame = null;
      state.trimStart = 0;
      state.trimEnd = 0;

      sourceVideo.pause();
      sourceVideo.srcObject = null;
      sourceVideo.loop = document.getElementById("loopToggle").checked;
      sourceVideo.playbackRate = parseFloat(document.getElementById("speedSlider").value);
      sourceVideo.src = newUrl;
      if (prevUrl) setTimeout(() => URL.revokeObjectURL(prevUrl), 500);

      dropOverlay.hidden = true;
      convertPanel.hidden = true;
      dropDetail.hidden = true;

      sourceVideo.play().catch(() => {
        playPauseBtn.textContent = "▶";
      });
      showToast(`Converted ${formatTime(validStart)} → ${formatTime(validEnd)}!`);
    } else if (msg.type === "error" && msg.id === jobId) {
      ffmpegConverting = false;
      convertNowBtn.disabled = false;
      convertNowBtn.textContent = "⚡ Retry Convert Clip";
      convertProgressBar.style.width = "0%";
      convertStatus.textContent = `Convert failed: ${msg.message}`;
    }
  };

  worker.onerror = (err) => {
    ffmpegConverting = false;
    convertNowBtn.disabled = false;
    convertNowBtn.textContent = "⚡ Retry Convert Clip";
    convertStatus.textContent = `Worker error: ${err.message || "Could not start FFmpeg worker"}`;
  };

  worker.postMessage({
    id: jobId,
    type: "convert",
    file: state.currentFile,
    startSec: validStart,
    durationSec,
  });
});

// Wire Controls
document.getElementById("srcDemoBtn").addEventListener("click", startDemo);
document.getElementById("overlayDemoBtn").addEventListener("click", startDemo);
urlLoadBtn.addEventListener("click", () => loadRemoteUrl(urlInput.value));
urlInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    loadRemoteUrl(urlInput.value);
  }
});
document.getElementById("srcUploadBtn").addEventListener("click", () =>
  document.getElementById("fileInput").click()
);
document.getElementById("overlayUploadBtn").addEventListener("click", () =>
  document.getElementById("fileInput").click()
);
document.getElementById("srcWebcamBtn").addEventListener("click", startWebcam);
document.getElementById("overlayWebcamBtn").addEventListener("click", startWebcam);
document.getElementById("fileInput").addEventListener("change", (e) => {
  loadFile(e.target.files[0]);
  e.target.value = "";
});

// Drag & Drop
["dragenter", "dragover"].forEach((ev) =>
  canvasWrap.addEventListener(ev, (e) => {
    e.preventDefault();
    canvasWrap.classList.add("dragover");
  })
);
["dragleave", "drop"].forEach((ev) =>
  canvasWrap.addEventListener(ev, (e) => {
    e.preventDefault();
    canvasWrap.classList.remove("dragover");
  })
);
canvasWrap.addEventListener("drop", (e) => {
  const file = e.dataTransfer?.files?.[0];
  if (file) loadFile(file);
});

// Zoom & Pan interactions
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.22 : 1 / 1.22;
    applyZoom(state.zoom * factor, mx, my);
  },
  { passive: false }
);

canvas.addEventListener("mousedown", (e) => {
  if (e.button === 0 && state.zoom > 1.02) {
    state.dragging = true;
    state.dragLastX = e.clientX;
    state.dragLastY = e.clientY;
    canvas.classList.add("dragging");
  }
});

window.addEventListener("mouseup", () => {
  state.dragging = false;
  canvas.classList.remove("dragging");
});

window.addEventListener("mousemove", (e) => {
  if (state.dragging) {
    const dx = e.clientX - state.dragLastX;
    const dy = e.clientY - state.dragLastY;
    state.dragLastX = e.clientX;
    state.dragLastY = e.clientY;
    state.camX -= dx / (state.cellW * state.zoom);
    state.camY -= dy / (state.cellH * state.zoom);
    clampCamera();
  }
});

canvas.addEventListener("mousemove", (e) => {
  const rect = canvas.getBoundingClientRect();
  state.hoverX = e.clientX - rect.left;
  state.hoverY = e.clientY - rect.top;
});
canvas.addEventListener("mouseleave", () => {
  state.hoverX = -1;
  state.hoverY = -1;
  inspector.hidden = true;
});

zoomSlider.addEventListener("input", () => applyZoom(parseFloat(zoomSlider.value)));
document.getElementById("zoomInBtn").addEventListener("click", () => applyZoom(state.zoom * 1.3));
document.getElementById("zoomOutBtn").addEventListener("click", () => applyZoom(state.zoom / 1.3));
zoomResetBtn.addEventListener("click", () => applyZoom(1.0));
gridToggleBtn.addEventListener("click", () => {
  state.showGrid = !state.showGrid;
  gridToggleBtn.classList.toggle("active", state.showGrid);
});

// Playback
function togglePlayPause() {
  if (state.sourceType === "demo") {
    state.demoPaused = !state.demoPaused;
    playPauseBtn.textContent = state.demoPaused ? "▶" : "❚❚";
    return;
  }
  if (state.sourceType !== "video") return;
  if (sourceVideo.paused) {
    sourceVideo.play().catch(() => {});
    playPauseBtn.textContent = "❚❚";
  } else {
    sourceVideo.pause();
    playPauseBtn.textContent = "▶";
  }
}
playPauseBtn.addEventListener("click", togglePlayPause);

seekBar.addEventListener("input", () => {
  if (state.sourceType === "video" && Number.isFinite(sourceVideo.duration)) {
    sourceVideo.currentTime = (parseFloat(seekBar.value) / 100) * sourceVideo.duration;
  }
});

document.getElementById("replayBtn").addEventListener("click", () => {
  if (state.sourceType === "video") {
    sourceVideo.currentTime = state.trimEnabled ? state.trimStart : 0;
    sourceVideo.play().catch(() => {});
  }
  sampleFrame();
  buildIntroParticles();
});

// Time period (trim) controls
trimStartSlider.addEventListener("input", () => {
  const v = parseFloat(trimStartSlider.value);
  state.trimStart = Math.min(v, Math.max(0, state.trimEnd - 0.1));
  if (state.sourceType === "video" && state.trimEnabled) {
    sourceVideo.currentTime = state.trimStart;
  }
  updateTrimUI();
});

trimEndSlider.addEventListener("input", () => {
  const v = parseFloat(trimEndSlider.value);
  state.trimEnd = Math.max(v, state.trimStart + 0.1);
  updateTrimUI();
});

trimStartInput.addEventListener("change", () => {
  const parsed = parseTime(trimStartInput.value);
  if (Number.isFinite(parsed)) {
    state.trimStart = parsed;
    if (state.sourceType === "video" && state.trimEnabled) {
      sourceVideo.currentTime = state.trimStart;
    }
  }
  updateTrimUI();
});

trimEndInput.addEventListener("change", () => {
  const parsed = parseTime(trimEndInput.value);
  if (Number.isFinite(parsed)) {
    state.trimEnd = parsed;
  }
  updateTrimUI();
});

document.getElementById("setStartNowBtn").addEventListener("click", () => {
  if (state.sourceType !== "video") return;
  state.trimStart = Math.min(sourceVideo.currentTime, Math.max(0, state.trimEnd - 0.1));
  updateTrimUI();
  showToast(`Start set to ${formatTime(state.trimStart)}`);
});

document.getElementById("setEndNowBtn").addEventListener("click", () => {
  if (state.sourceType !== "video") return;
  state.trimEnd = Math.max(sourceVideo.currentTime, state.trimStart + 0.1);
  updateTrimUI();
  showToast(`End set to ${formatTime(state.trimEnd)}`);
});

trimLoopToggle.addEventListener("change", (e) => {
  state.trimEnabled = e.target.checked;
  updateTrimUI();
});

document.getElementById("trimResetBtn").addEventListener("click", () => {
  resetTrimToFull();
  showToast("Reset to full video length.");
});

document.getElementById("speedSlider").addEventListener("input", (e) => {
  const v = parseFloat(e.target.value);
  sourceVideo.playbackRate = v;
  document.getElementById("speedVal").textContent = `${v.toFixed(2).replace(/\.00$/, ".0")}×`;
});

document.getElementById("loopToggle").addEventListener("change", (e) => {
  sourceVideo.loop = e.target.checked;
});

// Resolution presets & sliders
const colsSlider = document.getElementById("colsSlider");
const colsVal = document.getElementById("colsVal");
const aspectSlider = document.getElementById("aspectSlider");
const aspectVal = document.getElementById("aspectVal");

document.querySelectorAll(".preset-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const p = PRESETS[btn.dataset.preset];
    if (!p) return;
    document.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.cols = p.cols;
    state.cellAspect = p.aspect;
    colsSlider.value = String(p.cols);
    aspectSlider.value = String(p.aspect);
    colsVal.textContent = String(p.cols);
    aspectVal.textContent = p.aspect.toFixed(2);
    computeLayout();
    sampleFrame();
  });
});

colsSlider.addEventListener("input", () => {
  state.cols = parseInt(colsSlider.value, 10);
  colsVal.textContent = String(state.cols);
  document.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("active"));
  computeLayout();
  sampleFrame();
});

aspectSlider.addEventListener("input", () => {
  state.cellAspect = parseFloat(aspectSlider.value);
  aspectVal.textContent = state.cellAspect.toFixed(2);
  computeLayout();
  sampleFrame();
});

// Character ramp controls
const rampSelect = document.getElementById("rampSelect");
const customRampInput = document.getElementById("customRampInput");
rampSelect.addEventListener("change", () => {
  state.rampKey = rampSelect.value;
  customRampInput.hidden = state.rampKey !== "custom";
  rebuildRamp();
  sampleFrame();
});
customRampInput.addEventListener("input", () => {
  rebuildRamp();
  sampleFrame();
});

// Appearance controls
document.querySelectorAll(".swatch").forEach((sw) => {
  sw.addEventListener("click", () => {
    document.querySelectorAll(".swatch").forEach((s) => s.classList.remove("active"));
    sw.classList.add("active");
    state.colorMode = sw.dataset.color;
    document.body.dataset.theme = state.colorMode;
    state.glyphBitmapKey = "";
  });
});

document.getElementById("contrastSlider").addEventListener("input", (e) => {
  state.contrast = parseFloat(e.target.value);
  document.getElementById("contrastVal").textContent = `${state.contrast.toFixed(2)}×`;
  sampleFrame();
});

document.getElementById("brightnessSlider").addEventListener("input", (e) => {
  state.brightness = parseInt(e.target.value, 10);
  document.getElementById("brightnessVal").textContent = String(state.brightness);
  sampleFrame();
});

document.getElementById("shadingToggle").addEventListener("change", (e) => {
  state.shading = e.target.checked;
});
document.getElementById("invertToggle").addEventListener("change", (e) => {
  state.invert = e.target.checked;
  sampleFrame();
});
document.getElementById("scanlinesToggle").addEventListener("change", (e) => {
  scanlinesOverlay.classList.toggle("active", e.target.checked);
});
document.getElementById("glowToggle").addEventListener("change", (e) => {
  canvas.classList.toggle("glow", e.target.checked);
});

// Panel / Theater mode
panelToggleBtn.addEventListener("click", () => {
  sidebar.classList.toggle("collapsed");
  panelToggleBtn.classList.toggle("active", !sidebar.classList.contains("collapsed"));
  setTimeout(computeLayout, 20);
});

document.getElementById("theaterBtn").addEventListener("click", () => {
  document.body.classList.toggle("theater");
  setTimeout(computeLayout, 20);
});

// Exports
document.getElementById("copyTextBtn").addEventListener("click", async () => {
  const txt = getAsciiText();
  if (!txt) return;
  try {
    await navigator.clipboard.writeText(txt);
    showToast("Copied ASCII frame to clipboard.");
  } catch {
    showToast("Clipboard blocked — use Save .txt.");
  }
});

document.getElementById("downloadTxtBtn").addEventListener("click", () => {
  const txt = getAsciiText();
  if (!txt) return;
  const blob = new Blob([txt], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "ascii-frame.txt";
  a.click();
  URL.revokeObjectURL(url);
  showToast("Saved ascii-frame.txt.");
});

document.getElementById("downloadPngBtn").addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = "ascii-frame.png";
  a.click();
  showToast("Saved ascii-frame.png.");
});

// Record live ASCII canvas as a downloadable .webm video (for live wallpapers)
let mediaRecorder = null;
let recordedChunks = [];
const recordVideoBtn = document.getElementById("recordVideoBtn");

function stopRecording() {
  state.recordingClip = false;
  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    mediaRecorder.stop();
  }
  recordVideoBtn.classList.remove("active");
  recordVideoBtn.textContent = "● Record Wallpaper Video (.webm)";
  recordClipBtn.textContent = "● Record Clip";
}

function startRecording(autoStopAtTrimEnd = false) {
  if (mediaRecorder && mediaRecorder.state === "recording") {
    stopRecording();
    return;
  }
  if (!canvas.captureStream || typeof MediaRecorder === "undefined") {
    showToast("Video recording is not supported in this browser.");
    return;
  }
  try {
    if (autoStopAtTrimEnd && state.sourceType === "video") {
      sourceVideo.currentTime = state.trimStart;
      sourceVideo.play().catch(() => {});
      state.recordingClip = true;
    }
    const stream = canvas.captureStream(30);
    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm";
    recordedChunks = [];
    mediaRecorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) recordedChunks.push(e.data);
    };
    mediaRecorder.onstop = () => {
      const blob = new Blob(recordedChunks, { type: "video/webm" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "ascii-wallpaper.webm";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast("Saved ascii-wallpaper.webm!");
    };
    mediaRecorder.start();
    recordVideoBtn.classList.add("active");
    recordVideoBtn.textContent = "■ Stop & Save Wallpaper (.webm)";
    if (autoStopAtTrimEnd) {
      recordClipBtn.textContent = "■ Stop Clip";
      showToast(`Recording ${formatTime(state.trimStart)} → ${formatTime(state.trimEnd)}…`);
    } else {
      showToast("Recording… click Stop to save.");
    }
  } catch {
    state.recordingClip = false;
    showToast("Could not start recording.");
  }
}

recordVideoBtn.addEventListener("click", () => startRecording(false));
recordClipBtn.addEventListener("click", () => startRecording(true));

// Keyboard shortcuts
window.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT" && ["text", "url", "search"].includes(e.target.type)) return;
  if (e.target.tagName === "SELECT") return;

  if (e.code === "Space") {
    e.preventDefault();
    togglePlayPause();
  } else if (e.key === "+" || e.key === "=") {
    applyZoom(state.zoom * 1.25, state.hoverX >= 0 ? state.hoverX : state.baseW / 2, state.hoverY >= 0 ? state.hoverY : state.baseH / 2);
  } else if (e.key === "-") {
    applyZoom(state.zoom / 1.25, state.hoverX >= 0 ? state.hoverX : state.baseW / 2, state.hoverY >= 0 ? state.hoverY : state.baseH / 2);
  } else if (e.key === "0") {
    applyZoom(1.0);
  } else if (e.key.toLowerCase() === "g") {
    state.showGrid = !state.showGrid;
    gridToggleBtn.classList.toggle("active", state.showGrid);
  } else if (e.key.toLowerCase() === "r") {
    if (state.sourceType === "video") sourceVideo.currentTime = 0;
    sampleFrame();
    buildIntroParticles();
  } else if (e.key.toLowerCase() === "f") {
    document.body.classList.toggle("theater");
    setTimeout(computeLayout, 20);
  } else if (e.key === "Escape" && document.body.classList.contains("theater")) {
    document.body.classList.remove("theater");
    setTimeout(computeLayout, 20);
  }
});

window.addEventListener("resize", computeLayout);

async function detectLocalBackend() {
  if (!/^https?:$/i.test(window.location.protocol)) return;
  try {
    const res = await fetch("/api/status", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.ok && data.ytdlp) {
      state.localBackend = true;
      urlInput.placeholder = "Paste YouTube, Instagram, or .mp4 link…";
      const hint = document.getElementById("sourceHint");
      if (hint) {
        hint.textContent = "Local server active: YouTube, Instagram, X & direct links ready!";
      }
    }
  } catch {
    /* Static hosting (e.g. Vercel) — no local backend */
  }
}

// Boot
rebuildRamp();
computeLayout();
detectLocalBackend().finally(() => {
  const initialUrlParam = new URLSearchParams(window.location.search).get("url");
  if (initialUrlParam) {
    urlInput.value = initialUrlParam;
    loadRemoteUrl(initialUrlParam);
  } else {
    startDemo();
  }
});
requestAnimationFrame(tick);
