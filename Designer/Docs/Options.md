# 📚 Sidebar & Settings Guide (Accordion, Image, NFT, Stickers, Text, Color)

This single document explains every **Sidebar** feature that feeds the canvas: what each panel does, how data flows, and the exact props/events a developer needs to extend or refactor.

> Components covered here:
>
> - **Accordion** (collapsible sections, with optional switches)
> - **Image Uploader** (local library + drag & drop)
> - **Sticker Panel** (catalog via `import.meta.glob`, search, partner filter, pagination)
> - **NFT Panel** (wallet bubbles + `NFTPicker` allowlist)
> - **Text Panel** (HiDPI font rendering to PNG + live sync)
> - **Color Picker** (HSV/HEX picker modal)

---

## 🧰 Global concepts used by all panels

- **Drag payload (internal MIME):** Sidebar tiles use `application/x-solyd-asset` with JSON payload `{ kind, src, name?, textId? }`. The canvas reads this and drops a new layer at the pointer position. (See `DesignerPanel` and `TextPanel` drag code.)
- **Quick Add:** Most tiles also support double-click “quick add” to add the layer at a default center position. (See ImageUploader and TextPanel.)
- **Persistence:** Panels that manage libraries or settings store to `localStorage` under the `solyd:*` namespace. (Uploader, Text, App.)
- **Images sync event:** When files are dropped on the canvas (outside the sidebar), the app dispatches `solyd:images-sync` so the uploader reloads from storage.

---

## ▾ Accordion - Collapsible container with live-height animations

**Purpose:** houses each settings section with a polished open/close animation. The header can show an **optional on/off switch** synced to feature “gating” (e.g., enable/disable Image or NFT layers globally).

**Props**

```ts
interface AccordionProps {
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;

  showSwitch?: boolean;
  switchChecked?: boolean;
  onSwitchChange?: (checked: boolean) => void;

  iconSrc?: string; // header icon
  iconAlt?: string;
  indicator?: "plus" | "v"; // right-side indicator style
}
```

The component uses:

- `ResizeObserver` to keep the content height accurate while open.
- A “generation” counter to guard async transitions per open/close cycle.
- Tuned easings: snappy open / standard close.

**Why it’s built this way:**
React doesn’t animate `height: auto` natively; Accordion animates from the current pixel height to `scrollHeight`, then “snaps” to `auto` post-transition. `ResizeObserver` ensures if the inner content grows (e.g., more tiles render), the container smoothly expands without popping.

**Common extension:**

- Add a badge or count on the right (e.g., number of NFTs available). Just place it in the header row; the height animation logic is unaffected.

---

## 🖼️ Image Uploader - Local library with drag & drop

**What it does**

- Accepts images via file dialog or **drag & drop**, stores **data URLs** in `localStorage: 'solyd:uploader:images:v1'`.
- Emits drag payloads for the canvas, supports **double-click Quick Add**, and listens for `solyd:images-sync` to reload when the canvas adds images directly.

**Key behaviors**

- **Persistence:** write-through on each change; de-duplicates by URL.
- **Drag overlay depth counter:** avoids flicker when the cursor crosses children.
- **Delete integrates with Layers tab:** when an image is removed from the library, App purges any layers using that `src`. (Handled by App, but the uploader calls `onDeleteImage` hook.)

**Developer hooks**

```ts
type DragPropsMaker = (src: string, name?: string) => {
  draggable: true;
  onDragStart: (e: React.DragEvent) => void;
};

export default function ImageUploader({
  makeDragProps,                 // injects our internal DnD payload
  onQuickAdd,                    // (src, name) ⇒ add layer immediately
  onDeleteImage                  // (src) ⇒ App removes all layers with this src
}: {...})
```

See overlay + grid behavior in the render block.

**Edge cases**

- Only `image/*` MIME files are accepted; others are ignored.
- `FileReader` failures are caught; the UI just does nothing.

---

## 🎨 Color Picker - HSV/HEX picker with modal

**What it does**

- Stores a hex color (`#RRGGBB`) or the sentinel `'transparent'`.
- Converts between HEX ⇄ RGB ⇄ HSV to drive UI sliders and the live preview.
- Emits stable, sanitized hex strings through `onChange`.

**Why HSV internally?**
HSV gives a nice separation between hue selection and saturation/value, which matches user expectations for a color square + hue rail. HEX is an output format for persistence and theming; RGB is the immediate canvas paint unit. Conversions are implemented locally and clamped for robustness.

**Developer hooks**

```ts
export default function ColorPicker({
  value = 'transparent',
  onChange,            // (hex | 'transparent') => void
  label = ''
}: Props) { ... }
```

- On open, local HSV state syncs from current HEX. On commit, HEX is sanitized and emitted.

