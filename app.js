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
const muteBtn = document.getElementById("muteBtn");
const volumeSlider = document.getElementById("volumeSlider");
const volumeVal = document.getElementById("volumeVal");
const seekBar = document.getElementById("seekBar");
const timeLabel = document.getElementById("timeLabel");
const zoomSlider = document.getElementById("zoomSlider");
const zoomResetBtn = document.getElementById("zoomResetBtn");
const gridToggleBtn = document.getElementById("gridToggleBtn");
const sidebar = document.getElementById("sidebar");
const panelToggleBtn = document.getElementById("panelToggleBtn");
const nextEyeBtn = document.getElementById("nextEyeBtn");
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
  colorMode: "rgb",
  eyeStyleIdx: 0,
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
  gazeX: 0,
  gazeY: 0,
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
  if (wrapRect.width < 20 || wrapRect.height < 20) return;
  const pad = window.innerWidth <= 540 ? 6 : 12;
  const maxW = Math.max(40, wrapRect.width - pad);
  const maxH = Math.max(40, wrapRect.height - pad);
  const mediaRatio = state.mediaW / state.mediaH;

  let drawH = maxH;
  let drawW = drawH * mediaRatio;
  if (drawW > maxW) {
    drawW = maxW;
    drawH = drawW / mediaRatio;
  }

  const prevBaseW = state.baseW || drawW;
  const prevBaseH = state.baseH || drawH;
  state.baseW = Math.max(40, Math.floor(drawW));
  state.baseH = Math.max(40, Math.floor(drawH));

  const oldRows = state.rows;
  state.rows = Math.max(
    16,
    Math.round((state.cols * (state.mediaH / state.mediaW)) / state.cellAspect)
  );
  state.cellW = state.baseW / state.cols;
  state.cellH = state.baseH / state.rows;

  // Rescale active intro particles smoothly if display/window resizes mid-intro
  if (state.introParticles && prevBaseW > 0 && prevBaseH > 0 && (prevBaseW !== state.baseW || prevBaseH !== state.baseH)) {
    const sx = state.baseW / prevBaseW;
    const sy = state.baseH / prevBaseH;
    for (let i = 0; i < state.introParticles.length; i++) {
      const p = state.introParticles[i];
      p.sx *= sx;
      p.sy *= sy;
      p.tx *= sx;
      p.ty *= sy;
    }
  }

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

