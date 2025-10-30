// Welcome/Welcome.tsx
// ============================================================================
// Welcome
// - Simple intro overlay with keyboard shortcuts
// - ENTER => onOk(), ESC => onReturn()
// ============================================================================

import { useEffect } from 'react';
import styles from './Welcome.module.css';

// ============================================================================
// Types
// ============================================================================
type WelcomeProps = {
  onOk?: () => void;
  onReturn?: () => void;
  open?: boolean;
};

// ============================================================================
// Component
// ============================================================================
export default function Welcome({ onOk, onReturn, open = true }: WelcomeProps) {
  // --------------------------------------------------------------------------
  // Keyboard shortcuts: Enter confirms, Escape returns
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') onOk?.();
      if (e.key === 'Escape') onReturn?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOk, onReturn]);

  if (!open) return null;

  // --------------------------------------------------------------------------
  // Render
  // --------------------------------------------------------------------------
  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="welcomeTitle">
      <div className={styles.card}>
        {/* Header */}
        <header className={styles.header}>
          <h1 id="welcomeTitle" className={styles.title}>
            Custom Case Designer
          </h1>

          {/* full subtitle on desktop, tighter on mobile */}
          <p className={styles.subtitle}>
            <span className={styles.mobileHide}>
              Desktop/laptop is highly recommended. Mobile only works with layout tweaks.
            </span>
            <span className={styles.mobileOnly}>
            </span>
          </p>
          <p className={`${styles.hint} ${styles.mobileHide}`}>
          </p>
        </header>

        {/* Steps */}
        <ol className={styles.steps} aria-label="How it works">
          <li className={styles.step}>
            <div className={styles.stepBadge}>1</div>
            <div className={styles.stepContent}>
              <h3 className={styles.stepTitle}>Design</h3>
              <p className={styles.stepText}>
                Add images, stickers or text. Move, rotate, scale.
                <span className={styles.mobileHide}>
                  {' '}Dial it in exactly how you want.
                </span>
              </p>
            </div>
          </li>

          <li className={styles.step}>
            <div className={styles.stepBadge}>2</div>
            <div className={styles.stepContent}>
              <h3 className={styles.stepTitle}>Order</h3>
              <p className={styles.stepText}>
                Place the order. We review alignment & print quality fast.
              </p>
            </div>
          </li>

          <li className={styles.step}>
            <div className={styles.stepBadge}>3</div>
            <div className={styles.stepContent}>
              <h3 className={styles.stepTitle}>Protect</h3>
              <p className={styles.stepText}>
                Premium case. Your design. Daily protection.
              </p>
            </div>
          </li>
        </ol>

        {/* Legal */}
        <div className={styles.noteBlock}>
          <p className={styles.legal}>
            By continuing, you agree to our{' '}
            <a className={styles.link} href="https://solyd.store/policies/terms-of-service" target="_blank" rel="noopener noreferrer">Terms</a>{' '}
            and{' '}
            <a className={styles.link} href="https://solyd.store/policies/privacy-policy" target="_blank" rel="noopener noreferrer">Privacy</a>.
          </p>
        </div>

        {/* Actions */}
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={onOk}
            autoFocus
          >
            Start designing
          </button>
          <button
            type="button"
            className={styles.ghostBtn}
            onClick={onReturn}
          >
            Return
          </button>
        </div>
      </div>
    </div>
  );
}
