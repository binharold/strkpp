# STRK // RISO — Risograph Print Avatar & PFP Studio

[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-Live-C53400?style=flat-square&logo=github)](https://binharold.github.io/strkpp/)
[![100% Client-Side](https://img.shields.io/badge/Rendering-100%25%20Client--Side-1B1B1B?style=flat-square)](https://binharold.github.io/strkpp/)
[![Zero API Keys](https://img.shields.io/badge/API%20Keys-None%20Required-412C7C?style=flat-square)](https://binharold.github.io/strkpp/)
[![Halftone Engine](https://img.shields.io/badge/Engine-5--Drum%20Halftone-F15143?style=flat-square)](https://binharold.github.io/strkpp/)

**STRK // RISO** is a zero-dependency, 100% browser-based avatar and PFP studio that re-renders any photograph, illustration, cartoon character, pixel avatar, or object into an archival **risograph print**. Every conversion preserves the original silhouette, pose, facial features, proportions, and linework while reconstructing the image from coarse rotated halftone dots, organic print grain, and subtle ink-drum misregistration over a completely plain near-black (`#1B1B1B`) background.

**Live Studio:** **[https://binharold.github.io/strkpp/](https://binharold.github.io/strkpp/)**

---

## Colour Palette Specification

Tones are mapped strictly by perceptual brightness through five layered Risograph ink drums printed over solid plain `#1B1B1B` paper—with zero blues, greens, neon accents, or original skin tones left behind:

| Tonal Zone | Hex Code | RGB | Drum Role & Screen Angle |
| :--- | :--- | :--- | :--- |
| **Background & Deepest Shadow** | `#1B1B1B` | `27, 27, 27` | Completely plain near-black background; shadows dissolve softly into it |
| **Shadows** | `#412C7C` | `65, 44, 124` | **Drum 1 — Deep Indigo Purple** (`15°` screen) |
| **Lower Midtones** | `#FD5A93` | `253, 90, 147` | **Drum 2 — Hot Pink** (`45°` screen) |
| **Upper Midtones** | `#F15143` | `241, 81, 67` | **Drum 3 — Coral Red** (`75°` screen) |
| **Light Areas** | `#F9E753` | `249, 231, 83` | **Drum 4 — Warm Yellow** (`30°` screen) |
| **Brightest Highlights Only** | `#F0F0F0` | `240, 240, 240` | **Drum 5 — Off-White** (`60°` screen) |

---

## How the Rendering Engine Works

1. **Background Removal (100% Local)**
   - **Smart Cutout (Default):** Preserves existing alpha channels or performs adaptive perimeter flood-fill isolation to strip backgrounds down to clean `#1B1B1B`.
   - **Neural Cutout (In-Browser AI):** Uses local WebAssembly segmentation (`@imgly/background-removal`) when isolating complex real-world photo backgrounds—still with zero server uploads or API keys.
2. **Head-Safe Auto-Centering & Medium Preservation**
   - Automatically measures the tight foreground bounding box so the subject is centered and fills most of the frame (`86%` default) while guaranteeing top head clearance so faces and key features are never cropped off.
   - Respects the original medium (**Photo**, **Cartoon** dark ink outlines, **Pixel Art** snapped pixel grid, or **Geometric Object**).
3. **5-Drum Rotated Halftone Screening & Ink Misregistration**
   - Each ink drum renders at a distinct halftone screen angle (`15°`, `45°`, `75°`, `30°`, `60°`) with subtle plate offset (`misregistration`) clamped strictly inside the silhouette so the `#1B1B1B` background stays completely plain with zero halos, dots, borders, or glow.
4. **Archival Soy-Ink Print Grain & Feature Crispness**
   - Multi-octave tileable fiber noise perturbs dot rims and ink impression density across the subject while local unsharp detail protection keeps eyes and fine linework sharp.

---

## Studio Controls

| Control | Range | Description |
| :--- | :--- | :--- |
| **Background Removal** | `Smart` / `Neural` | Instant uniform cutout or local WASM segmentation |
| **Subject Medium** | `Auto` / `Photo` / `Cartoon` / `Pixel` / `Object` | Preserves likeness, ink linework, pixel grids, or clean geometry |
| **Halftone Dot Size** | `4px – 15px` | Controls coarse risograph dot pitch across the entire subject |
| **Ink Misregistration** | `0% – 100%` | Subtle spatial shift between Indigo, Pink, Coral, Yellow, and Off-White drums |
| **Archival Print Grain** | `0% – 100%` | Tactile paper & soy-ink imperfection inside printed dots |
| **High Contrast** | `0% – 100%` | Enhances S-curve tonal separation between shadows and light peaks |
| **Subject Frame Fill** | `55% – 96%` | Scales subject cleanly while keeping head and key features uncropped |
| **Export** | `1024×1024 PNG` | Instant square PNG download or clipboard copy (`32px`/`48px`/`72px` checks included) |

---

## Risograph Visual Prompt Specification

```text
SUBJECT: Re-render the subject as a risograph print. Whether it is a person, cartoon, character, animal or object, keep its exact shape, pose, face, features, proportions and line work, so it stays clearly recognisable. Only change how it is printed: replace all original colours with the gradient below, mapped by brightness, and build the image from visible coarse halftone dots with print grain and slight ink misregistration.

COLOURS: Map the subject's tones to this gradient only. Darkest shadows fade into the black background, then deep indigo purple (#412C7C) for shadows, hot pink (#FD5A93) and coral red (#F15143) for midtones, warm yellow (#F9E753) for light areas, and off-white (#F0F0F0) for the brightest highlights only. No other colours. No blues, greens or neon tones. No natural skin tones or original colours left.

BACKGROUND: Remove the original background completely and replace it with solid near-black (#1B1B1B). Completely plain: no texture, no gradient, no dots, no glow. The subject's shadow areas should dissolve softly into the black.

STYLE: Tactile, imperfect, archival print feel, like a photograph reproduced on a risograph machine. Halftone dots clearly visible across the whole subject. High contrast. Subject centred and filling most of the frame.

DO NOT add text, logos, borders, frames, outlines, or drop shadows. Do not crop off the subject's head or key features.
```

---

## Project Structure & Local Development

```text
strkpp/
├── index.html          # Semantic studio interface & live scale previews
├── styles.css          # Dark archival editorial UI tokens & responsive layout
├── app.js              # Multi-drum risograph halftone & background removal engine
├── .nojekyll           # Direct static asset serving on GitHub Pages
└── assets/
    ├── favicon.svg
    └── samples/        # Built-in Cartoon, Photograph, Pixel Art, and Object samples
```

Run locally with any static file server:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.
