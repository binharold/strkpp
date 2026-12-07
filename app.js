/* ==========================================================================
   STRK // RISO — Multi-Drum Risograph Print PFP Rendering Engine
   100% local Canvas2D processing (plus optional local WASM neural cutout).
   ========================================================================== */

const OUTPUT_SIZE = 1024;
const DRAG_SIZE = 512;
const GRAIN_TILE = 512;

const SAMPLES = {
  cartoon: { url: "./assets/samples/cartoon.jpg", label: "cartoon" },
  portrait: { url: "./assets/samples/portrait.jpg", label: "photo" },
  pixel: { url: "./assets/samples/pixel.png", label: "pixel" },
  symbol: { url: "./assets/samples/symbol.svg", label: "symbol" },
};

const DEFAULT_SETTINGS = {
  cutoutMode: "smart",
  mediumMode: "auto",
  bottomMelt: true,
  dotSize: 8.5,
  misreg: 42,
  grain: 48,
  contrast: 68,
  exposure: 0,
  detail: 65,
  subjectScale: 86,
  panX: 0,
  panY: 0,
};

// Exact Risograph 5-drum ink palette over solid plain #1B1B1B paper/background
// No blues, greens, neon tones, or original colours ever produced.
const RISO_DRUMS = [
  { name: "indigo", r: 65, g: 44, b: 124, angleDeg: 15, dx: 0.0, dy: 0.0 },    // #412C7C
  { name: "pink", r: 253, g: 90, b: 147, angleDeg: 45, dx: 2.6, dy: -1.8 },   // #FD5A93
  { name: "coral", r: 241, g: 81, b: 67, angleDeg: 75, dx: -2.1, dy: 2.2 },   // #F15143
  { name: "yellow", r: 249, g: 231, b: 83, angleDeg: 30, dx: 1.8, dy: 1.5 },  // #F9E753
  { name: "ivory", r: 240, g: 240, b: 240, angleDeg: 60, dx: -1.2, dy: -1.4 }, // #F0F0F0
].map((drum) => {
  const rad = (drum.angleDeg * Math.PI) / 180;
  return {
    ...drum,
    cos: Math.cos(rad),
    sin: Math.sin(rad),
  };
});

// --------------------------------------------------------------------------
// 1. Precomputed Archival Risograph Print & Soy-Ink Grain Map (512x512)
// --------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildValueNoise(gridN, seed) {
  const rand = mulberry32(seed);
  const grid = new Float32Array(gridN * gridN);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = rand();
  }
  const out = new Float32Array(GRAIN_TILE * GRAIN_TILE);
  const scale = gridN / GRAIN_TILE;
  for (let y = 0; y < GRAIN_TILE; y++) {
    const fy = y * scale;
    const y0 = Math.floor(fy) % gridN;
    const y1 = (y0 + 1) % gridN;
    const ty = fy - Math.floor(fy);
    const sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < GRAIN_TILE; x++) {
      const fx = x * scale;
      const x0 = Math.floor(fx) % gridN;
      const x1 = (x0 + 1) % gridN;
      const tx = fx - Math.floor(fx);
      const sx = tx * tx * (3 - 2 * tx);

      const v00 = grid[y0 * gridN + x0];
      const v10 = grid[y0 * gridN + x1];
      const v01 = grid[y1 * gridN + x0];
      const v11 = grid[y1 * gridN + x1];
      const a = v00 + (v10 - v00) * sx;
      const b = v01 + (v11 - v01) * sx;
      out[y * GRAIN_TILE + x] = a + (b - a) * sy;
    }
  }
  return out;
}

function buildArchivalGrainField() {
  const coarse = buildValueNoise(48, 20260401);
  const mid = buildValueNoise(128, 20260402);
  const rand = mulberry32(88719);
  const field = new Float32Array(GRAIN_TILE * GRAIN_TILE);
  for (let i = 0; i < field.length; i++) {
    const fine = rand();
    field[i] = coarse[i] * 0.28 + mid[i] * 0.34 + fine * 0.38;
  }
  return field;
}

const GRAIN_FIELD = buildArchivalGrainField();

// --------------------------------------------------------------------------
// 2. Application State & DOM Handles
// --------------------------------------------------------------------------
const state = {
  ...DEFAULT_SETTINGS,
  sourceId: 0,
  sourceName: "cartoon",
  sourceImage: null,
  detectedMedium: "cartoon",
  hasAlphaBackground: false,
  touchesBottom: true,
  fgBounds: { x: 0, y: 0, w: 1, h: 1 },
  smartBitmap: null,
  neuralBitmap: null,
  neuralSourceId: -1,
  neuralFailed: false,
  isCircleCrop: false,
  isComparing: false,
  dragStartX: 0,
  dragStartY: 0,
  dragInitialPanX: 0,
  dragInitialPanY: 0,
  isDragging: false,
  renderTimer: null,
};

const dom = {
  artboardFrame: document.getElementById("artboard-frame"),
  canvas: document.getElementById("pfp-canvas"),
  preview48: document.getElementById("preview-48"),
  preview32: document.getElementById("preview-32"),
  preview72: document.getElementById("preview-72"),
  processingOverlay: document.getElementById("processing-overlay"),
  processingText: document.getElementById("processing-text"),

  btnToggleCrop: document.getElementById("btn-toggle-crop"),
  btnCompare: document.getElementById("btn-compare"),
  btnResetFraming: document.getElementById("btn-reset-framing"),

  sampleButtons: Array.from(document.querySelectorAll(".sample-card")),
  uploadDropzone: document.getElementById("upload-dropzone"),
  fileInput: document.getElementById("file-input"),

  cutoutButtons: Array.from(document.querySelectorAll("#cutout-mode .segment-btn")),
  mediumButtons: Array.from(document.querySelectorAll("#medium-mode .segment-btn")),
  detectedMediumBadge: document.getElementById("detected-medium-badge"),
  toggleBottomMelt: document.getElementById("toggle-bottom-melt"),

  sliderDotSize: document.getElementById("slider-dot-size"),
  valDotSize: document.getElementById("val-dot-size"),
  sliderMisreg: document.getElementById("slider-misreg"),
  valMisreg: document.getElementById("val-misreg"),
  sliderGrain: document.getElementById("slider-grain"),
  valGrain: document.getElementById("val-grain"),
  sliderContrast: document.getElementById("slider-contrast"),
  valContrast: document.getElementById("val-contrast"),
  sliderExposure: document.getElementById("slider-exposure"),
  valExposure: document.getElementById("val-exposure"),
  sliderDetail: document.getElementById("slider-detail"),
  valDetail: document.getElementById("val-detail"),
  sliderScale: document.getElementById("slider-scale"),
  valScale: document.getElementById("val-scale"),

  btnDownload: document.getElementById("btn-download"),
  btnCopyImage: document.getElementById("btn-copy-image"),
  btnResetAll: document.getElementById("btn-reset-all"),
  statusLine: document.getElementById("status-line"),
  btnCopyPrompt: document.getElementById("btn-copy-prompt"),
  campaignPromptText: document.getElementById("campaign-prompt-text"),
};

