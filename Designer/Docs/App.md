# 🧠 `App.tsx` - Orchestration, State, and UX Shell

`App.tsx` is the **conductor** of SOLYD Designer.
It owns global UI state, the canonical **layers** array, **undo/redo**, **persistence**, and wires all child components together:

- **Designer surface** → `DesignerPanel` (canvas engine) with `PhoneMockup`
- **Sidebar** → Accordion steps (Wallet/NFT, Uploads, Stickers, Text, Background, Model)
- **Modals** → `PreviewDesign`, `PopUp` (reset), `Welcome`, `Tutorial`
- **Export** → registers export callbacks and opens the review modal

---

## 🧭 Big-Picture Flow

```mermaid
flowchart TD
  subgraph App["App.tsx — shell & state"]
    A1["Global UI State"]
    A2["Layers + Selection"]
    A3["Undo / Redo"]
    A4["localStorage Persistence"]
    A5["Export & Modals"]
  end

  subgraph Canvas["Designer Side"]
    D1["DesignerPanel"]
    D2["PhoneMockup"]
  end

  subgraph Sidebar["Sidebar Steps (Accordion)"]
    S1["PhoneModel"]
    S2["ColorPicker"]
    S3["ImageUploader"]
    S4["WalletStep → NFTPicker"]
    S5["StickerPanel"]
    S6["TextPanel"]
  end

  subgraph Modals
    M1["PreviewDesign"]
    M2["PopUp (Reset)"]
    M3["Welcome"]
    M4["Tutorial"]
  end

  A2 --> D1
  D1 -->|registerExporter| A5
  D1 -. "onDropAsset / onDropFiles / move / transform / mirror" .-> A2

  A1 --> Sidebar
  Sidebar --> A2

  A5 --> M1
  A1 --> M2
  A1 --> M3
  A1 --> M4

```

---

## 🗂️ Responsibilities (Single Source of Truth)

| Area             | What App Owns                                                            |
| ---------------- | ------------------------------------------------------------------------ |
| **Layers**       | Canonical `PositionedLayer[]` (id, kind, src, pose, flags); selection id |
| **Gestures**     | Coalescing of continuous transforms into _one_ undo snapshot             |
| **Undo/Redo**    | Diff snapshots per layer (size-capped) + keyboard shortcuts              |
| **Persistence**  | `localStorage` namespaced under `solyd:*`                                |
| **Visibility**   | Category gating (image/nft/text/sticker) + per-layer hidden              |
| **Exports**      | Registers `getPreviewPng()` + `getPrintPng()` from `DesignerPanel`       |
| **UX Plumbing**  | Sidebar accordions, tabs, modals (review/reset/tutorial/welcome)         |
| **Library Sync** | Upload library dedupe + event broadcast (`solyd:images-sync`)            |

---

## 🧱 Data Model (what App persists)

### `PositionedLayer`

```ts
type PositionedLayer = {
  id: string;
  kind: "image" | "nft" | "text" | "sticker";
  src: string;
  name?: string;

  // Pose in normalized phone-window coords
  leftPct: number; // 0..1
  topPct: number; // 0..1
  scale: number; // default 1
  rotation: number; // degrees
  mirrorX: boolean; // horizontal flip
  hidden: boolean; // per-layer visibility

  // Text provenance (live updates from TextPanel)
  sourceTextId?: string;

  // Optional absolute sizing hint for some imports
  widthPx?: number;
};
```

### Persistence Keys

| Key                                | Purpose                                       |
| ---------------------------------- | --------------------------------------------- |
| `solyd:designer:layers:v1`         | Layers array (normalized)                     |
| `solyd:designer:layers:history:v1` | (managed internally in memory; not persisted) |
| `solyd:designer:layers:redo:v1`    | (managed internally in memory; not persisted) |
| `solyd:ui:active:v1`               | Category toggles (wallet/upload/text/sticker) |
| `solyd:ui:open:v1`                 | Accordion open state                          |
| `solyd:ui:bgcolor:v1`              | Background color (hex or `transparent`)       |
| `solyd:uploader:images:v1`         | Local image library (deduped data URLs)       |
| `solyd:welcome:dismissed`          | Welcome modal dismissal flag                  |

> On **Reset**, App deletes _every_ key with prefix `solyd:` and reloads.

---

## 🔁 Undo / Redo - Coalesced Gestures

**Design goal:** continuous drags/wheels/pinches become **one** undo entry.

