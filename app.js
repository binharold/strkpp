/* ==========================================================================
   STRK // PFP — Post-Quantum, AI-Ready Client-Side Rendering Engine
   100% local Canvas2D processing (plus optional local WASM neural cutout).
   ========================================================================== */

const OUTPUT_SIZE = 1024;
const DRAG_SIZE = 512;
const STIPPLE_TILE = 512;

// Exact official Starknet white emblem path (wave, four-point star, dot)
// Extracted from starknet.svg (viewBox inner geometry: x ~ 4.6..18.93, y ~ 7.0..16.91)
const STARKNET_MARK_D =
  "M18.932 9.48039C18.6264 8.70956 18.0586 8.06053 17.2963 7.58173C16.5388 7.10821 15.4864 6.86655 14.4438 7.07256C13.9287 7.17219 13.4296 7.36398 12.9917 7.6194C12.5557 7.87383 12.1651 8.18004 11.8268 8.50863C11.658 8.67342 11.5048 8.84536 11.3525 9.01829L10.9579 9.52138L10.3484 10.3313C10.303 10.3922 10.2571 10.4539 10.2112 10.5159C9.47165 11.5132 8.65413 12.6156 7.36159 12.9563C6.31076 13.2332 5.72378 13.1031 5.1263 12.9707C4.95734 12.9334 4.78754 12.8957 4.60618 12.8672C4.87854 13.6228 5.28871 14.2904 5.81529 14.9009C6.34806 15.5006 7.01332 16.0473 7.86794 16.4069C8.71019 16.7744 9.7687 16.9063 10.7584 16.7073C11.7507 16.5162 12.6215 16.057 13.3254 15.526C14.0311 14.9895 14.6021 14.3784 15.0834 13.7431C15.2162 13.5675 15.2865 13.4693 15.3827 13.3321L15.6484 12.9384C15.7412 12.8161 15.8299 12.6852 15.9182 12.5547C16.0057 12.4254 16.0931 12.2966 16.184 12.1765L16.2394 12.0984C16.579 11.6193 16.917 11.1425 17.3065 10.7015C17.5131 10.4656 17.731 10.2401 17.9881 10.0233C18.1166 9.91752 18.2553 9.81391 18.4087 9.72064C18.5646 9.62002 18.7292 9.54127 18.932 9.48039ZM8.25214 9.19342L8.02999 9.87983C7.99925 9.97478 7.86456 9.97365 7.8354 9.87825L7.62354 9.18879C7.5805 9.04866 7.47184 8.93823 7.3325 8.89305L6.64586 8.67088C6.55091 8.64019 6.55194 8.50574 6.64742 8.47636L7.33714 8.2645C7.47726 8.22139 7.58747 8.11276 7.63261 7.97344L7.85475 7.28706C7.88549 7.19207 8.02017 7.1931 8.04933 7.28832L8.26118 7.97807C8.30425 8.1182 8.41288 8.22836 8.55224 8.27354L9.23884 8.49571C9.33357 8.5264 9.33281 8.66107 9.23732 8.69023L8.54756 8.90236C8.40749 8.9452 8.29729 9.05383 8.25214 9.19342ZM16.566 16.9099C15.9999 16.9099 15.5407 16.4508 15.5407 15.8846C15.5407 15.3185 15.9999 14.8592 16.566 14.8592C17.1322 14.8592 17.5908 15.3185 17.5908 15.8846C17.5908 16.4508 17.1322 16.9099 16.566 16.9099Z";

const STARKNET_PATH = new Path2D(STARKNET_MARK_D);
const MARK_CENTER_X = 11.77;
const MARK_CENTER_Y = 11.955;
const MARK_SPAN = 14.33;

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
  lightAngle: -38,
  rimStrength: 64,
  stipple: 65,
  exposure: 4,
  subjectScale: 74,
  panX: 0,
  panY: 0,
  showEmblem: true,
  emblemSize: 9.5,
  emblemX: 0.77,
  emblemY: 0.23,
};

// --------------------------------------------------------------------------
// 1. Precomputed 1024-entry Campaign Color LUT (#272727 -> #FFF4CC)
// --------------------------------------------------------------------------
function buildCampaignLUT() {
  const stops = [
    [0.0, 39, 39, 39],     // #272727 Matte Charcoal
    [0.13, 43, 31, 61],    // #2B1F3D Deep Shadow Violet
    [0.28, 75, 30, 120],   // #4B1E78 Deep Violet
    [0.45, 142, 36, 141],  // #8E248D Violet-Magenta
    [0.60, 206, 43, 118],  // #CE2B76 Magenta
    [0.73, 236, 75, 78],   // #EC4B4E Hot Coral
    [0.85, 249, 127, 41],  // #F97F29 Orange
    [0.93, 253, 193, 104], // #FDC168 Warm Highlight Gold
    [1.0, 255, 244, 204],  // #FFF4CC Pale Buttery Ivory
  ];

  const lut = new Uint8Array(1024 * 3);
  for (let i = 0; i < 1024; i++) {
    const t = i / 1023;
    let s0 = stops[0];
    let s1 = stops[stops.length - 1];
    for (let k = 0; k < stops.length - 1; k++) {
      if (t >= stops[k][0] && t <= stops[k + 1][0]) {
        s0 = stops[k];
        s1 = stops[k + 1];
        break;
      }
    }
    const span = Math.max(1e-6, s1[0] - s0[0]);
    const f = (t - s0[0]) / span;
    const smoothF = f * f * (3 - 2 * f);
    lut[i * 3] = Math.round(s0[1] + (s1[1] - s0[1]) * smoothF);
    lut[i * 3 + 1] = Math.round(s0[2] + (s1[2] - s0[2]) * smoothF);
    lut[i * 3 + 2] = Math.round(s0[3] + (s1[3] - s0[3]) * smoothF);
  }
  return lut;
}

