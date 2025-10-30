# 🎨 DesignerPanel - Interactive Canvas Engine

The **DesignerPanel** is the _heart_ of the SOLYD Designer.
It turns DOM elements into a **vector-mapped, gesture-driven editing canvas** that powers drag, scale, rotate, mirror, and export features.

---

## 🧠 Core Concept

`DesignerPanel` bridges three domains:

1. **UI / DOM** → React layer rendering, drag & drop zones, overlays.
2. **Math / Geometry** → Normalized `[0,1]` coordinate system for portable transforms.
3. **State Flow** → Real-time user gestures + persisted layer data + undo/redo sync.

It exposes a stable prop interface to `App.tsx` and handles all pointer logic internally.

---

## 🏗️ High-Level Flow

```mermaid
flowchart TB
  subgraph APP["App.tsx"]
    LAYERS["Layers[] (state + history)"]
  end

  subgraph PANEL["DesignerPanel.tsx"]
    DND["Drag & Drop"]
    GEST["Pointer / Gesture Engine"]
    EXPORT["useExporter()"]
    BG["useRemoveBg()"]
  end

  subgraph UI["TransformHandles.tsx"]
    HANDLES["Rotate / Scale / Delete / Mirror"]
  end

  LAYERS --> PANEL
  PANEL --> HANDLES
  HANDLES --> PANEL
  PANEL --> EXPORT
  PANEL --> APP
```

---

## ⚙️ Props Overview

| Prop                | Type                          | Purpose                                          |
| ------------------- | ----------------------------- | ------------------------------------------------ |
| `canvas`            | ReactNode                     | The phone mockup area (usually `<PhoneMockup/>`) |
| `layers`            | `PositionedLayer[]`           | All user layers (images, NFTs, etc.)             |
| `onDropAsset`       | `(asset, xPct, yPct) => void` | Adds dragged assets from sidebar                 |
| `onDropFiles`       | `(files, xPct, yPct) => void` | Adds raw image files                             |
| `onMoveLayer`       | `(id, left, top) => void`     | Updates layer position                           |
| `onTransformChange` | `(id, scale, rot) => void`    | Syncs gesture transforms back to `App`           |
| `onMirrorChange`    | `(id, mirrorX) => void`       | Toggles mirror flag                              |
| `onReplaceLayerSrc` | `(id, newSrc) => void`        | Replace layer after remove-bg                    |
| `registerExporter`  | `(fns) => void`               | Registers export callbacks                       |
| `bgColor`           | string                        | Background color of phone window                 |
| `kindEnabled`       | object                        | Category toggles (image/nft/text/sticker)        |
| `isDraggingAsset`   | boolean                       | Sidebar drag hint                                |

---

## 🧩 Internal Architecture

### 1️⃣ Refs and Local State

- `hostRef` — root DOM container of the canvas.
- `overlayRef` — overlay layer for portals.
- `phoneRect` — coordinates of the phone window (for bg/dimmer).
- `xfRef` — transient transforms (rotation, scale).
- `dragRef` — pointer session data (active drag/gesture).
- `removingId` — active background removal target.

---

### 2️⃣ Layer Visibility Logic

```ts
const visibleLayers = kindEnabled
  ? layers.filter((l) => !l.hidden && kindEnabled[l.kind])
  : layers.filter((l) => !l.hidden);
```

**Why:** Ensures the export and rendering only show layers that are both
(a) explicitly visible and (b) allowed by the category toggles.

---

### 3️⃣ Export Registration (`useExporter`)

```ts
useExporter(
  hostRef,
  visibleLayers.map((l) => ({ id, src, leftPct, topPct, widthPx, mirrorX })),
  (id) => xfRef.current[id] ?? { scale: 1, rotation: 0 },
  registerExporter,
  bgColor,
  { targetLongEdgePx: 1920 }
);
```

- Converts visible layers into normalized coordinates.
- Measures the phone window via `hostRef`.
- Renders into an **offscreen canvas** at full export resolution.
- Returns both `getPreviewPng()` and `getPrintPng()`.

---

### 4️⃣ Phone Window Detection

Uses both DOM markers:

```html
<div data-phone-window />
<div data-export-target="phone" />
```

Measured with `ResizeObserver` + `MutationObserver` to dynamically track resizes, orientation changes, or mockup swaps.

---

### 5️⃣ Drag & Drop Engine

#### Flow

```mermaid
sequenceDiagram
  Sidebar->>Panel: DragStart (application/x-solyd-asset)
  Panel->>Panel: handleDragOver()
  User->>Panel: Drop at (clientX, clientY)
  Panel->>App: onDropAsset(payload, leftPct, topPct)
```

#### Math

```ts
leftPct = clamp01((clientX - rect.left) / rect.width);
topPct = clamp01((clientY - rect.top) / rect.height);
```

#### MIME types

- `application/x-solyd-asset` → internal drag payload (image/NFT).
- `Files` → raw images (via OS drag).

---

### 6️⃣ Pointer & Gesture Model

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Move: PointerDown (1 finger)
  Idle --> Gesture: PointerDown (2 fingers)
  Move --> Move: PointerMove
  Move --> Idle: PointerUp
  Gesture --> Gesture: Pinch / Rotate
  Gesture --> Move: One Finger Left
  Move --> Finalize: PointerUp
  Finalize --> Idle
