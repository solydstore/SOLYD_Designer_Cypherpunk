// ImageUploader.tsx
// ============================================================================
// Image Uploader
// - Persists uploaded images to localStorage
// - Supports drag & drop (drop on the grid) and file dialog
// - Emits "solyd:images-sync" updates are handled elsewhere; we listen & sync
// - Exposes optional drag props maker and quick-add callback for layers
// ============================================================================

import { useRef, useState, useEffect, type ChangeEvent } from 'react';
import styles from './ImageUploader.module.css';
import uploadIcon from '../../assets/icons/img_upload.png';
import trashIcon from '../../assets/icons/trash.svg';

// ============================================================================
// Constants & Types
// ============================================================================
const STORAGE_KEY = 'solyd:uploader:images:v1';

type DragPropsMaker = (src: string, name?: string) => {
  draggable: true;
  onDragStart: (e: React.DragEvent) => void;
};

// ============================================================================
// Component
// ============================================================================
export default function ImageUploader({
  makeDragProps,
  onQuickAdd,
  onDeleteImage,
}: {
  makeDragProps?: DragPropsMaker;
  onQuickAdd?: (src: string, name?: string) => void;
  onDeleteImage?: (src: string) => void;
}) {
  // ----------------------------------------------------------------------------
  // State & Refs
  // ----------------------------------------------------------------------------
  const [images, setImages] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((x) => typeof x === 'string');
    } catch {
      return [];
    }
  });

  const inputRef = useRef<HTMLInputElement>(null);

  // Drag & Drop overlay state (using a depth counter to avoid flicker)
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const dragDepth = useRef(0);

  // ----------------------------------------------------------------------------
  // Effects — persistence & external sync
  // ----------------------------------------------------------------------------
  // Persist to localStorage whenever the list changes
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(images));
    } catch {}
  }, [images]);

  // Listen for external library sync (when canvas drops files directly)
  useEffect(() => {
    const sync = () => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        const list = Array.isArray(parsed)
          ? parsed.filter((x: any) => typeof x === 'string')
          : [];
        setImages(list);
      } catch {}
    };
    window.addEventListener('solyd:images-sync', sync);
    return () => window.removeEventListener('solyd:images-sync', sync);
  }, []);

  // Safety: if the user drops/cancels outside the component, remove overlay.
  useEffect(() => {
    const clearOverlay = () => {
      dragDepth.current = 0;
      setIsDraggingOver(false);
    };
    window.addEventListener('dragend', clearOverlay);
    window.addEventListener('drop', clearOverlay);
    return () => {
      window.removeEventListener('dragend', clearOverlay);
      window.removeEventListener('drop', clearOverlay);
    };
  }, []);

  // ----------------------------------------------------------------------------
  // Helpers
  // ----------------------------------------------------------------------------
  const readFilesAsDataUrls = (files: File[]): Promise<string[]> =>
    Promise.all(
      files
        .filter((f) => f.type.startsWith('image/')) // accept only images
        .map(
          (file) =>
            new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ''));
              reader.onerror = () => reject(reader.error);
              reader.readAsDataURL(file);
            }),
        ),
    );

  // Merge (de-duplicate) helper
  const addUnique = (urls: string[]) => {
    setImages((prev) => {
      const set = new Set(prev);
      for (const u of urls) set.add(u);
      return Array.from(set);
    });
  };

  // ----------------------------------------------------------------------------
  // Handlers — file input, open dialog, delete item
  // ----------------------------------------------------------------------------
  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    try {
      const urls = await readFilesAsDataUrls(files);
      addUnique(urls);
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const openFileDialog = () => inputRef.current?.click();

  const deleteAt = (idx: number) => {
    setImages((prev) => {
      const src = prev[idx];
      const next = prev.filter((_, i) => i !== idx);
      if (src) onDeleteImage?.(src);
      return next;
    });
  };

  // ----------------------------------------------------------------------------
  // Drag & Drop — wrapper event handlers
  // ----------------------------------------------------------------------------
  const onDragEnter = (e: React.DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes('Files')) return;
    dragDepth.current += 1;
    setIsDraggingOver(true);
  };

  const onDragOver = (e: React.DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault(); // allow drop
    e.dataTransfer.dropEffect = 'copy';
  };

  const onDragLeave = (e: React.DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes('Files')) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setIsDraggingOver(false);
  };

  const onDrop = async (e: React.DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    dragDepth.current = 0;
    setIsDraggingOver(false);

    const files = Array.from(e.dataTransfer.files || []);
    if (!files.length) return;
    try {
      const urls = await readFilesAsDataUrls(files);
      addUnique(urls);
    } catch {
      /* no-op */
    }
  };

  // ----------------------------------------------------------------------------
  // Render
  // ----------------------------------------------------------------------------
  return (
    <div
      className={styles.wrapper}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {/* Overlay for file drag */}
      {isDraggingOver && (
        <div className={`${styles.dropOverlay} ${isDraggingOver ? styles.active : ''}`} aria-hidden="true">
          <div className={styles.dropInner}>Drop file here</div>
        </div>
      )}

      <input
        ref={inputRef}
        className={styles.hiddenInput}
        type="file"
        accept="image/*"
        multiple
        onChange={handleUpload}
      />

      <div className={styles.grid}>
        {images.map((src, idx) => {
          const name = `Image ${idx + 1}`;
          return (
            <div
              key={`img-${idx}`}
              className={styles.tile}
              aria-label={name}
              title="Drag to canvas or double-click to add as a layer"
              onDoubleClick={() => onQuickAdd?.(src, name)}
              {...(makeDragProps ? makeDragProps(src, name) : {})}
            >
              <img src={src} alt="" className={styles.image} />

              <button
                type="button"
                className={styles.deleteBtn}
                aria-label={`Delete ${name}`}
                title="Delete image"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteAt(idx);
                }}
                onMouseDown={(e) => e.stopPropagation()}
              >
                <img src={trashIcon} alt="" className={styles.deleteIcon} aria-hidden="true" />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          className={`${styles.tile} ${styles.uploader}`}
          onClick={openFileDialog}
          aria-label="Upload image"
        >
          <img src={uploadIcon} alt="" className={styles.uploadIcon} aria-hidden="true" />
          <span className={styles.uploaderText}>Upload image</span>
        </button>
      </div>

      <p className={styles.disclaimer}>
        Disclaimer: SOLYD does not permit any form of copyright infringement. Users are
        responsible for ensuring that their content complies with copyright laws.
        <br />
        By using the designer, you agree not to upload copyrighted images without proper authorization.
        <br />
        Read the{' '}
        <a href="https://solyd.store/policies/terms-of-service" target="_blank" rel="noopener noreferrer">
          ToS
        </a>{' '}
        for more details.
      </p>
    </div>
  );
}