const offscreenWork = document.createElement("canvas");
const offscreenExport = document.createElement("canvas");
offscreenExport.width = OUTPUT_SIZE;
offscreenExport.height = OUTPUT_SIZE;

// --------------------------------------------------------------------------
// 3. Helper Utilities
// --------------------------------------------------------------------------
function setStatus(message, isError = false) {
  dom.statusLine.textContent = message;
  dom.statusLine.classList.toggle("is-error", isError);
}

function showProcessing(show, text = "Removing background locally…") {
  dom.processingText.textContent = text;
  dom.processingOverlay.hidden = !show;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function getEffectiveMedium() {
  return state.mediumMode === "auto" ? state.detectedMedium : state.mediumMode;
}

function updateMediumBadge() {
  const effective = getEffectiveMedium();
  const displayLabel = effective === "symbol" ? "OBJECT" : effective.toUpperCase();
  if (state.mediumMode === "auto") {
    dom.detectedMediumBadge.textContent = `AUTO · ${displayLabel}`;
  } else {
    dom.detectedMediumBadge.textContent = `MODE · ${displayLabel}`;
  }
}

// --------------------------------------------------------------------------
// 4. Medium Analysis, Smart Background Removal & Tight Bounds Measurement
// --------------------------------------------------------------------------
function measureForegroundBounds(layer) {
  const probe = 160;
  const c = document.createElement("canvas");
  c.width = probe;
  c.height = probe;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.clearRect(0, 0, probe, probe);
  ctx.drawImage(layer, 0, 0, probe, probe);
  const d = ctx.getImageData(0, 0, probe, probe).data;

  let minX = probe;
  let minY = probe;
  let maxX = -1;
  let maxY = -1;
  let bottomOpaque = 0;

  for (let y = 0; y < probe; y++) {
    for (let x = 0; x < probe; x++) {
      const a = d[(y * probe + x) * 4 + 3];
      if (a > 32) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (y >= probe - 3 && a > 64) bottomOpaque++;
      }
    }
  }

  state.touchesBottom = bottomOpaque > probe * 0.08;

  if (maxX <= minX || maxY <= minY) {
    return { x: 0, y: 0, w: 1, h: 1 };
  }

  return {
    x: minX / probe,
    y: minY / probe,
    w: Math.max(0.08, (maxX - minX + 1) / probe),
    h: Math.max(0.08, (maxY - minY + 1) / probe),
  };
}