```

#### Stored in `dragRef`

| Field                         | Meaning                               |
| ----------------------------- | ------------------------------------- |
| `mode`                        | move / scale / rotate / gesture       |
| `originX`, `originY`          | pointer start position                |
| `startScale`, `startRotation` | transform baseline                    |
| `startLeftPct`, `startTopPct` | normalized start position             |
| `p1`, `p2`                    | active pointers (gesture mode)        |
| `startDist`, `startAngle`     | reference geometry for pinch/rotation |

---

### 7️⃣ Transformation Math

**Translation (drag)**

```ts
Δx = (e.clientX - originX) / rect.width;
Δy = (e.clientY - originY) / rect.height;
newLeft = clamp01(startLeftPct + Δx);
newTop = clamp01(startTopPct + Δy);
```

**Scaling (pinch / handle / wheel)**

```ts
newScale = clamp(scale0 * (dist_now / dist_start), 0.2, 4);
```

**Rotation (handle / two-finger)**

```ts
angle_now = atan2(p2.y - p1.y, p2.x - p1.x);
Δθ = angle_now - angle_start;
newRotation = (startRotation + Δθ + 360) % 360;
```

**Mirroring**
Triggered via `onMirror()` → flips `scaleX(-1)` via CSS.

---

### 8️⃣ TransformHandles Interaction

**`TransformHandles.tsx`** renders two portal layers:

| Portal          | Purpose                       | ID             |
| --------------- | ----------------------------- | -------------- |
| Frame outline   | non-interactive selection box | `#ui-overlay`  |
| Control handles | interactive buttons           | `#ui-controls` |

#### Controls:

| Corner        | Icon                           | Action |
| ------------- | ------------------------------ | ------ |
| Top-left      | 🔄                             | Rotate |
| Top-right     | ❌                             | Delete |
| Bottom-right  | ↔️                             | Scale  |
| Bottom-center | Tools Dock (Remove BG, Mirror) |        |

#### Geometry Preservation

Uses `--invScale` CSS var so icons stay constant in size while scaling the layer visually.

---

## 🧮 Geometry Utilities

Key functions from `geom.ts`:

| Function                               | Description                                |
| -------------------------------------- | ------------------------------------------ |
| `clamp01(v)`                           | Clamp to [0,1]                             |
| `distance(p1, p2)`                     | Euclidean distance between two pointers    |
| `angle(p1, p2)`                        | Angle (radians → degrees)                  |
| `layerCenterPx(host, leftPct, topPct)` | Converts normalized center to pixel coords |

All geometric math is **resolution-independent** (percent-based).

---

## 💡 Exporter Pipeline

```mermaid
flowchart LR
  A["DesignerPanel.tsx"] --> B["useExporter()"]
  B --> C["canvasExport.ts"]
  C --> D["Offscreen Canvas"]
  D --> E["PNG DataURL"]
```

### Steps:

1. Capture current visible layers + transforms.
2. Compute pixel-space projection using phoneRect.
3. Render sequentially to offscreen canvas (`targetLongEdgePx = 1920`).
4. Return `data:image/png;base64,...`.

---

## ⚠️ Edge Cases & Safety Nets

| Case                | Behavior                                                                   |
| ------------------- | -------------------------------------------------------------------------- |
| 2-finger → 1-finger | Automatically downgrades from “gesture” to “move”.                         |
| Wheel scaling       | Dispatches `solyd:xf-finalize` for Undo coalescing.                        |
| Undo/Redo sync      | `useLayoutEffect` mirrors persisted `scale/rotation` into transient store. |
| Remove BG fails     | Caught & logged; layer remains intact.                                     |
| Resize / Mutation   | Observers recompute phoneRect safely.                                      |

---

## 🧰 Developer Tips

### 🔍 Debugging pointer issues

Add:

```js
window.addEventListener("pointermove", (e) => console.log(e.pointerId, e.type));
```

to see if multiple pointers register correctly (especially on iOS).

### 🧮 Extending transformations

Add new properties (e.g., opacity, skew) in `useLayerTransforms` and extend the update callbacks from `App.tsx`.

### 🖼️ Export resolution

Set `targetLongEdgePx` to match printing specs (e.g. 3840 for 4K, 2160 for HD).

### 🧼 Background removal

`useRemoveBg()` wraps an async API call that replaces `src` on completion.

---

## 🧩 Component Summary

| Module                    | Responsibility                                |
| ------------------------- | --------------------------------------------- |
| **DesignerPanel.tsx**     | Main interactive canvas; gesture engine       |
| **TransformHandles.tsx**  | UI controls and visual feedback               |
| **useLayerTransforms.ts** | Local transient transform store               |
| **useExporter.ts**        | Export orchestration                          |
| **RemoveBg.ts**           | Background removal via async API              |
| **geom.ts**               | Math utilities (distance, clamp, angle, etc.) |

---

## 🧭 Lifecycle Summary

```mermaid
sequenceDiagram
  participant User
  participant Panel as DesignerPanel
  participant App
  participant Handles as TransformHandles
  participant Exporter as useExporter

  User->>Panel: Drop asset
  Panel->>App: onDropAsset(payload, x, y)
  App-->>Panel: layers updated

  User->>Handles: Drag rotate handle
  Handles->>Panel: onRotateDown()
  Panel->>App: onTransformChange(id, scale, rotation)

  User->>Panel: Click Export
  Panel->>Exporter: getPrintPng()
  Exporter-->>App: dataURL (PNG)
```

---

## 🧭 Conclusion

`DesignerPanel` is more than a React component. It’s a **mini graphics engine** built entirely with DOM + math + React hooks.

It demonstrates:

- 🔄 Unified coordinate math for all gestures
- 🧩 Non-destructive transformations
- 🖼️ Export-ready composition
- 🧠 Self-contained Undo/Redo pipeline

---
