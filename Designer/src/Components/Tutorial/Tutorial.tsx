// Tutorial/Tutorial.tsx
// ============================================================================
// Tutorial Modal
// - Lightweight modal that plays a YouTube embed
// - Closes on backdrop click or ESC
// ============================================================================

import { useEffect, useRef } from 'react';
import styles from './Tutorial.module.css';

// ============================================================================
// Types
// ============================================================================
type Props = {
  open: boolean;
  onOk: () => void;
  /** YouTube video id; default is a placeholder */
  videoId?: string;
};

// ============================================================================
// Component
// ============================================================================
export default function Tutorial({ open, onOk, videoId = 'dQw4w9WgXcQ' }: Props) {
  const overlayRef = useRef<HTMLDivElement>(null);

  // --------------------------------------------------------------------------
  // Close with ESC
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOk();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOk]);

  // --------------------------------------------------------------------------
  // Early exit if closed
  // --------------------------------------------------------------------------
  if (!open) return null;

  // --------------------------------------------------------------------------
  // Derived embed URL
  // --------------------------------------------------------------------------
  const src = `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1`;

  // --------------------------------------------------------------------------
  // Render
  // --------------------------------------------------------------------------
  return (
    <div
      className={styles.overlay}
      ref={overlayRef}
      onMouseDown={(e) => {
        // close when clicking the dark backdrop only
        if (e.target === overlayRef.current) onOk();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-title"
    >
      <div className={styles.card}>
        <header className={styles.header}>
          <h2 id="tutorial-title" className={styles.title}>Quick Tutorial</h2>
          <p className={styles.sub}>A 2 minute walkthrough of the designer.</p>
        </header>

        <div className={styles.videoWrap}>
          <iframe
            className={styles.iframe}
            src={src}
            title="Tutorial Video"
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
          />
        </div>

        <footer className={styles.actions}>
          <button className={styles.btnPrimary} type="button" onClick={onOk}>
            OK
          </button>
        </footer>
      </div>
    </div>
  );
}