function analyzeAndIsolateSmart(img, hintMedium = null) {
  const maxDim = 640;
  const srcW = img.naturalWidth || img.width || 512;
  const srcH = img.naturalHeight || img.height || 512;
  const ratio = Math.min(1, maxDim / Math.max(srcW, srcH));
  const w = Math.max(64, Math.round(srcW * ratio));
  const h = Math.max(64, Math.round(srcH * ratio));

  const tempCanvas = document.createElement("canvas");
  tempCanvas.width = w;
  tempCanvas.height = h;
  const ctx = tempCanvas.getContext("2d", { willReadFrequently: true });
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // 1) Check existing transparent perimeter
  let perimTransparent = 0;
  let perimTotal = 0;
  for (let x = 0; x < w; x++) {
    perimTotal += 2;
    if (data[x * 4 + 3] < 24) perimTransparent++;
    if (data[((h - 1) * w + x) * 4 + 3] < 24) perimTransparent++;
  }
  for (let y = 0; y < h; y++) {
    perimTotal += 2;
    if (data[y * w * 4 + 3] < 24) perimTransparent++;
    if (data[(y * w + (w - 1)) * 4 + 3] < 24) perimTransparent++;
  }
  const hasExistingAlpha = perimTransparent / perimTotal > 0.08;

  // 2) Detect subject medium
  let blockMatch = 0;
  let stepJump = 0;
  let totalChecked = 0;
  let flatCount = 0;
  let inkEdgeCount = 0;
  let opaqueCount = 0;
  const colorBuckets = new Set();

  const stride = Math.max(1, Math.floor(Math.min(w, h) / 140));
  for (let y = 2; y < h - 3; y += stride) {
    for (let x = 2; x < w - 3; x += stride) {
      const idx = (y * w + x) * 4;
      if (data[idx + 3] < 128) continue;
      opaqueCount++;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      colorBuckets.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));

      const d1 = Math.abs(r - data[idx + 4]) + Math.abs(g - data[idx + 5]) + Math.abs(b - data[idx + 6]);
      const downIdx = ((y + 1) * w + x) * 4;
      const dDown =
        Math.abs(r - data[downIdx]) + Math.abs(g - data[downIdx + 1]) + Math.abs(b - data[downIdx + 2]);

      if (d1 <= 14 && dDown <= 14) flatCount++;
      const lum = (r + g + b) / 765;
      if (lum < 0.22 && (d1 > 65 || dDown > 65)) inkEdgeCount++;

      const xStep = Math.min(w - 1, x + 5);
      const idxJump = (y * w + xStep) * 4;
      const dJump =
        Math.abs(r - data[idxJump]) +
        Math.abs(g - data[idxJump + 1]) +
        Math.abs(b - data[idxJump + 2]);
      totalChecked++;
      if (d1 <= 12 && dDown <= 12) blockMatch++;
      if (dJump >= 48) stepJump++;
    }
  }

  const flatRatio = opaqueCount > 0 ? flatCount / opaqueCount : 0;
  const inkRatio = opaqueCount > 0 ? inkEdgeCount / opaqueCount : 0;
  const stepJumpRatio = totalChecked > 0 ? stepJump / totalChecked : 0;
  const pixelScore =
    totalChecked > 0 ? (blockMatch / totalChecked) * 0.7 + Math.min(1, stepJumpRatio / 0.3) * 0.3 : 0;

  let detectedMedium = "photo";
  if (hintMedium) {
    detectedMedium = hintMedium;
  } else if (hasExistingAlpha && colorBuckets.size <= 70 && (srcW <= 512 || colorBuckets.size <= 40)) {
    detectedMedium = "symbol";
  } else if (
    (srcW <= 256 && srcH <= 256 && flatRatio > 0.52) ||
    (flatRatio > 0.72 && stepJumpRatio > 0.22 && colorBuckets.size <= 140) ||
    (pixelScore > 0.85 && colorBuckets.size <= 120 && inkRatio < 0.04)
  ) {
    detectedMedium = "pixel";
  } else if (hasExistingAlpha && flatRatio > 0.75 && colorBuckets.size <= 80) {
    detectedMedium = "symbol";
  } else if (
    (flatRatio > 0.78 && colorBuckets.size <= 220) ||
    (flatRatio > 0.66 && inkRatio > 0.018 && colorBuckets.size <= 260)
  ) {
    detectedMedium = "cartoon";
  } else {
    detectedMedium = "photo";
  }

  state.hasAlphaBackground = hasExistingAlpha;
  state.detectedMedium = detectedMedium;

  let complexBackgroundHint = false;

  // 3) Remove background completely when alpha is absent
  if (!hasExistingAlpha) {
    const borderSamples = [];
    const maxBorderY = Math.floor(h * 0.78);
    for (let x = 0; x < w; x += 2) borderSamples.push(x);
    for (let y = 2; y < maxBorderY; y += 2) {
      borderSamples.push(y * w);
      borderSamples.push(y * w + (w - 1));
    }

    const rs = [];
    const gs = [];
    const bs = [];
    for (let i = 0; i < borderSamples.length; i++) {
      const p = borderSamples[i] * 4;
      rs.push(data[p]);
      gs.push(data[p + 1]);
      bs.push(data[p + 2]);
    }
    rs.sort((a, b) => a - b);
    gs.sort((a, b) => a - b);
    bs.sort((a, b) => a - b);
    const mid = Math.floor(rs.length / 2);
    const bgR = rs[mid];
    const bgG = gs[mid];
    const bgB = bs[mid];

    let madSum = 0;
    for (let i = 0; i < borderSamples.length; i++) {
      const p = borderSamples[i] * 4;
      madSum += Math.abs(data[p] - bgR) + Math.abs(data[p + 1] - bgG) + Math.abs(data[p + 2] - bgB);
    }
    const borderMad = madSum / (borderSamples.length * 3);

    if (borderMad < 22) {
      const tol = clamp(24 + borderMad * 1.45, 22, 48);
      const tolSq = tol * tol * 3;
      const visited = new Uint8Array(w * h);
      const isBg = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let head = 0;
      let tail = 0;

      const trySeed = (pIdx, allowSmoothBright = false) => {
        if (visited[pIdx]) return;
        const o = pIdx * 4;
        const dr = data[o] - bgR;
        const dg = data[o + 1] - bgG;
        const db = data[o + 2] - bgB;
        const dSq = dr * dr + dg * dg + db * db;
        const bgLum = (bgR + bgG + bgB) / 765;
        const pxLum = (data[o] + data[o + 1] + data[o + 2]) / 765;
        if (
          dSq <= tolSq * 1.4 ||
          (allowSmoothBright && bgLum > 0.72 && pxLum > 0.72 && dSq <= 125 * 125 * 3)
        ) {
          visited[pIdx] = 1;
          isBg[pIdx] = 1;
          queue[tail++] = pIdx;
        }
      };

      for (let x = 0; x < w; x++) {
        trySeed(x, false);
        trySeed((h - 1) * w + x, x < w * 0.14 || x > w * 0.86);
      }
      for (let y = 0; y < h; y++) {
        trySeed(y * w, true);
        trySeed(y * w + (w - 1), true);
      }

      const gradTolSq = 125 * 125 * 3;
      const smoothStepSq = 7 * 7 * 3;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % w;
        const cy = (cur - cx) / w;
        const curOff = cur * 4;
        const cr = data[curOff];
        const cg = data[curOff + 1];
        const cb = data[curOff + 2];

        const neighbors = [
          cx > 0 ? cur - 1 : -1,
          cx < w - 1 ? cur + 1 : -1,
          cy > 0 ? cur - w : -1,
          cy < h - 1 ? cur + w : -1,
        ];

        for (let k = 0; k < 4; k++) {
          const n = neighbors[k];
          if (n < 0 || visited[n]) continue;
          const nOff = n * 4;
          const drBg = data[nOff] - bgR;
          const dgBg = data[nOff + 1] - bgG;
          const dbBg = data[nOff + 2] - bgB;
          const distBgSq = drBg * drBg + dgBg * dgBg + dbBg * dbBg;

          const drStep = data[nOff] - cr;
          const dgStep = data[nOff + 1] - cg;
          const dbStep = data[nOff + 2] - cb;
          const distStepSq = drStep * drStep + dgStep * dgStep + dbStep * dbStep;

          const exactMatch = distBgSq <= tolSq && distStepSq <= 26 * 26 * 3;
          const smoothBackdrop = distBgSq <= gradTolSq && distStepSq <= smoothStepSq;

          if (exactMatch || smoothBackdrop) {
            visited[n] = 1;
            isBg[n] = 1;
            queue[tail++] = n;
          }
        }
      }

      const removedRatio = tail / (w * h);
      if (removedRatio > 0.08 && removedRatio < 0.94) {
        if (detectedMedium === "pixel") {
          for (let i = 0; i < w * h; i++) {
            if (isBg[i]) data[i * 4 + 3] = 0;
          }
        } else {
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const i = y * w + x;
              if (isBg[i]) {
                data[i * 4 + 3] = 0;
              } else {
                let bgNeighbors = 0;
                if (x > 0 && isBg[i - 1]) bgNeighbors++;
                if (x < w - 1 && isBg[i + 1]) bgNeighbors++;
                if (y > 0 && isBg[i - w]) bgNeighbors++;
                if (y < h - 1 && isBg[i + w]) bgNeighbors++;
                if (bgNeighbors > 0) {
                  data[i * 4 + 3] = Math.round(255 * (1 - bgNeighbors * 0.18));
                }
              }
            }
          }
        }
      } else {
        applySoftVignetteAlpha(data, w, h);
        complexBackgroundHint = true;
      }
    } else {
      applySoftVignetteAlpha(data, w, h);
      complexBackgroundHint = true;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  state.complexBackgroundHint = complexBackgroundHint;
  return tempCanvas;
}

