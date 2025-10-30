// Panels/TextPanel.tsx
// ============================================================================
// Text Panel
// - Create, edit, and manage text items
// - Renders text to high-DPI PNG so fonts display reliably inside <img>
// - Supports Google Fonts (CSS link) or direct .woff2
// - Drag to canvas or quick-add, persist to localStorage
// ============================================================================

import { useEffect, useMemo, useRef, useState } from 'react';
import styles from './TextPanel.module.css';
import settingsImg from '../../assets/icons/setting.png';

// ============================================================================
// External Drag Payload
// ============================================================================
export type DragPropsMaker = (payload: {
  kind: 'text';
  src: string; // data URL (PNG)
  name?: string;
}) => {
  draggable: true;
  onDragStart: (e: React.DragEvent) => void;
};

// ============================================================================
// HiDPI export tuning
// ============================================================================
const TARGET_LONG_EDGE = 3840; // aim for ~4K long edge
const MIN_SCALE = 2;           // don’t export too tiny
const MAX_SCALE = 8;           // guardrail for huge strings

// ============================================================================
// Types & utils
// ============================================================================
type TextItem = {
  id: string;
  text: string;
  family: string;
  weight: number;        // 100..900
  italic: boolean;
  sizePx: number;        // internal base size; not exposed in UI
  lineHeight: number;    // unitless multiplier
  letterSpacing: number; // px
  color: string;         // hex
  fontCssUrl?: string;   // optional: Google CSS or direct .woff2
};

const LS_KEY = 'solyd:text:items:v1';
const LAST_FONT_LS = 'solyd:text:lastFont:v1';

function uid() {
  return (crypto as any).randomUUID?.() ?? String(Date.now() + Math.random());
}

/** Attach <link rel="stylesheet"> for external font css (e.g. Google Fonts) once per URL. */
function ensureFontCss(url: string) {
  if (!url) return;
  const id = 'solyd-font-' + btoa(url).replace(/=+$/, '');
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = url;
  document.head.appendChild(link);
}

function getPrimaryFamily(familyList: string) {
  const first = familyList.split(',')[0]?.trim();
  return first?.replace(/^["']|["']$/g, '') || familyList;
}

/** Wait for the font to be ready before measuring/drawing with canvas. */
async function waitForFontReady(family: string, weight: number, italic: boolean, px: number) {
  const fam = getPrimaryFamily(family);
  const style = `${italic ? 'italic ' : ''}${weight} ${px}px "${fam}"`;
  try {
    if ((document as any).fonts?.load) {
      await Promise.race([
        (document as any).fonts.load(style),
        new Promise((_, rej) => setTimeout(() => rej(new Error('font load timeout')), 2500)),
      ]);
      await (document as any).fonts.ready;
    }
  } catch { /* ignore */ }
}

/** Try to detect the family name from a Google Fonts CSS. */
async function getGoogleCssFamily(url: string): Promise<string | null> {
  try {
    const css = await (await fetch(url, { mode: 'cors' })).text();
    const fam =
      /font-family:\s*'([^']+)'/i.exec(css)?.[1] ||
      /font-family:\s*"([^"]+)"/i.exec(css)?.[1] ||
      null;
    return fam;
  } catch {
    return null;
  }
}