- During a gesture, App tracks **transient** pose in state refs (`lastTransformRef`, `lastMoveRef`), without pushing history.
- On **finalize** (pointer up / `solyd:xf-finalize` after wheel), App:

  1. Commits the last transient transform to the layer.
  2. Builds a **single** diff snapshot `{ before, after }` using the stored baseline from `gestureStartStateRef`.
  3. Pushes to Undo; clears Redo.

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Transforming: first transform (wheel/scale/rotate)
  Idle --> Moving: first move (drag)
  Transforming --> Transforming: pointer/wheel changes
  Moving --> Moving: pointer move
  Transforming --> Finalize: pointerup / xf-finalize
  Moving --> Finalize: pointerup
  Finalize --> Idle: push diff to Undo, clear Redo
```

**Shortcuts**

- Undo: `Ctrl/Cmd + Z`
- Redo: `Ctrl/Cmd + Shift + Z` or `Ctrl/Cmd + Y`

**History bounds:** `HISTORY_LIMIT = 50`.

---

## 🖱️ Input Flows

### 1) Drag & Drop (from sidebar to canvas)

```mermaid
sequenceDiagram
  participant Tile as Sidebar Tile
  participant App
  participant Panel as DesignerPanel

  Tile->>App: makeDragProps(asset) sets payload (MIME: application/x-solyd-asset)
  User->>Panel: Drop at (clientX, clientY)
  Panel->>App: onDropAsset({kind, src, name,textId}, leftPct, topPct)
  App->>App: addLayer(kind, src, name, leftPct, topPct, sourceTextId)