function applySoftVignetteAlpha(data, w, h) {
  const cx = w * 0.5;
  const cy = h * 0.48;
  const maxR = Math.min(w, h) * 0.48;
  for (let y = 0; y < h; y++) {
    const dy = (y - cy) / maxR;
    for (let x = 0; x < w; x++) {
      const dx = (x - cx) / maxR;
      const r = Math.hypot(dx, dy);
      const falloff = 1 - smoothstep(0.55, 0.95, r);
      const idx = (y * w + x) * 4 + 3;
      data[idx] = Math.round(data[idx] * falloff);
    }
  }
}

// --------------------------------------------------------------------------
// 5. Optional Local In-Browser Neural Cutout (@imgly/background-removal)
// --------------------------------------------------------------------------
async function runLocalNeuralCutout(img, sourceId) {
  if (state.neuralBitmap && state.neuralSourceId === sourceId) {
    return state.neuralBitmap;
  }

  showProcessing(true, "Loading local AI segmentation…");
  try {
    const mod = await import("https://esm.sh/@imgly/background-removal@1.5.5");
    const removeBackground = mod.removeBackground || mod.default;
    if (typeof removeBackground !== "function") {
      throw new Error("Local segmentation module unavailable");
    }

    const c = document.createElement("canvas");
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const scale = Math.min(1, 768 / Math.max(srcW, srcH));
    c.width = Math.max(64, Math.round(srcW * scale));
    c.height = Math.max(64, Math.round(srcH * scale));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);

    const blob = await new Promise((res) => c.toBlob(res, "image/png"));
    const resultBlob = await removeBackground(blob, {
      model: "isnet_quint8",
      progress: (_key, current, total) => {
        if (total > 0) {
          const pct = Math.min(99, Math.round((current / total) * 100));
          showProcessing(true, `Removing background locally… ${pct}%`);
        }
      },
    });

    const bitmap = await createImageBitmap(resultBlob);
    if (state.sourceId === sourceId) {
      state.neuralBitmap = bitmap;
      state.neuralSourceId = sourceId;
      state.neuralFailed = false;
      state.fgBounds = measureForegroundBounds(bitmap);
      state.bottomMelt = state.touchesBottom;
      dom.toggleBottomMelt.checked = state.bottomMelt;
    }
    return bitmap;
  } catch (err) {
    console.warn("Local neural cutout failed, falling back to Smart Cutout:", err);
    if (state.sourceId === sourceId) {
      state.neuralFailed = true;
      state.cutoutMode = "smart";
      syncCutoutButtons();
      setStatus("Neural model unavailable offline — using Smart Cutout.", true);
    }
    return null;
  } finally {
    showProcessing(false);
  }
}

// --------------------------------------------------------------------------
// 6. Head-Safe Subject Centering & Frame Fill Geometry
// --------------------------------------------------------------------------
function getActiveSubjectLayer() {
  if (!state.sourceImage) return null;
  if (state.cutoutMode === "neural" && state.neuralBitmap) {
    return state.neuralBitmap;
  }
  return state.smartBitmap || state.sourceImage;
}

function computeSubjectBox(N) {
  const b = state.fgBounds || { x: 0, y: 0, w: 1, h: 1 };
  const active = getActiveSubjectLayer();
  const layerW = active ? active.width || active.naturalWidth || 1 : 1;
  const layerH = active ? active.height || active.naturalHeight || 1 : 1;

  // Actual foreground pixel dimensions in normalized aspect ratio
  const fgPixelW = b.w * layerW;
  const fgPixelH = b.h * layerH;
  const targetMax = N * (state.subjectScale / 100);
  const scale = targetMax / Math.max(fgPixelW, fgPixelH, 1);

  const dw = layerW * scale;
  const dh = layerH * scale;

  const fgDrawW = fgPixelW * scale;
  const fgDrawH = fgPixelH * scale;
  const fgOffsetX = b.x * dw;
  const fgOffsetY = b.y * dh;

  // Center the isolated subject inside the frame with head-safe top clearance
  let fgLeft = (N - fgDrawW) * 0.5 + state.panX * N;
  let fgTop = (N - fgDrawH) * 0.5 + state.panY * N;

  // Never crop the top of the head/key top features
  const minHeadClearance = N * 0.04;
  if (fgTop < minHeadClearance) {
    fgTop = minHeadClearance;
  }

  return {
    dx: fgLeft - fgOffsetX,
    dy: fgTop - fgOffsetY,
    dw,
    dh,
    fgLeft,
    fgTop,
    fgDrawW,
    fgDrawH,
  };
}