---

## 🧩 Sticker Panel - Catalog via Vite glob, search + partner filter

**What it does**

- Loads **every image** from `/src/assets/stickers/**` at build time using `import.meta.glob({ eager: true, as: 'url' })`.
- Derives **partner** (top-level folder) from the path, supports **global search** and **partner filter** (multi-select) inside a modal, and paginates results. Tiles support **drag** and **double-click**.

**Data model**

```ts
type CatalogItem = {
  id: string; // absolute path key from glob
  src: string; // URL provided by Vite
  name: string; // filename normalized (kebab/underscore → words)
  partner: string; // derived from folder name
  path: string; // lowercase relative path (for search)
};
```

- Partners list (`partnersAZ`) is computed from catalog and sorted A→Z.
- Partner **counts** power modal badges.

**Filtering & pagination**

- Global search matches on `name` or `path`.
- Selected partners default to **all** (and auto-include new partners added later).
- Sorting: grouped by partner order, then by name inside each partner. Pages are **clamped** when counts change.

**Developer hooks**

```ts
type DragPropsMaker = (payload: { kind: 'sticker'; src: string; name?: string }) => {...};

export default function StickerPanel({
  makeDragProps,
  onQuickAdd,         // (src, name) ⇒ add immediately
}: {...}) { ... }
```

- Modal closes on **ESC**, managed via window keydown listener only while open.

---

## 🪙 NFT Panel - Wallet bubbles + NFTPicker (Helius + allowlist)

**What it does**

- Shows connected **Solana wallet** bubbles (icon + short address).
- Uses `@solana/wallet-adapter-react` + `@solana/wallet-adapter-react-ui` to open the wallet modal and collect addresses; **auto-disconnects** after capture so the user can add multiple wallets as independent bubbles.
- Passes the addresses to **`NFTPicker`**, which fetches NFTs via **Helius** and filters by a built-in allowlist. Tiles support **drag**, **quick add**, and **search/filter** inside the picker. (Picker CSS and logic live with the NFT module.)

**Why bubble capture + disconnect?**
It gives the user a persistent “source list” for NFT browsing without keeping wallet sessions open unnecessarily. The NFT panel becomes a non-authenticated browser after addresses are stored.

**Developer hooks**

```ts
export default function WalletStep({
  addresses, setAddresses,
  heliusApiKey,
  onPick,             // (imgUrl)  ⇒ select NFT to add
  makeDragProps,      // injects DnD payload ('nft')
  onQuickAdd          // (imgUrl, name) ⇒ add immediately
}: {...})
```

- Removing a bubble purges only that address; `NFTPicker` then reflects the new set.
- The “Add New Wallet” bubble triggers the wallet modal.

**Note:** The **WalletConnectionProvider** wraps the app to provide the wallet context and modal; it currently targets `clusterApiUrl('devnet')`. You can switch to mainnet or a custom RPC when deploying. (See `WalletConnectionProvider.tsx` in your repo.)

---

## 🔤 Text Panel - HiDPI font rendering to PNG + live layer updates

**What it does**

- Maintains a list of **text items** (string + font properties) persisted in `localStorage:'solyd:text:items:v1'`.
- Renders each text item to a **high-DPI PNG** (~3840px long edge) so web fonts render identically inside the canvas `<img>`.
- Supports **Google Fonts CSS** (via `<link rel="stylesheet">` injection) or direct `.woff2`.
- Tiles support **drag** (`application/x-solyd-asset`) and **Quick Add**.

**Key internals**

- **Font loading:** waits for `document.fonts.load(...)` before measuring and rasterizing to avoid FOUT and wrong metrics.
- **Letter spacing & line height** are applied at draw time.
- Uses a cache map `id@longEdge → dataURL` to avoid recomputation.
- Emits **live updates**: when a text item is edited or deleted, it dispatches custom events; `App` listens and updates or removes related layers **without creating undo entries**. (Events: `solyd:text-updated`, `solyd:text-deleted`.)

**Developer hooks**

```ts
export type DragPropsMaker = (payload: { kind:'text'; src:string; name?:string }) => {...};

export default function TextPanel({
  onQuickAdd       // (png, name, { textId }) ⇒ create layer
}: {...})
```

- The panel doesn’t require `makeDragProps`; it directly writes the internal payload in `onDragStart` (including `textId` so layers can stay in sync with edits/deletes).

**Why PNG instead of drawing DOM text on export?**
Exact font rasterization differs across browsers; shipping an image locks the visual. Also, export math is much simpler if every layer is a bitmap, and canvas composition is predictable at 4K.

---

## 🔄 How Sidebar integrates with the Canvas (at a glance)