const CAMPAIGN_LUT = buildCampaignLUT();

// --------------------------------------------------------------------------
// 2. Precomputed Coarse Irregular Cellular Stipple Field (512x512)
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

function buildCellularLayer(gridCount, seed) {
  const rand = mulberry32(seed);
  const totalCells = gridCount * gridCount;
  const ptsX = new Float32Array(totalCells);
  const ptsY = new Float32Array(totalCells);
  const cellBias = new Float32Array(totalCells);
  const cellSize = STIPPLE_TILE / gridCount;

  for (let cy = 0; cy < gridCount; cy++) {
    for (let cx = 0; cx < gridCount; cx++) {
      const idx = cy * gridCount + cx;
      ptsX[idx] = (cx + 0.14 + rand() * 0.72) * cellSize;
      ptsY[idx] = (cy + 0.14 + rand() * 0.72) * cellSize;
      cellBias[idx] = (rand() - 0.5) * 0.42;
    }
  }

  const out = new Float32Array(STIPPLE_TILE * STIPPLE_TILE);
  for (let y = 0; y < STIPPLE_TILE; y++) {
    const cyBase = Math.floor(y / cellSize);
    for (let x = 0; x < STIPPLE_TILE; x++) {
      const cxBase = Math.floor(x / cellSize);
      let minD2 = 1e9;
      let nearestBias = 0;

      for (let dy = -1; dy <= 1; dy++) {
        let ncy = cyBase + dy;
        let wrapY = 0;
        if (ncy < 0) {
          ncy += gridCount;
          wrapY = -STIPPLE_TILE;
        } else if (ncy >= gridCount) {
          ncy -= gridCount;
          wrapY = STIPPLE_TILE;
        }

        for (let dx = -1; dx <= 1; dx++) {
          let ncx = cxBase + dx;
          let wrapX = 0;
          if (ncx < 0) {
            ncx += gridCount;
            wrapX = -STIPPLE_TILE;
          } else if (ncx >= gridCount) {
            ncx -= gridCount;
            wrapX = STIPPLE_TILE;
          }

          const cIdx = ncy * gridCount + ncx;
          const px = ptsX[cIdx] + wrapX;
          const py = ptsY[cIdx] + wrapY;
          const distX = x - px;
          const distY = y - py;
          const d2 = distX * distX + distY * distY;
          if (d2 < minD2) {
            minD2 = d2;
            nearestBias = cellBias[cIdx];
          }
        }
      }

      const normDist = Math.sqrt(minD2) / (cellSize * 0.65);
      // Organic dot core (high inside dot, low in gaps) + cell variation
      const v = 1 - Math.min(1, normDist) + nearestBias;
      out[y * STIPPLE_TILE + x] = Math.max(0, Math.min(1, v));
    }
  }
  return out;
}

function buildCoarseStippleField() {
  const coarse = buildCellularLayer(58, 20261201);
  const medium = buildCellularLayer(108, 20261207);
  const rand = mulberry32(99173);
  const field = new Float32Array(STIPPLE_TILE * STIPPLE_TILE);
  for (let i = 0; i < field.length; i++) {
    const micro = (rand() - 0.5) * 0.14;
    const blended = coarse[i] * 0.58 + medium[i] * 0.42 + micro;
    field[i] = Math.max(0, Math.min(1, blended));
  }
  return field;
}

const STIPPLE_FIELD = buildCoarseStippleField();

// --------------------------------------------------------------------------
// 3. Application State & DOM Handles
// --------------------------------------------------------------------------
const state = {
  ...DEFAULT_SETTINGS,
  sourceId: 0,
  sourceName: "cartoon",
  sourceImage: null,
  detectedMedium: "cartoon",
  hasAlphaBackground: false,
  touchesBottom: true,
  smartBitmap: null,
  neuralBitmap: null,
  neuralPromise: null,
  neuralFailed: false,
  isCircleCrop: false,
  isComparing: false,
  activeEmblemHit: { cx: 0, cy: 0, r: 0 },
  dragTarget: null, // 'emblem' | 'subject' | null
  dragStartX: 0,
  dragStartY: 0,
  dragInitialPanX: 0,
  dragInitialPanY: 0,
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

  sliderLightAngle: document.getElementById("slider-light-angle"),
  valLightAngle: document.getElementById("val-light-angle"),
  angleChips: Array.from(document.querySelectorAll(".chip-btn[data-angle]")),

  sliderRimStrength: document.getElementById("slider-rim-strength"),
  valRimStrength: document.getElementById("val-rim-strength"),
  sliderStipple: document.getElementById("slider-stipple"),
  valStipple: document.getElementById("val-stipple"),
  sliderExposure: document.getElementById("slider-exposure"),
  valExposure: document.getElementById("val-exposure"),
  sliderScale: document.getElementById("slider-scale"),
  valScale: document.getElementById("val-scale"),

  toggleEmblem: document.getElementById("toggle-emblem"),
  sliderEmblemSize: document.getElementById("slider-emblem-size"),
  valEmblemSize: document.getElementById("val-emblem-size"),
  btnAutoEmblem: document.getElementById("btn-auto-emblem"),

  btnDownload: document.getElementById("btn-download"),
  btnCopyImage: document.getElementById("btn-copy-image"),
  btnResetAll: document.getElementById("btn-reset-all"),
  statusLine: document.getElementById("status-line"),
  btnCopyPrompt: document.getElementById("btn-copy-prompt"),
  campaignPromptText: document.getElementById("campaign-prompt-text"),
};

// Reusable offscreen buffers
const offscreenRaw = document.createElement("canvas");
const offscreenWork = document.createElement("canvas");
const offscreenExport = document.createElement("canvas");
offscreenExport.width = OUTPUT_SIZE;
offscreenExport.height = OUTPUT_SIZE;