// --------------------------------------------------------------------------
// 7. Multi-Drum Risograph Halftone Print Renderer
// --------------------------------------------------------------------------
function renderRisograph(targetCanvas, N) {
  if (!state.sourceImage) return;

  targetCanvas.width = N;
  targetCanvas.height = N;
  const ctx = targetCanvas.getContext("2d");

  const srcImg = state.sourceImage;
  const medium = getEffectiveMedium();
  const subjectLayer = getActiveSubjectLayer();
  if (!subjectLayer) return;

  const { dx, dy, dw, dh, fgTop, fgDrawH } = computeSubjectBox(N);

  // Hold-for-original preview
  if (state.isComparing && targetCanvas === dom.canvas) {
    ctx.fillStyle = "#1B1B1B";
    ctx.fillRect(0, 0, N, N);
    ctx.imageSmoothingEnabled = medium !== "pixel";
    ctx.drawImage(srcImg, dx, dy, dw, dh);
    updateSmallPreviews(targetCanvas);
    return;
  }

  // Draw framed isolated subject onto offscreen working buffer
  offscreenWork.width = N;
  offscreenWork.height = N;
  const wCtx = offscreenWork.getContext("2d", { willReadFrequently: true });
  wCtx.clearRect(0, 0, N, N);

  let virtualPixelSize = 0;
  if (medium === "pixel") {
    const gridN = 88;
    const gridCanvas = document.createElement("canvas");
    gridCanvas.width = gridN;
    gridCanvas.height = gridN;
    const gCtx = gridCanvas.getContext("2d");
    gCtx.imageSmoothingEnabled = false;
    const gBox = computeSubjectBox(gridN);
    gCtx.drawImage(subjectLayer, gBox.dx, gBox.dy, gBox.dw, gBox.dh);

    wCtx.imageSmoothingEnabled = false;
    wCtx.drawImage(gridCanvas, 0, 0, N, N);
    virtualPixelSize = Math.max(2, Math.round(N / gridN));
  } else {
    wCtx.imageSmoothingEnabled = true;
    wCtx.imageSmoothingQuality = "high";
    wCtx.drawImage(subjectLayer, dx, dy, dw, dh);
  }

  const imgData = wCtx.getImageData(0, 0, N, N);
  const srcPx = imgData.data;
  const len = N * N;

  // Dissolve bottom cut edge into #1B1B1B when subject touches bottom frame edge
  if (state.bottomMelt && state.touchesBottom && medium !== "symbol") {
    const meltStartY = fgTop + fgDrawH * 0.82;
    const meltEndY = fgTop + fgDrawH - 2;
    const y0 = Math.max(0, Math.floor(meltStartY));
    const y1 = Math.min(N - 1, Math.ceil(fgTop + fgDrawH) + 3);
    for (let y = y0; y <= y1; y++) {
      const f = 1 - smoothstep(meltStartY, meltEndY, y);
      for (let x = 0; x < N; x++) {
        const aIdx = (y * N + x) * 4 + 3;
        srcPx[aIdx] = Math.round(srcPx[aIdx] * f);
      }
    }
  }

  // Perceptual brightness & 2%..98.5% dynamic range normalization
  const rawLum = new Float32Array(len);
  const alphaArr = new Float32Array(len);
  const hist = new Uint32Array(256);
  let fgCount = 0;

  for (let i = 0; i < len; i++) {
    const o = i * 4;
    const a = srcPx[o + 3] / 255;
    alphaArr[i] = a;
    if (a > 0.03) {
      const l = (0.299 * srcPx[o] + 0.587 * srcPx[o + 1] + 0.114 * srcPx[o + 2]) / 255;
      rawLum[i] = l;
      if (a > 0.25) {
        hist[Math.min(255, Math.max(0, Math.round(l * 255)))]++;
        fgCount++;
      }
    }
  }

  let pLow = 0.03;
  let pHigh = 0.96;
  let pMed = 0.48;
  if (fgCount > 64) {
    const lowTarget = Math.floor(fgCount * 0.02);
    const medTarget = Math.floor(fgCount * 0.5);
    const highTarget = Math.floor(fgCount * 0.985);
    let acc = 0;
    let foundLow = false;
    let foundMed = false;
    for (let b = 0; b < 256; b++) {
      acc += hist[b];
      if (!foundLow && acc >= lowTarget) {
        pLow = b / 255;
        foundLow = true;
      }
      if (!foundMed && acc >= medTarget) {
        pMed = b / 255;
        foundMed = true;
      }
      if (acc >= highTarget) {
        pHigh = b / 255;
        break;
      }
    }
  }
  const lumSpan = Math.max(0.22, pHigh - pLow);
  // Keep midtones warm and dot-rich; lift dark-key portraits only gently
  const medNorm = clamp((pMed - pLow) / lumSpan, 0.15, 0.85);
  const autoGamma = medNorm < 0.44 ? 0.82 : 1.04;

  const normLum = new Float32Array(len);
  const expShift = state.exposure / 100;
  const contrastFactor = 0.88 + (state.contrast / 100) * 0.78;

  for (let y = 0; y < N; y++) {
    const ny = (y - N * 0.5) / (N * 0.46);
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      if (alphaArr[i] <= 0.02) continue;

      let nl = clamp((rawLum[i] - pLow) / lumSpan, 0, 1);

      if (medium === "symbol") {
        // Subtle tonal sweep on flat logos/objects so multi-drum gradient reads crisply
        const nx = (x - N * 0.5) / (N * 0.46);
        const dirSweep = clamp(0.52 + 0.36 * (nx * 0.7 - ny * 0.7), 0.12, 0.95);
        nl = nl * 0.64 + dirSweep * 0.36;
      }

      nl = clamp(Math.pow(nl, autoGamma - expShift * 0.45) + expShift * 0.15, 0, 1);
      // High-contrast Risograph S-curve
      nl = clamp((nl - 0.5) * contrastFactor + 0.5, 0, 1);
      normLum[i] = nl;
    }
  }

  // Fast separable 5-tap blur for local unsharp detail & dark ink preservation
  const blurH = new Float32Array(len);
  const blurLum = new Float32Array(len);
  for (let y = 0; y < N; y++) {
    const row = y * N;
    for (let x = 2; x < N - 2; x++) {
      blurH[row + x] =
        (normLum[row + x - 2] +
          normLum[row + x - 1] +
          normLum[row + x] +
          normLum[row + x + 1] +
          normLum[row + x + 2]) *
        0.2;
    }
  }
  for (let y = 2; y < N - 2; y++) {
    for (let x = 2; x < N - 2; x++) {
      const i = y * N + x;
      blurLum[i] =
        (blurH[i - 2 * N] + blurH[i - N] + blurH[i] + blurH[i + N] + blurH[i + 2 * N]) * 0.2;
    }
  }

  // Build crisp brightness field B (preserving eyes, features, and cartoon linework)
  const brightField = new Float32Array(len);
  const detailMaskArr = new Float32Array(len);
  const detailStrength = state.detail / 100;

  for (let i = 0; i < len; i++) {
    const a = alphaArr[i];
    if (a <= 0.02) continue;

    const hp = normLum[i] - blurLum[i];
    const absHp = Math.abs(hp);
    const dMask = clamp(absHp * 5.0, 0, 1);
    detailMaskArr[i] = dMask;

    let b = clamp(normLum[i] + hp * detailStrength * 1.15, 0, 1);

    // Keep cartoon/illustration dark ink outlines bold and anchored in shadow
    if (medium === "cartoon" || medium === "photo") {
      if (rawLum[i] < 0.21 && blurLum[i] - normLum[i] > 0.045) {
        b *= 0.22;
      }
    }

    // Softly dissolve shadow edges into #1B1B1B
    brightField[i] = b * smoothstep(0.02, 0.24, a);
  }

  // Render 5-drum rotated halftone print + archival print grain + slight misregistration
  const outImg = ctx.createImageData(N, N);
  const outPx = outImg.data;

  const pitchN = Math.max(2.6, state.dotSize * (N / OUTPUT_SIZE));
  const invPitch = 1 / pitchN;
  const misregScale = (N / OUTPUT_SIZE) * (state.misreg / 42);
  const grainAmt = state.grain / 100;

  // Precompute integer pixel offsets for each of the 5 drums
  const dOffX = new Int32Array(5);
  const dOffY = new Int32Array(5);
  for (let k = 0; k < 5; k++) {
    dOffX[k] = Math.round(RISO_DRUMS[k].dx * misregScale);
    dOffY[k] = Math.round(RISO_DRUMS[k].dy * misregScale);
  }

  for (let y = 0; y < N; y++) {
    const pySample =
      medium === "pixel" && virtualPixelSize > 1
        ? Math.floor(y / virtualPixelSize) * virtualPixelSize
        : y;
    const gy = y % GRAIN_TILE;
    const row = y * N;

    for (let x = 0; x < N; x++) {
      const i = row + x;
      const o = i * 4;
      const a0 = alphaArr[i];

      // Strictly plain solid #1B1B1B (27, 27, 27) outside subject: zero texture, dots, or glow
      if (a0 <= 0.02) {
        outPx[o] = 27;
        outPx[o + 1] = 27;
        outPx[o + 2] = 27;
        outPx[o + 3] = 255;
        continue;
      }

      const pxSample =
        medium === "pixel" && virtualPixelSize > 1
          ? Math.floor(x / virtualPixelSize) * virtualPixelSize
          : x;
      const gx = x % GRAIN_TILE;
      const grainVal = GRAIN_FIELD[gy * GRAIN_TILE + gx];
      const detailHere = detailMaskArr[i];

      // Start on plain #1B1B1B archival paper
      let r = 27;
      let g = 27;
      let b = 27;

      // Composite Drums 1..5 in tonal order: Indigo -> Hot Pink -> Coral Red -> Yellow -> Off-White
      for (let k = 0; k < 5; k++) {
        const sx = clamp(pxSample - dOffX[k], 0, N - 1);
        const sy = clamp(pySample - dOffY[k], 0, N - 1);
        const sIdx = sy * N + sx;

        const aShift = alphaArr[sIdx];
        // Gate misregistration strictly inside silhouette so #1B1B1B stays 100% clean
        const aPlate = Math.min(aShift, Math.max(a0, aShift * 0.25));
        if (aPlate <= 0.02) continue;

        const effB = brightField[sIdx] * aPlate;
        let cov = 0;
        if (k === 0) {
          // Drum 1: Deep Indigo Purple (#412C7C) for shadows
          cov = smoothstep(0.03, 0.27, effB) * 0.88;
        } else if (k === 1) {
          // Drum 2: Hot Pink (#FD5A93) for lower midtones
          cov = smoothstep(0.20, 0.48, effB) * 0.84;
        } else if (k === 2) {
          // Drum 3: Coral Red (#F15143) for upper midtones
          cov = smoothstep(0.41, 0.67, effB) * 0.83;
        } else if (k === 3) {
          // Drum 4: Warm Yellow (#F9E753) for light areas
          cov = smoothstep(0.62, 0.87, effB) * 0.81;
        } else {
          // Drum 5: Off-White (#F0F0F0) for brightest highlights ONLY
          cov = smoothstep(0.89, 0.992, effB) * 0.86;
        }

        if (cov <= 0.008) continue;

        const drum = RISO_DRUMS[k];
        // Rotated halftone lattice coordinates
        const rx = x - dOffX[k];
        const ry = y - dOffY[k];
        const u = (rx * drum.cos + ry * drum.sin) * invPitch;
        const v = (-rx * drum.sin + ry * drum.cos) * invPitch;

        const du = u - Math.floor(u) - 0.5;
        const dv = v - Math.floor(v) - 0.5;
        // Normalized radial distance inside rotated cell (0 at dot center, ~1 at corner)
        const radNorm = Math.min(1.0, Math.sqrt((du * du + dv * dv) * 2.0));

        // Archival soy-ink grain perturbs dot edge & ink density, while crisp details soften grain bite
        const edgeJitter = (grainVal - 0.5) * grainAmt * (0.28 - detailHere * 0.14);
        const dotSoft = 0.10 - detailHere * 0.04;
        let dotCov = 1 - smoothstep(cov - dotSoft, cov + dotSoft, radNorm + edgeJitter);

        // Preserve eye pupils and fine facial features from vanishing into cell gaps
        if (detailHere > 0.28) {
          dotCov = dotCov + (cov - dotCov) * detailHere * detailStrength * 0.42;
        }

        // Tactile ink density variation (slightly imperfect machine impression)
        const inkImpression = clamp(1 - (grainVal - 0.3) * grainAmt * 0.24, 0.72, 1.0);
        const inkAlpha = clamp(dotCov * inkImpression * aPlate, 0, 1);

        if (inkAlpha > 0.004) {
          r += (drum.r - r) * inkAlpha;
          g += (drum.g - g) * inkAlpha;
          b += (drum.b - b) * inkAlpha;
        }
      }

      outPx[o] = Math.round(r);
      outPx[o + 1] = Math.round(g);
      outPx[o + 2] = Math.round(b);
      outPx[o + 3] = 255;
    }
  }

  ctx.putImageData(outImg, 0, 0);

  if (targetCanvas === dom.canvas) {
    updateSmallPreviews(targetCanvas);
  }
}