```

**Raw files** dropped on the canvas:

- `DesignerPanel` calls `onDropFiles(files, leftPct, topPct)`
- App converts to data URLs, dedupes into library, then creates layers.

### 2) Move / Scale / Rotate / Mirror

- Live updates from `DesignerPanel`:

  - `onMoveLayer(id, leftPct, topPct)` → sets transient position and later commits in finalize.
  - `onTransformChange(id, scale, rotation)` → same finalize flow as above.
  - `onMirrorChange(id, mirrorX)` → if a gesture is in progress, applies transiently; else wraps in undoable `updateLayers`.

### 3) Category Gating vs. Layer Hidden

- A layer is **effectively hidden** if `l.hidden === true` **or** its category toggle is off.
- Clicking the **eye** in Layers tab:

  - If hidden because the **category** is off, it **enables that category** (does not toggle the layer flag).
  - Otherwise toggles `l.hidden`.

---

## 🧑‍🎨 Export & Review

`DesignerPanel` registers exporters:

```ts
registerExporter({
  getPreviewPng: () => Promise<string>, // composited with bg (phone mock)
  getPrintPng: () => Promise<string>, // production PNG (may have alpha)
});
```

App wires the “**Review Design**” button to:

1. Call both exporters.
2. Open `PreviewDesign` modal with:

   - `previewSrc` → “pretty” marketing render composited into a frame.
   - `printSrc` → production PNG for fulfillment.

> The **Preview modal** also supports **Purchase** flow (server upload + Shopify redirect) and **Download**.

---

## 🧰 Sidebar (Accordion) Contract

Each step is a small, focused, testable component.

| Step             | Component                  | App wiring                                                           |
| ---------------- | -------------------------- | -------------------------------------------------------------------- |
| Phone Model      | `PhoneModel`               | Visual selector (currently single device)                            |
| Background Color | `ColorPicker`              | `bgColor` persisted; passed to `PhoneMockup` and exporter            |
| Image            | `ImageUploader`            | `makeDragProps`, `onQuickAdd`, `onDeleteImage`                       |
| NFT              | `WalletStep` → `NFTPicker` | `addresses`, `heliusApiKey`, `onPick`, `makeDragProps`, `onQuickAdd` |
| Sticker          | `StickerPanel`             | `makeDragProps`, `onQuickAdd`                                        |
| Text             | `TextPanel`                | `makeDragProps`, `onQuickAdd` with `sourceTextId`                    |

**Auto-enable UX:** when a new layer is added, App turns on the corresponding category toggle and opens its accordion section.

---

## 🧩 Layers Tab (Reversed View)

- Renders **reversed** order so **topmost** layer appears **first**.
- Reorder has two affordances:

  - Buttons (Up/Down) mapped to array swaps.
  - Drag a **row** to reorder (App converts _view indices_ ↔ _real indices_).

- Eye + Trash buttons:

  - Eye uses the **visibility rules** above.
  - Trash removes the layer (undoable).

---

## 🔌 Cross-Component Events

| Event                | Emitted by    | Purpose                                        |
| -------------------- | ------------- | ---------------------------------------------- |
| `solyd:images-sync`  | App (uploads) | Notify others image library changed            |
| `solyd:xf-finalize`  | DesignerPanel | Ask App to commit wheel-based transforms       |
| `solyd:text-updated` | TextPanel     | Hot-swap `src` for text derived layers         |
| `solyd:text-deleted` | TextPanel     | Cascade delete any layers using `sourceTextId` |

**App listeners:**

- **Text updated** → replaces `src` for any `kind:'text'` layer with matching `sourceTextId` (no undo entry).
- **Text deleted** → filters out matching layers (undoable via `updateLayers`).

---

## 🧮 Normalization & Guards

When loading from storage, App **sanitizes** each layer:

- Unknown `kind` → coerced to `'image'`
- `leftPct/topPct` clamped to `[0,1]`
- Defaults: `scale=1`, `rotation=0`, `mirrorX=false`, `hidden=false`
- IDs generated if missing (crypto UUID or timestamp fallback)

This protects against schema drift and partially written states.

---

## 🧯 Reset Flow (Factory Clean)

- Deletes all `solyd:*` keys
- Resets all in-memory state
- Reloads the page to a **known clean slate** (60ms timeout)

> This avoids zombie refs/timers and ensures exporter/canvas are fully re-mounted.

---

## 🧩 Key Helpers (what to reuse)

- `updateLayers(updater)` - **only** safe mutation path that:

  - Computes per-layer diffs (`before/after`) against a snapshot.
  - Pushes all diffs into **Undo** (coalesced when needed).
  - Clears **Redo**.

- `filesToDataUrls(files)` — converts raw files to data URLs.
- `pushUniqueImagesToLibrary(urls)` — dedupes to `solyd:uploader:images:v1` + emits `solyd:images-sync`.
- Gesture refs: `isTransformingRef`, `isMovingRef`, `gestureStartStateRef`, `lastTransformRef`, `lastMoveRef`.

---

## 🧪 QA Checklist (dev uses)

- **Undo/Redo**:

  - Move → Undo → Redo
  - Rotate → Undo → Redo
  - Wheel-scale → Undo (must be one step)

- **Visibility**:

  - Layer hidden vs. Category off (eye should enable category if off)

- **Reorder**:

  - Up/Down buttons and row drag work, including extremes

- **Drop**:

  - Asset drop positions land correctly inside the phone window
  - Raw file drop adds to library + layer created

- **Text live-update**:

  - Editing a text style updates corresponding canvas layer immediately

- **Export**:

  - Preview PNG shows phone frame comp
  - Print PNG has proper alpha and exact pose

- **Reset**:

  - All `solyd:*` entries are gone
  - Designer reloads to pristine default

---

## 🧱 Extension Points

- **New Layer Kind** (e.g., _shape_):

  1. Extend `PositionedLayer['kind']`.
  2. Teach `DesignerPanel` to render the kind & accept DnD.
  3. Add a Sidebar step (accordion) for sourcing.
  4. Update **visibility gating** and **exporter** mapping.

- **New Pose Fields** (e.g., opacity, blend mode):

  1. Add fields to the type + normalization on load.
  2. Pipe through `updateLayers` and exporter projection.
  3. Add UI controls (step or per-row).

- **Alternate Export** (e.g., WEBP or SVG preview):

  - Extend `useExporter()` options and add a new review button.

---

## 🧩 Dev Mental Model (TL;DR)

- **App owns truth**; `DesignerPanel` owns **interaction**.
- **Percent space** makes the canvas device independent.
- **Undo coalesces** gestures; only **finalize** writes history.
- **Visibility** = `layer.hidden || !kindEnabled[kind]`.
- **Reset** means _really_ reset (delete all `solyd:*`, reload).

---

## 📎 Appendix: Important Constants

```ts
const DRAG_MIME = "application/x-solyd-asset";
const HISTORY_LIMIT = 50;
const OPEN_STATE_KEY = "solyd:ui:open:v1";
const ACTIVE_STATE_KEY = "solyd:ui:active:v1";
const BG_COLOR_KEY = "solyd:ui:bgcolor:v1";
const LAYERS_STORAGE_KEY = "solyd:designer:layers:v1";
const IMAGES_LS_KEY = "solyd:uploader:images:v1";
```

---