// --------------------------------------------------------------------------
// 4. Helper Utilities
// --------------------------------------------------------------------------
function setStatus(message, isError = false) {
  dom.statusLine.textContent = message;
  dom.statusLine.classList.toggle("is-error", isError);
}

function showProcessing(show, text = "Isolating silhouette locally…") {
  dom.processingText.textContent = text;
  dom.processingOverlay.hidden = !show;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function getEffectiveMedium() {
  return state.mediumMode === "auto" ? state.detectedMedium : state.mediumMode;
}

function updateMediumBadge() {
  const detectedUpper = state.detectedMedium.toUpperCase();
  if (state.mediumMode === "auto") {
    dom.detectedMediumBadge.textContent = `AUTO · ${detectedUpper}`;
  } else {
    dom.detectedMediumBadge.textContent = `MODE · ${state.mediumMode.toUpperCase()}`;
  }
}

// --------------------------------------------------------------------------
// 5. Auto Medium Analysis & Smart Border Flood-Fill Isolation
// --------------------------------------------------------------------------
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

  // 1) Detect existing alpha perimeter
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

  // 2) Detect medium: pixel vs symbol vs cartoon vs photo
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

      const r1 = data[idx + 4];
      const g1 = data[idx + 5];
      const b1 = data[idx + 6];
      const d1 = Math.abs(r - r1) + Math.abs(g - g1) + Math.abs(b - b1);

      const rDown = data[((y + 1) * w + x) * 4];
      const gDown = data[((y + 1) * w + x) * 4 + 1];
      const bDown = data[((y + 1) * w + x) * 4 + 2];
      const dDown = Math.abs(r - rDown) + Math.abs(g - gDown) + Math.abs(b - bDown);

      if (d1 <= 14 && dDown <= 14) flatCount++;
      const lum = (r + g + b) / 765;
      if (lum < 0.22 && (d1 > 65 || dDown > 65)) inkEdgeCount++;

      // Pixel blockiness test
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

  // 3) Isolate background when alpha is not already transparent
  if (!hasExistingAlpha) {
    // Collect perimeter seed samples (top row + upper 75% of left & right edges)
    const borderSamples = [];
    const maxBorderY = Math.floor(h * 0.78);
    for (let x = 0; x < w; x += 2) {
      borderSamples.push(x);
    }
    for (let y = 2; y < maxBorderY; y += 2) {
      borderSamples.push(y * w);
      borderSamples.push(y * w + (w - 1));
    }

    // Median corner / border RGB estimation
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

    // Measure border spread (MAD)
    let madSum = 0;
    for (let i = 0; i < borderSamples.length; i++) {
      const p = borderSamples[i] * 4;
      madSum +=
        Math.abs(data[p] - bgR) +
        Math.abs(data[p + 1] - bgG) +
        Math.abs(data[p + 2] - bgB);
    }
    const borderMad = madSum / (borderSamples.length * 3);
    const isUniformBorder = borderMad < 18;

    if (isUniformBorder) {
      const tol = clamp(24 + borderMad * 1.4, 22, 46);
      const tolSq = tol * tol * 3;
      const visited = new Uint8Array(w * h);
      const isBg = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let head = 0;
      let tail = 0;

      // Seed top & side perimeter pixels close to bg color
      const trySeed = (pIdx) => {
        if (visited[pIdx]) return;
        const o = pIdx * 4;
        const dr = data[o] - bgR;
        const dg = data[o + 1] - bgG;
        const db = data[o + 2] - bgB;
        if (dr * dr + dg * dg + db * db <= tolSq * 1.35) {
          visited[pIdx] = 1;
          isBg[pIdx] = 1;
          queue[tail++] = pIdx;
        }
      };

      for (let x = 0; x < w; x++) {
        trySeed(x);
        trySeed((h - 1) * w + x);
      }
      for (let y = 0; y < h; y++) {
        trySeed(y * w);
        trySeed(y * w + (w - 1));
      }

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

          if (distBgSq <= tolSq && distStepSq <= 26 * 26 * 3) {
            visited[n] = 1;
            isBg[n] = 1;
            queue[tail++] = n;
          }
        }
      }

      const removedRatio = tail / (w * h);
      if (removedRatio > 0.08 && removedRatio < 0.94) {
        // Apply clean cutout (binary crisp for pixel art, 1px feathered edge for others)
        if (detectedMedium === "pixel") {
          for (let i = 0; i < w * h; i++) {
            if (isBg[i]) data[i * 4 + 3] = 0;
          }
        } else {
          // 1-pass soft edge feather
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
                  data[i * 4 + 3] = Math.round(255 * (1 - bgNeighbors * 0.17));
                }
              }
            }
          }
        }
      } else {
        applySoftVignetteAlpha(data, w, h);
      }
    } else {
      // Complex scene background: apply smooth studio circular falloff
      applySoftVignetteAlpha(data, w, h);
    }
  }

  // Check if subject touches bottom edge of canvas (for portrait bust bottom melt)
  let bottomOpaque = 0;
  const checkRow = h - 3;
  for (let x = Math.floor(w * 0.2); x < Math.floor(w * 0.8); x++) {
    if (data[(checkRow * w + x) * 4 + 3] > 60) bottomOpaque++;
  }
  state.touchesBottom = bottomOpaque > w * 0.08;

  ctx.putImageData(imgData, 0, 0);
  return tempCanvas;
}

function applySoftVignetteAlpha(data, w, h) {
  const cx = w * 0.5;
  const cy = h * 0.48;
  const maxR = Math.min(w, h) * 0.49;
  for (let y = 0; y < h; y++) {
    const dy = (y - cy) / maxR;
    for (let x = 0; x < w; x++) {
      const dx = (x - cx) / maxR;
      const r = Math.hypot(dx, dy);
      const falloff = 1 - smoothstep(0.62, 0.99, r);
      const idx = (y * w + x) * 4 + 3;
      data[idx] = Math.round(data[idx] * falloff);
    }
  }
}