function updateSmallPreviews(sourceCanvas) {
  const targets = [dom.preview48, dom.preview32, dom.preview72];
  for (const c of targets) {
    if (!c) continue;
    const pCtx = c.getContext("2d");
    pCtx.clearRect(0, 0, c.width, c.height);
    pCtx.imageSmoothingEnabled = true;
    pCtx.imageSmoothingQuality = "high";
    pCtx.drawImage(sourceCanvas, 0, 0, c.width, c.height);
  }
}

function scheduleRender(immediateHighRes = false) {
  if (state.renderTimer) {
    clearTimeout(state.renderTimer);
    state.renderTimer = null;
  }

  if (immediateHighRes) {
    renderRisograph(dom.canvas, OUTPUT_SIZE);
    return;
  }

  renderRisograph(dom.canvas, DRAG_SIZE);
  state.renderTimer = setTimeout(() => {
    renderRisograph(dom.canvas, OUTPUT_SIZE);
    state.renderTimer = null;
  }, 75);
}

// --------------------------------------------------------------------------
// 8. Source Loading (Samples, File Upload, Drag & Drop, Clipboard Paste)
// --------------------------------------------------------------------------
function loadSourceImageElement(img, label, isCustomUpload = false, hintMedium = null) {
  state.sourceId += 1;
  state.sourceImage = img;
  state.sourceName = label;
  state.neuralBitmap = null;
  state.neuralSourceId = -1;
  state.neuralFailed = false;
  state.panX = 0;
  state.panY = 0;

  state.smartBitmap = analyzeAndIsolateSmart(img, hintMedium);
  state.fgBounds = measureForegroundBounds(state.smartBitmap);
  updateMediumBadge();

  state.bottomMelt = state.touchesBottom;
  dom.toggleBottomMelt.checked = state.bottomMelt;

  if (state.cutoutMode === "neural") {
    const id = state.sourceId;
    scheduleRender(true);
    runLocalNeuralCutout(img, id).then((bmp) => {
      if (bmp && state.sourceId === id) {
        scheduleRender(true);
        setStatus("Local AI background removal complete.");
      }
    });
  } else {
    scheduleRender(true);
    if (state.complexBackgroundHint) {
      setStatus("Complex photo background detected — try Neural Cutout for full removal.");
    } else {
      setStatus(isCustomUpload ? `Rendered "${label}" as risograph print.` : `Loaded ${label} sample.`);
    }
  }
}