/** Rasterize to high-DPI PNG using Canvas so the font shows in <img> across browsers. */
async function textToPngDataUrl(item: TextItem): Promise<string> {
  // 1) Ensure font is ready
  await waitForFontReady(item.family, item.weight, item.italic, item.sizePx);

  // 2) Measure at 1×
  const fam = getPrimaryFamily(item.family);
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d')!;
  mctx.font = `${item.italic ? 'italic ' : ''}${item.weight} ${item.sizePx}px "${fam}"`;

  const lines = item.text.split('\n');

  // Canvas lacks letterSpacing; approximate via per-glyph measurement
  const measureWithSpacing = (ln: string) => {
    let w = 0;
    for (let i = 0; i < ln.length; i++) {
      const ch = ln[i];
      w += mctx.measureText(ch).width;
      if (i < ln.length - 1) w += item.letterSpacing;
    }
    return w;
  };

  const maxLineW = Math.max(1, ...lines.map(measureWithSpacing));
  const lineH = Math.max(1, Math.round(item.sizePx * item.lineHeight));
  const pad = Math.ceil(item.sizePx * 0.4);

  const W = Math.ceil(maxLineW + pad * 2);
  const H = Math.ceil(lines.length * lineH + pad * 2);

  // 3) Choose a scale that pushes the long edge to ~4K (bounded)
  const longEdge = Math.max(W, H);
  let scale = Math.ceil(TARGET_LONG_EDGE / Math.max(1, longEdge));
  scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale));

  // 4) Draw at 'scale' with a transparent background
  const canvas = ('OffscreenCanvas' in window)
    ? new (window as any).OffscreenCanvas(W * scale, H * scale)
    : (() => {
        const c = document.createElement('canvas');
        c.width = W * scale;
        c.height = H * scale;
        return c;
      })();

  const ctx = (canvas as any).getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(scale, scale); // positions below stay in 1× logical coords
  ctx.font = `${item.italic ? 'italic ' : ''}${item.weight} ${item.sizePx}px "${fam}"`;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = item.color;

  const y0 = pad + lineH / 2;

  // per-glyph drawing to emulate letter-spacing
  for (let li = 0; li < lines.length; li++) {
    const ln = lines[li];
    const lw = measureWithSpacing(ln);
    let x = pad + (W - 2 * pad - lw) / 2;
    const y = y0 + li * lineH;
    for (let i = 0; i < ln.length; i++) {
      const ch = ln[i];
      ctx.fillText(ch, x, y);
      x += mctx.measureText(ch).width;
      if (i < ln.length - 1) x += item.letterSpacing;
    }
  }

  // 5) To data URL (PNG is lossless)
  if ('convertToBlob' in (canvas as any)) {
    const blob = await (canvas as any).convertToBlob({ type: 'image/png' });
    return await new Promise<string>((resolve) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result as string);
      fr.readAsDataURL(blob);
    });
  } else {
    return (canvas as HTMLCanvasElement).toDataURL('image/png');
  }
}