// Iconic procedural eye styles — picks a different one on every refresh!
const EYE_STYLES = [
  {
    id: "sharingan",
    name: "Sharingan (3-Tomoe)",
    bg: "#090202",
    wave: "rgba(180, 30, 30, 0.22)",
    halo: "rgba(255, 45, 45, 0.34)",
    rim: "#ff5555",
    sclera: ["#fff4f4", "#d8baba", "#4a1f1f"],
    drawIris(ctx, ix, iy, t) {
      const r = 38;
      const g = ctx.createRadialGradient(ix, iy, 6, ix, iy, r);
      g.addColorStop(0, "#ff2a2a");
      g.addColorStop(0.68, "#c80000");
      g.addColorStop(0.92, "#3a0000");
      g.addColorStop(1, "#000000");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ix, iy, r, 0, Math.PI * 2);
      ctx.fill();

      // Inner rotating ring
      ctx.strokeStyle = "#120000";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(ix, iy, 23, 0, Math.PI * 2);
      ctx.stroke();

      // 3 crisp spinning tomoe commas
      for (let i = 0; i < 3; i++) {
        const a = t * 1.15 + (i * Math.PI * 2) / 3;
        const tx = ix + Math.cos(a) * 23;
        const ty = iy + Math.sin(a) * 23;
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = "#080000";
        ctx.beginPath();
        ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0, -5.5);
        ctx.quadraticCurveTo(11, -3, 10, 6.5);
        ctx.quadraticCurveTo(4, 1, 0, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Center pupil
      ctx.fillStyle = "#050000";
      ctx.beginPath();
      ctx.arc(ix, iy, 9.5, 0, Math.PI * 2);
      ctx.fill();

      // Specular glint
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.beginPath();
      ctx.arc(ix - 11, iy - 12, 4.5, 0, Math.PI * 2);
      ctx.fill();
    },
  },
  {
    id: "mangekyou",
    name: "Mangekyou",
    bg: "#090101",
    wave: "rgba(200, 20, 40, 0.2)",
    halo: "rgba(255, 30, 50, 0.36)",
    rim: "#ff4040",
    sclera: ["#fff2f2", "#ccb0b0", "#421616"],
    drawIris(ctx, ix, iy, t) {
      const r = 39;
      ctx.fillStyle = "#d40000";
      ctx.beginPath();
      ctx.arc(ix, iy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#090000";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(ix, iy, r - 1, 0, Math.PI * 2);
      ctx.stroke();

      // Spinning 3-blade pinwheel
      ctx.save();
      ctx.translate(ix, iy);
      ctx.rotate(t * 0.9);
      ctx.fillStyle = "#050000";
      for (let i = 0; i < 3; i++) {
        ctx.rotate((Math.PI * 2) / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(22, -26, 37, -2);
        ctx.quadraticCurveTo(18, 8, 0, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Glowing red inner dot
      ctx.fillStyle = "#ff2a2a";
      ctx.beginPath();
      ctx.arc(ix, iy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ix - 12, iy - 13, 3.8, 0, Math.PI * 2);
      ctx.fill();
    },
  },
  {
    id: "rinnegan",
    name: "Rinnegan",
    bg: "#07040c",
    wave: "rgba(165, 130, 225, 0.22)",
    halo: "rgba(190, 150, 255, 0.34)",
    rim: "#c9a8ff",
    sclera: ["#d9c9f5", "#b096dc", "#5a4282"],
    drawIris(ctx, ix, iy, t) {
      const pulse = Math.sin(t * 2.2) * 1.6;
      const g = ctx.createRadialGradient(ix, iy, 4, ix, iy, 42);
      g.addColorStop(0, "#ede4ff");
      g.addColorStop(0.55, "#b79ce6");
      g.addColorStop(1, "#6b4f9c");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ix, iy, 42, 0, Math.PI * 2);
      ctx.fill();

      // Concentric hypnotic ripple rings
      ctx.strokeStyle = "#160a24";
      ctx.lineWidth = 3.2;
      for (const rad of [14, 24, 34, 44]) {
        ctx.beginPath();
        ctx.arc(ix, iy, rad + pulse * (rad / 34), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = "#0e0618";
      ctx.beginPath();
      ctx.arc(ix, iy, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.beginPath();
      ctx.arc(ix - 9, iy - 10, 3.5, 0, Math.PI * 2);
      ctx.fill();
    },
  },
  {
    id: "sixeyes",
    name: "Six Eyes (Infinity)",
    bg: "#03070e",
    wave: "rgba(80, 195, 255, 0.22)",
    halo: "rgba(95, 215, 255, 0.4)",
    rim: "#a8ecff",
    sclera: ["#f2fbff", "#c4e0f5", "#2d4f73"],
    drawIris(ctx, ix, iy, t) {
      const r = 39;
      const g = ctx.createRadialGradient(ix, iy, 4, ix, iy, r);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.28, "#8be8ff");
      g.addColorStop(0.62, "#1fa3ff");
      g.addColorStop(0.92, "#07346e");
      g.addColorStop(1, "#031630");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ix, iy, r, 0, Math.PI * 2);
      ctx.fill();

      // Crystalline starburst streaks
      ctx.strokeStyle = "rgba(220, 250, 255, 0.85)";
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2 + t * 0.28;
        const inner = i % 2 === 0 ? 11 : 17;
        ctx.beginPath();
        ctx.moveTo(ix + Math.cos(a) * inner, iy + Math.sin(a) * inner);
        ctx.lineTo(ix + Math.cos(a) * 35, iy + Math.sin(a) * 35);
        ctx.stroke();
      }

      // Luminous icy ring & dark center
      ctx.strokeStyle = "#e6fbff";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(ix, iy, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#04224a";
      ctx.beginPath();
      ctx.arc(ix, iy, 8.5, 0, Math.PI * 2);
      ctx.fill();

      // Bright star catchlight
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ix - 12, iy - 12, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ix + 11, iy + 10, 3.2, 0, Math.PI * 2);
      ctx.fill();
    },
  },
  {
    id: "dragon",
    name: "Dragon / Kurama Slit",
    bg: "#0a0401",
    wave: "rgba(255, 140, 30, 0.22)",
    halo: "rgba(255, 165, 35, 0.36)",
    rim: "#ffae36",
    sclera: ["#ffaa22", "#e85c00", "#591300"],
    drawIris(ctx, ix, iy, t) {
      const r = 40;
      const g = ctx.createRadialGradient(ix, iy, 4, ix, iy, r);
      g.addColorStop(0, "#fff07c");
      g.addColorStop(0.55, "#ff7b00");
      g.addColorStop(0.92, "#9c1900");
      g.addColorStop(1, "#220300");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ix, iy, r, 0, Math.PI * 2);
      ctx.fill();

      // Breathing fiery slit pupil
      const slitW = 7 + Math.sin(t * 2.0) * 2.2;
      ctx.fillStyle = "#050100";
      ctx.beginPath();
      ctx.moveTo(ix, iy - 34);
      ctx.quadraticCurveTo(ix + slitW * 1.9, iy, ix, iy + 34);
      ctx.quadraticCurveTo(ix - slitW * 1.9, iy, ix, iy - 34);
      ctx.closePath();
      ctx.fill();

      // Hot ember highlight
      ctx.fillStyle = "rgba(255, 250, 210, 0.9)";
      ctx.beginPath();
      ctx.arc(ix - 13, iy - 12, 4.5, 0, Math.PI * 2);
      ctx.fill();
    },
  },
  {
    id: "byakugan",
    name: "Byakugan",
    bg: "#06050a",
    wave: "rgba(215, 210, 240, 0.18)",
    halo: "rgba(235, 232, 255, 0.34)",
    rim: "#ece8ff",
    sclera: ["#ffffff", "#e2dff2", "#6d668a"],
    drawOuter(ctx, cx, eyeY, rx, t) {
      // Subtle pulsing chakra veins around sockets
      ctx.strokeStyle = `rgba(215, 205, 245, ${0.45 + Math.sin(t * 2.4) * 0.18})`;
      ctx.lineWidth = 2.2;
      for (const dir of [-1, 1]) {
        const bx = cx + dir * (rx + 2);
        ctx.beginPath();
        ctx.moveTo(bx, eyeY);
        ctx.lineTo(bx + dir * 24, eyeY - 12);
        ctx.lineTo(bx + dir * 42, eyeY - 24);
        ctx.moveTo(bx + dir * 24, eyeY - 12);
        ctx.lineTo(bx + dir * 44, eyeY + 4);
        ctx.moveTo(bx, eyeY + 6);
        ctx.lineTo(bx + dir * 22, eyeY + 22);
        ctx.stroke();
      }
    },
    drawIris(ctx, ix, iy, t) {
      const g = ctx.createRadialGradient(ix, iy, 6, ix, iy, 38);
      g.addColorStop(0, "#fdfcff");
      g.addColorStop(0.55, "#d8d1ed");
      g.addColorStop(0.85, "#8f84b0");
      g.addColorStop(1, "#453d5c");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ix, iy, 38, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#4d4368";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(ix, iy, 37, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(120, 108, 155, 0.7)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(ix, iy, 19 + Math.sin(t * 2.0) * 1.4, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "rgba(255,255,255,0.95)";
      ctx.beginPath();
      ctx.arc(ix - 10, iy - 11, 5.5, 0, Math.PI * 2);
      ctx.fill();
    },
  },
  {
    id: "cyber",
    name: "Cyberpunk HUD",
    bg: "#020608",
    wave: "rgba(0, 235, 255, 0.2)",
    halo: "rgba(0, 230, 255, 0.34)",
    rim: "#38f2ff",
    sclera: ["#0e2530", "#081720", "#02070a"],
    drawIris(ctx, ix, iy, t) {
      // Segmented rotating reticle arcs
      ctx.save();
      ctx.translate(ix, iy);
      ctx.rotate(t * 1.3);
      ctx.strokeStyle = "#38f2ff";
      ctx.lineWidth = 4;
      for (let i = 0; i < 4; i++) {
        const a0 = i * (Math.PI / 2) + 0.16;
        ctx.beginPath();
        ctx.arc(0, 0, 34, a0, a0 + Math.PI / 2 - 0.32);
        ctx.stroke();
      }
      ctx.rotate(-t * 2.4);
      ctx.strokeStyle = "#ffae36";
      ctx.lineWidth = 2.6;
      for (let i = 0; i < 3; i++) {
        const a0 = i * ((Math.PI * 2) / 3) + 0.25;
        ctx.beginPath();
        ctx.arc(0, 0, 21, a0, a0 + (Math.PI * 2) / 3 - 0.5);
        ctx.stroke();
      }
      ctx.restore();

      // Crosshair lines
      ctx.strokeStyle = "rgba(56, 242, 255, 0.8)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ix - 42, iy);
      ctx.lineTo(ix - 12, iy);
      ctx.moveTo(ix + 12, iy);
      ctx.lineTo(ix + 42, iy);
      ctx.moveTo(ix, iy - 42);
      ctx.lineTo(ix, iy - 12);
      ctx.moveTo(ix, iy + 12);
      ctx.lineTo(ix, iy + 42);
      ctx.stroke();

      // Core LED
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ix, iy, 6.5, 0, Math.PI * 2);
      ctx.fill();
    },
  },
  {
    id: "galaxy",
    name: "Cosmic Galaxy",
    bg: "#03020a",
    wave: "rgba(130, 95, 255, 0.2)",
    halo: "rgba(145, 90, 255, 0.35)",
    rim: "#c4b5fd",
    sclera: ["#1e1538", "#0d091f", "#03020a"],
    drawIris(ctx, ix, iy, t) {
      const r = 40;
      const g = ctx.createRadialGradient(ix, iy, 2, ix, iy, r);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.2, "#a78bfa");
      g.addColorStop(0.6, "#3b1f7a");
      g.addColorStop(1, "#050212");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ix, iy, r, 0, Math.PI * 2);
      ctx.fill();

      // Swirling spiral arms
      ctx.save();
      ctx.translate(ix, iy);
      ctx.rotate(t * 0.7);
      for (let arm = 0; arm < 3; arm++) {
        ctx.rotate((Math.PI * 2) / 3);
        ctx.strokeStyle = arm % 2 === 0 ? "rgba(196, 181, 253, 0.85)" : "rgba(56, 189, 248, 0.8)";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (let k = 0; k < 24; k++) {
          const ang = k * 0.22;
          const rad = 4 + k * 1.4;
          const px = Math.cos(ang) * rad;
          const py = Math.sin(ang) * rad;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.restore();

      // Twinkling stars
      ctx.fillStyle = "#ffffff";
      for (let s = 0; s < 14; s++) {
        const ang = s * 2.399 + t * 0.15;
        const rad = 10 + ((s * 17) % 28);
        const sz = 1.4 + (Math.sin(t * 4 + s) * 0.8 + 0.8);
        ctx.beginPath();
        ctx.arc(ix + Math.cos(ang) * rad, iy + Math.sin(ang) * rad, sz, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  },
];

function pickInitialEyeStyle() {
  let prev = -1;
  try {
    prev = parseInt(localStorage.getItem("ascii_eye_style") || "-1", 10);
  } catch {
    prev = -1;
  }
  const choices = EYE_STYLES.map((_, i) => i).filter((i) => i !== prev);
  const picked = choices[Math.floor(Math.random() * choices.length)] ?? 0;
  try {
    localStorage.setItem("ascii_eye_style", String(picked));
  } catch {
    /* ignore */
  }
  return picked;
}

function cycleEyeStyle() {
  state.eyeStyleIdx = (state.eyeStyleIdx + 1) % EYE_STYLES.length;
  try {
    localStorage.setItem("ascii_eye_style", String(state.eyeStyleIdx));
  } catch {
    /* ignore */
  }
  const style = EYE_STYLES[state.eyeStyleIdx];
  state.demoTime = 0;
  state.gazeX = 0;
  state.gazeY = 0;
  if (state.sourceType !== "demo") {
    startDemo(false);
  } else {
    timeLabel.textContent = style.name;
    sampleFrame();
    buildIntroParticles();
  }
  showToast(`Eye: ${style.name}`);
}

// Procedural animated demo scene — cycles through iconic character eyes
function drawDemoScene(t) {
  const style = EYE_STYLES[state.eyeStyleIdx % EYE_STYLES.length];
  const w = demoCanvas.width;
  const h = demoCanvas.height;
  demoCtx.fillStyle = style.bg;
  demoCtx.fillRect(0, 0, w, h);

  // Soft ambient glowing waves in the background
  for (let i = 0; i < 6; i++) {
    const yBase = h * (0.15 + i * 0.14);
    demoCtx.strokeStyle = style.wave;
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

  // Use smoothly interpolated gaze so eyes never jump on intro end or cursor entry
  const gazeX = state.gazeX;
  const gazeY = state.gazeY;

  const eyeCenters = [w * 0.32, w * 0.68];
  const eyeY = h * 0.5;
  const rx = 86;
  const ry = 46 * openAmt;

  for (const cx of eyeCenters) {
    // Soft outer halo
    const halo = demoCtx.createRadialGradient(cx, eyeY, 20, cx, eyeY, 134);
    halo.addColorStop(0, style.halo);
    halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    demoCtx.fillStyle = halo;
    demoCtx.beginPath();
    demoCtx.arc(cx, eyeY, 134, 0, Math.PI * 2);
    demoCtx.fill();

    if (style.drawOuter) {
      style.drawOuter(demoCtx, cx, eyeY, rx, t);
    }

    // Almond eye outline clip
    demoCtx.save();
    demoCtx.beginPath();
    demoCtx.moveTo(cx - rx, eyeY);
    demoCtx.quadraticCurveTo(cx, eyeY - ry * 1.9, cx + rx, eyeY);
    demoCtx.quadraticCurveTo(cx, eyeY + ry * 1.9, cx - rx, eyeY);
    demoCtx.closePath();

    const sclera = demoCtx.createRadialGradient(cx, eyeY, 8, cx, eyeY, rx);
    sclera.addColorStop(0, style.sclera[0]);
    sclera.addColorStop(0.7, style.sclera[1]);
    sclera.addColorStop(1, style.sclera[2]);
    demoCtx.fillStyle = sclera;
    demoCtx.fill();
    demoCtx.clip();

    // Character-specific animated iris
    const ix = cx + gazeX;
    const iy = eyeY + gazeY;
    style.drawIris(demoCtx, ix, iy, t);

    // Top eyelid shadow
    const lidGrad = demoCtx.createLinearGradient(0, eyeY - ry, 0, eyeY + 12);
    lidGrad.addColorStop(0, "rgba(0,0,0,0.62)");
    lidGrad.addColorStop(1, "rgba(0,0,0,0)");
    demoCtx.fillStyle = lidGrad;
    demoCtx.fillRect(cx - rx, eyeY - ry * 2, rx * 2, ry * 2 + 12);
    demoCtx.restore();

    // Crisp eyelid rim
    demoCtx.strokeStyle = style.rim;
    demoCtx.lineWidth = 2.6;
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

function getCellFillStyle(r, g, b, lum, isRGB, baseColor) {
  if (isRGB) {
    const boost = state.shading ? 0.25 + (lum / 255) * 0.85 : 1;
    const rr = Math.min(255, Math.round(r * boost));
    const gg = Math.min(255, Math.round(g * boost));
    const bb = Math.min(255, Math.round(b * boost));
    return `rgb(${rr},${gg},${bb})`;
  }
  const alpha = state.shading ? Math.max(0.18, lum / 255) : 1;
  return `rgba(${baseColor[0]},${baseColor[1]},${baseColor[2]},${alpha.toFixed(2)})`;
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

  // Intro scatter-to-image animation (exact same color & font sizing as live playback)
  if (state.introElapsed < INTRO_DURATION && state.introParticles) {
    const t = Math.min(state.introElapsed / INTRO_DURATION, 1);
    const ease = 1 - Math.pow(1 - t, 3);
    const fontPx = Math.max(3, state.cellH * 1.04);
    ctx.font = `${fontPx.toFixed(2)}px ${FONT_FAMILY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const pts = state.introParticles;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const x = p.sx + (p.tx - p.sx) * ease;
      const y = p.sy + (p.ty - p.sy) * ease;
      if (x < -10 || x > baseW + 10 || y < -10 || y > baseH + 10) continue;
      ctx.fillStyle = getCellFillStyle(p.cr, p.cg, p.cb, p.lum, isRGB, baseColor);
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
        ctx.fillStyle = getCellFillStyle(
          state.rgbFrame[i * 3],
          state.rgbFrame[i * 3 + 1],
          state.rgbFrame[i * 3 + 2],
          state.lumFrame[i],
          isRGB,
          baseColor
        );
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
    const inIntro = state.introElapsed < INTRO_DURATION;

    if (inIntro) {
      if (!state.idxFrame) sampleFrame();
      if (!state.introParticles && state.idxFrame) buildIntroParticles();
      state.introElapsed += dt;
    } else {
      // Only advance demo animation & gaze AFTER scatter intro finishes — zero jump!
      if (state.sourceType === "demo" && !state.demoPaused) {
        state.demoTime += dt * parseFloat(document.getElementById("speedSlider").value);
        let targetGX = Math.sin(state.demoTime * 0.9) * 18;
        let targetGY = Math.sin(state.demoTime * 0.65) * 9;
        if (state.hoverX >= 0 && state.hoverY >= 0 && state.baseW > 0 && state.baseH > 0) {
          targetGX = (state.hoverX / state.baseW - 0.5) * 40;
          targetGY = (state.hoverY / state.baseH - 0.5) * 18;
        }
        const lerp = Math.min(1, dt * 6);
        state.gazeX += (targetGX - state.gazeX) * lerp;
        state.gazeY += (targetGY - state.gazeY) * lerp;
      }
      if (state.sourceType !== "image") {
        sampleFrame();
      }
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

function startDemo(randomize = false) {
  stopWebcam();
  if (randomize) {
    state.eyeStyleIdx = pickInitialEyeStyle();
  }
  sourceVideo.pause();
  sourceVideo.srcObject = null;
  sourceVideo.removeAttribute("src");
  setSourceActiveBtn("srcDemoBtn");
  state.sourceType = "demo";
  state.mediaW = demoCanvas.width;
  state.mediaH = demoCanvas.height;
  state.mediaReady = true;
  state.demoTime = 0;
  state.gazeX = 0;
  state.gazeY = 0;
  state.demoPaused = false;
  state.introParticles = null;
  state.idxFrame = null;
  dropOverlay.hidden = true;
  computeLayout();
  sampleFrame();
  buildIntroParticles();
  const eyeStyle = EYE_STYLES[state.eyeStyleIdx % EYE_STYLES.length];
  timeLabel.textContent = eyeStyle.name;
  seekBar.value = "0";
  playPauseBtn.textContent = "❚❚";
  updateTrimUI();
  showToast(`Eye: ${eyeStyle.name}`);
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
document.getElementById("srcDemoBtn").addEventListener("click", () => startDemo(true));
document.getElementById("overlayDemoBtn").addEventListener("click", () => startDemo(true));
nextEyeBtn.addEventListener("click", cycleEyeStyle);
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

// Touch pinch-to-zoom & 1-finger pan for phones / tablets
let touchMode = null;
let touchLastDist = 0;
let touchLastX = 0;
let touchLastY = 0;

canvas.addEventListener(
  "touchstart",
  (e) => {
    if (e.touches.length === 2) {
      e.preventDefault();
      touchMode = "pinch";
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchLastDist = Math.hypot(dx, dy);
    } else if (e.touches.length === 1 && state.zoom > 1.02) {
      touchMode = "pan";
      touchLastX = e.touches[0].clientX;
      touchLastY = e.touches[0].clientY;
    } else if (e.touches.length === 1) {
      const rect = canvas.getBoundingClientRect();
      state.hoverX = e.touches[0].clientX - rect.left;
      state.hoverY = e.touches[0].clientY - rect.top;
    }
  },
  { passive: false }
);

canvas.addEventListener(
  "touchmove",
  (e) => {
    if (touchMode === "pinch" && e.touches.length === 2) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (touchLastDist > 0) {
        const rect = canvas.getBoundingClientRect();
        const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
        const my = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
        applyZoom(state.zoom * (dist / touchLastDist), mx, my);
      }
      touchLastDist = dist;
    } else if (touchMode === "pan" && e.touches.length === 1) {
      e.preventDefault();
      const dx = e.touches[0].clientX - touchLastX;
      const dy = e.touches[0].clientY - touchLastY;
      touchLastX = e.touches[0].clientX;
      touchLastY = e.touches[0].clientY;
      state.camX -= dx / (state.cellW * state.zoom);
      state.camY -= dy / (state.cellH * state.zoom);
      clampCamera();
    } else if (e.touches.length === 1) {
      const rect = canvas.getBoundingClientRect();
      state.hoverX = e.touches[0].clientX - rect.left;
      state.hoverY = e.touches[0].clientY - rect.top;
    }
  },
  { passive: false }
);

canvas.addEventListener("touchend", () => {
  touchMode = null;
  touchLastDist = 0;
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

// Audio controls (Mute / Unmute / Volume)
sourceVideo.volume = parseInt(volumeSlider.value, 10) / 100;

function updateMuteUI() {
  const isMuted = sourceVideo.muted || sourceVideo.volume === 0;
  muteBtn.textContent = isMuted ? "🔇" : sourceVideo.volume < 0.5 ? "🔉" : "🔊";
  muteBtn.classList.toggle("active", !isMuted);
}

function toggleMute() {
  if (sourceVideo.muted || sourceVideo.volume === 0) {
    sourceVideo.muted = false;
    if (sourceVideo.volume === 0) {
      sourceVideo.volume = 0.8;
      volumeSlider.value = "80";
      volumeVal.textContent = "80%";
    }
    showToast("Audio ON");
  } else {
    sourceVideo.muted = true;
    showToast("Audio muted");
  }
  updateMuteUI();
}

muteBtn.addEventListener("click", toggleMute);

volumeSlider.addEventListener("input", () => {
  const v = parseInt(volumeSlider.value, 10);
  sourceVideo.volume = v / 100;
  sourceVideo.muted = v === 0;
  volumeVal.textContent = `${v}%`;
  updateMuteUI();
});

updateMuteUI();

// Record live ASCII canvas (+ video audio track when unmuted!) as a downloadable .webm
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
    const canvasStream = canvas.captureStream(30);
    const tracks = [...canvasStream.getVideoTracks()];

    // Mix in original video audio when available & not muted
    if (state.sourceType === "video" && !sourceVideo.muted) {
      try {
        const capFn = sourceVideo.captureStream || sourceVideo.mozCaptureStream;
        if (capFn) {
          const vStream = capFn.call(sourceVideo);
          const audioTracks = vStream.getAudioTracks();
          if (audioTracks.length) tracks.push(audioTracks[0]);
        }
      } catch {
        /* ignore if audio track cannot be captured (e.g. CORS) */
      }
    }

    const stream = new MediaStream(tracks);
    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
      ? "video/webm;codecs=vp9,opus"
      : MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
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
  } else if (e.key.toLowerCase() === "m") {
    toggleMute();
  } else if (e.key.toLowerCase() === "e") {
    cycleEyeStyle();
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

// Auto-collapse controls drawer on narrow/mobile screens so ASCII art fills the view
if (window.innerWidth <= 900) {
  sidebar.classList.add("collapsed");
  panelToggleBtn.classList.remove("active");
}

// Observe real container size changes (sidebar toggle, mobile rotation, split-screen)
if (typeof ResizeObserver !== "undefined") {
  const ro = new ResizeObserver(() => {
    computeLayout();
  });
  ro.observe(canvasWrap);
}
window.addEventListener("resize", computeLayout);
window.addEventListener("orientationchange", () => setTimeout(computeLayout, 120));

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

// Sync default color swatch with active colorMode ("rgb" so each character eye pops!)
document.body.dataset.theme = state.colorMode;
document.querySelectorAll(".swatch").forEach((s) => {
  s.classList.toggle("active", s.dataset.color === state.colorMode);
});

// Boot
rebuildRamp();
computeLayout();
detectLocalBackend().finally(() => {
  const initialUrlParam = new URLSearchParams(window.location.search).get("url");
  if (initialUrlParam) {
    urlInput.value = initialUrlParam;
    loadRemoteUrl(initialUrlParam);
  } else {
    startDemo(true);
  }
});
requestAnimationFrame(tick);