// --------------------------------------------------------------------------
// 6. Optional Local In-Browser Neural Cutout (@imgly/background-removal)
// --------------------------------------------------------------------------
async function runLocalNeuralCutout(img, sourceId) {
  if (state.neuralBitmap && state.neuralSourceId === sourceId) {
    return state.neuralBitmap;
  }

  showProcessing(true, "Loading local neural segmentation…");
  try {
    const mod = await import("https://esm.sh/@imgly/background-removal@1.5.5");
    const removeBackground = mod.removeBackground || mod.default;
    if (typeof removeBackground !== "function") {
      throw new Error("Local segmentation module unavailable");
    }

    // Draw image to blob first for clean input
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
          showProcessing(true, `Isolating silhouette locally… ${pct}%`);
        }
      },
    });

    const bitmap = await createImageBitmap(resultBlob);
    if (state.sourceId === sourceId) {
      state.neuralBitmap = bitmap;
      state.neuralSourceId = sourceId;
      state.neuralFailed = false;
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
// 7. Subject Framing Geometry & Clear-Area Auto-Emblem Placement
// --------------------------------------------------------------------------
function computeSubjectBox(N, srcW, srcH) {
  const scaleFactor = state.subjectScale / 100;
  const maxBox = N * scaleFactor;
  const aspect = srcW / Math.max(1, srcH);
  let dw, dh;
  if (aspect >= 1) {
    dw = maxBox;
    dh = maxBox / aspect;
  } else {
    dh = maxBox;
    dw = maxBox * aspect;
  }
  const dx = (N - dw) * 0.5 + state.panX * N;
  const dy = (N - dh) * 0.5 + state.panY * N;
  return { dx, dy, dw, dh };
}

function autoPlaceEmblem() {
  const activeSubject = getActiveSubjectLayer();
  if (!activeSubject) return;

  const probeSize = 256;
  const probeCanvas = document.createElement("canvas");
  probeCanvas.width = probeSize;
  probeCanvas.height = probeSize;
  const pCtx = probeCanvas.getContext("2d", { willReadFrequently: true });
  pCtx.clearRect(0, 0, probeSize, probeSize);

  const srcW = activeSubject.width || activeSubject.naturalWidth;
  const srcH = activeSubject.height || activeSubject.naturalHeight;
  const { dx, dy, dw, dh } = computeSubjectBox(probeSize, srcW, srcH);
  pCtx.drawImage(activeSubject, dx, dy, dw, dh);

  const alphaData = pCtx.getImageData(0, 0, probeSize, probeSize).data;
  const emblemR = (state.emblemSize / 100) * probeSize * 0.58;
  const padR = emblemR * 1.45;

  // Candidate angles (upper-right, upper-left, lower-left, lower-right, etc.)
  const anglesDeg = [-45, -135, -30, -150, 42, 138, -60, -120, 25, 155, -15, -165];
  const radii = [0.34, 0.37, 0.30];

  let bestScore = Infinity;
  let bestX = 0.76;
  let bestY = 0.24;

  for (let rIdx = 0; rIdx < radii.length; rIdx++) {
    const rad = radii[rIdx] * probeSize;
    for (let aIdx = 0; aIdx < anglesDeg.length; aIdx++) {
      const a = (anglesDeg[aIdx] * Math.PI) / 180;
      const cx = probeSize * 0.5 + Math.cos(a) * rad;
      const cy = probeSize * 0.5 + Math.sin(a) * rad;

      // Ensure emblem fits comfortably inside circular crop
      const distFromCenter = Math.hypot(cx - probeSize * 0.5, cy - probeSize * 0.5);
      if (distFromCenter + emblemR * 1.25 > probeSize * 0.485) continue;

      let overlap = 0;
      let samples = 0;
      const x0 = Math.max(0, Math.floor(cx - padR));
      const x1 = Math.min(probeSize - 1, Math.ceil(cx + padR));
      const y0 = Math.max(0, Math.floor(cy - padR));
      const y1 = Math.min(probeSize - 1, Math.ceil(cy + padR));

      for (let py = y0; py <= y1; py += 2) {
        for (let px = x0; px <= x1; px += 2) {
          if ((px - cx) * (px - cx) + (py - cy) * (py - cy) <= padR * padR) {
            samples++;
            const aVal = alphaData[(py * probeSize + px) * 4 + 3] / 255;
            overlap += aVal * aVal;
          }
        }
      }

      // Slight preference for upper corners (natural quiet charcoal space)
      const upperBias = anglesDeg[aIdx] < 0 ? 0 : 0.04;
      const score = (samples > 0 ? overlap / samples : 1) + upperBias + rIdx * 0.015;
      if (score < bestScore) {
        bestScore = score;
        bestX = cx / probeSize;
        bestY = cy / probeSize;
      }
    }
  }

  state.emblemX = bestX;
  state.emblemY = bestY;
}

function getActiveSubjectLayer() {
  if (!state.sourceImage) return null;
  if (state.cutoutMode === "neural" && state.neuralBitmap) {
    return state.neuralBitmap;
  }
  if (state.cutoutMode === "vignette") {
    return state.sourceImage;
  }
  return state.smartBitmap || state.sourceImage;
}

// --------------------------------------------------------------------------
// 8. Core Post-Quantum Canvas Renderer
// --------------------------------------------------------------------------
function renderPFP(targetCanvas, N) {
  if (!state.sourceImage) return;

  targetCanvas.width = N;
  targetCanvas.height = N;
  const ctx = targetCanvas.getContext("2d");

  const srcImg = state.sourceImage;
  const rawW = srcImg.naturalWidth || srcImg.width;
  const rawH = srcImg.naturalHeight || srcImg.height;
  const { dx, dy, dw, dh } = computeSubjectBox(N, rawW, rawH);

  // If user is holding "Compare Original"
  if (state.isComparing && targetCanvas === dom.canvas) {
    ctx.fillStyle = "#272727";
    ctx.fillRect(0, 0, N, N);
    ctx.imageSmoothingEnabled = getEffectiveMedium() !== "pixel";
    ctx.drawImage(srcImg, dx, dy, dw, dh);
    updateSmallPreviews(targetCanvas);
    return;
  }

  const medium = getEffectiveMedium();
  const subjectLayer = getActiveSubjectLayer();
  if (!subjectLayer) return;

  // Prepare working subject buffer at size N
  offscreenWork.width = N;
  offscreenWork.height = N;
  const wCtx = offscreenWork.getContext("2d", { willReadFrequently: true });
  wCtx.clearRect(0, 0, N, N);

  let virtualPixelSize = 0;
  if (medium === "pixel") {
    // Preserve chunky authentic pixel grid
    const gridN = 80;
    const gridCanvas = document.createElement("canvas");
    gridCanvas.width = gridN;
    gridCanvas.height = gridN;
    const gCtx = gridCanvas.getContext("2d");
    gCtx.imageSmoothingEnabled = false;
    const subBox = computeSubjectBox(gridN, rawW, rawH);
    gCtx.drawImage(subjectLayer, subBox.dx, subBox.dy, subBox.dw, subBox.dh);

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

  // Apply vignette fade if Shadow Merge mode is chosen
  if (state.cutoutMode === "vignette") {
    applySoftVignetteAlpha(srcPx, N, N);
  }

  // Optional bottom portrait bust melt into #272727
  if (state.bottomMelt && state.touchesBottom && medium !== "symbol") {
    const meltStartY = dy + dh * 0.84;
    const meltEndY = dy + dh - 2;
    const y0 = Math.max(0, Math.floor(meltStartY));
    const y1 = Math.min(N - 1, Math.ceil(dy + dh) + 2);
    for (let y = y0; y <= y1; y++) {
      const f = 1 - smoothstep(meltStartY, meltEndY, y);
      for (let x = 0; x < N; x++) {
        const aIdx = (y * N + x) * 4 + 3;
        srcPx[aIdx] = Math.round(srcPx[aIdx] * f);
      }
    }
  }

  // Compute raw perceptual luminance & foreground 2%..98% histogram normalization
  const rawLum = new Float32Array(len);
  const alphaArr = new Float32Array(len);
  const hist = new Uint32Array(256);
  let fgCount = 0;

  for (let i = 0; i < len; i++) {
    const o = i * 4;
    const a = srcPx[o + 3] / 255;
    alphaArr[i] = a;
    if (a > 0.04) {
      const l = (0.299 * srcPx[o] + 0.587 * srcPx[o + 1] + 0.114 * srcPx[o + 2]) / 255;
      rawLum[i] = l;
      if (a > 0.25) {
        hist[Math.min(255, Math.max(0, Math.round(l * 255)))]++;
        fgCount++;
      }
    }
  }

  let pLow = 0.04;
  let pHigh = 0.96;
  if (fgCount > 64) {
    const lowTarget = Math.floor(fgCount * 0.02);
    const highTarget = Math.floor(fgCount * 0.985);
    let acc = 0;
    for (let b = 0; b < 256; b++) {
      acc += hist[b];
      if (acc >= lowTarget) {
        pLow = b / 255;
        break;
      }
    }
    acc = 0;
    for (let b = 0; b < 256; b++) {
      acc += hist[b];
      if (acc >= highTarget) {
        pHigh = b / 255;
        break;
      }
    }
  }
  const lumSpan = Math.max(0.24, pHigh - pLow);

  // Normalized luminance + separable 5x5 blur for crisp-detail protection
  const normLum = new Float32Array(len);
  const lightRad = (state.lightAngle * Math.PI) / 180;
  const lx = Math.cos(lightRad);
  const ly = Math.sin(lightRad);
  const expShift = state.exposure / 100;

  for (let y = 0; y < N; y++) {
    const ny = (y - N * 0.5) / (N * 0.45);
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      if (alphaArr[i] <= 0.02) continue;
      let nl = clamp((rawLum[i] - pLow) / lumSpan, 0, 1);

      // For flat vector symbols, blend directional illumination gradient so light flows across faces
      if (medium === "symbol") {
        const nx = (x - N * 0.5) / (N * 0.45);
        const dirGrad = clamp(0.5 + 0.45 * (nx * lx + ny * ly), 0.1, 0.95);
        nl = nl * 0.6 + dirGrad * 0.4;
      }

      // Smooth midtone curve + exposure adjustment
      nl = clamp(Math.pow(nl, 0.92 - expShift * 0.55) + expShift * 0.14, 0, 1);
      normLum[i] = nl;
    }
  }

  // Fast separable 5-tap blur on normLum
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
        (blurH[i - 2 * N] + blurH[i - N] + blurH[i] + blurH[i + N] + blurH[i + 2 * N]) *
        0.2;
    }
  }

  // Build final output pixels
  const outImg = ctx.createImageData(N, N);
  const outPx = outImg.data;
  const rimAmt = state.rimStrength / 100;
  const stippleAmtGlobal = state.stipple / 100;
  const bandCount = 8;
  const halfN = N * 0.5;
  const normScale = 1 / Math.max(1, dw * 0.42);
  const subCx = dx + dw * 0.5;
  const subCy = dy + dh * 0.46;

  for (let y = 0; y < N; y++) {
    const syBase =
      medium === "pixel" && virtualPixelSize > 1
        ? Math.floor(y / virtualPixelSize) * virtualPixelSize
        : y;
    const stippleY = Math.floor((syBase / N) * STIPPLE_TILE) % STIPPLE_TILE;
    const row = y * N;
    const relY = (y - subCy) * normScale;

    for (let x = 0; x < N; x++) {
      const i = row + x;
      const o = i * 4;
      const a = alphaArr[i];

      if (a <= 0.02 || x < 1 || x >= N - 1 || y < 1 || y >= N - 1) {
        outPx[o] = 39;
        outPx[o + 1] = 39;
        outPx[o + 2] = 39;
        outPx[o + 3] = 255;
        continue;
      }

      // 3x3 Sobel on alpha (for outward silhouette normal) & luminance (for internal ridges)
      const aTL = alphaArr[i - N - 1],
        aTC = alphaArr[i - N],
        aTR = alphaArr[i - N + 1],
        aML = alphaArr[i - 1],
        aMR = alphaArr[i + 1],
        aBL = alphaArr[i + N - 1],
        aBC = alphaArr[i + N],
        aBR = alphaArr[i + N + 1];

      const gxA = aTR + 2 * aMR + aBR - (aTL + 2 * aML + aBL);
      const gyA = aBL + 2 * aBC + aBR - (aTL + 2 * aTC + aTR);
      // Outward silhouette normal
      const outNx = -gxA;
      const outNy = -gyA;
      const edgeSilMag = Math.hypot(outNx, outNy);

      const lTL = normLum[i - N - 1],
        lTC = normLum[i - N],
        lTR = normLum[i - N + 1],
        lML = normLum[i - 1],
        lMR = normLum[i + 1],
        lBL = normLum[i + N - 1],
        lBC = normLum[i + N],
        lBR = normLum[i + N + 1];

      const gxL = lTR + 2 * lMR + lBR - (lTL + 2 * lML + lBL);
      const gyL = lBL + 2 * lBC + lBR - (lTL + 2 * lTC + lTR);
      const lumGradMag = Math.hypot(gxL, gyL);

      // Directional defining contour alignment
      const relX = (x - subCx) * normScale;
      const hemi = smoothstep(-0.35, 0.72, relX * lx + relY * ly);

      // Silhouette rim alignment + internal ridge alignment toward lightAngle
      const silAlign = edgeSilMag > 0.05 ? Math.max(0, (outNx * lx + outNy * ly) / edgeSilMag) : 0;
      const ridgeAlign = lumGradMag > 0.06 ? Math.max(0, (gxL * lx + gyL * ly) / lumGradMag) : 0;

      const rimBoost =
        rimAmt *
        hemi *
        (Math.min(1, edgeSilMag * 0.85) * silAlign * 0.56 +
          Math.min(1, lumGradMag * 0.9) * ridgeAlign * 0.42);

      // Base campaign tone + defining contour catchlight
      let tone = clamp(normLum[i] * (0.76 + 0.16 * hemi) + rimBoost, 0, 1);

      // Keep cartoon dark ink linework bold and distinct
      if (medium === "cartoon") {
        const isDarkInk = rawLum[i] < 0.21 && blurLum[i] - normLum[i] > 0.05;
        if (isDarkInk) {
          tone *= 0.28;
        }
      }

      // Crisp eye & identifying detail protection mask
      const highPass = Math.abs(normLum[i] - blurLum[i]);
      const crispDetailMask = clamp(highPass * 4.6 + lumGradMag * 0.52, 0, 1);

      // Coarse irregular stippling across transitions
      const shadowSuppress = smoothstep(0.05, 0.23, tone);
      const peakSuppress = 1 - smoothstep(0.88, 0.99, tone);
      const transitionWeight =
        shadowSuppress * peakSuppress * (1 - (medium === "pixel" ? 0.55 : 0.78) * crispDetailMask);

      const sxBase =
        medium === "pixel" && virtualPixelSize > 1
          ? Math.floor(x / virtualPixelSize) * virtualPixelSize
          : x;
      const stippleX = Math.floor((sxBase / N) * STIPPLE_TILE) % STIPPLE_TILE;
      const stippleVal = STIPPLE_FIELD[stippleY * STIPPLE_TILE + stippleX];

      const localStipple = stippleAmtGlobal * transitionWeight;
      const quantized = clamp(
        Math.floor(tone * bandCount + (stippleVal - 0.5) * 1.42 * (0.38 + 0.95 * localStipple)) /
          bandCount,
        0,
        1
      );

      let finalTone = lerp(tone, quantized, clamp(0.14 + 0.72 * localStipple, 0, 0.88));
      // Blend crisp identifying features back toward un-stippled precision
      if (medium !== "symbol") {
        finalTone = lerp(finalTone, tone, crispDetailMask * 0.42);
      }

      // Map through 1024-entry Campaign LUT
      const lutIdx = Math.min(1023, Math.max(0, Math.round(finalTone * 1023))) * 3;
      const cr = CAMPAIGN_LUT[lutIdx];
      const cg = CAMPAIGN_LUT[lutIdx + 1];
      const cb = CAMPAIGN_LUT[lutIdx + 2];

      // Composite cleanly over matte charcoal #272727 (39, 39, 39)
      outPx[o] = Math.round(39 + (cr - 39) * a);
      outPx[o + 1] = Math.round(39 + (cg - 39) * a);
      outPx[o + 2] = Math.round(39 + (cb - 39) * a);
      outPx[o + 3] = 255;
    }
  }

  ctx.putImageData(outImg, 0, 0);

  // Draw official pure white Starknet emblem once in clear area inside circular crop
  if (state.showEmblem) {
    const emblemDiameter = (state.emblemSize / 100) * N;
    const emblemRadius = emblemDiameter * 0.5;
    let ex = state.emblemX * N;
    let ey = state.emblemY * N;

    // Enforce strict circular crop containment
    const maxAllowedR = halfN - emblemRadius * 1.25 - N * 0.03;
    const dist = Math.hypot(ex - halfN, ey - halfN);
    if (dist > maxAllowedR && dist > 1e-4) {
      ex = halfN + ((ex - halfN) / dist) * maxAllowedR;
      ey = halfN + ((ey - halfN) / dist) * maxAllowedR;
    }

    const scale = emblemDiameter / MARK_SPAN;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.scale(scale, scale);
    ctx.translate(-MARK_CENTER_X, -MARK_CENTER_Y);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill(STARKNET_PATH, "evenodd");
    ctx.restore();

    if (targetCanvas === dom.canvas) {
      state.activeEmblemHit = { cx: ex, cy: ey, r: emblemRadius * 1.45 };
    }
  } else if (targetCanvas === dom.canvas) {
    state.activeEmblemHit = { cx: -999, cy: -999, r: 0 };
  }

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
    renderPFP(dom.canvas, OUTPUT_SIZE);
    return;
  }

  renderPFP(dom.canvas, DRAG_SIZE);
  state.renderTimer = setTimeout(() => {
    renderPFP(dom.canvas, OUTPUT_SIZE);
    state.renderTimer = null;
  }, 75);
}