```mermaid
flowchart LR
  subgraph Sidebar
    IU[Image Uploader]
    SP[Sticker Panel]
    NP[NFT Panel]
    TP[Text Panel]
    CP[Color Picker]
  end

  IU -- drag/quickAdd (image) --> A[App.addLayer]
  SP -- drag/quickAdd (sticker) --> A
  NP -- drag/quickAdd (nft) --> A
  TP -- drag/quickAdd (text PNG) --> A
  CP -- onChange(bgColor) --> A

  A --> DP[DesignerPanel]:::canvas
  classDef canvas fill:#1f2430,stroke:#6c42ff,color:#fff,stroke-width:1px;
```

- Dragging sets `dataTransfer` with `application/x-solyd-asset`; the **DesignerPanel** reads it and converts cursor coordinates to **normalized pct** of the phone window, creating a layer at that spot.
- **Quick Add** shortcuts bypass drag and call `App.addLayer` directly with default center placement.
- **Color Picker** updates background; **DesignerPanel** paints it inside the phone window and export uses it for Preview. (Print export may be transparent depending on settings.)

---

## 🧪 Developer recipes

### 1) Add a new tile source to the Sidebar (e.g., “Shapes”)

- Build a panel that yields `{ kind:'sticker', src, name }` tiles (or define a new `kind` and gate it in App + DesignerPanel).
- Provide `makeDragProps(payload)` or set the internal payload in `onDragStart`.
- Implement **Quick Add** with `onQuickAdd(src, name)`.
- If this source persists data, use a `solyd:*` key and follow the sync pattern from ImageUploader.

### 2) Gate a category with the header switch

- Wire the Accordion `showSwitch` and `onSwitchChange` to toggle the corresponding **kindEnabled** flag in App. Hidden-by-category layers show a crossed-eye in Layers. (App translates UI states → effective visibility.)

### 3) Add analytics to “library actions”

- Hook into `onQuickAdd`, `onDeleteImage`, or Wallet bubble add/remove in `WalletStep` to log events. The panels already centralize these actions.

---

## 🗂️ Keys & Events reference

| Feature        | Storage key / Event                | Notes                                                    |
| -------------- | ---------------------------------- | -------------------------------------------------------- |
| Image library  | `solyd:uploader:images:v1`         | Array of Data URLs (de-duped)                            |
| Text items     | `solyd:text:items:v1`              | Array of text objects (font data, color, etc.)           |
| Last used font | `solyd:text:lastFont:v1`           | Seed defaults for the “Add Text” modal                   |
| Images sync    | `solyd:images-sync` (CustomEvent)  | Uploader listens; App dispatches on canvas file drops    |
| Text updated   | `solyd:text-updated` (CustomEvent) | App updates matching text layers in place (no undo step) |
| Text deleted   | `solyd:text-deleted` (CustomEvent) | App removes layers with `sourceTextId`                   |

---

## ⚠️ Edge cases to be aware of

- **Large image uploads**: all images are stored as **Data URLs**; consider memory footprint and possibly add image downscaling on import if needed (future improvement).
- **Fonts**: external font CSS might fail to load; `TextPanel` times out and proceeds (so users aren’t blocked). Rendering then falls back to available fonts.
- **Wallet errors**: the wallet adapter UIs handle provider errors; `WalletStep` stores only addresses that successfully connected and then disconnects intentionally.
- **Sticker catalog size**: `import.meta.glob` is eager; extremely large sticker sets will increase bundle size. Consider lazy glob or server catalog if it grows a lot.

---

## ✅ Developer checklist before shipping changes

- Accordion animation still smooth when adding/removing children dynamically.
- ImageUploader:

  - drag overlay behaves correctly (no stuck overlays),
  - `solyd:images-sync` updates library after canvas drops.

- StickerPanel:

  - partner filter modal opens/closes with **ESC**,
  - counts and pagination adapt when filters change.

- WalletStep:

  - wallet modal opens, bubble created, then **disconnects**,
  - NFTs appear in `NFTPicker` for the selected addresses.

- TextPanel:

  - new/edited text updates existing layers live,
  - deletion removes associated layers.

- ColorPicker:

  - hex sanitization works and HSV sliders reflect the current color.

---

### Appendix: Minimal integration code (how App wires panels)

- Each panel is hosted in an `Accordion`. The App:

  - Syncs the header switch to **kindEnabled** (category gating).
  - Wires `makeDragProps`/`onQuickAdd` to `addLayer(...)`.
  - For ImageUploader, wires `onDeleteImage` to remove any layers using that `src`.
  - For WalletStep, passes `addresses`, `setAddresses`, and the **Helius API key**.
  - For TextPanel, receives `(png, name, { textId })` to keep layers in sync with future edits/deletes.
