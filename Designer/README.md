# 📱 SOLYD Designer - NFT & Custom Case Builder

A **React + TypeScript** application for creating, editing, and exporting custom phone case designs.
It blends **Solana wallet integration**, **NFT asset curation**, **text/sticker tooling**, and **pixel-perfect exports** into a single creative workspace.

---

## Table of Contents

- [🧭 Overview](#-overview)
- [📚 Developer Guides (Deep Dives)](#-developer-guides-deep-dives)
- [⚙️ Architecture & Data Flow](#️-architecture--data-flow)
- [🧠 Core Concepts](#-core-concepts)
- [🧩 Main Components](#-main-components)
- [🧵 Hooks & Utilities](#-hooks--utilities)
- [🪄 Export System](#-export-system)
- [🕑️ Undo/Redo Engine](#️-undoredo-engine)
- [💾 Persistence Model](#-persistence-model)
- [🔗 Solana / Web3 Integration](#-solana--web3-integration)
- [🗂 Folder Structure](#-folder-structure)
- [⚙️ Environment & Config](#-environment--config)
- [🚀 Quick Start](#-quick-start)
- [🛠 Runbook (Common Ops)](#-runbook-common-ops)
- [✅ Testing & QA Checklist](#-testing--qa-checklist)
- [🔒 Security Notes](#-security-notes)
- [🏛 License / Legal](#-license--legal)

---

## 🧭 Overview

**SOLYD Designer** lets users:

- Connect **Solana wallets** and import **allowlisted NFTs**.
- Add **images, stickers, and high-DPI text**, then **drag / rotate / pinch / mirror / scale**.
- Work with **non-destructive editing**, **Undo/Redo**, and **auto-persistence**.
- Export **4K PNGs** (transparent or solid back) ready for **printing** or **marketing**.
- Preview designs composited into a **phone frame** for PDP/marketing.

---

## 📚 Developer Guides (Deep Dives)

For in-depth technical details and flow diagrams, see the following documentation:

- **App Orchestration & State** → [`Docs/App.md`](Docs/App.md)  
  Global orchestration, Undo/Redo, persistence, and exporter registration.

- **Canvas Engine & Exporter** → [`Docs/DesignerPanel.md`](Docs/Designer.md)  
  Canvas rendering, layer transforms, export math, and interaction logic.

- **Sidebar Panels (Accordion, Image, Stickers, Text, NFTs, Color)** → [`Docs/Options.md`](Docs/Options.md)  
  Covers the full Sidebar logic, UI behavior, DnD payloads, and data persistence.

- **Export & Shopify Flow** → [`Docs/Exports.md`](Docs/Exports.md)  
  Marketing preview composition, upload API, purchase flow, and redirect semantics.

> Each guide can be read independently - together they form the full developer manual for SOLYD Designer.

---

## ⚙️ Architecture & Data Flow

```mermaid
flowchart TD
  A["App.tsx<br/><small>Global Orchestration</small>"] -->|props + callbacks| B["DesignerPanel.tsx<br/><small>Canvas Engine</small>"]
  B --> C["PhoneMockup.tsx<br/><small>Phone Window + Frame Overlay</small>"]

  A --> D["Sidebar (Panels)"]
  D --> E["ImageUploader"]
  D --> F["WalletStep ➜ NFTPicker"]
  D --> G["TextPanel · StickerPanel · Color Picker · PhoneModel"]

  subgraph Hooks
    H["useExporter.ts<br/><small>PNG Export: preview/print</small>"]
    I["useLayerTransforms.ts<br/><small>Transient scale/rotation</small>"]
    J["RemoveBg.ts / useRemoveBg<br/><small>Photoroom API</small>"]
  end

  subgraph Utils
    K["geom.ts<br/><small>clamp/normalize/angle/distance</small>"]
    L["canvasExport.ts<br/><small>loadImage + roundedRect</small>"]
  end

  B --> H
  B --> I
  B --> J

```

**Event/State highlights**

- `App.tsx` owns **layers**, **selection**, **global UI state**, **Undo/Redo**, **persistence**, and the **exporter registration**.
- `DesignerPanel` owns the **interactive canvas**: drag, rotate, scale, wheel zoom, pinch, mirror, delete, remove-bg.
- `PhoneMockup` defines the **printable window** (percent geometry) and portals the **frame overlay** into a top layer.
- **Hooks** encapsulate gnarly logic (export math, transform state).
- **Utils** isolate math and canvas helpers.

---

## 🧠 Core Concepts

### Coordinate System

- Layers are positioned by **percent of the _host_**: `leftPct`, `topPct` in `[0..1]`.
- At export, host % → **phone-local CSS px** → **output px** (DPR/upscale aware).

### Visibility & Gating

- A layer can be hidden by **its own flag** or **category gating** (e.g., toggle all NFTs off).

### Stacking Order

- Array order is **bottom → top**; the UI may show a **reversed** view (top-down) for editing.

### Observers & Measurement

- Robust rect tracking via `ResizeObserver` + `MutationObserver` + scroll/resize listeners.

---

## 🧩 Main Components

### App.tsx (root)

- **Owns**: layers, selection, bg color, UI toggles, Undo/Redo stacks.
- **Wires**: sidebar panels → canvas; registers export callbacks.
- **Persists**: all user-visible state to `localStorage` under `solyd:*`.

### DesignerPanel.tsx (canvas engine)

- **Renders**: visible layers inside the phone window.
- **Gestures**: drag, rotate (handle), scale (handle + wheel), pinch (2 pointers), mirror, delete.
- **DnD**: accepts internal payload `application/x-solyd-asset` and raw file drops.
- **Integrates**: `useLayerTransforms` (transient xf), `useExporter`, `useRemoveBg`.
- **Overlays**: purple frame outline and interactive handles in dedicated overlay roots.

### TransformHandles.tsx

- Portaled **interactive controls** (rotate, scale, delete, optional mirror + remove-bg).
- **InvScale** CSS var keeps handle sizes stable while zooming.

### PhoneMockup.tsx

- Defines the **phone window** (percent geometry) and **rounded radius**.
- Background logic:

  - **Transparent** → show **transparent phone back image**.
  - **Solid color** → fill with that color.

- Portals the **phone frame** (edge + camera) above the content.

### ImageUploader.tsx

- Drag & drop **local files**, de-duplicated and persisted to `localStorage`.
- Grid with delete; emits **quick-add** and **drag props** for the canvas.

### StickerPanel.tsx

- Uses `import.meta.glob` to load stickers from `/src/assets/stickers/**`.
- Grouped by **partner** (folder), **search**, **filter modal**, pagination.

### TextPanel.tsx

- Renders **high-DPI text → PNG** via Canvas (per-glyph spacing for letterSpacing).
- **Font CSS** support (Google Fonts or direct `.woff2`), with font-ready gating.
- Caches PNGs by `id` + target long edge; emits **update** events when text changes.

### WalletStep.tsx + NFTPicker.tsx

- Wallet “bubbles” row; click **Add New Wallet**
- Fetch NFTs via **Helius**; apply **collection allowlist** (project badges + counts).
- Search + filter modal; tiles support **click**, **double-click (quick-add)**, **drag**.

### PreviewDesign.tsx

- Builds a **marketing composite** (design inside a phone frame) at preview scale.
- Generates a **square PDP tile** (e.g., 2048×2048), uploads **print** + **preview** to server,
  then redirects back to Shopify with query params.

### PopUp / Tutorial / Welcome / PhoneModel

- Small UI primitives: confirmation modal, short embedded tutorial, welcome screen, model cards.

---

## 🧵 Hooks & Utilities

### useLayerTransforms.ts

- Transient `{ scale, rotation }` map keyed by layer id.
- Public API: `getXf(id)`, `setXfFor(id, { scale?, rotation? })`, with clamping and degree normalization.

### useExporter.ts

- Returns two fns: `getPreviewPng()` and `getPrintPng()`.
- **Preview**:

  - Transparent bg ⇒ draw phone back texture (from CSS background).
  - Solid bg ⇒ fill with color.

- **Print**:

  - Transparent stays **alpha**; color fills solid back.

- Corner radius strategies:

  - `byShortEdgePct`, `byLongEdgePx`, or `none`.

- Optional fixed `targetLongEdgePx` for **DPR-independent** exports.

### RemoveBg.ts / useRemoveBg

- Client-side call to **Photoroom** sandbox endpoint.
- Returns **object URL** (PNG) with background removed; guarded by simple busy flag.

### Utils/geom.ts

- `clamp01`, `clamp`, `normalizeDeg`, `distance`, `angle`
- `layerCenterPx(host,leftPct,topPct)`: host% → viewport px center.

### Utils/canvasExport.ts

- `loadImage(url)`: cross-origin image loader (with `anonymous`).
- `roundedRect(ctx,x,y,w,h,r)`: path helper for rounded clipping.

---

## 🪄 Export System

1. Locate phone window, compute export **W/H** using **DPR** and optional **targetLongEdgePx**.
2. Compute rounded corner **clip** (strategy rules).
3. Fill **background**:

   - Preview: solid color OR phone back texture.
   - Print: solid color OR **transparent**.

4. For each **visible layer**:

   - host% → phone-local CSS px → output px.
   - Draw with scale/rotation/mirror (maintain aspect ratio).

5. Return **PNG** as `dataURL` (or **Blob URL** if configured).

---

## 🕑️ Undo/Redo Engine

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Transforming: first change in gesture
  Transforming --> Transforming: move/scale/rotate updates
  Transforming --> Finalize: pointerup or wheel idle or custom signal
  Finalize --> Idle: commit once + push baseline to Undo
```

- **Coalesced gestures**: only **one** undo entry per continuous interaction.
- **Finalize** signal:

  - pointerup
  - a custom `solyd:xf-finalize` event for wheel zooms

- **Shortcuts**:

  - Undo: `Ctrl/Cmd + Z`
  - Redo: `Ctrl/Cmd + Shift + Z` or `Ctrl/Cmd + Y`

---

## 💾 Persistence Model

All keys are namespaced with `solyd:`.

| Key                                | Description                             |
| ---------------------------------- | --------------------------------------- |
| `solyd:designer:layers:v1`         | Layer array (persisted view)            |
| `solyd:designer:layers:history:v1` | Undo stack                              |
| `solyd:designer:layers:redo:v1`    | Redo stack                              |
| `solyd:ui:bgcolor:v1`              | Background color                        |
| `solyd:ui:open:v1`                 | Accordion open/close state              |
| `solyd:ui:active:v1`               | Category gating toggles                 |
| `solyd:uploader:images:v1`         | Image library (de-duplicated Data URLs) |
| `solyd:text:items:v1`              | TextPanel saved items                   |
| `solyd:text:lastFont:v1`           | Last used font config                   |

`Reset` wipes all `solyd:*` entries and reloads.

---

## 🔗 Solana / Web3 Integration

```mermaid
sequenceDiagram
  participant User
  participant WalletModal
  participant WalletAdapter
  participant App
  participant Helius
  participant NFTPicker

  User->>WalletModal: Add New Wallet
  WalletModal->>WalletAdapter: Connect Phantom/Solflare
  WalletAdapter-->>App: publicKey + wallet meta
  App->>Helius: getAssetsByOwner(owner)
  Helius-->>App: items (images + metadata)
  App->>NFTPicker: filtered NFTs (allowlist)
  NFTPicker-->>User: tiles (search, filter, drag/quick-add)
```

- **Wallet adapters**: via `@solana/wallet-adapter-*`
- **Network**: `clusterApiUrl('devnet')` (swap as needed)
- **NFT fetch**: Helius JSON-RPC `getAssetsByOwner`
- **Verification**: manual **allowlist** (project name + collection address)
- **UX**: wallet auto-disconnect after capture (privacy)

---

## 🗂 Folder Structure

```
src/
  App.tsx
  Components/
    DesignerPanel/
      DesignerPanel.tsx
      TransformHandles.tsx
      DesignerPanel.module.css
    PhoneMockup/
      PhoneMockup.tsx
    ImageUploader/
      ImageUploader.tsx
    StickerPanel/
      StickerPanel.tsx
    TextPanel/
      TextPanel.tsx
    WalletStep/
      WalletStep.tsx
    PhoneModel/
      PhoneModel.tsx
    PreviewDesign/
      PreviewDesign.tsx
    PopUp/PopUp.tsx
    Tutorial/Tutorial.tsx
    Welcome/Welcome.tsx
  Hooks/
    UseExporter.ts
    UseLayerTransforms.ts
    RemoveBg.ts        // + useRemoveBg()
  Modules/
    NFT/NFTPicker.tsx  // allowlist + Helius fetch
  Utils/
    geom.ts
    canvasExport.ts
  assets/
    img/...
    icons/...
    stickers/**/*
  providers/
    WalletConnectionProvider.tsx
```

---

## ⚙️ Environment & Config

Create `.env`:

```bash
VITE_HELIUS_API_KEY=your_api_key_here
# Optionally:
# VITE_SOLANA_CLUSTER=devnet | mainnet-beta | custom
```

- **Photoroom**: uses **public sandbox key** embedded in code for BG removal demos. Swap to a secret server proxy for production.
- **Allowlist**: edit in `Modules/NFT/NFTPicker.tsx` (`ALLOWLIST_RAW`).

---

## 🚀 Quick Start

```bash
# 1) Install deps
npm install

# 2) Set your env
echo "VITE_HELIUS_API_KEY=your_api_key_here" > .env

# 3) Run dev server
npm run dev
# open http://localhost:5173

# 4) Build
npm run build
```

---

## 🛠 Runbook (Common Ops)

- **Add a sticker pack**: drop images under `src/assets/stickers/<PartnerName>/`; they appear automatically (Vite `import.meta.glob`).
- **Add an allowlisted collection**: update `ALLOWLIST_RAW` (name + collection address).
- **Change phone frame geometry**: tweak `WINDOW` in `PhoneMockup.tsx` (left/top/width/height/radius in % / px).
- **Tune export size**: set `targetLongEdgePx` in `UseExporter.ts` options passed from `DesignerPanel` or `App`.

---

## ✅ Testing & QA Checklist

**Canvas**

- Drag/move within bounds; rotation handle; scale handle; mouse wheel zoom; pinch on touch.
- Mirror toggle; delete; selection outline/handles scale correctly at zoom.

**Panels**

- ImageUploader drag-drop (single/multi); persistence; delete; quick-add.
- StickerPanel search/filter; partner grouping; pagination.
- TextPanel font CSS (Google + woff2); letterSpacing; cache busting on long-edge change.

**Web3**

- Connect Solana wallet; capture address; auto-disconnect; Helius fetch returns tiles; allowlist filtering; modal search.

**Export**

- Preview vs Print backgrounds (transparent vs solid) behave as specified.
- Rounded corners clip; layers preserve alpha; large designs remain crisp at 4K.

**PreviewDesign**

- Composite into frame; Download; Purchase (form upload) produces redirect URL.

**Undo/Redo**

- Single gesture = single undo entry; wheel zoom finalizes; keyboard shortcuts work.

---

## 🔒 Security Notes

- Do **not** ship private API keys to the client. The Photoroom sandbox key is **public** and suitable only for demos. For production, proxy through a server.
- Wallet **auto-disconnect** is intentional (privacy). Adjust to your UX needs.
- If you deploy a server for uploads, validate file types and size limits.

---

## 🏛 License / Legal

© **2025 SOLYD STORE KFT**. All rights reserved.

This project, its code, and bundled assets are protected by copyright.
Unauthorized copying, modification, distribution, or reverse engineering is **prohibited** and may result in legal action.

---