// ============================================================================
// Component
// ============================================================================
export default function TextPanel({
  onQuickAdd
}: {
  makeDragProps?: DragPropsMaker;
  onQuickAdd?: (src: string, name?: string, meta?: { textId?: string }) => void;
}) {
  // --------------------------------------------------------------------------
  // Persisted items
  // --------------------------------------------------------------------------
  const [items, setItems] = useState<TextItem[]>(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(Boolean) : [];
    } catch { return []; }
  });
  useEffect(() => { try { localStorage.setItem(LS_KEY, JSON.stringify(items)); } catch {} }, [items]);

  // Last-used font (for Add flow)
  const defaultFont: Omit<TextItem, 'id'|'text'> = useMemo(() => {
    try { const raw = localStorage.getItem(LAST_FONT_LS); if (raw) return JSON.parse(raw); } catch {}
    return {
      family: 'Inter, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif',
      weight: 700,
      italic: false,
      sizePx: 64,
      lineHeight: 1.2,
      letterSpacing: 0,
      color: '#ffffff',
    };
  }, []);
  const [lastFont, setLastFont] = useState<Omit<TextItem,'id'|'text'>>(defaultFont);
  useEffect(() => { try { localStorage.setItem(LAST_FONT_LS, JSON.stringify(lastFont)); } catch {} }, [lastFont]);

  // Cache of rendered PNG data URLs. include long-edge in key so changes bust cache
  const imgCache = useRef<Map<string, string>>(new Map());
  const cacheKeyFor = (id: string) => `${id}@${TARGET_LONG_EDGE}`;

  // --------------------------------------------------------------------------
  // “Add Text” modal
  // --------------------------------------------------------------------------
  const [addOpen, setAddOpen] = useState(false);
  const addDlgRef = useRef<HTMLDialogElement>(null);
  const addInputRef = useRef<HTMLInputElement>(null);
  const [addText, setAddText] = useState('');
  const [addEditingText, setAddEditingText] = useState(true);
  const [addFontCssUrl, setAddFontCssUrl] = useState('');

  useEffect(() => {
    if (!addOpen) return;
    addDlgRef.current?.showModal();
    setTimeout(() => addInputRef.current?.focus(), 10);
    return () => addDlgRef.current?.close();
  }, [addOpen]);

  async function computeAndCache(it: TextItem) {
    const png = await textToPngDataUrl(it);
    imgCache.current.set(cacheKeyFor(it.id), png);
    return png;
  }

  // Auto-apply font URL (Google CSS or direct .woff2) without “Apply” button
  async function autoApplyFontCssUrl(urlRaw: string, applyTo: 'add' | 'edit') {
    const url = urlRaw.trim();
    if (!url) return;

    const looksFont =
      /^https?:\/\/fonts\.googleapis\.com\/css2\?/i.test(url) ||
      /\.woff2?(\?|#|$)/i.test(url);
    if (!looksFont) return;

    ensureFontCss(url);

    const detected = /^https?:\/\/fonts\.googleapis\.com\/css2\?/i.test(url)
      ? await getGoogleCssFamily(url)
      : null;

    const current = applyTo === 'add' ? lastFont : (form as any);
    const familyName = detected ?? getPrimaryFamily(current.family);

    // keep current fallbacks, if any
    const idx = current.family.indexOf(',');
    const fallbacks = idx >= 0
      ? current.family.slice(idx + 1).trim()
      : 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
    const newFamily = `"${familyName}"${fallbacks ? `, ${fallbacks}` : ''}`;

    if (applyTo === 'add') {
      setLastFont((f) => ({ ...f, family: newFamily, italic: false, weight: f.weight || 400 }));
    } else {
      setForm((f) => ({ ...f, family: newFamily, italic: false, weight: f.weight || 400 } as any));
    }

    // warm the font for a crisp preview
    await waitForFontReady(newFamily, 400, false, (current.sizePx ?? 64));
  }

  async function handleAddSubmit() {
    const clean = addText.slice(0, 40).trim();
    if (!clean) return;

    const item: TextItem = { id: uid(), text: clean, ...lastFont, fontCssUrl: addFontCssUrl || undefined };

    if (addFontCssUrl.trim()) ensureFontCss(addFontCssUrl.trim());

    // persist
    setItems((prev) => [...prev, item]);

    // render & add to canvas
    const png = await computeAndCache(item);
    onQuickAdd?.(png, clean, { textId: item.id });

    // close + reset
    try { localStorage.setItem(LAST_FONT_LS, JSON.stringify(lastFont)); } catch {}
    setAddOpen(false);
    setAddText('');
    setAddEditingText(true);
    setAddFontCssUrl('');
  }

  // --------------------------------------------------------------------------
  // Listing + Edit modal
  // --------------------------------------------------------------------------
  type EditingState = { mode: 'existing'; item: TextItem } | null;
  const [editing, setEditing] = useState<EditingState>(null);
  const editDlgRef = useRef<HTMLDialogElement>(null);
  const editInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState<Omit<TextItem,'id'|'text'>>(defaultFont);
  const [formText, setFormText] = useState('');     // text for the item being edited
  const [formEditText, setFormEditText] = useState(true);
  const [fontCssUrl, setFontCssUrl] = useState('');

  useEffect(() => {
    if (!editing) return;
    editDlgRef.current?.showModal();
    setTimeout(() => editInputRef.current?.focus(), 10);
    return () => editDlgRef.current?.close();
  }, [editing]);

  function openEditModal(it: TextItem) {
    setEditing({ mode: 'existing', item: it });
    setForm({
      family: it.family,
      weight: it.weight,
      italic: it.italic,
      sizePx: it.sizePx,
      lineHeight: it.lineHeight,
      letterSpacing: it.letterSpacing,
      color: it.color,
      fontCssUrl: it.fontCssUrl,
    } as any);
    setFormText(it.text);
    setFormEditText(false); // start read-only text
    setFontCssUrl(it.fontCssUrl || '');
  }

  async function handleEditSave() {
    if (!editing) return;

    const original = editing.item;
    const next: TextItem = {
      ...original,
      ...form,
      text: formText.slice(0, 40),
      fontCssUrl: fontCssUrl || undefined,
    };

    if (fontCssUrl?.trim()) ensureFontCss(fontCssUrl.trim());

    // persist
    setItems((prev) => prev.map((i) => (i.id === original.id ? next : i)));

    // render & update placed layers
    const png = await computeAndCache(next);
    window.dispatchEvent(new CustomEvent('solyd:text-updated', {
      detail: { textId: next.id, png },
    }));

    setEditing(null);
  }

  // Precompute for any items missing in cache
  useEffect(() => {
    let alive = true;
    (async () => {
      for (const it of items) {
        const key = cacheKeyFor(it.id);
        if (!imgCache.current.has(key)) {
          const png = await textToPngDataUrl(it);
          if (!alive) return;
          imgCache.current.set(key, png);
        }
      }
    })();
    return () => { alive = false; };
  }, [items]);

  // --------------------------------------------------------------------------
  // Delete row (+ cascade)
  // --------------------------------------------------------------------------
  const deleteItem = (id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
    window.dispatchEvent(new CustomEvent('solyd:text-deleted', { detail: { textId: id } }));
    imgCache.current.delete(cacheKeyFor(id));
  };

  // --------------------------------------------------------------------------
  // Drag / quick add for existing rows
  // --------------------------------------------------------------------------
  const dragFor = (it: TextItem) => ({
    draggable: true as const,
    onDragStart: (e: React.DragEvent) => {
      const key = cacheKeyFor(it.id);
      const src = imgCache.current.get(key) || '';
      const payload = {
        kind: 'text' as const,
        src,
        name: it.text.slice(0, 40) || 'Text',
        textId: it.id,
      };
      e.dataTransfer.setData('application/x-solyd-asset', JSON.stringify(payload));
      e.dataTransfer.effectAllowed = 'copy';
    },
  });

  const quickAdd = async (it: TextItem) => {
    const key = cacheKeyFor(it.id);
    const cached = imgCache.current.get(key) || await computeAndCache(it);
    onQuickAdd?.(cached, it.text.slice(0, 40) || 'Text', { textId: it.id });
  };

  // Shared preview style (centered)
  const previewStyle = (cfg: Omit<TextItem,'id'|'text'>): React.CSSProperties => ({
    fontFamily: cfg.family,
    fontWeight: cfg.weight,
    fontStyle: cfg.italic ? 'italic' : 'normal',
    letterSpacing: `${cfg.letterSpacing}px`,
    lineHeight: cfg.lineHeight,
    textAlign: 'center',
    color: cfg.color,
  });

  // --------------------------------------------------------------------------
  // Render
  // --------------------------------------------------------------------------
  return (
    <div className={styles.wrapper}>
      {/* Top “Add Text” button */}
      <div className={styles.addBar}>
        <button type="button" className={styles.addBtn} onClick={() => setAddOpen(true)}>+ Add Text</button>
      </div>

      {/* Listing */}
      <div className={styles.rows}>
        {items.map((it) => (
          <div key={it.id} className={styles.row} title="Settings">
            {/* Big bubble with the text */}
            <div className={`${styles.bubble} ${styles.textBubble}`} {...dragFor(it)}>
              <span className={styles.textPreview} style={previewStyle(it)}>
                {it.text}
              </span>
            </div>

            {/* Font bubble → open edit modal */}
            <button type="button" className={`${styles.bubble}`} onClick={() => openEditModal(it)}>
              <img src={settingsImg} alt="Settings" className={`${styles.bubbleImg}`}/>
            </button>

            {/* + / X bubble */}
            <button
              type="button"
              className={`${styles.actionBtn} ${styles.actionAdd}`}
              aria-label="Add to canvas"
              title="Add to canvas"
              onClick={() => quickAdd(it)}
            >
              +
            </button>

            <span className={styles.actionsSep} aria-hidden="true" />

            <button
              type="button"
              className={`${styles.actionBtn} ${styles.actionDel}`}
              aria-label="Delete row"
              title="Delete"
              onClick={() => deleteItem(it.id)}
            >
              ×
            </button>
          </div>
        ))}
      </div>

      {/* ───────── Add Text modal ───────── */}
      <dialog ref={addDlgRef} className={styles.modal} onClose={() => setAddOpen(false)}>
        <form method="dialog" className={styles.modalCard} onSubmit={(e) => { e.preventDefault(); handleAddSubmit(); }}>
          <h3 className={styles.modalTitle}>Add Text</h3>

          <div className={styles.textRow}>
            {!addEditingText ? (
              <>
                <div className={styles.textRead} title={addText || 'No text'}>{addText || 'No text'}</div>
                <button type="button" className={styles.linkBtn} onClick={() => { setAddEditingText(true); setTimeout(() => addInputRef.current?.focus(), 0); }}>Change text</button>
              </>
            ) : (
              <>
                <input
                  ref={addInputRef}
                  className={styles.textInput}
                  placeholder="Type your text (max 40)"
                  maxLength={40}
                  value={addText}
                  onChange={(e) => setAddText(e.target.value.slice(0, 40))}
                />
                <button type="button" className={styles.linkBtn} onClick={() => setAddEditingText(false)}>OK</button>
              </>
            )}
          </div>

          {/* Controls for new text (use & persist lastFont) */}
          <FontControls
            form={lastFont}
            setForm={setLastFont}
            fontCssUrl={addFontCssUrl}
            setFontCssUrl={(v) => {
              setAddFontCssUrl(v);
            }}
            onBlurFontUrl={(v) => v.trim() && autoApplyFontCssUrl(v, 'add')}
          />

          <div className={styles.previewWrap}>
            <div className={styles.preview} style={previewStyle(lastFont)}>{addText || 'Preview'}</div>
          </div>

          <div className={styles.actions}>
            <button type="submit" className={styles.btnPrimary} disabled={!addText.trim()}>Add to canvas</button>
            <button type="button" className={styles.btnGhost} onClick={() => { setAddOpen(false); addDlgRef.current?.close(); }}>Cancel</button>
          </div>
        </form>
      </dialog>

      {/* ───────── Edit (Font) modal for existing row ───────── */}
      <dialog ref={editDlgRef} className={styles.modal} onClose={() => setEditing(null)}>
        {editing && (
          <form method="dialog" className={styles.modalCard} onSubmit={(e) => { e.preventDefault(); handleEditSave(); }}>
            <h3 className={styles.modalTitle}>Text settings</h3>

            <div className={styles.textRow}>
              {!formEditText ? (
                <>
                  <div className={styles.textRead} title={formText || 'No text'}>{formText || 'No text'}</div>
                  <button type="button" className={styles.linkBtn} onClick={() => { setFormEditText(true); setTimeout(() => editInputRef.current?.focus(), 0); }}>Change text</button>
                </>
              ) : (
                <>
                  <input
                    ref={editInputRef}
                    className={styles.textInput}
                    placeholder="Type your text (max 40)"
                    maxLength={40}
                    value={formText}
                    onChange={(e) => setFormText(e.target.value.slice(0, 40))}
                  />
                  <button type="button" className={styles.linkBtn} onClick={() => setFormEditText(false)}>OK</button>
                </>
              )}
            </div>

            <FontControls
              form={form}
              setForm={setForm}
              fontCssUrl={fontCssUrl}
              setFontCssUrl={(v) => setFontCssUrl(v)}
              onBlurFontUrl={(v) => v.trim() && autoApplyFontCssUrl(v, 'edit')}
            />

            <div className={styles.previewWrap}>
              <div className={styles.preview} style={previewStyle(form)}>
                {formText || 'Preview'}
              </div>
            </div>

            <div className={styles.actions}>
              <button type="submit" className={styles.btnPrimary}>Save</button>
              <button type="button" className={styles.btnGhost} onClick={() => setEditing(null)}>Cancel</button>
            </div>
          </form>
        )}
      </dialog>

      {/* Footer / Policy */}
      <p className={styles.disclaimer}>
        SOLYD does not permit any political, offensive, or copyrighted text.
        <br />By using the text feature, you agree to comply with these guidelines and accept our <a href="https://solyd.store/policies/terms-of-service" target="_blank" rel="noopener noreferrer">Terms of Service</a>.
      </p>
    </div>
  );
}