function loadSample(sampleKey) {
  const sample = SAMPLES[sampleKey];
  if (!sample) return;

  dom.sampleButtons.forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.sample === sampleKey);
  });

  const img = new Image();
  img.onload = () => loadSourceImageElement(img, sampleKey, false, sample.label);
  img.onerror = () => setStatus(`Could not load sample "${sampleKey}".`, true);
  img.src = sample.url;
}

function handleUserFile(file) {
  if (!file || !file.type.startsWith("image/")) {
    setStatus("Please select a valid image file (PNG, JPG, WebP, SVG).", true);
    return;
  }

  dom.sampleButtons.forEach((btn) => btn.classList.remove("is-active"));
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => loadSourceImageElement(img, file.name, true, null);
    img.onerror = () => setStatus("Failed to decode the uploaded image.", true);
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

// --------------------------------------------------------------------------
// 9. UI Binding & Sync
// --------------------------------------------------------------------------
function syncCutoutButtons() {
  dom.cutoutButtons.forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.cutout === state.cutoutMode);
  });
}

function syncMediumButtons() {
  dom.mediumButtons.forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.medium === state.mediumMode);
  });
}

function syncAllControlDisplays() {
  syncCutoutButtons();
  syncMediumButtons();
  updateMediumBadge();
  dom.toggleBottomMelt.checked = state.bottomMelt;

  dom.sliderDotSize.value = state.dotSize;
  dom.valDotSize.textContent = `${state.dotSize}px`;

  dom.sliderMisreg.value = state.misreg;
  dom.valMisreg.textContent = `${state.misreg}%`;

  dom.sliderGrain.value = state.grain;
  dom.valGrain.textContent = `${state.grain}%`;

  dom.sliderContrast.value = state.contrast;
  dom.valContrast.textContent = `${state.contrast}%`;

  dom.sliderExposure.value = state.exposure;
  dom.valExposure.textContent = state.exposure > 0 ? `+${state.exposure}` : `${state.exposure}`;

  dom.sliderDetail.value = state.detail;
  dom.valDetail.textContent = `${state.detail}%`;

  dom.sliderScale.value = state.subjectScale;
  dom.valScale.textContent = `${state.subjectScale}%`;
}