// --------------------------------------------------------------------------
// 9. Image Loading (Samples, File Upload, Drag & Drop, Clipboard Paste)
// --------------------------------------------------------------------------
function loadSourceImageElement(img, label, isCustomUpload = false, hintMedium = null) {
  state.sourceId += 1;
  state.sourceImage = img;
  state.sourceName = label;
  state.neuralBitmap = null;
  state.neuralFailed = false;
  state.panX = 0;
  state.panY = 0;

  state.smartBitmap = analyzeAndIsolateSmart(img, hintMedium);
  updateMediumBadge();

  // Auto-enable bottom melt if avatar reaches the bottom frame edge
  state.bottomMelt = state.touchesBottom;
  dom.toggleBottomMelt.checked = state.bottomMelt;

  // Auto-place Starknet emblem cleanly in quiet charcoal
  autoPlaceEmblem();

  // If user currently selected Neural Cutout, trigger local segmentation
  if (state.cutoutMode === "neural") {
    const id = state.sourceId;
    scheduleRender(true);
    runLocalNeuralCutout(img, id).then((bmp) => {
      if (bmp && state.sourceId === id) {
        autoPlaceEmblem();
        scheduleRender(true);
        setStatus("Local neural silhouette isolation complete.");
      }
    });
  } else {
    scheduleRender(true);
    setStatus(isCustomUpload ? `Loaded "${label}" locally.` : `Loaded ${label} sample.`);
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
    img.onload = () => loadSourceImageElement(img, file.name, true);
    img.onerror = () => setStatus("Failed to decode the uploaded image.", true);
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

// --------------------------------------------------------------------------
// 10. UI Control Binding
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

function syncAngleChips() {
  dom.angleChips.forEach((chip) => {
    chip.classList.toggle("is-active", Number(chip.dataset.angle) === Number(state.lightAngle));
  });
}

function syncAllControlDisplays() {
  syncCutoutButtons();
  syncMediumButtons();
  updateMediumBadge();
  dom.toggleBottomMelt.checked = state.bottomMelt;

  dom.sliderLightAngle.value = state.lightAngle;
  dom.valLightAngle.textContent = `${state.lightAngle}°`;
  syncAngleChips();

  dom.sliderRimStrength.value = state.rimStrength;
  dom.valRimStrength.textContent = `${state.rimStrength}%`;

  dom.sliderStipple.value = state.stipple;
  dom.valStipple.textContent = `${state.stipple}%`;

  dom.sliderExposure.value = state.exposure;
  dom.valExposure.textContent = state.exposure > 0 ? `+${state.exposure}` : `${state.exposure}`;

  dom.sliderScale.value = state.subjectScale;
  dom.valScale.textContent = `${state.subjectScale}%`;

  dom.toggleEmblem.checked = state.showEmblem;
  dom.sliderEmblemSize.value = state.emblemSize;
  dom.valEmblemSize.textContent = `${state.emblemSize}%`;
}

function bindEvents() {
  // Samples
  dom.sampleButtons.forEach((btn) => {
    btn.addEventListener("click", () => loadSample(btn.dataset.sample));
  });

  // File input, drag & drop, paste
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

  // Cutout modes
  dom.cutoutButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      const mode = btn.dataset.cutout;
      state.cutoutMode = mode;
      syncCutoutButtons();
      if (mode === "neural" && state.sourceImage) {
        const id = state.sourceId;
        const bmp = await runLocalNeuralCutout(state.sourceImage, id);
        if (bmp && state.sourceId === id) {
          autoPlaceEmblem();
          scheduleRender(true);
          setStatus("Local neural cutout ready.");
        }
      } else {
        autoPlaceEmblem();
        scheduleRender(true);
      }
    });
  });

  // Medium override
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

  // Sliders
  dom.sliderLightAngle.addEventListener("input", (e) => {
    state.lightAngle = Number(e.target.value);
    dom.valLightAngle.textContent = `${state.lightAngle}°`;
    syncAngleChips();
    scheduleRender(false);
  });

  dom.angleChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      state.lightAngle = Number(chip.dataset.angle);
      dom.sliderLightAngle.value = state.lightAngle;
      dom.valLightAngle.textContent = `${state.lightAngle}°`;
      syncAngleChips();
      scheduleRender(true);
    });
  });

  dom.sliderRimStrength.addEventListener("input", (e) => {
    state.rimStrength = Number(e.target.value);
    dom.valRimStrength.textContent = `${state.rimStrength}%`;
    scheduleRender(false);
  });

  dom.sliderStipple.addEventListener("input", (e) => {
    state.stipple = Number(e.target.value);
    dom.valStipple.textContent = `${state.stipple}%`;
    scheduleRender(false);
  });

  dom.sliderExposure.addEventListener("input", (e) => {
    state.exposure = Number(e.target.value);
    dom.valExposure.textContent = state.exposure > 0 ? `+${state.exposure}` : `${state.exposure}`;
    scheduleRender(false);
  });

  dom.sliderScale.addEventListener("input", (e) => {
    state.subjectScale = Number(e.target.value);
    dom.valScale.textContent = `${state.subjectScale}%`;
    scheduleRender(false);
  });

  // Emblem controls
  dom.toggleEmblem.addEventListener("change", (e) => {
    state.showEmblem = e.target.checked;
    scheduleRender(true);
  });

  dom.sliderEmblemSize.addEventListener("input", (e) => {
    state.emblemSize = Number(e.target.value);
    dom.valEmblemSize.textContent = `${state.emblemSize}%`;
    scheduleRender(false);
  });

  dom.btnAutoEmblem.addEventListener("click", () => {
    autoPlaceEmblem();
    scheduleRender(true);
    setStatus("Placed Starknet emblem in clearest charcoal zone.");
  });

  // Stage toolbar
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
    autoPlaceEmblem();
    scheduleRender(true);
    setStatus("Framing reset to balanced circular margin.");
  });

  // Canvas pointer dragging (drag Starknet emblem OR subject position)
  dom.canvas.addEventListener("pointerdown", (e) => {
    const rect = dom.canvas.getBoundingClientRect();
    const scaleX = dom.canvas.width / rect.width;
    const scaleY = dom.canvas.height / rect.height;
    const px = (e.clientX - rect.left) * scaleX;
    const py = (e.clientY - rect.top) * scaleY;

    const hit = state.activeEmblemHit;
    if (state.showEmblem && Math.hypot(px - hit.cx, py - hit.cy) <= hit.r) {
      state.dragTarget = "emblem";
    } else {
      state.dragTarget = "subject";
    }
    state.dragStartX = e.clientX;
    state.dragStartY = e.clientY;
    state.dragInitialPanX = state.panX;
    state.dragInitialPanY = state.panY;

    dom.canvas.setPointerCapture(e.pointerId);
    dom.canvas.classList.add("is-dragging");
  });

  dom.canvas.addEventListener("pointermove", (e) => {
    if (!state.dragTarget) return;
    const rect = dom.canvas.getBoundingClientRect();
    if (state.dragTarget === "emblem") {
      let nx = (e.clientX - rect.left) / rect.width;
      let ny = (e.clientY - rect.top) / rect.height;
      const half = 0.5;
      const emblemR = (state.emblemSize / 100) * 0.55;
      const maxR = 0.48 - emblemR;
      const d = Math.hypot(nx - half, ny - half);
      if (d > maxR && d > 1e-4) {
        nx = half + ((nx - half) / d) * maxR;
        ny = half + ((ny - half) / d) * maxR;
      }
      state.emblemX = nx;
      state.emblemY = ny;
      scheduleRender(false);
    } else {
      const dxNorm = (e.clientX - state.dragStartX) / rect.width;
      const dyNorm = (e.clientY - state.dragStartY) / rect.height;
      state.panX = clamp(state.dragInitialPanX + dxNorm, -0.35, 0.35);
      state.panY = clamp(state.dragInitialPanY + dyNorm, -0.35, 0.35);
      scheduleRender(false);
    }
  });

  const endDrag = () => {
    if (!state.dragTarget) return;
    state.dragTarget = null;
    dom.canvas.classList.remove("is-dragging");
    scheduleRender(true);
  };
  dom.canvas.addEventListener("pointerup", endDrag);
  dom.canvas.addEventListener("pointercancel", endDrag);

  // Export PNG Download (always crisp 1024x1024 square PNG)
  dom.btnDownload.addEventListener("click", () => {
    renderPFP(offscreenExport, OUTPUT_SIZE);
    offscreenExport.toBlob((blob) => {
      if (!blob) {
        setStatus("Could not generate PNG file.", true);
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const cleanName = state.sourceName.replace(/\.[^.]+$/, "").replace(/[^a-z0-9_-]/gi, "-").toLowerCase();
      a.download = `starknet-pqai-pfp-${cleanName || "avatar"}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setStatus("Downloaded 1024×1024 square Starknet PFP PNG.");
    }, "image/png");
  });

  // Copy PNG to Clipboard
  dom.btnCopyImage.addEventListener("click", async () => {
    renderPFP(offscreenExport, OUTPUT_SIZE);
    try {
      const blob = await new Promise((res) => offscreenExport.toBlob(res, "image/png"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setStatus("Copied 1024×1024 PNG to clipboard.");
    } catch {
      setStatus("Clipboard image copy blocked by browser — use Download PNG.", true);
    }
  });

  // Reset all settings
  dom.btnResetAll.addEventListener("click", () => {
    Object.assign(state, DEFAULT_SETTINGS);
    state.bottomMelt = state.touchesBottom;
    syncAllControlDisplays();
    autoPlaceEmblem();
    scheduleRender(true);
    setStatus("Reset all optics and emblem controls to defaults.");
  });

  // Copy campaign spec prompt
  dom.btnCopyPrompt.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(dom.campaignPromptText.textContent.trim());
      setStatus("Copied December 2026 campaign prompt specification.");
    } catch {
      setStatus("Could not access clipboard.", true);
    }
  });
}

// --------------------------------------------------------------------------
// 11. Boot
// --------------------------------------------------------------------------
function init() {
  syncAllControlDisplays();
  bindEvents();
  loadSample("cartoon");
}

init();