// ============================================================================
// Subcomponent: Shared font controls
// ============================================================================
function FontControls({
  form, setForm, fontCssUrl, setFontCssUrl, onBlurFontUrl,
}: {
  form: Omit<TextItem,'id'|'text'>;
  setForm: React.Dispatch<React.SetStateAction<Omit<TextItem,'id'|'text'>>>;
  fontCssUrl: string;
  setFontCssUrl: (v: string) => void;
  onBlurFontUrl: (v: string) => void;
}) {
  const fontOptions = [
    { label: 'Inter (system)', value: '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif' },
    { label: 'System UI',      value: 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif' },
    { label: 'Arial',          value: 'Arial, Helvetica, sans-serif' },
    { label: 'Helvetica',      value: 'Helvetica, Arial, sans-serif' },
    { label: 'Roboto',         value: 'Roboto, Arial, sans-serif' },
    { label: 'Segoe UI',       value: '"Segoe UI", Arial, sans-serif' },
    { label: 'Poppins',        value: 'Poppins, Arial, sans-serif' },
    { label: 'Montserrat',     value: 'Montserrat, Arial, sans-serif' },
    { label: 'Oswald',         value: 'Oswald, Arial, sans-serif' },
    { label: 'Lato',           value: 'Lato, Arial, sans-serif' },
    { label: 'Playfair',       value: '"Playfair Display", Georgia, serif' },
    { label: 'Georgia',        value: 'Georgia, serif' },
    { label: 'Times',          value: '"Times New Roman", Times, serif' },
    { label: 'Courier New',    value: '"Courier New", Courier, monospace' },
  ];

  return (
    <div className={styles.grid}>
      <label className={styles.field}>
        <span>Family (preset)</span>
        <select
          value={form.family}
          onChange={(e) => setForm((f) => ({ ...f, family: e.target.value }))}
        >
          {fontOptions.map((o) => (
            <option key={o.value} value={o.value} style={{ fontFamily: o.value }}>
              {o.label}
            </option>
          ))}
        </select>
      </label>

      <label className={styles.field}>
        <span><a href="https://fonts.google.com/" target="_blank" rel="noopener noreferrer">Google Fonts CSS Link</a></span>
        <input
          type="text"
          placeholder='https://fonts.googleapis.com/css2?family=Yarndings+20&display=swap  or  https://example.com/Font.woff2'
          value={fontCssUrl}
          onChange={(e) => setFontCssUrl(e.target.value)}
          onBlur={(e) => onBlurFontUrl(e.target.value)}
        />
      </label>

      <label className={styles.field}>
        <span>Weight</span>
        <input
          type="number"
          min={100}
          max={900}
          step={100}
          value={form.weight}
          onChange={(e) => setForm((f) => ({ ...f, weight: Number(e.target.value) || f.weight }))}
        />
      </label>

      <label className={styles.field}>
        <span>Italic</span>
        <input
          type="checkbox"
          checked={form.italic}
          onChange={(e) => setForm((f) => ({ ...f, italic: e.target.checked }))}
        />
      </label>

      <label className={styles.field}>
        <span>Letter spacing (px)</span>
        <input
          type="number"
          step="0.5"
          min={-10}
          max={40}
          value={form.letterSpacing}
          onChange={(e) => setForm((f) => ({ ...f, letterSpacing: Number(e.target.value) || 0 }))}
        />
      </label>

      <label className={styles.field}>
        <span>Color</span>
        <input
          type="color"
          value={form.color}
          onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))}
        />
      </label>
    </div>
  );
}