function bindEvents() {
  dom.sampleButtons.forEach((btn) => {
    btn.addEventListener("click", () => loadSample(btn.dataset.sample));
  });

  dom.fileInput.addEventListener("change", (e) => {
    if (e.target.files?.[0]) handleUserFile(e.target.files[0]);
    e.target.value = "";
  });

  ["dragenter", "dragover"].forEach((ev) => {
    dom.uploadDropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      dom.uploadDropzone.classList.add("is-dragover");
    });
  });

  ["dragleave", "drop"].forEach((ev) => {
    dom.uploadDropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      dom.uploadDropzone.classList.remove("is-dragover");
    });
  });

  dom.uploadDropzone.addEventListener("drop", (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) handleUserFile(file);
  });

  dom.uploadDropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      dom.fileInput.click();
    }
  });

  window.addEventListener("paste", (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) handleUserFile(file);
        break;
      }
    }
  });

  dom.cutoutButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      const mode = btn.dataset.cutout;
      state.cutoutMode = mode;
      syncCutoutButtons();
      if (mode === "neural" && state.sourceImage) {
        const id = state.sourceId;
        const bmp = await runLocalNeuralCutout(state.sourceImage, id);
        if (bmp && state.sourceId === id) {
          scheduleRender(true);
          setStatus("Local AI background removal complete.");
        }
      } else if (state.smartBitmap) {
        state.fgBounds = measureForegroundBounds(state.smartBitmap);
        state.bottomMelt = state.touchesBottom;
        dom.toggleBottomMelt.checked = state.bottomMelt;
        scheduleRender(true);
        setStatus("Switched to Smart Cutout.");
      }
    });
  });

  dom.mediumButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mediumMode = btn.dataset.medium;
      syncMediumButtons();
      updateMediumBadge();
      scheduleRender(true);
    });
  });

  dom.toggleBottomMelt.addEventListener("change", (e) => {
    state.bottomMelt = e.target.checked;
    scheduleRender(true);
  });

  dom.sliderDotSize.addEventListener("input", (e) => {
    state.dotSize = Number(e.target.value);
    dom.valDotSize.textContent = `${state.dotSize}px`;
    scheduleRender(false);
  });

  dom.sliderMisreg.addEventListener("input", (e) => {
    state.misreg = Number(e.target.value);
    dom.valMisreg.textContent = `${state.misreg}%`;
    scheduleRender(false);
  });

  dom.sliderGrain.addEventListener("input", (e) => {
    state.grain = Number(e.target.value);
    dom.valGrain.textContent = `${state.grain}%`;
    scheduleRender(false);
  });

  dom.sliderContrast.addEventListener("input", (e) => {
    state.contrast = Number(e.target.value);
    dom.valContrast.textContent = `${state.contrast}%`;
    scheduleRender(false);
  });

  dom.sliderExposure.addEventListener("input", (e) => {
    state.exposure = Number(e.target.value);
    dom.valExposure.textContent = state.exposure > 0 ? `+${state.exposure}` : `${state.exposure}`;
    scheduleRender(false);
  });

  dom.sliderDetail.addEventListener("input", (e) => {
    state.detail = Number(e.target.value);
    dom.valDetail.textContent = `${state.detail}%`;
    scheduleRender(false);
  });

  dom.sliderScale.addEventListener("input", (e) => {
    state.subjectScale = Number(e.target.value);
    dom.valScale.textContent = `${state.subjectScale}%`;
    scheduleRender(false);
  });

  dom.btnToggleCrop.addEventListener("click", () => {
    state.isCircleCrop = !state.isCircleCrop;
    dom.artboardFrame.classList.toggle("is-circle-crop", state.isCircleCrop);
    dom.btnToggleCrop.classList.toggle("is-active", state.isCircleCrop);
    dom.btnToggleCrop.setAttribute("aria-pressed", String(state.isCircleCrop));
  });

  const startCompare = () => {
    state.isComparing = true;
    dom.artboardFrame.classList.add("is-comparing");
    dom.btnCompare.classList.add("is-active");
    scheduleRender(true);
  };
  const endCompare = () => {
    if (!state.isComparing) return;
    state.isComparing = false;
    dom.artboardFrame.classList.remove("is-comparing");
    dom.btnCompare.classList.remove("is-active");
    scheduleRender(true);
  };
  dom.btnCompare.addEventListener("pointerdown", startCompare);
  dom.btnCompare.addEventListener("pointerup", endCompare);
  dom.btnCompare.addEventListener("pointerleave", endCompare);
  dom.btnCompare.addEventListener("pointercancel", endCompare);
  dom.btnCompare.addEventListener("keydown", (e) => {
    if (e.key === " " || e.key === "Enter") startCompare();
  });
  dom.btnCompare.addEventListener("keyup", endCompare);

  dom.btnResetFraming.addEventListener("click", () => {
    state.panX = 0;
    state.panY = 0;
    state.subjectScale = DEFAULT_SETTINGS.subjectScale;
    dom.sliderScale.value = state.subjectScale;
    dom.valScale.textContent = `${state.subjectScale}%`;
    scheduleRender(true);
    setStatus("Subject re-centered in frame.");
  });

  // Canvas pointer dragging for subject framing adjustments
  dom.canvas.addEventListener("pointerdown", (e) => {
    state.isDragging = true;
    state.dragStartX = e.clientX;
    state.dragStartY = e.clientY;
    state.dragInitialPanX = state.panX;
    state.dragInitialPanY = state.panY;
    dom.canvas.setPointerCapture(e.pointerId);
    dom.canvas.classList.add("is-dragging");
  });

  dom.canvas.addEventListener("pointermove", (e) => {
    if (!state.isDragging) return;
    const rect = dom.canvas.getBoundingClientRect();
    const dxNorm = (e.clientX - state.dragStartX) / rect.width;
    const dyNorm = (e.clientY - state.dragStartY) / rect.height;
    state.panX = clamp(state.dragInitialPanX + dxNorm, -0.35, 0.35);
    state.panY = clamp(state.dragInitialPanY + dyNorm, -0.35, 0.35);
    scheduleRender(false);
  });

  const endDrag = () => {
    if (!state.isDragging) return;
    state.isDragging = false;
    dom.canvas.classList.remove("is-dragging");
    scheduleRender(true);
  };
  dom.canvas.addEventListener("pointerup", endDrag);
  dom.canvas.addEventListener("pointercancel", endDrag);

  dom.btnDownload.addEventListener("click", () => {
    renderRisograph(offscreenExport, OUTPUT_SIZE);
    offscreenExport.toBlob((blob) => {
      if (!blob) {
        setStatus("Could not generate PNG file.", true);
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const cleanName = state.sourceName.replace(/\.[^.]+$/, "").replace(/[^a-z0-9_-]/gi, "-").toLowerCase();
      a.download = `risograph-pfp-${cleanName || "print"}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setStatus("Downloaded 1024×1024 Risograph Print PNG.");
    }, "image/png");
  });

  dom.btnCopyImage.addEventListener("click", async () => {
    renderRisograph(offscreenExport, OUTPUT_SIZE);
    try {
      const blob = await new Promise((res) => offscreenExport.toBlob(res, "image/png"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setStatus("Copied 1024×1024 Risograph PNG to clipboard.");
    } catch {
      setStatus("Clipboard image copy blocked by browser — use Download PNG.", true);
    }
  });

  dom.btnResetAll.addEventListener("click", () => {
    Object.assign(state, DEFAULT_SETTINGS);
    state.bottomMelt = state.touchesBottom;
    syncAllControlDisplays();
    scheduleRender(true);
    setStatus("Reset all risograph ink & framing controls.");
  });

  dom.btnCopyPrompt.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(dom.campaignPromptText.textContent.trim());
      setStatus("Copied Risograph Print specification prompt.");
    } catch {
      setStatus("Could not access clipboard.", true);
    }
  });
}

// --------------------------------------------------------------------------
// 10. Boot
// --------------------------------------------------------------------------
function init() {
  syncAllControlDisplays();
  bindEvents();
  loadSample("cartoon");
}

init();
